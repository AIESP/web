const reasons={
  'assets':['场地加载超时，请检查网络并重试。','Course loading timed out. Check the connection and retry.'],
  'link-down':['请在「环境与设备工具」恢复控制链路。','Reconnect the control link in Environment and tools.'],
  'manual-drive':['正在手动驾驶，请先停车。','Stop manual driving first.'],
  'recording':['请先结束场地测试记录。','Finish the active course recording first.'],
  'timeline-recording':['请先在事件时间轴结束录制。','Finish recording in the event timeline first.'],
  'other-venue':['请先切换到地面场地。','Select the ground playground first.'],
  'unsupported':['需要 StackChan 和 Core2 双主控及对应底盘。','Use a StackChan and Core2 pair with a compatible chassis.'],
  'old-firmware':['当前固件缺少绕圈指令。新版示例会另存为独立项目，自带双主控固件，无需编译。','This firmware lacks guided steering. The new example opens separately and includes both prebuilt binaries. No build required.'],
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
  const reason=s.reason||s.block;
  const text=tr(...(Object.hasOwn(reasons,reason)?reasons[reason]:reasons.runtime));
  return text+(s.stopped?tr(' 已停稳。',' Stopped.'):s.driveIssued?tr(' 请检查底盘是否停稳。',' Check that the chassis stopped.'):'');
}

// Tool cards stay visible even if the next model turn is empty. Derive their
// text from this call only, never from the current or a previous project.
export function lapEvidence(s,tr){
  if(!s)return [];
  if(s.stage==='idle'&&s.canStart)return [tr('仿真 → 场景 → 跑一圈，自动选择场地。','Simulate → Scene → Run one lap selects the course automatically.')];
  if(s.stage==='idle'&&s.block==='old-firmware'){
    const id=s.currentCourse?.playgroundId;
    const path=id&&id!=='ground'?tr('项目 → 新建项目 → Stackoma V6','Project → New → Stackoma V6'):
      tr('仿真 → 场景 → ','Simulate → Scene → ')+(id==='ground'?tr('新建绕圈示例','New lap example'):tr('用新版示例新建项目','New example project'));
    return [lapProblem(s,tr),path];
  }
  if(s.stage==='failed'||s.stage==='interrupted'||(s.stage==='idle'&&s.block))return [lapProblem(s,tr)];
  if(!s.passed||!Number.isFinite(s.lapTimeS)||!Number.isFinite(s.lapDistanceM))return [];
  const scale=Number.isFinite(s.vehicleScale)?' ('+s.vehicleScale+'×)':'';
  const lines=[tr('过线 ','Lap ')+s.lapTimeS.toFixed(2)+' s · '+tr('场地 ','Course ')+s.lapDistanceM.toFixed(2)+' m'+scale];
  if(s.stopped&&s.wheelStopConfirmed&&Number.isFinite(s.fromStartM)){
    lines.push(tr('四轮停稳 · 距起点 ','Wheels stopped · From start ')+s.fromStartM.toFixed(2)+' m');
  }
  return lines;
}

export function confirmedLap(s){
  return s?.stage==='passed'&&s.passed===true&&s.stopped===true&&s.wheelStopConfirmed===true&&
    [s.lapTimeS,s.lapDistanceM,s.fromStartM].every(Number.isFinite)&&s.lapTimeS>0;
}

// Use the measured crossing, stop and distance fields directly. The
// unscaled distance at the line excludes the braking distance.
export function lapReadings(s,tr){
  if(!confirmedLap(s))return [];
  const scale=Number.isFinite(s.vehicleScale)?' · '+s.vehicleScale+'×':'';
  return [
    [tr('过线用时','Crossing'),s.lapTimeS,'s'],
    [tr('含制动用时','Including braking'),s.totalSimTimeS,'s'],
    [tr('场地单圈','Course lap')+scale,s.lapDistanceM,'m'],
    [tr('原尺寸单圈','Unscaled lap'),s.nativeLapDistanceM,'m',3],
    [tr('最大径向偏差','Max radial error'),s.maxErrorM,'m'],
    [tr('停车距起点','Stop offset'),s.fromStartM,'m'],
  ].filter(([,v])=>Number.isFinite(v)).map(([label,v,unit,digits=2])=>[label,v.toFixed(digits)+' '+unit]);
}

// Ground the model in the same crossing and parking measurements as the UI.
// In a finished trial speedMps is a near-zero sample taken at rest.
export function lapModelNote(s,chinese){
  if(!confirmedLap(s))return '';
  const tr=(zh,en)=>chinese?zh:en;
  const average=(s.lapDistanceM/s.lapTimeS).toFixed(3);
  return [
    tr('实测圈速为单圈过线用时。','Lap time is the crossing time.'),
    ...lapEvidence(s,tr),
    ...(Number.isFinite(s.nativeLapDistanceM)?[tr('设备原尺寸里程 ','Unscaled lap distance ')+s.nativeLapDistanceM.toFixed(3)+' m']:[]),
    ...(Number.isFinite(s.totalSimTimeS)?[tr('含制动用时 ','Including braking ')+s.totalSimTimeS.toFixed(2)+' s']:[]),
    tr('单圈场地均速 ','Mean course speed ')+average+' m/s.',
    tr('工作台会显示实测结果。简短汇报，每项只引用一次。请勿重新换算里程或显示内部图片 ID。',
       'The workbench shows the measurements. Keep the summary brief. Quote each figure once. Do not recalculate distances or print internal image IDs.'),
    tr('speedMps 是停车时的瞬时读数。请用用户的语言汇报这些数据，不要重新发车。仅当用户要求照片时，先按 lapPhoto 拍摄。',
       'speedMps is the reading at rest. Report these measurements in the user’s language. Do not start another run. Only if the user requested a photo, use lapPhoto first.'),
  ].join('\n');
}
