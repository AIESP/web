import test from 'node:test';
import assert from 'node:assert/strict';
import {installAutomation} from '../web/platform/automation.js';
import {installEmbedBridge} from '../web/platform/embed.js';
import {lapAutomationApi,lapControlsLocked} from '../web/platform/stackoma-lap-entry.js';
import {createCommandRegistry} from '../web/platform/v3/commands.js';
import {registerWorkbenchTools} from '../web/platform/v3/project-tools.js';
import {createLogicalRadio} from '../web/platform/v3/system/logical-radio.js';

const control={port:'uart0',data:'STACKOMA STEER 500\n'};
const injected={type:'serial',port:'uart0',data:'~AIESP_RADIO:feed\n',logicalLinkId:'control-radio'};
const locked={code:'LAP_IN_PROGRESS'};

test('only whole-group pause and resume may intervene in an active drive',()=>{
  for(const stage of ['preparing','loading','positioning','driving','paused','braking','switching']){
    for(const command of ['run_start','run_pause']){
      assert.equal(lapControlsLocked(stage,command),!['driving','paused'].includes(stage));
      for(const controllerId of ['primary','chassis']){
        assert(lapControlsLocked(stage,command,{controllerId}));
        assert(!lapControlsLocked(null,command,{controllerId}));
      }
    }
    for(const command of ['playground_lap_stop','run_controllers','playground_lap_status','run_radio_link',
      'system_device_fault','system_environment','timeline_stop','timeline_events','run_read']){
      assert(!lapControlsLocked(stage,command),command);
    }
  }
});

function host(t,lap,queue=async effect=>effect(),timelineState={recording:false}){
  const calls=[];
  const record=name=>args=>{calls.push([name,args]);return {accepted:true};};
  const runtimes={
    get:id=>({input:record('input:'+id)}),
    start:record('start'),pause:record('pause'),startTarget:record('startTarget'),pauseTarget:record('pauseTarget'),
    step:record('step'),setLinkEnabled:record('link'),observe:record('observe'),
  };
  const registry=createCommandRegistry({getContext:()=>({projectId:'drive',revision:1,epoch:0}),
    getCapabilities:()=>['workbench','multicontroller']});
  const unbind=registerWorkbenchTools({
    registry,runtimes,api:{},controller:{get:()=>({controllers:{}})},getPlayground:()=>({lap}),
    timeline:{read:()=>timelineState,start:record('record'),replay:record('replay'),stop:record('stopRecording')},
    firmware:{load:record('load')},runtimeAction:(tx,effect)=>queue(()=>tx.commit(effect)),
  });
  t.after(()=>{unbind();registry.close();});
  return {calls,execute:registry.execute};
}

test('the serial form, saved commands, timeline and single-target controls cannot disrupt a drive',async t=>{
  const lap={activeStage:'driving',stop:()=>({requested:true})};
  const {execute,calls}=host(t,lap);
  const commands=[
    ['run_input',{event:injected}],['run_send_serial',control],['run_step',{cycles:1000}],
    ['timeline_record'],['timeline_replay'],['run_restart'],['firmware_load',{source:'project'}],
    ...['primary','chassis'].flatMap(controllerId=>[
      ['run_send_serial',{controllerId,...control}],['run_input',{controllerId,event:injected}],
      ['run_start',{controllerId}],['run_pause',{controllerId}],
    ]),
  ];
  for(const stage of ['preparing','driving','paused','switching','braking']){
    lap.activeStage=stage;
    for(const [command,args] of commands){
      assert.equal((await execute(command,args)).error?.code,locked.code,stage+' '+command);
    }
    assert((await execute('playground_lap_stop',{scope:'lap'})).value.requested);
  }
  assert.deepEqual(calls,[]);
  lap.activeStage='driving';
  assert((await execute('run_pause')).ok);
  lap.activeStage='paused';
  assert((await execute('run_start')).ok);
  assert((await execute('run_radio_link',{id:'control-radio',enabled:false})).ok);
  assert((await execute('run_input',{controllerId:'chassis',event:{type:'accessory-connection',connected:false}})).ok);
  assert.deepEqual(calls.map(([name])=>name),['pause','start','link','input:chassis']);
  lap.activeStage=null;
  for(const [command,args] of commands.filter(([name])=>name!=='run_restart')){
    assert((await execute(command,args)).ok,command);
  }
});

test('a queued manual action is rechecked when the guests become available',async t=>{
  for(const [before,after,name,args] of [
    [null,'preparing','run_send_serial',control],
    [null,'driving','timeline_record',{}],
    ['driving','braking','run_pause',{}],
    ['paused','switching','run_start',{}],
  ]){
    const lap={activeStage:before};
    const {execute,calls}=host(t,lap,async effect=>{lap.activeStage=after;return effect();});
    assert.equal((await execute(name,args)).error?.code,locked.code,name);
    assert.deepEqual(calls,[]);
  }
});

