import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createGroundTrafficView} from '../web/platform/v3/playground/traffic-view.js';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {brakeRoute} from '../web/platform/v3/playground/road-brake.js';
import {resolveGroundScenario} from '../web/platform/v3/playground/ground-scenarios.js';
import {createGroundTraffic} from '../web/platform/v3/playground/ground-traffic.js';
import {createPlaygroundPhysics} from '../web/platform/v3/playground/physics.js';
import {playgroundPreset} from '../web/platform/v3/playground/presets.js';
import rapier from '../web/platform/v3/system/vendor/rapier-3d-compat-0.21.0/rapier.mjs';

const network=playgroundPreset('ground');
const route=brakeRoute('lead-braking');
const scenario=resolveGroundScenario(route.id,network);
const config={id:'ground',vehicleScale:route.scale,scenarioId:route.id};
const close=(value,expected,tolerance=.0001)=>assert.ok(Math.abs(value-expected)<tolerance,
  `${value} differs from ${expected} by at least ${tolerance}`);

test('a real closing gap on the dynamics lane, independent of initial approach speed, starts the lead brake',()=>{
  assert.deepEqual(route.pathM,[scenario.spawn.positionM,scenario.zone.positionM]);
  assert.equal(scenario.spawn.headingDeg,180);
  assert.deepEqual(scenario.zone.roadIds,['ring-east-city']);
  assert.equal(brakeRoute('vehicle-cut-in'),null);
  for(const speed of [.9,1.4]){
    const traffic=createGroundTraffic({network,scenario});
    const at=(timeS,z)=>traffic.update({timeS,vehiclePositionM:[338.25,.25,z],vehicleVelocityMps:[0,0,speed]});
    assert.equal(at(0,-175).triggered,false);
    const launched=at(1,-159);
    assert.equal(launched.triggered,true);
    assert.equal(launched.actors[0].positionM[2],-152);
    const running=at(2,-159+speed);
    close(running.actors[0].velocityMps[2],speed*.75);
    // A 0.4 s linear ramp loses 0.2 s of cruising distance. The two
    // vehicles close the remaining gap at one quarter of approach speed.
    const elapsed=(7-5.5-.2*.75*speed)/(.25*speed);
    const follow=dt=>at(1+dt,-159+speed*dt).actors[0];
    assert.equal(follow(elapsed-.05).braking,false);
    const near=follow(elapsed+.05);
    assert.equal(near.braking,true);
    const slowed=follow(elapsed+.2);
    close(slowed.velocityMps[2],near.velocityMps[2]/2);
    const stopped=traffic.update({timeS:1+elapsed+.5});
    assert.equal(stopped.state,'complete');
    close(stopped.actors[0].velocityMps[2],0);
    close(stopped.actors[0].positionM[2]-near.positionM[2],near.velocityMps[2]*.15);
    assert.deepEqual(at(1,-159),launched,'rewinding clears previous target motion');
    assert.equal(traffic.reset().actors[0].braking,false);
  }
});

test('elapsed time, another lane and a car approaching on a different deck do not trigger a brake',()=>{
  const traffic=createGroundTraffic({network,scenario});
  const update=(timeS,x,y,z)=>traffic.update({timeS,vehiclePositionM:[x,y,z],vehicleVelocityMps:[0,0,1]});
  assert.equal(update(1,341.75,.25,-158).triggered,false);
  assert.equal(update(2,338.25,7.5,-158).triggered,false);
  assert.equal(update(3,338.25,.25,-159).triggered,true);
  assert.equal(update(8,338.25,.25,-159).actors[0].braking,false);
  const parked=update(100,338.25,.25,-159);
  assert.equal(parked.state,'complete');
  assert.equal(parked.actors[0].braking,false);
  close(parked.actors[0].velocityMps[2],0);
  const caught=update(180,338.25,.25,parked.actors[0].positionM[2]-5);
  assert.equal(caught.actors[0].braking,false);
  assert.deepEqual(caught.actors[0].positionM,parked.actors[0].positionM);
});

test('rear lights follow only their own physical braking state and release with the car',()=>{
  const root=new THREE.Group(),view=createGroundTrafficView(root);
  const car=createGroundTraffic({network,scenario}).snapshot().actors[0];
  const update=braking=>view.update({actors:[{...car,braking},{...car,id:'second-car'}]});
  update(false);
  const lenses=id=>root.getObjectByName(id).getObjectsByProperty('name','rear-brake-light');
  const lights=lenses(car.id),others=lenses('second-car');
  assert.equal(lights.length,2);
  assert.equal(others.length,2);
  assert.ok(lights.every(p=>p.material.emissiveIntensity===0));
  const material=lights[0].material;
  let disposed=0;
  material.addEventListener('dispose',()=>disposed++);
  update(true);
  assert.ok(lights.every(p=>p.material.emissiveIntensity>1&&p.material.emissive.r>0));
  assert.ok(others.every(p=>p.material.emissiveIntensity===0));
  assert.equal(root.getObjectByName('front-headlight').material.emissive.r,0);
  update(false);
  assert.equal(lenses(car.id)[0].material,material);
  assert.equal(material.emissiveIntensity,0);
  view.update(null);
  assert.equal(disposed,1);
  view.dispose();
  assert.equal(root.children.length,0);
});

test('the double-lane-change demonstration clears the real exit corridor',()=>{
  const exercise=resolveGroundScenario('double-lane-change',network);
  const traffic=createGroundTraffic({network,scenario:exercise});
  const start=traffic.snapshot().trigger.positionM;
  const at=timeS=>traffic.update({timeS,vehiclePositionM:start}).actors[0];
  assert.ok(at(0).solid);
  assert.ok(at(2).positionM[0]<start[0]);
  assert.ok(at(8).velocityMps[2]<0);
  const end=at(12);
  close(end.positionM[0],start[0]);
  assert.ok(end.positionM[2]>200&&end.positionM[2]+end.sizeM[2]/2<250);
});

