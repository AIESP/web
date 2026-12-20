import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createAgentSession} from '../web/platform/v3/agent/session.js';
import {createToolDiscovery,taskFocus} from '../web/platform/v3/agent/tool-discovery.js';
import {createPartReview,partAdvice} from '../web/platform/v3/agent/part-review.js';
import {createCommandRegistry} from '../web/platform/v3/commands.js';
import {createMemoryProjectMetadata} from '../web/platform/v3/project-storage.js';
import {createTaskCheckpointStore,validateSettledTaskCheckpoint} from '../web/platform/v3/agent/task-checkpoints.js';

const wasmBytes=await readFile(new URL('../web/platform/v3/agent/wasm/aiesp_agent_wasm_bg.wasm',import.meta.url));
const clone=value=>structuredClone(value);
const bytes=value=>new TextEncoder().encode(JSON.stringify(value)).byteLength;
const target=id=>({id,name:id,productId:id==='chassis'?'core2':'stackchan',firmwareRoot:`firmware/${id}/`,firmwareScopeId:id});
const baseNames=['project_context','skill_read','project_list_files','project_read_file','project_write_file','project_apply_files','workbench_open_panel','workbench_space'];
function fixture({collisions=false}={}){
  let current={projectId:'discovery-fixture',revision:0,epoch:1};
  const getContext=()=>clone(current),executions=[],registry=createCommandRegistry({getContext});
  const basic={type:'object',properties:{controllerId:{type:'string'}},additionalProperties:false};
  const register=(name,inputSchema=basic,mutates=false,description=`Use ${name} for the current project.`)=>registry.register({name,inputSchema,mutates,description},(args,tx)=>{
    executions.push({name,args:clone(args)});
    if(mutates)tx.commit(()=>{current={...current,revision:current.revision+1};});
    return {args:clone(args),verified:true};
  });
  for(const name of baseNames)register(name);
  for(const name of ['model_context','model_select','model_part_read','model_part_set','model_mesh_inspect','model_assembly_inspect','firmware_build','firmware_load','run_assert_serial','controller_list','run_read','run_start','controller_select','spectral_calibrate','concealed_sensor_read'])register(name);
  register('model_save',{type:'object',properties:{controllerId:{type:'string'},widthMm:{type:'number'},lengthMm:{type:'number'},heightMm:{type:'number'}},additionalProperties:false},true,'Create or update a mechanical part model with measured dimensions.');
  register('project_connections',{type:'object',properties:{scopeControllerId:{type:'string'}},additionalProperties:false});
  for(let index=0;index<50;index++)register(`unusual_capability_${index}`,{
    type:'object',properties:{mode:{type:'string',enum:Array.from({length:18},(_,value)=>`independent-feature-${index}-mode-${value}-precision-setting`)},parameter:{type:'number',minimum:0,maximum:100},controllerId:{type:'string'}},additionalProperties:false,
  },false,`Specialized capability ${index} for an independent workbench function, including its supported modes and device measurements.`);
  if(collisions){register('tool_search');register('aiesp_tool_search');}
  const definitions=()=>registry.list().map(({name,description,inputSchema,mutates})=>({name,description,inputSchema,mutates}));
  return {getContext,registry,executions,definitions};
}
const answer={text:'Completed with actual tool receipts.',toolCalls:[]};
const call=(name,args={},id=name)=>({id,name,arguments:args});

test('all-tools is the default API contract and discovery can be enabled per message',async()=>{
  const f=fixture(),requests=[];
  const session=await createAgentSession({...f,wasmBytes,provider:{complete:async request=>{requests.push(clone(request));return answer;}}});
  try{
    assert.equal((await session.run('Inspect the project.')).status,'completed');
    assert.deepEqual(requests[0].tools,f.definitions());
    assert.equal((await session.checkpoint()).config.toolDiscovery,undefined);
    assert.equal((await session.run('Inspect the project.',{toolDiscovery:true})).status,'completed');
    assert(requests[1].tools.some(tool=>tool.name==='tool_search'));
    assert(requests[1].tools.length<requests[0].tools.length/3);
    assert((await session.checkpoint()).config.toolDiscovery.enabledNames.includes('project_context'));
  }finally{session.dispose();f.registry.close();}
});

