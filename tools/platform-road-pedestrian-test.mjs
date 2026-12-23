import assert from 'node:assert/strict';
import {test} from 'node:test';
import {pedestrianRoute} from '../web/platform/v3/playground/road-pedestrian.js';
import {pedestrianSite} from '../web/platform/v3/playground/road-pedestrian-meter.js';
import {resolveGroundScenario} from '../web/platform/v3/playground/ground-scenarios.js';
import {createGroundTraffic} from '../web/platform/v3/playground/ground-traffic.js';
import {createPlaygroundPhysics} from '../web/platform/v3/playground/physics.js';
import {normalizePlayground,playgroundPreset} from '../web/platform/v3/playground/presets.js';
import rapier from '../web/platform/v3/system/vendor/rapier-3d-compat-0.21.0/rapier.mjs';

const network=playgroundPreset('ground');
const route=pedestrianRoute('pedestrian-crosswalk'),site=pedestrianSite(network);
const scenario=resolveGroundScenario(route.id,network);
const config={id:'ground',vehicleScale:route.scale,scenarioId:route.id};
const guided={reposition:true,trafficProfile:route.trafficProfile};
const close=(actual,expected,tolerance=.001)=>assert.ok(Math.abs(actual-expected)<tolerance,
  `${actual} differs from ${expected} by at least ${tolerance}`);

test('only a guided reset places the crossing pedestrian on the existing urban-main zebra',()=>{
  assert.equal(pedestrianRoute('lead-braking'),null);
  assert.deepEqual(route.pathM[0],scenario.spawn.positionM);
  assert.equal(scenario.spawn.headingDeg,0);
  const stop=network.objects.find(o=>o.id==='town-signal-urban-main-stop-line');
  close(route.pathM.at(-1)[2],stop.positionM[2]+stop.sizeM[2]/2);
  const legacy=createGroundTraffic({network,scenario});
  assert.deepEqual(legacy.snapshot().actors[0].positionM,[-5,.86,-190]);
  assert.equal(legacy.update({vehiclePositionM:scenario.spawn.positionM}).triggered,true);
  const traffic=createGroundTraffic({network,scenario,crosswalk:site});
  const initial=traffic.snapshot();
  assert.equal(initial.actors[0].id,legacy.snapshot().actors[0].id);
  assert.equal(initial.actors[0].kind,'pedestrian');
  assert.equal(initial.actors[0].solid,true);
  assert.equal(initial.actors[0].positionM[2],-178);
  assert.ok(initial.actors[0].positionM[0]<site.roadLeft);
  for(const vehiclePositionM of [scenario.spawn.positionM,[0,.3,-169],[3.5,.3,-172],[0,7.5,-172],[0,.3,-180]]){
    assert.equal(traffic.update({timeS:60,vehiclePositionM}).triggered,false);
  }
  const start=traffic.update({timeS:61,vehiclePositionM:[0,.3,-170]});
  assert.equal(start.triggerTimeS,61);
  const moving=traffic.update({timeS:63}).actors[0];
  close(moving.positionM[0]-start.actors[0].positionM[0],2*1.35);
  assert.equal(moving.positionM[2],-178);
  assert.ok(traffic.update({timeS:80}).actors[0].positionM[0]>site.roadRight);
  assert.deepEqual(traffic.reset(),initial);
  assert.throws(()=>normalizePlayground({...config,trafficProfile:guided.trafficProfile}),{code:'INVALID_PLAYGROUND'});
});

