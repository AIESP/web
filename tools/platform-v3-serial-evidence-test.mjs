import assert from 'node:assert/strict';
import test from 'node:test';
import {installAutomation} from '../web/platform/automation.js';
import {accessoryEvidence,serialDisplayText,serialMatchExcerpt} from '../web/platform/v3/accessory-evidence.js';
import {runAccessoryTest} from '../web/platform/v3/accessory-tests.js';

const zh=label=>label,en=(_,label)=>label;
const expected='BENCH angle=';
const request={mode:'serial',port:'uart0',serialIncludes:expected,timeoutMs:1000};

// Synthetic UART events, but the same waitFor and subscription order used
// by the workbench. Keep old output in the snapshots and the timeout tails.
function fixture(t,{onRelease}={}){
  const listeners=new Set(),projectListeners=new Set(),excerpts=[],inputs=[];
  const context={projectId:'bench',generation:1,targetId:'primary',epoch:2};
  const project={getContext:()=>({...context}),subscribe(fn){projectListeners.add(fn);return ()=>projectListeners.delete(fn);}};
  const state={status:'running',stats:{time:2.125},firmware:{artifacts:[{kind:'flash',bytes:10,sha256:'a'.repeat(64)}]},
    scene:{productId:'bench-controller',accessories:[{id:'key',catalogId:'m5stack-unit-button-u027'}]},
    accessoryInputs:[{accessoryId:'key',model:'gpio-button-u027',control:'button',connected:true,pressed:false}],
    serialByPort:{uart0:'BENCH angle=90 deg raw=OLD\n',uart1:'BENCH angle=10 deg raw=OTHER\n'}};
  function emit(event){for(const fn of listeners)fn(event);}
  function serial(data,source='uart0'){
    state.serialByPort[source]=(state.serialByPort[source]||'')+data;
    emit({type:'serial',source,data});
  }
  const runtime={
    observe:async()=>structuredClone(state),
    capabilities:async()=>({input:{serialPorts:['uart0','uart1','usb','emulator']}}),
    subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn);},
    async input(event){
      inputs.push(event);
      if(event.pressed)serial('BENCH angle=32 deg raw=BEFORE_ACK\n');
      else await onRelease?.();
      emit({type:'input',event});
      return {delivery:'queued',guestTime:2};
    },
    async dispose(){},
  };
  const automation=installAutomation(runtime,{target:{}});
  const {promise:waiting,resolve:ready}=Promise.withResolvers();
  const api={...automation,waitFor(options){
    const result=automation.waitFor(options);
    ready();
    return result;
  }};
  t.after(async()=>{
    await automation.dispose();
    assert.equal(listeners.size,0);
    assert.equal(projectListeners.size,0);
  });
  return {waiting,serial,inputs,excerpts,state,
    run:(patch={},options={})=>runAccessoryTest({api,project,targetId:'device',request:{...request,...patch},
      onSerialMatch:excerpt=>excerpts.push(excerpt),...options}),
    status(status){state.status=status;emit({type:'state',state});},
    replace(){context.epoch++;for(const fn of projectListeners)fn();},
  };
}

test('fresh match uses only the checked port after input acknowledgment, including split UART chunks',async t=>{
  const f=fixture(t);
  const running=f.run({stimulus:{kind:'press',id:'button'}},{targetId:'accessory:key'});
  await f.waiting;
  f.serial('BENCH angle=99 deg raw=OTHER\n','uart1');
  f.serial('BENCH angle=99 deg raw=HOST\n','emulator');
  f.serial('unrelated line\nBENCH an');
  f.serial('gle=28 deg raw=326\r\nlater line\n');
  const receipt=await running;
  assert.equal(receipt.outcome,'passed');
  assert.equal(receipt.controllerId,'primary');
  assert.equal(receipt.expectation.fromNow,true);
  assert.deepEqual(f.inputs.map(input=>input.pressed),[true,false]);
  assert.deepEqual(f.excerpts,['BENCH angle=28 deg raw=326']);
  assert.doesNotMatch(JSON.stringify(receipt),/raw=|BEFORE_ACK|unrelated|later line/);
  assert.match(accessoryEvidence(receipt,zh).time,/仿真时间 2\.125 s/);
});