test('real Rust core keeps every original tool while provider schemas shrink and opaque exact names expose unchanged schemas',async()=>{
  const f=fixture(),requests=[],events=[];
  const session=await createAgentSession({...f,wasmBytes,toolDiscovery:true,onEvent:event=>events.push(clone(event)),provider:{complete:async request=>{
    requests.push(clone(request));
    if(request.turn===1){
      assert(!request.tools.some(tool=>tool.name==='spectral_calibrate'));
      return {text:'',toolCalls:[call('tool_search',{names:['spectral_calibrate','not_registered']})]};
    }
    if(request.turn===2){
      assert.deepEqual(request.tools.find(tool=>tool.name==='spectral_calibrate'),f.definitions().find(tool=>tool.name==='spectral_calibrate'));
      return {text:'',toolCalls:[call('spectral_calibrate')]};
    }
    return answer;
  }}});
  try{
    const result=await session.run('Inspect the current project.');assert.equal(result.status,'completed');
    const checkpoint=await session.checkpoint();
    assert.equal(checkpoint.config.tools.length,f.definitions().length+1);
    assert.deepEqual(checkpoint.config.tools.map(tool=>tool.name),[...f.definitions().map(tool=>tool.name),'tool_search']);
    assert(bytes(requests[0].tools)<bytes(checkpoint.config.tools)/5);
    const receipt=events.find(event=>event.type==='tool_result'&&event.result.name==='tool_search').result.value;
    assert.deepEqual(receipt.exposed,['spectral_calibrate']);assert.deepEqual(receipt.notFound,['not_registered']);
    assert.equal(JSON.stringify(receipt).includes('inputSchema'),false);
    assert(receipt.matches.every(tool=>tool.description.length<=180));
    assert.equal(f.executions[0].name,'spectral_calibrate');
    assert(events.some(event=>event.type==='tool_discovery'&&event.registeredTools===f.definitions().length));
  }finally{session.dispose();f.registry.close();}
});

test('directory pagination covers all capabilities without loading their schemas; descriptions and queries also discover tools',()=>{
  const f=fixture();try{
    const discovery=createToolDiscovery(f.definitions(),{prompt:'Inspect the project.'}),initial=discovery.stats().providerTools,found=[];
    let offset=0;
    do{
      const page=discovery.search({query:'*',offset,limit:7});found.push(...page.matches.map(tool=>tool.name));
      assert.deepEqual(page.exposed,[]);assert.equal(discovery.stats().providerTools,initial);offset=page.nextOffset;
    }while(offset!==null);
    assert.deepEqual(found,f.definitions().map(tool=>tool.name));
    assert(discovery.search({query:'spectral_calibrate'}).exposed.includes('spectral_calibrate'));
    assert(discovery.search({query:'measured dimensions'}).exposed.includes('model_save'));
    for(const bad of [{limit:13},{offset:-1},{names:Array(17).fill('model_save')},{query:'x'.repeat(241)},{all:true}])assert.throws(()=>discovery.search(bad),{code:'INVALID_TOOL_DISCOVERY'});
  }finally{f.registry.close();}
});

test('an explicit tool ID in the user message is offered before the first provider call',async()=>{
  const f=fixture();let request;
  const session=await createAgentSession({...f,wasmBytes,toolDiscovery:true,provider:{complete:async value=>{request=value;return answer;}}});
  try{
    assert.equal((await session.run('Use concealed_sensor_read for this device.')).status,'completed');
    assert(request.tools.some(tool=>tool.name==='concealed_sensor_read'));
    assert(!request.tools.some(tool=>tool.name==='unusual_capability_49'));
  }finally{session.dispose();f.registry.close();}
});