// A freely rolling body with a single initial impulse. Drag supplies the
// controlled braking comparison. The full Stackoma drive additionally needs
// both firmware acknowledgements, steering and the four measured wheel speeds.
test('physical crossing and stop evidence survives sparse reads and rejects mismatched, late or absent events',async t=>{
  await rapier.init();
  const world=new rapier.World({x:0,y:0,z:0});
  t.after(()=>world.free());
  const stepS=.025,sizeM=[.16,.07,.31];
  world.timestep=stepS;
  const chassis=world.createRigidBody(rapier.RigidBodyDesc.dynamic().setCanSleep(false));
  world.createCollider(rapier.ColliderDesc.cuboid(...sizeM.map(n=>n/2)).setMass(1),chassis);
  const physics=createPlaygroundPhysics(rapier,world,new Map([['chassis',chassis]]),{
    stepSeconds:stepS,bodies:[{id:'chassis',kind:'dynamic',massKg:1,positionM:[0,.06,0],collision:{shape:'box',sizeM}}],
  });
  let tick=0;
  const advance=(count=0)=>{
    for(let i=0;i<count;i++){physics.step(++tick*stepS);world.step();}
    const {traffic,worldVehicle:pose}=physics.snapshot();
    return [{timeS:tick*stepS,speedMps:Math.hypot(pose.linearVelocityMps[0],pose.linearVelocityMps[2]),
      stationM:route.pathM[0][2]-pose.positionM[2]},{traffic}];
  };
  function launch(speed=.9){
    const {traffic}=physics.configure(config,tick*stepS,guided);
    assert.equal(traffic.triggered,false);
    assert.equal(traffic.crosswalk.collision,false);
    assert.equal(traffic.crosswalk.trigger,null);
    assert.equal(traffic.crosswalk.stop,null);
    close(traffic.crosswalk.lineGapM,14.6-1.55);
    chassis.setLinearDamping(0);
    chassis.applyImpulse({x:0,y:0,z:-speed/10},true);
    const judge=route.createJudge();
    assert.equal(judge.sample(...advance()).brake,false);
    return judge;
  }
  const judge=launch();
  const before=advance(20);
  for(const [value,options] of [
    [{...config,scenarioId:'lead-braking'},guided],[{...config,vehicleScale:9},guided],
    [config,{...guided,trafficProfile:'unknown'}],[config,{...guided,reposition:false}],[null,guided],
  ]){
    assert.throws(()=>physics.configure(value,80,options),{code:'INVALID_GROUND_TRAFFIC'});
    assert.deepEqual(advance(),before,'a rejected profile must not move the car or change active traffic');
  }
  let event;
  for(let i=0;i<100;i++){
    const point=advance(8);
    const result=judge.sample(...point);
    assert.equal(result.failure,null);
    if(result.brake){event=point;break;}
  }
  assert.ok(event);
  assert.equal(judge.sample(...event).brake,false);
  const command=advance(4);
  judge.braking(...command);
  chassis.setLinearDamping(7);
  const early=advance(60);
  assert.equal(route.clearToFinish(judge.sample(...early)),false);
  const final=advance(360);
  const result=judge.finish(...final),m=result.metrics;
  assert.equal(result.failure,null);
  assert.equal(route.clearToFinish(result),true);
  assert.equal(m.collision,false);
  close(m.triggerSpeedMps,.9);
  close(m.pedestrianSpeedMps,1.35);
  close(m.pedestrianTravelM,site.endX-site.startX);
  assert.ok(m.conflictS>.1&&m.yieldLeadS>1);
  assert.ok(m.reactionTimeS>=.1&&m.reactionTimeS<.4);
  assert.ok(m.brakingDistanceM>.1&&m.brakingDistanceM<.2);
  assert.ok(m.minGapM>3&&m.minLineGapM>.5);
  assert.ok(m.maxYieldSpeedMps<.06&&m.minLaneClearanceM>0);
  const reject=(patch,input=final)=>{
    const fresh=route.createJudge();
    fresh.sample(...event);
    fresh.braking(...command);
    const copy=structuredClone(input);
    patch(copy[1].traffic);
    return fresh.finish(...copy).failure;
  };
  assert.equal(reject(()=>{},early),'crossing-incomplete');
  assert.equal(reject(x=>{x.crosswalk.trigger.overlapS=0;}),'no-conflict');
  assert.equal(reject(x=>{x.crosswalk.maxYieldSpeedMps=.3;}),'yield-missed');
  assert.equal(reject(x=>{x.crosswalk.lineGapM=4;}),'stop-line');
  assert.equal(reject(x=>{x.crosswalk.minLineGapM=-.01;}),'stop-line');
  assert.equal(reject(x=>{x.crosswalk.enteredS=x.crosswalk.stop.timeS;}),'yield-missed');
  assert.equal(reject(x=>{x.crosswalk.clearedS=null;}),'crossing-incomplete');
  assert.equal(reject(x=>{x.crosswalk.responseS+=1;}),'late-braking');
  assert.equal(reject(x=>{x.actors[0].positionM[2]=-190;}),'no-pedestrian');
  assert.equal(reject(x=>{delete x.crosswalk.collision;}),'no-pedestrian');

  const slow=launch(.5);
  const slowPoint=advance(1020);
  assert.equal(slowPoint[1].traffic.triggered,true);
  assert.equal(slow.sample(...slowPoint).failure,'no-conflict');
  const missed=launch();
  const contact=advance(800);
  assert.equal(contact[1].traffic.crosswalk.collision,true);
  assert.equal(missed.finish(...contact).failure,'collision');
  const idle=launch(0);
  assert.equal(idle.finish(...advance(80)).failure,'no-conflict');
  const manual=physics.configure(config,tick*stepS,{reposition:true});
  assert.equal(manual.traffic.crosswalk,undefined);
  assert.deepEqual(manual.traffic.actors[0].positionM,[-5,.86,-190]);
});
