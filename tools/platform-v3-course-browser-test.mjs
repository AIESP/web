import assert from 'node:assert/strict';
import test from 'node:test';
import {roadScenarioIds,roadScales} from '../web/platform/v3/examples/stackoma-v6/road-run-ids.js';
import {readFile} from 'node:fs/promises';
import {playgroundPreset,normalizePlayground,plannedPlayground,conditionSetNames,PLAYGROUND_IDS}
  from '../web/platform/v3/playground/presets.js';
import {matchingCourseTests,courseScenarios,listCourseScenarios,resolveCourseScenario}
  from '../web/platform/v3/playground/scenario-catalog.js';
import {courseMap} from '../web/platform/v3/playground/course-map.js';
import {placeAreaButtons} from '../web/platform/v3/playground/course-browser.js';
import {plannedCourseChanges} from '../web/platform/v3/playground/course-ui.js';
import {vehicleReadouts} from '../web/platform/v3/playground/trial-readouts.js';
import {createCourseTrials,trialSample} from '../web/platform/v3/playground/trial.js';
import {applyProjectChanges,importProject,exportProject,createProject} from '../web/platform/v3/project.js';
import {courseEvidence} from '../web/platform/v3/playground/course-evidence.js';
import {createAgentSession,courseSearchPage} from '../web/platform/v3/agent/session.js';
import {createCommandRegistry} from '../web/platform/v3/commands.js';
import {taskFocus,createToolDiscovery} from '../web/platform/v3/agent/tool-discovery.js';

const ground=playgroundPreset('ground'),id='ground';
const light='signalised-junction',cross='unsignalised-junction';
const english=(_,en)=>en;

test('the public search and the card browser find the same tests, including local aliases and the correct zones',()=>{
  for(const query of ['无信号路口','无红绿灯 交叉口','unsignalized intersection','ＵＮＳＩＧＮＡＬＩＳＥＤ＿ＪＵＮＣＴＩＯＮ']){
    const rows=matchingCourseTests(ground,{query});
    assert.deepEqual(rows.map(row=>row.id),[cross],query);
    assert.equal(listCourseScenarios({preset:ground,query,limit:1}).scenarios[0].id,cross);
  }
  assert.equal(matchingCourseTests(ground,{query:'路口 停车'})[0].id,light);
  assert.equal(matchingCourseTests(ground,{query:'信号相位',zoneId:'local-junction'}).length,0);
  assert.throws(()=>listCourseScenarios({preset:ground,zoneId:'harbor'}),{code:'INVALID_PLAYGROUND_SCENARIO'});
  assert.throws(()=>listCourseScenarios({preset:ground,query:'a'.repeat(241)}),{code:'INVALID_PLAYGROUND_SCENARIO'});
  for(const name of PLAYGROUND_IDS){
    const preset=playgroundPreset(name);
    const expected=courseScenarios(preset);
    assert.deepEqual(matchingCourseTests(preset).map(item=>item.id),expected.map(item=>item.id));
    for(const {id:zoneId} of preset.zones){
      const ids=expected.filter(entry=>entry.zoneId===zoneId).map(entry=>entry.id);
      assert.ok(ids.length>0,zoneId);
      const result=listCourseScenarios({preset,zoneId,limit:60});
      assert.deepEqual(result.scenarios.map(entry=>entry.id),ids);
    }
  }
});

test('all area numbers have separate touch targets and retain exact projected coordinates',()=>{
  for(const name of PLAYGROUND_IDS)for(const [width,height] of [[252,224],[302,226],[469,306],[548,340]]){
    const map=courseMap(playgroundPreset(name),{width,height,padding:21});
    const pins=placeAreaButtons(map);
    assert.deepEqual(pins.map(({id,x,y})=>({id,x,y})),map.zones);
    assert.equal(pins.length,playgroundPreset(name).zones.length);
    pins.forEach(({cx,cy},index)=>{
      assert.ok(cx>=14&&width-cx>=14&&cy>=14&&height-cy>=14);
      for(const other of pins.slice(index+1))assert.ok(Math.hypot(cx-other.cx,cy-other.cy)>=31.999);
    });
  }
});

