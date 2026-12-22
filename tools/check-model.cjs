// Prüft das Drehleiter-Modell gegen den Asset-Vertrag (docs/asset-contract.md)
// und die Maße aus dem Sim-Kern. Ohne Abhängigkeiten: liest GLB-JSON und die
// Pflichtfelder min/max der POSITION-Accessoren.
//   node tools/check-model.cjs
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..');
const { VEH } = require(path.join(root, 'prototypes/shared/sim.js'));
const glbPath = path.join(root, 'prototypes/shared/assets/dlk.glb');
const glb = fs.readFileSync(glbPath);
const fail = [], ok = m => console.log('  ok  ' + m), bad = m => { fail.push(m); console.log('  !!  ' + m); };
const eps = 0.002;

if (glb.readUInt32LE(0) !== 0x46546c67 || glb.readUInt32LE(4) !== 2) throw new Error('Keine GLB-2.0-Datei');
const J = JSON.parse(glb.slice(20, 20 + glb.readUInt32LE(12)).toString('utf8'));

// Vertrag: Konstanten, die auch in prototypes/3d-spike/index.html stehen
const C = { SEC_LEN: 7.0, SEC_W: [1.05, 0.94, 0.83, 0.72], SEC_DY: 0.035, SEC_Z0: -0.02, FOLD: { cx: 0.15, cy: -0.25 }, MAX_TRIS: 60000, MAX_KB: 1500 };
const html = fs.readFileSync(path.join(root, 'prototypes/3d-spike/index.html'), 'utf8');
if (/const SEC = 7\.0\b/.test(html) && /s\.position\.y = 0\.035 \* k/.test(html) && /1\.05 - k \* 0\.11/.test(html) && /KORB_FOLD = \{ cx: 0\.15, cy: -0\.25 \}/.test(html)) ok('Konstanten Leitersatz und Korb-Klapppunkt stimmen mit index.html überein');
else bad('Konstanten Leitersatz (SEC, Breiten, Versatz 0.035) in index.html geändert: Vertrag und Blender-Skript anpassen');

const PARTS = ['truck', 'turret', 'sec0', 'sec1', 'sec2', 'sec3', 'arm', 'korb'];
const roots = J.scenes[J.scene || 0].nodes.map(i => J.nodes[i]);
const isIdentity = n => !n.matrix && (!n.translation || n.translation.every(v => Math.abs(v) < 1e-6))
  && (!n.rotation || (Math.abs(n.rotation[3] - 1) < 1e-6)) && (!n.scale || n.scale.every(v => Math.abs(v - 1) < 1e-6));

let tris = 0;
const box = {};
for (const p of PARTS) {
  const n = roots.find(r => r.name === 'DLK_' + p);
  if (!n) { bad(`Knoten DLK_${p} fehlt`); continue; }
  if (!isIdentity(n)) bad(`DLK_${p} hat eine Transformation (muss Identität sein)`);
  const b = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  for (const ci of n.children || []) {
    const c = J.nodes[ci];
    if (!isIdentity(c)) bad(`${c.name} unter DLK_${p} hat eine Transformation`);
    if (c.children?.length) bad(`${c.name} hat Unterknoten (nicht vorgesehen)`);
    if (c.mesh === undefined) continue;
    for (const pr of J.meshes[c.mesh].primitives) {
      const a = J.accessors[pr.attributes.POSITION];
      for (let k = 0; k < 3; k++) { b.min[k] = Math.min(b.min[k], a.min[k]); b.max[k] = Math.max(b.max[k], a.max[k]); }
      tris += (pr.indices !== undefined ? J.accessors[pr.indices].count : a.count) / 3;
    }
  }
  box[p] = b;
}
const extra = roots.filter(r => !PARTS.includes(r.name.replace(/^DLK_/, '')));
if (extra.length) bad('Unerwartete Wurzelknoten: ' + extra.map(r => r.name).join(', '));

