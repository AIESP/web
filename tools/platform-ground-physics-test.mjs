import test from 'node:test';
import assert from 'node:assert/strict';
import rapier from '../web/platform/v3/system/vendor/rapier-3d-compat-0.21.0/rapier.mjs';
import {createProductPlant} from '../web/platform/v3/system/product-plant.js';
import {createStackomaV6PlantSpec} from '../web/platform/v3/examples/stackoma-v6/plant.js';
import {createPlaygroundPhysics} from '../web/platform/v3/playground/physics.js';
import {GROUND_SCENARIOS} from '../web/platform/v3/playground/ground-scenarios.js';
import {playgroundPreset} from '../web/platform/v3/playground/presets.js';

await rapier.init();
const close=(actual,expected,tolerance=1e-5)=>assert.ok(Math.abs(actual-expected)<tolerance,
  `${actual} differs from ${expected}`);

test('each driving area places the assembled product on its road and immediately publishes its actual pose',async t=>{
  const plant=await createProductPlant(createStackomaV6PlantSpec());
  t.after(()=>plant.dispose());
  const covered=new Set();
  for (const scenario of GROUND_SCENARIOS) {
    if (covered.has(scenario.zoneId)) continue;
    covered.add(scenario.zoneId);
    const snapshot=plant.setPlayground({id:'ground',vehicleScale:10,scenarioId:scenario.id});
    const chassis=snapshot.bodies.find(body=>body.id==='chassis');
    const measured=snapshot.playground.worldVehicle;
    chassis.positionM.forEach((value,axis)=>close(value*10,measured.positionM[axis]));
    assert.equal(snapshot.playground.spawn.zoneId,scenario.zoneId);
    const after=plant.step();
    assert.equal(after.fault,null);
    assert.ok(after.bodies.every(body=>body.positionM.every(Number.isFinite)));
  }
  assert.equal(covered.size,playgroundPreset('ground').zones.length);
});

test('traffic targets share reported positions with their kinematic collision bodies',t=>{
  const world=new rapier.World({x:0,y:0,z:0});
  world.timestep=.005;
  const chassis=world.createRigidBody(rapier.RigidBodyDesc.dynamic().setTranslation(0,.1,0));
  world.createCollider(rapier.ColliderDesc.ball(.05).setMass(.1),chassis);
  const physics=createPlaygroundPhysics(rapier,world,new Map([['chassis',chassis]]),{
    stepSeconds:.005,bodies:[{id:'chassis',kind:'dynamic',massKg:.1,positionM:[0,.1,0],
      collision:{shape:'sphere',radiusM:.05}}],
  });
  t.after(()=>world.free());
  const selected=physics.configure({id:'ground',vehicleScale:10,scenarioId:'pedestrian-crosswalk'});
  assert.equal(selected.traffic.actors.length,1);
  const trigger=selected.traffic.trigger.positionM;
  chassis.setTranslation({x:trigger[0]/10,y:trigger[1]/10+.1,z:(trigger[2]+10)/10},true);
  physics.step(.005);
  world.step();
  physics.step(1);
  world.step();
  const sample=physics.snapshot().traffic;
  assert.equal(sample.triggered,true);
  const bodies=[];
  world.forEachRigidBody(body=>{if(body.isKinematic()) bodies.push(body);});
  assert.equal(bodies.length,sample.actors.length);
  const reported=sample.actors[0],actual=bodies[0].translation();
  reported.positionM.forEach((value,axis)=>close(value/10,[actual.x,actual.y,actual.z][axis]));
  assert.ok(Math.hypot(...reported.velocityMps)>0);
});

test('rain grip updates actual road contacts while keeping the selected vehicle position',t=>{
  const world=new rapier.World({x:0,y:0,z:0});
  const chassis=world.createRigidBody(rapier.RigidBodyDesc.dynamic().setTranslation(0,.1,0));
  const physics=createPlaygroundPhysics(rapier,world,new Map([['chassis',chassis]]),{
    bodies:[{id:'chassis',kind:'dynamic',massKg:.1,positionM:[0,.1,0],collision:{shape:'sphere',radiusM:.05}}],
  });
  t.after(()=>world.free());
  physics.configure({id:'ground',vehicleScale:10,scenarioId:'straight-lane'});
  const before=chassis.translation();
  const road=playgroundPreset('ground').objects.find(item=>item.solid&&item.role==='road-surface');
  let roadCollider;
  world.forEachCollider(collider=>{
    const p=collider.translation();
    if (Math.abs(p.x-road.positionM[0]/10)<1e-5&&Math.abs(p.z-road.positionM[2]/10)<1e-5) roadCollider??=collider;
  });
  const dry=roadCollider.friction();
  physics.configure({id:'ground',vehicleScale:10,scenarioId:'straight-lane',parameters:{roadWetness:1}});
  close(roadCollider.friction(),dry*.35);
  assert.deepEqual(chassis.translation(),before);
});