test('tool and UI share condition baselines, preserve mounted equipment and retain no preview on reopening',()=>{
  const project=createProject();
  const current=normalizePlayground({id,scenarioId:light,vehicleScale:7,
    sensors:[{id:'bumper',name:'Bumper camera',type:'camera',mount:{type:'vehicle'}}]});
  const rain=plannedPlayground(current,{id,conditionSet:'rain'});
  assert.equal(rain.parameters.visibilityM,45);
  assert.equal(rain.lights.find(l=>l.type==='sun').enabled,false);
  const saved=applyProjectChanges(project,[{type:'set',field:'workspace',value:{playground:rain}}]).project;
  const original=exportProject(saved);
  const delta=plannedCourseChanges(saved.workspace.playground,cross,english);
  assert.ok(delta.includes('Sun on')&&delta.some(row=>row.includes('45 → 1200')));
  assert.equal(exportProject(saved),original);
  const apply=plannedPlayground(rain,{id,scenarioId:cross});
  assert.deepEqual(apply,{...current,scenarioId:cross});
  const keep=plannedPlayground(rain,{id,scenarioId:cross,keepConditions:true});
  assert.deepEqual(keep,{...rain,scenarioId:cross});
  const value=applyProjectChanges(saved,[{type:'set',field:'workspace',value:{playground:keep}}]).project;
  assert.deepEqual(importProject(exportProject(value)).workspace.playground,keep);
  assert.deepEqual(importProject(original).workspace.playground,rain);
  assert.equal(plannedPlayground(keep,{id:'none'}),null);
  for(const changes of [{id,conditionSet:'turbid'},{id,conditionSet:'snow',lights:[]},
    {id,keepConditions:true,conditionSet:'rain'},{id,parameters:{},keepConditions:true},
    {id:'water',keepConditions:true},{id:'none',conditionSet:'clear'}]){
    assert.throws(()=>plannedPlayground(rain,changes),{code:'INVALID_PLAYGROUND'});
  }
});

test('all nine presets are reusable and independent of the catalogue returned to the caller',()=>{
  for(const name of PLAYGROUND_IDS){
    const base=normalizePlayground({id:name});
    const choices=conditionSetNames(name);
    assert.equal(choices.length,3);
    for(const choice of choices){
      const next=plannedPlayground(base,{id:name,conditionSet:choice.id});
      assert.deepEqual(next.parameters,{...base.parameters,...choice.parameters});
      assert.deepEqual(plannedPlayground(next,{id:name,conditionSet:choice.id}),next);
      choice.parameters.visibilityM=0;
      assert.deepEqual(plannedPlayground(base,{id:name,conditionSet:choice.id}),next);
    }
  }
});

test('pre-recording dashboard uses horizontal offset from the applied start and native sensor values',()=>{
  const start=resolveCourseScenario(cross,ground).spawn.positionM;
  const ctx={controllerId:'chassis',bodyId:'chassis',courseStartM:start,vehicleScale:10};
  const trials=createCourseTrials();
  assert.equal(vehicleReadouts(ctx,trials.sample()),null);
  const body={positionM:[start[0]/10+.3,1,start[2]/10+.4],linearVelocityMps:[.3,0,.4],rotation:[0,0,0,1]};
  trials.ingest(trialSample({timeS:1.25,body}));
  const reading=vehicleReadouts(ctx,trials.sample());
  assert.ok(Math.abs(reading.courseHorizontalOffsetM-5)<1e-9);
  assert.equal(reading.speedMps,.5);
  assert.equal(reading.coursePositionM[1],10);
  assert.equal(reading.voltageV,null);
  assert.equal(reading.tiltDeg,0);
  assert.equal(reading.headingDeg,0);
  assert.equal(vehicleReadouts(ctx,{...trials.sample(),headingXZ:[1,0]}).headingDeg,90);
  assert.equal(vehicleReadouts(ctx,{...trials.sample(),headingXZ:[0,1]}).headingDeg,180);
  assert.equal(vehicleReadouts(ctx,{...trials.sample(),headingXZ:[-1,0]}).headingDeg,270);
  assert.equal(vehicleReadouts(ctx,{...trials.sample(),headingXZ:[0,0]}).headingDeg,null);
  assert.equal(vehicleReadouts(ctx,{...trials.sample(),headingXZ:null}).headingDeg,null);
  assert.equal(vehicleReadouts({...ctx,controllerId:null},trials.sample()),null);
  assert.equal(vehicleReadouts({...ctx,courseStartM:null},trials.sample()).courseHorizontalOffsetM,null);
  const copy=trials.sample();copy.positionM[0]=0;
  assert.notEqual(trials.sample().positionM[0],0);
  trials.invalidate('runtime');
  assert.equal(vehicleReadouts(ctx,trials.sample()),null);
});

