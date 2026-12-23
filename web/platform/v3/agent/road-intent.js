import {roadScenarioIds} from '../examples/stackoma-v6/road-run-ids.js';

// The road series is a sequence of independent starts, never a venue or pad.
// A generic lap or hairpin refers to the existing road network. The two
// isolated practice areas require a specific name.
export const courseArea=/场地|场景|试验场|定圆|路口|道路|交叉口|路权|停车场|信号灯|隧道|桥面|桥下|直道|斑马线|人行横道|行人|匝道|发[卡夹]弯|盘山|海底|水域|浅礁|暗礁|礁洞|无人机赛|试飞场|雨夜湿路|雾中降雪|\b(?:playground|junction|intersection|roundabout|hairpin|circuit|underpass|bridge|tunnel|crosswalk|pedestrian|test course|test area|scenario)\b/i;
const meeting=/会车|对向|迎面|\b(?:meeting|oncoming|opposing)\b/i;
const hairpin=/发[卡夹]弯|\bhairpin\b/i;
const flat=/平[地面]|平坦|练习场|hairpin-turn|\b(?:flat|level|practice pad)\b/i;
const circle=/定圆|绕圈|绕[一1]周|环形(?:区|场|跑道|赛道)|\b(?:circle-lap|circle (?:pad|course|practice|test)|circular (?:lap|course|track)|(?:drive|run|around|to|lap)\b.{0,30}\bcircle)\b/i;
const leadBrake=/前车(?:紧急|急)?(?:刹车?|制动)|\b(?:lead(?:[- ](?:vehicle|car))?[- ](?:braking|brake)|front car brak(?:es|ing))\b/i;
const cases=[
  ['hairpin',hairpin],
  ['straight-lane',/直道|直线保持|\bstraight[- ](?:lane|road|section|track)|\b(?:drive|run) straight\b/i],
  ['pedestrian-crosswalk',/斑马线|人行横道|行人(?:过街|让行)|(?:礼让|避让|让行)行人|\b(?:crosswalk|(?:pedestrian|zebra)[- ]crossing|yield to pedestrians?)\b/i],
  ['bridge-deck',/桥面|高架桥|过桥|\b(?:bridge[- ]deck|elevated bridge|(?:over|across|cross) (?:the |a )?bridge)\b/i],
  ['tunnel-entry',/隧道|\btunnel\b/i],
  ['s-bend',/(?:连续\s*)?[sＳ]\s*[型形]?弯|蛇形弯|\bs[- ](?:bends?|curves?)\b/i],
  ['double-lane-change',/双(?:移线|变道|换道)|麋鹿|\b(?:double[- ]lane[- ]changes?|moose test)\b/i],
  ['grade-control',/上下坡|上坡(?:和|与|及|、)?下坡|坡道(?:起步|控制|测试)|半坡起步|\b(?:grade[- ]control|hill[- ]start|uphill (?:and |& )?downhill)\b/i],
  ['lead-braking',leadBrake],
];
// These catalog entries share words with drivable cases. They must never
// resolve to a neighbouring drive, even when the prompt also says “one lap”.
const otherArea=/桥下|桥面(?:下|以下)|桥底|桥洞|下穿|跨海|拱桥|桁架桥|铁路桥|公铁两用|穿山隧道|弯曲隧道|驶出隧道|隧道(?:内|出口|弯道|定位丢失)|鬼探头|遮挡.{0,12}行人|行人.{0,12}遮挡|多人连续过街|右转遇行人|\b(?:underpass|(?:under|below|underneath) (?:the |a )?bridge|(?:sea|arch|truss|rail)[- ]bridge|(?:curved|mountain)[- ]tunnel|tunnel[- ](?:driving|interior|exit|bend)|gnss[- ]loss|occluded[- ]pedestrian|pedestrian[- ](?:occlusion|behind)|successive[- ]pedestrians?)\b/i;
const series=/道路联测|道路(?:系列|套件|综合测试)|路网(?:联测|测试)|路测全套|(?:全套|整套|全系列)道路测试|道路全系列测试|\broad[- ](?:series|tests|suite)\b/i;
const multipleTests=/(?:全套|整套)测试|(?:全部|所有|多个)\s*(?:道路)?(?:场景|用例|case)|\b(?:test suite|all (?:tests|cases))\b/i;
const caseCount=/(\d+|[一二两三四五六七八九十]+)\s*(?:个|项)\s*(?:道路)?(?:场景|用例|case|测试)|\b(\d+) (?:road )?(?:tests|cases)\b/i;
const vehicleContext=/小车|驾驶|场地|道路|路网|路测|Stackoma|\b(?:car|vehicle|driving|road|playground)\b/i;
const lap=/[一1]\s*圈|跑圈|圈速|\blaps?\b/i;
const currentTest=/playground_lap_(?:status|run|stop)|路测|路线测试|(?:结束|停止|取消|中止)(?:当前|本次)(?:测试|联测)|(?:Stackoma|小车).{0,16}(?:进度|停稳|停车|停下|停住)|\b(?:drive|driving test) (?:progress|status|results?)\b/i;
const stop=/^(?:请|即刻|立刻|马上|赶紧|现在|帮我|先|快|立即|给我|把车|让车|把小车|让小车|小车|Stackoma|\s|，|,)*(?:停车(?!场|位置|距离)|停下|停住|中止|终止|停止|取消)|playground_lap_stop|^(?:please |immediately |now )*(?:stop|cancel|abort)\b/i;
// A request to brake the moving vehicle never starts the braking exercise.
// Require an explicit test verb (or the catalogue name with a lead vehicle).
const brakeAlias=/紧急制动|紧急刹车|急刹车?|\bemergency[- ]braking\b/i;
const brakeExercise=/(?:跑|试试|运行|测试)\s*(?:一次|一轮|个|一下|一项|一遍)?\s*(?:紧急制动|紧急刹车|急刹车?)|(?:来|做|执行)(?:个|一次|一轮)?(?:紧急制动|紧急刹车|急刹车?)测试|\b(?:run|try|test) (?:an? |the )?emergency[- ]braking\b/i;
const softwareTest=/单元测试|脚本|语法|源?代码|函数|\b(?:unit[- ]tests?|scripts?|code|functions?|syntax)\b/i;
const hypothetical=/如果|假如|假设|假定|假想|要是|若(?:是|想|要|让|跑|执行|运行)|\b(?:if|suppos(?:e|ing)|assuming|imagine|hypothetically)\b/i;
const brakeNow=/^(?:(?:请|马上|现在|立刻|立即|执行|赶紧|快|让小车|让车|小车|Stackoma)[\s，,]*)*(?:紧急制动|紧急刹车|急刹车?)(?:一下)?[！!。 .]*$|^(?:please )?emergency stop(?: now)?[!. ]*$/i;
// “转一圈” can also mean rotating a part, wheel or camera. Leave those
// requests to the appropriate workbench tools, even with a verb like 启动.
const rotation=/(?:原地|就地|[自旋]$|顺时针|逆时针|车轮|轮胎|轮子|[前后]轮|舵机|关节|转轴|电机|马达|风扇|机械臂|头部|车头|云台|镜头|视角|相机|机位|摄像头|模型|部件|零件|转台|方向盘|\b(?:axle|wheel|motor|servo|camera|joint)\b)/i;
const spin=/转动?\s*[一1]\s*圈/;
const outing=/[转走]\s*[一1]\s*圈/;
function requestsDrive(text){
  if(launch.test(text))return true;
  const trip=outing.exec(text);
  if(!trip)return false;
  const subject=text.slice(0,trip.index);
  return vehicleContext.test(subject)||series.test(subject)||hairpin.test(subject)||/试验场|测试场|车辆|让车/.test(subject);
}
function routeFor(text){
  const turn=spin.exec(text);
  if(turn){
    const subject=text.slice(0,turn.index).trimEnd();
    if(rotation.test(subject)||/(?:把|将)\s*(?:Stackoma|小车|车辆)\s*$|(?:Stackoma|小车|车辆)\s*的[^，。！？,.;!?\n]*$/i.test(subject))return;
  }
  if(hairpin.test(text)&&meeting.test(text))return;
  if(otherArea.test(text))return requestsDrive(text)?null:undefined;
  const routes=cases.filter(([,pattern])=>pattern.test(text)).map(([id])=>id);
  if(brakeNow.test(text))return null;
  if(brakeAlias.test(text)&&!routes.includes('lead-braking')){
    if(!brakeExercise.test(text)&&(routes.length||lap.test(text)||series.test(text)||circle.test(text)))return null;
    routes.push('lead-braking');
  }
  if(routes[0]==='hairpin'&&flat.test(text))routes[0]='hairpin-turn';
  if(circle.test(text)&&(!routes.length||/(?:改|换|切换|移|切|设|调)(?:到|成|为|在|至)\s*(?:地面|平地)?定圆|\bto (?:the )?circle\b/i.test(text)))return 'circle-lap';
  if(routes.length===1)return routes[0];
  if(routes.length>1)return routes.length===roadScenarioIds.length&&roadScenarioIds.every(id=>routes.includes(id))?'road-series':null;
  const count=vehicleContext.test(text)&&caseCount.exec(text);
  if(count){
    const n=count[1]??count[2];
    return Number(n)===roadScenarioIds.length||'零一二三四五六七八九十'[roadScenarioIds.length]===n?'road-series':null;
  }
  if(series.test(text)||multipleTests.test(text)&&vehicleContext.test(text)||lap.test(text)||/\broad test\b/i.test(text))return 'road-series';
  // A general progress or stop request refers to the current drive.
  if(currentTest.test(text)||(!courseArea.test(text)&&/停车|停下小车|\b(?:stop|cancel|abort) (?:the |this )?(?:car|drive|run)\b/i.test(text)))return null;
}
export const mentionsLap=text=>routeFor(text)!==undefined;

