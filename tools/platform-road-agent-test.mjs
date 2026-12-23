import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {createCommandRegistry} from '../web/platform/v3/commands.js';
import {registerWorkbenchTools} from '../web/platform/v3/project-tools.js';
import {createAgentSession} from '../web/platform/v3/agent/session.js';
import {taskFocus,createToolDiscovery} from '../web/platform/v3/agent/tool-discovery.js';
import {taskInstructions} from '../web/platform/v3/agent/task-instructions.js';
import {recordCheck,reviewChecks} from '../web/platform/v3/agent/check-review.js';
import {workbenchUsageOptions} from '../web/platform/v3/agent/usage.js';
import {roadScenarioIds as cases} from '../web/platform/v3/examples/stackoma-v6/road-run-ids.js';

const wasmBytes=await readFile(new URL('../web/platform/v3/agent/wasm/aiesp_agent_wasm_bg.wasm',import.meta.url));
const routes=['road-series',...cases,'circle-lap','hairpin-turn'];
const moreRoads={'straight-lane':'直道保持','pedestrian-crosswalk':'斑马线让行','bridge-deck':'高架桥面','tunnel-entry':'穿越隧道'};
const run='playground_lap_run',status='playground_lap_status',stop='playground_lap_stop';
const configure='playground_configure',view='playground_view';
const changes=[run,stop,configure,'run_start','run_restart','run_send_serial','project_save','project_download_zip','project_write_file'];
const definitions=[...changes,status,view,'playground_status','playground_trial_read','playground_course'].map(name=>({
  name,description:name,inputSchema:{type:'object'},mutates:changes.includes(name)&&!['project_save','project_download_zip'].includes(name),
}));
const tr=zh=>zh;

test('rotating the view, model or joint never requests a road trip',()=>{
  for(const prompt of ['启动车轮让它转一圈','让 Stackoma 运行一次，原地转一圈','试试让观察相机绕车转一圈',
    '让小车的左前轮转 1 圈','启动一下，让 axle 转一圈','试试让舵机转一圈','把 Stackoma 模型旋转一圈',
    '让车轮转动一圈','让镜头绕着 Stackoma 转一圈','启动后让 Stackoma 的头部转一圈',
    '启动后让小车的雷达转一圈','把 Stackoma 转一圈','将小车转一圈','试试让机械臂的关节转一圈']){
    const focus=taskFocus(prompt);
    assert(!focus.lap&&!focus.driveRequested,prompt);
    assert(!createToolDiscovery(definitions,{prompt}).snapshot().enabledNames.includes(run),prompt);
  }
  for(const prompt of ['转一圈','让 Stackoma 转一圈吗？','转一圈是什么意思','只预览小车转一圈的路线',
    '让小车在试验场里不要转一圈，先试试相机','不要让小车在场地转一圈','上次让小车转一圈的结果',
    '假如让 Stackoma 转一圈，报告每段是否通过','只读，检查小车转一圈的条件','我说的让 Stackoma 转一圈是指道路联测']){
    const f=taskFocus(prompt);
    assert(!f.driveRequested&&!f.stopOnly&&!f.setupOnly,prompt);
  }
});

