import test from 'node:test';
import assert from 'node:assert/strict';
import {cornerRoute} from '../web/platform/v3/playground/road-corners.js';
import {playgroundPreset} from '../web/platform/v3/playground/presets.js';
import {roadLengthM,sampleRoadAlignment} from '../web/platform/v3/playground/road-geometry.js';
import {resolveGroundScenario} from '../web/platform/v3/playground/ground-scenarios.js';
import {createStackomaV6PlantSpec} from '../web/platform/v3/examples/stackoma-v6/plant.js';

const ground=playgroundPreset('ground'),sBend='s-bend',moose='double-lane-change';
const wheels=createStackomaV6PlantSpec().bodies.filter(b=>b.id.startsWith('wheel-'));
const close=(a,b,tolerance=1e-6)=>assert.ok(Math.abs(a-b)<tolerance,a+' / '+b);
const rotation=(yaw,spin=0)=>[
  Math.sin(spin/2)*Math.cos(yaw/2),Math.sin(yaw/2)*Math.cos(spin/2),
  -Math.sin(yaw/2)*Math.sin(spin/2),Math.cos(spin/2)*Math.cos(yaw/2),
];

// Geometric fixtures for the route-specific judge, independent of UART,
// gate projection and the final firmware/stop checks in the shared runner.
function fixture(id){
  const route=cornerRoute(id),judge=route.createJudge(),road={pointsM:route.pathM};
  const lengthM=roadLengthM(road),at=s=>sampleRoadAlignment(road,s).point;
  function pose(stationM,side=0){
    const a=at(stationM-.48),b=at(stationM+.48),yaw=Math.atan2(a[0]-b[0],a[2]-b[2]);
    const c=Math.cos(yaw),s=Math.sin(yaw),origin=at(stationM);
    const positionM=[origin[0]+side*c,.24,origin[2]-side*s];
    return {stationM,positionM,timeS:stationM,rotation:rotation(yaw),
      wheels:wheels.map(({id,positionM:[x,y,z]})=>({
        id,rotation:rotation(yaw,stationM/route.scale/.05461),
        positionM:[positionM[0]+route.scale*(x*c+z*s),y*route.scale,positionM[2]+route.scale*(z*c-x*s)],
      }))};
  }
  const observe=raw=>judge.sample(raw,raw);
  return {route,judge,pose,observe,lengthM};
}

test('corner routes use the original spawns, right lane vertices and full cone corridor',()=>{
  const bend=fixture(sBend),change=fixture(moose);
  for(const {route,lengthM} of [bend,change]){
    assert.deepEqual(route.pathM[0],resolveGroundScenario(route.id,ground).spawn.positionM);
    assert.equal(route.scale,route.id===sBend?10:9);
    assert(route.gates.every((g,i)=>g.stationM>(route.gates[i-1]?.stationM??0)&&g.stationM<lengthM));
  }
  const road=ground.roads.find(r=>r.id==='s-bends-road');
  assert.deepEqual(bend.route.gates.map(g=>g.id),['right-bend','left-bend','final-right']);
  assert.equal(bend.route.pathM.length,road.pointsM.length);
  const paint=name=>ground.objects.find(o=>o.roadId===road.id&&o.marking===name);
  const left=paint('opposing-right'),right=paint('right-edge');
  const laneMiddle=(left.offsetM+left.widthM/2+right.offsetM-right.widthM/2)/2;
  for(const [i,p] of bend.route.pathM.entries()){
    if(!i||i===road.pointsM.length-1)continue;
    const [x,,z]=road.pointsM[i];
    close(Math.hypot(p[0]-x,p[2]-z),laneMiddle);
  }
  assert.deepEqual(bend.route.pathM.at(-1),sampleRoadAlignment(road,road.lengthM-12,laneMiddle).positionM);
  assert.deepEqual(change.route.gates.map(g=>g.id),['entry','avoid','hold','return']);
  assert.deepEqual(change.route.pathM.slice(1),ground.testFixtures.moose.pathM);
  assert.throws(()=>cornerRoute('moose-intrusion'),/Unknown/);
  assert.throws(()=>cornerRoute(moose,{...ground,objects:[]}),/cones/);
});

