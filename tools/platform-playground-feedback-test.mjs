import assert from 'node:assert/strict';
import test from 'node:test';
import {createCourseFeedback} from '../web/platform/v3/playground/runtime-feedback.js';
import {normalizePlayground} from '../web/platform/v3/playground/presets.js';
import {createCourseTrials,trialControllerEvidence,trialSample} from '../web/platform/v3/playground/trial.js';
import {createProductPlant} from '../web/platform/v3/system/product-plant.js';
import {createStackomaV6PlantSpec} from '../web/platform/v3/examples/stackoma-v6/plant.js';
import {createFlightPlant} from '../web/wasm/stampfly-flight.js';

const ground=normalizePlayground({id:'ground',scenarioId:'straight-lane',vehicleScale:10});
const source='rigid-body-course';
const receipt=config=>({id:config.id,vehicleScale:config.vehicleScale,parameters:config.parameters,
  spawn:{scenarioId:config.scenarioId},source});
const pose=x=>({id:'chassis',positionM:[x,.1,0],rotation:[0,0,0,1]});
const system=(config,x)=>({plant:{simTimeS:x,playground:receipt(config),bodies:[pose(x)]}});
const runtime=(config,x)=>({setPlayground:async()=>receipt(config),readProductSystem:async()=>system(config,x),
  observe:async()=>({status:'paused'})});
function fixture(config=ground,id='chassis') {
  const state={config,vehicleControllerId:id,receipts:[],body:null,simTimeS:null};
  const guests={},trials=createCourseTrials();
  const feedback=createCourseFeedback({state,runtimes:{get:key=>guests[key]},onChange(){},
    onDisconnect:()=>trials.invalidate('runtime'),
    ingestSystem({plant},target){
      feedback.publish(target,plant.playground,plant.bodies);
      if(target!==state.vehicleControllerId)return;
      state.body=plant.bodies.find(item=>item.id==='chassis');
      state.simTimeS=plant.simTimeS;
      trials.ingest(trialSample({timeS:plant.simTimeS,body:state.body}));
    },
    ingestFlight(flight){state.simTimeS=flight.guestTime;state.body=flight;}
  });
  function change(next) {
    trials.invalidate('conditions');feedback.clear();state.config=next;
  }
  return {state,guests,trials,feedback,change};
}

test('a paused chassis publishes its measured pose and ignores stale settings after an environment-only edit',async t=>{
  const plant=await createProductPlant(createStackomaV6PlantSpec());
  t.after(()=>plant.dispose());
  const {guests,state,feedback,change,trials}=fixture();
  guests.chassis={setPlayground:async config=>plant.setPlayground(config).playground,
    readProductSystem:async()=>({plant:plant.snapshot()}),observe:async()=>({status:'paused'})};
  await feedback.sync('chassis');
  assert.equal(state.phase,'paused');
  assert.equal(state.simTimeS,0);
  assert.equal(trials.ready,true);
  const first=feedback.selected();
  assert.deepEqual(state.body.positionM,plant.snapshot().bodies.find(item=>item.id==='chassis').positionM);
  assert.equal(feedback.accepts('chassis',first,source),true);
  trials.start({},{conditions:ground});
  change(normalizePlayground({...ground,parameters:{windSpeedMps:2}}));
  assert.equal(trials.status().history[0].reason,'conditions');
  assert.equal(trials.ready,false);
  assert.equal(state.body,null);
  assert.equal(state.simTimeS,null);
  assert.equal(feedback.poses.size,0);
  assert.deepEqual(state.receipts,[]);
  await feedback.sync('chassis');
  assert.equal(feedback.selected().parameters.windSpeedMps,2);
  assert.equal(feedback.accepts('chassis',first,source),false);
  assert.equal(feedback.accepts('chassis',feedback.selected(),source),true);
  assert.equal(trials.ready,true);
  assert.equal(trials.status().history.length,1);
});

test('a late pose cannot replace a newer placement, even after returning to the same scenario',async()=>{
  const {guests,state,feedback,change}=fixture();
  let resolveOld;
  const old=new Promise(resolve=>{resolveOld=resolve;});
  guests.chassis={...runtime(ground,1),readProductSystem:()=>old};
  const first=feedback.sync('chassis');
  await Promise.resolve();
  const second=normalizePlayground({...ground,scenarioId:'lane-end-merge'});
  change(second);
  guests.chassis=runtime(second,2);
  await feedback.sync('chassis');
  assert.equal(feedback.accepts('chassis',receipt(ground),source),false);
  change(ground);
  guests.chassis=runtime(ground,3);
  const latest=feedback.sync('chassis');
  assert.equal(feedback.accepts('chassis',receipt(ground),source),false);
  await latest;
  resolveOld(system(ground,1));
  await first;
  assert.equal(state.simTimeS,3);
  assert.deepEqual(feedback.poses.get('chassis'),[pose(3)]);
  assert.equal(state.receipts.length,1);
});

test('other controllers cannot satisfy vehicle readiness or replace its failure, even when they finish last',async()=>{
  const {guests,state,feedback,trials}=fixture();
  guests.primary=runtime(ground,1);
  guests.chassis={setPlayground:async()=>{throw Error('placement rejected');}};
  await Promise.all([feedback.sync('primary'),feedback.sync('chassis')]);
  assert.equal(feedback.selected().error,'placement rejected');
  assert.equal(feedback.poses.has('chassis'),false);
  assert.deepEqual(feedback.poses.get('primary'),[pose(1)]);
  assert.equal(feedback.accepts('chassis',receipt(ground),source),false);
  assert.equal(trials.ready,false);
  assert.equal(state.body,null);
  guests.chassis=runtime(ground,4);
  await feedback.sync('chassis');
  feedback.clear('primary');
  assert.equal(feedback.accepts('primary',receipt(ground),source),false);
  assert.equal(trials.ready,true);
  assert.equal(state.simTimeS,4);
  assert.deepEqual(state.receipts.map(r=>r.controllerId),['chassis']);
});

