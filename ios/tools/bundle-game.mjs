import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
const toolDir = dirname(fileURLToPath(import.meta.url));
const root = resolve(toolDir, '../..');
process.chdir(root);
import { build } from 'esbuild';
const src=readFileSync('prototypes/3d-spike/index.html','utf8');
const sim=readFileSync('prototypes/shared/sim.js','utf8');
const audio=readFileSync('prototypes/shared/engine-audio.js','utf8');
const model=readFileSync('prototypes/shared/dlk-model.js','utf8');
const moduleMatch = src.match(/<script type="module">([\s\S]*?)<\/script>/);
if (!moduleMatch) throw new Error('Das 3D-Modul wurde nicht gefunden. Bitte den Export anpassen.');
let app = moduleMatch[1];
// Embedded webviews may not grant the Gamepad API permission. Keyboard and touch should still work.
app=app.replace("const gp = navigator.getGamepads ? [...navigator.getGamepads()].find(g => g) : null;", "let gp = null; try { gp = navigator.getGamepads ? Array.from(navigator.getGamepads()).find(g => g) : null; } catch (_) { /* gamepad not permitted in this preview */ }");
// The regular WebGL 2 renderer is unchanged, with a specific error instead of indefinite loading.
app=app.replace("const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true });", "const renderer = (() => { try { return new THREE.WebGLRenderer({ canvas: cv, antialias: true }); } catch (e) { throw new Error('WebGL 2 konnte nicht gestartet werden. ' + (e.message || e)); } })();\ncv.addEventListener('webglcontextlost', e => { e.preventDefault(); window.__dlPreviewError('Der WebGL-Kontext wurde vom Browser beendet. Bitte Vorschau neu laden.'); });");
// Confirm the first rendered frame before clearing the startup notice.
app=app.replace("$('load').hidden = true;\n  }, 30);", "window.__dlSceneReady = true;\n  }, 30);");
app=app.replace("$('load').hidden = false; $('load').textContent = 'Einsatz wird vorbereitet …';", "window.__dlSceneReady = false; $('load').hidden = false; $('load').textContent = 'Einsatz wird vorbereitet …';");
app=app.replace("renderer.render(scene, camera);", "renderer.render(scene, camera);\n  if (window.__dlSceneReady && !window.__dlPreviewFailed) { $('load').hidden = true; window.__dlFirstFrame = true; }");
// Render directly when the app is not running inside Claude's specific hot-reload environment.
// All scenario, vehicle and physics code is retained from the repository.
const compiled=await build({stdin:{contents:app,resolveDir:toolDir,sourcefile:'app.js'},bundle:true,format:'iife',platform:'browser',target:['safari17','chrome110'],minify:true,legalComments:'inline',write:false});
const js=compiled.outputFiles[0].text;
const guard=`<script>\n(function () {\n  var load = document.getElementById('load');\n  window.__dlPreviewFailed = false;\n  window.__dlFirstFrame = false;\n  window.__dlPreviewError = function (message) {\n    if (window.__dlPreviewFailed) return;\n    window.__dlPreviewFailed = true;\n    load.hidden = false;\n    load.textContent = '3D-Start fehlgeschlagen: ' + message;\n  };\n  window.addEventListener('error', function (e) { if (e.target && e.target.tagName === 'LINK') return; if (e.message || (e.target && e.target.tagName === 'SCRIPT')) window.__dlPreviewError(e.message || 'JavaScript-Skript konnte nicht geladen werden.'); }, true);\n  window.addEventListener('unhandledrejection', function (e) { window.__dlPreviewError(String(e.reason && e.reason.message || e.reason || 'Unbekannter Fehler')); });\n  setTimeout(function () { if (!window.__dlFirstFrame && !window.__dlPreviewFailed) window.__dlPreviewError('Nach 30 Sekunden wurde keine 3D-Szene angezeigt. Möglicherweise blockiert die Vorschau WebGL oder die Spielskripte.'); }, 30000);\n})();\n</script>`;
const html=src.replace('<head>', `<head>
<!-- DLSim-OTA-Runtime: ios-web-v1 -->
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; object-src 'none'; base-uri 'none'; frame-src 'none'; worker-src 'none'; media-src 'none'">
`).replace(/^<link.*(?:fonts\.googleapis\.com).*\n/gm,'')
 .replace('<title>Drehleiter 3D-Spike</title>','<title>Drehleiter.Sim – iOS-Test</title>')
 .replace('</style>',`@media(max-width:500px) and (orientation:portrait){
  .top{display:grid;grid-template-columns:minmax(0,1fr) 84px;gap:6px;z-index:5}
  .top #scen{grid-column:1/-1;width:100%;height:44px}
  .top .seg{width:100%;height:44px}.top .seg button{flex:1;padding:0 6px;font-size:14px;min-width:0}
  .top .chip:last-child{padding:4px 5px;height:44px;min-height:44px;text-align:center;justify-content:center;overflow:hidden}
  #fps{font-size:10px;line-height:1.15;overflow-wrap:anywhere}
  .disp{top:calc(110px + env(safe-area-inset-top));padding:6px 8px;gap:4px}#dFeld{height:74px}
  #load{z-index:20}
}</style>` )
 .replace('Lade 3D-Engine …','Starte integrierte 3D-Engine …')
 .replace(/<script type="importmap">[\s\S]*?<\/script>\s*<script src="\.\.\/shared\/sim\.js"><\/script>\s*<script src="\.\.\/shared\/engine-audio\.js"><\/script>\s*<script src="\.\.\/shared\/dlk-model\.js"><\/script>\s*<script>[\s\S]*?<\/script>\s*<script type="module">[\s\S]*?<\/script>/,()=>guard+'\n<script>\n'+sim+'\n</script>\n<script>\n'+audio+'\n</script>\n<script>\n'+model+'\n</script>\n<script>\n'+js.replace(/<\/script/gi,'<\\/script')+'\n</script>')
 .replace('<div id="load">Starte integrierte 3D-Engine …</div>', '<div id="load">Starte integrierte 3D-Engine …<noscript><p>JavaScript ist in dieser Vorschau deaktiviert. Bitte in einem Browser mit JavaScript öffnen.</p></noscript></div>');
if (/<script[^>]+(?:src=|type="module"|type="importmap")/i.test(html)) throw new Error('Der Export enthält noch externe oder modulare Skripte.');
mkdirSync('ios/DrehleiterSim/Game', { recursive: true });
writeFileSync('ios/DrehleiterSim/Game/DrehleiterGame.html', html);
console.log('Bundle:',html.length,'Zeichen, externe Skripte:',(html.match(/<script[^>]+src=/g)||[]).length);