test('explicit drives bind one route in both languages, including both named practice areas',()=>{
  const prompts={
    'road-series':['让 Stackoma 跑一圈','让小车在原来的场地跑一圈，完成多个 case',
      '让 Stackoma 转一圈','让小车在试验场转一圈，按顺序报告每段是否通过和停车证据。',
      '让小车在场地里走一圈','让车辆转一圈','在中国道路综合试验场转 1 圈','执行全系列道路测试','执行道路联测','跑完整套道路测试',
      'Drive one lap with Stackoma.','Run the road tests and report the results.','Run road-series',
      '让 Stackoma 跑一圈，按顺序报告每段是否通过和停车证据。','跑一圈，然后按次序列出每段是否通过。',
      '跑一圈，检查是否通过。','跑一圈试试，汇报每个 case 的用时','跑一圈，告诉我用了多少秒',
      '让 Stackoma 跑 '+cases.length+' 个 case','Run all '+cases.length+' road tests',
      ...(cases.length>1?['跑一圈，包含'+cases.join('、')]:[]),'Run the road tests and report how long each took.'],
    'straight-lane':['跑个直道','测试直道保持','试试直线保持','Run straight-lane','Drive straight','Run the straight lane keeping test'],
    'pedestrian-crosswalk':['跑斑马线','测试斑马线让行','试试人行横道','跑一遍行人过街','Run pedestrian-crosswalk',
      'Try the zebra crossing','Run the pedestrian crossing test','Test crosswalk yielding'],
    'bridge-deck':['跑高架桥面','试试桥面通行','测试过桥','Run bridge-deck','Drive across the bridge','Cross the bridge'],
    'tunnel-entry':['跑个隧道','测试穿越隧道','试试进入隧道','Run tunnel-entry','Drive through the tunnel','Go through a tunnel'],
    hairpin:['跑个发卡弯','让小车去山地发卡弯转一圈','带小车跑一次山路发夹弯','试试盘山公路发卡弯','Drive the mountain hairpin','Run a hairpin turn'],
    's-bend':['跑一下连续 S 弯','让车试跑 S 形弯','Run an S-bend','Drive the S curve'],
    'double-lane-change':['跑一次麋鹿测试','测试双移线','Run double-lane-change','Try the moose test','Run the double lane change test'],
    'grade-control':['测试坡道起步','运行上下坡测试','请运行坡道起步并逐项核对是否溜车','Run grade-control','Try the hill start'],
    'lead-braking':['跑一遍前车急刹','测试前车紧急制动','Run the lead vehicle braking test','Run lead-braking',
      '跑一次紧急制动','测试紧急制动','执行紧急制动测试','来个紧急刹车测试','试试紧急制动','Run emergency braking','Try an emergency braking test'],
    'circle-lap':['跑一次定圆','让车绕圈后停车','Drive one lap in a circle','Run circle-lap'],
    'hairpin-turn':['跑一个平地发卡弯','来个平地发夹弯','Drive a flat hairpin','Run hairpin-turn'],
  };
  for(const [id,values] of Object.entries(prompts))for(const prompt of values){
    const focus=taskFocus(prompt),d=createToolDiscovery(definitions,{prompt});
    assert.equal(focus.routeId,id,prompt);
    if(!routes.includes(id)){
      assert(!focus.driveRequested&&focus.readOnly&&focus.unavailable,prompt);
      assert(!d.snapshot().enabledNames.includes(run),prompt);
      continue;
    }
    assert.equal(focus.driveRequested,true,prompt);
    assert(d.snapshot().enabledNames.includes(run),prompt);
    assert(taskInstructions(prompt,d,false).includes(JSON.stringify({scenarioId:id})),prompt);
  }
  assert(taskInstructions('Stackoma 跑一圈',null,false).includes(cases.join(', ')));
  assert(!taskFocus('Stackoma 跑 '+(cases.length+1)+' 个 case').driveRequested);
});

test('new scene names, setup, previews, logs and neighbouring map entries never imply a drive',()=>{
  for(const [id,name] of Object.entries(moreRoads)){
    for(const prompt of [name,id,'只预览'+name+'，先别发车。','能不能跑'+name+'？','解释一下怎么跑'+name,
      '先别跑'+name,'看看跑'+name+'的日志','Preview '+id,'Do not run '+id,'Check the previous '+id+' run logs']){
      const f=taskFocus(prompt);
      assert.equal(f.routeId,id,prompt);
      assert(!f.driveRequested&&!f.stopOnly&&!f.setupOnly,prompt);
    }
    for(const prompt of ['只把起点设在'+name,'切到'+name+'，先不发车','Set the start to '+id+'. Do not drive.']){
      const f=taskFocus(prompt);
      assert(f.setupOnly&&!f.driveRequested&&!f.stopOnly,prompt);
      assert.equal(f.startId,id,prompt);
    }
  }
  for(const prompt of ['跑桥下通道','跑一圈，走高架桥下','跑桥面下方','跑跨海桥面','跑个行人遮挡','跑斑马线鬼探头',
    '跑一圈，测试墙角遮挡行人','测试隧道内行驶','跑穿山隧道入口','跑隧道出口','跑个弯曲隧道','跑隧道定位丢失',
    'Drive one lap under the bridge','Run the bridge underpass','Run the occluded pedestrian crossing',
    'Run the mountain tunnel entry','Try the curved tunnel','Run the tunnel exit test','Run a lap with GNSS loss in the tunnel']){
    const f=taskFocus(prompt);
    assert(!f.driveRequested&&!f.setupOnly&&!f.stopOnly&&f.readOnly,prompt);
  }
});

