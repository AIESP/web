import {roadScenarioIds} from './road-run-ids.js';

import {roadTitles as titles} from './road-titles.js';
const courseId=s=>s?.scenarioId??s?.plannedOnStart?.scenarioId;
export const isRoadTest=s=>courseId(s)==='road-series'||roadScenarioIds.includes(courseId(s));
export const lapTitle=(s,tr)=>tr(...(Object.hasOwn(titles,courseId(s))?titles[courseId(s)]:['路线测试','Driving test']));

export const trafficStop=id=>id==='lead-braking'||id==='pedestrian-crosswalk';
const gateIds={
  'straight-lane':['cruise-entry','cruise-mid','cruise-exit'],
  'pedestrian-crosswalk':['approach','crosswalk'],
  'bridge-deck':['deck-entry','over-underpass','deck-exit'],
  'tunnel-entry':['entry','interior','exit'],
  'hairpin':['entry','apex','exit'],
  's-bend':['right-bend','left-bend','final-right'],
  'double-lane-change':['entry','avoid','hold','return'],
  'grade-control':['launch','climb','upper'],
  'lead-braking':['approach','following'],
};
const gateNames={
  'cruise-entry':['开始稳速','Start cruise'],'cruise-mid':['直道中段','Cruise midpoint'],'cruise-exit':['结束稳速','End cruise'],
  'deck-entry':['驶入桥面','On deck'],'over-underpass':['跨越下层道路','Over lower road'],'deck-exit':['驶离交叉段','Clear crossing'],
  crosswalk:['斑马线前','Near crosswalk'],interior:['洞内','Inside tunnel'],
  entry:['进弯','Entry'],apex:['弯心','Apex'],exit:['出弯','Exit'],
  'right-bend':['首个右弯','First right'],'left-bend':['左弯','Left turn'],'final-right':['末个右弯','Final right'],
  avoid:['变道避让','Change lane'],hold:['保持避让','Hold lane'],return:['回原车道','Return'],
  launch:['坡起','Launch'],climb:['爬坡','Climb'],upper:['上段','Upper slope'],
  approach:['接近前车','Approach'],following:['跟车','Follow'],
};
export function gateName(id,scenarioId,tr){
  if(scenarioId==='pedestrian-crosswalk'&&id==='approach')return tr('接近路口','Approach crossing');
  if(scenarioId==='tunnel-entry'&&id==='entry')return tr('入隧道','Tunnel entry');
  if(scenarioId==='tunnel-entry'&&id==='exit')return tr('出隧道','Tunnel exit');
  if(id==='entry'&&scenarioId==='double-lane-change')return tr('进入锥桶区','Enter cones');
  return tr(...(Object.hasOwn(gateNames,id)?gateNames[id]:['检查点','Gate']));
}