test('observed steering reversals, lane recovery and minimum clearance follow the original road',()=>{
  for(const id of [sBend,moose]){
    const {judge,pose,observe,lengthM}=fixture(id);
    for(let i=0;i<=Math.ceil(lengthM*5);i++){
      const {failure}=observe(pose(Math.min(i/5,lengthM)));
      assert.equal(failure,undefined,id+' at '+i/5+' m');
    }
    const {metrics,failure}=judge.finish();
    assert.equal(failure,undefined);
    assert.equal(metrics.envelope,'wheel-poses');
    assert.ok(metrics.minLaneClearanceM>0);
    if(id===sBend){
      assert(metrics.peakLeftDeg>48&&metrics.peakRightDeg>41);
    }else{
      close(metrics.maxShiftM,ground.testFixtures.moose.lateralOffsetM);
      assert.equal(metrics.returnErrorM,0);
      assert(metrics.minConeClearanceM>0);
    }
    assert(metrics.maxYawRateDegS>0);
  }
});

test('a centred chassis is insufficient when a steered wheel crosses the double yellow line',()=>{
  const {pose,observe,route}=fixture(sBend);
  const raw=pose(0,-.1);
  assert(Math.abs(raw.positionM[0]-route.pathM[0][0])<route.maxOffsetM);
  assert.equal(observe(raw).failure,undefined);
  const next=pose(.2,-.1);
  next.wheels.find(w=>w.id==='wheel-lf').rotation=rotation(.50);
  const result=observe(next);
  assert.equal(result.failure,'lane-departure');
  assert(result.metrics.minLaneClearanceM<0);
});

test('swept full-width tyre catches a cone between two clear poses without a centre-line violation',()=>{
  const {pose,observe,judge,route}=fixture(moose);
  const at=route.gates[0].stationM-.101477*route.scale,side=.446;
  assert(side<route.maxOffsetM);
  const first=pose(at-1.1,side),second=pose(at+1.1,side);
  assert(fixture(moose).observe(second).metrics.minConeClearanceM>0);
  assert(observe(first).metrics.minConeClearanceM>0);
  const result=observe(second);
  assert.equal(result.failure,'cone-contact');
  assert(result.metrics.minConeClearanceM<0);
  assert(result.metrics.minLaneClearanceM>0);
  assert.equal(judge.finish().failure,'cone-contact');
});

test('missed bends, waiting at the entry, straight shortcuts and lost wheel data cannot pass',()=>{
  for(const id of [sBend,moose]){
    const {judge,observe,pose}=fixture(id);
    observe(pose(0));
    assert.match(judge.finish().failure,/^missed-/);
    for(const invalidate of [
      raw=>delete raw.wheels,
      raw=>raw.wheels.pop(),
      raw=>raw.wheels[0].positionM[0]+=1,
      raw=>raw.wheels[1].rotation.fill(0),
    ]){
      const invalid=fixture(id),raw=invalid.pose(1);
      invalid.observe(invalid.pose(0));
      invalidate(raw);
      assert.equal(invalid.observe(raw).failure,'no-pose');
    }
  }
  const {pose,observe}=fixture(moose);
  // Travel straight down the original lane instead of moving into the offset lane.
  const point=pose(80);
  const dx=145-point.positionM[0];
  for(const body of [point,...point.wheels])body.positionM[0]+=dx;
  assert.equal(observe(point).failure,'lane-departure');
});

test('passing the right location with an incorrect bend exit heading fails the turn gate',()=>{
  const {pose,observe,route,judge}=fixture(sBend);
  const gate=route.gates[0].stationM;
  for(let at=0;at<gate;at+=.5)assert.equal(observe(pose(at)).failure,undefined);
  const mismatch=pose(gate);
  const heading=2*Math.atan2(mismatch.rotation[1],mismatch.rotation[3]);
  mismatch.rotation=rotation(heading+(route.limits.turnToleranceDeg+2)*Math.PI/180);
  const {failure,metrics}=observe(mismatch);
  assert(metrics.minLaneClearanceM>0);
  assert.equal(failure,'missed-turn');
  assert.equal(judge.finish().failure,'missed-turn');
});
