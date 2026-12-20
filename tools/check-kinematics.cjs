const assert = require('node:assert/strict');
const D = require('../prototypes/shared/sim.js'), v = D.VEH;
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-8, a+' != '+b);
// Stowed basket begins in front of the cab; the arm is nested in the ladder.
near(D.ladderJointL(v.Lmin)+v.arm,v.totalLen-v.rear-v.korbD);
for(let L=v.Lmin;L<=v.Lmax;L+=.05){
  near(D.ladderNominalL(D.ladderJointL(L)),L);
  assert.ok(D.ladderJointL(L+.05)>D.ladderJointL(L));
}
near(D.ladderJointL(v.bendMinL),v.bendMinL);
near(D.ladderJointL(v.Lmax),v.Lmax);
for(const def of D.SCEN_DEFS){
  const scenario=def(), solution=D.solve(scenario);
  assert.ok(solution.solvable,scenario.name+' is not solvable');
  for(const ref of solution.ref){
    for(const result of D.evaluate(scenario,ref.x,ref.y,ref.th).res.filter(r=>r.ok)){
      const L=D.ladderJointL(result.L), a=D.rad(result.a), bend=D.rad(result.bend);
      near(result.hA,L*Math.cos(a));
      near(result.zA,v.pivotH+L*Math.sin(a));
      near(result.h,L*Math.cos(a)+v.arm*Math.cos(a-bend));
      near(result.korbZ,v.pivotH+L*Math.sin(a)+v.arm*Math.sin(a-bend)-v.korbDrop);
    }
  }
  console.log(scenario.name+': OK');
}