export const roadReasons={
  'wrong-way':['行驶方向与路线不符。','Wrong direction.'],
  'off-course':['横向偏差超限。','Lateral offset exceeded the limit.'],
  'off-road':['车辆偏离路面或姿态异常。','Vehicle left the road or tilted too far.'],
  'exit-heading':['驶出方向偏差超限。','Exit heading outside tolerance.'],
  'finish-missed':['未到达终点或停车位置超出范围。','Finish missed or stop outside tolerance.'],
  'timeout':['未在规定时间内完成测试。','Time limit exceeded.'],
  'cancelled':['已中止路测。','Road test interrupted.'],
  'rollback':['溜车距离超限。','Rollback limit exceeded.'],
  'insufficient-climb':['爬升高度不足。','Insufficient climb.'],
  'no-hold':['未在坡道上停稳。','Vehicle did not hold on the slope.'],
  'speed-error':['车速或稳速时间未达到要求。','Speed or steady duration outside limits.'],
  'no-pedestrian':['未取得有效的行人位置记录。','Missing pedestrian observations.'],
  'no-conflict':['未检测到需要让行的交会。','No crossing conflict detected.'],
  'stop-line':['车头到停止线的距离超出范围。','Stop line clearance outside limits.'],
  'crossing-incomplete':['尚未确认行人走到对面。','Pedestrian crossing not confirmed.'],
  'yield-missed':['未提前停稳，或行人过街时车辆移动。','Late stop or vehicle moved while yielding.'],
  'lane-departure':['车辆越出车道。','Vehicle left the lane.'],
  'cone-contact':['车辆碰到锥桶。','Vehicle hit a cone.'],
  'missed-turn':['未依次通过弯道。','Required turn missed.'],
  'missed-lane-change':['未完成规定的变道动作。','Required lane change missed.'],
  'no-leader':['未检测到前车。','Lead vehicle missing.'],
  'no-brake-event':['未检测到前车制动。','No lead braking event.'],
  'brake-missed':['驶出跟车路段前未触发制动。','No braking trigger before the end of the lane.'],
  'collision':['车辆发生碰撞。','Collision detected.'],
  'slow-approach':['接近目标时速度过低。','Approach speed too low.'],
  'late-braking':['制动响应超时。','Braking response too late.'],
  'braking-distance':['制动距离超限。','Braking distance exceeded the limit.'],
  'unsafe-gap':['车辆净距超出允许范围。','Vehicle clearance outside limits.'],
  'leader-moving':['前车尚未停稳。','Lead vehicle still moving.'],
  'in-progress':['已有路线测试正在进行。','A driving test is already running.'],
};

