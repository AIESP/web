const clone=value=>structuredClone(value);
export const mentionsLap=text=>/(?:\blaps?\b|drive (?:in )?a circle|绕圈|绕[一1]周|跑圈|[一1]圈|定圆|圈速|停车|playground_lap_)/i.test(text);
const invalid=message=>{throw Object.assign(new Error(message),{code:'INVALID_TOOL_DISCOVERY'});};
const namesPattern=/^[A-Za-z][A-Za-z0-9_.-]{0,95}$/;
const baseNames=['project_context','skill_read','project_list_files','project_read_file','project_replace_text','project_write_file','project_apply_files','workbench_open_panel','workbench_space'];
const recolor=/配色|上色|涂色|着色|改色|换色|颜色|材质|透明|不透光|opacity|transparen|translucen|alpha\b|[蓝绿红黄黑白灰青橙紫粉]色|#[\da-f]{6}(?:[\da-f]{2})?\b|\b(?:re)?colou?r(?:s|ing|ed)?\b|repaint|material/i;
const modelColors=['model_context','model_mesh_color','model_mesh_inspect','model_mesh_edit','model_part_read','model_part_set'];
const screenshots=/screenshot|screen\s*(?:shot|capture)|framebuffer|截图|截屏|屏幕|抓屏|抓图|画面/i;
const captureNames=['workbench_capture','run_capture','playground_capture'];
// Hints choose a small starting set only. Search and exact names always cover
// the complete registry, including tools outside these task families.
const topics=[
  {terms:/安装位|主控插座|(?:inspect|show|zoom).{0,24}\bsocket\b|拆[下卸除].{0,12}主控|装[上回].{0,10}(主控|机身)|(?:恢复|换回).{0,8}机身|\bU3\b|(?:unmount|detach|mount|install|refit).{0,20}(?:board|controller|xiao)|restore.{0,20}(?:body|chassis)|kit mounts?/i,names:['model_kit_mounts','model_product_binding_set','model_kit_restore','model_kit_focus','workbench_observer_view','controller_list','model_product_bindings','model_mesh_inspect']},
  {terms:/抬臂|落臂|停止并回中|双轮[正反]转|(?:xiao|机器人|robot).{0,20}(?:自检|self[- ]?test)|(?:自检|self[- ]?test).{0,20}(?:xiao|机器人|robot)/i,names:['serial_commands_read','run_signals','run_read','run_start','run_send_serial','run_assert_serial']},
  {terms:/xiao[- ]?robot(?:[- ]?kit)?|机器人套件/i,names:['model_kit_mounts','project_create','model_product_bindings','serial_commands_read','run_signals','model_mesh_inspect']},
  {terms:recolor,names:modelColors},
  {terms:screenshots,names:[...captureNames,'run_read','workbench_device_view','playground_status']},
  {terms:/sticker|decal|贴纸|贴花|svg/i,names:['sticker_surfaces','sticker_place_svg','sticker_status','sticker_remove','model_context']},
  {terms:/编译|构建固件|\bcompil(?:e|ing|er|ation)\b|\bbuild firmware\b/i,names:['firmware_status','firmware_build','firmware_load','controller_list']},
  {terms:/firmware|hello\s*world|编程|固件|代码|compile|esp-idf|build|烧录/i,names:['firmware_status','firmware_build','firmware_load','run_read','run_assert_serial','run_start','controller_list']},
  {terms:/gltf|glb|stl|obj\b|sketchup|导入模型|import.*(mesh|model)/i,names:['model_context','model_mesh_import','model_mesh_inspect','model_mesh_edit','model_select','model_mesh_sources']},
  {terms:/model|mechanic|bracket|\bpart\b|\bhat\b|\bcase\b|模型|机械|支架|部件|帽子|外壳|3d/i,names:['model_context','model_save','model_select','model_part_read','model_part_set','model_mesh_inspect']},
  {terms:/camera|photo|lidar|image|摄像|相机|照片|拍照|雷达/i,names:['playground_status','playground_capture','playground_lidar_scan','playground_camera_input','playground_view','playground_configure']},
  {terms:/serial commands?|serial buttons?|serial shortcuts?|快捷指令|串口指令|常用指令|串口按钮/i,names:['serial_commands_read','serial_commands_set','run_send_serial','run_assert_serial']},
  {terms:/sensor|signal|telemetry|serial|current|rpm|传感器|信号|转速|遥测|电压|电流|波形|扭矩|力矩|串口/i,names:['run_signals','run_read','run_send_serial','run_assert_serial','system_trace','controller_list']},
  {terms:/trial|retest|repeat|threshold|displacement|measure|测试|复测|起点|判定|路程|位移|车速|测速|测量/i,names:['playground_trial_read','playground_trial_start','playground_trial_finish','playground_reset_start','playground_status','playground_configure','run_pause','run_start']},
  {terms:/playground|scenario|course|environment|场地|场景|环境|无人机|水下|小车|道路/i,names:['playground_presets','playground_configure','playground_status','playground_course','playground_view','playground_capture']},
  {terms:/motor|servo|voltage|battery|joint|torque|电机|舵机|电压|电池|关节|力矩/i,names:['system_observe','system_trace','accessory_test_targets','accessory_test','system_mount_targets','system_device_fault','system_environment','actuator_presets','actuator_create','system_example','system_validate','system_apply','system_control_example','system_control_install']},
  {terms:/network|wifi|softap|http|网络|联网|网页|ap\b/i,names:['network_ap_status','network_ap_http','run_read','run_send_serial','controller_list','firmware_load']},
  {terms:/connect|wiring|topology|diagram|assembly|连接|接线|供电|拓扑|装配/i,names:['project_connections','assembly_inspect','assembly_add','assembly_edit','system_mount_targets','model_product_bindings']},
  {terms:/new project|duplicate|save as|template|servo bench|新建项目|复制项目|副本|另存为|舵机实验|项目模板/i,names:['project_create','project_save','project_context']},
  {terms:/export|download|zip|manual|save project|导出|下载|项目包|说明书|保存项目/i,names:['project_save','project_download_zip','project_export_manual','project_connections','project_rename']},
];

