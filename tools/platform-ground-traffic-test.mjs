import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createGroundTraffic,GROUND_TRAFFIC_KINDS,measureGroundOcclusion} from '../web/platform/v3/playground/ground-traffic.js';
import {scanPlaygroundLidar} from '../web/platform/v3/playground/sensors.js';

const zone = {id:'town',positionM:[-1.75,0,-40],headingDeg:0,
  spawn:{positionM:[0,0,0],headingDeg:0},roadIds:['town-road']};
const network = {zones:[zone],roads:[{
  id:'town-road',pointsM:[[-1.75,0,0],[-1.75,0,-100]],bidirectional:true,laneWidthM:3.5,speedKph:30,
}],railways:[{
  id:'test-rail',pointsM:[[-200,0,-40],[200,0,-40]],speedMps:14,zoneIds:['town'],
}]};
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

test('van, hedge and wall ghost targets are geometrically hidden, then emerge in the same LiDAR geometry',()=>{
  const sensor = {id:'reference-lidar',type:'lidar',mount:{type:'world'},positionM:[0,0,0],rotationDeg:[0,0,0],
    horizontalFovDeg:45,verticalFovDeg:20,samples:181,channels:16,maxRangeM:60};
  for (const kind of ['occluded-pedestrian','ghost-pedestrian','occluded-cyclist','corner-pedestrian']) {
    const controller = traffic(kind);
    const before = controller.snapshot();
    const targetId = before.visibility[0].targetId;
    assert.equal(before.visibility[0].blockedCount,9,kind);
    assert.equal(before.visibility[0].fullyOccluded,true,kind);
    const pose = {positionM:before.visibility[0].eyeM,rotation:[0,0,0,1]};
    const hidden = scanPlaygroundLidar({objects:before.actors},sensor,pose);
    assert.equal(hidden.objectIds.includes(targetId),false,kind);
    assert.ok(hidden.objectIds.some(id=>before.visibility[0].occluderIds.includes(id)),kind);
    controller.update({timeS:0,vehiclePositionM:approach});
    const waiting = controller.update({timeS:.6});
    assert.deepEqual(waiting.actors[1].positionM,before.actors[1].positionM,kind);
    const after = controller.update({timeS:2.6});
    assert.equal(after.visibility[0].blockedCount,0,kind);
    const visible = scanPlaygroundLidar({objects:after.actors},sensor,pose);
    assert.equal(visible.objectIds.includes(targetId),true,kind);
  }
});

test('visibility checks follow a rotated road and accept an explicitly positioned camera',()=>{
  const controller = createGroundTraffic({network:{zones:[{...zone,headingDeg:90}],roads:[]},
    scenario:{id:'rotated-ghost',zoneId:'town',trafficKind:'ghost-pedestrian'}});
  const sample = controller.snapshot();
  const target = sample.actors.find(value=>value.visibilityRole==='emerging-target');
  const occluders = sample.actors.filter(value=>value.visibilityRole==='occluder');
  assert.equal(measureGroundOcclusion({eyeM:sample.visibility[0].eyeM,target,occluders}).fullyOccluded,true);
  const overhead = [...target.positionM];overhead[1]+=15;
  assert.equal(measureGroundOcclusion({eyeM:overhead,target,occluders}).blockedCount,0);
});

test('scripted double lane change leaves the lane, holds the offset and returns smoothly',()=>{
  const controller = traffic('double-lane-change');
  controller.update({timeS:0,vehiclePositionM:approach});
  const departure = controller.update({timeS:1.2}).actors[0];
  assert.ok(departure.positionM[0]<0);
  assert.ok(departure.velocityMps[0]<0);
  closeTo(controller.update({timeS:2.1}).actors[0].positionM[0],-3.5);
  const returning = controller.update({timeS:3.2}).actors[0];
  assert.ok(returning.velocityMps[0]>0);
  closeTo(controller.update({timeS:4.2}).actors[0].positionM[0],0);
  assert.equal(returning.trajectory,'scripted-double-lane-change');
});

