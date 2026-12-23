import {roadObjectives} from './road-titles.js';
import {roadScenarioIds,isTrafficStop} from './road-run-ids.js';
import {formatRoad as fmt,gateName,outcomeLabel,roadMeasurements} from './road-ui-results.js';
import {confirmedLap,isRoadTest,lapProblem,lapTitle,roadRows,roadVerdict} from '../../playground/lap-result.js';

const put=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
const roadSeries='road-series';

export function createRoadLauncher({scene,actions,create,button,tr,start,newExample,reopen}){
  const invite=create('div',null,'v3-lap-invite v3-road-invite');
  const copy=create('div'),prompt=create('strong'),hint=create('span');
  copy.append(prompt,hint);
  const options=create('div',null,'v3-road-options');
  let legacy=false,selected;
  const run=button('',()=>legacy?newExample():start(roadSeries),'v3-button v3-primary v3-road-launch');
  const single=create('div',null,'v3-road-single'),chooser=create('select',null,'v3-road-chooser');
  const label=scenarioId=>lapTitle({scenarioId},tr);
  chooser.setAttribute('aria-label',tr('选择单项路测或平地练习','Choose a road test or flat practice'));
  for(const [name,ids] of [
    [tr('道路单项','Road tests'),roadScenarioIds],
    [tr('平地练习','Flat practice'),['circle-lap','hairpin-turn']],
  ]){
    const group=create('optgroup');group.label=name;
    for(const id of ids){
      const option=create('option',label(id));option.value=id;group.append(option);
    }
    chooser.append(group);
  }
  const one=button(tr('跑单项','Run test'),()=>start(chooser.value),'v3-button v3-road-start');
  const last=button(tr('上次报告','Last report'),reopen,'v3-button v3-road-last');
  const describe=()=>{
    one.dataset.route=chooser.value;
    one.title=label(chooser.value)+tr(' · 重新定位到起点后发车',' · Reset to the start and drive');
    const objective=roadObjectives[chooser.value];
    chooser.title=label(chooser.value)+(objective?' · '+tr(...objective):'');
  };
  chooser.addEventListener('change',describe);
  single.append(chooser,one);options.append(run,single,last);
  invite.append(copy,options);
  scene?.querySelector('.v3-course-intro')?.after(invite);
  const note=tr('逐项行驶并停车，每段重新定位到起点。仿真器根据底盘位姿引导转向。',
    'Each test resets to its own start and ends with a stop. The simulator steers using chassis pose.');
  const list=roadScenarioIds.map(label).join(tr('、',', '));
  function refresh(value,old,oldRoad){
    const config=value.workspace.playground;
    const changed=legacy!==oldRoad;
    legacy=oldRoad;
    const placed=!!config||!invite.parentNode;
    const target=placed?actions:invite;
    if(options.parentNode!==target){
      if(placed)actions.prepend(options);else invite.append(options);
    }
    if(changed||selected!==config?.scenarioId||!one.dataset.route){
      selected=config?.scenarioId;
      const options=Array.from(chooser.options);
      for(const option of options)option.disabled=oldRoad&&['hairpin','grade-control'].includes(option.value);
      chooser.value=(options.find(o=>o.value===selected&&!o.disabled)??options.find(o=>!o.disabled)).value;
      describe();
    }
    options.hidden=!!config&&config.id!=='ground';
    single.hidden=old;
    run.dataset.route=legacy?'':roadSeries;
    put(run,legacy?tr('用新版示例新建项目','New example project'):
      tr('跑联测 · '+roadScenarioIds.length+' 项','Run all '+roadScenarioIds.length));
    put(prompt,legacy?tr('旧版 Stackoma 示例','Older Stackoma example'):list);
    put(hint,old?tr('当前固件不支持引导转向。新建项目会保留原项目和固件。',
      'Guided steering is unavailable. A new project preserves the original and its firmware.'):
      oldRoad?tr('山地发卡弯和坡道起步需要新版双主控固件。新建项目会保留原项目和固件。',
        'Mountain hairpin and hill start need newer firmware on both controllers. A new copy preserves the original.'):note);
    run.title=legacy?hint.textContent:list+' · '+note;
  }
  function render({blocked,hidden,hasReport}){
    invite.hidden=hidden||options.parentNode!==invite;
    run.disabled=chooser.disabled=one.disabled=blocked;
    last.hidden=!hasReport||legacy;last.disabled=blocked;
  }
  // A map selection prepares a test only. The Run test button is the sole
  // launcher for a selected road, including when the same road is reapplied.
  function focusTest(scenarioId){
    const option=Array.from(chooser.options).find(item=>item.value===scenarioId);
    const ready=node=>!node.disabled&&!node.closest('[hidden],[inert]')&&
      (node.checkVisibility?.({visibilityProperty:true})??node.getClientRects().length>0);
    if(!option||option.matches(':disabled')||option.hidden||!ready(chooser)||!ready(one))return false;
    chooser.value=scenarioId;describe();one.focus();
    return one.ownerDocument.activeElement===one;
  }
  return {refresh,render,focusTest,focus:()=>run.focus(),dispose(){invite.remove();options.remove();}};
}

