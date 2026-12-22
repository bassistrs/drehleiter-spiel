// =====================================================================
//  Drehleiter.Sim · Simulationskern
//  Reine Logik ohne Darstellung: Fahrzeug, Welt, Szenarien, Aufstellung,
//  Abstützung, Kinematik, Kollisionen, Bewertung, Referenzlösung.
//  Genutzt von Spieltest 1 (2D) und dem 3D-Spike. Vorlage für den Unity-Port.
//
//  Koordinaten: x entlang der Straße, y quer (Gebäude bei kleinem y,
//  Straße bei größerem y), z nach oben. Winkel im Bogenmaß, 0 = +x.
//  Einbindung im Browser als klassisches Skript (src="../shared/sim.js") → globales DLSim,
//  oder in Node per require().
// =====================================================================
(function (root) {
const PI = Math.PI, rad = d => d * PI / 180, deg = r => r * 180 / PI;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function angDiff(a, b) { let d = (a - b) % (2 * PI); if (d > PI) d -= 2 * PI; if (d < -PI) d += 2 * PI; return d; }
function mulberry(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const axesOf = o => { const c = Math.cos(o.ang), s = Math.sin(o.ang); return [[c, s], [-s, c]]; };
function corners(o) { const [u, v] = axesOf(o); return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([i, j]) => [o.cx + u[0] * o.hl * i + v[0] * o.hw * j, o.cy + u[1] * o.hl * i + v[1] * o.hw * j]); }
function obbOverlap(a, b) {
  const ca = corners(a), cb = corners(b);
  for (const ax of [...axesOf(a), ...axesOf(b)]) {
    let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
    for (const p of ca) { const d = p[0] * ax[0] + p[1] * ax[1]; a0 = Math.min(a0, d); a1 = Math.max(a1, d); }
    for (const p of cb) { const d = p[0] * ax[0] + p[1] * ax[1]; b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
    if (a1 < b0 || b1 < a0) return false;
  }
  return true;
}
function inOBB(o, x, y, m = 0) { const [u, v] = axesOf(o), dx = x - o.cx, dy = y - o.cy; return Math.abs(dx * u[0] + dy * u[1]) <= o.hl + m && Math.abs(dx * v[0] + dy * v[1]) <= o.hw + m; }
function obbCircle(o, x, y, r) { const [u, v] = axesOf(o), dx = x - o.cx, dy = y - o.cy, lu = dx * u[0] + dy * u[1], lv = dx * v[0] + dy * v[1]; const qu = clamp(lu, -o.hl, o.hl), qv = clamp(lv, -o.hw, o.hw); return (lu - qu) ** 2 + (lv - qv) ** 2 < r * r; }
function segInOBB(o, ax, ay, bx, by) { for (let i = 0; i <= 16; i++) { const t = i / 16; if (inOBB(o, ax + (bx - ax) * t, ay + (by - ay) * t)) return true; } return false; }
function segSeg(a, b, c, d) {
  const cr = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = cr(c, d, a), d2 = cr(c, d, b), d3 = cr(a, b, c), d4 = cr(a, b, d);
  return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
}
function distSeg(px, py, s) { const [ax, ay, bx, by] = s, dx = bx - ax, dy = by - ay, t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1); return Math.hypot(ax + t * dx - px, ay + t * dy - py); }
function obbSeg(o, s) { const c = corners(o); for (let i = 0; i < 4; i++) if (segSeg(c[i], c[(i + 1) % 4], [s[0], s[1]], [s[2], s[3]])) return true; return inOBB(o, s[0], s[1]) || inOBB(o, s[2], s[3]); }

// =====================================================================
//  FAHRZEUG: Remscheider Iveco/Magirus als Größen-Vorbild.
//  Dokumentierte Außenmaße (inklusive Korb): 9,70 × 2,50 × 3,25 m;
//  3-Personen-Korb. Interne Maße, Gelenk, Winkel und Kennfelder sind
//  weiterhin Modellannahmen des Spiels, KEINE realen Herstellerdaten.
// =====================================================================
const VEH = {
  name: 'Iveco/Magirus 23/12 · Spielmodell',
  // Maßzeichnung Magirus 01/2006, S. 31–32: 1.315 + 4.815 + 1.940 = 8.070 m Fahrgestell.
  // Lage des Drehpunkts (ca. 0.49 m hinter Hinterachse), Aufbauhöhen und Gelenk weiterhin Spielannahmen.
  // Höhen (Spielannahme, aus Gesamthöhe 3,25 m abgeleitet): Fachwerk-Grundteil ca. 0,62 m hoch liegt in
  // Fahrstellung knapp über dem Fahrerhausdach (2,58 m), Leiterachse/Drehpunkt bei 2,65 m.
  len: 8.07, totalLen: 9.7, overallH: 3.25, wid: 2.5, rear: 1.45, wheelbase: 4.815, frontOverhang: 1.315, rearOverhang: 1.94,
  cab: 2.2, pivotH: 2.65, bodyTop: 2.5, cabTop: 2.58,
  // Aufbau gestuft wie beim Vorbild: Podest mit Drehkranz hinten (bis podestEnd ab Drehpunkt),
  // davor hoher Geräteraum bis bodyTop. Spielannahmen nach Fotos.
  podestTop: 1.65, podestEnd: 2.05, capacity: 3, groundMin: 0.1, groundExit: 0.35,
  Lmin: 6.0, Lmax: 26.0, arm: 4.0, bendMax: 75, aMax: 75, aMin: -17,
  korbDrop: 0.9, korbD: 1.0, korbW: 1.9, korbH: 1.1, // Korbboden unter der Spitze, Tiefe, Breite, Brüstungshöhe
  bendMinL: 7.0, // Spielmodell: Gelenkachse ist nach kurzer Teleskopfahrt frei vor dem Grundteil
  korbTol: 0.2, // angeleitert: Oberkante Korbbrüstung höchstens 20 cm von Oberkante Fenstersims
  outA: { V: 3.9, H: -1.25 },
  // Geometrie der X-Stützen (Spielannahme, lokal ab Drehkranz). Blender, Renderer und Eigenkontur teilen diese Werte.
  supportMount: { height: .76, side: .84, head: .36, width: .30, thick: .22 }, extMin: 1.0, extMax: 2.35, extHalb: 1.675, teller: 0.25,
  // Referenzradien ab Drehpunkt (S. 90): 19.75 m bei 3 Personen / voller,
  // 12.05 m bei minimaler Stützung, Laststufen-Differenzen aus Tabelle.
  // Für das Gelenkmodell nur interpolierte Spielgrenzen, kein Herstellerkennfeld.
  cap: { 1: 24.35, 2: 21.85, 3: 19.75, 4: 17.65 }, minCap: { 1: 16.65, 2: 14.15, 3: 12.05, 4: 9.95 },
  swingR: 1.4, swingZ: 2.4, // Leiterheck: Radius, Prüfhöhe gegen Baumkronen (pivotH − 0,25)
  rot: 90/19, up: 4, extSp: 0.9, bendSp: 6 // °/s, °/s, m/s, °/s
};
// Beim Einfahren taucht das Gelenkteil in den Leitersatz ein. Der Korb sitzt
// in Fahrstellung vor dem Fahrerhaus (Überhang gemäß Gesamtlänge).
// Modellmaße sind Näherungswerte, keine Hersteller-Kinematik.
const JOINT_OVERLAP = Math.max(0, Math.min(VEH.arm, VEH.Lmin + VEH.arm - (VEH.totalLen - VEH.rear - VEH.korbD)));
const JOINT_TUCK_RATIO = JOINT_OVERLAP / (VEH.bendMinL - VEH.Lmin);
function ladderJointL(L) {
  return L - JOINT_OVERLAP * clamp((VEH.bendMinL - L) / (VEH.bendMinL - VEH.Lmin), 0, 1);
}
function ladderNominalL(jointL) {
  return jointL < VEH.bendMinL ? (jointL + JOINT_TUCK_RATIO * VEH.bendMinL) / (1 + JOINT_TUCK_RATIO) : jointL;
}
function poseKinematics(p) {
  const a = rad(p.a), b = rad(p.bend), L = ladderJointL(p.L);
  const hA = L * Math.cos(a), zA = VEH.pivotH + L * Math.sin(a);
  const h = hA + VEH.arm * Math.cos(a-b), zt = zA + VEH.arm * Math.sin(a-b);
  return { hA, zA, h, zt, korbZ: zt-VEH.korbDrop };
}
// Magirus: max. Drehgeschwindigkeit eingefahren ca. 90° in 19 s.
// Abnehmende Winkelgeschwindigkeit hält die Spiel-Korbumfangsgeschwindigkeit
// bei größerer horizontaler Ausladung im selben Größenbereich.
function rotationRate(p,k=poseKinematics(p)){
  const R0=VEH.totalLen-VEH.rear, R=k.h+VEH.korbD;
  return VEH.rot*Math.min(1,R0/Math.max(R0,R));
}
function basketBox(P, p, k=poseKinematics(p)) {
  return {cx:P.px+Math.cos(p.az)*(k.h+VEH.korbD/2),cy:P.py+Math.sin(p.az)*(k.h+VEH.korbD/2),hl:VEH.korbD/2,hw:VEH.korbW/2,ang:p.az};
}
function vehicleContour(P) {
  const f=frame(P.px,P.py,P.th), a0=-VEH.rear,a1=VEH.len-VEH.rear,cab0=a1-VEH.cab;
  const box=(lo,hi,hw,z0,z1,name)=>{const [cx,cy]=f.W((lo+hi)/2,0);return {cx,cy,hl:(hi-lo)/2,hw,ang:P.th,z0,z1,name};};
  const boxes=[box(a0,a1,VEH.wid/2,.12,1.05,'Fahrgestell'),
    box(a0,VEH.podestEnd,VEH.wid/2,1.0,VEH.podestTop,'Podest'),
    box(VEH.podestEnd,cab0,VEH.wid/2,1.0,VEH.bodyTop,'Aufbau'),
    box(cab0,a1,VEH.wid/2,0.82,VEH.cabTop,'Führerhaus')];
  // Stützen: der Balken und Fußteller sind Teile der Eigenkontur.
  for(const key of SUPS) if(P.sup?.[key]){
    const a=VEH.outA[key[0]], sign=key[1]==='L'?-1:1, ext=P.sup[key].ext;
    const m=VEH.supportMount,start=m.side;
    for(let i=0;i<=6;i++){
      const t=i/6,[cx,cy]=f.W(a,sign*(start+(ext-start)*t));
      boxes.push({cx,cy,hl:.16,hw:Math.max(.15,(ext-start)/12+.07),ang:P.th,z0:Math.max(0,m.height+(m.head-m.height)*t-.16),z1:m.height+(m.head-m.height)*t+.16,name:'Abstützung'});
    }
    const [cx,cy]=f.W(a,sign*ext);
    boxes.push({cx,cy,hl:VEH.teller,hw:VEH.teller,ang:P.th,z0:0,z1:.38,name:'Abstützung'});
  }
  return boxes;
}
// A standing avatar is a small disc, not a point. Use the same body and
// support geometry as the ladder's own contour check.
function walkBlocked(S,x,y,P=null,pose=null,boxes=P?vehicleContour(P):[]){
  if(x < -8 || x > S.W+8 || y < -2 || y > S.H+8)return true;
  for(const b of S.buildings)if(inOBB(b,x,y,.25))return true;
  for(const c of S.cars)if(inOBB(c,x,y,.25))return true;
  for(const t of S.trees)if(Math.hypot(x-t.x,y-t.y)<.45)return true;
  for(const f of S.fences)if(distSeg(x,y,f)<.25)return true;
  for(const l of S.lamps)if(Math.hypot(x-l[0],y-l[1])<.32)return true;
  for(const b of boxes)if(b.z0<1.9&&b.z1>0&&inOBB(b,x,y,.25))return true;
  if(P&&pose){
    const k=poseKinematics(pose);
    if(k.korbZ<1.9&&k.korbZ+VEH.korbH>0&&inOBB(basketBox(P,pose,k),x,y,.25))return true;
  }
  return false;
}
function walkExit(S,P,pose,boxes=vehicleContour(P)){
  const f=frame(P.px,P.py,P.th),door=VEH.len-VEH.rear-VEH.cab*.5;
  const free=(x,y)=>x>=.35&&x<=S.W-.35&&y>=.35&&y<=S.H-.35&&!walkBlocked(S,x,y,P,pose,boxes);
  const canStep=(x,y)=>[[.45,0],[-.45,0],[0,.45],[0,-.45]].some(([dx,dy])=>free(x+dx,y+dy)&&free(x+dx*.5,y+dy*.5));
  // Driver door first, then passenger side and free space around the body.
  const candidates=[];
  for(const side of [-1,1])for(const offset of [1.85,2.2,2.6,3.1,3.7,4.4])for(const a of [door,door+.7,door-.6,door+1.4])candidates.push(f.W(a,side*offset));
  for(let r=1.5;r<=10;r+=.4)for(let n=0;n<24;n++)candidates.push([P.px+Math.cos(n*PI/12)*r,P.py+Math.sin(n*PI/12)*r]);
  const xy=candidates.find(([x,y])=>free(x,y)&&canStep(x,y));
  if(!xy)return null;
  const [x,y]=xy;
  // Face along a free walking direction immediately after exiting, so an
  // upward joystick motion does not simply push against the cab door.
  const dirs=[P.th,P.th+PI,Math.atan2(y-P.py,x-P.px),0,PI/2,PI,-PI/2];
  const yaw=dirs.find(th=>free(x+.45*Math.cos(th),y+.45*Math.sin(th))&&free(x+.22*Math.cos(th),y+.22*Math.sin(th)))??P.th;
  return {x,y,yaw,pitch:.04};
}
// Modellierter, dreidimensionaler Eigenkonturschutz; der Drehpunkt selbst
// gehört zur Lagerung. Korb und bewegliche Leiterteile dürfen den Aufbau
// und die Abstützung nicht durchdringen.
function ownContour(P,p,k=poseKinematics(p),boxes=vehicleContour(P)) {
  const u=[Math.cos(p.az),Math.sin(p.az)],v=[-u[1],u[0]], bb=basketBox(P,p,k);
  for(const b of boxes){
    if(k.korbZ<b.z1+.03 && k.korbZ+VEH.korbH>b.z0-.025 && obbOverlap({...bb,hl:bb.hl+.03,hw:bb.hw+.03},b))return b.name;
  }
  const mainL=p.L, a=rad(p.a);
  // Sample the whole moving main ladder, including its overlap with the arm.
  const segments=[[.65*Math.cos(a),VEH.pivotH+.65*Math.sin(a),mainL*Math.cos(a),VEH.pivotH+mainL*Math.sin(a),.53],
    [k.hA,k.zA,k.h,k.zt,.32]];
  for(const [x0,z0,x1,z1,w] of segments){
    const n=Math.max(2,Math.ceil(Math.hypot(x1-x0,z1-z0)/.22));
    for(let i=0;i<=n;i++){
      const t=i/n,h=x0+(x1-x0)*t,z=z0+(z1-z0)*t;
      for(const b of boxes){
        if(z-.045>=b.z1||z+.24<=b.z0)continue;
        for(const lateral of [-w,0,w]){
          const x=P.px+u[0]*h+v[0]*lateral,y=P.py+u[1]*h+v[1]*lateral;
          if(inOBB(b,x,y,.025))return b.name;
        }
      }
    }
  }
  return null;
}
function pickupContact(S,P,p,person,k=poseKinematics(p)) {
  const f=S.facades[person.fi],bb=basketBox(P,p,k), pts=corners(bb);
  const ds=pts.map(([x,y])=>[(x-f.p0[0])*f.n[0]+(y-f.p0[1])*f.n[1],(x-f.p0[0])*f.td[0]+(y-f.p0[1])*f.td[1]]);
  const gap=Math.min(...ds.map(x=>x[0])), close=ds.filter(x=>x[0]<=gap+.45);
  // Include interpolated edge points for angled contact.
  for(let i=0;i<4;i++)for(let j=1;j<5;j++){
    const a=ds[i],b=ds[(i+1)%4],q=j/5,d=a[0]+(b[0]-a[0])*q;
    if(d<=gap+.45)close.push([d,a[1]+(b[1]-a[1])*q]);
  }
  const ts=close.map(x=>x[1]), overlap=Math.min(Math.max(...ts),person.t+WIN/2)-Math.max(Math.min(...ts),person.t-WIN/2);
  const delta=k.korbZ+VEH.korbH-brZ(B(S,person.b),person.floor);
  const near=gap>=.08 && gap<=.8 && overlap>=.45 && Math.abs(delta)<1.9;
  return {near,aligned:near&&Math.abs(delta)<=VEH.korbTol,delta,gap,overlap};
}
function groundClear(S,P,x,y,r=.28,boxes=vehicleContour(P)){
  if(x<r||x>S.W-r||y<r||y>S.H-r)return false;
  if(S.buildings.some(b=>inOBB(b,x,y,r))||S.cars.some(c=>inOBB(c,x,y,r)))return false;
  if(S.trees.some(t=>Math.hypot(x-t.x,y-t.y)<.45+r)||S.lamps.some(l=>Math.hypot(x-l[0],y-l[1])<.25+r))return false;
  if(S.fences.some(f=>distSeg(x,y,f)<r)||boxes.some(b=>inOBB(b,x,y,r)))return false;
  return true;
}
function groundExitPoints(S,P,p,count,k=poseKinematics(p),boxes=vehicleContour(P)){
  if(count<1||k.korbZ<VEH.groundMin-.015||k.korbZ>VEH.groundExit||ownContour(P,p,k,boxes))return null;
  const bb=basketBox(P,p,k),u=[Math.cos(p.az),Math.sin(p.az)],v=[-u[1],u[0]];
  if(![...corners(bb),[bb.cx,bb.cy]].every(([x,y])=>groundClear(S,P,x,y,.035,boxes)))return null;
  const candidates=[[1.15,.5],[1.15,-.5],[.15,1.45],[.15,-1.45],[1.65,0],[-.65,1.45],[-.65,-1.45]];
  const points=[];
  for(const [a,b] of candidates){
    const x=bb.cx+u[0]*a+v[0]*b,y=bb.cy+u[1]*a+v[1]*b;
    if(groundClear(S,P,x,y,.3,boxes)&&points.every(q=>Math.hypot(q[0]-x,q[1]-y)>=.65)){
      points.push([x,y]);if(points.length===count)return points;
    }
  }
  return null;
}

const SUPS = ['VL', 'VR', 'HL', 'HR'], SUPNAME = { VL: 'vorne links', VR: 'vorne rechts', HL: 'hinten links', HR: 'hinten rechts' };
const extName = e => e >= VEH.extMax - 0.01 ? 'voll' : e <= VEH.extMin + 0.01 ? 'Kontur' : Math.abs(e - VEH.extHalb) < 0.01 ? 'halb' : '';
const TIME = { drive: 4, setup: 75, abbau: 60, wenden: 60, plate: 15, approach: 15, take: 30, drop: 20, gojack: 360, trupp: 240 };
const TRUPP = { maxBr: 7.2, score: 90 };
const GAP = 0.3, WIN = 1.2;

// =====================================================================
//  WELT: Bau-Helfer
// =====================================================================
const ZT = {
  grass: { drive: 'no', tel: 'warn', col: '#4c6b43', dwhy: 'der Grünfläche' }, garden: { drive: 'no', tel: 'warn', col: '#4f7a43', dwhy: 'dem Vorgarten' },
  sidewalk: { drive: 'no', tel: 'no', col: '#9b9890', why: 'Teller auf dem Gehweg', dwhy: 'dem Gehweg' }, road: { drive: 'ok', tel: 'ok', col: '#3a3e44' },
  building: { drive: 'no', tel: 'no', col: '#2b2f35', why: 'Gebäude im Weg', dwhy: 'im Gebäude' }, path: { drive: 'no', tel: 'no', col: '#8a8378', why: 'Teller auf dem Gehweg', dwhy: 'dem Gehweg' }
};
const CAR_COL = ['#3b6fb6', '#c9c9c4', '#2f2f33', '#8a3a2e', '#5b7a3c', '#d9c25a'];

function makeStreet(o) {
  const { W, F, g = 0, sw1 = 3, rw = 7, sw2 = 3 } = o;
  const y1 = F + g, y2 = y1 + sw1, y3 = y2 + rw, y4 = y3 + sw2, H = y4 + 1;
  const S = { W, H, zones: [{ x0: 0, y0: 0, x1: W, y1: H, t: 'grass' }], curbs: [], roads: [], fences: [], buildings: [], cars: [], moved: [], trees: [], lamps: [], manholes: [], pSpec: [], sSpec: [], y: { F, y1, y2, y3, y4 } };
  if (g) S.zones.push({ x0: 0, y0: F, x1: W, y1: y1, t: 'garden' });
  S.zones.push({ x0: 0, y0: y1, x1: W, y1: y2, t: 'sidewalk' }, { x0: 0, y0: y2, x1: W, y1: y3, t: 'road' }, { x0: 0, y0: y3, x1: W, y1: y4, t: 'sidewalk' });
  S.roads.push({ x0: 0, y0: y2, x1: W, y1: y3, h: 0, axis: 'x', c: y2 + rw / 2 });
  S.curbs.push([0, y3, W, y3]);
  if (o.side) {
    const { x: xs, rw: r2, sw: s2 } = o.side;
    S.zones.push({ x0: xs - s2, y0: 0, x1: xs + r2 + s2, y1: y2, t: 'sidewalk' }, { x0: xs, y0: 0, x1: xs + r2, y1: y2, t: 'road' });
    S.roads.push({ x0: xs, y0: 0, x1: xs + r2, y1: y2, h: -PI / 2, axis: 'y', c: xs + r2 / 2 });
    S.curbs.push([0, y2, xs, y2], [xs + r2, y2, W, y2], [xs, 0, xs, y2], [xs + r2, 0, xs + r2, y2]);
    S.side = o.side;
  } else S.curbs.push([0, y2, W, y2]);
  if (g) { const gt = o.gate || [W / 2, W / 2 + 2]; S.fences.push([0, y1, gt[0], y1], [gt[1], y1, W, y1]); S.zones.push({ x0: gt[0], y0: F, x1: gt[1], y1: y1, t: 'path' }); S.gate = gt; }
  S.entry = { x: -5.5, y: y2 + rw * 0.72, h: 0 };
  S.start = [2, y2 + rw * 0.4];
  return S;
}
const car = (x, y, ang = 0, c = 0, tall = false) => ({ cx: x, cy: y, hl: tall ? 2.35 : 2.2, hw: tall ? 0.95 : 0.9, ang, col: CAR_COL[c % CAR_COL.length], tall });
// Räder eines Fahrzeugs (lokal ±1,45 m längs, ±0,7 m quer)
const wheels = c => { const [u, v] = axesOf(c); return [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([i, j]) => [c.cx + u[0] * 1.45 * i + v[0] * 0.7 * j, c.cy + u[1] * 1.45 * i + v[1] * 0.7 * j]); };
const tree = (x, y, r = 3, hc = 7.5, rv = 2.8) => ({ x, y, r, hc, rv });

function finalize(S) {
  S.buildings.forEach((b, i) => { b.i = i; b.ang = 0; b.cx = (b.x0 + b.x1) / 2; b.cy = (b.y0 + b.y1) / 2; b.hl = (b.x1 - b.x0) / 2; b.hw = (b.y1 - b.y0) / 2; b.axisSp = b.axisSp || 3; S.zones.push({ x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, t: 'building' }); });
  S.facades = [];
  const EDGES = { S: [0, 1], N: [0, -1], E: [1, 0], W: [-1, 0] };
  S.buildings.forEach(b => {
    for (const [e, n] of Object.entries(EDGES)) {
      if (e === 'N' && b.y0 <= 0.01) continue; if (e === 'W' && b.x0 <= 0.01) continue; if (e === 'E' && b.x1 >= S.W - 0.01) continue; if (e === 'S' && b.y1 >= S.H - 0.01) continue;
      const td = [n[1], -n[0]];
      const p0 = { S: [b.x0, b.y1], N: [b.x1, b.y0], E: [b.x1, b.y1], W: [b.x0, b.y0] }[e];
      const len = (e === 'S' || e === 'N') ? b.x1 - b.x0 : b.y1 - b.y0;
      // Abschnitte, an die ein anderes Gebäude direkt anschließt (Risalit, Nachbarhaus)
      const cov = [];
      for (const o of S.buildings) {
        if (o === b) continue;
        if (e === 'S' && Math.abs(o.y0 - b.y1) < 0.05) cov.push([o.x0 - b.x0, o.x1 - b.x0]);
        if (e === 'N' && Math.abs(o.y1 - b.y0) < 0.05) cov.push([b.x1 - o.x1, b.x1 - o.x0]);
        if (e === 'E' && Math.abs(o.x0 - b.x1) < 0.05) cov.push([b.y1 - o.y1, b.y1 - o.y0]);
        if (e === 'W' && Math.abs(o.x1 - b.x0) < 0.05) cov.push([o.y0 - b.y0, o.y1 - b.y0]);
      }
      const c2 = cov.map(([a, z]) => [Math.max(0, a), Math.min(len, z)]).filter(([a, z]) => z > a);
      if (c2.some(([a, z]) => a <= 0.01 && z >= len - 0.01)) continue;
      const axes = []; for (let t = 1.5; t <= len - 1.0 + 1e-6; t += b.axisSp) if (!c2.some(([a, z]) => t > a - 0.9 && t < z + 0.9)) axes.push(t);
      if (!axes.length) continue;
      const nm = e === 'S' ? 'Straßenseite' : e === 'N' ? 'Rückseite' : (e === 'E' ? 'Giebelseite Ost' : 'Giebelseite West');
      S.facades.push({ i: S.facades.length, b: b.i, e, n, td, p0, len, axes, cov: c2, name: b.part ? `${b.part} ${e === 'S' ? 'vorn' : e === 'E' ? 'Ostseite' : 'Westseite'}` : nm });
    }
  });
  const fIdx = (b, e) => S.facades.findIndex(f => f.b === b && f.e === e);
  const snap = (f, at) => { const t0 = (f.e === 'S' || f.e === 'N') ? (at - f.p0[0]) * f.td[0] : (at - f.p0[1]) * f.td[1]; return f.axes.reduce((a, t) => Math.abs(t - t0) < Math.abs(a - t0) ? t : a, f.axes[0]); };
  const pt = (f, t) => [f.p0[0] + f.td[0] * t, f.p0[1] + f.td[1] * t];
  S.persons = S.pSpec.map((p, k) => { const fi = fIdx(p.b || 0, p.edge || 'S'), f = S.facades[fi], t = snap(f, p.at); return { id: 'ABCDE'[k], fi, b: f.b, t, floor: p.floor, W: pt(f, t) }; });
  S.smoke = S.sSpec.map(s => { const fi = fIdx(s.b || 0, s.edge || 'S'), f = S.facades[fi], t = snap(f, s.at); return { fi, b: f.b, t, floor: s.floor, fire: !!s.fire, W: pt(f, t) }; });
  return S;
}
const B = (S, i) => S.buildings[i];
const brZ = (b, n) => b.sockel + n * b.floorH + 0.9;
const winTop = (b, n) => b.sockel + n * b.floorH + (b.type === 'Altbau' ? 2.9 : 2.3);
const roofZ = b => b.sockel + b.floors * b.floorH;
function zoneAt(S, x, y) { for (let i = S.zones.length - 1; i >= 0; i--) { const z = S.zones[i]; if (x >= z.x0 && x <= z.x1 && y >= z.y0 && y <= z.y1) return z.t; } return 'grass'; }
// Trupp mit Steckleiter: Brüstung bis 7,2 m und Fenster von außen zugänglich
function truppOk(S, p) {
  const f = S.facades[p.fi], b = B(S, p.b);
  if (brZ(b, p.floor) > TRUPP.maxBr) return false;
  const z = zoneAt(S, p.W[0] + f.n[0] * 1.2, p.W[1] + f.n[1] * 1.2);
  return z !== 'building';
}

// =====================================================================
//  SZENARIEN (Designregel: jedes Szenario ist von einer Stellung lösbar,
//  Personen bis 2. OG ggf. mit Trupp und Steckleiter)
// =====================================================================
const SCEN_DEFS = [
  () => { const S = makeStreet({ W: 50, F: 10, sw1: 3, rw: 7, sw2: 3 });
    Object.assign(S, { id: 'neubau', name: 'Neubau, freie Straße', diff: 'leicht', tags: ['1 Person'], text: 'Zimmerbrand in Mehrfamilienhaus. Person am Fenster im 3. OG, Treppenraum verraucht.',
      tips: ['Wie hoch liegt die Brüstung im 3. OG? Schau dir die Fassade an.', 'Stützteller nur auf der Fahrbahn. Parkende Autos gegenüber: notfalls einzelne Stützen kürzer.', 'Frontal anleitern bringt die meisten Punkte.'] });
    S.buildings.push({ x0: 4, y0: 0, x1: 46, y1: 10, floors: 5, floorH: 2.8, sockel: 0.4, type: 'Neubau' });
    S.pSpec.push({ at: 23.5, floor: 3 });
    S.cars.push(...[8, 13.2, 31, 36.3, 43].map((x, i) => car(x, 18.9, 0, i)));
    S.lamps.push([19.5, 12.6], [37, 12.6]); S.manholes.push([23.5, 16.6]);
    return finalize(S); },
  () => { const S = makeStreet({ W: 50, F: 10, sw1: 2.5, rw: 8, sw2: 2.5 });
    Object.assign(S, { id: 'altbau', name: 'Altbau mit Rauch, Parkstreifen', diff: 'mittel', tags: ['1 Person'], text: 'Wohnungsbrand im 2. OG, Rauch aus dem Fenster. Person ruft am Fenster im 3. OG daneben.',
      tips: ['Altbau: hohe Geschosse und Hochparterre. Höhe nicht unterschätzen.', 'Nicht durch die Rauchfahne anleitern.', 'Die X-Abstützung kann hohe Fahrzeuge (SUV) unterfahren, normale Pkw nicht. Der Teller darf kein Rad treffen.'] });
    S.buildings.push({ x0: 3, y0: 0, x1: 47, y1: 10, floors: 4, floorH: 3.5, sockel: 1.0, type: 'Altbau' });
    S.pSpec.push({ at: 19.5, floor: 3 }); S.sSpec.push({ at: 22.5, floor: 2 });
    S.cars.push(...[3.5, 8.8, 14, 26.5, 31.8, 37, 42.5].map((x, i) => car(x, 13.6, 0, i, x === 14)), car(19, 19.4, 0, 3, true), car(30, 19.4, 0, 1));
    S.lamps.push([11.5, 11], [29, 11]); S.manholes.push([20.5, 17.2], [36, 16]);
    return finalize(S); },
  () => { const S = makeStreet({ W: 50, F: 6, g: 6, gate: [27.5, 29.5], sw1: 3, rw: 7, sw2: 3 });
    Object.assign(S, { id: 'allee', name: 'Allee mit Vorgarten, 4. OG', diff: 'schwer', tags: ['1 Person'], text: 'Kellerbrand, Treppenraum unpassierbar. Person am Fenster im 4. OG. Vorgärten und Straßenbäume.',
      tips: ['Die Baumkronen hängen über Gehweg und Straße. Wo ist die Lücke?', 'Großer Abstand zur Fassade: Lastmoment beachten.', 'Das Gelenkteil kann über Hindernisse greifen.'] });
    S.buildings.push({ x0: 3, y0: 0, x1: 47, y1: 6, floors: 6, floorH: 3.0, sockel: 0.5, type: 'Neubau' });
    S.pSpec.push({ at: 25.5, floor: 4 }); S.sSpec.push({ at: 28.5, floor: 0 });
    S.trees.push(...[6, 14, 22, 30, 38, 46].map(x => tree(x, 14.2, 3.2, 7.5, 3.0)));
    S.lamps.push([10, 12.4], [34, 12.4]); S.manholes.push([25.5, 18.6], [18, 17]);
    S.cars.push(car(9, 20.9, 0, 1), car(40, 20.9, 0, 2));
    return finalize(S); },
  () => { const S = makeStreet({ W: 50, F: 12, sw1: 3, rw: 7, sw2: 3, side: { x: 34, rw: 6, sw: 2.5 } });
    Object.assign(S, { id: 'eckhaus', name: 'Eckhaus mit Giebelseite', diff: 'mittel', tags: ['3 Personen', 'Giebelseite', 'Trupp'], text: 'Brand im Eckhaus. Personen an der Straßenseite im 3. OG und im 1. OG sowie an der Giebelseite zur Seitenstraße im 4. OG.',
      tips: ['Beide oberen Personen sind von einer Stellung an der Ecke erreichbar: frontal und in Vertikalflucht.', 'Die Person im 1. OG kann der Trupp mit der Steckleiter übernehmen.', 'Das Leiterheck schwenkt beim Drehen über die Fahrzeugkontur hinaus.'] });
    S.buildings.push({ x0: 3, y0: 0, x1: 31.5, y1: 12, floors: 5, floorH: 3.0, sockel: 0.6, type: 'Neubau' }, { x0: 42.5, y0: 0, x1: 50, y1: 12, floors: 3, floorH: 3.0, sockel: 0.5, type: 'Neubau' });
    S.pSpec.push({ at: 27, floor: 3 }, { edge: 'E', at: 7.5, floor: 4 }, { at: 10.5, floor: 1 });
    S.sSpec.push({ at: 16.5, floor: 2 });
    S.cars.push(car(6, 20.9, 0, 0), car(12, 20.9, 0, 3), car(24, 20.9, 0, 1), car(46, 20.9, 0, 2), car(5, 16.1, 0, 4), car(15.5, 16.1, 0, 5), car(21, 16.1, 0, 1), car(38.9, 3, PI / 2, 2), car(38.9, 8.5, PI / 2, 0));
    S.lamps.push([29, 12.6], [41.5, 6]); S.manholes.push([37, 10], [14, 18]);
    return finalize(S); },
  () => { const S = makeStreet({ W: 50, F: 10, sw1: 3, rw: 7.5, sw2: 3 });
    Object.assign(S, { id: 'risalit', name: 'Wohnblock mit Risalit', diff: 'mittel', tags: ['2 Personen', 'Horizontalflucht'], text: 'Brand im Treppenraum. Eine Person am Risalit im 4. OG, eine im 3. OG direkt daneben, zurückgesetzt hinter der Gebäudekante.',
      tips: ['Die zurückgesetzte Person erreichst du an der Risalitkante vorbei: Horizontalflucht.', 'Beide Personen sind von einer Stellung erreichbar.', 'Vor dem Haus liegt Rasen: keine Stützteller ohne Unterlegplatte.'] });
    S.buildings.push({ x0: 4, y0: 0, x1: 46, y1: 7.5, floors: 5, floorH: 3.0, sockel: 0.5, type: 'Neubau' }, { x0: 20, y0: 7.5, x1: 28.5, y1: 10, floors: 5, floorH: 3.0, sockel: 0.5, type: 'Neubau', part: 'Risalit' });
    S.pSpec.push({ b: 1, at: 24.5, floor: 4 }, { at: 29.5, floor: 3 });
    S.sSpec.push({ at: 13, floor: 2 });
    S.cars.push(...[6, 11.3, 36, 41.5].map((x, i) => car(x, 14.1, 0, i)), ...[8, 17, 33, 45].map((x, i) => car(x, 19.4, 0, i + 2)));
    S.lamps.push([17, 12.6], [40, 12.6]); S.manholes.push([28, 16.5]);
    return finalize(S); },
  () => { const S = makeStreet({ W: 50, F: 8, sw1: 3.5, rw: 7, sw2: 3 });
    Object.assign(S, { id: 'drei', name: 'Lange Front, vier Personen', diff: 'schwer', tags: ['4 Personen', 'Trupp', 'Go-Jacks'], text: 'Brand im 2. OG eines langen Wohnblocks. Drei Personen nebeneinander im 3. bis 5. OG, eine weitere im 1. OG.',
      tips: ['Die drei oberen Personen sind von einer Stellung erreichbar, wenn du die Mitte triffst.', 'Ein parkendes Auto steht genau vor der Mitte. Go-Jacks kosten Zeit, bringen aber Platz.', 'Die Person im 1. OG ist ein Fall für den Trupp mit Steckleiter.'] });
    S.buildings.push({ x0: 2, y0: 0, x1: 48, y1: 8, floors: 6, floorH: 3.0, sockel: 0.5, type: 'Neubau' });
    S.pSpec.push({ at: 21.5, floor: 4 }, { at: 24.5, floor: 5 }, { at: 27.5, floor: 3 }, { at: 39.5, floor: 1 });
    S.sSpec.push({ at: 30.5, floor: 2 });
    S.trees.push(tree(14, 10.3, 2.8, 7, 2.6), tree(35, 10.3, 2.8, 7, 2.6));
    S.cars.push(...[4, 9.5, 24.5, 42, 47.5].map((x, i) => car(x, 12.6, 0, i)), ...[7, 18, 31, 44].map((x, i) => car(x, 17.4, 0, i + 2)));
    S.lamps.push([19, 11.1], [44, 11.1]); S.manholes.push([24.5, 15], [40, 14]);
    return finalize(S); }
];

function genScenario(seed) {
  const r = mulberry(seed), uni = (a, b) => a + (b - a) * r(), rd = v => Math.round(v * 2) / 2, pick = a => a[Math.floor(r() * a.length)];
  const corner = r() < 0.4, risalit = !corner && r() < 0.35, type = r() < 0.45 ? 'Altbau' : 'Neubau';
  const floorH = Math.round((type === 'Altbau' ? uni(3.3, 3.7) : uni(2.7, 3.0)) * 10) / 10, sockel = type === 'Altbau' ? uni(0.8, 1.3) : uni(0.3, 0.6);
  let floors = 3 + Math.floor(r() * 4); while (sockel + (floors - 1) * floorH + 0.9 > 21) floors--;
  const g = corner || risalit ? 0 : (r() < 0.35 ? Math.round(uni(3, 6)) : 0);
  const sw1 = rd(uni(2.5, 3.5)), rw = rd(uni(6, 8.5)), sw2 = rd(uni(2.5, 3));
  const F = corner ? 12 : (g ? 6 : Math.round(uni(9, 11)));
  const side = corner ? { x: Math.round(uni(28, 36)), rw: rd(uni(5.5, 7)), sw: 2.5 } : null;
  const gate = g ? [Math.round(uni(6, 40)), 0] : null; if (gate) gate[1] = gate[0] + 2;
  const S = makeStreet({ W: 50, F, g, gate, sw1, rw, sw2, side });
  const { y1, y2, y3 } = S.y;
  const x0 = Math.round(uni(1, 4)), x1 = corner ? side.x - side.sw : 50 - Math.round(uni(1, 4));
  let rx0 = 0, rx1 = 0, dep = 0;
  if (risalit) {
    dep = rd(uni(1.5, 3)); rx0 = Math.round(uni(x0 + 8, x1 - 18)); rx1 = rx0 + Math.round(uni(6, 10));
    S.buildings.push({ x0, y0: 0, x1, y1: F - dep, floors, floorH, sockel, type }, { x0: rx0, y0: F - dep, x1: rx1, y1: F, floors, floorH, sockel, type, part: 'Risalit' });
  } else S.buildings.push({ x0, y0: 0, x1, y1: F, floors, floorH, sockel, type });
  if (corner) S.buildings.push({ x0: side.x + side.rw + side.sw, y0: 0, x1: 50, y1: F, floors: 2 + Math.floor(r() * 3), floorH: 3, sockel: 0.5, type: 'Neubau' });
  const opening = x => corner && x > side.x - 1.5 && x < side.x + side.rw + 1.5;
  const row = (y, prob) => { if (r() > prob) return; let x = uni(1, 6); while (x < 48) { if (!opening(x)) S.cars.push(car(x, y, 0, Math.floor(r() * 6))); x += 4.4 + (r() < 0.3 ? uni(6, 12) : uni(0.6, 2.5)); } };
  row(y2 + 1.1, 0.55); row(y3 - 1.1, 0.8);
  if (corner && r() < 0.8) { let y = uni(1.5, 3.5); while (y < y2 - 3) { S.cars.push(car(side.x + side.rw - 1.1, y, PI / 2, Math.floor(r() * 6))); y += 4.4 + uni(0.6, 4); } }
  if (r() < 0.45) { const ty = g ? F + g * 0.6 : y1 + sw1 * 0.55, rr = uni(2.4, 3.4), hc = uni(6, 8); let x = uni(3, 8); while (x < 48) { if (!opening(x) && !(g && x > gate[0] - 1 && x < gate[1] + 1)) S.trees.push(tree(x, ty, rr, hc, 2.6)); x += uni(7, 10); } }
  let lx = uni(5, 12); while (lx < 48) { if (!opening(lx) && !S.trees.some(t => Math.abs(t.x - lx) < 2)) S.lamps.push([lx, y2 - 0.4]); lx += uni(14, 22); }
  if (corner) S.lamps.push([side.x - 0.4, uni(3, 9)]);
  const nm = 1 + Math.floor(r() * 3); for (let k = 0; k < nm; k++) S.manholes.push([uni(4, 46), uni(y2 + 1.5, y3 - 1.5)]);
  // Personen als Gruppe, die von einer Stellung erreichbar sein soll
  const hiFloor = () => Math.max(2, Math.min(floors - 1, 2 + Math.floor(r() * (floors - 2))));
  const used = new Set(), add = (p) => { const k = (p.b || 0) + p.edge + Math.round(p.at / 3) + '-' + p.floor; if (!used.has(k)) { used.add(k); S.pSpec.push(p); } };
  const n = 1 + Math.floor(r() * 3);
  if (corner) {
    const opts = [() => ({ edge: 'S', at: uni(x1 - 7, x1 - 1.5), floor: hiFloor() }), () => ({ edge: 'E', at: uni(F - 7, F - 1.5), floor: hiFloor() })];
    for (let k = 0; k < n; k++) add(opts[k % 2]());
  } else if (risalit) {
    add({ b: 1, edge: 'S', at: uni(rx0 + 1.5, rx1 - 1.5), floor: hiFloor() });
    if (n > 1) add({ edge: 'S', at: r() < 0.5 ? rx1 + 1.6 : rx0 - 1.6, floor: hiFloor() });
    if (n > 2) add({ b: 1, edge: 'S', at: uni(rx0 + 1.5, rx1 - 1.5), floor: hiFloor() });
  } else {
    const cx = uni(x0 + 8, x1 - 8);
    for (let k = 0; k < n; k++) add({ edge: 'S', at: cx + pick([-3, 0, 3]) + (k - 1) * 3, floor: hiFloor() });
  }
  if (r() < 0.3) add({ edge: 'S', at: risalit ? (r() < 0.5 ? uni(x0 + 2, rx0 - 3) : uni(rx1 + 3, x1 - 2)) : uni(x0 + 2, x1 - 2), floor: 1 });
  const ns = Math.floor(r() * 3);
  for (let k = 0; k < ns && S.pSpec.length; k++) { const p = pick(S.pSpec); const dd = [-3, 3, 0][Math.floor(r() * 3)]; const fl = dd === 0 ? p.floor - 1 : p.floor - (r() < 0.5 ? 1 : 0); if (fl >= 0) S.sSpec.push({ b: p.b, edge: p.edge, at: p.at + dd, floor: fl, fire: r() < 0.25 }); }
  const np = S.pSpec.length;
  Object.assign(S, { id: 'zufall-' + seed, seed, name: 'Zufallseinsatz #' + seed, diff: 'zufällig', tags: [np + (np > 1 ? ' Personen' : ' Person'), corner ? 'Eckhaus' : risalit ? 'Risalit' : 'Straße'],
    text: `${type} mit ${floors} Geschossen${corner ? ' an einer Straßenecke' : ''}${risalit ? ' mit Risalit' : ''}${g ? ' mit Vorgarten' : ''}. ${np} ${np > 1 ? 'Personen an Fenstern' : 'Person am Fenster'}${S.sSpec.length ? ', Rauchentwicklung' : ''}.`, tips: ['Zufällig erzeugtes Layout, von einer Stellung lösbar (ggf. mit Trupp). Die Seed-Nummer steht im kopierten Ergebnis.'] });
  return finalize(S);
}

// =====================================================================
//  SIM-CORE
// =====================================================================
function frame(px, py, th) { const u = [Math.cos(th), Math.sin(th)], v = [-u[1], u[0]]; return { u, v, W: (a, l) => [px + u[0] * a + v[0] * l, py + u[1] * a + v[1] * l] }; }
function roadAt(S, x, y) { for (let i = S.roads.length - 1; i >= 0; i--) { const r = S.roads[i]; if (x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1) return r; } return S.roads[0]; }
const partAt = a => a < 1.3 ? 'Heck' : a < VEH.len - VEH.rear - VEH.cab ? 'Aufbau' : 'Führerhaus';
function bodyParts(f, th) {
  const a0 = -VEH.rear, a1 = VEH.len - VEH.rear;
  const mk = (s0, s1, name) => { const [cx, cy] = f.W((s0 + s1) / 2, 0); return { cx, cy, hl: (s1 - s0) / 2, hw: VEH.wid / 2, ang: th, name, s0, s1 }; };
  return [mk(a0, 1.3, 'Heck'), mk(1.3, a1 - VEH.cab, 'Aufbau'), mk(a1 - VEH.cab, a1, 'Führerhaus')];
}

// Slow manoeuvring model: integrate about the rear axle, not the turntable.
const DRIVE={maxSpeed:1.4,maxSteer:rad(35),positionTol:.45,angleTol:rad(6)};
function driveAdvance(p, metres, steer){
  const axle=VEH.rearOverhang-VEH.rear, k=Math.tan(clamp(steer,-1,1)*DRIVE.maxSteer)/VEH.wheelbase;
  const th=angDiff(p.th+metres*k,0);
  const ax=p.x+axle*Math.cos(p.th),ay=p.y+axle*Math.sin(p.th);
  const dx=Math.abs(k)<1e-8?metres*Math.cos(p.th):(Math.sin(th)-Math.sin(p.th))/k;
  const dy=Math.abs(k)<1e-8?metres*Math.sin(p.th):(Math.cos(p.th)-Math.cos(th))/k;
  return {x:ax+dx-axle*Math.cos(th),y:ay+dy-axle*Math.sin(th),th};
}
function driveIssue(S,p){
  const {x,y,th}=p,f=frame(x,y,th),[cx,cy]=f.W(VEH.len/2-VEH.rear,0);
  const body={cx,cy,hl:VEH.len/2,hw:VEH.wid/2,ang:th};
  const basket=basketBox({px:x,py:y,th},{az:th,a:0,L:VEH.Lmin,bend:0});
  for(const o of [body,basket]){
    if(corners(o).some(([a,b])=>a<0||a>S.W||b<0||b>S.H))return 'Spielfeldrand';
    for(const b of S.buildings)if(obbOverlap(o,b))return 'Gebäude';
    for(const t of S.trees)if(obbCircle(o,t.x,t.y,.45))return 'Baum';
    for(const l of S.lamps)if(obbCircle(o,l[0],l[1],.25))return 'Laterne';
    for(const c of S.cars)if((o===body||c.tall)&&obbOverlap(o,c))return 'Parkendes Auto';
    for(const fs of S.fences)if(o===body&&obbSeg(o,fs))return 'Zaun';
  }
  for(let i=0;i<=5;i++)for(let j of [-1,0,1]){
    const [a,b]=f.W(-VEH.rear+VEH.len*i/5,j*VEH.wid/2);
    if(ZT[zoneAt(S,a,b)].drive==='no')return 'Fahrbahn verlassen';
  }
  return null;
}
function driveSegment(S,p,metres,steer){
  const n=Math.max(1,Math.ceil(Math.abs(metres)/.35));
  for(let i=1;i<=n;i++)if(driveIssue(S,driveAdvance(p,metres*i/n,steer)))return null;
  return driveAdvance(p,metres,steer);
}
function drivingArrived(p,target){
  return Math.hypot(p.x-target.x,p.y-target.y)<=DRIVE.positionTol&&Math.abs(angDiff(p.th,target.th))<=DRIVE.angleTol;
}
// Reversible hybrid search. Nodes are continuous poses; discretisation only
// prunes equivalent states. No automatic movement is ever applied to the player.
function driveSearch(S,start,goal,heuristic,limit=15000,options={}){
  const heap=[],best=new Map(),key=p=>[Math.round(p.x/.55),Math.round(p.y/.55),Math.round(angDiff(p.th,0)/rad(10)),p.dir||0].join(',');
  const push=n=>{let i=heap.length;heap.push(n);while(i){const j=(i-1)>>1;if(heap[j].f<=n.f)break;heap[i]=heap[j];i=j;}heap[i]=n;};
  const pop=()=>{const r=heap[0],n=heap.pop();if(heap.length){let i=0;while(i*2+1<heap.length){let j=i*2+1;if(j+1<heap.length&&heap[j+1].f<heap[j].f)j++;if(heap[j].f>=n.f)break;heap[i]=heap[j];i=j;}heap[i]=n;}return r;};
  const st={...start,g:0,f:heuristic(start),parent:null,dir:0,steer:0};push(st);best.set(key(st),0);
  let count=0;
  while(heap.length&&count++<limit){
    const n=pop();if(n.g>best.get(key(n))+1e-6)continue;
    if(goal(n)){
      const path=[];for(let p=n;p.parent;p=p.parent)path.push({x:p.x,y:p.y,th:p.th,dir:p.dir,steer:p.steer,metres:p.metres});
      return {end:{x:n.x,y:n.y,th:n.th},path:path.reverse()};
    }
    const steps=heuristic(n)<2.5?[.6]:[1.15,.6];
    for(const step of steps)for(const dir of [1,-1])for(const steer of [0,-1,1,-.5,.5]){
      if(!n.parent&&options.firstDir&&dir!==options.firstDir)continue;
      const p=driveSegment(S,n,dir*step,steer);if(!p)continue;
      const g=n.g+step*(1+.07*Math.abs(steer)+(dir<0?(options.reverseCost??.035):(options.forwardCost??0)))+(n.dir&&n.dir!==dir?1.5:0);
      const q={...p,dir,steer,metres:step,g,parent:n,f:g+heuristic(p)*1.32};
      const k=key(q);if(g>=(best.get(k)??Infinity))continue;best.set(k,g);push(q);
    }
  }
  return null;
}
function driveApproach(S,target){
  // Search backwards from the exact selected pose. The last reverse arc
  // of this search becomes the first forward arc of the player's drive.
  // Choose whichever connected road entrance permits an inward heading.
  const inward=p=>{
    const c=Math.cos(p.th),s=Math.sin(p.th);
    const footprint=corners({cx:p.x+(VEH.totalLen/2-VEH.rear)*c,cy:p.y+(VEH.totalLen/2-VEH.rear)*s,hl:VEH.totalLen/2,hw:VEH.wid/2,ang:p.th});
    const left=Math.min(...footprint.map(q=>q[0])),right=S.W-Math.max(...footprint.map(q=>q[0])),top=Math.min(...footprint.map(q=>q[1]));
    return p.dir===-1&&((left<1.65&&c>.94&&Math.abs(s)<.35)||(right<1.65&&c<-.94&&Math.abs(s)<.35)||(S.roads.length>1&&top<1.65&&s>.94&&Math.abs(c)<.35));
  };
  const h=p=>Math.max(0,Math.min(p.x-2,S.W-p.x-2,S.roads.length>1?p.y-2:Infinity)-3);
  const options={forwardCost:.65,reverseCost:0,firstDir:-1};
  let result=driveSearch(S,target,inward,h,22000,options);
  // A tight final bay may need a final reverse manoeuvre, but entry into
  // the scene must still begin facing and moving forward.
  if(!result)result=driveSearch(S,target,inward,h,24000,{...options,firstDir:0});
  if(!result)return null;
  const points=[{...target},...result.path],path=[];
  for(let i=points.length-1;i>0;i--)path.push({x:points[i-1].x,y:points[i-1].y,th:points[i-1].th,dir:-points[i].dir,steer:points[i].steer,metres:points[i].metres});
  return {spawn:result.end,path};
}
function driveRoute(S,start,target){
  const h=p=>Math.hypot(p.x-target.x,p.y-target.y)+Math.abs(angDiff(p.th,target.th))*3;
  return driveSearch(S,start,p=>drivingArrived(p,target)&&checkSetup(S,p.x,p.y,p.th).ok,h,7000,{reverseCost:.3})?.path??null;
}
function place(S, px, py, th, req = {}, persons = 2) {
  const f = frame(px, py, th), issues = [];
  const ac = VEH.len / 2 - VEH.rear, [bcx, bcy] = f.W(ac, 0);
  const body = { cx: bcx, cy: bcy, hl: VEH.len / 2, hw: VEH.wid / 2, ang: th };
  const parts = bodyParts(f, th), fail = (why, part, extra) => Object.assign({ ok: false, why, part, px, py, th, body, parts, sup: {} }, extra);
  if (corners(body).some(([x, y]) => x < 0 || x > S.W || y < 0 || y > S.H)) return fail('Fahrzeug ragt aus dem Einsatzbereich.');
  for (let i = 0; i <= 5; i++) for (let j = 0; j <= 2; j++) {
    const a = -VEH.rear + VEH.len * i / 5, [x, y] = f.W(a, -VEH.wid / 2 + VEH.wid * j / 2), zt = zoneAt(S, x, y), z = ZT[zt];
    if (z.drive === 'no') return fail(`${partAt(a)} stünde ${zt === 'building' ? 'im Gebäude' : 'auf ' + z.dwhy}.`, partAt(a));
  }
  for (const p of parts) {
    for (const b of S.buildings) if (obbOverlap(p,b)) return fail(p.name+' kollidiert mit Gebäude.',p.name);
    for (const c of S.cars) if (obbOverlap(p, c)) return fail(`${p.name} kollidiert mit geparktem Auto.`, p.name);
    for (const t of S.trees) if (obbCircle(p, t.x, t.y, 0.8)) return fail(`${p.name} steht auf einer Baumscheibe.`, p.name);
    for (const l of S.lamps) if (obbCircle(p, l[0], l[1], 0.25)) return fail(`${p.name} kollidiert mit einer Laterne.`, p.name);
    for (const fs of S.fences) if (obbSeg(p, fs)) return fail(`${p.name} kollidiert mit einem Zaun.`, p.name);
  }
  const sup = {};
  for (const k of SUPS) {
    const a = VEH.outA[k[0]], sg = k[1] === 'L' ? -1 : 1, base = f.W(a, sg * VEH.wid / 2);
    const cand = [];
    if (req[k] != null) cand.push(req[k]); else for (let e = VEH.extMax; e >= VEH.extMin - 1e-6; e -= 0.05) cand.push(Math.round(e * 100) / 100);
    let chosen = null, warned = null, lastBad = null;
    for (const ext of cand) {
      const pt = f.W(a, sg * ext), res = tellerCheck(S, base, pt);
      if (!res.bad.length) { const c = { ext, pt, base, warns: res.warns, manual: req[k] != null }; if (!res.warns.length) { chosen = c; break; } warned = warned || c; }
      else lastBad = { ext, bad: res.bad };
    }
    chosen = chosen || warned;
    if (!chosen) return fail(`Stütze ${SUPNAME[k]} (${nf(lastBad.ext, 2)} m): ${lastBad.bad[0]}.`, null, { blocked: k, blockedExt: lastBad.ext, sup });
    sup[k] = chosen;
    chosen.warns.forEach(w => issues.push(['warn', `Stütze ${SUPNAME[k]}: ${w}`]));
  }
  const road = roadAt(S, px, py), wenden = Math.abs(angDiff(th, road.h)) > rad(100);
  return { ok: true, px, py, th, f, body, parts, sup, issues, wenden, road, persons };
}
// Prüft einen selbst gewählten Aufstellpunkt samt Abstützung und
// eingefahrener Leiter. Anleiterbarkeit der Rettungsfenster wird erst
// nach dem Aufbau bewertet; eine taktisch schlechte, physisch gültige
// Wahl ist damit möglich und kann durch Umsetzen korrigiert werden.
function checkSetup(S, px, py, th, req={}){
  const P=place(S,px,py,th,req,2);
  if(!P.ok)return {ok:false,P,reason:P.why};
  const rest={az:P.th,a:0,L:VEH.Lmin,bend:0},boxes=vehicleContour(P);
  if(corners(basketBox(P,rest)).some(([x,y])=>x<0||x>S.W||y<0||y>S.H))return {ok:false,P,reason:'Rettungskorb ragt aus dem Einsatzbereich.'};
  const issue=motionIssue(S,P,rest,3,boxes);
  if(issue)return {ok:false,P,reason:'Ruhelage: '+issue.msg,issue};
  return {ok:true,P,rest,boxes,warnings:P.issues.map(x=>x[1])};
}
function tellerCheck(S, base, pt) {
  const bad = [], warns = [], [tx, ty] = pt, r = VEH.teller;
  for (const c of S.cars) {
    if (c.tall) { if (wheels(c).some(([wx, wy]) => Math.hypot(tx - wx, ty - wy) < 0.4 + r)) { bad.push('Teller trifft Rad des SUV'); break; } continue; } // X-Abstützung unterfährt hohe Fahrzeuge
    if (inOBB(c, tx, ty, r) || segInOBB(c, base[0], base[1], tx, ty)) { bad.push('parkendes Auto im Weg'); break; }
  }
  for (const t of S.trees) if (Math.hypot(tx - t.x, ty - t.y) < 0.8 + r) bad.push('Teller auf Baumscheibe');
  for (const l of S.lamps) if (Math.hypot(tx - l[0], ty - l[1]) < 0.3 + r) bad.push('Laterne im Weg');
  for (const m of S.manholes) if (Math.hypot(tx - m[0], ty - m[1]) < 0.45 + r) bad.push('Teller auf Schachtdeckel');
  for (const fs of S.fences) if (segSeg(base, pt, [fs[0], fs[1]], [fs[2], fs[3]]) || distSeg(tx, ty, fs) < r) bad.push('Zaun im Weg');
  if (tx < 0.2 || ty < 0.2 || tx > S.W - 0.2 || ty > S.H - 0.2) bad.push('kein Platz');
  const z = ZT[zoneAt(S, tx, ty)];
  if (z.tel === 'no') bad.push(z.why || 'kein tragfähiger Untergrund');
  else if (z.tel === 'warn') warns.push('weicher Untergrund, Unterlegplatte nötig');
  for (const c of S.curbs) if (distSeg(tx, ty, c) < 0.3) { warns.push('Teller auf Bordsteinkante'); break; }
  return { bad: [...new Set(bad)], warns: [...new Set(warns)] };
}
// Spiel-Arbeitsbereich: Interpolation der dokumentierten Radien nach
// Abstützweite in der Arbeitsrichtung. Längsrichtung darf nicht künstlich
// kleiner werden, nur weil der Drehkranz nahe der Hinterachse sitzt.
function rmax(P, az) {
  const b=angDiff(az,P.th), c=Math.cos(b), y=Math.sin(b), s=P.sup;
  const frac=k=>clamp((s[k].ext-VEH.extMin)/(VEH.extMax-VEH.extMin),0,1);
  const front=(frac('VL')+frac('VR'))/2, rear=(frac('HL')+frac('HR'))/2;
  const left=(frac('VL')+frac('HL'))/2, right=(frac('VR')+frac('HR'))/2;
  const width=(c>=0?front:rear)*c*c+(y>=0?right:left)*y*y;
  const cap=VEH.cap[P.persons]||VEH.cap[2], min=VEH.minCap[P.persons]||VEH.minCap[2];
  return min+(cap-min)*width;
}
// Drehbereich: Leiterheck schwenkt von Ruhelage (nach vorn) bis zur Arbeitsrichtung
function swingCheck(S, P, az) {
  const hitAt = ang => {
    for (const rr of [1.3, VEH.swingR]) {
      const x = P.px + Math.cos(ang) * rr, y = P.py + Math.sin(ang) * rr;
      for (const t of S.trees) if (Math.hypot(x - t.x, y - t.y) < 0.45 || (((x - t.x) ** 2 + (y - t.y) ** 2) / (t.r * t.r) + ((VEH.swingZ - t.hc) ** 2) / (t.rv * t.rv) < 1)) return 'Baum';
      for (const l of S.lamps) if (Math.hypot(x - l[0], y - l[1]) < 0.35) return 'Laterne';
      for (const b of S.buildings) if (inOBB(b, x, y)) return 'Gebäude';
    }
    return null;
  };
  const d = angDiff(az, P.th), dirs = [d, d - Math.sign(d || 1) * 2 * PI];
  let firstHit = null;
  for (const dd of dirs) {
    const n = Math.max(2, Math.ceil(Math.abs(deg(dd)) / 6)); let hit = null;
    for (let i = 0; i <= n; i++) { hit = hitAt(P.th + PI + dd * i / n); if (hit) break; }
    if (!hit) return { ok: true, dir: dd > 0 ? 'rechts' : 'links', delta: Math.abs(deg(dd)) };
    firstHit = firstHit || hit;
  }
  return { ok: false, hit: firstHit };
}

// ---------- Korb an die Fassade: rein geometrisch ----------
// Korb = Quader (Tiefe korbD entlang der Leiter, Breite korbW quer), dreht sich nicht gegenüber der Leiter.
// Gültig, wenn eine Korbkante mit Abstand ~GAP an der Fassade liegt und das Fenster ausreichend überdeckt.
function korbContact(fa, P, az, tW, dP, tP) {
  const u = [Math.cos(az), Math.sin(az)], v = [-u[1], u[0]];
  const un = u[0] * fa.n[0] + u[1] * fa.n[1], vn = v[0] * fa.n[0] + v[1] * fa.n[1], ut = u[0] * fa.td[0] + u[1] * fa.td[1], vt = v[0] * fa.td[0] + v[1] * fa.td[1];
  const Kd = VEH.korbD, Kw2 = VEH.korbW / 2;
  let h;
  if (un < -0.06) h = (GAP - dP - Math.min(0, Kd * un) + Kw2 * Math.abs(vn)) / un;
  else if (un <= 0.06 && Math.abs(ut) > 0.5) h = (tW - tP) / ut - Kd / 2;
  else return null;
  if (!(h > 0.5)) return null;
  const pts = [];
  for (let i = 0; i <= 4; i++) { const a = h + Kd * i / 4; pts.push([a, -Kw2], [a, Kw2]); }
  for (let j = 1; j < 6; j++) { const b = -Kw2 + 2 * Kw2 * j / 6; pts.push([h, b], [h + Kd, b]); }
  let dmin = 1e9;
  const D = pts.map(([a, b]) => { const d = dP + a * un + b * vn; dmin = Math.min(dmin, d); return [d, tP + a * ut + b * vt]; });
  if (dmin < 0.12 || dmin > 0.8) return null;
  let t0 = 1e9, t1 = -1e9; for (const [d, t] of D) if (d <= dmin + 0.45) { t0 = Math.min(t0, t); t1 = Math.max(t1, t); }
  const ov = Math.min(t1, tW + WIN / 2) - Math.max(t0, tW - WIN / 2);
  if (ov < 0.5) return null;
  return { h, un, phi: deg(Math.acos(clamp(-un, -1, 1))), gap: dmin, ov };
}
// Leiter mit Gelenkteil: Hauptleiter (L, a) + Gelenkarm (arm, Knick bend nach unten)
function ladderFor(S, P, az, h, zt, korbZ) {
  const u = [Math.cos(az), Math.sin(az)], v = [-u[1], u[0]], Dz = zt - VEH.pivotH, D2 = h * h + Dz * Dz, La = VEH.arm;
  let why = null, collided = null, smoky = null;
  for (let bd = 0; bd <= VEH.bendMax; bd += 5) {
    const b = rad(bd), s = La * Math.sin(b);
    if (D2 < s * s) { why = why || 'near'; continue; }
    const jointL = Math.sqrt(D2 - s * s) - La * Math.cos(b);
    const L = ladderNominalL(jointL);
    const a = Math.atan2(Dz, h) + Math.atan2(s, jointL + La * Math.cos(b));
    if (L > VEH.Lmax) { why = 'far'; continue; }
    if (L < VEH.Lmin || deg(a) > VEH.aMax) { if (why !== 'far') why = 'near'; continue; }
    if (bd > 0 && L < VEH.bendMinL) { if (why !== 'far') why = 'near'; continue; } // Gelenk noch im Leitersatz
    if (deg(a) < VEH.aMin) { why = why || 'low'; continue; }
    const k = { bend: bd, L, a: deg(a), hA: jointL * Math.cos(a), zA: VEH.pivotH + jointL * Math.sin(a), Ltot: jointL + La };
    const c = ladderCollide(S, P, u, v, k, h, zt, korbZ);
    if (!c.hit && (k.a < 10 || korbZ < VEH.cabTop + .2)) {
      const own = ownContour(P,{az,L,a:k.a,bend:bd},{...k,h,zt,korbZ});
      if(own)c.hit='Eigenkontur '+own;
    }
    if (!c.hit && !c.smoke) return Object.assign(k, { ok: true, smoke: null });
    if (!c.hit && !smoky) smoky = Object.assign(k, { ok: true, smoke: c.smoke });
    if (c.hit && !collided) collided = Object.assign(k, { ok: false, hit: c.hit, smoke: c.smoke });
  }
  if (smoky && smoky.smoke !== 'fire') return smoky;
  if (smoky) return Object.assign(smoky, { ok: false, hit: 'Flammenbereich' });
  return collided || { ok: false, kinWhy: why || 'near' };
}
function ladderCollide(S, P, u, v, k, h, zt, korbZ) {
  const pts = [];
  for (let i = 2; i <= 24; i++) { const t = i / 24; pts.push([k.hA * t, 0, VEH.pivotH + (k.zA - VEH.pivotH) * t]); }
  for (let i = 1; i <= 8; i++) { const t = i / 8; pts.push([k.hA + (h - k.hA) * t, 0, k.zA + (zt - k.zA) * t]); }
  for (const a of [0, VEH.korbD / 2, VEH.korbD]) for (const b of [-VEH.korbW / 2, 0, VEH.korbW / 2]) for (const z of [korbZ, korbZ + VEH.korbH]) pts.push([h + a, b, z]);
  let smoke = null;
  for (const [al, lb, z] of pts) {
    const x = P.px + u[0] * al + v[0] * lb, y = P.py + u[1] * al + v[1] * lb;
    for (const t of S.trees) if (((x - t.x) ** 2 + (y - t.y) ** 2) / (t.r * t.r) + ((z - t.hc) ** 2) / (t.rv * t.rv) < 1 || (Math.hypot(x - t.x, y - t.y) < 0.4 && z < t.hc)) return { hit: 'Baumkrone' };
    for (const l of S.lamps) if (Math.hypot(x - l[0], y - l[1]) < 0.35 && z < 6.5) return { hit: 'Laterne' };
    for (const c of S.cars) if (z < (c.tall ? 2.05 : 1.65) && inOBB(c,x,y,.035)) return { hit: 'parkendes Auto' };
    for (const f of S.fences) if(z < 1.0 && distSeg(x,y,f)<.10) return { hit: 'Zaun' };
    for (const bb of S.buildings) if (inOBB(bb, x, y, -0.05) && z < roofZ(bb) + 1.0) return { hit: 'Gebäude' };
    for (const sm of S.smoke) {
      const fs = S.facades[sm.fi], bs = B(S, sm.b), lt = (x - fs.p0[0]) * fs.td[0] + (y - fs.p0[1]) * fs.td[1], ld = (x - fs.p0[0]) * fs.n[0] + (y - fs.p0[1]) * fs.n[1];
      const z0 = winTop(bs, sm.floor) - 0.6, z1 = z0 + 2.2 * bs.floorH, wd = 1.0 + (z - z0) * 0.2;
      if (z > z0 && z < z1 && ld > 0 && ld < 2.2 && Math.abs(lt - sm.t) < wd) smoke = sm.fire || smoke === 'fire' ? 'fire' : 'smoke';
    }
  }
  return { hit: null, smoke };
}
// Horizontalflucht: Leiter führt dicht an einer vorspringenden Gebäudekante vorbei zum zurückgesetzten Ziel
// Simulation rules (not real-world load or safety charts). Occupancy includes
// the operator; a new passenger must fit the limit AFTER boarding.
function pickupDecision(S,P,p,person,occupancy,k=poseKinematics(p)){
  const contact=pickupContact(S,P,p,person,k);
  if(!contact.aligned)return {ok:false,reason:contact.near?'height':'gap',...contact};
  if(occupancy>=VEH.capacity)return {ok:false,reason:'full',...contact};
  const R=k.h+VEH.korbD, limit=rmax({...P,persons:occupancy+1},p.az);
  if(R>limit+1e-7)return {ok:false,reason:'load',limit,...contact};
  return {ok:true,reason:'ready',limit,...contact};
}
function motionIssue(S,P,p,limitPersons,boxes=vehicleContour(P),k=poseKinematics(p)){
  if(p.bend>.001&&p.L<VEH.bendMinL-1e-6)return {kind:'joint',msg:'Gelenk noch eingefahren – Leitersatz etwas ausfahren'};
  if(p.L<VEH.Lmin-1e-6||p.L>VEH.Lmax+1e-6||p.a<VEH.aMin-1e-6||p.a>VEH.aMax+1e-6||p.bend<0||p.bend>VEH.bendMax)return {kind:'joint',msg:'Gelenk-/Leitergrenze'};
  if(k.korbZ<VEH.groundMin-1e-7)return {kind:'ground',msg:'Bodenbegrenzung'};
  const own=ownContour(P,p,k,boxes);if(own)return {kind:'self',msg:'Eigenkonturschutz: '+own};
  const R=k.h+VEH.korbD,Rm=rmax({...P,persons:limitPersons},p.az);
  if(R>Rm+1e-7)return {kind:'load',msg:'Ausladungsgrenze '+limitPersons+' Personen',v:R-Rm};
  const u=[Math.cos(p.az),Math.sin(p.az)],v=[-u[1],u[0]], c=ladderCollide(S,P,u,v,k,k.h,k.zt,k.korbZ);
  if(c.hit||c.smoke==='fire')return {kind:'external',msg:c.hit||'Flammenbereich'};
  const sw=swingCheck(S,{...P,th:p.az},p.az);if(!sw.ok)return {kind:'external',msg:'Leiterheck: '+sw.hit};
  return null;
}
function poseAt(from,to,t){
  return {az:from.az+angDiff(to.az,from.az)*t,a:from.a+(to.a-from.a)*t,L:ladderNominalL(ladderJointL(from.L)+(ladderJointL(to.L)-ladderJointL(from.L))*t),bend:from.bend+(to.bend-from.bend)*t};
}
function segmentSteps(from,to){
  return Math.max(1,Math.ceil(Math.max(Math.abs(deg(angDiff(to.az,from.az)))/1.25,Math.abs(to.a-from.a)/1.25,Math.abs(ladderJointL(to.L)-ladderJointL(from.L))/.16,Math.abs(to.bend-from.bend)/1.25)));
}
function planMotion(S,P,from,to,limitPersons,boxes=vehicleContour(P)){
  const safe=p=>!motionIssue(S,P,p,limitPersons,boxes);
  if(!safe(to))return null;
  const segment=(a,b)=>{const n=segmentSteps(a,b);for(let i=1;i<=n;i++)if(!safe(poseAt(a,b,i/n)))return false;return true;};
  const valid=seq=>{for(let i=1;i<seq.length;i++)if(!segment(seq[i-1],seq[i]))return false;return true;};
  if(segment(from,to))return [to];
  // Pull away from the façade, then use an elevated, fully retracted
  // staging position; validate the reverse path from staging to the target.
  function stages(p,a){
    const t={az:p.az,L:VEH.Lmin,a,bend:0}, r={...p,L:p.bend>.001?VEH.bendMinL:VEH.Lmin};
    const options=[[p,t],[p,r,{...r,a},{...r,a,bend:0},t],[p,{...p,a}, {...r,a}, {...r,a,bend:0},t],
       [p,r,{...r,bend:0},t],[p,{...p,a,bend:0},t]];
    return options.find(valid);
  }
  for(const a of [20,35,50,65]){
    const f=stages(from,a),t=stages(to,a);if(!f||!t)continue;
    const fa=f[f.length-1],ta=t[t.length-1];
    if(segment(fa,ta))return [...f.slice(1),ta,...t.slice(0,-1).reverse()];
    const d=angDiff(ta.az,fa.az),long=d-Math.sign(d||1)*2*PI;
    const mids=[{...fa,az:fa.az+long/3},{...fa,az:fa.az+long*2/3},ta];
    if(valid([fa,...mids]))return [...f.slice(1),...mids,...t.slice(0,-1).reverse()];
  }
  return null;
}
function groundCandidates(S,P,count,limitPersons,from,boxes=vehicleContour(P)){
  const out=[],floor=.20;
  for(let L=VEH.Lmin;L<=Math.min(VEH.Lmax,15);L+=.5){
    const a=deg(Math.asin((floor+VEH.korbDrop-VEH.pivotH)/(ladderJointL(L)+VEH.arm)));
    if(a<VEH.aMin||a>=0)continue;
    for(let d=0;d<360;d+=12){
      const p={az:P.th+rad(d),a,L,bend:0},k=poseKinematics(p);
      if(!groundExitPoints(S,P,p,count,k,boxes)||motionIssue(S,P,p,limitPersons,boxes,k))continue;
      out.push({p,cost:from?Math.abs(deg(angDiff(p.az,from.az)))*.07+Math.abs(p.L-from.L)+Math.abs(p.a-from.a)*.1:p.L});
    }
  }
  return out.sort((a,b)=>a.cost-b.cost).map(o=>o.p);
}
function planGround(S,P,count,limitPersons,from,boxes=vehicleContour(P)){
  for(const p of groundCandidates(S,P,count,limitPersons,from,boxes).slice(0,40)){
    const route=planMotion(S,P,from,p,limitPersons,boxes);if(route)return {pose:p,route};
  }
  return null;
}
function horizCheck(S, fa, P, az, h) {
  const T = [P.px + Math.cos(az) * h, P.py + Math.sin(az) * h];
  for (const bb of S.buildings) for (const c of corners(bb)) {
    const dc = (c[0] - fa.p0[0]) * fa.n[0] + (c[1] - fa.p0[1]) * fa.n[1];
    if (dc > 0.8 && distSeg(c[0], c[1], [P.px, P.py, T[0], T[1]]) < 2.0) return true;
  }
  return false;
}
function kindOf(phi, horiz) {
  const base = phi <= 20 ? 'frontal' : phi >= 70 ? 'vertikal' : 'schräg';
  const label = base === 'frontal' ? (horiz ? 'Horizontalflucht' : 'frontal') : base === 'vertikal' ? (horiz ? 'Vertikal-/Horizontalflucht' : 'Vertikalflucht') : (horiz ? 'schräg mit Horizontalflucht' : 'schräg');
  return { base, label };
}
const prePen = phi => phi <= 20 ? phi * 0.5 : phi >= 70 ? 8 + (85 - Math.min(85, phi)) * 0.4 : 16 + Math.min(phi - 20, 70 - phi) * 0.3;
function reach(S, P, person, ps = 0) {
  const fa = S.facades[person.fi], b = B(S, person.b), n = fa.n, st = [];
  const dP = (P.px - fa.p0[0]) * n[0] + (P.py - fa.p0[1]) * n[1], tP = (P.px - fa.p0[0]) * fa.td[0] + (P.py - fa.p0[1]) * fa.td[1];
  // Anleitern: Oberkante Korbbrüstung auf Höhe Oberkante Fenstersims (Brüstung)
  const korbZ = brZ(b, person.floor) - VEH.korbH, zt = korbZ + VEH.korbDrop;
  const base = { ok: false, st, dP, korbZ, kind: '–', score: 0 };
  if (dP < 1.0) { st.push(['bad', 'Diese Fassade ist von hier aus nicht anleiterbar.']); return base; }
  const az0 = Math.atan2(person.W[1] + n[1] * (GAP + VEH.korbD / 2) - P.py, person.W[0] + n[0] * (GAP + VEH.korbD / 2) - P.px);
  const cands = [];
  for (let k = -24; k <= 24; k++) { const az = az0 + rad(k), c = korbContact(fa, P, az, person.t, dP, tP); if (c) { c.az = az; c.pre = prePen(c.phi); cands.push(c); } }
  if (!cands.length) { st.push(['bad', 'Der Korb kommt von hier nicht passend an das Fenster (Winkel oder Abstand zur Fassade).']); return base; }
  cands.sort((a, b) => a.pre - b.pre);
  let best = null, fail = null, nOk = 0, nTry = 0;
  for (let i = 0; i < cands.length && nTry < 14 && nOk < 5; i += 2) {
    const c = cands[i]; nTry++;
    const R = c.h + VEH.korbD, Rm = rmax(P, c.az), lad = ladderFor(S, P, c.az, c.h, zt, korbZ);
    const horiz = horizCheck(S, fa, P, c.az, c.h), kd = kindOf(c.phi, horiz);
    const r = { ok: false, st: [], dP, korbZ, az: c.az, h: c.h, phi: c.phi, R, Rm, horiz, kind: kd.label, base: kd.base,
      L: lad.L, a: lad.a, bend: lad.bend, hA: lad.hA, zA: lad.zA, Ltot: lad.Ltot, smoke: lad.smoke,
      tipX: P.px + Math.cos(c.az) * c.h, tipY: P.py + Math.sin(c.az) * c.h };
    let ok = true, sev = 0;
    if (lad.kinWhy) { ok = false; sev = 3; r.st.push(['bad', lad.kinWhy === 'far' ? `Reichweite: Die Leiter (max. ${nf(VEH.Lmax + VEH.arm, 1)} m mit Gelenkteil) reicht nicht.` : lad.kinWhy === 'low' ? 'Ziel liegt zu tief für die Leiter.' : `Zu nah: Mindestlänge oder Aufrichtwinkel (max. ${VEH.aMax}°) überschritten, auch mit Gelenkteil.`]); }
    else {
      if (R > Rm) { ok = false; sev = 2; r.st.push(['bad', `Lastmomentbegrenzung: Ausladung ${nf(R)} m über zulässigen ${nf(Rm)} m in dieser Richtung (${P.persons} Pers. im Korb).`]); }
      if (lad.hit) { ok = false; sev = Math.max(sev, 1); r.st.push(['bad', lad.hit === 'Flammenbereich' ? 'Leiter oder Korb im Flammenbereich.' : `Kollision: Leiterpark, Gelenkteil oder Korb trifft ${lad.hit}.`]); }
      else if (lad.smoke) r.st.push(['warn', 'Leiter oder Korb in der Rauchfahne: keine Sicht.']);
      const sw = swingCheck(S, P, c.az); r.swing = sw;
      if (!sw.ok) { ok = false; sev = Math.max(sev, 1); r.st.push(['bad', `Drehbereich: Das Leiterheck schlägt beim Drehen an ${sw.hit} an.`]); }
    }
    r.ok = ok;
    if (ok) { nOk++; r.score = personScore(r, ps); if (!best || r.score > best.score) best = r; }
    else if (!fail || sev < fail.sev) { r.sev = sev; r.score = 0; fail = r; }
  }
  return best || fail;
}
function placeScore(P) {
  let s = 0;
  for (const k of SUPS) s -= P.sup[k].warns.reduce((a, w) => a + (/Bordstein/.test(w) ? 8 : 6), 0);
  return s;
}
function personScore(r, ps) {
  let s = 100 + ps;
  if (r.smoke) s -= 25;
  s -= prePen(r.phi);
  if (r.horiz) s -= 4;
  const res = r.Rm - r.R; if (res < 2) s -= (2 - res) * 8;
  if (r.a > 70) s -= (r.a - 70) * 2;
  return Math.max(5, Math.round(s));
}
function evaluate(S, px, py, th, req, persons = 2) {
  const P = place(S, px, py, th, req, persons);
  if (!P.ok) return { P, ok: false, res: [] };
  const ps = placeScore(P);
  const res = S.persons.map(p => reach(S, P, p, ps));
  return { P, ok: res.some(r => r.ok), res };
}
function priority(S, p) { return S.smoke.some(s => s.fi === p.fi && Math.abs(s.t - p.t) <= 4.5 && s.floor <= p.floor) ? 0 : 1; }
function rescuePlan(S, E, from, todo) {
  const P = E.P;
  const drive = (Math.abs(P.px - from[0]) + Math.abs(P.py - from[1])) / TIME.drive + 10;
  const plates = SUPS.reduce((a, k) => a + (P.sup[k].warns.length ? 1 : 0), 0);
  const setup = TIME.setup + plates * TIME.plate + (P.wenden ? TIME.wenden : 0);
  const list = S.persons.map((p, i) => ({ p, i, r: E.res[i] })).filter(o => o.r && o.r.ok && todo.includes(o.i));
  list.sort((a, b) => priority(S, a.p) - priority(S, b.p) || Math.abs(angDiff(a.r.az, P.th)) - Math.abs(angDiff(b.r.az, P.th)));
  let t = drive + setup; const trips = [];
  for (const o of list) {
    const ms = [Math.abs(deg(angDiff(o.r.az, P.th))) / VEH.rot, Math.max(0, o.r.a) / VEH.up, (o.r.L - VEH.Lmin) / VEH.extSp, o.r.bend / VEH.bendSp];
    const mx = Math.max(...ms), mv = mx + 0.25 * (ms.reduce((a, b) => a + b, 0) - mx);
    const dur = mv + TIME.approach + TIME.take + mv + TIME.drop;
    trips.push({ i: o.i, id: o.p.id, t0: t, t1: t + mv + TIME.approach + TIME.take, dur }); t += dur;
  }
  return { drive, setup, plates, wenden: P.wenden, trips, total: t };
}

const solveCache = {};
function greedy(S, cells, need) {
  let todo = need.slice(), from = [S.entry.x, S.entry.y], ref = [], total = 0; const sc = {};
  while (todo.length) {
    let best = null;
    for (const c of cells) { const cov = todo.filter(i => c.sc[i] > 0).length; if (!cov) continue; const sum = todo.reduce((a, i) => a + c.sc[i], 0); if (!best || cov > best.cov || (cov === best.cov && sum > best.sum)) best = { c, cov, sum }; }
    if (!best) return null;
    const E = evaluate(S, best.c.x, best.c.y, best.c.th), plan = rescuePlan(S, E, from, todo);
    const done = plan.trips.map(t => t.i); if (!done.length) return null;
    done.forEach(i => sc[i] = best.c.sc[i]);
    total += plan.total + (ref.length ? TIME.abbau : 0); ref.push(best.c);
    todo = todo.filter(i => !done.includes(i)); from = [best.c.x, best.c.y];
  }
  return { ref, total, sc };
}
function solve(S) {
  if (solveCache[S.id]) return solveCache[S.id];
  const cells = [], np = S.persons.length, pBest = S.persons.map(() => 0);
  for (let x = 0.5; x < S.W; x += 1) for (let y = 0.5; y < S.H; y += 1) {
    if (ZT[zoneAt(S, x, y)].drive === 'no') continue;
    let bc = null;
    for (let k = 0; k < 12; k++) {
      const th = k * PI / 6, E = evaluate(S, x, y, th);
      if (!E.P.ok) continue;
      const sc = E.res.map(r => r.ok ? r.score : 0), cov = sc.filter(v => v > 0).length, sum = sc.reduce((a, b) => a + b, 0) - (E.P.wenden ? 1.5 : 0);
      sc.forEach((v, i) => pBest[i] = Math.max(pBest[i], v));
      if (cov && (!bc || cov > bc.cov || (cov === bc.cov && sum > bc.sum))) bc = { x, y, th, cov, sum, sc };
    }
    if (bc) cells.push(bc);
  }
  const elig = S.persons.map(p => truppOk(S, p)), all = S.persons.map((_, i) => i);
  elig.forEach((e, i) => { if (e) pBest[i] = Math.max(pBest[i], TRUPP.score); });
  const opts = [{ tr: -1, need: all }]; elig.forEach((e, j) => { if (e) opts.push({ tr: j, need: all.filter(i => i !== j) }); });
  let bo = null;
  for (const o of opts) {
    const g = o.need.length ? greedy(S, cells, o.need) : { ref: [], total: 0, sc: {} };
    if (!g) continue;
    const n = g.ref.length, sum = Object.values(g.sc).reduce((a, b) => a + b, 0) + (o.tr >= 0 ? TRUPP.score : 0);
    const T = Math.max(60 + g.total, o.tr >= 0 ? 60 + TIME.trupp : 0);
    if (!bo || n < bo.n || (n === bo.n && (sum > bo.sum + 5 || (Math.abs(sum - bo.sum) <= 5 && T < bo.T)))) bo = Object.assign({}, o, g, { n, sum, T });
  }
  const refSc = all.map(i => bo ? (bo.tr === i ? TRUPP.score : bo.sc[i] || pBest[i]) : pBest[i]);
  const bestCell = cells.reduce((a, c) => !a || c.cov > a.cov || (c.cov === a.cov && c.sum > a.sum) ? c : a, null);
  return (solveCache[S.id] = { cells, pBest, elig, ref: bo ? bo.ref : [], refTotal: bo ? bo.T : 600, refN: bo ? bo.n : 9, refTrupp: bo ? bo.tr : -1, refSc, best: bestCell, solvable: !!bo && np > 0 });
}
const nf = (v, d = 1) => v.toFixed(d).replace('.', ',');

const api = {
  PI, rad, deg, clamp, angDiff, mulberry, axesOf, corners, obbOverlap, inOBB, obbCircle, segInOBB, segSeg, distSeg, obbSeg,
  VEH, SUPS, SUPNAME, extName, TIME, TRUPP, GAP, WIN, ZT, CAR_COL,
  makeStreet, car, wheels, tree, finalize, B, brZ, winTop, roofZ, zoneAt, truppOk, SCEN_DEFS, genScenario,
  frame, roadAt, partAt, bodyParts, DRIVE, driveAdvance, driveIssue, driveSegment, drivingArrived, driveApproach, driveRoute, place, checkSetup, tellerCheck, rmax, swingCheck, korbContact, ladderJointL, ladderNominalL, poseKinematics, rotationRate, basketBox, vehicleContour, walkBlocked, walkExit, ownContour, pickupContact, groundClear, groundExitPoints, pickupDecision, motionIssue, poseAt, segmentSteps, planMotion, groundCandidates, planGround, ladderFor, ladderCollide, horizCheck,
  kindOf, prePen, reach, placeScore, personScore, evaluate, priority, rescuePlan, greedy, solve, nf
};
if (typeof module === 'object' && module.exports) module.exports = api; else root.DLSim = api;
})(typeof self !== 'undefined' ? self : this);