test('first task topic gets at most six hint tools before later preservation constraints',()=>{
  const f=fixture();try{
    const initial=new Set(createToolDiscovery(f.definitions()).snapshot().enabledNames);
    for(const prompt of ['新增绿色支架，尺寸 40×20×3 mm，保留现有模型、固件和电子连接。','Create a green bracket, preserving existing models, firmware and electronic connections.']){
      const discovery=createToolDiscovery(f.definitions(),{prompt}),names=discovery.snapshot().enabledNames,hints=names.filter(name=>!initial.has(name));
      assert(names.includes('model_context'));assert(names.includes('model_save'));assert.equal(hints.length,6);
      assert.equal(names.includes('firmware_build'),false);
    }
    const firmwareFirst=createToolDiscovery(f.definitions(),{prompt:'编写固件，保留现有模型和电子连接。'}).snapshot().enabledNames;
    assert(firmwareFirst.includes('firmware_build'));assert.equal(firmwareFirst.includes('model_save'),false);
  }finally{f.registry.close();}
});

test('kit prompts distinguish mounting a controller, restoring the body and observing a PWM test',()=>{
  const names=['model_kit_mounts','model_product_binding_set','model_kit_restore','model_kit_focus','workbench_observer_view','model_product_bindings','controller_list','model_mesh_inspect',
    'serial_commands_read','run_signals','run_read','run_start','run_send_serial','run_assert_serial','project_create','model_save','firmware_build'];
  const discover=prompt=>createToolDiscovery(names.map(name=>({name})),{prompt});
  for (const prompt of ['在 U3 拆下主控，保留固件','装回原装机身','Reinstall the controller on the robot']){
    const visible=discover(prompt).snapshot().enabledNames;
    for (const name of ['model_kit_mounts','model_product_binding_set','model_kit_restore'])assert(visible.includes(name),prompt);
    assert(!visible.includes('firmware_build'));
  }
  for (const prompt of ['运行 XIAO Robot Kit 自检','Run the XIAO Robot Kit self-test','抬臂再停止并回中']){
    const visible=discover(prompt).snapshot().enabledNames;
    for(const name of ['serial_commands_read','run_send_serial','run_signals'])assert(visible.includes(name),prompt);
    assert(!visible.includes('model_save'));
  }
  for(const prompt of ['近看主控插座','Inspect the empty socket','查看 U3 安装位']){
    const tools=discover(prompt).snapshot().enabledNames;
    assert(tools.includes('model_kit_focus')&&tools.includes('workbench_observer_view'));
  }
  assert(discover('创建机器人套件').snapshot().enabledNames.includes('project_create'));
  assert(discover('').search({query:'装回机身'}).exposed.includes('model_kit_restore'));
});

test('hidden native tools remain callable with captured target defaults, explicit IDs and whole-project controls intact',async()=>{
  const f=fixture();let viewed='chassis';
  const session=await createAgentSession({...f,wasmBytes,toolDiscovery:true,getControllerContext:()=>target(viewed),provider:{complete:async request=>{
    if(request.turn===1){
      assert(!request.tools.some(tool=>tool.name==='concealed_sensor_read'));viewed='primary';
      return {text:'',toolCalls:[call('concealed_sensor_read'),call('firmware_build',{controllerId:'primary'}),call('run_start'),call('project_connections')]};
    }
    assert(request.tools.some(tool=>tool.name==='concealed_sensor_read'));return answer;
  }}});
  try{
    assert.equal((await session.run('Inspect this device.')).status,'completed');
    assert.deepEqual(f.executions.map(entry=>entry.args),[{controllerId:'chassis'},{controllerId:'primary'},{},{}]);
    assert.equal(session.state.controllerContext.id,'chassis');
  }finally{session.dispose();f.registry.close();}
});

