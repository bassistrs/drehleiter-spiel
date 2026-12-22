const assert = require('node:assert/strict');
const D = require('../prototypes/shared/sim.js'), v = D.VEH;
const fixtures = [[22.5,15.5,0],[18.5,16.5,0],[25.5,20.5,0],[33.5,16.5,150],[30.5,15.5,150],[29.5,14.5,0]];
assert.equal(v.capacity,3);
assert.ok(v.aMin<0);
assert.ok(Math.abs(v.rear+D.poseKinematics({a:0,L:v.Lmin,bend:0}).h+v.korbD-v.totalLen)<1e-8);
assert.ok(Math.abs(v.frontOverhang+v.wheelbase+v.rearOverhang-v.len)<1e-9);
assert.equal(v.aMin,-17);
assert.ok(v.swingR<=v.rear);
const rearAngle=D.deg(Math.asin((.20+v.korbDrop-v.pivotH)/(D.ladderJointL(v.Lmin)+v.arm)));
const jointAngle=D.deg(Math.asin((v.pivotH-v.korbDrop-.20)/v.arm));
const minSupport=Object.fromEntries(D.SUPS.map(k=>[k,v.extMin]));
const maxSupport=Object.fromEntries(D.SUPS.map(k=>[k,{ext:v.extMax}]));
const minSupportState=Object.fromEntries(D.SUPS.map(k=>[k,{ext:v.extMin}]));
for(const b of [0,Math.PI/2,Math.PI,-Math.PI/2]){
  assert.ok(Math.abs(D.rmax({th:0,persons:3,sup:maxSupport},b)-19.75)<1e-8);
  assert.ok(Math.abs(D.rmax({th:0,persons:3,sup:minSupportState},b)-12.05)<1e-8);
  assert.ok(D.rmax({th:0,persons:2,sup:minSupportState},b)>D.rmax({th:0,persons:3,sup:minSupportState},b));
}