// A free-rolling test body isolates Rapier contact and sampling from guest
// timing. Only an initial impulse and drag drive these fixture comparisons.
// Actual Stackoma acceptance also requires both guests and wheel feedback.
test('per-step braking receipts survive sparse reads, missed braking, contact and paused resets',async t=>{
  await rapier.init();
  const world=new rapier.World({x:0,y:0,z:0});
  t.after(()=>world.free());
  world.timestep=.02;
  const sizeM=[.16,.07,.31];
  const chassis=world.createRigidBody(rapier.RigidBodyDesc.dynamic().setCanSleep(false));
  world.createCollider(rapier.ColliderDesc.cuboid(...sizeM.map(n=>n/2)).setMass(1),chassis);
  const physics=createPlaygroundPhysics(rapier,world,new Map([['chassis',chassis]]),{
    stepSeconds:.02,bodies:[{id:'chassis',kind:'dynamic',massKg:1,positionM:[0,.06,0],collision:{shape:'box',sizeM}}],
  });
  let tick=0;
  const sample=()=>{
    const {traffic,worldVehicle:pose}=physics.snapshot();
    const point={timeS:tick*.02,speedMps:Math.hypot(pose.linearVelocityMps[0],pose.linearVelocityMps[2]),
      stationM:pose.positionM[2]-route.pathM[0][2]};
    return [point,{traffic}];
  };
  const advance=n=>{
    for(let i=0;i<n;i++){physics.step(++tick*.02);world.step();}
    return sample();
  };
  function launch(){
    physics.configure(config,tick*.02,{reposition:true});
    const [,raw]=sample();
    const meter=raw.traffic.brake;
    close(meter.gapM,23-2.2-1.55);
    assert.equal(meter.collision,false);
    assert.equal(meter.trigger,null);
    assert.equal(meter.stop,null);
    assert.equal(meter.responseS,null);
    assert.equal(meter.distanceM,0);
    const judge=route.createJudge();
    assert.equal(judge.sample(...sample()).brake,false);
    return judge;
  }
  function approach(){
    const judge=launch();
    chassis.setLinearDamping(0);
    chassis.applyImpulse({x:0,y:0,z:.1},true);
    let event;
    for(let i=0;i<300;i++){
      const input=advance(5);
      const result=judge.sample(...input);
      assert.equal(result.failure,null);
      if(result.brake){event=input;break;}
    }
    assert.ok(event,'a moving car must have triggered the brake within 30 seconds');
    assert.equal(judge.sample(...event).brake,false,'one stop request per event');
    return {judge,event};
  }
  const idle=launch();
  assert.equal(idle.finish(...advance(30)).failure,'no-brake-event');
  assert.equal(route.createJudge().sample(sample()[0],{}).failure,'no-leader');
  const {judge,event}=approach();
  const command=advance(10);
  judge.braking(...command);
  chassis.setLinearDamping(7);
  const final=advance(50);
  const {metrics,failure}=judge.finish(...final);
  assert.equal(failure,null);
  assert.equal(metrics.collision,false);
  assert.equal(metrics.leadStopped,true);
  close(metrics.triggerSpeedMps,1);
  close(metrics.leadSpeedMps,.75,.002);
  close(metrics.triggerGapM,1.73,.03);
  assert.ok(metrics.stopCommandDelayS>=.2&&metrics.stopCommandDelayS<.3);
  assert.ok(metrics.reactionTimeS>metrics.stopCommandDelayS&&metrics.reactionTimeS<.4);
  assert.ok(metrics.stoppingTimeS>metrics.reactionTimeS);
  assert.ok(metrics.brakingDistanceM>.12&&metrics.brakingDistanceM<.18);
  assert.ok(metrics.minGapM<=metrics.stoppingGapM&&metrics.stoppingGapM>1);
  assert.deepEqual(judge.finish(...sample()).metrics,metrics);

  const reject=(patch,target=final)=>{
    const fresh=route.createJudge();
    fresh.sample(...event);
    fresh.braking(...command);
    const copy=structuredClone(target);
    patch(copy[1].traffic);
    return fresh.finish(...copy).failure;
  };
  assert.equal(reject(x=>{x.brake.gapM=5;}),'unsafe-gap');
  assert.equal(reject(x=>{x.brake.stop.distanceM+=3;}),'braking-distance');
  assert.equal(reject(x=>{x.brake.trigger.speedMps=.01;},event),'slow-approach');
  assert.equal(reject(x=>{x.actors[0].braking=false;},event),'no-brake-event');
  assert.equal(reject(x=>{x.brake.timeS-=.02;}),'no-leader');
  assert.equal(reject(x=>{delete x.brake.collision;}),'no-leader');
  assert.equal(reject(x=>{x.brake.stop.timeS=NaN;}),'stop-unconfirmed');
  assert.equal(reject(x=>{x.brake.leadSpeedMps=.4;}),'leader-moving');
  assert.equal(reject(x=>{x.actors[0].brakeElapsedS+=.1;}),'no-brake-event');
  const late=approach();
  late.judge.braking(...advance(45));
  chassis.setLinearDamping(7);
  assert.equal(late.judge.finish(...advance(50)).failure,'late-braking');

  const missed=approach();
  const contact=advance(140);
  assert.equal(contact[1].traffic.brake.collision,true);
  assert.equal(missed.judge.finish(...contact).failure,'collision');
  launch();
});
