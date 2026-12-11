import test from 'node:test';
import assert from 'node:assert/strict';
import rapier from '../web/platform/v3/system/vendor/rapier-3d-compat-0.21.0/rapier.mjs';
import {playgroundPreset} from '../web/platform/v3/playground/presets.js';
import {createPlaygroundPhysics,playgroundRotation} from '../web/platform/v3/playground/physics.js';
import {resolveSensorPose} from '../web/platform/v3/playground/sensors.js';
import {normalizeVehicleScale,scalePosition,unscalePosition,scaleVehiclePose,scaleVehicleSensor,unscaleWorldCollider}
  from '../web/platform/v3/playground/vehicle-scale.js';
import {add,sub,rotate,rotationArray,vectorArray} from '../web/platform/v3/system/product-plant-math.js';

await rapier.init();

const closeTo=(actual,expected,tolerance=1e-6)=>assert.ok(Math.abs(actual-expected)<=tolerance,
  `${actual} outside ${expected} ± ${tolerance}`);

const roadObjects=[
  {id:'road',shape:'box',sizeM:[10,.3,30],positionM:[0,-.15,0],solid:true},
  {id:'barrier',shape:'box',sizeM:[.3,1,30],positionM:[5,.5,0],solid:true},
  {id:'slope',shape:'box',sizeM:[6,.2,20],positionM:[0,1,-5],rotationRad:[.1,0,0],solid:true},
];

function fixture(t,{assembly=false}={}) {
  const preset=playgroundPreset('ground');
  const prior={objects:preset.objects,topology:preset.topology,zones:preset.zones};
  preset.objects=roadObjects;
  preset.topology='connected-road-network';
  const world=new rapier.World({x:0,y:-9.81,z:0});
  world.timestep=.005;
  const ground=world.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(0,-.1,0));
  world.createCollider(rapier.ColliderDesc.cuboid(100,.1,100),ground);
  const chassis=world.createRigidBody(rapier.RigidBodyDesc.dynamic().setTranslation(0,.2,0));
  world.createCollider(rapier.ColliderDesc.ball(.05).setMass(.1),chassis);
  const bodies=new Map([['ground',ground],['chassis',chassis]]);
  const specifications=[
    {id:'ground',kind:'fixed',positionM:[0,-.1,0]},
    {id:'chassis',kind:'dynamic',positionM:[0,.2,0],massKg:.1,collision:{shape:'sphere',radiusM:.05}},
  ];
  if (assembly) {
    const payload=world.createRigidBody(rapier.RigidBodyDesc.dynamic().setTranslation(.2,.2,0));
    world.createCollider(rapier.ColliderDesc.ball(.02).setMass(.01),payload);
    const fixture=world.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(-.3,.4,.1));
    world.createCollider(rapier.ColliderDesc.ball(.02),fixture);
    const joint=world.createImpulseJoint(rapier.JointData.fixed({x:.2,y:0,z:0},{x:0,y:0,z:0,w:1},
      {x:0,y:0,z:0},{x:0,y:0,z:0,w:1}),chassis,payload,true);
    joint.setContactsEnabled(false);
    bodies.set('payload',payload);bodies.set('fixture',fixture);
    specifications.push({id:'payload',kind:'dynamic',positionM:[.2,.2,0],massKg:.01,collision:{shape:'sphere',radiusM:.02}},
      {id:'fixture',kind:'fixed',positionM:[-.3,.4,.1]});
  }
  const physics=createPlaygroundPhysics(rapier,world,bodies,{bodies:specifications});
  t.after(()=>{Object.assign(preset,prior);world.free();});
  return {world,ground,chassis,physics,preset,bodies};
}