export function discoveryToolDefinition(name='tool_search') {
  return {name,mutates:false,description:'Find any registered workbench capability. Use names for exact tool IDs or query for a task/concept. Matches expose their full original schemas on the next turn. Empty query or "*" pages through the entire directory without exposing every listed schema. Results contain short descriptions, not duplicated schemas.',
    inputSchema:{type:'object',properties:{query:{type:'string',maxLength:240},names:{type:'array',maxItems:16,items:{type:'string',minLength:1,maxLength:96}},offset:{type:'integer',minimum:0,maximum:2048},limit:{type:'integer',minimum:1,maximum:12}},additionalProperties:false}};
}

function uniqueSearchName(definitions) {
  const taken=new Set(definitions.map(tool=>tool.name));
  if(!taken.has('tool_search'))return 'tool_search';
  let name='aiesp_tool_search',index=2;
  while(taken.has(name))name='aiesp_tool_search_'+index++;
  return name;
}

function validateSaved(saved,definitions) {
  if(!saved||typeof saved!=='object'||Array.isArray(saved)||Object.keys(saved).some(key=>!['version','searchName','enabledNames'].includes(key))||saved.version!==1||
    !namesPattern.test(saved.searchName??'')||!Array.isArray(saved.enabledNames)||saved.enabledNames.length>512||new Set(saved.enabledNames).size!==saved.enabledNames.length)invalid('The saved tool discovery state is invalid.');
  const known=new Set(definitions.map(tool=>tool.name));
  if(known.has(saved.searchName)||saved.enabledNames.some(name=>typeof name!=='string'||!known.has(name)))invalid('The saved tool directory differs from this task.');
  return saved;
}

