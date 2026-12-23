import test from 'node:test';
import assert from 'node:assert/strict';
import {createStackomaV6PlantSpec} from '../web/platform/v3/examples/stackoma-v6/plant.js';
import {playgroundPreset} from '../web/platform/v3/playground/presets.js';
import {resolveGroundScenario} from '../web/platform/v3/playground/ground-scenarios.js';
import {createRoadMonitor,prepareRoadRoute} from '../web/platform/v3/playground/road-route.js';
import {tunnelRoute} from '../web/platform/v3/playground/road-tunnel.js';

const ground=playgroundPreset('ground'),id='tunnel-entry';
const course=prepareRoadRoute(tunnelRoute(id,ground));
const wheels=createStackomaV6PlantSpec().bodies.filter(b=>b.id.startsWith('wheel-'));
const altered=fn=>({...ground,objects:ground.objects.map(o=>o.roadId==='tunnel-road'?fn(o):o).filter(Boolean)});

// Pose fixtures exercise the independent measurement rules. These samples do
// not establish wheel-speed acknowledgement, which belongs to the lap runner.
function sample(station,dx=0){
  const [x,,z]=course.at(station),s=course.scale;
  return {timeS:station,speedMps:1,positionM:[x+dx,.03411*s,z],rotation:[0,1,0,0],
    wheels:wheels.map(({id,positionM:[u,h,v]})=>({
      id,positionM:[x+dx-u*s,h*s,z-v*s],rotation:[0,1,0,0],
    }))};
}

function through(end,route=course){
  const monitor=createRoadMonitor(route);
  for(let i=0;i<=end;i++)if(monitor.sample(sample(i)).failure)break;
  return monitor;
}

test('the original tunnel start, actual portal faces and exit connector define this course',()=>{
  assert.equal(course.zoneId,'tunnel');
  assert.equal(course.scale,9);
  assert.deepEqual(course.pathM[0],resolveGroundScenario(id,ground).spawn.positionM);
  assert.deepEqual(course.pathM.at(-1),[337.125,0,-205]);
  assert.equal(course.lengthM,160);
  assert.deepEqual(course.gates.map(({id,stationM})=>[id,Number(stationM.toFixed(2))]),
    [['entry',14.96],['interior',80],['exit',145.04]]);
  assert.throws(()=>tunnelRoute('tunnel-exit',ground));
});

test('no substitute route for a missing roof, gap in a wall or disconnected road surface',()=>{
  for(const role of ['tunnel-roof','tunnel-wall','road-surface']){
    const object=ground.objects.find(o=>o.roadId==='tunnel-road'&&o.role===role&&Math.abs(o.positionM[2]+285)<8);
    assert.ok(object);
    assert.throws(()=>tunnelRoute(id,altered(o=>o===object?{...o,solid:false}:o)),/continuous east tunnel/);
  }
});

test('the three real passages and positive clearances are recorded through the final stop',()=>{
  const monitor=through(160);
  const end=monitor.finish({...sample(160.2),speedMps:0,phase:'paused'});
  assert.equal(end.failure,null);
  assert.equal(end.crossed,true);
  assert.deepEqual(end.gates.map(g=>g.stationM),[15,80,146]);
  assert.equal(end.metrics.coveredDistanceM,130.08);
  assert.ok(end.metrics.insideSamples>100);
  assert.equal(end.metrics.minLaneClearanceM,.293);
  assert.equal(end.metrics.minWallClearanceM,4.748);
  assert.equal(end.metrics.minRoofClearanceM,3.159);
  assert.equal(end.metrics.exitClearanceM,13.369);
  assert.equal(end.metrics.opticsMeasured,false);
  assert.equal(end.metrics.envelope,'wheel-poses');
});

test('reaching the exit with the rear still in the tunnel does not complete the test',()=>{
  const monitor=through(146);
  assert.equal(monitor.read().checkpoints,3);
  assert.ok(monitor.read().metrics.exitClearanceM<0);
  assert.equal(monitor.finish(sample(146)).failure,'finish-missed');
  assert.equal(through(10).sample(sample(81)).failure,'discontinuous');
  assert.equal(createRoadMonitor(course).sample(sample(15)).failure,'wrong-start');
  assert.equal(through(162).finish(sample(162)).failure,'finish-missed');
  assert.equal(through(159).finish({...sample(159.8),speedMps:0}).failure,'finish-missed');
  assert.equal(through(160).finish(sample(160)).failure,'stop-unconfirmed');
});

test('reject missing or stale wheel poses and lane incursions by either the body or a steered tyre',()=>{
  for(const change of [p=>p.wheels.pop(),p=>p.wheels[2].positionM[1]+=2,p=>p.wheels[0].positionM[2]++]){
    const p=sample(0);change(p);
    assert.equal(createRoadMonitor(course).sample(p).failure,'no-pose');
  }
  assert.equal(through(1).sample(sample(2,.32)).failure,'lane-departure');
  const p=sample(2,.25),angle=Math.PI+.75;
  p.wheels.find(w=>w.id==='wheel-lf').rotation=[0,Math.sin(angle/2),0,Math.cos(angle/2)];
  assert.equal(through(1).sample(p).failure,'lane-departure');
});

test('a low roof or shifted wall only blocks the vehicle at the affected panel',()=>{
  for(const [role,key] of [['tunnel-roof','minRoofClearanceM'],['tunnel-wall','minWallClearanceM']]){
    const network=altered(o=>{
      if(o.role!==role||o.positionM[2]<-300)return o;
      const [x,y,z]=o.positionM;
      return {...o,positionM:role==='tunnel-roof'?[x,3.3,z]:[x<340?335.65:x,y,z]};
    });
    const monitor=through(80,prepareRoadRoute(tunnelRoute(id,network)));
    const measured=monitor.read();
    assert.equal(measured.failure,'collision');
    assert.ok(measured.metrics[key]<=0);
    assert.equal(measured.checkpoints,1);
    assert.ok(measured.stationM>60&&measured.stationM<70);
  }
});
