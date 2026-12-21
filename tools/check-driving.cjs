const assert=require('node:assert/strict'),D=require('../prototypes/shared/sim.js');
const fixtures=[[22.5,15.5,0],[18.5,16.5,0],[25.5,20.5,0],[33.5,16.5,150],[30.5,15.5,150],[29.5,14.5,0]];
const {DRIVE}=D;
assert.ok(DRIVE.maxSpeed*3.6<=5.1);
for(let i=0;i<fixtures.length;i++){
  const S=D.SCEN_DEFS[i](),[x,y,angle]=fixtures[i],target={x,y,th:D.rad(angle)};
  assert.equal(D.driveIssue(S,target),null);
  const a=D.driveApproach(S,target);assert.ok(a,S.name+' route from edge');
  let p=a.spawn;
  assert.ok(Math.hypot(p.x-x,p.y-y)>2,S.name+' non-teleport spawn');
  assert.equal(D.driveIssue(S,p),null);
  for(const n of a.path){
    const q=D.driveSegment(S,p,n.dir*n.metres,n.steer);
    assert.ok(q,S.name+' swept collision-free');
    assert.ok(Math.hypot(q.x-n.x,q.y-n.y)<1e-6);
    assert.ok(Math.abs(D.angDiff(q.th,n.th))<1e-6);
    p=q;
  }
  assert.ok(D.drivingArrived(p,target));
  assert.ok(D.checkSetup(S,p.x,p.y,p.th).ok);
  console.log(S.name+': Einweisweg, Rückfahrkinematik und Aufbau am tatsächlichen Punkt OK');
}
const S=D.SCEN_DEFS[0](),p={x:22.5,y:15.5,th:0};
const f=D.driveAdvance(p,1,1),b=D.driveAdvance(p,-1,1);
assert.ok(f.th>0&&b.th<0,'reversing changes yaw direction');
const q=D.driveAdvance(f,-1,1);
assert.ok(Math.hypot(q.x-p.x,q.y-p.y)<1e-8&&Math.abs(q.th-p.th)<1e-8,'reversible bicycle geometry');
assert.equal(D.drivingArrived({...p,x:p.x+.46},p),false);
assert.equal(D.drivingArrived({...p,th:D.rad(7)},p),false);
assert.equal(D.driveSegment(S,{x:2.5,y:15.5,th:0},-4,0),null);
assert.ok(D.driveIssue(S,{x:31,y:18.9,th:0}));
console.log('Speed, turning, hard boundary, parked car and arrival tolerances: OK');
