import test from 'node:test';
import assert from 'node:assert/strict';
import {createConsoleRuns} from '../web/platform/console-runs.js';
import {createRunJournal,describeRunEvent} from '../web/platform/v3/run-events.js';

const zh=first=>first,en=(_,second)=>second;
function setup(limit=65536,maxRuns=60){
  const buffers={uart0:'old\n',uart1:'',usb:''};
  const runs=createConsoleRuns(buffers,{limit,maxRuns});
  const journal=createRunJournal({consoleView:{runs,selectProject:runs.select}});
  const state=(status,time,lastError,errorRef)=>journal.event({type:'state',errorRef,state:{product:{name:'StopWatch'},status,stats:{time},lastError}});
  const serial=(source,data)=>{
    runs.append(source,data);
    journal.event({type:'serial',source,data});
  };
  journal.activate('bench');
  return {buffers,runs,journal,state,serial};
}

test('console ranges use retained offsets, preserve unknown history, and never span a project switch or clear',()=>{
  const {runs,state,serial,buffers,journal}=setup(9,2);
  assert.equal(runs.read('uart0'),'old\n');
  state('loading');const one=runs.active;
  serial('uart0','ABCDE');serial('usb','U');
  state('running',1);state('paused',2);state('running',2);
  assert.equal(runs.active,one);
  assert.equal(runs.read('uart0',one),'ABCDE');
  assert.equal(runs.read('usb',one),'U');
  state('loading');const two=runs.active;
  serial('uart0','FGHIJK');assert.equal(buffers.uart0,'CDEFGHIJK');
  assert.equal(runs.read('uart0',one),'CDE');assert.equal(runs.range(one,'uart0').partial,true);
  assert.equal(runs.read('uart0',two),'FGHIJK');
  journal.activate('watch');assert.equal(runs.read('uart0',two),'');
  assert.equal(runs.read('uart0'),'');assert.deepEqual(journal.read(),[]);
  state('loading');serial('uart0','watch');
  const three=runs.active;
  journal.activate('bench');assert.equal(runs.read('uart0',three),'');
  assert.equal(runs.active,null);assert.equal(runs.read('uart0',two),'FGHIJK');
  state('loading');assert.equal(runs.read('uart0',one),'');
  assert.equal(runs.list().length,2);
  serial('uart0','1234567890');assert.equal(runs.read('uart0',two),'');
  runs.clear();assert.equal(runs.read('uart0'),'');
  assert.equal(runs.range(two,'uart0'),null);
  serial('uart0','after');assert.equal(runs.read('uart0',runs.active),'after');
  journal.activate('watch');assert.equal(runs.read('uart0',three),'watch');
  assert.ok(journal.read().every(row=>row.projectId==='watch'));
});

test('separate guest diagnostic, browser layout, genuine page fault and emulator failure in the same run',()=>{
  const {runs,state,serial,journal}=setup();
  state('configured');state('loading');state('ready');state('running');
  journal.event({type:'stats',stats:{time:28.06}});
  serial('uart0','private text [LGFX] i2c write');
  serial('uart1',' error : ack wait\n');
  assert.ok(!journal.read().some(row=>row.kind==='i2c'));
  serial('uart0',' error : ack wait\n[LGFX] i2c write error : ack wait\n');
  journal.page('resize');journal.page('resize');journal.page('exception');
  assert.equal(journal.read().filter(row=>row.kind==='fault').length,0);
  const error={code:'EMULATOR_STOPPED',message:'untrusted text',details:{stopCode:1,url:'hidden'}};
  journal.event({type:'error',error,errorRef:1});state('error',28.06,error,1);
  const [fault,page,layout,firmware]=journal.read();
  assert.deepEqual([fault.kind,page.kind,layout.kind,firmware.kind],['fault','page','resize','i2c']);
  assert.equal(layout.count,2);assert.equal(firmware.count,2);
  assert.equal(firmware.port,'uart0');assert.equal(fault.stopped,true);
  assert.equal(fault.batch,runs.active);assert.equal(fault.time,28.06);
  assert.match(describeRunEvent(fault,zh).code,/EMULATOR_STOPPED · 停止码 1/);
  assert.match(describeRunEvent(fault,zh).description,/尚未确定/);
  assert.match(describeRunEvent(layout,en).code,/ResizeObserver/);
  assert.match(describeRunEvent(page,en).code,/PAGE_ERROR/);
  assert.doesNotMatch(JSON.stringify(journal.read()),/untrusted text|private text|hidden/);
});