// Export only this run's physics evidence. Never copy project contents,
// controller logs or the status API's separate readiness/context snapshot.
export function roadReport(s){
  if(!isRoadTest(s)||s.active||!['passed','failed','interrupted'].includes(s.stage))return null;
  const passed=confirmedLap(s);
  const results=roadRows(s,(_,en)=>en).map(({scenarioId,outcome,assessment})=>{
    const row={scenarioId,outcome,passed:outcome==='passed'};
    if(assessment&&outcome!=='skipped'){
      for(const key of ['trialId','reason','driveFaultReason','vehicleScale','samples','driveIssued','releaseConfirmed','startWheelAngleDeg',
        'wheelStopConfirmed','stopped','stopCommand','simulationPaused','crossed','gateCount','checkpoints','gates',
        'lapTimeS','lapDistanceM','nativeLapDistanceM','totalSimTimeS','totalCourseDistanceM','nativeTotalDistanceM',
        'routeLengthM','stationM','speedMps','maxErrorM','maxAllowedErrorM','headingErrorDeg','headingToleranceDeg',
        'fromFinishM','finishToleranceM','maxTimeS','metrics','limits']){
        if(assessment[key]!==undefined)row[key]=assessment[key];
      }
      const feedback=assessment.guidanceFeedback;
      if(Array.isArray(feedback?.controllers)){
        const {maxSteerGapS,maxPoseGapMs}=feedback;
        const controllers=feedback.controllers.map(({id,startTimeS,endTimeS,dropped})=>({id,startTimeS,endTimeS,dropped}));
        row.guidanceFeedback={controllers,maxSteerGapS,maxPoseGapMs};
      }
      row.lapEndpoint=isTrafficStop(scenarioId)?'brake-trigger':'finish-line';
    }
    return row;
  });
  return {schemaVersion:1,scenarioId:s.scenarioId,guidance:'simulator-pose-to-firmware',time:'simulated-seconds',
    transition:s.transition??null,outcome:passed?'passed':s.stage==='interrupted'?'interrupted':'failed',
    passed,reason:s.reason??(!passed&&s.stage==='passed'?'incomplete-evidence':null),
    stopped:s.stopped,wheelStopConfirmed:s.wheelStopConfirmed,simulationPaused:s.simulationPaused,
    caseCount:results.length,passedCount:results.filter(r=>r.passed).length,vehicleScales:s.vehicleScales,
    totalSimTimeS:s.totalSimTimeS,totalCourseDistanceM:s.totalCourseDistanceM,nativeTotalDistanceM:s.nativeTotalDistanceM,
    results};
}

const stages={
  checking:['检查双主控','Checking controllers'],loading:['装载固件','Loading firmware'],
  starting:['连接底盘','Connecting chassis'],positioning:['重新定位','Repositioning'],
  preparing:['准备起点','Setting up start'],arming:['等待底盘确认','Awaiting drive'],
  driving:['行驶中','Driving'],paused:['已暂停','Paused'],braking:['验证停车','Checking stop'],
  switching:['切换路段','Changing roads'],
};