for(let n=0;n<fixtures.length;n++){
  const S=D.SCEN_DEFS[n]();
  // Same reachable corner-window variant used in the 3D game.
  if(S.id==='eckhaus'){
    const p=S.persons[2],f=S.facades[p.fi];p.t=f.axes.reduce((a,t)=>Math.abs(t-25.5)<Math.abs(a-25.5)?t:a,f.axes[0]);p.floor=2;p.W=[f.p0[0]+f.td[0]*p.t,f.p0[1]+f.td[1]*p.t];S.id='eckhaus-rettung';
  }
  const [x,y,th]=fixtures[n],P=D.place(S,x,y,D.rad(th)), boxes=D.vehicleContour(P);
  assert.ok(P.ok,S.id+' placement');
  const rest={az:P.th,a:0,L:v.Lmin,bend:0};
  assert.equal(D.motionIssue(S,P,rest,3,boxes),null);
  assert.equal(D.motionIssue(S,P,{...rest,a:-12},3,boxes)?.kind,'self');
  // Regression: direct rear drop starts with the fully retracted straight ladder.
  // After positioning behind the vehicle it may lower continuously to ground.
  // Rear sector: straight back, or the first free swing within ±40° (parked cars behind the vehicle).
  const rear={...rest,az:P.th+Math.PI};
  const rearAz=[0,-10,10,-20,20,-30,30,-40,40].map(d=>P.th+Math.PI+D.rad(d)).find(az=>!D.motionIssue(S,P,{...rear,az,a:rearAngle},3,boxes));
  assert.ok(rearAz!==undefined,S.id+' rear contour');
  const rearDrop={...rear,az:rearAz},low={...rearDrop,a:rearAngle};
  assert.ok(D.planMotion(S,P,rest,rearDrop,3,boxes),S.id+' rear approach');
  assert.ok(D.groundExitPoints(S,P,low,2),S.id+' rear exit');
  assert.equal(D.planMotion(S,P,rearDrop,low,3,boxes)?.length,1,S.id+' direct rear lowering');
  // Joint drop: unlock short extension and bend at 0 degrees with 3 occupants.
  const jointFree={...rear,L:v.bendMinL},jointDown={...jointFree,bend:jointAngle};
  assert.equal(D.motionIssue(S,P,{...rear,bend:1},3,boxes)?.kind,'joint');
  // External obstacles may still prevent lowering at this exact azimuth.
  // Never weaken those checks to make the rear movement work.
  for(const q of [jointFree,jointDown]){
    const issue=D.motionIssue(S,P,q,3,boxes);
    assert.ok(!issue||issue.kind==='external',S.id+' '+JSON.stringify(issue));
  }
  if(!D.motionIssue(S,P,jointFree,3,boxes)&&!D.motionIssue(S,P,jointDown,3,boxes)){
    assert.ok(D.planMotion(S,P,rear,jointFree,3,boxes),S.id+' extend to joint');
    assert.equal(D.planMotion(S,P,jointFree,jointDown,3,boxes)?.length,1,S.id+' direct joint drop');
    assert.ok(D.groundExitPoints(S,P,jointDown,2),S.id+' joint exit');
  }else assert.notEqual(n,0,'The open-road fixture must permit both methods');
  for(const person of S.persons){
    const r=D.reach(S,{...P,persons:2},person);
    assert.ok(r.ok,S.id+' reach '+person.id);
    assert.equal(D.pickupDecision(S,P,rest,person,1).ok,false);
    assert.ok(D.pickupDecision(S,P,r,person,1).ok);
    assert.equal(D.pickupDecision(S,P,r,person,3).reason,'full');
    assert.ok(D.planMotion(S,P,rest,r,2,boxes),S.id+' approach '+person.id);
    const ground=D.planGround(S,P,1,2,r,boxes);
    assert.ok(ground,S.id+' ground '+person.id);
    assert.ok(ground.pose.a<0);
    assert.ok(D.groundExitPoints(S,P,ground.pose,1));
    assert.equal(D.motionIssue(S,P,ground.pose,2,boxes),null);
    assert.ok(D.planMotion(S,P,ground.pose,rest,2,boxes),S.id+' return '+person.id);
  }
  if(n===5){
    const r1=D.reach(S,{...P,persons:2},S.persons[0]);
    const r2=D.reach(S,{...P,persons:3},S.persons[1]);
    assert.ok(D.pickupDecision(S,P,r2,S.persons[1],2).ok);
    assert.ok(D.planMotion(S,P,r1,r2,2,boxes));
    const g=D.planGround(S,P,2,3,r2,boxes);
    assert.ok(g&&D.groundExitPoints(S,P,g.pose,2).length===2);
  }
  console.log(S.name+': Rettungswege, Eigenkontur, Motorstopp-Aufnahmebedingungen und Bodenausstieg OK');
}
// A real reachable window farther away with minimum support refuses the
// third occupant even though the second occupant is permitted.
{
  const S=D.SCEN_DEFS[0](),P=D.place(S,10.5,14.5,0,minSupport,2);
  assert.ok(P.ok);
  const r=D.reach(S,P,S.persons[0]);
  assert.ok(r.ok);
  assert.ok(D.pickupDecision(S,P,r,S.persons[0],1).ok);
  assert.equal(D.pickupDecision(S,P,r,S.persons[0],2).reason,'load');
  const rear={az:P.th+Math.PI,a:0,L:v.Lmin,bend:0},free={...rear,L:v.bendMinL},down={...free,bend:jointAngle};
  assert.ok(D.rmax({...P,persons:3},free.az)>=D.poseKinematics(free).h+v.korbD);
  assert.equal(D.motionIssue(S,P,free,3),null);
  assert.equal(D.motionIssue(S,P,down,3),null);
}
console.log('Rear lowering, joint access with minimum support and load rejection: OK');
