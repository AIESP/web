import assert from 'node:assert/strict';
import {test} from 'node:test';
import {planPeripheralRemoval} from '../web/platform/v3/system/peripheral-removal.js';
import {createElectronics,validateElectronics} from '../web/platform/v3/system/electronics.js';
import {createBenchSystemSpec,validateSystemSpec} from '../web/platform/v3/system/system-spec.js';
import {createProductPlant} from '../web/platform/v3/system/product-plant.js';
import {createSystemRunner} from '../web/platform/v3/system/system-runner.js';
import {createStackomaV6PlantSpec} from '../web/platform/v3/examples/stackoma-v6/plant.js';
import {createStackomaV6System} from '../web/platform/v3/examples/stackoma-v6/electronics.js';

const benchContext={board:'stopwatch',productId:'m5stack-stopwatch'};
const chassisContext={board:'core2-v11',productId:'m5stack-k010-v11'};
const idSet=values=>values.map(value=>value.id??value.instanceId);
const normalize=spec=>validateSystemSpec(spec,spec.electronics.board,{
  productId:spec.electronics.board==='stopwatch'?'m5stack-stopwatch':'m5stack-k010-v11',
});
const chassis=()=>createStackomaV6System(createStackomaV6PlantSpec());

test('removing one Roller removes its endpoint and drive binding while retaining the other three and complete mechanics',()=>{
  const system=chassis(),before=normalize(system),source=structuredClone(system);
  const plan=planPeripheralRemoval(system,'wheel-rf',chassisContext);
  assert.deepEqual(system,source);
  assert.deepEqual(idSet(plan.removed.devices),['wheel-rf']);
  assert.deepEqual(plan.removed.routes,[{instanceId:'wheel-rf',protocol:'rs485',port:'port-a',address:1}]);
  assert.deepEqual(idSet(plan.removed.actuators),['roller-rf']);
  assert.deepEqual(idSet(plan.removed.mounts),['roller-drive-rf']);
  assert.deepEqual(plan.removed.sensors,[]);
  assert.deepEqual(idSet(plan.spec.electronics.rs485),['wheel-lf','wheel-lr','wheel-rr']);
  assert.deepEqual(plan.spec.electronics.devices,before.electronics.devices);
  assert.deepEqual(plan.spec.plant.bodies,before.plant.bodies);
  assert.deepEqual(plan.spec.plant.joints,before.plant.joints);
  assert.deepEqual(plan.spec.plant.powerNetwork,before.plant.powerNetwork);
  assert.deepEqual(plan.preserved.passiveJointIds,['axle-rf']);
  assert.deepEqual(plan.preserved.passiveBodyIds,['wheel-rf']);
  assert.equal(plan.requiresReload,true);
  assert.equal(plan.validation.projectContextProvided,true);
  assert.doesNotThrow(()=>normalize(plan.spec));
  plan.removed.actuators[0].id='changed';
  plan.preserved.bodies[0].id='changed';
  assert.notEqual(plan.spec.plant.bodies[0].id,'changed');
  assert.notEqual(source.plant.actuators.find(value=>value.jointId==='axle-rf').id,'changed');
});

test('removing a PWM driver detaches all its channels but preserves an independent driver, sensor and every joint',()=>{
  const system=createBenchSystemSpec();
  system.electronics.devices.push({instanceId:'independent-pwm',kind:'pca9685',address:0x41});
  system.plant.actuators[1].pwm.instanceId='independent-pwm';
  system.plant.mounts=[{
    id:'pwm-board',bodyId:'sled',target:{kind:'accessory',id:'pwm'},
    appearance:{shape:'box',sizeM:[.04,.02,.01],color:'#283d33'},
  },{
    id:'other-pwm-board',bodyId:'sled',target:{kind:'accessory',id:'independent-pwm'},
    appearance:{shape:'box',sizeM:[.04,.02,.01],color:'#283d33'},
  }];
  const before=normalize(system),plan=planPeripheralRemoval(system,'pwm',benchContext);
  assert.deepEqual(idSet(plan.removed.actuators),['tilt-servo']);
  assert.deepEqual(idSet(plan.removed.mounts),['pwm-board']);
  assert.deepEqual(idSet(plan.spec.electronics.devices),['angle','independent-pwm']);
  assert.deepEqual(idSet(plan.spec.plant.actuators),['wheel-drive']);
  assert.deepEqual(plan.spec.plant.sensors,before.plant.sensors);
  assert.deepEqual(plan.spec.plant.bodies,before.plant.bodies);
  assert.deepEqual(plan.spec.plant.joints,before.plant.joints);
  assert.deepEqual(plan.spec.plant.battery,before.plant.battery);
  assert.deepEqual(plan.preserved.passiveJointIds,['tilt']);
  const sensorPlan=planPeripheralRemoval(system,'angle',benchContext);
  assert.deepEqual(idSet(sensorPlan.removed.sensors),['angle']);
  assert.deepEqual(sensorPlan.spec.plant.actuators,before.plant.actuators);
  assert.deepEqual(sensorPlan.spec.plant.sensors,[]);
  assert.deepEqual(idSet(sensorPlan.spec.electronics.devices),['pwm','independent-pwm']);
});

