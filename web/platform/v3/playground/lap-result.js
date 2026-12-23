import {hairpinCourse as bend} from './hairpin-course.js';
import {confirmedRoad,formatRoad,isRoadTest,lapTitle,outcomeLabel,roadCaseRows,roadMeasurements,roadReasons}
  from '../examples/stackoma-v6/road-ui-results.js';

export {isRoadTest,lapTitle};

const isBend=s=>(s?.scenarioId??s?.plannedOnStart?.scenarioId)===bend.id;
const bendReasons={
  'wrong-way':['检测到倒退或驶向相反方向。','Reversal or wrong heading detected.'],
  'off-course':['底盘中心偏离线路超过 0.75 m。','Chassis centre more than 0.75 m off line.'],
  'off-road':['底盘高度或倾角异常，请检查车辆姿态。','Check the chassis height and tilt.'],
  'exit-heading':['过线后车头与出口方向偏差超过 12°。','More than 12° off the exit heading after crossing.'],
  'finish-missed':['未过终点或停车距终点超过 1 m。','Finish missed or stopped more than 1 m from the finish.'],
  'timeout':['110 秒内未通过终点。','Did not cross the line within 110 s.'],
  'cancelled':['已取消发卡弯测试。','Hairpin test cancelled.'],
};
const driveFaultReasons={
  2:['底盘因控制指令超时而停止，请检查两块主控的串口记录。','Drive disabled after command timeout. Check both serial logs.'],
  3:['控制会话已变化，底盘停止驱动。','Control session changed. Drive disabled.'],
  4:['底盘未收到完整反馈，请检查四轮、IMU 和 PWM。','Incomplete feedback. Check the wheels, IMU and PWM.'],
  5:['固件已禁止驱动，请检查底盘串口记录。','Firmware drive lock. Check the chassis serial log.'],
};
const reasons={
  'assets':['场地加载超时，请检查网络并重试。','Course loading timed out. Check the connection and retry.'],
  'link-down':['请在「环境与设备工具」恢复控制链路。','Reconnect the control link in Environment and tools.'],
  'manual-drive':['正在手动驾驶，请先停车。','Stop manual driving first.'],
  'recording':['请先结束场地测试记录。','Finish the active course recording first.'],
  'timeline-recording':['请先在事件时间轴结束录制。','Finish recording in the event timeline first.'],
  'other-venue':['请先切换到地面场地。','Select the ground playground first.'],
  'unsupported':['需要 StackChan 和 Core2 双主控及对应底盘。','Use a StackChan and Core2 pair with a compatible chassis.'],
  'old-firmware':['当前固件不支持引导转向。新版示例会另存为独立项目，自带双主控固件，无需编译。','This firmware lacks guided steering. The new example opens separately and includes both prebuilt binaries. No build required.'],
  'no-firmware':['两块主控未就绪，请检查固件与串口输出。','Check both firmware images and their serial output.'],
  'no-ack':['底盘未确认行驶，请检查控制链路。','No drive acknowledgement. Check the control link.'],
  'no-pose':['未收到底盘位置，请检查机械结构。','No chassis pose. Check the assembly.'],
  'wrong-start':['起点位置或朝向不符。','Invalid starting pose or heading.'],
  'unstable-start':['车身未在起点停稳。','The vehicle did not settle at the start.'],
  'course-changed':['场地、主控或项目已改变。','The course, controllers or project changed.'],
  'drive-fault':['底盘已停止驱动，请检查供电、轮速与 IMU。','Drive fault. Check power, wheel feedback and IMU.'],
  'interrupted':['固件已中断行驶，请检查控制链路。','Firmware interrupted the drive. Check the control link.'],
  'discontinuous':['轨迹采样中断，请保持页面在前台。','Sampling interrupted. Keep the tab visible.'],
  'wrong-way':['车辆未按逆时针行驶。','The vehicle reversed direction.'],
  'off-course':['偏离中心线超过 1.15 m。','More than 1.15 m from the centreline.'],
  'finish-missed':['停车位置超出起点 0.8 m 范围。','Stopped more than 0.8 m from the start.'],
  'stop-unconfirmed':['未确认停稳。','Stop not verified.'],
  'timeout':['70 秒内未通过终点。','Did not cross the line within 70 s.'],
  'stalled':['未检测到持续运动，请检查仿真状态和驱动轮。','Motion stalled. Check the simulation and wheels.'],
  'paused':['仿真已暂停。','Simulation paused.'],
  'cancelled':['已取消本次绕圈。','Lap cancelled.'],
  'runtime':['请检查项目固件和仿真状态。','Check the project firmware and runtime.'],
};