test('queries, explanations, planning, negative language and quoted actions are never drive authorizations',()=>{
  for(const prompt of [
    'Stackoma 能跑一圈吗？','只问跑一圈需要什么条件','解释一下 Stackoma 跑一圈会做什么','查一下 S 弯跑过没有',
    '告诉我怎么跑坡道起步','展示上次跑一圈的成绩','上次跑发卡弯的结果','前车急刹的停车距离是多少',
    '跑一圈是什么意思','跑一圈是几个 case','只想了解跑一圈有什么作用','跑一圈的测试报告','先别让小车跑一圈','让小车跑一圈，保留原配置，先别发车','“跑个发卡弯”',
    '只预览发卡弯，不要改起点','帮我看一下小车跑一圈的路线','跑一次山路发夹弯对向会车','跑个平地发卡弯和 S 弯',
    'Give an example of how to run a lap.','Do not run the road tests.','Can you drive through the hairpin?',
    'Where does the hill start test run?','What was the time on the last lap?','Check the road series progress',
    'Preview the lead braking test only.','Show me the double-lane-change test results.','Read only: run a lap',
    '让 Stackoma 跑一圈，按顺序报告每段是否通过，先别发车。','只读：跑一圈，逐项报告是否通过。','能否跑一圈，逐段报告是否通过？',
    '如果跑一圈，按顺序报告每段是否通过','假设让 Stackoma 跑一圈，按顺序报告每段是否通过。',
    '展示上次跑一圈的结果，依次报告是否通过。','只预览跑一圈的路线，按顺序列出每段用时',
    '不要执行紧急制动测试','不要急刹车','先让小车跑一圈，立即紧急制动','紧急制动，跑一圈','行驶时怎么紧急刹车？','行驶中紧急制动','运行紧急制动的单元测试','测试紧急制动脚本的语法','测试紧急制动的代码',
    '跑 S 弯并测试紧急制动','能否测试紧急制动？','先别发车，试试紧急制动','“跑一次紧急制动”',
    'Run the emergency braking unit test','If I run the road tests, report whether they passed.',
    'Do not run emergency braking','Emergency stop test results','Explain how to run an emergency braking test.',
    '给小车写一段跑一圈的代码','Write code to run a lap.',
  ]){
    const f=taskFocus(prompt);
    assert(!f.driveRequested&&!f.stopOnly&&!f.setupOnly,prompt);
  }
  for(const text of ['请跑多个 case','跑全套测试','Run the unit test suite','Add a circle to the model'])
    assert(!taskFocus(text).lap,text);
  assert(taskFocus('给小车写一段跑一圈的代码').source);
  for(const prompt of ['停止道路联测','立即停车','Stackoma，停下','紧急制动','立即执行紧急制动','立即急刹车！','紧急刹车','Emergency stop now!','Stop the road tests','Cancel the current lap']){
    const f=taskFocus(prompt);
    assert(f.stopOnly&&!f.driveRequested,prompt);
  }
});

test('emergency braking preview, stop and run offer mutually exclusive controls',async t=>{
  for(const [prompt,expected] of [['只预览紧急制动，别发车',view],['Preview emergency braking only',view],
    ['立即执行紧急制动',stop],['Emergency stop now',stop],['测试紧急制动',run],['Run emergency braking',run]]){
    if(expected!==stop)assert.equal(taskFocus(prompt).routeId,'lead-braking',prompt);
    for(const discover of [true,false]){
      const f=harness(t,[],{discover});
      const result=await (await f.open()).run(prompt);
      const allowed=result.checkpoint.config.tools.map(tool=>tool.name);
      assert.deepEqual([view,run,stop].filter(name=>allowed.includes(name)),[expected],prompt);
      assert.deepEqual([view,run,stop].filter(name=>f.requests[0].tools.includes(name)),[expected],prompt);
    }
  }
});