test('a fresh timeout excludes old output and host messages, and distinguishes a quiet port',async t=>{
  const f=fixture(t);
  const running=f.run({timeoutMs:100});
  await f.waiting;
  f.serial('BENCH angle=99 deg raw=HOST\n','emulator');
  f.serial('BENCH angle=10 deg raw=OTHER\n','uart1');
  const receipt=await running;
  assert.equal(receipt.outcome,'failed');
  assert.equal(receipt.observed.reason,'WAIT_TIMEOUT');
  assert.equal(receipt.observed.receivedOutput,false);
  assert.match(accessoryEvidence(receipt,zh).note,/等待超时（0\.1 秒）.*未收到新输出/);
  assert.doesNotMatch(JSON.stringify(receipt),/raw=|serialTail/);
  assert.deepEqual(f.excerpts,[]);
});

test('a nonmatching new line produces a timeout reason without leaking its contents',async t=>{
  const f=fixture(t);
  const running=f.run({timeoutMs:100});
  await f.waiting;
  f.serial('different line\n');
  const receipt=await running;
  assert.equal(receipt.observed.receivedOutput,true);
  assert.match(accessoryEvidence(receipt,en).note,/Timed out after 0\.1 s.*New output did not contain/);
  assert.doesNotMatch(JSON.stringify(receipt),/different line|raw=/);
  assert.deepEqual(f.excerpts,[]);
});

test('buffer matches show the last occurrence and an absent or empty log never masquerades as timeout',async t=>{
  const f=fixture(t);
  f.status('paused');
  f.serial('BENCH angle=72 deg raw=111\n');
  const pass=await f.run({mode:'buffer',timeoutMs:NaN}); // An inactive wait field is irrelevant.
  assert.equal(pass.expectation.fromNow,false);
  assert.deepEqual(f.excerpts,['BENCH angle=72 deg raw=111']);
  const fail=await f.run({mode:'buffer',serialIncludes:'MISSING'});
  assert.equal(fail.observed.reason,'NO_BUFFER_MATCH');
  assert.match(accessoryEvidence(fail,zh).note,/已有日志中没有期望文字/);
  const empty=await f.run({mode:'buffer',port:'usb'});
  assert.match(accessoryEvidence(empty,en).note,/serial log is empty/);
  await assert.rejects(f.run({mode:'buffer',port:'emulator'}),{code:'INVALID_EXPECTATION'});
  assert.equal(f.excerpts.length,1);
});

test('controller replacement during button release discards even an already matched line',async t=>{
  const f=fixture(t,{onRelease:()=>f.replace()});
  const running=f.run({stimulus:{kind:'press',id:'button'}},{targetId:'accessory:key'});
  await f.waiting;
  f.serial('BENCH angle=28 deg raw=326\n');
  await assert.rejects(running,{code:'TEST_SESSION_CHANGED'});
  assert.deepEqual(f.inputs.map(input=>input.pressed),[true,false]);
  assert.deepEqual(f.excerpts,[]);
});

for(const [action,code] of [['paused','TEST_PAUSED'],['error','WAIT_INTERRUPTED'],['cancel','ABORTED'],['replace','TEST_SESSION_CHANGED']]){
  test('a serial wait interrupted by '+action+' has no verdict or excerpt',async t=>{
    const f=fixture(t),controller=new AbortController();
    const running=f.run({},{signal:controller.signal});
    await f.waiting;
    if(action==='cancel')controller.abort();
    else if(action==='replace')f.replace();
    else f.status(action);
    f.serial('BENCH angle=10 deg raw=LATE\n');
    await assert.rejects(running,{code});
    assert.deepEqual(f.excerpts,[]);
  });
}

test('local excerpts are bounded and literal, and escape misleading control characters',()=>{
  assert.equal(serialMatchExcerpt('unrelated',expected,true),'');
  const long='x'.repeat(2000)+expected+'28 deg '+'y'.repeat(2000);
  const text=serialMatchExcerpt(long,expected,true);
  assert.ok(text.length<=expected.length+118);
  assert.match(text,/BENCH angle=28 deg/);
  assert.equal(serialMatchExcerpt('token=REDACT_THIS '+long,expected,true),expected);
  assert.equal(serialDisplayText('x\u001b\n\u202Eend'),'x\\u001b\\u000a\\u202eend');
});