test('a download failure reported after state, and a measured motion stop, have separate typed explanations',()=>{
  const {journal,state}=setup();
  state('loading');state('error',0,null,7);
  journal.event({type:'error',errorRef:7,error:{code:'HTTP_ERROR',details:{status:503,resourceKind:'wasm',url:'untrusted text'}}});
  const first=journal.read()[0];
  assert.equal(journal.read().filter(row=>row.kind==='fault').length,1);
  assert.match(describeRunEvent(first,zh).code,/503/);
  assert.match(describeRunEvent(first,zh).description,/仿真引擎/);
  state('loading');state('running',0);
  const error={code:'SYSTEM_RUN_FAILED',details:{stopCode:1,motionFault:{bodyId:'sled',quantity:'speedMps',value:32.012,limit:30}}};
  journal.event({type:'error',error,errorRef:8});state('error',35,error,8);
  const last=journal.read()[0];
  assert.notEqual(last.batch,first.batch);
  assert.match(describeRunEvent(last,zh).measured,/sled · speedMps · 32\.012 > 30 m\/s/);
  assert.match(describeRunEvent(last,zh).description,/移动过快/);
  assert.equal(last.detail.code,'SYSTEM_RUN_FAILED');
  assert.doesNotMatch(JSON.stringify(journal.read()),/untrusted text/);
});

test('each load resets partial matches and a layout notice cannot replace a genuine failure',()=>{
  const {journal,state,serial}=setup();
  state('loading');serial('uart0','[LGFX] i2c write');
  state('running',5);state('loading');serial('uart0',' error : ack wait');
  assert.equal(journal.read().some(row=>row.kind==='i2c'),false);
  state('error',0,{code:'UNRECOGNIZED',message:'untrusted text'});
  for(let i=0;i<300;i++)journal.page('resize');
  const [layout,fault]=journal.read();
  assert.equal(layout.count,300);
  assert.equal(fault.kind,'fault');assert.equal(fault.detail,null);
  assert.doesNotMatch(JSON.stringify(fault),/untrusted/);
  for(let i=0;i<300;i++)state(i%2?'running':'paused',i);
  assert.equal(journal.read().length,60);
});

test('a stale lastError and interleaved, unlinked events cannot be blamed for an unrelated stop',()=>{
  const {state,journal}=setup();
  state('loading');state('running',0);
  const unrelated={code:'HTTP_ERROR',details:{status:504,resourceKind:'wasm'}};
  const stop={code:'EMULATOR_STOPPED',details:{stopCode:1}};
  journal.event({type:'error',errorRef:3,error:unrelated});
  state('error',7,unrelated,4);
  assert.equal(journal.read()[0].detail,null);
  assert.equal(journal.read()[1].stopped,false);
  journal.page('exception');
  journal.event({type:'error',error:unrelated,errorRef:5});
  journal.event({type:'error',error:stop,errorRef:4});
  const faults=journal.read().filter(x=>x.kind==='fault');
  assert.equal(faults.length,3);
  assert.equal(faults.filter(row=>row.stopped).length,1);
  assert.equal(faults[1].detail.code,'EMULATOR_STOPPED');
  assert.equal(faults[1].time,7);
  state('loading');state('error',0,unrelated);
  journal.event({type:'error',error:unrelated});
  assert.equal(journal.read()[1].detail,null);
  assert.equal(journal.read()[0].stopped,false);
});

test('LGFX detection works at every chunk boundary with exact totals and measurement precision',()=>{
  const {state,journal,serial}=setup();
  const text='[LGFX] i2c write error : ack wait';
  state('loading');state('running',0);
  for(let i=0;i<=text.length;i++){
    journal.event({type:'stats',stats:{time:i}});
    serial('uart0','disposable '+text.slice(0,i));
    serial('uart0',text.slice(i)+'\n');
  }
  const [line]=journal.read();
  assert.equal(line.kind,'i2c');
  assert.equal(line.count,text.length+1);
  assert.equal(line.last,text.length);
  const fault={kind:'fault',detail:{code:'SYSTEM_RUN_FAILED',details:{motionFault:{
    bodyId:'slide',quantity:'speedMps',value:50.00001,limit:50}}}};
  assert.match(describeRunEvent(fault,en).measured,/50\.00001 > 50/);
});

test('a repeated guest notice reappears after its previous row leaves the visible history',()=>{
  const {journal,serial,state}=setup();
  const ack='[LGFX] i2c write error : ack wait\n';
  state('loading');serial('uart0',ack);
  for(let i=0;i<70;i++)state(i%2?'running':'paused',i);
  assert.ok(!journal.read().some(row=>row.kind==='i2c'));
  serial('uart0',ack);
  const [line]=journal.read();
  assert.equal(line.time,69);assert.equal(line.kind,'i2c');assert.equal(line.count,1);
});

test('read-only historical filters can distinguish a new run from an explicit clear or a different project',()=>{
  const buffers={uart0:'',uart1:''};
  const runs=createConsoleRuns(buffers,{limit:6,maxRuns:2});
  const events=[];
  const off=runs.subscribe(change=>events.push(change));
  runs.select('A');
  const first=runs.begin();
  runs.append('uart0','abcdefg');
  assert.deepEqual(runs.range(first,'uart0'),{start:0,end:6,partial:true});
  assert.deepEqual(runs.range(first,'uart1'),{start:0,end:0,partial:false});
  runs.finish();runs.begin();runs.append('uart0','654321');
  assert.deepEqual(runs.range(first,'uart0'),{start:0,end:0,partial:true});
  runs.begin();
  assert.equal(runs.range(first,'uart0'),null);
  runs.clear();runs.select('B');off();runs.begin();
  assert.deepEqual(events,['project','begin','finish','begin','begin','clear','project']);
});