test('a preview-only junction request keeps the Rust agent away from writes, driving and unrelated lap tools',async()=>{
  const prompt='只预览无信号路口的停车位置，不改起点';
  assert.equal(taskFocus(prompt).lap,false);
  assert.equal(taskFocus(prompt).readOnly,true);
  for(const request of ['只看一下定圆区','我只想看看水下场景','仅预览无信号路口','only preview the junction'])
    assert.equal(taskFocus(request).previewOnly,true,request);
  assert.equal(taskFocus('定圆绕圈后停车').lap,true);
  assert.equal(taskFocus('停车').lap,true);
  assert.equal(taskFocus('打开地图选停车场').lap,false);
  const getContext=()=>({projectId:'preview-only',revision:1,epoch:0});
  const registry=createCommandRegistry({getContext}),actions=[],requests=[];
  for(const name of ['playground_view','playground_course','playground_status','playground_configure','playground_lap_run','run_start']){
    const mutates=['playground_lap_run','run_start','playground_configure'].includes(name);
    registry.register({name,description:name,mutates},()=>{actions.push(name);return {verified:true};});
  }
  const search=createToolDiscovery(registry.list(),{prompt:'选择无信号路口并设置起点'});
  assert.ok(['playground_view','playground_configure','playground_course'].every(name=>search.snapshot().enabledNames.includes(name)));
  const wasmBytes=await readFile(new URL('../web/platform/v3/agent/wasm/aiesp_agent_wasm_bg.wasm',import.meta.url));
  const session=await createAgentSession({wasmBytes,registry,getContext,toolDiscovery:true,provider:{async complete(request){
    requests.push(request.tools.map(t=>t.name));
    const name=['playground_course','playground_view','playground_status','tool_search'][request.turn-1];
    if(!name)return {text:'Preview only.',toolCalls:[]};
    const args=name==='tool_search'?{names:['playground_configure','run_start']}:{};
    return {text:'',toolCalls:[{id:'call-'+request.turn,name,arguments:args}]};
  }}});
  try{
    const result=await session.run(prompt);
    assert.equal(result.status,'completed');
    assert.deepEqual(actions,['playground_course','playground_view','playground_status']);
    assert.ok(requests[0].includes('playground_course')&&requests[0].includes('playground_view'));
    assert.ok(requests.every(tools=>!tools.some(id=>['playground_lap_run','run_start','playground_configure'].includes(id))));
  }finally{session.dispose();registry.close();}
});

test('filtered search limits only the model directory and preserves every result, page, failure and receipt',()=>{
  const query={name:'playground_course',arguments:{query:'无信号路口',offset:0,limit:2}};
  const task=listCourseScenarios({preset:ground,query:query.arguments.query,limit:2});
  const receipt={ok:true,stage:'executed',context:{revision:2},value:{...task,
    zones:ground.zones.map(({id,name})=>({id,name})),
    groups:[{id:task.scenarios[0].category},{id:'other'}],standards:['reference']}};
  const before=structuredClone(receipt);
  const result=courseSearchPage(query,receipt);
  assert.deepEqual(result.context,receipt.context);
  assert.deepEqual(result.value.scenarios,task.scenarios);
  assert.equal(result.value.groups.length,1);
  assert.equal(result.value.zones.length,1);
  assert.equal(result.value.zones[0].id,task.scenarios[0].zoneId);
  assert.equal(result.value.total,task.total);
  assert.equal(result.value.limit,task.limit);
  assert.match(result.value.directoryHint,/Omit search filters/);
  assert.deepEqual(receipt,before);
  const empty={ok:true,value:{...receipt.value,scenarios:[]}};
  const error={ok:false,error:{code:'INVALID_PLAYGROUND_SCENARIO'}};
  for(const fallback of [empty,error])assert.equal(courseSearchPage(query,fallback),fallback);
  assert.equal(courseSearchPage({...query,arguments:{query:'  '}},receipt),receipt);
  assert.equal(courseSearchPage({name:'other'},receipt),receipt);
});