test('durable pause restores discovered schemas and controller snapshot through strict Rust restore without requiring opt-in again',async()=>{
  const f=fixture();let entered,viewed='chassis';const waiting=new Promise(resolve=>entered=resolve);
  const first=await createAgentSession({...f,wasmBytes,toolDiscovery:true,getControllerContext:()=>target(viewed),provider:{complete:(request,{signal})=>{
    if(request.turn===1)return Promise.resolve({text:'',toolCalls:[call('tool_search',{names:['spectral_calibrate']})]});
    assert(request.tools.some(tool=>tool.name==='spectral_calibrate'));
    return new Promise((_resolve,reject)=>{entered();signal.addEventListener('abort',()=>reject(new DOMException('Paused','AbortError')),{once:true});});
  }}});
  let saved;
  try{const running=first.run('Inspect the project.');await waiting;saved=validateSettledTaskCheckpoint(await first.suspend(),{context:f.getContext()});assert.equal((await running).status,'paused');}
  finally{first.dispose();}
  const store=createTaskCheckpointStore({getContext:f.getContext,metadata:createMemoryProjectMetadata({name:'discovery-checkpoint-fixture',records:new Map()})});
  try{await store.save(saved);saved=(await store.take()).checkpoint;}finally{store.close();}
  assert(saved.config.toolDiscovery.enabledNames.includes('spectral_calibrate'));assert.equal(saved.config.controllerContext.id,'chassis');viewed='primary';
  const resumed=await createAgentSession({...f,wasmBytes,getControllerContext:()=>target(viewed),provider:{complete:async request=>{
    assert(request.tools.some(tool=>tool.name==='spectral_calibrate'));assert(!request.tools.some(tool=>tool.name==='concealed_sensor_read'));
    return request.turn===2?{text:'',toolCalls:[call('spectral_calibrate')]}:answer;
  }}});
  try{assert.equal((await resumed.resume(JSON.parse(JSON.stringify(saved)))).status,'completed');assert.equal(f.executions[0].args.controllerId,'chassis');}
  finally{resumed.dispose();f.registry.close();}
});

test('a synthetic discovery tool never shadows a native tool with the same name',async()=>{
  const f=fixture({collisions:true});let name;
  const session=await createAgentSession({...f,wasmBytes,toolDiscovery:true,provider:{complete:async request=>{
    if(request.turn===1){name=request.tools.find(tool=>tool.name==='aiesp_tool_search_2')?.name;assert(name);return {text:'',toolCalls:[call('tool_search'),call(name,{names:['unusual_capability_49']})]};}
    assert(request.tools.some(tool=>tool.name==='unusual_capability_49'));return answer;
  }}});
  try{assert.equal((await session.run('Inspect the project.')).status,'completed');assert.deepEqual(f.executions.map(entry=>entry.name),['tool_search']);assert.equal((await session.checkpoint()).config.toolDiscovery.searchName,name);}
  finally{session.dispose();f.registry.close();}
});

test('invalid discovery metadata cannot hijack a native tool during checkpoint restore',async()=>{
  const f=fixture();let saved;
  const first=await createAgentSession({...f,wasmBytes,toolDiscovery:true,provider:{complete:async()=>answer}});
  try{await first.run('Inspect the project.');saved=await first.checkpoint();}finally{first.dispose();}
  saved.config.toolDiscovery.searchName='model_save';
  const resumed=await createAgentSession({...f,wasmBytes,provider:{complete:async()=>{throw new Error('Invalid state must not reach the provider.');}}});
  try{assert.equal((await resumed.resume(saved)).error.code,'INVALID_TOOL_DISCOVERY');assert.equal(f.executions.length,0);}
  finally{resumed.dispose();f.registry.close();}
});

test('schema-sized simulated provider usage completes a five-turn part task under the same budget that rejects all-tools',async()=>{
  const run=async toolDiscovery=>{
    const f=fixture(),requestSizes=[];
    const actions=[call('project_context'),call('model_save',{widthMm:40,lengthMm:20,heightMm:3}),call('model_select'),call('workbench_space')];
    const session=await createAgentSession({...f,wasmBytes,toolDiscovery,provider:{complete:async request=>{
      // This is a deterministic accounting fixture, not a claim about any model's tokenizer.
      const inputTokens=Math.ceil(bytes({tools:request.tools,messages:request.messages})/4);requestSizes.push(inputTokens);
      return {...(actions[request.turn-1]?{text:'',toolCalls:[actions[request.turn-1]]}:answer),inputTokens,outputTokens:30};
    }}});
    try{return {result:await session.run('Create and show a 40x20x3mm bracket model.',{maxTotalTokens:20000}),requestSizes,executions:clone(f.executions)};}
    finally{session.dispose();f.registry.close();}
  };
  const full=await run(false),discovered=await run(true);
  assert.equal(full.result.error.code,'TOKEN_BUDGET');assert.equal(discovered.result.status,'completed');assert.equal(discovered.requestSizes.length,5);
  assert(discovered.result.output.includes('actual tool receipts'));
  assert.deepEqual(discovered.executions.find(entry=>entry.name==='model_save').args,{widthMm:40,lengthMm:20,heightMm:3});
  assert(discovered.requestSizes[0]<full.requestSizes[0]/3);
});

