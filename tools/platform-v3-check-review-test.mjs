import test from 'node:test';
import assert from 'node:assert/strict';
import {accessoryEvidence,accessorySubject} from '../web/platform/v3/accessory-evidence.js';
import {checkEvidence,recordCheck,checkSummary,reviewChecks} from '../web/platform/v3/agent/check-review.js';
import {reviewFirmware,recordFirmwareStep} from '../web/platform/v3/agent/firmware-review.js';
import {createToolDiscovery} from '../web/platform/v3/agent/tool-discovery.js';
import {publicRuntimeError} from '../web/platform/run-failure.js';

const zh=(text)=>text,en=(_,text)=>text;
const button=(fresh=true)=>({
  controllerId:'primary',productId:'m5stack-stopwatch',target:'accessory:x',model:'gpio-button-u027',pin:11,
  mode:fresh?'serial':'buffer',outcome:'passed',
  expectation:{port:'uart0',serialIncludes:'U027_READ G11=0 G10=1',fromNow:fresh},
  observed:{source:fresh?'guest-serial':'serial-buffer',port:'uart0',matched:true,guestTime:.25},
  segments:[{offset:0,sha256:'a'.repeat(64)},{offset:65536,sha256:'b'.repeat(64)}],
});
const tool=(value,stage='asserted')=>({name:'accessory_test',ok:true,stage,value});
const trial=outcome=>({name:'playground_trial_finish',ok:true,stage:'executed',
  value:{rule:{metric:'horizontalDisplacementM'},outcome,value:.5}});
const operation=(prompt='验证 UART0 输出包含 “G11=0”')=>({filesChanged:new Set(),prompt,controllerContext:{id:'primary'}});
const resultFor=async (receipt,prompt)=>{
  const op=operation(prompt);
  recordFirmwareStep(op,receipt);
  return reviewFirmware(op,{});
};

test('serial evidence distinguishes new output, historical output and a timed out expectation',()=>{
  assert.equal(accessorySubject(button(),zh),'主控 · Unit Button U027 · G11');
  assert.equal(accessorySubject(button(),en,'M5Stack StopWatch'),'M5Stack StopWatch · Unit Button U027 · G11');
  assert.equal(accessorySubject({controllerId:'chassis',target:'system:wheel-lr'},en),'chassis · system:wheel-lr');
  assert.equal(accessoryEvidence(button(),zh).source,'固件新串口输出');
  assert.equal(accessoryEvidence(button(false),en).source,'Existing serial log');
  const failed=button();
  failed.observed.matched=false;
  failed.outcome='failed';
  const detail=checkEvidence(tool(failed,'executed'),zh);
  assert.equal(detail.status,'error');
  assert.match(detail.note,/未匹配.*G11=0/);
  assert.doesNotMatch(detail.note,/已匹配/);
  assert.equal(checkEvidence(tool(button(),'executed'),zh).state,'未验证');
  assert.equal(checkEvidence(tool(null),zh).status,'interrupted');
});

test('a result with inconsistent port, provenance or time window cannot verify a new reading',async()=>{
  for(const change of [
    v=>{v.observed.port='uart1';},v=>{v.observed.source='serial-buffer';},v=>{v.observed.matched=false;},
    v=>{v.expectation.fromNow=false;},v=>{v.expectation.serialIncludes='';},
    v=>{v.observed.port=v.expectation.port='unused';},
  ]){
    const value=button();
    change(value);
    assert.equal(checkEvidence(tool(value),en).state,'Unverified');
    assert.equal(await resultFor(tool(value)),'assertion_missing');
  }
  const request='从现在起验证 UART0 输出包含 “G11=0”';
  assert.equal(await resultFor(tool(button()),request),null);
  assert.equal(await resultFor(tool(button(false)),request),'assertion_missing');
  assert.equal(await resultFor(tool(button(false))),null);
  assert.equal(await resultFor(tool(button(),'executed')),'assertion_missing');
  assert.equal(await resultFor(tool({...button(),controllerId:'chassis'})),'assertion_missing');
  assert.equal(await resultFor(tool(button()),'验证 UART0 输出包含 “G11=2”'),'assertion_missing');
  assert.equal(await resultFor(tool(button()),'验证 UART1 输出包含 “G11=0”'),'assertion_missing');
});

test('a serial observation never proves compilation and must match the complete built layout',async()=>{
  const op=operation('编译固件并验证 UART0 输出包含 “G11=0”');
  const receipt=button();
  const build={controllerId:'primary',sourceFingerprint:'fresh',device:{productId:receipt.productId},
    artifacts:receipt.segments.map((s,i)=>({...s,path:i+'.bin'}))};
  const runtime={inspect:async id=>({controllerId:id,buildState:'current',productId:receipt.productId,
    builtFingerprint:'fresh',sourceFingerprint:'fresh'})};
  recordFirmwareStep(op,tool(receipt));
  assert.equal(await reviewFirmware(op,runtime),'unverified');
  recordFirmwareStep(op,{name:'firmware_build',stage:'executed',ok:true,value:build});
  assert.equal(await reviewFirmware(op,runtime),null);
  for(const modify of [
    v=>{v.segments.pop();},v=>{v.segments[0].sha256='c'.repeat(64);},
    v=>{v.segments[1].offset++;},v=>{v.productId='other';},
  ]){
    const mismatch=button();
    modify(mismatch);
    recordFirmwareStep(op,tool(mismatch));
    assert.equal(await reviewFirmware(op,runtime),'assertion_failed');
  }
  recordFirmwareStep(op,{name:'run_assert_serial',ok:false,attempt:{controllerId:'primary',port:'uart0',includes:'G11=0'}});
  recordFirmwareStep(op,tool(receipt));
  assert.equal(await reviewFirmware(op,runtime),'assertion_failed');
});