test('segmented trains follow the elevated rail path with fixed arc-distance spacing',()=>{
  const tracks = {id:'graded-rail',zoneIds:['town'],speedMps:14,
    pointsM:[[-200,0,-40],[0,4,-40],[200,8,-40]]};
  const controller = createGroundTraffic({network:{...network,railways:[tracks]},
    scenario:{id:'rail-connection-ramp',zoneId:'town',trafficKind:'train-crossing'}});
  const before = controller.snapshot();
  assert.equal(before.actors.length,4);
  assert.ok(before.actors.every(value=>value.railwayId==='graded-rail'));
  controller.update({timeS:0,vehiclePositionM:approach});
  const after = controller.update({timeS:2});
  for (let index=0;index<after.actors.length;index++) {
    const unit = after.actors[index], initial = before.actors[index];
    closeTo(unit.railDistanceM-initial.railDistanceM,28);
    const dx = unit.positionM[0]+200;
    closeTo(unit.positionM[1]-unit.sizeM[1]/2-.12,dx*.02);
    const [pitch,yaw] = unit.rotationRad;
    const facing = [-Math.sin(yaw),Math.sin(pitch)*Math.cos(yaw),-Math.cos(pitch)*Math.cos(yaw)];
    for (let axis=0;axis<3;axis++) closeTo(facing[axis],unit.velocityMps[axis]/14,1e-7);
    if (index) {
      const prior = after.actors[index-1];
      closeTo(prior.railDistanceM-unit.railDistanceM,(prior.sizeM[2]+unit.sizeM[2])/2+1.2);
    }
  }
});

test('both decks move independently without collapsing cars together at the rail endpoints',()=>{
  const railways = [20,30].map(height=>({id:'deck-'+height,zoneIds:['town'],speedMps:14,
    pointsM:[[-200,height,-40],[200,height,-40]]}));
  const controller = createGroundTraffic({network:{...network,railways},
    scenario:{id:'double-deck-rail-bridge',zoneId:'town',trafficKind:'train-crossing'}});
  controller.update({timeS:0,vehiclePositionM:approach});
  const during = controller.update({timeS:2});
  assert.equal(during.actors.length,8);
  assert.equal(new Set(during.actors.map(value=>value.id)).size,8);
  closeTo(during.actors[4].positionM[1]-during.actors[0].positionM[1],10);
  const complete = controller.update({timeS:100});
  assert.equal(complete.state,'complete');
  for (const railway of railways) {
    const units = complete.actors.filter(value=>value.railwayId===railway.id);
    assert.equal(new Set(units.map(value=>value.railDistanceM)).size,4);
    assert.ok(units.every(value=>value.velocityMps.every(component=>component===0)));
  }
});

test('train targets require an actual nonvertical railway path',()=>{
  const create = railways=>createGroundTraffic({network:{...network,railways},
    scenario:{id:'train',zoneId:'town',trafficKind:'train-crossing'}});
  assert.throws(()=>create([]),{code:'INVALID_GROUND_TRAFFIC'});
  assert.throws(()=>create([{id:'short',zoneIds:['town'],pointsM:[[0,0,0],[0,5,0]]}]),
    {code:'INVALID_GROUND_TRAFFIC'});
});

test('opposing vehicles use the other lane and follow the actual curved, graded road',()=>{
  const mountain = {id:'mountain',positionM:[-1.75,0,-50],headingDeg:0,roadIds:['hairpin']};
  const road = {id:'hairpin',pointsM:[[-1.75,0,-100],[-1.75,0,-50],[-20,1,-30],[-40,1,-20]],
    bidirectional:true,laneWidthM:3.5,speedKph:18};
  const controller = createGroundTraffic({network:{zones:[mountain],roads:[road]},
    scenario:{id:'mountain-hairpin-meeting',zoneId:'mountain',trafficKind:'oncoming-vehicle'}});
  const before = controller.snapshot().actors[0];
  closeTo(before.positionM[0],-3.5);
  controller.update({timeS:0,vehiclePositionM:[0,0,-40]});
  const first = controller.update({timeS:2}).actors[0];
  assert.ok(first.velocityMps[2]>0);
  const bend = controller.update({timeS:8}).actors[0];
  assert.ok(bend.positionM[0]<-3.5);
  assert.ok(bend.positionM[1]>.75);
  assert.ok(bend.velocityMps[0]<0 && bend.velocityMps[2]>0);
  assert.equal(bend.roadId,'hairpin');
  closeTo(bend.roadDistanceM-first.roadDistanceM,30);
});