test('a browser without a compatible compiler never advertises one, including exact discovery',async()=>{
  let connected=false;
  const getContext=()=>({projectId:'browser-only',revision:1,epoch:0});
  const registry=createCommandRegistry({getContext,getCapabilities:()=>({builder:connected})});
  registry.register({name:'firmware_build',description:'Build',capabilities:['builder'],mutates:true},(_,tx)=>tx.commit(()=>true));
  registry.register({name:'firmware_status',description:'Build status',mutates:false},()=>({canBuild:connected}));
  const requests=[];
  const session=await createAgentSession({wasmBytes,registry,getContext,toolDiscovery:true,provider:{async complete(r){
    requests.push(r);
    if(!connected&&r.turn===1)return {text:'',toolCalls:[call('tool_search',{names:['firmware_build']})]};
    return answer;
  }}});
  try{
    assert.equal((await session.run('编译固件 firmware_build')).status,'completed');
    assert(requests[0].tools.some(t=>t.name==='firmware_status'));
    assert(!requests.some(r=>r.tools.some(t=>t.name==='firmware_build')));
    assert(requests[0].messages.some(m=>m.role==='system'&&m.content.includes('no compatible ESP-IDF compiler')));
    const direct=await registry.execute('firmware_build',{});
    assert.equal(direct.error.code,'CAPABILITY_UNAVAILABLE');
    assert.match(direct.error.message,/firmware_status/);
    connected=true;
    assert.equal((await session.run('编译固件')).status,'completed');
    assert(requests.at(-1).tools.some(t=>t.name==='firmware_build'));
    assert.equal((await registry.execute('firmware_build',{})).ok,true);
  }finally{registry.close();session.dispose();}
});

test('a color request offers mesh inspection and editing on the first turn even after a kit name',()=>{
  const names=['model_part_read','model_part_set','model_mesh_edit','model_mesh_inspect','model_context','model_mesh_color',
    'project_create','model_product_bindings','model_kit_mounts','serial_commands_read','run_signals','firmware_build'];
  for(const prompt of ['前腿改成黄色','前腿改成半透明深橙色','机身不透明度设成 45%','set opacity to 0.5','XIAO Robot Kit 的机身改成蓝色','把机器人套件的手机支架换色','recolor the phone mount red']){
    const discovery=createToolDiscovery(names.map(name=>({name})),{prompt});
    const enabled=discovery.snapshot().enabledNames;
    for(const name of names.slice(0,6))assert(enabled.includes(name));
    assert(!enabled.includes('firmware_build'));
    assert(discovery.search({query:'换色'}).exposed.includes('model_mesh_edit'));
  }
});

test('discovery charges only the selected schemas, but rejects an oversized selection before sending',async()=>{
  const f=fixture(),requests=[];
  const session=await createAgentSession({...f,wasmBytes,toolDiscovery:true,provider:{complete:async request=>{requests.push(request);return answer;}}});
  try{
    assert(bytes(f.definitions())>65536);
    const prompt='检查项目 unusual_capability_20 unusual_capability_37';
    assert.equal((await session.run(prompt,{maxContextBytes:65536})).status,'completed');
    assert(bytes(requests[0])<65536&&bytes(requests[0])>4096);
    for(const options of [{maxContextBytes:4096},{toolDiscovery:false,maxContextBytes:65536}]){
      assert.equal((await session.run(prompt,options)).error?.code,'CONTEXT_BUDGET');
    }
    assert.equal(requests.length,1);
    assert.equal((await session.checkpoint()).config.tools.length,f.definitions().length);
  }finally{session.dispose();f.registry.close();}
});