test('a range shows the measured value separately from its bounds and no missing sample passes',()=>{
  const range={controllerId:'chassis',target:'system:wheel-lr',mode:'range',outcome:'passed',
    expectation:{metric:'supplyVoltageV',unit:'V',min:11.5,max:12.5},
    observed:{source:'drive-state',value:12,guestTime:1.75}};
  const pass=checkEvidence(tool(range),en);
  assert.match(pass.note,/chassis.*wheel-lr.*12 V.*11\.5.*12\.5/);
  assert.equal(pass.status,'complete');
  for(const value of [null,undefined,NaN,Infinity,11,13,'12']){
    assert.equal(accessoryEvidence({...range,observed:{...range.observed,value}},zh).outcome,'unverified');
  }
  range.expectation.max=11.8;
  range.outcome='failed';
  assert.equal(checkEvidence(tool(range,'executed'),zh).status,'error');
});

test('tool dispatch, ungraded, failed and successful measurements are counted separately',()=>{
  const op={};
  const record=result=>recordCheck(op,result,checkEvidence(result,en));
  record({ok:true,name:'accessory_test_targets',value:[]});
  assert.equal(checkSummary(op.checks,zh),undefined);
  record(trial('recorded'));
  assert.deepEqual(checkSummary(op.checks,en),{warning:false,label:'Workbench checks · 1 recorded without grading'});
  record(trial('failed'));
  record(trial('insufficient'));
  record(trial('interrupted'));
  record(trial('passed'));
  record({...tool(button()),ok:false});
  record(tool(button(),'executed'));
  record(tool({...button(),outcome:'failed',observed:{...button().observed,matched:false}},'executed'));
  record(tool(button()));
  assert.deepEqual(op.checks,{passed:2,failed:2,recorded:1,unverified:4});
  assert.equal(checkSummary(op.checks,zh).warning,true);
  assert.match(checkSummary(op.checks,zh).label,/未通过 2 项.*未验证 4 项.*仅记录 1 项/);
});

test('a claimed external press needs a matching stimulus and fresh output in this task',()=>{
  const prompt='按下外接按钮，测试配件是否上报 G11=0。';
  const op=operation(prompt),claim='按钮测试通过。';
  const record=value=>{
    const event=tool(value);
    recordCheck(op,event,checkEvidence(event,en));
  };
  const input={type:'accessory-button',pressed:true,accessoryId:'x'};
  assert.equal(reviewChecks(operation('如何查看之前的配件测试？'),claim,en),undefined);
  assert.equal(reviewChecks(op,'没有测试。',en),undefined);
  assert.equal(reviewChecks(op,claim,zh).warning,true);
  record({...button(false),input});
  record(button());
  record({...button(),input:{...input,accessoryId:'y'}});
  assert.equal(reviewChecks(op,claim,zh).warning,true);
  record({...button(),input});
  assert.equal(reviewChecks(op,claim,zh).warning,false);
  assert.equal(reviewChecks(operation('Press the external button'),'Button test passed.',en).warning,true);
});

test('natural accessory prompts offer testing before generic field trial options take all slots',()=>{
  const catalog=['playground_trial_read','playground_trial_start','playground_trial_finish','playground_reset_start',
    'playground_status','playground_configure','run_start','run_pause','accessory_test','accessory_test_targets','run_read',
    'controller_list'].map(name=>({name}));
  for(const prompt of ['按下外接按钮，测试配件是否上报 G11=0。','测试配件','测试一下当前外设','Test the accessory']){
    const names=createToolDiscovery(catalog,{prompt}).providerRequest({}).tools.map(t=>t.name);
    assert.ok(names.includes('accessory_test_targets')&&names.includes('accessory_test'),prompt);
  }
});

test('local file errors preserve a safe cause and next step without file names or serial content',()=>{
  for(const code of ['LOCAL_FILES_MISSING','AMBIGUOUS_BUILD_FILE','BUILD_CONFIG_REQUIRED']){
    const result=publicRuntimeError({code,message:'PRIVATE',details:{path:'PRIVATE',serial:'PRIVATE',url:'PRIVATE'}});
    assert.equal(result.code,code);
    assert.match(result.message,/folder|flasher_args/);
    assert.doesNotMatch(JSON.stringify(result),/PRIVATE/);
    assert.deepEqual(result.details,{});
  }
});