export function createToolDiscovery(definitions,{prompt='',saved}={}) {
  const entries=definitions.map(clone),known=new Map(entries.map(tool=>[tool.name,tool]));
  if(known.size!==entries.length||entries.some(tool=>!namesPattern.test(tool.name)))invalid('Tool discovery needs unique registered tool names.');
  const restored=saved?validateSaved(saved,entries):null,searchName=restored?.searchName??uniqueSearchName(entries),searchTool=discoveryToolDefinition(searchName);
  const enabled=new Set(restored?.enabledNames??baseNames.filter(name=>known.has(name)));
  if(!restored){
    const text=String(prompt),explicit=new Set((text.match(/[A-Za-z][A-Za-z0-9_.-]{0,95}/g)??[]).map(value=>value.toLowerCase()));
    for(const tool of entries)if(explicit.has(tool.name.toLowerCase()))enabled.add(tool.name);
    // A preceding "firmware"/"3D" topic can fill the suggestion slots before
    // the screenshot verb. Always offer all three distinct capture surfaces.
    if(screenshots.test(text))for(const name of captureNames)if(known.has(name))enabled.add(name);
    // A request to "drive the car on the playground for a lap" usually names
    // the vehicle or venue first. Keep the measured drive available in turn 1.
    if(mentionsLap(text)){
      for(const name of ['playground_lap_run','playground_lap_status','playground_lap_stop'])if(known.has(name))enabled.add(name);
    }
    if(/(?:[23]\s*d|二维|三维|立体)/i.test(text)&&known.has('workbench_device_view'))enabled.add('workbench_device_view');
    // The requested object normally precedes preservation constraints. Seed by
    // first mention, so a later "keep firmware" cannot crowd out a new part.
    const matched=topics.map((topic,index)=>({topic,index,position:text.search(topic.terms)})).filter(item=>item.position>=0).sort((a,b)=>a.position-b.position||a.index-b.index);
    // The kit name can precede the requested color. Prioritize the six
    // editing tools without inflating the schema budget or displacing LEDs.
    if(recolor.test(text)&&!/固件|屏幕|灯|贴纸|贴花|sticker|decal|firmware|display|screen|LED\b/i.test(text)){
      matched.sort((a,b)=>Number(b.topic.terms===recolor)-Number(a.topic.terms===recolor));
    }
    let added=0;
    for(const {topic} of matched)for(const name of topic.names)if(known.has(name)&&!enabled.has(name)&&added<6){enabled.add(name);added++;}
  }
  const include=name=>{if(known.has(name))enabled.add(name);};
  const tools=()=>[...entries.filter(tool=>enabled.has(tool.name)),searchTool].map(clone);
  const snapshot=()=>({version:1,searchName,enabledNames:entries.filter(tool=>enabled.has(tool.name)).map(tool=>tool.name)});
  const providerRequest=request=>({...request,tools:request.finalTurn?[]:tools()});
  function search(input={}) {
    if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>!['query','names','offset','limit'].includes(key)))invalid('Use query, exact names, offset and limit to find tools.');
    const {query='',names=[],offset=0,limit=6}=input;
    if(typeof query!=='string'||query.length>240||!Array.isArray(names)||names.length>16||names.some(name=>typeof name!=='string'||!namesPattern.test(name))||
      !Number.isInteger(offset)||offset<0||offset>2048||!Number.isInteger(limit)||limit<1||limit>12)invalid('Tool discovery arguments exceed their bounds.');
    const text=query.trim().toLowerCase(),directory=!names.length&&(!text||text==='*'),terms=text.split(/[\s_\-]+/u).filter(Boolean);
    let matches;
    if(names.length)matches=[...new Set(names)].filter(name=>known.has(name)).map(name=>known.get(name));
    else if(directory)matches=entries;
    else {
      const hinted=new Set(topics.filter(topic=>topic.terms.test(query)).flatMap(topic=>topic.names));
      matches=entries.map((tool,index)=>{
        const name=tool.name.toLowerCase(),description=tool.description?.toLowerCase()??'';
        const score=(name===text?1000:0)+terms.reduce((sum,term)=>sum+(name.includes(term)?8:description.includes(term)?2:0),0)+(hinted.has(tool.name)?4:0);
        return {tool,index,score};
      }).filter(item=>item.score>0).sort((a,b)=>b.score-a.score||a.index-b.index).map(item=>item.tool);
    }
    const page=names.length?matches:matches.slice(offset,offset+limit);
    if(!directory)for(const tool of page)include(tool.name);
    return {total:matches.length,available:entries.length,offset:names.length?0:offset,nextOffset:!names.length&&offset+page.length<matches.length?offset+page.length:null,
      matches:page.map(tool=>({name:tool.name,description:(tool.description??'').slice(0,180),mutates:!!tool.mutates})),
      exposed:directory?[]:page.map(tool=>tool.name),notFound:names.filter(name=>!known.has(name)),
      instruction:directory?`Call ${searchName} with names from this page to expose their full schemas.`:page.length?'Matched tools have their original schemas on the next model turn.':`Try exact names, an English task term, or query "*" to page through every registered capability.`};
  }
  return {searchName,searchTool,include,search,snapshot,providerRequest,fullTools:()=>[...entries,searchTool].map(clone),
    stats(){const visible=tools();return {providerTools:visible.length,registeredTools:entries.length,schemaBytes:new TextEncoder().encode(JSON.stringify(visible)).byteLength,fullSchemaBytes:new TextEncoder().encode(JSON.stringify([...entries,searchTool])).byteLength};}};
}