export function lapProblem(s,tr){
  if(['road-series','hairpin','grade-control'].includes(s.scenarioId??s.plannedOnStart?.scenarioId)&&
      (s.reason||s.block)==='old-firmware')return tr('坡道测试需要两块主控都支持驻坡和爬坡指令。用新版示例新建项目会保留原项目和固件。',
        'Hill tests require PARK and CLIMB on both controllers. A new example preserves the original project and firmware.');
  if(isRoadTest(s)&&s.stage==='passed'&&!confirmedRoad(s)){
    return tr('实测记录不完整，无法确认通过。','Incomplete measurements. Pass not verified.');
  }
  const reason=s.reason||s.block;
  const current=s.scenarioId==='road-series'&&s.currentResult?s.currentResult:s;
  if(reason==='cancelled'&&current!==s&&confirmedRoad(current)){
    return tr('本段已停稳，在下一段发车前中止。','Stopped at the end of this section. Cancelled before the next start.');
  }
  const messages=isRoadTest(s)&&Object.hasOwn(roadReasons,reason)?roadReasons:
    isBend(s)&&Object.hasOwn(bendReasons,reason)?bendReasons:reasons;
  const text=reason==='drive-fault'&&Object.hasOwn(driveFaultReasons,current.driveFaultReason)?
    tr(...driveFaultReasons[current.driveFaultReason]):tr(...(Object.hasOwn(messages,reason)?messages[reason]:reasons.runtime));
  if(isRoadTest(s)&&current.driveIssued===false&&s.stage!=='idle'){
    if(reason==='lane-departure')return tr('起点车身超出车道，未发车。','The vehicle was outside its lane at the start. No drive was issued.');
    return tr('未发车。','Did not start. ')+text;
  }
  const stopped=current.stopped&&(!isRoadTest(s)||current.wheelStopConfirmed);
  return text+(stopped?tr(' 已停稳。',' Stopped.'):current.driveIssued?tr(' 请检查底盘是否停稳。',' Check that the chassis stopped.'):'');
}

export function roadRows(s,tr){
  return roadCaseRows(s,tr,lapProblem);
}

export function roadVerdict(s,rows,tr){
  const title=lapTitle(s,tr),valid=confirmedRoad(s),series=s.scenarioId==='road-series';
  if(!valid&&s.stage==='passed')return title+' · '+tr('结果待核实','Unverified');
  const outcome=valid?'passed':s.stage==='interrupted'?'interrupted':'failed';
  const passed=rows.filter(row=>row.outcome==='passed').length;
  return [title,series&&valid?'':outcomeLabel(outcome,tr),
    series?passed+'/'+rows.length+tr(' 项通过',' passed'):''].filter(Boolean).join(' · ');
}

function roadEvidence(s,tr){
  const title=lapTitle(s,tr),series=(s.scenarioId??s.plannedOnStart?.scenarioId)==='road-series';
  const rows=roadRows(s,tr);
  if(s.stage==='idle'){
    if(!s.canStart)return [lapProblem(s,tr)];
    return [tr('仿真 → 场景 → ','Simulate → Scene → ')+title+(series?
      tr(`，依次测试 ${rows.length} 段道路，每段重新定位。`,` runs ${rows.length} tests, resetting at each start.`):
      tr(' → 跑单项，自动定位到该段起点。',' → Run test resets to this start.'))];
  }
  if(s.active){
    const index=series?s.caseIndex:0;
    return [[title,series?(index+1)+'/'+rows.length+' '+rows[index]?.label:'',
      s.stage==='switching'?tr('重新定位','Repositioning'):s.stage==='paused'?tr('已暂停','Paused'):tr('进行中','Running')].filter(Boolean).join(' · ')];
  }
  const valid=confirmedRoad(s),lines=[roadVerdict(s,rows,tr)];
  if(!valid)lines.push(lapProblem(s,tr));
  if(series)lines.push(...rows.map(row=>[row.label,row.assessment?.vehicleScale?row.assessment.vehicleScale+'×':'',
    outcomeLabel(row.outcome,tr),row.detail].filter(Boolean).join(' · ')));
  else if(valid)lines.push(rows[0].detail);
  if(valid)lines.push(tr('含制动 ','Including braking ')+formatRoad(s.totalSimTimeS,'s')+
    tr(' · 场地里程 ',' · Course ')+formatRoad(s.totalCourseDistanceM,'m')+(series?'':' ('+s.vehicleScale+'×)')+
    tr(' · 四轮停稳，仿真已暂停',' · Wheel stop verified, simulation paused'));
  return lines;
}

