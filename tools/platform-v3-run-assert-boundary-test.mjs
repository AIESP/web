import assert from 'node:assert/strict';
import test from 'node:test';
import {installAutomation} from '../web/platform/automation.js';
import {createCommandRegistry} from '../web/platform/v3/commands.js';
import {registerWorkbenchTools} from '../web/platform/v3/project-tools.js';

// Managed restarts commit the project epoch only after *all* controllers are
// ready. Hold that epoch fixed and change only the selected guest's lifecycle.
function fixture(t){
  const registry=createCommandRegistry({getContext:()=>({projectId:'bench',revision:1,epoch:2})});
  function guest(){
    const listeners=new Set();
    const state={status:'running',stats:{time:1},serialByPort:{},scene:{productId:'same-product'},
      firmware:{artifacts:[{kind:'flash',sha256:'a'.repeat(64)}]}};
    const emit=event=>{for(const fn of listeners)fn(event);};
    function status(value){
      state.status=value;
      if(['configured','loading'].includes(value))state.serialByPort={};
      emit({type:'state',state:structuredClone(state)});
    }
    let hold;
    const api=installAutomation({
      subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn);},
      async observe(){
        const snapshot=structuredClone(state),gate=hold;
        hold=null;
        if(gate)await gate.promise;
        return snapshot;
      },
      async start(){status('running');},
      async dispose(){},
    },{target:{}});
    t.after(async()=>{await api.dispose();assert.equal(listeners.size,0);});
    return {api,status,
      holdNextSnapshot(){hold=Promise.withResolvers();return hold.resolve;},
      serial(data,source='uart0'){
        state.serialByPort[source]=(state.serialByPort[source]??'')+data;
        emit({type:'serial',source,data});
      },
    };
  }
  const primary=guest(),chassis=guest();
  let armed;
  const runtimes={get(id='primary'){
    const {api}={primary,chassis}[id];
    return {...api,waitFor(options){
      const waiting=api.waitFor(options);
      armed.resolve();
      return waiting;
    }};
  }};
  const unbind=registerWorkbenchTools({registry,api:primary.api,runtimes,firmware:{}});
  t.after(()=>{unbind();registry.close();});
  async function begin(args={},options={}){
    armed=Promise.withResolvers();
    const result=registry.execute('run_assert_serial',{includes:'AB',fromNow:true,timeoutMs:1000,...args},options);
    await Promise.race([armed.promise,result]);
    return {result};
  }
  return {primary,chassis,begin};
}

for(const fromNow of [true,false]){
  test('a running check cannot follow the same image into the next load, fromNow='+fromNow,async t=>{
    const {primary,begin}=fixture(t);
    const {result}=await begin({fromNow});
    primary.serial('A');
    primary.status('loading');
    primary.status('ready');
    await primary.api.start();
    primary.serial(fromNow?'B':'AB');
    const report=await result;
    assert.equal(report.stage,'rejected');
    assert.equal(report.error.code,'WAIT_INTERRUPTED');
    assert.match(report.error.message,/reloaded/);
    if(fromNow)primary.serial('AB');
    const next=await begin({fromNow:false});
    assert.equal((await next.result).stage,'asserted');
  });
}

test('a ready guest supports registering before start and a pause preserves the same serial stream',async t=>{
  const {primary,begin}=fixture(t);
  primary.status('ready');
  const {result}=await begin({port:'uart0'});
  await primary.api.start();
  primary.serial('A');
  primary.status('paused');
  await primary.api.start();
  primary.serial('B');
  const report=await result;
  assert.equal(report.stage,'asserted');
  assert.equal(report.value.status,'running');
});

test('only the selected controller can interrupt or satisfy its serial check',async t=>{
  const {primary,chassis,begin}=fixture(t);
  const check=await begin({controllerId:'chassis'});
  chassis.serial('A');
  primary.status('loading');
  primary.serial('AB');
  chassis.serial('B');
  const report=await check.result;
  assert.equal(report.stage,'asserted');
  assert.equal(report.value.controllerId,'chassis');
  const next=await begin({controllerId:'chassis'});
  chassis.status('configured');
  chassis.serial('AB');
  assert.equal((await next.result).error.code,'WAIT_INTERRUPTED');
});

test('terminal state, caller cancellation, and a quiet guest have distinct outcomes',async t=>{
  const {primary,begin}=fixture(t);
  const timeout=await begin({timeoutMs:35});
  primary.serial('AB','emulator');
  primary.serial('A','uart0');
  primary.serial('B','uart1');
  assert.equal((await timeout.result).error.code,'WAIT_TIMEOUT');
  const control=new AbortController();
  const cancelled=await begin({},{signal:control.signal});
  control.abort();
  assert.equal((await cancelled.result).error.code,'CANCELLED');
  const stopped=await begin();
  primary.status('error');
  const report=await stopped.result;
  assert.equal(report.error.code,'WAIT_INTERRUPTED');
  assert.match(report.error.message,/stopped/);
});

test('a stop is authoritative even if its snapshot is followed immediately by another load',async t=>{
  const {primary,begin}=fixture(t);
  const {result}=await begin();
  primary.status('error');
  primary.status('loading');
  primary.serial('AB');
  const report=await result;
  assert.equal(report.error.code,'WAIT_INTERRUPTED');
  assert.match(report.error.message,/stopped/);
});

test('generic pre-load waits survive loading without joining fresh fragments or old snapshots',async t=>{
  const {primary}=fixture(t);
  const waiting=primary.api.waitFor({serialIncludes:'AB',port:'uart0',fromNow:true,timeoutMs:1000});
  primary.serial('A');
  primary.status('loading');
  primary.status('ready');
  await primary.api.start();
  primary.serial('B');
  const release=primary.holdNextSnapshot();
  primary.serial('AB');
  primary.status('loading');
  release();
  primary.status('ready');
  await primary.api.start();
  primary.serial('new AB');
  assert.equal((await waiting).serialByPort.uart0,'new AB');
});