const positive=n=>Number.isFinite(n)&&n>0;
const within=(n,limit)=>Number.isFinite(n)&&n>=0&&Number.isFinite(limit)&&n<=limit;
const clear=(n,min)=>Number.isFinite(min)&&min>=0&&Number.isFinite(n)&&n>min;
const atLeast=(n,min)=>positive(min)&&positive(n)&&n>=min;
const laneClear=(m,l)=>m.envelope==='wheel-poses'&&clear(m.minLaneClearanceM,l.minLaneClearanceM);
function verifiedMetrics({scenarioId,metrics:m,limits:l,headingToleranceDeg}){
  if(!m||!l)return false;
  switch(scenarioId){
    case 'straight-lane':
      return laneClear(m,l)&&positive(m.targetSpeedMps)&&m.targetSpeedMps===l.targetSpeedMps&&
        atLeast(m.steadySeconds,l.minSteadySeconds)&&within(m.maxSpeedErrorMps,l.maxSpeedErrorMps)&&
        positive(m.steadySpeedMps)&&within(Math.abs(m.steadySpeedMps-l.targetSpeedMps),l.maxSpeedErrorMps)&&
        clear(m.stopLineGapM,l.minStopLineGapM);
    case 'bridge-deck':
      return laneClear(m,l)&&clear(m.minGuardrailClearanceM,l.minGuardrailClearanceM)&&
        atLeast(m.minDeckHeightM,l.minDeckHeightM)&&atLeast(m.deckClearanceM,l.minDeckClearanceM)&&
        within(m.maxTiltDeg,l.maxTiltDeg)&&Number.isInteger(m.crossingSamples)&&atLeast(m.crossingSamples,l.minCrossingSamples);
    case 'tunnel-entry':
      return laneClear(m,l)&&m.opticsMeasured===false&&Number.isInteger(m.insideSamples)&&m.insideSamples>0&&
        clear(m.minWallClearanceM,l.minWallClearanceM)&&clear(m.minRoofClearanceM,l.minRoofClearanceM)&&
        clear(m.exitClearanceM,l.minExitClearanceM)&&positive(l.coveredDistanceM)&&m.coveredDistanceM===l.coveredDistanceM&&
        Number.isFinite(m.entryZ)&&Number.isFinite(m.exitZ)&&Math.abs(m.exitZ-m.entryZ-m.coveredDistanceM)<.0001;
    case 'pedestrian-crosswalk':
      return m.collision===false&&m.roadCleared===true&&atLeast(m.triggerSpeedMps,l.minTriggerSpeedMps)&&
        atLeast(m.conflictS,l.minConflictS)&&positive(m.pedestrianSpeedMps)&&positive(m.pedestrianTravelM)&&
        positive(m.crossingS)&&atLeast(m.yieldLeadS,.2)&&m.yieldLeadS<m.crossingS&&
        within(m.stopCommandDelayS,m.reactionTimeS)&&within(m.reactionTimeS,m.stoppingTimeS)&&
        within(m.reactionTimeS,l.maxReactionTimeS)&&positive(m.brakingDistanceM)&&within(m.brakingDistanceM,l.maxBrakingDistanceM)&&
        atLeast(m.minGapM,l.minGapM)&&atLeast(m.minLineGapM,l.minLineGapM)&&atLeast(m.lineGapM,m.minLineGapM)&&
        within(m.lineGapM,l.maxLineGapM)&&atLeast(m.triggerLineGapM,m.minLineGapM)&&
        within(m.maxYieldSpeedMps,l.maxYieldSpeedMps)&&Number.isFinite(m.minLaneClearanceM)&&m.minLaneClearanceM>=0;
    case 'hairpin':
    case 'grade-control':
      return clear(m.minWheelCentreClearanceM,l.minWheelCentreClearanceM)&&
        within(m.rollbackM,l.maxRollbackM)&&positive(l.minClimbM)&&positive(l.holdS)&&positive(m.climbM)&&m.climbM>=l.minClimbM&&
        Number.isFinite(m.holdS)&&m.holdS>=l.holdS&&
        (scenarioId!=='hairpin'||Number.isFinite(m.turnDeg)&&Math.abs(m.turnDeg-180)<=headingToleranceDeg);
    case 's-bend':
      return m.envelope==='wheel-poses'&&clear(m.minLaneClearanceM,l.minLaneClearanceM)&&
        positive(m.peakLeftDeg)&&positive(m.peakRightDeg);
    case 'double-lane-change':
      return m.envelope==='wheel-poses'&&clear(m.minLaneClearanceM,l.minLaneClearanceM)&&
        clear(m.minConeClearanceM,l.minConeClearanceM)&&positive(l.minShiftM)&&
        positive(m.maxShiftM)&&m.maxShiftM>=l.minShiftM&&within(m.returnErrorM,l.maxReturnErrorM);
    case 'lead-braking':
      return m.collision===false&&m.leadStopped===true&&positive(l.minTriggerSpeedMps)&&positive(l.minGapM)&&
        positive(m.triggerSpeedMps)&&m.triggerSpeedMps>=l.minTriggerSpeedMps&&
        positive(m.triggerGapM)&&m.triggerGapM>=l.minGapM&&positive(m.leadSpeedMps)&&positive(m.leadTravelM)&&
        within(m.stopCommandDelayS,m.reactionTimeS)&&within(m.reactionTimeS,m.stoppingTimeS)&&
        within(m.reactionTimeS,l.maxReactionTimeS)&&positive(m.brakingDistanceM)&&within(m.brakingDistanceM,l.maxBrakingDistanceM)&&
        positive(m.minGapM)&&m.minGapM>=l.minGapM&&within(m.stoppingGapM,l.maxStoppingGapM)&&m.stoppingGapM>=m.minGapM;
    default:return false;
  }
}

// A status may arrive after a project change or a cancelled switch. Never
// infer success from a stage string, a progress bar or a previous receipt.
const verifiedStop=s=>s?.stage==='passed'&&s.passed===true&&!s.reason&&!s.active&&
  s.stopped===true&&s.wheelStopConfirmed===true&&s.simulationPaused===true;