// Tool cards stay visible even if the next model turn is empty. Derive their
// text from this call only, never from the current or a previous project.
export function lapEvidence(s,tr){
  if(!s)return [];
  if(s.stage==='idle'&&s.block==='old-firmware'){
    const id=s.currentCourse?.playgroundId;
    const path=id&&id!=='ground'?tr('项目 → 新建项目 → Stackoma V6','Project → New → Stackoma V6'):
      tr('仿真 → 场景 → 用新版示例新建项目','Simulate → Scene → New example project');
    return [lapProblem(s,tr),path];
  }
  if(isRoadTest(s))return roadEvidence(s,tr);
  if(s.stage==='idle'&&s.canStart&&isBend(s))return [tr('仿真 → 场景 → 平地发卡弯 → 跑单项。','Simulate → Scene → Flat hairpin → Run test.')];
  if(s.stage==='idle'&&s.canStart)return [tr('仿真 → 场景 → 定圆 → 跑单项。','Simulate → Scene → Circle → Run test.')];
  if(s.stage==='failed'||s.stage==='interrupted'||(s.stage==='idle'&&s.block))return [lapProblem(s,tr)];
  if(isBend(s)){
    if(!confirmedLap(s))return [];
    return [tr('发卡弯过线 ','Hairpin finish ')+s.lapTimeS.toFixed(2)+' s · '+tr('场地 ','Course ')+s.lapDistanceM.toFixed(2)+' m ('+bend.scale+'×)',
      tr('检查点 3/3 · 最大横向偏差 ','3/3 gates · Max lateral error ')+s.maxErrorM.toFixed(2)+' m',
      tr('四轮停稳 · 距终点 ','Wheels stopped · From finish ')+s.fromFinishM.toFixed(2)+' m'];
  }
  if(!s.passed||!Number.isFinite(s.lapTimeS)||!Number.isFinite(s.lapDistanceM))return [];
  const scale=Number.isFinite(s.vehicleScale)?' ('+s.vehicleScale+'×)':'';
  const lines=[tr('过线 ','Lap ')+s.lapTimeS.toFixed(2)+' s · '+tr('场地 ','Course ')+s.lapDistanceM.toFixed(2)+' m'+scale];
  if(s.stopped&&s.wheelStopConfirmed&&Number.isFinite(s.fromStartM)){
    lines.push(tr('四轮停稳 · 距起点 ','Wheels stopped · From start ')+s.fromStartM.toFixed(2)+' m');
  }
  return lines;
}

export function confirmedLap(s){
  if(isRoadTest(s))return confirmedRoad(s);
  if(s?.stage!=='passed'||s.passed!==true||s.reason||s.stopped!==true||s.wheelStopConfirmed!==true||
      ![s.lapTimeS,s.lapDistanceM].every(Number.isFinite)||s.lapTimeS<=0||s.lapDistanceM<=0)return false;
  if(!isBend(s))return (s.scenarioId===undefined||s.scenarioId==='circle-lap')&&Number.isFinite(s.fromStartM);
  return s.simulationPaused===true&&s.crossed===true&&s.checkpoints===3&&s.vehicleScale===bend.scale&&
    s.lapTimeS<=bend.maxTimeS&&s.lapDistanceM>=bend.lengthM-Math.PI*bend.maxOffsetM-.45&&
    [s.fromFinishM,s.headingErrorDeg,s.maxErrorM].every(Number.isFinite)&&
    s.fromFinishM>=0&&s.fromFinishM<=bend.finishToleranceM&&Math.abs(s.headingErrorDeg)<=bend.headingToleranceDeg&&
    s.maxErrorM>=0&&s.maxErrorM<=bend.maxOffsetM&&s.gates?.length===3&&
    ['entry','apex','exit'].every((id,i)=>{
      const gate=s.gates[i];
      return gate?.id===id&&Number.isFinite(gate.elapsedS)&&gate.elapsedS>(i?s.gates[i-1].elapsedS:0)&&
        gate.elapsedS<s.lapTimeS&&Number.isFinite(gate.speedMps)&&gate.speedMps>=0&&
        Number.isFinite(gate.offsetM)&&Math.abs(gate.offsetM)<=s.maxErrorM;
    });
}

