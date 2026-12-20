// Erzeugt aus einer Prototyp-Seite eine einzelne HTML-Datei (z. B. zum Veröffentlichen als Artifact):
// lokale <script src="..."></script> werden inline eingesetzt.
//   node tools/bundle.mjs prototypes/3d-spike/index.html dist/3d-spike.html
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
const [src, out] = process.argv.slice(2);
if (!src || !out) { console.error('Aufruf: node tools/bundle.mjs <quelle.html> <ziel.html>'); process.exit(1); }
const html = readFileSync(src, 'utf8').replace(/<script src="(?!https?:)([^"]+)"><\/script>/g, (_, rel) => {
  const js = readFileSync(resolve(dirname(src), rel), 'utf8');
  if (/<\/script/i.test(js)) throw new Error(`${rel} enthält </script>`);
  return `<script>\n// ---- inline: ${rel} ----\n${js}\n</script>`;
});
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html);
console.log(`${out}: ${(html.length / 1024).toFixed(0)} KB`);