function verifiedCase(s){
  if(!verifiedStop(s)||!roadScenarioIds.includes(s.scenarioId))return false;
  const ids=gateIds[s.scenarioId];
  if(!ids?.length)return false;
  return s.driveIssued===true&&s.crossed===true&&Number.isInteger(s.trialId)&&s.trialId>0&&
    (!('releaseConfirmed' in s)||s.releaseConfirmed===true&&within(s.startWheelAngleDeg,5))&&
    positive(s.vehicleScale)&&positive(s.lapTimeS)&&within(s.lapTimeS,s.maxTimeS)&&positive(s.lapDistanceM)&&
    positive(s.nativeLapDistanceM)&&Math.abs(s.lapDistanceM/s.vehicleScale-s.nativeLapDistanceM)<.0001&&
    positive(s.nativeTotalDistanceM)&&Math.abs(s.totalCourseDistanceM/s.vehicleScale-s.nativeTotalDistanceM)<.0001&&
    Number.isFinite(s.totalSimTimeS)&&s.totalSimTimeS>=s.lapTimeS&&Number.isFinite(s.totalCourseDistanceM)&&
    s.totalCourseDistanceM>=s.lapDistanceM&&Number.isInteger(s.samples)&&s.samples>ids.length&&
    s.checkpoints===ids.length&&s.gateCount===ids.length&&within(s.speedMps,.06)&&
    within(s.maxErrorM,s.maxAllowedErrorM)&&Number.isFinite(s.headingErrorDeg)&&within(Math.abs(s.headingErrorDeg),s.headingToleranceDeg)&&
    (trafficStop(s.scenarioId)||within(s.fromFinishM,s.finishToleranceM))&&
    positive(s.routeLengthM)&&positive(s.stationM)&&Array.isArray(s.gates)&&s.gates.length===ids.length&&ids.every((id,i)=>{
      const g=s.gates[i],prev=s.gates[i-1];
      return g?.id===id&&Number.isFinite(g.elapsedS)&&g.elapsedS>(prev?.elapsedS??0)&&g.elapsedS<=s.lapTimeS&&
        Number.isFinite(g.stationM)&&g.stationM>(prev?.stationM??0)&&g.stationM<=s.routeLengthM&&g.stationM<=s.stationM&&
        Number.isFinite(g.speedMps)&&g.speedMps>=0&&Number.isFinite(g.offsetM)&&Math.abs(g.offsetM)<=s.maxErrorM;
    })&&verifiedMetrics(s);
}

// The runner publishes the final receipt twice. JSON round trips preserve
// its values and array order, but not object identity or field order.
function sameReceipt(a,b){
  if(a===b)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
  const keys=Object.keys(a);
  return keys.length===Object.keys(b).length&&keys.every(key=>Object.hasOwn(b,key)&&sameReceipt(a[key],b[key]));
}

export function confirmedRoad(s){
  if(s?.scenarioId!=='road-series')return verifiedCase(s);
  const n=roadScenarioIds.length,results=s.results;
  return verifiedStop(s)&&s.transition==='reset-start'&&s.caseCount===n&&s.caseIndex===n-1&&
    s.currentScenarioId===roadScenarioIds.at(-1)&&Array.isArray(s.scenarioIds)&&s.scenarioIds.length===n&&
    Array.isArray(results)&&results.length===n&&roadScenarioIds.every((id,i)=>s.scenarioIds[i]===id&&
      results[i]?.scenarioId===id&&verifiedCase(results[i])&&
      (!s.vehicleScales||s.vehicleScales[id]===results[i].vehicleScale))&&new Set(results.map(r=>r.trialId)).size===n&&
    sameReceipt(s.currentResult,results.at(-1))&&
    ['totalSimTimeS','totalCourseDistanceM','nativeTotalDistanceM','samples'].every(key=>positive(s[key])&&
      Math.abs(results.reduce((sum,r)=>sum+r[key],0)-s[key])<.001);
}

