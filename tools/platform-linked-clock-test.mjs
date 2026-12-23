import test from 'node:test';
import assert from 'node:assert/strict';
import {createLinkPacing,LINK_INTERVAL_MS} from '../web/wasm/pacing.mjs';
import {registerLinkClock,shareLinkClock} from '../web/platform/linked-clock.js';
import {createLogicalRadio} from '../web/platform/v3/system/logical-radio.js';

const tick=()=>new Promise(resolve=>setImmediate(resolve));
const link={id:'control',a:'head',b:'base'};

function guest(hz=240e6){
  const fence=createLinkPacing(),runtime={},callbacks=new Set(),inputs=[],posts=[];
  let cycle=0,generation=1,running=true,receive;
  const worker={
    postMessage(message){
      posts.push(message);
      fence.update(message,generation,cycle,hz);
    },
  };
  const atBoundary=registerLinkClock(runtime,()=>running?worker:null);
  const wrapper={
    subscribe(fn){callbacks.add(fn);return ()=>callbacks.delete(fn);},
    async input(event){inputs.push(event);return receive?receive():{accepted:true};},
    intercept(fn){receive=fn;},
    serial(data){for(const fn of callbacks)fn({type:'serial',source:'uart0',data});},
    status(status){
      generation++;running=status==='running';
      for(const fn of callbacks)fn({type:'state',state:{status}});
    },
    // A busy window may be unable to service worker messages for seconds.
    // Let the worker request all those cycles. Only the grant may run.
    advance(ms=450){
      cycle=fence.limit(generation,cycle+ms*hz/1000);
      const receipt=fence.reached(generation,cycle);
      if(receipt)atBoundary(receipt);
      return cycle/hz*1000;
    },
    atBoundary,posts,inputs,
  };
  shareLinkClock(runtime,wrapper);
  return wrapper;
}
function fixture(t){
  const a=guest(),b=guest(160e6);
  const radio=createLogicalRadio(link,new Map([[link.a,a],[link.b,b]]));
  t.after(()=>radio.dispose());
  radio.setOpen(true);
  return {a,b,radio};
}

test('linked guests bound simulated time during a host stall and wait for both queues, including split UART lines',async t=>{
  const {a,b,radio}=fixture(t);
  let accept;
  b.intercept(()=>new Promise(resolve=>{accept=resolve;}));
  a.serial('~AIESP_RA');
  assert.equal(a.advance(),LINK_INTERVAL_MS);
  assert.equal(a.advance(1000),LINK_INTERVAL_MS);
  assert.equal(b.advance(),LINK_INTERVAL_MS);
  await tick();
  a.serial('DIO:12ab\n');
  b.serial('~AIESP_RADIO:feed\n');
  assert.equal(a.advance(),2*LINK_INTERVAL_MS);
  assert.equal(b.advance(),2*LINK_INTERVAL_MS);
  await tick();
  assert.equal(a.inputs[0].data,'~AIESP_RADIO:feed\n');
  assert.equal(b.inputs[0].data,'~AIESP_RADIO:12ab\n');
  assert.equal(a.advance(1000),2*LINK_INTERVAL_MS);
  assert.equal(b.advance(1000),2*LINK_INTERVAL_MS);
  accept({accepted:true});await tick();
  assert.equal(radio.observe().synchronizedIntervals,2);
  assert.deepEqual(radio.observe().directions.map(s=>[s.sent,s.dropped]),[[1,0],[1,0]]);
  assert.equal(a.advance(),3*LINK_INTERVAL_MS);
  assert.equal(b.advance(),3*LINK_INTERVAL_MS);
});

test('disabling the radio blocks payloads but leaves both guest watchdog clocks ticking',async t=>{
  const {a,b,radio}=fixture(t);
  await radio.setEnabled(false);
  for(let n=1;n<=20;n++){
    a.serial('~AIESP_RADIO:ab\n');
    assert.equal(a.advance(),n*LINK_INTERVAL_MS);
    assert.equal(b.advance(),n*LINK_INTERVAL_MS);
    await tick();
  }
  assert.ok(a.advance()>350&&b.advance()>350);
  assert.equal(b.inputs.length,0);
  assert.equal(radio.observe().enabled,false);
  await radio.setEnabled(true);
  a.serial('~AIESP_RADIO:ef\n');await radio.idle();
  assert.equal(b.inputs.length,1);
});

test('a stopped or replaced guest releases its peer, stale worker replies cannot advance a new session',async t=>{
  const {a,b,radio}=fixture(t);
  const id=a.posts[0].id;
  a.advance();
  b.status('error');
  assert.equal(a.advance(100),LINK_INTERVAL_MS+100);
  radio.setOpen(false);
  b.status('running');
  radio.setOpen(true);
  const nextId=a.posts.at(-1).id;
  assert.notEqual(id,nextId);
  a.atBoundary({id,turn:0});
  a.atBoundary({id:nextId,turn:1});
  b.advance();await tick();
  assert.equal(radio.observe().synchronizedIntervals,0);
  a.advance();await tick();
  assert.equal(radio.observe().synchronizedIntervals,1);
  assert.equal(a.posts.at(-1).action,'advance');
  radio.dispose();
  const left=a.advance(80);
  assert.equal(a.advance(80),left+80);
});

test('closing while delivery is in flight invalidates both grants, leaving controlled step manual',async t=>{
  const {a,b,radio}=fixture(t);
  let accept;
  b.intercept(()=>new Promise(resolve=>{accept=resolve;}));
  a.serial('~AIESP_RADIO:01\n');
  a.advance();b.advance();await tick();
  radio.setOpen(false);
  accept({accepted:true});await radio.idle();await tick();
  assert.deepEqual(a.posts.map(p=>p.action),['join','leave']);
  a.status('paused');b.status('paused');
  radio.setOpen(true);
  assert.equal(radio.observe().synchronizedIntervals,undefined);
  b.serial('~AIESP_RADIO:ab\n');await radio.idle();
  assert.equal(a.inputs[0].data,'~AIESP_RADIO:ab\n');
  assert.deepEqual(a.posts.map(p=>p.action),['join','leave']);
});

test('worker pacing is a no-op without a partner, after resume, and on a repeated grant',()=>{
  const clock=createLinkPacing(),hz=240e6;
  assert.equal(clock.limit(1,3e7),3e7);
  clock.update({action:'join',id:3},1,4000,hz);
  const goal=clock.limit(1,Infinity);
  assert.equal(goal,4000+hz*LINK_INTERVAL_MS/1000);
  assert.equal(clock.reached(1,goal-1),null);
  assert.deepEqual(clock.reached(1,goal),{id:3,turn:0});
  const grant={action:'advance',turn:0,id:3};
  assert.equal(clock.update({...grant,id:2},1,goal,hz),false);
  assert.equal(clock.update(grant,1,goal,hz),true);
  assert.equal(clock.update(grant,1,goal,hz),false);
  assert.equal(clock.limit(2,3e7),3e7);
  assert.equal(clock.reached(2,3e7),null);
});