test('the works truck pulls out through the cone opening without sweeping the kerb or work equipment',async()=>{
  const {playgroundPreset}=await import('../web/platform/v3/playground/presets.js');
  const {resolveGroundScenario}=await import('../web/platform/v3/playground/ground-scenarios.js');
  const campus=playgroundPreset('ground');
  const scenario=resolveGroundScenario('works-vehicle-entry',campus);
  const props=campus.objects.filter(o=>o.solid&&o.id.startsWith('furniture-work-'));
  assert.equal(props.filter(o=>o.role==='construction-cone').length,13);
  const road=campus.roads.find(r=>r.id==='urban-main'),centre=road.pointsM[0][0];
  const sim=createGroundTraffic({network:campus,scenario});
  const read=timeS=>sim.update({timeS,vehiclePositionM:scenario.spawn.positionM}).actors[0];
  const start=read(0);
  assert(start.positionM[0]>road.laneWidthM);
  let previous=start;
  for(let i=0;i<=240;i++){
    const truck=read(i*.05),[x,,z]=truck.positionM,angle=truck.rotationRad[1];
    const c=Math.cos(angle),s=Math.sin(angle),[w,,l]=truck.sizeM;
    const side=Math.abs(c)*w/2+Math.abs(s)*l/2;
    assert(truck.solid && x-side>centre && x+side<centre+road.widthM/2);
    assert(z<=previous.positionM[2] && x<=previous.positionM[0]);
    assert(Math.abs(truck.velocityMps[0]*c-truck.velocityMps[2]*s)<1e-7);
    for(const prop of props){
      const dx=prop.positionM[0]-x,dz=prop.positionM[2]-z;
      // Project the fixture into truck coordinates, padding by its footprint.
      const padX=prop.radiusM??(Math.abs(c)*prop.sizeM[0]+Math.abs(s)*prop.sizeM[2])/2;
      const padZ=prop.radiusM??(Math.abs(s)*prop.sizeM[0]+Math.abs(c)*prop.sizeM[2])/2;
      const gapX=Math.abs(dx*c-dz*s)-w/2-padX;
      const gapZ=Math.abs(dx*s+dz*c)-l/2-padZ;
      assert(Math.max(gapX,gapZ)>.10,prop.id+' at '+truck.positionM);
    }
    previous=truck;
  }
  closeTo(previous.positionM[0],0);
  assert(start.positionM[2]-previous.positionM[2]>10);
  assert.equal(Math.hypot(...previous.velocityMps),0);
  assert.deepEqual(read(0),start);
});

test('the urban emergency vehicle clears the roadworks and passes a yielding Stackoma in the adjacent same-direction lane',async()=>{
  const {playgroundPreset}=await import('../web/platform/v3/playground/presets.js');
  const {resolveGroundScenario}=await import('../web/platform/v3/playground/ground-scenarios.js');
  const campus=playgroundPreset('ground');
  const scenario=resolveGroundScenario('emergency-yield',campus);
  const road=campus.roads.find(r=>r.id==='urban-main');
  const barrier=campus.objects.find(o=>o.id==='furniture-work-barrier');
  const vehiclePositionM=scenario.spawn.positionM;
  const [x,,z]=vehiclePositionM;
  const left=road.pointsM[0][0],right=left+road.widthM/2;
  const sim=createGroundTraffic({network:campus,scenario});
  const read=timeS=>sim.update({timeS,vehiclePositionM}).actors[0];
  const first=read(0);
  assert.equal(first.kind,'emergency');
  closeTo(first.positionM[0],x);
  const line=campus.objects.find(o=>o.id==='town-signal-urban-main-stop-line');
  const crossing=campus.objects.find(o=>o.id==='town-signal-urban-main-zebra-1');
  assert(z-2.7>line.positionM[2]+line.sizeM[2]/2+3);
  assert(z-2.7>crossing.positionM[2]+crossing.sizeM[2]/2);
  closeTo(first.positionM[2]-z,17);
  assert(first.positionM[2]+first.sizeM[2]/2<barrier.positionM[2]-barrier.sizeM[2]/2);
  let alongside=false;
  for(let i=0;i<=220;i++){
    const car=read(i*.05),[cx,,cz]=car.positionM;
    const [w,,l]=car.sizeM,angle=car.rotationRad[1];
    const span=(a,b)=>(a*Math.abs(Math.cos(angle))+b*Math.abs(Math.sin(angle)))/2;
    assert(car.solid && cx-span(w,l)>left && cx+span(w,l)<right);
    // Allow the whole body of the 10x vehicle, including fore and aft overhang.
    if(Math.abs(cz-z)<span(l,w)+2.7){
      assert(x-cx>span(w,l)+1.55);
      alongside=true;
    }
  }
  assert(alongside);
  assert(read(11).positionM[2]<z-10);
  closeTo(read(11).velocityMps[2],0);
  assert.deepEqual(read(0),first);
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
