const assert = require('node:assert/strict');
const D = require('../prototypes/shared/sim.js'), v = D.VEH;
const fixtures = [[22.5,15.5,0],[18.5,16.5,0],[25.5,20.5,0],[33.5,16.5,150],[30.5,15.5,150],[29.5,14.5,0]];
assert.equal(v.capacity,3);
assert.ok(v.aMin<0);
assert.ok(Math.abs(v.rear+D.poseKinematics({a:0,L:v.Lmin,bend:0}).h+v.korbD-v.totalLen)<1e-8);
let blockedLoad=false;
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
  for(const person of S.persons){
    const r=D.reach(S,{...P,persons:2},person);
    assert.ok(r.ok,S.id+' reach '+person.id);
    assert.equal(D.pickupDecision(S,P,rest,person,1).ok,false);
    assert.ok(D.pickupDecision(S,P,r,person,1).ok);
    assert.equal(D.pickupDecision(S,P,r,person,3).reason,'full');
    blockedLoad ||= D.pickupDecision(S,P,r,person,2).reason==='load';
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
assert.ok(blockedLoad,'at least one reach must reject an additional passenger on load grounds');