test('exact IDs expose one schema, repeated results are short and Chinese lap searches are consistent',()=>{
  const definitions=['model_mesh_color','model_mesh_edit','model_context','playground_lap_run','playground_lap_status','playground_lap_stop','firmware_build']
    .map(name=>({name,description:'A detailed tool description for '+name}));
  const d=createToolDiscovery(definitions,{prompt:'能跑一圈吗，先别开车'});
  assert.deepEqual(d.snapshot().enabledNames,['playground_lap_status']);
  const a=d.search({query:'model_mesh_color'}),b=d.search({query:'model_mesh_color'});
  assert.deepEqual(a.exposed,['model_mesh_color']);
  assert.deepEqual(a.exposed,b.exposed);
  assert(bytes(b)<bytes(a));
  assert(d.search({query:'跑一圈'}).exposed.includes('playground_lap_run'));
  assert.deepEqual(d.providerRequest({finalTurn:true}).tools,[]);
});

test('the requested action takes precedence over a product name or a surface',()=>{
  const definitions=['model_save','model_context','model_mesh_color','model_kit_mounts','project_read_file',
    'firmware_build','sticker_surfaces','sticker_place_svg','accessory_test_targets','system_mount_targets'].map(name=>({name}));
  for(const [prompt,expected] of [
    ['为秒表做一个外壳','model_save'],['把秒表的外壳改成黄色','model_mesh_color'],
    ['给秒表添加贴纸','sticker_place_svg'],['添加贴纸到外壳上','sticker_surfaces'],
    ['Add a sticker to the case','sticker_place_svg'],['添加舵机到支架上','system_mount_targets'],
    ['在 U3 拆下主控，不动固件','model_kit_mounts'],['实现秒表，保留模型','firmware_build'],
    ['在主控实现秒表固件，保留电路和所有连接','project_read_file'],
  ]){
    const names=createToolDiscovery(definitions,{prompt}).snapshot().enabledNames;
    assert(names.includes(expected),prompt);
    if(!expected.startsWith('model_'))assert.equal(createPartReview(prompt),null,prompt);
  }
  assert(!taskFocus('Write a switch case in the source file').create);
});

test('mesh coverage hints retain valid JSON and never widen a scoped edit or turn opacity into color',()=>{
  const parts=['左前腿','右前腿','左前腿臂','右前腿臂','车轮'].map((name,i)=>({name,nodeId:'part-'+i}));
  const context={name:'model_context',ok:true,stage:'executed',value:{models:[{id:'robot',colorParts:parts,nextOffset:null}]}};
  const applied=(group,color='#ffff00',other={})=>({name:'model_mesh_color',ok:true,stage:'applied',value:{id:'robot',
    parts:group.map(({nodeId})=>({nodeId,effectiveColor:color})),...other}});
  const expected={id:'robot',nodeIds:parts.slice(0,4).map(p=>p.nodeId)};
  for(const prompt of ['前腿改成 #FFFF00','前腿改成 #FFFF00，保留固件','前腿改成 #FFFF00，不改固件']){
    const r=createPartReview(prompt);
    r.record(context);
    const input={messages:[{role:'tool',name:context.name,content:JSON.stringify(context)}]};
    assert.deepEqual(JSON.parse(partAdvice(input,r).messages[0].content).matchingPartsWithoutReceipt,expected);
    assert.deepEqual(JSON.parse(input.messages[0].content),context);
    r.record(applied(parts,null,{opacityOnly:true}));
    assert.equal(r.unconfirmed,true);
    assert.deepEqual(r.missing,expected);
    r.record(applied(parts,'#000000'));
    assert.deepEqual(r.missing,expected);
    r.record(applied(parts.slice(0,2)));
    assert.equal(r.unconfirmed,true);
    assert.deepEqual(r.missing.nodeIds,['part-2','part-3']);
    r.record(applied(parts.slice(2,4)));
    assert.equal(r.unconfirmed,false);
  }
  for(const prompt of ['仅把左前腿改成黄色','前腿改成黄色，保留右前腿臂','除了车轮改成黄色','part-1 改成黄色']){
    const review=createPartReview(prompt);review.record(context);
    assert.equal(review.missing,null,prompt);
  }
  const opacity=createPartReview('前腿改成半透明');
  opacity.record(context);
  opacity.record(applied(parts));
  assert.equal(opacity.unconfirmed,true);
  opacity.record(applied(parts,null,{opacityOnly:true,parts:parts.map(p=>({...p,effectiveOpacity:.5}))}));
  assert.equal(opacity.unconfirmed,false);
  const create=createPartReview('新增绿色支架');
  create.record({name:'model_part_set',ok:false,stage:'rejected'});
  assert(create.unconfirmed);
  create.record({name:'model_save',ok:true,stage:'applied'});
  assert.equal(create.unconfirmed,false);
});