test('chat evidence distinguishes the observer, configured start, missing physics, and measured trial outcomes',()=>{
  const note=(name,value,stage='executed')=>courseEvidence({name:'playground_'+name,value,stage,ok:true},english);
  const active={id,scenarioId:light};
  const selection={previewId:cross,activeId:light};
  assert.match(note('view',{scenarioId:cross,selection}).note,/Preview only · Unsignalised junction · Start · Signalised junction/);
  assert.match(note('view',{scenarioId:cross,selection:{...selection,previewId:null}}).note,/view changed/);
  const config={playground:{...active,parameters:{rainIntensity:.8,lightingLux:50}}};
  assert.equal(note('configure',config),undefined);
  assert.equal(note('configure',config,'applied').state,'Applied');
  assert.match(note('configure',config,'applied').note,/Rain 0.8 · Skylight 50 lx/);
  assert.match(note('status',{active:null}).note,/No active/);
  assert.match(note('status',{active,measurement:{ready:false}}).note,/No vehicle/);
  const measurement={ready:false,controllerId:'chassis',readings:{speedMps:.032,courseHorizontalOffsetM:1.23}};
  const pending=note('status',{active,measurement}).note;
  assert.match(pending,/Awaiting readings/);assert.doesNotMatch(pending,/0.032|1.230/);
  assert.match(note('status',{active,measurement:{...measurement,ready:true}}).note,/1.230 m · Device speed 0.032 m\/s/);
  for(const [outcome,state,status] of [['recorded','Recorded only','complete'],['insufficient','Insufficient samples','interrupted'],
    ['interrupted','Interrupted','interrupted'],['failed','Failed','error'],['passed','Metric passed','complete']]){
    const step=note('trial_finish',{outcome,rule:{metric:'horizontalDisplacementM'},value:.43});
    assert.deepEqual(step,{note:'Horizontal displacement 0.43 m',state,status});
  }
  assert.equal(courseEvidence({ok:false,name:'playground_status',value:{active}},english),undefined);
});

test('guided entries search by the names on the driving bar and keep practice separate',()=>{
  const series=roadScenarioIds;
  for(const query of ['道路联测','road tests']){
    const items=matchingCourseTests(ground,{query});
    assert.deepEqual(items.map(row=>row.id).sort(),[...series].sort());
    for(const item of items){
      assert.equal(item.guidedRun.tool,'playground_lap_run');
      assert.deepEqual(item.guidedRun.args,{scenarioId:item.id});
      assert.equal(item.guidedRun.vehicleScale,roadScales[item.id]);
      assert.equal(resolveCourseScenario(item.id,ground).support.assessment,'not-run');
    }
  }
  for(const [query,id] of Object.entries({
    '山地发卡弯':'hairpin','山地发夹弯':'hairpin','平地发夹弯':'hairpin-turn','连续S弯':'s-bend',
    '麋鹿避险':'double-lane-change','坡道起步':'grade-control','hill start':'grade-control',
    '直线稳速':'straight-lane','礼让行人':'pedestrian-crosswalk','高架桥通行':'bridge-deck',
    '穿过隧道':'tunnel-entry','drive through tunnel':'tunnel-entry','zebra crossing':'pedestrian-crosswalk',
    '紧急制动':'lead-braking','emergency braking':'lead-braking',
  }))assert.equal(matchingCourseTests(ground,{query})[0]?.id,id,query);
  assert.deepEqual(matchingCourseTests(ground,{query:'平地练习'}).map(x=>x.id),['circle-lap','hairpin-turn']);
  assert(!resolveCourseScenario('mountain-hairpin-meeting',ground).guidedRun);
});