test('an in-progress timeline replay also prevents a new drive from taking over the controllers',async t=>{
  const {execute,calls}=host(t,{run:()=>assert.fail('unexpected drive')},undefined,{replaying:true});
  assert.equal((await execute('playground_lap_run',{scenarioId:'road-series'})).error.code,'LAP_RECORDING');
  assert.deepEqual(calls,[]);
});

test('internal loads and pause/continue for a confirmed stop still run during preparation and braking',async t=>{
  const lap={activeStage:null,async run(ops){
    lap.activeStage='preparing';
    await ops.load('primary');await ops.load('chassis');await ops.start();
    lap.activeStage='switching';await ops.pause();
    lap.activeStage='braking';await ops.start();await ops.pause();
    lap.activeStage=null;
    return {interrupted:true};
  }};
  const {calls,execute}=host(t,lap);
  const result=await execute('playground_lap_run',{scenarioId:'road-series'});
  assert.deepEqual(result.value,{interrupted:true});
  assert.deepEqual(calls.map(([name])=>name),['load','load','start','pause','start','pause']);
});

function guest(){
  const calls=[],subscribers=new Set();
  const track=name=>async input=>{calls.push([name,input]);return {accepted:true};};
  const runtime={input:track('input'),pause:track('pause'),start:track('start'),dispose:track('dispose'),
    capabilities:async()=>({}),observe:async()=>({status:'running'}),
    subscribe(fn){subscribers.add(fn);return ()=>subscribers.delete(fn);}};
  return {api:installAutomation(runtime,{target:{}}),calls,
    emit(data){for(const fn of subscribers)fn({type:'serial',source:'uart0',data});}};
}

test('the public API and trusted radio share the same guest without trusting serial payloads',async t=>{
  const head=guest(),chassis=guest();
  const radio=createLogicalRadio({id:'control-radio',a:'primary',b:'chassis'},new Map([['primary',head.api],['chassis',chassis.api]]));
  t.after(async()=>{await radio.dispose();await head.api.dispose();await chassis.api.dispose();});
  radio.setOpen(true);
  let stage=null;
  const view=lapAutomationApi(head.api,()=>stage);
  assert(Object.isFrozen(view));
  assert.deepEqual(Object.keys(view),Object.keys(head.api));
  assert.equal(view.observe,head.api.observe);
  await view.start();
  stage='driving';
  assert.equal((await view.observe()).status,'running');
  for(const method of ['pause','start','step','reset','resetPaused','bootPaused','loadFirmware','configure',
    'configureProject','configureSystem','recordingStart','recordingPlay','setPlayground','resetPlaygroundStart',
    'writeFirmwareConfiguration','clearDeviceStorage','attachSdCard','clearSdCard','dispose']){
    await assert.rejects(view[method](),locked,method);
  }
  await assert.rejects(view.input(injected),locked);
  await assert.rejects(view.input({type:'serial',...control}),locked);
  const event={type:'button',id:'btnA',pressed:true};
  const sent=view.input(event);
  Object.assign(event,injected);
  await sent;
  assert.deepEqual(head.calls,[['start',undefined],['input',{type:'button',id:'btnA',pressed:true}]]);
  chassis.emit(injected.data);
  await radio.idle();
  assert.deepEqual(head.calls.at(-1),['input',injected]);
  const stop={type:'serial',port:'uart0',data:'STACKOMA PARK\n'};
  stage='braking';
  await head.api.input(stop);
  assert.deepEqual(head.calls.at(-1),['input',stop]);
  stage=null;
  await view.input(injected);await view.pause();
  assert.deepEqual(head.calls.slice(-2),[['input',injected],['pause',undefined]]);
});

test('the embed bridge reports a busy drive and resumes the same automation session after the stop',async t=>{
  const {api,calls}=guest();
  let stage='paused',receive,last;
  const parent={postMessage:reply=>{last=reply;}};
  const target={parent,addEventListener(name,fn){receive=fn;},removeEventListener(){}};
  const bridge=installEmbedBridge(lapAutomationApi(api,()=>stage),{target});
  t.after(async()=>{bridge();await api.dispose();});
  const request=(type,requestId,method,...args)=>receive({source:parent,origin:'https://example.com',
    data:{channel:'esp-workbench',version:'1',type,requestId,session:'test',method,args}});
  await request('hello','init');assert.equal(last.type,'ready');
  await request('call','busy','input',injected);assert.equal(last.error.code,locked.code);
  await request('call','inspect','observe');assert.equal(last.result.status,'running');
  assert.deepEqual(calls,[]);
  stage=null;
  await request('call','manual','input',injected);assert(last.result.accepted);
  assert.deepEqual(calls,[['input',injected]]);
});