test('a mismatched acknowledgment or sample never enables live feedback',async()=>{
  const {guests,feedback,trials}=fixture();
  const wrong={...ground,vehicleScale:1};
  for(const guest of [runtime(wrong,1),{...runtime(ground,1),readProductSystem:async()=>system(wrong,2)},
    {...runtime(ground,1),observe:async()=>({status:'loading'})}]){
    guests.chassis=guest;
    await feedback.sync('chassis');
    assert.ok(feedback.selected().error);
    assert.equal(feedback.accepts('chassis',receipt(ground),source),false);
    assert.equal(trials.ready,false);
  }
  for(const source of ['preview','waiting-for-firmware']){
    guests.chassis={setPlayground:async()=>({id:'ground',source}),observe:async()=>({status:'configured'})};
    await feedback.sync('chassis');
    assert.equal(feedback.selected().source,source);
    assert.equal(trials.ready,false);
  }
});

test('continuous validation checks configured fields without walking or copying the course or its targets',async()=>{
  const {guests,state,feedback}=fixture();
  guests.chassis=runtime(ground,1);
  await feedback.sync('chassis');
  const sample=receipt(ground);
  const reject=()=>assert.fail('unexpected per-sample enumeration');
  sample.parameters=new Proxy({...ground.parameters},{ownKeys:reject});
  Object.defineProperty(sample,'movingTargets',{get:reject});
  assert.equal(feedback.connected('chassis'),true);
  for(let i=0;i<1000;i++)assert.equal(feedback.accepts('chassis',sample,source),true);
  sample.parameters.windSpeedMps=3;
  assert.equal(feedback.accepts('chassis',sample,source),false);
  assert.equal(state.simTimeS,1);
  feedback.clear();
  assert.equal(feedback.connected('chassis'),false);
});

test('flight feedback requires the selected obstacle configuration and is invalidated during reload',async()=>{
  const air=normalizePlayground({id:'air',scenarioId:'air-calibration-hover',vehicleScale:2});
  const {guests,state,feedback}=fixture(air,'primary');
  const plant=createFlightPlant();
  guests.primary={setPlayground:async config=>plant.setPlayground(config),observe:async()=>({status:'ready',flight:plant.snapshot()})};
  await feedback.sync('primary');
  const actual=feedback.selected();
  assert.equal(actual.source,'stampfly-bounded-obstacles');
  assert.equal(feedback.accepts('primary',actual,actual.source),true);
  assert.equal(feedback.accepts('primary',{...actual,parameters:{...air.parameters,windSpeedMps:20}},actual.source),false);
  assert.equal(feedback.accepts('primary',actual,source),false);
  assert.equal(state.simTimeS,0);
  feedback.clear('primary');
  assert.equal(feedback.selected(),undefined);
  assert.equal(feedback.accepts('primary',actual,actual.source),false);
  assert.equal(state.body,null);
});

const digest={kind:'app',sha256:'b'.repeat(64)};
const companion={id:'peer',productId:'peer-board',status:'running',firmware:[digest]};
function recording(initial='ready') {
  const trials=createCourseTrials();
  const controller=trialControllerEvidence('peer',{status:initial,scene:{productId:companion.productId},
    firmware:{artifacts:initial==='ready'?[{...digest,bytes:320}]:[]}});
  trials.ingest(trialSample({timeS:0,body:pose(0)}));
  trials.start({},{controllerId:'primary',controllers:[controller],conditions:ground});
  return trials;
}

test('compact companion state changes preserve the initial firmware evidence without exposing other fields',()=>{
  for(const initial of ['ready','configured']){
    const trials=recording(initial);
    if(initial==='configured')trials.observeCompanion('peer',{...companion,status:'loading',firmware:[]});
    for(const status of ['ready','running','paused','running']){
      trials.observeCompanion('peer',{...companion,status,firmware:[{...digest,url:'private'}],serial:'private'});
    }
    assert.equal(trials.recording,true);
    trials.ingest(trialSample({timeS:1,body:pose(1)}));
    const result=trials.finish();
    assert.equal(result.outcome,'recorded');
    const evidence=result.context.controllers[0];
    assert.deepEqual(evidence.firmware,[initial==='ready'?{...digest,bytes:320}:digest]);
    assert.doesNotMatch(JSON.stringify(evidence),/private/);
    if(initial==='configured')assert.equal(evidence.initialStatus,'configured');
  }
});

test('a changing or unidentifiable companion still interrupts a recording',()=>{
  for(const patch of [{id:'another'},{productId:'another'},{status:'error'},{status:'loading'},{status:undefined},
    {firmware:[{...digest,sha256:'c'.repeat(64)}]},{firmware:[{...digest,kind:'rom'}]},
    {firmware:[{kind:'app'}]},{firmware:[{sha256:digest.sha256}]},{firmware:[]},{firmware:[null]},
    {firmware:{artifacts:[null]}},{firmware:{artifacts:'malformed'}}]){
    const trials=recording();
    trials.observeCompanion('peer',{...companion,...patch});
    assert.equal(trials.recording,false);
    assert.equal(trials.ready,true);
    assert.equal(trials.read().outcome,'interrupted');
    assert.equal(trials.read().reason,'runtime');
  }
});