test('vehicle scale keeps native data independent and scales attached sensors into the same world frame',()=>{
  assert.equal(normalizeVehicleScale(),1);
  for (const invalid of [0,-1,31,NaN,Infinity,'10',null]) {
    assert.throws(()=>normalizeVehicleScale(invalid),{code:'INVALID_PLAYGROUND'});
  }
  const native={positionM:[.1,.2,-.3],rotation:[0,0,0,1],linearVelocityMps:[.4,0,-.5]};
  const world=scaleVehiclePose(native,10);
  assert.deepEqual(world.positionM,[1,2,-3]);
  assert.deepEqual(world.linearVelocityMps,[4,0,-5]);
  assert.deepEqual(native.positionM,[.1,.2,-.3]);
  assert.deepEqual(unscalePosition(scalePosition(native.positionM,10),10),native.positionM);
  const mounted={id:'front',type:'camera',mount:{type:'vehicle'},positionM:[0,.05,-.02],rotationDeg:[0,0,0]};
  assert.deepEqual(resolveSensorPose(scaleVehicleSensor(mounted,10),world).positionM,[1,2.5,-3.2]);
  const fixed={...mounted,mount:{type:'world'}};
  assert.equal(scaleVehicleSensor(fixed,10),fixed);
  assert.deepEqual(mounted.positionM,[0,.05,-.02]);
});

test('world collider dimensions and rotations agree with the magnified camera frame',()=>{
  const input={...roadObjects[1],rotationRad:[0,.5,0]};
  const native=unscaleWorldCollider(input,10);
  assert.deepEqual(native.positionM,[.5,.05,0]);
  assert.deepEqual(native.sizeM,[.03,.1,3]);
  assert.deepEqual(native.rotationRad,input.rotationRad);
  assert.deepEqual(input.sizeM,[.3,1,30]);
});

test('scaled road edges and slopes are queried at their corresponding native physics positions',t=>{
  const {world,ground,physics}=fixture(t);
  const receipt=physics.configure({id:'ground',vehicleScale:10});
  assert.equal(ground.isEnabled(),false);
  assert.equal(receipt.vehicleScale,10);
  assert.equal(receipt.solidObjects,3);
  world.step();
  const wall=world.castRay(new rapier.Ray({x:0,y:.07,z:1.2},{x:1,y:0,z:0}),2,true);
  closeTo(wall.timeOfImpact*10,4.85);
  const slope=world.castRay(new rapier.Ray({x:0,y:.5,z:-.5},{x:0,y:-1,z:0}),2,true);
  closeTo(slope.timeOfImpact*10,5-(1+.1/Math.cos(.1)));
});

test('changing scale rebuilds contacts around the same world position and preserves native controls',t=>{
  const {world,chassis,physics}=fixture(t);
  chassis.setLinvel({x:.1,y:0,z:-.2},true);
  const first=physics.configure({id:'ground',vehicleScale:10});
  const position=chassis.translation(),velocity=chassis.linvel(),count=world.colliders.len();
  const changed=physics.configure({id:'ground',vehicleScale:5});
  vectorArray(chassis.translation()).forEach((value,axis)=>closeTo(value,vectorArray(position)[axis]*2));
  assert.deepEqual(chassis.linvel(),velocity);
  assert.equal(world.colliders.len(),count);
  closeTo(changed.worldVehicle.positionM[1],first.worldVehicle.positionM[1]);
  closeTo(changed.worldVehicle.linearVelocityMps[0],velocity.x*5);
  world.step();
  const wall=world.castRay(new rapier.Ray({x:0,y:.07,z:1.2},{x:1,y:0,z:0}),2,true);
  closeTo(wall.timeOfImpact*5,4.85);
  assert.equal(physics.configure({id:'ground',vehicleScale:5}).solidObjects,changed.solidObjects);
});

test('leaving the finite road falls through and clearing the playground restores the original ground',t=>{
  const {world,ground,chassis,physics}=fixture(t);
  physics.configure({id:'ground',vehicleScale:10});
  chassis.setTranslation({x:-1,y:.15,z:0},true);
  for(let i=0;i<80;i++)world.step();
  assert.ok(chassis.translation().y<-.1);
  assert.equal(physics.configure(null),null);
  assert.equal(ground.isEnabled(),true);
});