test('argument hints identify only trusted schema fields, never rejected input values',async()=>{
  const f=fixture();
  try{
    f.registry.register({name:'nested',description:'Nested dimensions',mutates:false,inputSchema:{type:'object',required:['parts'],properties:{parts:{type:'array',items:{
      type:'object',required:['width'],additionalProperties:false,properties:{width:{type:'number',minimum:.001,maximum:1}}
    }}}}},()=>{throw Error('Invalid args accepted');});
    for(const [part,expected] of [[{},'missing required fields width'],[{width:'sensitive-value'},'must have type number'],[{width:2},'outside the allowed range'],[{width:1,'sensitive-value':'sensitive-value'},'accepts only width']]){
      const actual=await f.registry.execute('nested',{parts:[part]});
      assert.equal(actual.error?.code,'INVALID_ARGUMENTS');
      assert(actual.error.message.includes('arguments.parts[0]'));
      assert(actual.error.message.includes(expected));
      assert(!actual.error.message.includes('sensitive-value'));
    }
  }finally{f.registry.close();}
});

test('verification offers serial checks without needing extra directory turns',()=>{
  const f=fixture();
  try{
    const names=prompt=>createToolDiscovery(f.definitions(),{prompt}).snapshot().enabledNames;
    for(const prompt of ['请编译当前固件，验证串口输出','Check UART0 output of the firmware']){
      assert.ok(names(prompt).includes('run_assert_serial'),prompt);
      assert.ok(names(prompt).includes('run_read'),prompt);
    }
    assert.ok(!names('仅改固件中的串口文字，不要验证串口输出').includes('run_assert_serial'));
    const runtime=names('实现秒表固件。保留启动日志，请编译，在仿真中装载本次固件并启动，验证串口输出。');
    for(const name of ['firmware_build','firmware_load','run_start','run_assert_serial'])assert.ok(runtime.includes(name),name);
  }finally{f.registry.close();}
});

test('focused file edits retain a project fallback and discovery without initial build or whole-file tools',()=>{
  const defs=['project_context','project_list_files','project_read_file','project_write_file','project_replace_text','firmware_build','run_start','firmware_load'].map(name=>({name}));
  for(const prompt of ['修改固件的启动文字，保留其他逻辑，不用编译','Edit the source without compiling',
    '在 app_main 添加一行注释，不编译','将启动文字改成 READY，不用编译，不要运行固件']){
    const d=createToolDiscovery(defs,{prompt});
    assert.deepEqual(d.snapshot().enabledNames,['project_context','project_read_file','project_replace_text']);
    assert(d.search({names:['project_list_files']}).exposed.includes('project_list_files'));
  }
  for(const prompt of ['修改固件请编译','修改固件这一步不用编译，随后请编译验证']){
    assert(createToolDiscovery(defs,{prompt}).snapshot().enabledNames.includes('firmware_build'));
  }
  for(const prompt of ['只读，报告串口内容','Read-only: inspect the source.'])assert.ok(taskFocus(prompt).readOnly);
  for(const prompt of ['请编写读取只读寄存器的固件','Show a read-only view in the app.'])assert.ok(!taskFocus(prompt).readOnly);
});