const history=/上[次回]|上一[圈次轮]|刚才|上一个|最近[一的]|历史|之前|刚刚|\b(?:last|previous|earlier|past|prior|historical)\b/i;
const resultRequest=/(?:展示|看|查|分析|比较|读回|回顾|复盘|对比|解读).{0,30}(?:结果|分段|成绩|轨迹|用时|横偏|圈速|记录|进度)|(?:的|此次|本次)(?:实测|测试)?(?:结果|报告|记录|成绩|用时)|日志|\blogs?\b|\b(?:show|read|analyse|analyze|review|compare|what was)\b.{0,50}\b(?:results?|splits?|time|trace|offset|measurements?|progress)\b/i;
const newRun=/(?:再|重新|接着|现在|然后)(?:试)?(?:跑|发车|启动)|\b(?:run|drive) (?:again|another)\b/i;
// A reporting clause can ask how long each test took. It does not turn
// a preceding imperative into a search for an old result.
const reportTail=/(?:之后|后|并|，|,|然后|再)\s*(?:请|并|再)?\s*(?:按顺序|按次序|依次|分别|逐项|逐段)?\s*(?:汇报|报告|告诉我|展示|检查|查看|读回|分析|对比|列出|核对)|\b(?:and|then)\s+(?:report|check|tell|show|list|compare|verify)\b/i;
const setup=/放(?:一下|好)?(?:小车|车)|设(?:一下)?起点|起点.{0,12}(?:设|换|选|移|放|调|改)|(?:设置|设定|设为|设成|设在|设到|作为|用作|切到|切换|改成|换到|移到|选为|放到|应用|选用|指定|选中|换成|改为|切至).{0,24}(?:起点|场地|试验区|定圆|弯|直道|直线保持|斑马线|人行横道|桥面|高架桥|隧道|上下坡|坡道起步|麋鹿|双移线|前车急刹)|playground_configure|\b(?:set|place|move|switch|apply|(?<!lane[- ])change|select|configure)\b.{0,40}\b(?:start|hairpin|circle|lap|pad|course|bend|test|grade|braking|lane|crosswalk|crossing|bridge|tunnel)\b/i;
const noSetup=/不(?:要|用|必)?(?:设置|改|换|动)(?:场地|起点)|\b(?:do not|don't|without) (?:change|set|switch)/i;
const preserveWeather=/(?:保留|保持|不改|不变|沿用|不要|别)[^，。!?！？,;；\n]{0,18}(?:条件|天气|环境|光照|湿路|晴天|雨|雪)|\b(?:keep|preserve|without changing)\b.{0,35}\b(?:conditions|weather|lights|lighting|rain)\b/i;
const conditions=[['rain',/雨|湿路|\brain(?:y)?\b/i],['snow',/雪|\bsnow(?:y)?\b/i],['clear',/晴|干路|\b(?:clear|dry daylight)\b/i]];
const noDrive=/(?:别|勿|不(?:需要|用|必|要|准|许|想)?|无需|禁止|暂不|不能)[^，。；!?！？\n]{0,18}(?:开车|发车|跑|启动|运行|执行|绕|[转走]\s*[一1]\s*圈|行驶|开动|移动车辆|试驾|测试|试试|穿过|过桥)|\b(?:don['’]t|do not|without|never|no|cannot|not|avoid)\b[^.,;!?\n]{0,35}\b(?:run|driv|start|launch|test|mov|try|cross|enter|go through)/i;
const preview=/预览|看一下|看看|定位|查看地图|地图上|\b(?:preview|view|locate|map)\b/i;
const inspect=/^(?:请|帮我|给我|先|麻烦|只|仅|想|我)*\s*(?:查看|看|显示|找出|展示)|^(?:please )?(?:show|where)\b/i;
const questionWords=/什么|哪些|多久|几[个项秒段种]|多长|多少|请问|问一下|如何|怎么|为何|能否|是否|能不能|可否|吗|么[？?。]?$|[？?]|可不可以|能跑/i;
const inquiry=/想知道|想了解|我说的|是指|意思是|说明一下|示例|举例|范例|代码片段|按钮|准备好|准备情况|准备条件|启动条件|发车条件|只(?:查|检查|问|需说明|需要说明)|解释|讲解|说说|介绍|步骤|教程|链接|查询|进度|状态|方案|计划|流程|原理|写法|用法|含义|跑了|跑完了|跑过|已经|\b(?:ready|readiness|requirements?|how|whether|explain|describe|instructions?|what|why|can|could|would|should|did|has|status|progress|tutorial|example|sample|button|guide|help me understand|where|when|will|does|is the)\b/i;
const checkFirst=/^(?:请|帮我|给我|先|麻烦|仅|只)*\s*(?:检查|了解|确认|说明|分析|查询|查一下|查查|告诉我|讲讲|问问|描述)|^(?:please )?(?:inspect|check|read|tell|list)\b/i;
const launch=/跑(?!道|法|过|了)|绕(?:圈|[一1]周)|行驶|发车|启动|运行|开车|开[一1]圈|走一趟|执行|试试|试驾|来(?:个|一)|做(?:个|一次|一轮)?道路联测|测试一下|测试(?:山地|平地)?(?:发[卡夹]弯|[sＳ]\s*弯|麋鹿|前车|双移线|上下坡|坡道起步|直道|直线保持|斑马线|人行横道|行人让行|高架桥|桥面|过桥|(?:穿越|进入)?隧道)|playground_lap_run|\b(?:run|drive|launch|try|take|test|start)\b(?=\s+(?:the |a |an |one |through |across |over |Stackoma|road|hairpin|s-bend|s bend|double|grade|lead|moose|uphill|hill|flat|mountain|circle|straight|crosswalk|pedestrian|zebra|bridge|elevated|tunnel|this |all ))|\b(?:go through (?:the |a )?tunnel|cross (?:the |a )?bridge)\b/i;
const afterSetup=/(?:然后|再|接着|并|随后|，|,).{0,10}(?:跑|行驶|发车|开车|[开转走]\s*[一1]\s*圈|试试|走一趟|启动(?:小车|测试|车辆|仿真))|\b(?:then|and) (?:run|drive|launch|start)\b/i;
const previewOnly=/[仅只](?:需|要|想)?(?:预览|查看|看|定位)|\bpreview only\b|\bonly preview\b/i;

const authoring=/(?:写|改|开发|实现|生成|设计).{0,36}(?:固件|代码|程序|算法|函数|脚本)|\b(?:write|edit|develop|implement|generate|design)\b.{0,55}\b(?:code|firmware|program|algorithm|function|script)\b/i;
const quoted=/“[^”\n]*”|‘[^’\n]*’|「[^」\n]*」|"[^"\n]*"|(?<![A-Za-z])'[^'\n]*'|\x60[^\x60\n]*\x60/g;

// Authorize from the whole user request. A later "do not run" must still
// apply when a preceding preservation clause shortened the discovery hint.
export function roadIntent(text,prompt,readOnly){
  text=text.trim();
  const routeId=routeFor(text);
  if(routeId===undefined||authoring.test(text)||(softwareTest.test(text)&&brakeAlias.test(text))){
    const only=courseArea.test(text)&&(previewOnly.test(text)||hairpin.test(text)&&preview.test(text));
    return {lap:false,readOnly:readOnly||only||hairpin.test(text)&&meeting.test(text),previewOnly:only};
  }
  const action=text.replace(quoted,' ');
  const unavailable=otherArea.test(text)||(routeId==='road-series'?!roadScenarioIds.length:
    !!routeId&&!['circle-lap','hairpin-turn'].includes(routeId)&&!roadScenarioIds.includes(routeId));
  const beforeReport=action.split(reportTail,1)[0];
  const reporting=beforeReport!==action&&requestsDrive(beforeReport)&&!history.test(beforeReport);
  const subject=reporting?beforeReport:prompt;
  const reviewRun=(history.test(text)||resultRequest.test(text))&&!newRun.test(text)&&!reporting;
  // Questions about a result may follow a real command. A condition or
  // hypothetical before that command must still keep the drive unavailable.
  const condition=action.search(hypothetical);
  const question=questionWords.test(subject)||inquiry.test(subject)||checkFirst.test(text)||
    (condition>=0&&!requestsDrive(action.slice(0,condition)));
  const previewOnlyRequest=!reviewRun&&(previewOnly.test(text)||!question&&inspect.test(text)||preview.test(text)&&!reporting);
  const locked=readOnly||reviewRun||previewOnlyRequest||question;
  const stopOnly=!locked&&(stop.test(action)||brakeNow.test(action))&&
    !/(?:不要|别|勿|不用|不能).{0,6}停|\b(?:don't|do not|without|no) stop/i.test(prompt);
  const wantsPad=!!routeId&&setup.test(action)&&!noSetup.test(prompt);
  const setupOnly=!locked&&!stopOnly&&wantsPad&&(!afterSetup.test(text)||noDrive.test(prompt));
  const keepConditions=setupOnly&&preserveWeather.test(prompt);
  const conditionSet=setupOnly&&!keepConditions?conditions.find(([,pattern])=>pattern.test(prompt))?.[0]:undefined;
  const asksToDrive=routeId==='lead-braking'&&!leadBrake.test(action)?brakeExercise.test(action):requestsDrive(action);
  const driveRequested=!!routeId&&!unavailable&&!locked&&!stopOnly&&!setupOnly&&!noDrive.test(prompt)&&asksToDrive;
  const ready=!previewOnlyRequest&&!reviewRun&&!stopOnly&&!setupOnly&&!driveRequested;
  return {lap:true,routeId,startId:routeId==='road-series'?roadScenarioIds[0]:routeId,
    driveRequested,unavailable,ready,reviewRun,stopOnly,setupOnly,keepConditions,conditionSet,previewOnly:previewOnlyRequest,readOnly:locked||ready};
}

// Apply this both to the core's allowlist (including tool_search) and before
// dispatch, since a paused task may carry an older directory.
export function roadToolAllowed(route,tool){
  if(!tool)return false;
  if(tool.name==='playground_lap_stop')return !!route.stopOnly;
  if(tool.name==='playground_lap_run')return !!route.driveRequested;
  if(!route.lap)return true;
  if(tool.name==='playground_configure')return route.setupOnly;
  if(tool.name==='playground_view')return route.previewOnly||route.setupOnly;
  return !tool.mutates&&!['project_save','project_download_zip','project_export_manual','model_part_stl'].includes(tool.name);
}

export function roadCallError(task,{name,arguments:args}){
  const {route}=task;
  if(name==='playground_lap_run'&&(!route.driveRequested||task.drove||task.startBlocked||args?.scenarioId!==route.routeId)){
    return {code:'DRIVE_NOT_REQUESTED',message:task.drove?'This task already attempted a drive. Use its receipt. Do not retry.':
      !route.driveRequested?'This request does not authorize a drive. Do not start the vehicle.':
      task.startBlocked?'Readiness reported canStart=false. Explain the block. Keep this project. Do not launch.':
      'Wrong route. No drive started. The requested scenarioId is '+route.routeId+'.'};
  }
  if(name==='playground_lap_stop'&&(!route.stopOnly||task.askedStop))
    return {code:'STOP_NOT_REQUESTED',message:'Do not issue another stop. Use playground_lap_status to check the active drive.'};
  if(name==='playground_configure'&&route.setupOnly){
    if(task.configured)return {code:'START_ALREADY_SET',message:'The start was already set. Check playground_status.'};
    if(args?.id!=='ground'||args?.scenarioId!==route.startId||
      (route.keepConditions&&args?.keepConditions!==true)||args?.conditionSet!==route.conditionSet||
      Object.keys(args).some(key=>!['id','scenarioId','keepConditions','conditionSet'].includes(key)))
      return {code:'WRONG_START_AREA',message:'No change made. Set id="ground" and scenarioId="'+route.startId+'". Use only the requested conditionSet or keepConditions.'};
  }
  if(name==='playground_view'&&route.previewOnly&&route.routeId){
    if(args?.observerFovDeg!==undefined&&Object.keys(args).length===1)return;
    const matches=route.routeId==='road-series'?roadScenarioIds.includes(args?.scenarioId)||args?.mode==='overview'&&args?.scenarioId===undefined:
      args?.scenarioId===route.routeId;
    if(!matches)return {code:'WRONG_PREVIEW_AREA',message:'Preview the requested area only. Start with scenarioId="'+route.startId+'".'};
  }
  if(name==='playground_lap_status'&&route.routeId&&!route.stopOnly&&args?.scenarioId!==route.routeId)
    return {code:'WRONG_STATUS_AREA',message:'Check the requested scenarioId="'+route.routeId+'".'};
}

// Replay only evidence when restoring a checkpoint. A pending, denied
// wrong-route proposal never consumes the one authorized attempt.
export function recordRoadReceipt(task,result){
  if(result?.name==='playground_lap_run'&&result.error?.code!=='DRIVE_NOT_REQUESTED')task.drove=true;
  if(result?.name==='playground_lap_stop')task.askedStop=true;
  if(!result?.ok)return;
  if(result.name==='playground_configure')task.configured=true;
  if(result.name==='playground_lap_status')task.startBlocked=result.value?.canStart===false;
}
