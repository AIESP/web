import {patternIntent,caseIntent,sketchIntent,sketchCutEdit,requestedDimensions} from './part-intent.js';

const clone=value=>structuredClone(value);
const courseArea=/场地|场景|试验场|定圆|路口|道路|交叉口|路权|停车场|信号灯|隧道|匝道|发[卡夹]弯|盘山|海底|水域|浅礁|暗礁|礁洞|无人机赛|试飞场|雨夜湿路|雾中降雪|\b(?:playground|junction|intersection|roundabout|hairpin|circuit|underpass|test course|test area|scenario)\b/i;
// The mountain road and meeting exercise have no guided drive. Keep them
// searchable without turning a request for a viewpoint into a test launch.
const hairpin=/发[卡夹]弯|\bhairpin\b/i;
const mountain=/山路|盘山|山地|会车|对向|\b(?:mountain|oncoming|opposing)\b/i;
const guidedBend=text=>hairpin.test(text)&&!mountain.test(text);
const launchVerb=/跑|绕|驶|发车|启动|开车|走一趟|执行|(?:试试|来个|开个|测试一下|测试)发[卡夹]弯|测试一下|playground_lap_run|\b(?:run|drive|start|launch|try)\b|\b(?:test|take) (?:a |the )?hairpin\b/i;
// “Hairpin test” also names a place. A previous result, map or preview
// must not let an agent start the car, even if the model proposes a run.
const previousRun=/(?:上[次回]|上一[圈次轮]|刚才|上一个|最近[一的]|历史|之前|刚刚)|\b(?:last|previous|earlier|past|prior|historical)\b/i;
const resultRequest=/(?:展示|看|查询|分析|比较|读回|回顾|复盘|查看|对比|解读).{0,22}(?:结果|分段|成绩|轨迹|用时|横偏|圈速|记录)|\b(?:show|read|analyse|analyze|review|compare|what was)\b.{0,50}\b(?:results?|splits?|time|trace|offset|measurements?)\b/i;
// A starting position is a course setting. In “set the start at the
// hairpin test”, neither “start” nor “test” asks to drive the vehicle.
const setPad=/起点.{0,12}(?:设置|设为|设在|换|选|移|放|调|改)|(?:设置|设定|设为|设成|设在|设到|作为|用作|切到|切换|改成|换到|移到|选为|放到|应用|选用|指定|选中|换成|改为|切至).{0,24}(?:起点|场地|试验区|发[卡夹]弯|定圆)|playground_configure|\b(?:set|place|move|switch|apply|change|select|configure)\b.{0,40}\b(?:start|hairpin|circle|lap|pad|course)\b/i;
const switchToCircle=/(?:改|换|切换|移|切|设|调)(?:到|成|为|在|至)\s*(?:地面|平地)?定圆|\bto (?:the )?circle\b/i;
const driveAfterSetup=/(?:跑|行驶|发车|开车|开一圈|试试|走一趟|启动(?:小车|测试|车辆|仿真))|playground_lap_run|\b(?:run|drive|launch|start (?:driving|the car|the vehicle|a lap))\b/i;
const noDrive=/(?:别|不(?:需要|用|必|要)?|无需|禁止|暂不)(?:再|实际|自动)?(?:开车|发车|跑|启动|执行|试跑|行驶|开动|移动车辆)|\b(?:don't|do not|without|never|no)\s+(?:run|driv|start|launch)/i;
const inspectPad=/^(?:请|帮我|给我|先|麻烦)*(?:查看|看看|看一下|显示|预览)|^(?:please )?(?:show|view|preview|locate|where)\b/i;
const setupQuestion=/^(?:请|帮我|给我|先|麻烦)*(?:检查|了解|查询)|^(?:please )?(?:inspect|check|read)\b|(?:如何|怎么|是否|能否|能不能|可以吗|[么吗？?]$|不要(?:设置|改|换|动)|不改起点)|\b(?:how|can|could|would|why|should|do not (?:change|set|switch))\b/i;
export const mentionsLap=text=>guidedBend(text)||/(?:\blaps?\b|drive (?:in )?a circle|绕圈|绕[一1]周|跑圈|[一1]圈|定圆|圈速|playground_lap_)/i.test(text)||
  /停车/.test(text)&&!courseArea.test(text);
const invalid=message=>{throw Object.assign(new Error(message),{code:'INVALID_TOOL_DISCOVERY'});};
const namesPattern=/^[A-Za-z][A-Za-z0-9_.-]{0,95}$/;
const fileTools=['project_list_files','project_read_file','project_replace_text','project_write_file','project_apply_files'];
const baseNames=['project_context','skill_read',...fileTools,'workbench_open_panel','workbench_space'];
const recolor=/先[^，。\n]{0,12}[红蓝绿黄白黑]\s*[,，]?\s*(?:然后|再|后|接着)|\b(?:red|blue|yellow|green|white|black)\b.{0,20}\bthen\b|配色|上色|涂色|着色|改色|换色|颜色|材质|透明|不透光|opacity|transparen|translucen|alpha\b|[蓝绿红黄黑白灰青橙紫粉]色|#[\da-f]{6}(?:[\da-f]{2})?\b|\b(?:re)?colou?r(?:s|ing|ed)?\b|repaint|material/i;
const assembly=/model|mechanic|bracket|\bpart\b|\bhat\b|\bcase\b|模型|机械|支架|部件|帽子|外壳|圆角|圆弧|弧形|圆环|挂耳|表圈|\b(?:rounded box|arc|ring|bezel|lug)\b|3d/i;
const newPart=/(?:新建|创建|建立|生成|建一个|建个|新增|添加|增加|制作|画个|设计|做个|做一|\b(?:create|make|add|design|build)\b)(?![^,，。;；\n]{0,20}(?:贴纸|贴花|舵机|电机|配件|传感器|灯环|灯带|LED|\bring (?:buffer|light)\b|sticker|decal|servo|motor|sensor|switch|test case))[^,，。;；\n]{0,48}(?:草图拉伸|拉伸件|安装板|通框|带底盒|开口盒|\b(?:extrusion|open tray|mounting plate|open frame)\b|支架|托架|立柱|部件|零件|帽子|外壳|壳体|几何体|圆角块|长方体|圆柱|球体|圆环|圆弧|弧形|挂耳|表圈|正方体|立方体|方块|模型(?!服务|连接|配置)|bracket|\b(?:part|model|cube|sphere|arc|ring|lug|bezel)\b|\bhat\b|\bcase\b|\bbox\b|\bcylinder\b)/i;
const source=/firmware|hello\s*world|编程|固件|代码|compile|esp-idf|源码|源文件|入口文件|启动日志|串口文字|串口文案|启动文字|app_main|\bsource\b|\bbuild\b(?! (?:a |the )?(?:bracket|hat|part|case))|编译|构建固件|烧录/i;
const lapTools=['playground_lap_run','playground_lap_status','playground_lap_stop'];
const modelCreate=['model_context','model_save','model_select','model_part_read','model_part_set','model_mesh_inspect'];
const modelColors=['model_context','model_mesh_color','model_mesh_inspect','model_mesh_edit','model_part_read','model_part_set'];
const screenshots=/screenshot|screen\s*(?:shot|capture)|framebuffer|截图|截屏|屏幕|抓屏|抓图|画面/i;
const captureNames=['workbench_capture','run_capture','playground_capture'];
// Hints choose a small starting set only. Search and exact names always cover
// the complete registry, including tools outside these task families.
const topics=[
  {terms:/安装位|主控插座|(?:inspect|show|zoom).{0,24}\bsocket\b|拆[下卸除].{0,12}主控|装[上回].{0,10}(主控|机身)|(?:恢复|换回).{0,8}机身|\bU3\b|(?:unmount|detach|mount|install|refit).{0,20}(?:board|controller|xiao)|restore.{0,20}(?:body|chassis)|kit mounts?/i,names:['model_kit_mounts','model_product_binding_set','model_kit_restore','model_kit_focus','workbench_observer_view','controller_list','model_product_bindings','model_mesh_inspect']},
  {terms:/抬臂|落臂|停止并回中|双轮[正反]转|(?:xiao|机器人|robot).{0,20}(?:自检|self[- ]?test)|(?:自检|self[- ]?test).{0,20}(?:xiao|机器人|robot)/i,names:['serial_commands_read','run_signals','run_read','run_start','run_send_serial','run_assert_serial']},
  {terms:/xiao[- ]?robot(?:[- ]?kit)?|机器人套件/i,names:['model_kit_mounts','project_create','model_product_bindings','serial_commands_read','run_signals','model_mesh_inspect']},
  {terms:/草图拉伸|拉伸件|安装板|带底盒|开孔|通框|extrud|extrusion|tray|mounting plate/i,names:['model_context','model_extrude','model_part_read']},
  {terms:/导出.*STL|STL.*导出|export.*stl/i,names:['model_part_stl','model_part_read']},
  {terms:newPart,names:modelCreate},
  {terms:recolor,names:modelColors},
  {terms:screenshots,names:[...captureNames,'run_read','workbench_device_view','playground_status']},
  {terms:/sticker|decal|贴纸|贴花|svg/i,names:['sticker_surfaces','sticker_place_svg','sticker_status','sticker_remove','model_context']},
  {terms:/编译|构建固件|\bcompil(?:e|ing|er|ation)\b|\bbuild firmware\b/i,names:['firmware_status','firmware_build','firmware_load','controller_list']},
  {terms:source,names:['firmware_status','firmware_build','firmware_load','run_read','run_assert_serial','run_start','controller_list']},
  {terms:/gltf|glb|stl|obj\b|sketchup|导入模型|import.*(mesh|model)/i,names:['model_context','model_mesh_import','model_mesh_inspect','model_mesh_edit','model_select','model_mesh_sources']},
  {terms:assembly,names:modelCreate},
  {terms:courseArea,names:['playground_course','playground_view','playground_status','playground_presets','playground_configure','playground_capture']},
  {terms:/camera|photo|lidar|image|摄像|相机|照片|拍照|雷达/i,names:['playground_status','playground_capture','playground_lidar_scan','playground_camera_input','playground_view','playground_configure']},
  {terms:/serial commands?|serial buttons?|serial shortcuts?|快捷指令|串口指令|常用指令|串口按钮/i,names:['serial_commands_read','serial_commands_set','run_send_serial','run_assert_serial']},
  {terms:/sensor|signal|telemetry|serial|current|rpm|传感器|信号|转速|遥测|电压|电流|波形|扭矩|力矩|串口/i,names:['run_signals','run_read','run_send_serial','run_assert_serial','system_trace','controller_list']},
  // “测试配件” must resolve the test target before generic field trials can fill the first tool offer.
  {terms:/外接按[钮键]|配件测试|(?:测试|检查|验证)(?:一下)?(?:当前|已连接的)?(?:配件|外设)|\b(?:external button|accessory test|test (?:the )?accessory)\b/i,names:['accessory_test_targets','accessory_test','run_read','controller_list']},
  {terms:/trial|retest|repeat|threshold|displacement|measure|测试|复测|起点|判定|路程|位移|车速|测速|测量/i,names:['playground_trial_read','playground_trial_start','playground_trial_finish','playground_reset_start','playground_status','playground_configure','run_pause','run_start']},
  {terms:/playground|scenario|course|environment|场地|场景|环境|无人机|水下|小车|道路/i,names:['playground_presets','playground_configure','playground_status','playground_course','playground_view','playground_capture']},
  {terms:/(?:查找|搜索|找一下|搜一下|列出|查看|看看|有哪些|选型|兼容|哪款|通用|可用|只读).{0,24}(?:配件|舵机|伺服|马达|电机|按键|按钮|继电器|温湿度|传感器|servo|motor)|(?:配件|舵机|伺服|马达|电机).{0,20}(?:兼容|有哪些|型号|驱动器)|\b(?:find|show|search|list|generic|available|compatible)\b.{0,32}\b(?:accessor(?:y|ies)|servos?|motors?|stepper|buttons?|relays?|sensors?)\b/i,names:['catalog_search','actuator_presets','assembly_inspect','controller_list']},
  {terms:/motor|servo|voltage|battery|joint|torque|电机|舵机|电压|电池|关节|力矩/i,names:['system_observe','system_trace','accessory_test_targets','accessory_test','system_mount_targets','system_device_fault','system_environment','actuator_presets','actuator_create','system_example','system_validate','system_apply','system_control_example','system_control_install']},
  {terms:/network|wifi|softap|http|网络|联网|网页|ap\b/i,names:['network_ap_status','network_ap_http','run_read','run_send_serial','controller_list','firmware_load']},
  {terms:/connect|wiring|topology|diagram|assembly|连接|接线|供电|拓扑|装配/i,names:['project_connections','assembly_inspect','assembly_add','assembly_edit','system_mount_targets','model_product_bindings']},
  {terms:/new project|duplicate|save as|template|servo bench|新建项目|复制项目|副本|另存为|舵机实验|项目模板/i,names:['project_create','project_save','project_context']},
  {terms:/export|download|zip|manual|save project|导出|下载|项目包|说明书|保存项目/i,names:['project_save','project_download_zip','project_export_manual','project_connections','project_rename']},
];

// Only adjust the initial shortlist. A task can discover any registered
// schema later. Explicit IDs stay available even in compound requests.
export const objective=text=>String(text).split(/[,，。;；]\s*(?:请)?(?:保留|保持|无需更改|不(?:要)?[改动]|固件保持|preserv|keep |without changing)/i)[0];
export const skipBuild=/(?:不(?:要|用|必|需(?:要)?)?|无需|跳过|先别|禁止)\s*(?:重新|再|进行|执行)?\s*(?:编译|构建固件)|\b(?:don't|do not|without|skip)\s+(?:re)?(?:build|compil)/i;
export function requestsBuild(prompt){
  // “请编译，不要运行” still requires a receipt. Only negate the build itself.
  return String(prompt??'').split(/[，。！？、,!?;；\n]/).some(clause=>{
    if(/只(?:读|看)|如何|怎么|为什么|\b(?:how to|why)\b/i.test(clause))return false;
    if(skipBuild.test(clause))return false;
    // A request to “build a case” is a model task.
    return /编译|构建固件|\b(?:re)?compile\b|\b(?:re)?build\b(?=\s*(?:(?:the |this |my )?(?:code|project|firmware|source|app)\b|only\b|it\b|[.]?$))/i.test(clause);
  });
}

// Only explicit checks require a runtime receipt. Writing a print statement,
// looking at source, and compiling without starting do not.
function* serialClauses(input){
  // Split directions, not guest text like "Hello, ESP!" or “A”、“B”.
  // Keep quoted text out of the intent and negative-instruction checks.
  const tokens=/“[^”\n]*”|‘[^’\n]*’|「[^」\n]*」|"[^"\n]*"|(?<![A-Za-z])'[^'\n]*'|\x60[^\x60\n]*\x60|[，。！？、,!?;；\n]/g;
  let text='',literals=[],start=0;
  for(const match of input.matchAll(tokens)){
    const token=match[0];
    text+=input.slice(start,match.index);
    start=match.index+token.length;
    if(token.length>1){
      if(token.length>2)literals.push(token.slice(1,-1));
      text+=' ';
    }else if(literals.length&&/[，、,]/.test(token)&&/^\s*["“‘「'\x60]/.test(input.slice(start))){
      text+=' ';
    }else{
      yield {text,literals};
      text='';literals=[];
    }
  }
  yield {text:text+input.slice(start),literals};
}

export function serialTargets(prompt){
  const targets=[];
  for(const {text:part,literals} of serialClauses(String(prompt??''))){
    if(/如何|怎么|为什么|只读|不(?:要|必|用|需要)?\s*(?:运行|验证|检查|确认|启动)|无需|跳过|先别|\b(?:how|why|without|skip|do not|don't|no need)\b/i.test(part))continue;
    if(!/(?:验证|核对|确认|断言|检查)(?:一下)?\s*(?:实际|运行时|启动时)?\s*(?:串口|UART\d*|USB(?:串口)?)\s*(?:的)?\s*(?:输出|日志|内容|消息|是否|收到)|运行(?:固件)?(?:后|并)?验证输出|\b(?:verify|assert|check|validate)\s+(?:the\s+)?(?:serial|uart\d*|usb(?: serial)?)\s+(?:output|logs?|messages?)\b/i.test(part))continue;
    const port=/(uart\d+|usb)/i.exec(part.split(/包含|收到|contains?|includes?|["“‘「'\x60]/i)[0])?.[0].toLowerCase();
    const fresh=/从现在|从此刻|新(?:收到|输出|出现)|接下来|\b(?:from now|fresh|new output|fromNow)\b/i.test(prompt);
    // Preserve exact requested literals. Never accept a weaker substring
    // or an assertion on an unspecified port for a named UART.
    const bare=/(?:包含|收到|\b(?:contains?|includes?)\b)\s*([\p{L}\p{N}_+=-]+(?:[.:/][\p{L}\p{N}_+=-]+)*)/iu.exec(part)?.[1];
    for(const includes of literals.length?literals:[bare])targets.push({port,includes,fresh});
  }
  return targets;
}

export function requestsSerialCheck(prompt){return serialTargets(prompt).length>0;}

// A request to leave firmware alone can precede or interrupt the actual
// modelling instructions. Drop just that clause, not subsequent operations.
export const modelObjective=prompt=>String(prompt).replace(
  /(?:请|先)?(?:保留|保持|不(?:要|用)?(?:修|更)?[改动]|无需(?:修改|更改))\s*(?:原有|现有|已有|当前|原来)?(?:的)?(?:固件|源码|程序|代码|电路)(?:不变)?|(?:固件|源码|程序|代码|电路)(?:保持不变|不要改动|不改动)|\b(?:preserve|keep|do not change|without changing)\s+(?:the |existing )?(?:firmware|source|code)(?: unchanged)?\b/ig,'');

// An actual browser download is a side effect. A help question, a file
// import or discussion of STL support should not offer a download tool.
export function requestsSketchStl(prompt){
  const text=modelObjective(prompt);
  if(!/stl/i.test(text)||/如何|怎么|能否|是否|能不能|只问|请问|有办法|支持.{0,6}(?:导出|下载)|[?？]|\b(?:how|whether|explain|support(?:s|ed)?)\b/i.test(text))return false;
  if(/(?:不必|不需要|不想|请勿|不要|先别|不用|暂不|无需|禁止|别|不)\s*(?:再|自动|立即|直接|实际)?(?:导出|下载)|\b(?:without|skip|don't|do not|no|never)\b.{0,20}\b(?:export|download)/i.test(text))return false;
  return /(?:导出|下载|\b(?:export|download)\b)[^。；;\n]{0,100}stl|stl[^。；;\n]{0,40}(?:导出|下载|\b(?:export|download)\b)|\bmodel_part_stl\b/i.test(text);
}

export function taskFocus(prompt) {
  const text=objective(modelObjective(prompt));
  const lap=mentionsLap(text),wantsPad=lap&&setPad.test(text)&&!setupQuestion.test(text)&&!inspectPad.test(text);
  const hairpinRun=guidedBend(text)&&!(wantsPad&&switchToCircle.test(text));
  const routeId=hairpinRun?'hairpin-turn':'circle-lap';
  // Looking at a junction or a test pad need not move the vehicle or
  // configure a venue. Explicit preview-only requests get no write tools.
  const reviewRun=lap&&(previousRun.test(text)||resultRequest.test(text))&&
    !/(?:再|重新|接着|现在|然后)(?:试)?(?:跑|发车|启动)|\b(?:run|drive) (?:again|another)\b/i.test(text)&&
    !/(?:跑|绕|驶|发车|启动).{0,20}(?:后|并|然后|再|，|,).{0,16}(?:展示|查看|读回|分析|对比)|\b(?:run|drive|start)\b.{0,50}\b(?:and|then)\b/i.test(text);
  const previewOnly=courseArea.test(text)&&!reviewRun&&(lap&&inspectPad.test(text)||
    !wantsPad&&hairpin.test(text)&&!launchVerb.test(text)&&
    /预览|查看|看一下|定位|地图|\b(?:preview|show|locate|map)\b/i.test(text)||/(?:[仅只](?:需|要|想)?(?:预览|查看|看|定位)|\bpreview only\b|\bonly preview\b)/i.test(text));
  const stopOnly=lap&&!/(?:跑|绕|驶|走)(?:完|过|好)?.{0,10}(?:后|再|并)停|\b(?:then|and) stop\b/i.test(text)&&
    /^(?:请|立刻|马上|赶紧|现在|帮我|先|快|立即|给我|把车)*\s*(?:停车|停下|停住|中止|终止|停止|取消)|\b(?:stop|cancel|abort) (?:this |the )?(?:car|lap|drive|hairpin|run)\b|playground_lap_stop/i.test(text);
  // An instruction to inspect only also restricts the task's allowlist.
  // Do not mistake writing a driver for a read-only register for that request.
  const readOnly=previewOnly||reviewRun||/(?:^|[\s,.;?!，。？！；：:])(?:请)?(?:只读(?=$|[\s,.;?!，。？！；：:]|检[查测]|查[看询]|分析)|只(?:要)?查[看询]|不要改项目(?=$|[\s,.;?!，。？！；：:])|inspect only\b|read[ -]only(?=$|[,.;?!：:]|\s+(?:inspect(?:ion)?|review|check|task)\b))/i.test(prompt);
  const setupOnly=wantsPad&&!stopOnly&&!readOnly&&(noDrive.test(text)||!driveAfterSetup.test(text));
  const ready=lap&&!previewOnly&&!reviewRun&&!stopOnly&&!setupOnly&&(hairpinRun&&!launchVerb.test(text)||
    (hairpinRun||setPad.test(text))&&setupQuestion.test(text)||
    noDrive.test(text)||/暂不|先别|能.{0,18}(?:弯|圈)(?:吗|么)|只(?:查|检查|问)/i.test(text)||
    /准备好|能不能|能否|条件|怎么|如何|可[以否]|先别|别开车|能跑(?:[一1]圈)?吗|\b(?:ready|readiness|can|how|requirements?)\b/i.test(text));
  // StopWatch is both a product name and a programming task. Prefer the
  // explicit action, e.g. "为秒表做一个外壳" or "添加贴纸到外壳".
  const create=newPart.test(text)&&(!source.test(text)||text.search(newPart)<=text.search(source))||
    !source.test(text)&&!sketchCutEdit(text)&&!!patternIntent(text);
  const timer=/(?:编写|实现|写个|做个|开发).{0,10}秒表|\b(?:implement|code|program|write)\b.{0,16}\bstopwatch\b/i.test(text);
  const color=!create&&recolor.test(text)&&!/屏幕|灯|贴纸|贴花|sticker|decal|display|screen|LED\b/i.test(text)&&
    (!source.test(text)||text.search(recolor)<text.search(source));
  const smallEdit=!readOnly&&/(?:修改|只改|更改|仅把|换成|改成|改为|替换|(?:加|添加|增加|插入|删掉|删除)(?:一|1)行|\b(?:edit|change|replace)\b)/i.test(prompt)&&
    skipBuild.test(prompt)&&!requestsBuild(prompt);
  const resize=!create&&!readOnly&&!source.test(text)&&(sketchCutEdit(text)||/(?:修改|调整|改为|改成|设为|设置为|调到|\b(?:edit|change|set|adjust)\b)/i.test(text)&&
    requestedDimensions(text).length>0);
  const driveRequested=lap&&!stopOnly&&!previewOnly&&!readOnly&&!ready&&!setupOnly&&
    (launchVerb.test(text)||/(?:开|来)(?:个|一)?(?:圈|发[卡夹]弯)|\bone lap\b/i.test(text));
  return {lap,routeId,ready,driveRequested,reviewRun,setupOnly,create,color,resize,readOnly,previewOnly,smallEdit,capture:screenshots.test(text),source:(source.test(text)||timer)&&!create&&!color};
}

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
  const text=objective(prompt),focus=taskFocus(prompt);
  const wantsStl=!focus.readOnly&&!focus.source&&requestsSketchStl(prompt);
  const initial=focus.previewOnly?['playground_course','playground_view','playground_status','playground_capture']
    :focus.setupOnly?['playground_course','playground_status','playground_presets','playground_configure','playground_view']
    :focus.reviewRun?['playground_lap_status','playground_trial_read']
    :focus.lap&&!focus.source?focus.ready?['playground_lap_status']:lapTools
    :wantsStl&&!focus.create&&!focus.color&&!focus.resize?
      ['model_context','model_part_read','model_part_stl','project_context']
    :!focus.source&&(focus.create||focus.resize)&&sketchIntent(text)&&!caseIntent(text)&&known.has('model_extrude')?
      ['model_context','model_extrude','model_part_read','model_select','project_context']
    :focus.resize?['model_context','model_part_read','model_part_set','model_select','project_context']
    :focus.create&&caseIntent(text)?['model_context','model_case_create','model_part_read','model_select']
    :focus.color?modelColors:focus.create?[...modelCreate,'workbench_open_panel']
    :focus.source&&focus.readOnly?['project_read_file','project_list_files','firmware_status','project_context']
    :focus.source&&focus.smallEdit?['project_read_file','project_replace_text','project_context']
    :focus.source?[...fileTools,'firmware_status','firmware_build','project_context','skill_read']
    :baseNames;
  const enabled=new Set(restored?.enabledNames??initial.filter(name=>known.has(name)));
  if(!restored){
    const explicit=new Set((String(prompt).match(/[A-Za-z][A-Za-z0-9_.-]{0,95}/g)??[]).map(value=>value.toLowerCase()));
    for(const tool of entries)if(explicit.has(tool.name.toLowerCase()))enabled.add(tool.name);
    const offer=names=>{for(const name of names)if(known.has(name))enabled.add(name);};
    // Keep one small project overview available for cross-controller
    // context. On compatible gateways a geometry-only tool set can also
    // have much higher time to the first response than this mixed set.
    if(focus.create||focus.color||(focus.lap&&!focus.previewOnly&&!focus.setupOnly))offer(['project_context']);
    if(focus.capture)offer(captureNames);
    if(wantsStl)
      offer(['model_context','model_part_read','model_part_stl']);
    if(!focus.readOnly&&!focus.source&&!focus.resize&&(caseIntent(text)||/圆形外壳|秒表.{0,12}外壳|stopwatch.{0,16}(?:外壳|case)|round case/i.test(text)))offer(['model_context','model_case_create','model_part_read']);
    if(!focus.readOnly&&!focus.source&&patternIntent(text))offer(['model_context','model_part_read','model_part_pattern']);
    if(requestsSerialCheck(prompt))offer(['run_read','run_assert_serial']);
    if(focus.lap&&!focus.ready&&!focus.previewOnly&&!focus.reviewRun&&!focus.setupOnly)offer(lapTools);
    if(focus.lap&&focus.ready)offer(['playground_lap_status']);
    if(/(?:[23]\s*d|二维|三维|立体)/i.test(text))offer(['workbench_device_view']);
    // “Keep the startup log” may precede a second instruction to run
    // the firmware. Scan that instruction even after a preservation clause.
    const runtime=String(prompt).replace(/(?:不(?:要|必|用|需(?:要)?)?|无需|先别|跳过|禁止)\s*(?:再|重新)?\s*(?:运行|启动|仿真|烧录)(?:固件)?|\b(?:don't|do not|without|skip)\s+(?:run(?:ning)?|simulat\w*)\b/ig,'');
    if(focus.source&&!focus.readOnly&&/验证输出|验证运行|仿真|跑起来|烧录|启动固件|运行固件|装载(?:本次)?固件|simulate|verify output|\brun\b/i.test(runtime))
      offer(['firmware_load','run_start','run_assert_serial','run_read']);
    // A later "keep firmware" must not displace design tools with build
    // controls. Other mixed requests retain the existing six topic hints.
    if(initial===baseNames){
      const matched=topics.map((topic,index)=>({topic,index,position:text.search(topic.terms)})).filter(item=>item.position>=0).sort((a,b)=>a.position-b.position||a.index-b.index);
      let added=0;
      for(const {topic} of matched)for(const name of topic.names){
        if(known.has(name)&&!enabled.has(name)&&added<6){enabled.add(name);added++;}
      }
    }
  }
  const include=name=>{if(known.has(name))enabled.add(name);};
  const tools=()=>[...entries.filter(tool=>enabled.has(tool.name)),searchTool].map(clone);
  const snapshot=()=>({version:1,searchName,enabledNames:entries.filter(tool=>enabled.has(tool.name)).map(tool=>tool.name)});
  const providerRequest=request=>({...request,tools:request.finalTurn?[]:tools()});
  let lastSearch;
  function search(input={}) {
    if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>!['query','names','offset','limit'].includes(key)))invalid('Use query, exact names, offset and limit to find tools.');
    const {query='',names=[],offset=0,limit=6}=input;
    if(typeof query!=='string'||query.length>240||!Array.isArray(names)||names.length>16||names.some(name=>typeof name!=='string'||!namesPattern.test(name))||
      !Number.isInteger(offset)||offset<0||offset>2048||!Number.isInteger(limit)||limit<1||limit>12)invalid('Tool discovery arguments exceed their bounds.');
    const text=query.trim().toLowerCase(),directory=!names.length&&(!text||text==='*'),terms=text.split(/[\s_\-]+/u).filter(Boolean);
    let matches;
    if(names.length)matches=[...new Set(names)].filter(name=>known.has(name)).map(name=>known.get(name));
    else if(directory)matches=entries;
    else if(known.has(text))matches=[known.get(text)];
    else {
      const hinted=new Set(topics.filter(topic=>topic.terms.test(query)).flatMap(topic=>topic.names));
      if(mentionsLap(query))for(const name of lapTools)hinted.add(name);
      matches=entries.map((tool,index)=>{
        const name=tool.name.toLowerCase(),description=tool.description?.toLowerCase()??'';
        const score=(name===text?1000:0)+terms.reduce((sum,term)=>sum+(name.includes(term)?8:description.includes(term)?2:0),0)+(hinted.has(tool.name)?4:0);
        return {tool,index,score};
      }).filter(item=>item.score>0).sort((a,b)=>b.score-a.score||a.index-b.index).map(item=>item.tool);
    }
    const page=names.length?matches:matches.slice(offset,offset+limit);
    const key=JSON.stringify([text,names,offset,limit]);
    const repeated=!directory&&key===lastSearch;
    lastSearch=key;
    if(!directory)for(const tool of page)include(tool.name);
    return {total:matches.length,available:entries.length,offset:names.length?0:offset,nextOffset:!names.length&&offset+page.length<matches.length?offset+page.length:null,
      matches:page.map(tool=>({name:tool.name,...(repeated?{}:{description:(tool.description??'').slice(0,180)}),mutates:!!tool.mutates})),
      exposed:directory?[]:page.map(tool=>tool.name),notFound:names.filter(name=>!known.has(name)),
      instruction:repeated&&page.length?'Already available. Call a matched tool directly.':directory?`Call ${searchName} with names from this page to expose their full schemas.`:page.length?'Matched tools have their original schemas on the next model turn.':`Try exact names, an English task term, or query "*" to page through every registered capability.`};
  }
  return {searchName,searchTool,include,search,snapshot,providerRequest,fullTools:()=>[...entries,searchTool].map(clone),
    stats(){const visible=tools();return {providerTools:visible.length,registeredTools:entries.length,schemaBytes:new TextEncoder().encode(JSON.stringify(visible)).byteLength,fullSchemaBytes:new TextEncoder().encode(JSON.stringify([...entries,searchTool])).byteLength};}};
}
