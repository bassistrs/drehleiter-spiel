const assert=require('node:assert/strict');
const D=require('../prototypes/shared/sim.js'),v=D.VEH;
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8, a+' != '+b);
const minPose={az:0,a:0,L:v.Lmin,bend:0};
near(D.rotationRate(minPose),90/19);
const longPose={...minPose,L:v.Lmax};
assert.ok(D.rotationRate(longPose)<D.rotationRate(minPose));
near(D.rotationRate(longPose)*(D.poseKinematics(longPose).h+v.korbD),D.rotationRate(minPose)*(D.poseKinematics(minPose).h+v.korbD));
assert.ok(D.rotationRate({...longPose,a:75})<=v.rot);
const S=D.SCEN_DEFS[0]();
const invalid=D.checkSetup(S,23.5,21.5,0);
assert.equal(invalid.ok,false);
assert.ok(invalid.reason.includes('Gehweg'));
assert.equal(D.checkSetup(S,31,18.9,0).ok,false,'parked car');
assert.equal(D.checkSetup(S,23.5,9.5,0).ok,false,'building');
assert.equal(D.checkSetup(S,-.2,15.5,0).ok,false,'outside scene');
const P=D.checkSetup(S,22.5,15.5,0);
assert.ok(P.ok);
assert.equal(P.P.px,22.5);assert.equal(P.P.py,15.5);assert.equal(Object.keys(P.P.sup).length,4);
assert.equal(D.motionIssue(S,P.P,P.rest,3,P.boxes),null);
const r=D.reach(S,{...P.P,persons:2},S.persons[0]);
assert.ok(r.ok&&D.planMotion(S,P.P,P.rest,r,2,P.boxes));
let tacticallyBad=false;
for(let x=2.5;x<45;x+=1){
  const res=D.checkSetup(S,x,15.5,0);
  if(res.ok&&!D.evaluate(S,x,15.5,0).ok){tacticallyBad=true;break;}
}
assert.ok(tacticallyBad,'physically valid but tactically poor setup must remain possible');
console.log('Placement validation, realistic rotation rate and independent tactical reach: OK');