test('the command schema follows the configured tests and checks recording before starting',async t=>{
  const registry=createCommandRegistry({getContext:()=>({projectId:'bench',revision:1,epoch:2}),
    getCapabilities:()=>['workbench','multicontroller']});
  let armed=false,recording=true;
  const controller={get:()=>({controllers:{targets:[{id:'primary'},{id:'chassis'}]}})};
  const lap={status:scenarioId=>({stage:'idle',available:true,canStart:true,plannedOnStart:{scenarioId}}),
    run:()=>{armed=true;throw Error('unexpected drive');}};
  const unbind=registerWorkbenchTools({registry,controller,api:{},getPlayground:()=>({lap}),timeline:{read:()=>({recording})},
    firmware:{describe:()=>({selection:{type:'import'},localFirmware:true})}});
  t.after(()=>{unbind();registry.close();});
  for(const name of [run,status]){
    const tool=registry.list().find(t=>t.name===name);
    assert.deepEqual(tool.inputSchema.properties.scenarioId.enum,routes);
    for(const scenarioId of ['mountain-hairpin-meeting','underpass','occluded-pedestrian','tunnel-exit',
      ...Object.keys(moreRoads).filter(id=>!cases.includes(id)),'unknown','all',null]){
      assert.equal((await registry.execute(name,{scenarioId})).error?.code,'INVALID_ARGUMENTS');
    }
  }
  assert.equal((await registry.execute(run,{})).error?.code,'INVALID_ARGUMENTS');
  for(const scenarioId of routes){
    const s=await registry.execute(status,{scenarioId});
    assert(s.ok&&!s.value.canStart&&s.value.block==='timeline-recording');
    assert.equal((await registry.execute(run,{scenarioId})).error?.code,'LAP_RECORDING');
  }
  recording=false;
  const {value}=await registry.execute(status,{scenarioId:'road-series'});
  assert(value.canStart&&!value.firmware.requiresCompilation);
  assert.equal(armed,false);
});

test('observer FOV accepts degrees from 15 through 110 and forwards only valid values',async t=>{
  const registry=createCommandRegistry({getContext:()=>({projectId:'fov',revision:1,epoch:0}),getCapabilities:()=>['workbench']});
  const calls=[];
  const unbind=registerWorkbenchTools({registry,api:{},firmware:{},getPlayground:()=>({viewCourse:args=>calls.push(args)})});
  t.after(()=>{unbind();registry.close();});
  for(const observerFovDeg of [14.99,110.01,'60',null,false]){
    assert.equal((await registry.execute(view,{observerFovDeg})).error?.code,'INVALID_ARGUMENTS');
  }
  const valid=[{observerFovDeg:15},{scenarioId:'hairpin',observerFovDeg:67.5},{observerFovDeg:110}];
  for(const args of valid)assert((await registry.execute(view,args)).ok);
  assert.deepEqual(calls,valid);
});

// Exercise the shipped WASM task core. The fixture records which calls reach
// the host. Its synthetic interruptions deliberately never count as a pass.
function harness(t,steps,{discover=true,execute}={}){
  const calls=[],requests=[],receipts=[];
  const getContext=()=>({projectId:'drive-guard',revision:1,epoch:2});
  const registry={list:()=>definitions,execute:async(name,args,options)=>{
    calls.push([name,args]);
    const value=execute?await execute(name,args,options):{stage:'interrupted',scenarioId:args.scenarioId,passed:false};
    return {name,requestId:options.requestId,context:getContext(),ok:true,stage:'executed',value};
  }};
  const provider={complete:async({tools,turn,messages})=>{
    requests.push({tools:tools.map(t=>t.name),system:messages[0].content});
    const step=steps[turn-1];
    if(!step)return {text:'Done.'};
    const [name,args,inputTokens=20]=step;
    return {toolCalls:[{id:'step-'+turn,name,arguments:args}],inputTokens,outputTokens:10};
  }};
  async function open(){
    const session=await createAgentSession({registry,getContext,provider,wasmBytes,toolDiscovery:discover,
      onEvent:event=>{if(event.type==='tool_result')receipts.push(event.result);}});
    t.after(()=>session.dispose());
    return session;
  }
  return {open,calls,requests,receipts};
}

