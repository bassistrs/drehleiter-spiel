// Bettet das Drehleiter-Modell als base64 in ein klassisches Skript ein.
// Grund: Die iOS-App lädt per CSP nichts nach (connect-src 'none'), und die
// Prototypen laufen per file://, wo fetch() auf lokale Dateien scheitert.
//   node tools/embed-model.cjs   (nach tools/blender/build_dlk.py)
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..');
const src = path.join(root, 'prototypes/shared/assets/dlk.glb');
const out = path.join(root, 'prototypes/shared/dlk-model.js');
const glb = fs.readFileSync(src);
const sha = require('crypto').createHash('sha256').update(glb).digest('hex').slice(0, 12);
fs.writeFileSync(out, `// Generiert von tools/embed-model.cjs aus prototypes/shared/assets/dlk.glb (sha256 ${sha}). Nicht von Hand ändern.\n`
  + `self.DLK_MODEL_GLB=${JSON.stringify(glb.toString('base64'))};\n`);
console.log(`${path.relative(root, out)}: ${(fs.statSync(out).size / 1024).toFixed(0)} KB (GLB ${(glb.length / 1024).toFixed(0)} KB, sha256 ${sha})`);
