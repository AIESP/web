import test from 'node:test';
import assert from 'node:assert/strict';
import {createAirCourse} from '../web/platform/v3/playground/air-course.js';
import {AIR_SCENARIO_GROUPS,AIR_SCENARIOS} from '../web/platform/v3/playground/air-scenarios.js';
import {createAirPlayground} from '../web/platform/v3/playground/air.js';

const course=createAirCourse();
const ned=([x,y,z])=>[-z,x,-y];
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,`${actual} != ${expected}`);
const sceneRange=(plant,position,direction,distance,timeS)=>plant.range(ned(position),ned(direction),distance,timeS);
const plant=(objects,scale=1)=>createAirPlayground({id:'air',vehicleScale:scale},{preset:{objects}});

test('the air campus has distinct physical zones, valid metric proxies and inspection targets',()=>{
  assert.ok(course.zones.length>=17);
  assert.ok(course.objects.length>800);
  assert.ok(course.objects.filter(item=>item.motion).length>=10);
  const ids=new Set();
  for(const item of course.objects) {
    assert.ok(!ids.has(item.id),item.id);ids.add(item.id);
    assert.ok(item.positionM.length===3 && item.positionM.every(Number.isFinite),item.id);
    const dimensions=item.shape==='box'?item.sizeM:[item.radiusM,item.heightM];
    assert.ok(dimensions.every(value=>Number.isFinite(value)&&value>0),item.id);
    assert.ok((item.rotationRad??[0,0,0]).every(Number.isFinite),item.id);
    item.positionM.forEach((value,axis)=>assert.ok(value>=course.bounds.minM[axis]&&value<=course.bounds.maxM[axis],item.id));
  }
  for(const zone of course.zones) {
    assert.ok(zone.objectIds.length>=5,zone.id);
    assert.ok(zone.objectIds.every(id=>ids.has(id)),zone.id);
    assert.equal(zone.inspectionTargets.length,1);
    assert.ok(ids.has(zone.inspectionTargets[0].id));
    assert.ok(zone.view.eyeM.every(Number.isFinite));
  }
});

test('every air task maps to built geometry and records observable measurements without claiming a pass',()=>{
  assert.equal(AIR_SCENARIO_GROUPS.length,course.zones.length);
  assert.ok(AIR_SCENARIOS.length>=68);
  assert.equal(new Set(AIR_SCENARIOS.map(item=>item.id)).size,AIR_SCENARIOS.length);
  const zones=new Map(course.zones.map(zone=>[zone.id,zone]));
  for(const task of AIR_SCENARIOS) {
    assert.ok(zones.has(task.zoneId),task.id);
    for(const field of ['name','goal','trigger','metrics'])assert.ok(task[field].length===2&&task[field].every(Boolean),task.id);
    assert.ok(task.requirements.includes('controller')&&task.requirements.includes('sensor'));
    assert.equal(task.passed,undefined);
  }
});

test('all selectable starting positions are outside the actual solid geometry',()=>{
  const flight=createAirPlayground({id:'air'},{preset:course});
  for(const zone of course.zones) {
    const position=ned(zone.spawn.positionM),before=[...position];
    assert.equal(flight.contact(position,[0,0,0],0),false,zone.id);
    assert.deepEqual(position,before,zone.id);
  }
});

test('reference flight routes retain continuous clearance from static obstacles',()=>{
  const flight=createAirPlayground({id:'air'},{preset:{objects:course.objects.filter(item=>!item.motion)}});
  for(const route of course.routes)for(let index=1;index<route.pointsM.length;index++) {
    const a=route.pointsM[index-1],b=route.pointsM[index];
    const samples=Math.ceil(Math.hypot(...a.map((value,axis)=>value-b[axis]))/.75);
    for(let sample=0;sample<=samples;sample++) {
      const point=a.map((value,axis)=>value+(b[axis]-value)*sample/samples);
      assert.equal(flight.contact(ned(point),[0,0,0]),false,route.id+' '+JSON.stringify(point));
    }
  }
});

test('a physical window has an open centre and real solid jambs',()=>{
  const flight=createAirPlayground({id:'air'},{preset:course});
  const window=course.openings.find(item=>item.id==='air-window-wall-0');
  const [x,y,z]=window.centerM;
  assert.equal(sceneRange(flight,[x,y,z+2],[0,0,-1],3),null);
  close(sceneRange(flight,[x+window.widthM/2+.2,y,z+2],[0,0,-1],3),1.775);
  assert.equal(flight.contact(ned([x,y,z]),[0,0,0]),false);
  assert.equal(flight.contact(ned([x+window.widthM/2+.1,y,z]),[0,0,0]),true);
});

test('rotated thin members use their local orientation instead of a large axis-aligned box',()=>{
  const flight=plant([{id:'diagonal',shape:'box',sizeM:[.2,2,4],positionM:[0,1,0],rotationRad:[0,Math.PI/4,0],solid:true}]);
  close(sceneRange(flight,[0,1,-4],[0,0,1],8),4-.1/Math.sin(Math.PI/4));
  assert.equal(flight.contact(ned([1,1,-1]),[0,0,0]),false);
  const at=ned([1,1,1]);
  assert.equal(flight.contact(at,[0,0,0]),true);
  assert.ok(Math.hypot(...at.map((value,axis)=>value-ned([1,1,1])[axis]))>.1);
});