// Use the measured crossing, stop and distance fields directly. The
// unscaled distance at the line excludes the braking distance.
export function lapReadings(s,tr){
  if(!confirmedLap(s))return [];
  if(s.scenarioId==='road-series')return [
    [tr('累计仿真用时','Total sim time'),formatRoad(s.totalSimTimeS,'s')],
    [tr('累计场地里程','Total course distance'),formatRoad(s.totalCourseDistanceM,'m')],
    [tr('累计原尺寸里程','Total native distance'),formatRoad(s.nativeTotalDistanceM,'m',3)],
    ...roadRows(s,tr).map(row=>[row.label+' · '+row.assessment.vehicleScale+'×',row.detail]),
  ];
  if(isRoadTest(s))return roadMeasurements(s,tr);
  const scale=Number.isFinite(s.vehicleScale)?' · '+s.vehicleScale+'×':'';
  const hairpin=isBend(s);
  return [
    [tr('过线用时','Crossing'),s.lapTimeS,'s'],
    [tr('含制动用时','Including braking'),s.totalSimTimeS,'s'],
    [(hairpin?tr('过线里程','Path to finish'):tr('场地单圈','Course lap'))+scale,s.lapDistanceM,'m'],
    [hairpin?tr('原尺寸里程','Unscaled distance'):tr('原尺寸单圈','Unscaled lap'),s.nativeLapDistanceM,'m',3],
    [hairpin?tr('最大横向偏差','Max lateral error'):tr('最大径向偏差','Max radial error'),s.maxErrorM,'m'],
    hairpin?[tr('停车距终点','From finish'),s.fromFinishM,'m']:[tr('停车距起点','Stop offset'),s.fromStartM,'m'],
    ...(hairpin?[
      [tr('进弯','Entry'),s.gates[0].elapsedS,'s'],[tr('弯心','Apex'),s.gates[1].elapsedS,'s'],
      [tr('出弯','Exit'),s.gates[2].elapsedS,'s'],[tr('停车朝向偏差','Final heading error'),Math.abs(s.headingErrorDeg),'°'],
    ]:[]),
  ].filter(([,v])=>Number.isFinite(v)).map(([label,v,unit,digits=2])=>[label,v.toFixed(digits)+' '+unit]);
}

// Ground the model in the same crossing and parking measurements as the UI.
// In a finished trial speedMps is a near-zero sample taken at rest.
export function lapModelNote(s,chinese){
  const tr=(zh,en)=>chinese?zh:en;
  if(isRoadTest(s)&&s.stage==='idle')return [
    ...lapEvidence(s,tr),
    tr('尚未发车。用户只询问准备情况时，说明能否运行及原因。不要自动切换项目。',
      'No drive started. For a readiness question, explain whether the test can run and why. Do not switch projects automatically.'),
  ].join('\n');
  if(isRoadTest(s))return [
    ...lapEvidence(s,tr),
    tr('仿真器根据底盘位姿引导双主控固件。每段在起点重新定位，按项计量。按各项比例读取里程，区分未执行和未通过，只报告本次核实的结果，勿自行再次发车。',
      'The simulator guides both controllers from chassis pose. Each section starts from a separate reset and uses its own scale. Distinguish skipped from failed tests. Report only verified results from this call. Do not start another run.'),
  ].join('\n');
  if(!confirmedLap(s))return '';
  const average=(s.lapDistanceM/s.lapTimeS).toFixed(3);
  return [
    isBend(s)?tr('平地右转发卡弯，仿真器根据底盘位姿引导固件转向。','Flat right hairpin. The simulator guides the firmware using the chassis pose.'):
      tr('实测圈速为单圈过线用时。','Lap time is the crossing time.'),
    ...lapEvidence(s,tr),
    ...(Number.isFinite(s.nativeLapDistanceM)?[tr('设备原尺寸里程 ','Unscaled lap distance ')+s.nativeLapDistanceM.toFixed(3)+' m']:[]),
    ...(Number.isFinite(s.totalSimTimeS)?[tr('含制动用时 ','Including braking ')+s.totalSimTimeS.toFixed(2)+' s']:[]),
    (isBend(s)?tr('过线前场地均速 ','Mean speed to finish '):tr('单圈场地均速 ','Mean course speed '))+average+' m/s.',
    tr('工作台会显示实测结果。简短汇报，每项只引用一次。请勿重新换算里程或显示内部图片 ID。',
       'The workbench shows the measurements. Keep the summary brief. Quote each figure once. Do not recalculate distances or print internal image IDs.'),
    tr('speedMps 是停车时的瞬时读数。请用用户的语言汇报这些数据，不要重新发车。仅当用户要求照片时，先按 lapPhoto 拍摄。',
       'speedMps is the reading at rest. Report these measurements in the user’s language. Do not start another run. Only if the user requested a photo, use lapPhoto first.'),
  ].join('\n');
}