export function createRoadPanel({create,button,tr,controls,download}){
  const main=create('div',null,'v3-road-progress'),heading=create('strong',null,'v3-road-title'),line=create('div',null,'v3-road-line');
  const meter=create('div',null,'v3-road-meter'),details=create('div',null,'v3-road-review');
  const toggle=button('',()=>expand(details.hidden),'v3-button v3-road-review-toggle');
  const save=button(tr('下载报告','Download'),()=>download('aiesp-'+state.scenarioId+'.json','application/json',
    JSON.stringify(roadReport(state),null,2)),'v3-button v3-road-download');
  save.title=tr('下载本次路测的分项实测记录和判定依据（JSON）','Download measurements and criteria for this run (JSON)');
  heading.setAttribute('role','status');
  meter.setAttribute('role','progressbar');
  meter.setAttribute('aria-label',tr('本次路测进度','Road test progress'));
  details.setAttribute('aria-label',tr('路测分项结果','Individual test results'));
  details.setAttribute('role','region');details.tabIndex=0;
  main.append(heading,meter,line);
  controls.append(toggle,save);
  let state,key;
  function expand(open){
    details.hidden=!open;
    put(toggle,open?tr('收起详情','Hide details'):tr('分项复盘','Review'));
    toggle.setAttribute('aria-expanded',String(open));
  }
  function measures(a){
    const body=create('div',null,'v3-road-measures'),values=create('dl');
    for(const [name,value] of roadMeasurements(a,tr)){
      const cell=create('div');
      cell.append(create('dt',name),create('dd',value));values.append(cell);
    }
    if(values.children.length)body.append(values);
    if(a.gates?.length){
      const table=create('table'),head=table.createTHead().insertRow(),rows=table.createTBody();
      table.setAttribute('aria-label',tr('检查点读数','Gate readings'));
      for(const caption of [tr('检查点','Gate'),tr('累计用时','Time'),tr('车速','Speed'),tr('横偏','Offset')]){
        const th=create('th',caption);th.scope='col';head.append(th);
      }
      for(const g of a.gates){
        const row=rows.insertRow(),name=create('th',gateName(g.id,a.scenarioId,tr));
        name.scope='row';row.append(name);
        for(const value of [fmt(g.elapsedS,'s'),fmt(g.speedMps,'m/s'),fmt(g.offsetM,'m')])row.insertCell().textContent=value;
      }
      body.append(table);
    }
    const info=[];
    if(a.stopped&&a.wheelStopConfirmed)info.push(tr('四轮停稳','Wheel stop verified'));
    if(a.simulationPaused)info.push(tr('已暂停','Paused'));
    if(Number.isFinite(a.vehicleScale))info.push(tr('场地 ','Course ')+a.vehicleScale+'×');
    if(a.trialId)info.push(tr('测试记录 #','Trial #')+a.trialId);
    if(info.length)body.append(create('div',info.join(' · '),'v3-road-proof'));
    const limits=[];
    const add=(name,value,unit='m')=>{if(Number.isFinite(value))limits.push(name+' '+value+' '+unit);};
    add(isTrafficStop(a.scenarioId)?tr('制动触发用时 ≤','Time to trigger ≤'):tr('过线用时 ≤','Time to finish ≤'),a.maxTimeS,'s');
    add(tr('横偏 ≤','Offset ≤'),a.maxAllowedErrorM);
    add(tr('停车距终点 ≤','Stop offset ≤'),a.finishToleranceM);
    add(tr('朝向偏差 ≤','Heading error ≤'),a.headingToleranceDeg,'°');
    const l=a.limits??{};
    add(tr('过弯朝向偏差 ≤','Heading error at gates ≤'),l.turnToleranceDeg,'°');
    add(tr('驻坡 ≥','Hold ≥'),l.holdS,'s');add(tr('爬升 ≥','Climb ≥'),l.minClimbM);
    add(tr('溜车 ≤','Rollback ≤'),l.maxRollbackM);
    add(tr('车道净距 >','Lane margin >'),l.minLaneClearanceM);add(tr('锥桶净距 >','Cone clearance >'),l.minConeClearanceM);
    add(tr('横移 ≥','Shift ≥'),l.minShiftM);add(tr('回正偏差 ≤','Return error ≤'),l.maxReturnErrorM);
    add(tr('触发车速 ≥','Trigger speed ≥'),l.minTriggerSpeedMps,'m/s');
    add(tr('响应 ≤','Response ≤'),l.maxReactionTimeS,'s');
    add(tr('制动距离 ≤','Braking distance ≤'),l.maxBrakingDistanceM);
    add(tr('最小净距 ≥','Min clearance ≥'),l.minGapM);add(tr('停车净距 ≤','Final clearance ≤'),l.maxStoppingGapM);
    add(tr('稳速目标','Cruise target'),l.targetSpeedMps,'m/s');add(tr('速度偏差 ≤','Speed error ≤'),l.maxSpeedErrorMps,'m/s');
    add(tr('稳速时间 ≥','Cruise duration ≥'),l.minSteadySeconds,'s');
    add(tr('停止线净距 >','Stop line gap >'),l.minStopLineGapM);
    add(tr('停止线净距 ≥','Stop line gap ≥'),l.minLineGapM);add(tr('停车距停止线 ≤','Final line gap ≤'),l.maxLineGapM);
    add(tr('让行时车速 ≤','Yield speed ≤'),l.maxYieldSpeedMps,'m/s');
    add(tr('桥下净空 ≥','Underpass clearance ≥'),l.minDeckClearanceM);
    add(tr('桥面高度 ≥','Deck height ≥'),l.minDeckHeightM);
    add(tr('护栏净距 >','Barrier margin >'),l.minGuardrailClearanceM);add(tr('倾角 ≤','Tilt ≤'),l.maxTiltDeg,'°');
    add(tr('隧道全长','Tunnel length'),l.coveredDistanceM);
    add(tr('侧墙净距 >','Wall clearance >'),l.minWallClearanceM);add(tr('顶部净距 >','Overhead clearance >'),l.minRoofClearanceM);
    add(tr('车尾驶出 >','Rear past exit >'),l.minExitClearanceM);
    if(limits.length)body.append(create('div',limits.join(' · '),'v3-road-limits'));
    if(a.scenarioId==='pedestrian-crosswalk')body.append(create('div',tr(
      '仿真器根据车辆和行人的位置、速度判断是否需要让行。车辆须在行人进入本车道前至少 0.2 秒停稳，等到行人走到对面。',
      'Simulator positions and speeds trigger yielding. Stop at least 0.2 s before the pedestrian enters the lane and wait for them to reach the other side.'),'v3-road-limits'));
    if(a.scenarioId==='tunnel-entry')body.append(create('div',tr(
      '验证整车能否安全通过隧道，未测相机曝光或视觉识别。','Checks physical clearance through the tunnel. Exposure and visual perception are untested.'),'v3-road-limits'));
    if(a.scenarioId==='lead-braking')body.append(create('div',tr(
      '制动响应从前车刹车算到本车持续降速至少 10%。制动距离从发出停车指令算到停稳。',
      'Response starts when the lead vehicle brakes and ends at a sustained 10% drop in speed. Braking distance runs from the stop command to rest.'),'v3-road-limits'));
    if(Number.isFinite(a.metrics?.minWheelCentreClearanceM))body.append(create('div',tr(
      '轮心距离量到标线内缘，未计入轮胎宽度。','Wheel-centre clearance is measured to the inner edge of the marking and excludes tyre width.'),'v3-road-limits'));
    if(a.metrics?.envelope==='wheel-poses')body.append(create('div',tr(
      '净距按车身和四个车轮的外轮廓计算，包含转向时扫过的范围。',
      'Clearance accounts for the body and all four tyres, including their path during steering.'),'v3-road-limits'));
    return body;
  }
  function review(rows){
    if(rows.length===1&&rows[0].assessment&&!rows[0].assessment.active){
      details.replaceChildren(measures(rows[0].assessment));
      return;
    }
    const previous=new Set(Array.from(details.querySelectorAll('details[open]'),el=>el.dataset.scenario));
    details.replaceChildren(...rows.map(({scenarioId,label,outcome,detail,assessment:a},i)=>{
      const measured=a&&['passed','failed','interrupted'].includes(outcome);
      const item=create(measured?'details':'div',null,'v3-road-row'),row=create(measured?'summary':'div');
      item.dataset.scenario=scenarioId;item.dataset.outcome=outcome;
      row.append(create('strong',(i+1)+'. '+label),create('b',outcomeLabel(outcome,tr)));
      if(detail&&outcome!=='running')row.append(create('span',detail));
      item.append(row);
      if(measured){
        item.open=rows.length===1||previous.has(scenarioId);
        item.append(measures(a));
        item.addEventListener('toggle',()=>{
          if(item.open&&!details.hidden)details.scrollTop+=item.getBoundingClientRect().top-details.getBoundingClientRect().top;
        });
      }
      return item;
    }));
    if(rows.length>1)details.append(create('p',tr('每段开始前重新定位到起点，换段不计入里程。点击已测路段可查看数据。',
      'Each road starts from a reset. Distances exclude resets. Select a tested road for readings.')));
  }
  function readings(now){
    if(!now?.samples||!Number.isFinite(now.stationM))return tr(
      '每段重新定位到起点，由仿真器引导转向。','Resets at each start. Simulator-guided steering.');
    // Traffic stops are event-driven. The route end is a safety boundary.
    const position=now.scenarioId==='pedestrian-crosswalk'?
      [tr('距停止线 ','Stop line ')+fmt(now.metrics?.lineGapM,'m'),
        now.metrics?.roadCleared?tr('行人已通过','Pedestrian clear'):tr('行人已走 ','Pedestrian travel ')+fmt(now.metrics?.pedestrianTravelM,'m')]:
      now.scenarioId==='lead-braking'?
      [fmt(now.totalCourseDistanceM,'m'),tr('最小净距 ','Min gap ')+fmt(now.metrics?.minGapM,'m')]:
      [tr('本段 ','')+now.stationM.toFixed(2)+' / '+fmt(now.routeLengthM,'m'),
        tr('检查点 ','Gates ')+now.checkpoints+'/'+now.gateCount];
    return [...position,tr('场地速度 ','Course speed ')+fmt(now.speedMps,'m/s'),fmt(now.totalSimTimeS,'s')].join(' · ');
  }
  function render(s){
    main.hidden=toggle.hidden=!s;
    if(!s){
      if(state){details.replaceChildren();meter.replaceChildren();}
      save.hidden=details.hidden=true;state=key=null;return;
    }
    const series=s.scenarioId===roadSeries,now=series?s.currentResult:s;
    const rows=roadRows(s,tr),index=series?s.caseIndex:0;
    const valid=!s.active&&confirmedLap(s);
    const count=(index+1)+'/'+rows.length,route=rows[index]?.label??lapTitle(s,tr);
    if(s.active){
      const phase=now?.waitingForClearance?tr('停车让行','Waiting for pedestrian'):
        s.stage==='driving'&&now?.vehicleScale?tr('场地 '+now.vehicleScale+'×',now.vehicleScale+'× course'):tr(...stages[s.stage]);
      put(heading,[series?count:'',route,phase].filter(Boolean).join(' · '));
      const next=rows[index+1];
      const message=s.stage==='switching'&&next?tr('已停稳，即将重新定位到 ','Stopped. Resetting to ')+next.label:readings(now);
      put(line,message);
    }else{
      put(heading,roadVerdict(s,rows,tr));
      put(line,valid?[tr('四轮停稳，仿真已暂停','Wheels stopped, paused'),fmt(s.totalSimTimeS,'s'),fmt(s.totalCourseDistanceM,'m')].join(' · '):
        (series?count+' '+route+' · ':'')+lapProblem(s,tr));
    }
    const progress=Math.max(0,Math.min(100,Math.floor((s.progress??0)*100)));
    meter.setAttribute('aria-valuenow',String(progress));
    meter.setAttribute('aria-valuetext',heading.textContent+' · '+progress+'%');
    const nextKey=[s.scenarioId,s.active,...rows.map(r=>r.outcome)].join('|');
    if(key!==nextKey){
      if(!state||state.active!==s.active){
        const height=controls.closest('.v3-scene-panel')?.clientHeight??controls.ownerDocument.defaultView.innerHeight;
        expand(!s.active&&height>=480);
      }
      review(rows);
      meter.replaceChildren(...rows.map(r=>{
        const step=create('span');step.dataset.outcome=r.outcome;
        step.title=r.label+' · '+outcomeLabel(r.outcome,tr);
        return step;
      }));
      key=nextKey;
    }
    const step=meter.children[index];
    if(step)step.style.setProperty('--part',Math.round((now?.progress??0)*100)+'%');
    details.hidden=toggle.getAttribute('aria-expanded')!=='true';
    toggle.hidden=!series&&s.active;
    save.hidden=s.active;
    state=s;
  }
  return {main,details,render};
}
