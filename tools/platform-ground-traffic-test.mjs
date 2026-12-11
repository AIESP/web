import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createGroundTraffic,GROUND_TRAFFIC_KINDS} from '../web/platform/v3/playground/ground-traffic.js';

const zone = {id:'town',positionM:[-1.75,0,-40],headingDeg:0,
  spawn:{positionM:[0,0,0],headingDeg:0}};
const network = {zones:[zone],roads:[]};
const traffic = (kind='pedestrian',extra={})=>createGroundTraffic({network,
  scenario:{id:kind,zoneId:'town',trafficKind:kind,...extra}});
const approach = [0,0,-10];
const closeTo = (actual,expected,tolerance=1e-9)=>assert.ok(Math.abs(actual-expected)<=tolerance,
  `${actual} outside ${expected} ± ${tolerance}`);

test('targets wait for approach on the same level and then follow guest time',()=>{
  const controller = traffic();
  const initial = controller.snapshot();
  assert.equal(initial.state,'waiting');
  assert.deepEqual(initial.actors[0].velocityMps,[0,0,0]);
  assert.equal(controller.update({timeS:5,vehiclePositionM:[0,0,0]}).triggered,false);
  assert.equal(controller.update({timeS:6,vehiclePositionM:[0,7.5,-40]}).triggered,false);
  const triggered = controller.update({timeS:7,vehiclePositionM:approach});
  assert.equal(triggered.triggerTimeS,7);
  assert.deepEqual(triggered.actors[0].positionM,initial.actors[0].positionM);
  const moved = controller.update({timeS:8,vehiclePositionM:approach});
  closeTo(moved.actors[0].positionM[0],initial.actors[0].positionM[0]+1.35);
  assert.equal(moved.state,'running');
  assert.equal(controller.update({timeS:20}).state,'complete');
});

test('independent repeats, same-time reads and returned mutations preserve determinism',()=>{
  const first = traffic('cut-in'), second = traffic('cut-in');
  for (const timeS of [10,10.5,11,12,13,19]) {
    const input = {timeS,vehiclePositionM:approach};
    assert.deepEqual(first.update(input),second.update(input));
    assert.deepEqual(first.update(input),first.snapshot());
  }
  const value = first.snapshot();
  value.actors[0].positionM.fill(999);
  assert.deepEqual(first.snapshot(),second.snapshot());
});

test('clock rewind resets incident time and reset restores waiting targets',()=>{
  const controller = traffic('child');
  controller.update({timeS:10,vehiclePositionM:approach});
  const moved = controller.update({timeS:11});
  assert.equal(moved.elapsedS,1);
  const rewind = controller.update({timeS:2});
  assert.equal(rewind.triggered,false);
  assert.equal(rewind.elapsedS,0);
  assert.deepEqual(rewind.actors[0].velocityMps,[0,0,0]);
  const repeat = controller.update({timeS:3,vehiclePositionM:approach});
  assert.equal(repeat.triggerTimeS,3);
  assert.equal(controller.reset({timeS:0}).state,'waiting');
});

test('heading and lane-centre transform agree with the connected road spawn',()=>{
  const turned = createGroundTraffic({network:{zones:[{id:'bridge',positionM:[100,7.5,-40],
    headingDeg:180,spawn:{positionM:[101.75,7.5,-80],headingDeg:180}}]},
    scenario:{id:'bridge-brake',zoneId:'bridge',trafficKind:'lead-brake'}});
  const before = turned.snapshot().actors[0];
  closeTo(before.positionM[0],101.75);
  closeTo(before.positionM[1],8.25);
  closeTo(before.positionM[2],-52);
  closeTo(before.rotationRad[1],Math.PI);
  const sample = turned.update({timeS:1,vehiclePositionM:[101.75,7.5,-70]});
  closeTo(sample.actors[0].velocityMps[2],6);
});