// Achsen im GLB = Three.js lokal: x vorn/entlang der Leiter, y oben, z rechts
const chk = (cond, msg) => (cond ? ok : bad)(msg);
const f = v => v.toFixed(3);
const H = VEH.overallH, piv = VEH.pivotH;
if (box.truck) {
  const b = box.truck;
  chk(b.min[1] >= -eps && b.min[1] < 0.01, `Fahrzeug steht auf dem Boden (min y ${f(b.min[1])})`);
  chk(b.max[1] <= H + eps, `Fahrzeughöhe ${f(b.max[1])} ≤ ${H}`);
  chk(b.min[0] >= -VEH.rear - 0.12 && b.max[0] <= VEH.len - VEH.rear + 0.08, `Länge Fahrgestell ${f(b.min[0])} … ${f(b.max[0])} (Heck ${-VEH.rear}, Front ${f(VEH.len - VEH.rear)})`);
  chk(Math.max(-b.min[2], b.max[2]) <= VEH.wid / 2 + 0.26, `Breite inkl. Spiegel ±${f(Math.max(-b.min[2], b.max[2]))}`);
}
if (box.turret) {
  const b = box.turret;
  chk(b.min[0] >= -VEH.swingR - eps, `Leiterheck ${f(b.min[0])} ≥ -swingR (${-VEH.swingR})`);
  chk(piv + b.max[1] <= H + eps, `Drehturm oben ${f(piv + b.max[1])} ≤ ${H}`);
  chk(Math.max(-b.min[2], b.max[2]) <= VEH.wid / 2 + eps, `Drehturm innerhalb Fahrzeugbreite`);
}
for (let k = 0; k < 4; k++) {
  const b = box['sec' + k]; if (!b) continue;
  chk(b.min[0] >= -eps && b.max[0] <= C.SEC_LEN + eps, `Leiterteil ${k + 1}: Länge 0 … ${f(b.max[0])} ≤ ${C.SEC_LEN}`);
  chk(Math.max(-b.min[2], b.max[2]) <= C.SEC_W[k] / 2 + eps, `Leiterteil ${k + 1}: Breite ±${f(b.max[2])} ≤ ±${C.SEC_W[k] / 2}`);
  chk(piv + k * C.SEC_DY + b.max[1] <= H + eps, `Leiterteil ${k + 1}: Fahrstellung oben ${f(piv + k * C.SEC_DY + b.max[1])} ≤ ${H}`);
  chk(b.min[1] >= C.SEC_Z0 - eps && piv + k * C.SEC_DY + b.min[1] >= VEH.cabTop + 0.005, `Leiterteil ${k + 1}: Unterkante ${f(piv + k * C.SEC_DY + b.min[1])} über dem Fahrerhausdach (${VEH.cabTop})`);
  if (k) chk(Math.max(-b.min[2], b.max[2]) < Math.max(-box['sec' + (k - 1)].min[2], box['sec' + (k - 1)].max[2]) - 0.04, `Leiterteil ${k + 1} passt in Leiterteil ${k}`);
}
if (box.arm) {
  const b = box.arm;
  chk(b.max[0] <= VEH.arm + eps, `Gelenkteil-Länge ${f(b.max[0])} ≤ ${VEH.arm}`);
  chk(piv + b.max[1] <= H + eps, `Gelenkteil oben in Fahrstellung ${f(piv + b.max[1])} ≤ ${H}`);
  chk(Math.max(-b.min[2], b.max[2]) < C.SEC_W[3] / 2, `Gelenkteil schmaler als Leiterteil 4`);
}
if (box.korb) {
  const b = box.korb;
  chk(Math.abs(b.min[1] + VEH.korbDrop + 0.08) < 0.01, `Korbboden-Oberkante bei -korbDrop (${-VEH.korbDrop})`);
  chk(Math.max(-b.min[2], b.max[2]) <= VEH.korbW / 2 + eps, `Korbbreite ±${f(b.max[2])} ≤ ±${VEH.korbW / 2}`);
  chk(b.min[0] >= -0.06 && b.max[0] <= VEH.korbD + 0.3, `Korbtiefe ${f(b.min[0])} … ${f(b.max[0])} (korbD ${VEH.korbD}, Werfer ragt vor)`);
  // Fahrstellung: Korb um 90° hochgeklappt um (cx, cy); Höhe hängt nur von der Korbtiefe ab
  const fy = x => C.FOLD.cy + (x - C.FOLD.cx), fx = y => C.FOLD.cx - (y - C.FOLD.cy);
  chk(piv + fy(b.max[0]) <= H + eps, `Korb eingeklappt oben ${f(piv + fy(b.max[0]))} ≤ ${H}`);
  chk(piv + fy(b.min[0]) >= VEH.cabTop - 0.6, `Korb eingeklappt unten ${f(piv + fy(b.min[0]))} (vor der Frontscheibe)`);
  chk(VEH.totalLen - VEH.rear - VEH.korbD + fx(b.min[1]) <= VEH.totalLen - VEH.rear + eps, `Korb eingeklappt vorn ${f(VEH.totalLen - VEH.rear - VEH.korbD + fx(b.min[1]))} ≤ Gesamtlänge (${f(VEH.totalLen - VEH.rear)})`);
  chk(VEH.totalLen - VEH.rear - VEH.korbD + fx(b.max[1]) >= VEH.len - VEH.rear + 0.05, `Korb eingeklappt hinten ${f(VEH.totalLen - VEH.rear - VEH.korbD + fx(b.max[1]))} vor der Fahrerhausfront (${f(VEH.len - VEH.rear)})`);
}
// A bounding-box check alone missed the white contour stripe crossing the rear tyre in OTA 9.
// Read the actual triangle indices and POSITION values of the white truck material,
// and reject any side-facing strip whose bounding box spans the tyre opening.
const binStart=20+glb.readUInt32LE(12)+8;
function values(index){const a=J.accessors[index],v=J.bufferViews[a.bufferView],base=binStart+(v.byteOffset||0)+(a.byteOffset||0),n=a.type==='VEC3'?3:1,bytes=a.componentType===5125||a.componentType===5126?4:a.componentType===5123?2:1,stride=v.byteStride||n*bytes,read=a.componentType===5126?'readFloatLE':a.componentType===5125?'readUInt32LE':a.componentType===5123?'readUInt16LE':'readUInt8';return Array.from({length:a.count},(_,i)=>Array.from({length:n},(_,k)=>glb[read](base+i*stride+k*bytes)));}
const truckRoot=roots.find(n=>n.name==='DLK_truck'),ax=VEH.rearOverhang-VEH.rear;let stripeHits=0,whiteTriangles=0;
for(const ci of truckRoot.children){const c=J.nodes[ci];if(c.mesh===undefined)continue;for(const pr of J.meshes[c.mesh].primitives){if(J.materials[pr.material]?.name!=='DLK_Weiss')continue;const pos=values(pr.attributes.POSITION),ids=pr.indices===undefined?pos.map((_,i)=>i):values(pr.indices).map(v=>v[0]);for(let i=0;i<ids.length;i+=3){whiteTriangles++;const pts=ids.slice(i,i+3).map(j=>pos[j]),xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),zs=pts.map(p=>p[2]);if(Math.min(...xs)<ax+.50&&Math.max(...xs)>ax-.50&&Math.min(...ys)<1.02&&Math.max(...ys)>.05&&(Math.min(...zs)>1.18||Math.max(...zs)<-1.18))stripeHits++;}}}
chk(whiteTriangles>0&&stripeHits===0,`Weiße Kontur kreuzt keine hintere Radöffnung (${stripeHits} störende Dreiecke)`);
const sm=VEH.supportMount;
chk(sm.height<1&&sm.height>sm.head&&sm.side<VEH.extMin,`Stützenansatz am Fahrgestell (${sm.height} m), nicht im Geräteraum`);
const P={px:0,py:0,th:0,sup:Object.fromEntries(['VL','VR','HL','HR'].map(k=>[k,{ext:VEH.extMax}]))};
const supportBoxes=require(path.join(root,'prototypes/shared/sim.js')).vehicleContour(P).filter(b=>b.name==='Abstützung');
chk(supportBoxes.length===32&&supportBoxes.every(b=>b.z1<1), 'Eigenkontur übernimmt den abgesenkten Stützenansatz');
const kb = glb.length / 1024;
chk(tris <= C.MAX_TRIS, `Dreiecke gesamt ${Math.round(tris)} ≤ ${C.MAX_TRIS}`);
chk(kb <= C.MAX_KB, `GLB ${kb.toFixed(0)} KB ≤ ${C.MAX_KB} KB`);
chk(!(J.extensionsUsed || []).some(e => /draco|meshopt|basisu|ktx/i.test(e)), 'keine Erweiterungen, die WASM/Decoder brauchen (CSP der iOS-App)');

const js = path.join(root, 'prototypes/shared/dlk-model.js');
const emb = fs.existsSync(js) && fs.readFileSync(js, 'utf8').match(/DLK_MODEL_GLB="([^"]+)"/);
chk(emb && Buffer.from(emb[1], 'base64').equals(glb), 'dlk-model.js ist aktuell (node tools/embed-model.cjs)');

if (fail.length) { console.error(`\n${fail.length} Abweichung(en) vom Asset-Vertrag.`); process.exit(1); }
console.log('\nModell entspricht dem Asset-Vertrag.');