test('selecting a scenario relocates the whole assembly above its road and preserves relative joint anchors',t=>{
  const {world,ground,chassis,physics,preset,bodies}=fixture(t,{assembly:true});
  const positionM=[20,4,-30],headingDeg=90;
  preset.zones=[{id:'town',spawn:{positionM,headingDeg}}];
  preset.objects=[{id:'spawn-road',shape:'box',sizeM:[30,.3,30],positionM:[20,3.85,-30],solid:true}];
  const before=[...bodies].map(([id,body])=>({id,position:vectorArray(body.translation()),rotation:rotationArray(body.rotation())}));
  const initialRotation=playgroundRotation([.2,.4,-.1]);
  for(const prior of before.filter(body=>body.id!=='ground')) {
    const body=bodies.get(prior.id);
    const position=add([0,.2,0],rotate(rotationArray(initialRotation),sub(prior.position,[0,.2,0])));
    body.setTranslation({x:position[0],y:position[1],z:position[2]},true);
    body.setRotation(initialRotation,true);
  }
  for(const [,body] of bodies) {body.setLinvel({x:.1,y:.2,z:-.3},true);body.setAngvel({x:.1,y:.1,z:.2},true);}
  const receipt=physics.configure({id:'ground',vehicleScale:10,scenarioId:'straight-lane'});
  assert.deepEqual(receipt.spawn.positionM,positionM);
  assert.equal(receipt.spawn.bodyCount,3);
  closeTo(receipt.worldVehicle.positionM[0],20);
  closeTo(receipt.worldVehicle.positionM[1],6);
  closeTo(receipt.worldVehicle.positionM[2],-30);
  const yaw=[0,Math.SQRT1_2,0,Math.SQRT1_2];
  const targetAnchor=[2,.6,-3];
  for(const prior of before.filter(body=>body.id!=='ground')) {
    const body=bodies.get(prior.id);
    const expected=add(targetAnchor,rotate(yaw,sub(prior.position,[0,.2,0])));
    vectorArray(body.translation()).forEach((component,index)=>closeTo(component,expected[index]));
    rotationArray(body.rotation()).forEach((component,index)=>closeTo(component,yaw[index]));
    assert.deepEqual(vectorArray(body.linvel()),[0,0,0]);
    assert.deepEqual(vectorArray(body.angvel()),[0,0,0]);
  }
  assert.deepEqual(vectorArray(ground.translation()),before.find(body=>body.id==='ground').position);
  world.step();
  const anchor=add(vectorArray(chassis.translation()),rotate(rotationArray(chassis.rotation()),[.2,0,0]));
  vectorArray(bodies.get('payload').translation()).forEach((component,index)=>closeTo(component,anchor[index],2e-5));
  assert.ok(chassis.translation().y>.5);
});

test('weather and scale updates keep the selected vehicle pose, and another scenario resets to its own start',t=>{
  const {chassis,physics,preset}=fixture(t);
  preset.zones=[{id:'town',spawn:{positionM:[20,4,-30],headingDeg:90}},
    {id:'tunnel',spawn:{positionM:[-10,8,40],headingDeg:-90}}];
  physics.configure({id:'ground',vehicleScale:10,scenarioId:'straight-lane'});
  chassis.setTranslation({x:3,y:.6,z:-4},true);
  chassis.setLinvel({x:.2,y:0,z:.1},true);
  const position=chassis.translation(),velocity=chassis.linvel();
  physics.configure({id:'ground',vehicleScale:10,scenarioId:'straight-lane',parameters:{windSpeedMps:2}});
  assert.deepEqual(chassis.translation(),position);
  assert.deepEqual(chassis.linvel(),velocity);
  physics.configure({id:'ground',vehicleScale:5,scenarioId:'straight-lane'});
  vectorArray(chassis.translation()).forEach((value,axis)=>closeTo(value,vectorArray(position)[axis]*2));
  const receipt=physics.configure({id:'ground',vehicleScale:5,scenarioId:'tunnel-entry'});
  closeTo(receipt.worldVehicle.positionM[0],-10);
  closeTo(receipt.worldVehicle.positionM[1],9);
  closeTo(receipt.worldVehicle.positionM[2],40);
  assert.equal(receipt.spawn.scenarioId,'tunnel-entry');
  assert.deepEqual(vectorArray(chassis.linvel()),[0,0,0]);
});