test('read-only tasks scope status and exclude writes from all searches and direct sessions',async t=>{
  for(const [prompt,id] of [['跑一圈需要什么条件？','road-series'],['查上次山地发卡弯成绩','hairpin'],
    ['Explain how to run a hill start.','grade-control'],['查看前车急刹的试跑结果','lead-braking']]){
    for(const discover of [true,false]){
      const steps=discover?[['tool_search',{names:changes}],[status,{}]]:[[status,{}]];
      const f=harness(t,steps,{discover}),session=await f.open();
      const result=await session.run(prompt);
      assert.equal(result.status,'completed',prompt);
      assert.deepEqual(f.calls,[[status,{scenarioId:id}]],prompt);
      assert(f.requests.every(r=>!r.tools.some(name=>changes.includes(name))),prompt);
      assert(!result.checkpoint.config.tools.some(t=>changes.includes(t.name)),prompt);
    }
  }
});

test('individual drives bind to the configured route and inactive or lookalike names offer no writes',async t=>{
  for(const [scenarioId,name] of Object.entries(moreRoads)){
    const enabled=cases.includes(scenarioId),args={scenarioId};
    const steps=enabled?[[status,{}],[run,{scenarioId:'road-series'}],[run,args],[run,args]]:[['tool_search',{names:changes}]];
    const f=harness(t,steps),session=await f.open(),prompt='跑个'+name;
    assert.equal((await session.run(prompt)).status,'completed',prompt);
    assert.deepEqual(f.calls,enabled?[[status,args],[run,args]]:[],prompt);
    assert(f.requests.every(r=>!r.tools.some(n=>changes.includes(n)&&(!enabled||n!==run))),prompt);
    if(enabled)assert.deepEqual(f.receipts.filter(r=>!r.ok).map(r=>r.error.code),['DRIVE_NOT_REQUESTED','DRIVE_NOT_REQUESTED']);
  }
  for(const prompt of ['在高架桥下跑一圈','Run the occluded pedestrian crossing test']){
    for(const discover of [true,false]){
      const f=harness(t,discover?[['tool_search',{names:changes}]]:[],{discover}),session=await f.open();
      assert.equal((await session.run(prompt)).status,'completed',prompt);
      assert.deepEqual(f.calls,[],prompt);
      assert(f.requests.every(r=>!r.tools.some(n=>changes.includes(n))),prompt);
    }
  }
});

test('a preview cannot move the vehicle and a setup applies one requested ground start only',async t=>{
  const area=scenarioId=>({id:'ground',scenarioId,keepConditions:true});
  for(const [prompt,id] of [['只在山地发卡弯设起点，别启动','hairpin'],['把起点设在 S 弯','s-bend'],
    ['仅设起点为道路联测',cases[0]],['Set the start for the lead braking test. Do not drive.','lead-braking']]){
    const f=harness(t,[['tool_search',{names:changes}],[configure,area('hairpin-turn')],
      [configure,{...area(id),vehicleScale:30}],[configure,area(id)],[configure,area(id)]]);
    const session=await f.open(),result=await session.run(prompt);
    assert.equal(result.status,'completed',prompt);
    assert.deepEqual(f.calls,[[configure,area(id)]],prompt);
    assert.deepEqual(f.receipts.filter(r=>!r.ok).map(r=>r.error.code),['WRONG_START_AREA','WRONG_START_AREA','START_ALREADY_SET']);
    assert(f.requests.every(r=>!r.tools.some(name=>name!==configure&&changes.includes(name))),prompt);
  }
  const locked=harness(t,[[configure,{id:'ground',scenarioId:'hairpin',conditionSet:'rain'}],[configure,area('hairpin')]]);
  assert.equal((await (await locked.open()).run('只设置山地发卡弯起点，保持当前天气。')).status,'completed');
  assert.deepEqual(locked.calls,[[configure,area('hairpin')]]);
  const f=harness(t,[[view,{scenarioId:'hairpin-turn'}],[view,{scenarioId:'hairpin'}],['tool_search',{names:changes}]]);
  const session=await f.open();
  assert.equal((await session.run('只预览发卡弯，别移动车辆')).status,'completed');
  assert.deepEqual(f.calls,[[view,{scenarioId:'hairpin'}]]);
  assert(f.requests.every(r=>!r.tools.some(name=>changes.includes(name))));
});