test('removing the last peripheral keeps a valid passive mechanical system and its battery',()=>{
  const first=planPeripheralRemoval(createBenchSystemSpec(),'pwm',benchContext);
  const plan=planPeripheralRemoval(first.spec,'angle',benchContext);
  assert.deepEqual(plan.spec.electronics.devices,[]);
  assert.equal(plan.spec.electronics.rs485,undefined);
  assert.deepEqual(plan.spec.plant.bodies,first.spec.plant.bodies);
  assert.deepEqual(plan.spec.plant.joints,first.spec.plant.joints);
  assert.deepEqual(plan.spec.plant.battery,first.spec.plant.battery);
  assert.deepEqual(plan.spec.plant.actuators,[]);
  assert.deepEqual(plan.spec.plant.sensors,[]);
  assert.doesNotThrow(()=>normalize(plan.spec));
  assert.deepEqual(validateElectronics({version:1,board:'core2-v11',port:'mbus',devices:[],rs485:[]}),
    {version:1,board:'core2-v11',port:'mbus',devices:[]});
  assert.throws(()=>validateElectronics({version:1,board:'core2',port:'mbus',devices:[]}),/implemented controller route/);
});

test('unknown peripherals, incorrect project context and unsupported dependencies fail without modifying the input',()=>{
  const system=chassis(),before=structuredClone(system);
  for(const instanceId of ['',null,'wheel rf','x'.repeat(65)]){
    assert.throws(()=>planPeripheralRemoval(system,instanceId,chassisContext),{code:'INVALID_PERIPHERAL_ID'});
  }
  assert.throws(()=>planPeripheralRemoval(system,'absent',chassisContext),{code:'PERIPHERAL_NOT_FOUND'});
  assert.throws(()=>planPeripheralRemoval(system,'wheel-rf',{...chassisContext,board:'stopwatch'}),{code:'PERIPHERAL_SYSTEM_INVALID'});
  assert.throws(()=>planPeripheralRemoval(system,'wheel-rf',{...chassisContext,productId:'another-controller'}),{code:'PERIPHERAL_SYSTEM_INVALID'});
  const future=structuredClone(system);future.plant.futureBus={instanceId:'wheel-rf'};
  assert.throws(()=>planPeripheralRemoval(future,'wheel-rf',chassisContext),{code:'PERIPHERAL_SYSTEM_INVALID'});
  assert.deepEqual(system,before);
});

test('empty electronics never invokes a zero-length configure ABI or allocates an unused device buffer',()=>{
  const calls=[];
  const wasm={esp32sim_alloc(){calls.push('alloc');return 1;},esp32sim_free(){calls.push('free');}};
  const electronics=createElectronics({wasm,emu:1,config:{version:1,board:'stopwatch',port:'grove',devices:[]}});
  assert.deepEqual(electronics.observeDevices(),[]);
  assert.deepEqual(electronics.readPwm(),[]);
  assert.deepEqual(electronics.readDrive(),[]);
  assert.throws(()=>electronics.setDeviceState('pwm',{connected:true}),/Unknown electronics instance/);
  electronics.dispose();
  assert.deepEqual(calls,[]);
});

test('after one motor removal real Rapier physics retains all wheel colliders and the other three independently driven wheels',async t=>{
  const plan=planPeripheralRemoval(chassis(),'wheel-rf',chassisContext);
  const plant=await createProductPlant(plan.spec.plant);
  t.after(()=>plant.dispose());
  let state;
  const drive=['lf','lr','rr'].map(id=>({instanceId:'wheel-'+id,enabled:true,targetSpeedRadS:1.5,currentLimitA:.2,supplyVoltageV:12}));
  const pwm=Array.from({length:14},(_,channel)=>({instanceId:'servo2',channel,frequencyHz:50,pulseWidthUs:1500,enabled:false,signalEnabled:true,servoVoltageV:0}));
  for(let i=0;i<100;i++)state=plant.step({drive,pwm});
  assert.deepEqual(idSet(state.driveFeedback),['wheel-lf','wheel-lr','wheel-rr']);
  assert.ok(state.driveFeedback.every(value=>value.powered&&value.currentA>0&&Number.isFinite(value.speedRadS)));
  assert.ok(state.bodies.some(value=>value.id==='wheel-rf'));
  assert.ok(state.joints.some(value=>value.id==='axle-rf'));
  assert.equal(state.actuators.some(value=>value.id==='roller-rf'),false);
  assert.ok(state.bodies.every(value=>value.positionM.every(Number.isFinite)));
  assert.equal(state.engine.version,'0.21.0');
});

test('the production system runner advances a passive Rapier hinge with no peripheral ABI calls',async t=>{
  const driven=planPeripheralRemoval(createBenchSystemSpec(),'pwm',benchContext);
  const plan=planPeripheralRemoval(driven.spec,'angle',benchContext);
  let cycles=0;
  const calls=[];
  const wasm={
    esp32sim_alloc(){calls.push('alloc');return 1;},esp32sim_free(){calls.push('free');},
    esp32sim_cycles(){return cycles;},esp32sim_run(_emu,count){cycles+=count;return 0;},
  };
  const runner=await createSystemRunner({wasm,emu:1,clockHz:1_000_000,board:'stopwatch',spec:plan.spec,
    mountContext:{productId:'m5stack-stopwatch'},isCurrent:()=>true,publish(){}});
  t.after(()=>runner.dispose());
  const start=runner.observe();
  assert.deepEqual(start.devices,[]);
  assert.deepEqual(start.pwm,[]);
  runner.run(1,1_000_000,0);
  const state=runner.observe();
  assert.equal(state.coupling.steps,200);
  assert.equal(state.plant.actuators.length,0);
  assert.equal(state.plant.sensors.length,0);
  assert.equal(state.plant.bodies.length,start.plant.bodies.length);
  assert.equal(state.plant.joints.length,start.plant.joints.length);
  const angle=state.plant.joints.find(value=>value.id==='tilt').angleRad;
  assert.ok(angle<-1.35&&angle>-1.42,'the unpowered lever falls to its real joint limit');
  assert.ok(state.plant.battery.soc<start.plant.battery.soc,'the retained battery still supplies the defined idle load');
  assert.deepEqual(calls,[]);
});