const outcomes={
  passed:['通过','Passed'],failed:['未通过','Failed'],interrupted:['已中止','Interrupted'],
  running:['进行中','Running'],pending:['待测','Pending'],skipped:['未执行','Not run'],
};
export const outcomeLabel=(outcome,tr)=>tr(...outcomes[outcome]);
export const formatRoad=(n,unit,digits=2)=>Number.isFinite(n)?n.toFixed(digits)+(unit==='°'||unit==='%'?'':' ')+unit:'—';

// The first measured values are also the concise evidence beside each case.
export function roadMeasurements(s,tr){
  const rows=[],m=s.metrics??{};
  const add=(zh,en,n,unit='m',digits)=>{if(Number.isFinite(n))rows.push([tr(zh,en),formatRoad(n,unit,digits)]);};
  if(s.scenarioId==='straight-lane'){
    add('稳速均值','Mean cruise speed',m.steadySpeedMps,'m/s',3);
    add('持续稳速','Steady time',m.steadySeconds,'s');
    add('距停止线最近距离','Min stop line gap',m.stopLineGapM);
    add('最大速度偏差','Peak speed error',m.maxSpeedErrorMps,'m/s',3);
    add('车道最小净距','Min lane margin',m.minLaneClearanceM,'m',3);
  }else if(s.scenarioId==='bridge-deck'){
    add('桥下净空','Underpass clearance',m.deckClearanceM);
    add('护栏最小净距','Min barrier margin',m.minGuardrailClearanceM,'m',3);
    add('桥面最低高度','Min deck height',m.minDeckHeightM);
    add('最大倾角','Peak tilt',m.maxTiltDeg,'°');
    add('车道最小净距','Min lane margin',m.minLaneClearanceM,'m',3);
  }else if(s.scenarioId==='tunnel-entry'){
    add('隧道通行距离','Tunnel traversed',m.coveredDistanceM);
    add('顶部最小净距','Min overhead clearance',m.minRoofClearanceM,'m',3);
    add('侧墙最小净距','Min wall clearance',m.minWallClearanceM,'m',3);
    add('车尾驶出距离','Rear past exit',m.exitClearanceM);
    add('车道最小净距','Min lane margin',m.minLaneClearanceM,'m',3);
  }else if(s.scenarioId==='pedestrian-crosswalk'){
    add('停车距停止线','Stop line gap',m.lineGapM);
    add('提前停稳','Stopped before entry',m.yieldLeadS,'s',3);
    add('行人过街距离','Pedestrian travel',m.pedestrianTravelM);
    add('距停止线最近距离','Min stop line gap',m.minLineGapM);
    add('触发时距停止线','Line gap at trigger',m.triggerLineGapM);
    add('人车最小净距','Min pedestrian clearance',m.minGapM);
    add('停车等待时最高车速','Peak speed while yielding',m.maxYieldSpeedMps,'m/s',3);
    add('制动响应','Response',m.reactionTimeS,'s',3);
    add('制动距离','Braking distance',m.brakingDistanceM);
    add('触发车速','Trigger speed',m.triggerSpeedMps,'m/s');
    if(typeof m.roadCleared==='boolean')rows.push([tr('行人到达对面','Pedestrian clear'),m.roadCleared?tr('是','Yes'):tr('未确认','Unconfirmed')]);
  }else if(s.scenarioId==='lead-braking'){
    add('制动响应','Response',m.reactionTimeS,'s',3);
    add('停车净距','Final clearance',m.stoppingGapM);
    add('制动距离','Braking distance',m.brakingDistanceM);
    add('触发车速','Trigger speed',m.triggerSpeedMps,'m/s');
    add('触发净距','Trigger clearance',m.triggerGapM);
    add('前车触发时车速','Lead speed at trigger',m.leadSpeedMps,'m/s');
    add('发出停车指令用时','Stop command delay',m.stopCommandDelayS,'s',3);
    add('制动至停稳','Time to stop',m.stoppingTimeS,'s',3);
    add('最小净距','Min clearance',m.minGapM);
    if(typeof m.collision==='boolean')rows.push([tr('碰撞','Collision'),m.collision?tr('是','Yes'):tr('否','No')]);
  }else if(s.scenarioId==='grade-control'||s.scenarioId==='hairpin'){
    add('爬升','Climb',m.climbM);
    add('回转角','Turn angle',m.turnDeg,'°',1);
    add('全程最大溜车','Peak rollback incl. stop',m.rollbackM,'m',3);
    add('起步溜车','Launch rollback',m.launchRollbackM,'m',3);
    add('轮心到标线最小距离','Min wheel-centre to marking',m.minWheelCentreClearanceM,'m',3);
    add('驻坡','Hold',m.holdS,'s',3);
    add('坡度','Grade',m.gradePct,'%');
  }else if(s.scenarioId==='s-bend'){
    add('车道最小净距','Min lane margin',m.minLaneClearanceM,'m',3);
    add('最大左转角','Peak left heading',m.peakLeftDeg,'°',1);
    add('最大右转角','Peak right heading',m.peakRightDeg,'°',1);
  }else if(s.scenarioId==='double-lane-change'){
    add('锥桶最小净距','Min cone clearance',m.minConeClearanceM,'m',3);
    add('最大横移','Peak shift',m.maxShiftM);
    add('回正偏差','Return error',m.returnErrorM);
    add('车道最小净距','Min lane margin',m.minLaneClearanceM,'m',3);
  }
  if(s.samples>0){
    const braking=trafficStop(s.scenarioId);
    add('最大横摆角速度','Peak yaw rate',m.maxYawRateDegS,'°/s');
    add('起步前最大转向角','Max steering at start',s.startWheelAngleDeg,'°',1);
    add(braking?'制动触发用时':'过线用时',braking?'Time to trigger':'Crossing time',s.lapTimeS,'s');
    add(braking?'制动触发里程':'过线里程',braking?'To trigger':'To finish',s.lapDistanceM);
    add('最大横偏','Max offset',s.maxErrorM);
    if(!braking)add('距终点','From finish',s.fromFinishM);
    add('朝向偏差','Heading error',s.headingErrorDeg,'°',1);
    add('仿真用时','Sim time',s.totalSimTimeS,'s');
    add('场地里程 · '+s.vehicleScale+'×','Course distance · '+s.vehicleScale+'×',s.totalCourseDistanceM);
    add('原尺寸里程','Native distance',s.nativeTotalDistanceM,'m',3);
  }
  return rows;
}

export function roadCaseRows(s,tr,problem){
  if(!isRoadTest(s))return [];
  const series=courseId(s)==='road-series',ids=series?roadScenarioIds:[courseId(s)];
  const active=s.active||s.stage==='idle';
  return ids.map((scenarioId,i)=>{
    const result=series?s.results?.[i]:s;
    const current=series?s.currentResult:s;
    const selected=series?s.caseIndex===i:s.stage!=='idle';
    const assessment=result?.scenarioId===scenarioId?result:
      active&&selected&&current?.scenarioId===scenarioId?current:null;
    let outcome;
    if(verifiedCase(assessment))outcome='passed';
    else if(assessment?.stage==='interrupted')outcome='interrupted';
    else if(assessment?.stage==='failed'||assessment?.stage==='passed')outcome='failed';
    else if(active)outcome=selected&&s.stage!=='switching'?'running':'pending';
    else outcome='skipped';
    const detail=outcome==='failed'||outcome==='interrupted'?problem(assessment,tr):
      assessment&&outcome!=='skipped'?roadMeasurements(assessment,tr).slice(0,2).map(pair=>pair.join(' ')).join(' · '):'';
    return {scenarioId,label:lapTitle({scenarioId},tr),outcome,detail,assessment};
  });
}