test('cylindrical stack returns follow the round wall and finite rotated caps',()=>{
  const cylinder={id:'stack',shape:'cylinder',radiusM:1,heightM:4,positionM:[0,1,0],solid:true};
  close(sceneRange(plant([cylinder]),[.9,1,-3],[0,0,1],5),3-Math.sqrt(1-.9**2));
  close(sceneRange(plant([{...cylinder,rotationRad:[Math.PI/2,0,0]}]),[0,1,-3],[0,0,1],5),1);
  assert.equal(plant([cylinder]).contact(ned([.9,1,.9]),[0,0,0]),false);
});

test('a propeller envelope clears rounded box and cylinder corners outside its radius',()=>{
  const cube=plant([{id:'cube',shape:'box',sizeM:[2,2,2],positionM:[0,1,0],solid:true}]);
  assert.equal(cube.contact(ned([1.05,2.05,0]),[0,0,0]),false);
  assert.equal(cube.contact(ned([1.03,2.03,0]),[0,0,0]),true);
  const stack=plant([{id:'cylinder',shape:'cylinder',radiusM:1,heightM:2,positionM:[0,1,0],solid:true}]);
  assert.equal(stack.contact(ned([1.05,2.05,0]),[0,0,0]),false);
  assert.equal(stack.contact(ned([1.03,2.03,0]),[0,0,0]),true);
});

test('the same dynamic obstacle enters and clears a measured path at simulation time',()=>{
  const flight=createAirPlayground({id:'air'},{preset:course});
  close(sceneRange(flight,[14,7,66],[0,0,-1],6,0),3.4);
  assert.equal(sceneRange(flight,[14,7,66],[0,0,-1],6,7/4),null);
  close(sceneRange(flight,[14,7,66],[0,0,-1],6,7),3.4);
  assert.equal(flight.contact(ned([14,7,62]),[0,0,0],0),true);
  assert.equal(flight.contact(ned([14,7,62]),[0,0,0],7/4),false);
});

test('vehicle magnification scales native contacts, ranges and wind consistently',()=>{
  const objects=[{id:'wall',shape:'box',sizeM:[2,2,.4],positionM:[0,2,-10],solid:true}];
  const small=plant(objects),large=plant(objects,10);
  close(sceneRange(small,[0,2,0],[0,0,-1],20),9.8);
  close(sceneRange(large,[0,.2,0],[0,0,-1],2),.98);
  const wind=createAirPlayground({id:'air',vehicleScale:10,parameters:{windSpeedMps:4}},{preset:{objects}});
  close(wind.windNed[0],.4);
  assert.equal(large.contact(ned([0,.2,-1]),[0,0,0]),true);
});

test('chimneys have side entries and uncapped bores with actual collidable curved walls',()=>{
  const flight=createAirPlayground({id:'air'},{preset:course});
  for(let i=0;i<3;i++) {
    const [x,z,height]=[-128+i*13,-55-(i%2)*18,30+i*9];
    assert.equal(sceneRange(flight,[x,2.9,z+8],[0,0,-1],8),null,'side entry '+i);
    assert.equal(sceneRange(flight,[x,2.9,z],[0,1,0],height+1),null,'open bore and rim '+i);
    const wall=sceneRange(flight,[x,10,z],[1,0,0],6);
    assert.ok(wall>2.9&&wall<3.2,'inner round wall '+i);
    assert.equal(flight.contact(ned([x+3.2,10,z]),[0,0,0]),true,'wall contact '+i);
  }
});

test('building and mall interiors have accessible floor voids and solid slabs outside them',()=>{
  const flight=createAirPlayground({id:'air'},{preset:course});
  for(const interior of course.interiors.filter(item=>item.kind==='abandoned-building')) {
    const x=(interior.boundsM.minM[0]+interior.boundsM.maxM[0])/2;
    const z=(interior.boundsM.minM[2]+interior.boundsM.maxM[2])/2;
    assert.equal(sceneRange(flight,[x,1,z],[0,1,0],interior.boundsM.maxM[1]-.5),null,interior.id+' floor voids');
    close(sceneRange(flight,[x+7,4,z],[0,1,0],2),.86);
    assert.equal(flight.contact(ned([x+7,5,z]),[0,0,0]),true,interior.id+' actual slab');
  }
  assert.equal(sceneRange(flight,[3,2,-58],[0,1,0],20),null,'mall centre to open skylight');
  close(sceneRange(flight,[3,3,-66],[0,1,0],5),2.89);
  assert.equal(flight.contact(ned([3,6,-66]),[0,0,0]),true,'mall bridge');
  assert.equal(sceneRange(flight,[3,3,-23],[0,0,-1],70),null,'mall genuine ground passage');
});

test('new interior routes do not cross a thin beam between sampled contact positions',()=>{
  const flight=createAirPlayground({id:'air'},{preset:{objects:course.objects.filter(item=>!item.motion)}});
  const routes=course.routes.filter(item=>/through-bore|interior-ascent|air-mall|warehouse-roof-exit/.test(item.id));
  assert.ok(routes.length>=12);
  for(const route of routes)for(let i=1;i<route.pointsM.length;i++) {
    const a=route.pointsM[i-1],delta=route.pointsM[i].map((value,axis)=>value-a[axis]);
    const distance=Math.hypot(...delta),direction=delta.map(value=>value/distance);
    assert.equal(sceneRange(flight,a,direction,distance),null,route.id+' segment '+i);
  }
});
