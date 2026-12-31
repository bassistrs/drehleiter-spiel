// Exercise the real readInput implementation, including touch, keyboard and gamepad.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'prototypes/3d-spike/index.html'), 'utf8');
const bundled = fs.readFileSync(path.join(root, 'ios/DrehleiterSim/Game/DrehleiterGame.html'), 'utf8');
const code = source.slice(source.indexOf('function ladderStickAxes('), source.indexOf("addEventListener('keyup'"));
assert.ok(code.includes('function readInput()'));
const g = { G: {cam:'korb'}, stL: {x:0,y:0}, stR: {x:0,y:0}, keys: {}, navigator: {getGamepads:()=>[]}, clamp: (v,l,h)=>Math.max(l,Math.min(h,v)), nextLimit() {} };
vm.createContext(g);
vm.runInContext(code, g);
const expected = (rot=0, ext=0, up=0, bend=0)=>({rot,ext,up,bend});
function inputs(lx,ly,rx,ry){Object.assign(g.stL,{x:lx,y:ly});Object.assign(g.stR,{x:rx,y:ry});}
function eq(want){assert.deepEqual({...g.readInput()},want);}
// All eight directions. Screen/physical forward = positive stick.y.
for (const [controls,want] of [
 [[0,1,0,0],expected(0,0,-1)], [[0,-1,0,0],expected(0,0,1)],
 [[1,0,0,0],expected(1)], [[-1,0,0,0],expected(-1)],
 [[0,0,0,1],expected(0,1)], [[0,0,0,-1],expected(0,-1)],
 [[0,0,1,0],expected(0,0,0,1)], [[0,0,-1,0],expected(0,0,0,-1)],
 [[.5,-.5,-.5,.5],expected(.25,.25,.25,-.25)], [[.05,-.05,-.05,.05],expected()]
]) {
  inputs(...controls);eq(want);
  inputs(0,0,0,0); // Controller axes use the opposite Y sign to touch.
  const [lx,ly,rx,ry]=controls;g.navigator.getGamepads=()=>[{axes:[lx,-ly,rx,-ry],buttons:[]}];eq(want);
  g.navigator.getGamepads=()=>[];
}
// Preserve keyboard shortcuts and prevent ladder touch control from leaking to the other cameras.
for(const [key,want] of Object.entries({w:expected(0,1),s:expected(0,-1),a:expected(-1),d:expected(1),i:expected(0,0,1),k:expected(0,0,-1),j:expected(0,0,0,-1),l:expected(0,0,0,1)})){
 g.keys={[key]:true};eq(want);
}
g.keys={};inputs(1,1,1,1);g.G.cam='walk';eq(expected());g.G.cam='orbit';eq(expected());
for(const text of ['▲ Neigen · ▼ Aufrichten','▲ Ausfahren · ▼ Einfahren','◀ Strecken · ▶ Abwinkeln']){
 assert.ok(source.includes(text));assert.ok(bundled.includes(text));
}
console.log('Magirus touch and gamepad axes, diagonal, dead zone, keyboard compatibility, offline labels: OK');