test('a zone beyond a road endpoint anchors the incident to the actual traffic lane',()=>{
  const parking = {id:'parking',positionM:[140,0,110],headingDeg:180,
    spawn:{positionM:[143.25,0,65],headingDeg:180},roadIds:['parking-access']};
  const road = {id:'parking-access',pointsM:[[145,0,40],[145,0,95]],laneWidthM:3.5,bidirectional:true};
  const controller = createGroundTraffic({network:{zones:[parking],roads:[road]},
    scenario:{id:'parked-door',zoneId:'parking',trafficKind:'door'}});
  const before = controller.snapshot();
  closeTo(before.trigger.positionM[0],143.25);
  closeTo(before.trigger.positionM[2],95);
  assert.equal(controller.update({timeS:1,vehiclePositionM:parking.spawn.positionM}).triggered,true);
});

test('braking stops the lead car and lane-change velocity matches its trajectory',()=>{
  const braking = traffic('lead-brake');
  braking.update({timeS:0,vehiclePositionM:approach});
  const stop = braking.update({timeS:3}).actors[0];
  assert.ok(stop.velocityMps.every(value=>value===0));
  assert.deepEqual(braking.update({timeS:20}).actors[0].positionM,stop.positionM);
  const merge = traffic('cut-in');
  merge.update({timeS:0,vehiclePositionM:approach});
  const at = merge.update({timeS:1.4}).actors[0];
  const delta = .0001;
  const next = merge.update({timeS:1.4+delta}).actors[0];
  closeTo((next.positionM[0]-at.positionM[0])/delta,at.velocityMps[0],.001);
  closeTo(merge.update({timeS:4}).actors[0].positionM[0],0);
});

test('occlusion and door templates provide the same solid geometry for all consumers',()=>{
  const occlusion = traffic('occluded-pedestrian');
  const before = occlusion.snapshot();
  assert.equal(before.actors.length,2);
  assert.equal(before.actors[0].kind,'van');
  assert.equal(before.actors[1].kind,'pedestrian');
  occlusion.update({timeS:0,vehiclePositionM:approach});
  const moved = occlusion.update({timeS:2});
  assert.deepEqual(moved.actors[0].positionM,before.actors[0].positionM);
  assert.ok(moved.actors[1].positionM[0]>before.actors[1].positionM[0]);
  const doors = traffic('door');
  doors.update({timeS:0,vehiclePositionM:approach});
  const door = doors.update({timeS:2}).actors.find(value=>value.kind==='door');
  closeTo(door.openingDeg,70);
  assert.ok(door.positionM[0]<1.875);
  assert.equal(door.solid,true);
});

test('all supported target kinds produce bounded, finite box proxies on the pavement',()=>{
  for (const kind of GROUND_TRAFFIC_KINDS) {
    const controller = traffic(kind);
    controller.update({timeS:0,vehiclePositionM:approach});
    const sample = controller.update({timeS:5});
    assert.ok(sample.actors.length>0,kind);
    assert.equal(new Set(sample.actors.map(value=>value.id)).size,sample.actors.length);
    for (const item of sample.actors) {
      assert.equal(item.shape,'box');
      assert.equal(item.solid,true);
      assert.ok(item.sizeM.every(value=>Number.isFinite(value)&&value>0));
      assert.ok([...item.positionM,...item.rotationRad,...item.velocityMps].every(Number.isFinite));
      assert.ok(item.positionM[1]-item.sizeM[1]/2>=-1e-9);
    }
  }
});

test('unselected traffic is inactive and malformed input preserves the previous sample',()=>{
  const inactive = createGroundTraffic({network});
  assert.equal(inactive.snapshot().state,'inactive');
  assert.deepEqual(inactive.update({timeS:20,vehiclePositionM:approach}).actors,[]);
  const controller = traffic();
  const before = controller.snapshot();
  assert.throws(()=>controller.update({timeS:NaN,vehiclePositionM:approach}),{code:'INVALID_GROUND_TRAFFIC'});
  assert.throws(()=>controller.update({timeS:10,vehiclePositionM:[0,0,Infinity]}),{code:'INVALID_GROUND_TRAFFIC'});
  assert.deepEqual(controller.snapshot(),before);
  assert.throws(()=>createGroundTraffic({network,scenario:{id:'missing',zoneId:'missing',trafficKind:'pedestrian'}}),
    {code:'INVALID_GROUND_TRAFFIC'});
});