test('a series request allows one matching drive, never a retry after interruption or a budget pause',async t=>{
  const args={scenarioId:'road-series'};
  const f=harness(t,[[status,{}],[run,{}],[run,{scenarioId:'circle-lap'}],[run,args],[run,args,16200],[run,{scenarioId:'hairpin'}]]);
  const first=await f.open();
  const paused=await first.run('让 Stackoma 跑一圈，按顺序报告每段是否通过和停车证据。',workbenchUsageOptions({pauseEveryTokens:16000}));
  assert.equal(paused.status,'paused');
  first.dispose();
  const next=await f.open();
  assert.equal((await next.resume(paused.checkpoint)).status,'completed');
  assert.deepEqual(f.calls,[[status,args],[run,args]]);
  assert.deepEqual(f.receipts.filter(r=>!r.ok).map(r=>r.error.code),Array(4).fill('DRIVE_NOT_REQUESTED'));
  assert(f.requests.every(r=>!r.tools.some(name=>name!==run&&changes.includes(name))));
});

test('explicit stop only interrupts once and checks the active drive without choosing a different route',async t=>{
  const f=harness(t,[[stop,{scope:'lap'}],[stop,{scope:'lap'}],[status,{}]]);
  const session=await f.open();
  assert.equal((await session.run('立即紧急制动！')).status,'completed');
  assert.deepEqual(f.calls,[[stop,{scope:'lap'}],[status,{}]]);
  assert(f.requests.every(r=>!r.tools.some(name=>name!==stop&&changes.includes(name))));
});

test('a model claim, an incomplete series or a previous pass cannot verify this drive',()=>{
  const value={scenarioId:'circle-lap',stage:'passed',passed:true,stopped:true,wheelStopConfirmed:true,
    lapTimeS:33,lapDistanceM:38,fromStartM:.15,simulationPaused:true};
  const op={prompt:'Stackoma 跑一圈'},record=(name,v)=>recordCheck(op,{name,value:v,ok:true,stage:'executed'});
  const check=()=>reviewChecks(op,'测试全部通过。',tr);
  assert(check().warning);
  record(run,value);
  assert(check().warning);
  record(run,{...value,scenarioId:'road-series',results:[value]});
  assert(check().warning);
  op.prompt='跑一次定圆';delete op.verifiedDrive;
  record(status,value);
  assert(check().warning);
  record(run,value);
  assert(!check()?.warning);
  for(const claim of ['道路联测全部通过。','九项全部通过。','8/8 passed.','All seven road tests passed.','6 项测试通过。']){
    assert(reviewChecks(op,claim,tr).warning,claim);
  }
  const stopping={prompt:'停车'};
  recordCheck(stopping,{name:stop,ok:true,stage:'executed',value:{requested:true}});
  assert(reviewChecks(stopping,'已停稳。',tr).warning);
  recordCheck(stopping,{name:stop,ok:true,stage:'executed',value:{requested:true,stopped:true,wheelStopConfirmed:true,simulationPaused:true}});
  assert(!reviewChecks(stopping,'已停稳。',tr)?.warning);
});

test('a reported firmware block survives resume and cannot be worked around by starting or replacing the project',async t=>{
  const args={scenarioId:'road-series'};
  const f=harness(t,[[status,{}],[run,args,16200],['tool_search',{names:changes}]],{execute:()=>({
    stage:'idle',available:false,block:'old-firmware',canStart:false,plannedOnStart:args,
  })});
  const first=await f.open();
  const paused=await first.run('跑一圈',workbenchUsageOptions({pauseEveryTokens:16000}));
  assert.equal(paused.status,'paused');
  first.dispose();
  const next=await f.open();
  assert.equal((await next.resume(paused.checkpoint)).status,'completed');
  assert.deepEqual(f.calls,[[status,args]]);
  assert.match(f.receipts[1].error.message,/canStart=false/);
  assert(f.requests.every(r=>!r.tools.some(name=>name!==run&&changes.includes(name))));
});
