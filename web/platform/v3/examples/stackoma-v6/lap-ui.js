import {circleCourse as course} from '../../playground/circle-course.js';

const reasons={
  'assets':['场地加载超时，请检查网络并重试。','Course loading timed out. Check the connection and retry.'],
  'link-down':['请在「环境与设备工具」恢复控制链路。','Reconnect the control link in Environment and tools.'],
  'manual-drive':['正在手动驾驶，请先停车。','Stop manual driving first.'],
  'recording':['请先结束场地测试记录。','Finish the active course recording first.'],
  'other-venue':['请先切换到地面场地。','Select the ground playground first.'],
  'unsupported':['需要 StackChan 和 Core2 双主控及对应底盘。','Use a StackChan and Core2 pair with a compatible chassis.'],
  'old-firmware':['当前固件缺少绕圈指令。新版示例会另存为独立项目。','This firmware lacks guided steering. Open a new copy of the example.'],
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
const stages={
  checking:['检查主控与链路','Checking controllers'],
  loading:['装载双主控固件','Loading firmware'],
  starting:['等待底盘连接','Connecting chassis'],
  positioning:['准备起点','Setting up the start'],
  preparing:['准备场地与车辆','Preparing course and vehicle'],
  arming:['等待底盘确认','Awaiting drive'],
  driving:['定圆绕圈','Guided lap'],
  paused:['绕圈已暂停','Lap paused'],
  braking:['等待停稳','Braking'],
  passed:['绕圈通过','Lap passed'],
  failed:['未通过','Not passed'],
  interrupted:['已中止','Interrupted'],
};

function plotRoute(doc){
  const make=(tag,attrs)=>{
    const node=doc.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
    return node;
  };
  const svg=make('svg',{viewBox:'-8 -8 16 16','aria-hidden':true,class:'v3-lap-plot'});
  const {radiusM:r}=course;
  const path=make('polyline',{fill:'none',stroke:'currentColor','stroke-width':.56,'stroke-linecap':'round','stroke-linejoin':'round'});
  const car=make('circle',{cx:r,cy:0,r:.96,fill:'currentColor',stroke:'var(--panel,white)','stroke-width':.32});
  const gates=[1,2,3].map(i=>make('circle',{cx:r*Math.cos(i*Math.PI/2),cy:-r*Math.sin(i*Math.PI/2),r:.63}));
  svg.append(make('circle',{cx:0,cy:0,r,fill:'none',stroke:'var(--line)','stroke-width':1.4}),
    make('circle',{cx:0,cy:0,r,fill:'none',stroke:'var(--muted)','stroke-dasharray':'.75 .75','stroke-width':.22}),
    make('path',{d:'M3.8 0h3.4',stroke:'var(--ink)','stroke-width':.32}),path,...gates,car);
  function draw(points,count){
    const xy=points.map(({x,z})=>[(x-course.x).toFixed(3),(z-course.z).toFixed(3)]);
    path.setAttribute('points',xy.join(' '));
    const [x,z]=xy.at(-1)??[r,0];
    car.setAttribute('cx',x);car.setAttribute('cy',z);
    gates.forEach((g,i)=>g.setAttribute('fill',i<count?'currentColor':'var(--muted)'));
  }
  draw([],0);
  return {svg,draw};
}

export function lapCsv(points){
  return ['time_s,course_x_m,course_z_m,course_speed_m_s,radial_error_m',
    ...points.map(({timeS,x,z,speedMps})=>[
      timeS-points[0].timeS,x,z,speedMps,Math.abs(Math.hypot(x-course.x,z-course.z)-course.radiusM),
    ].map(n=>Number.isFinite(n)?n.toFixed(5):'').join(','))].join('\r\n')+'\r\n';
}

export function mountLapUI({bar,actions,workbench,lap,create,button,tr,execute,project}){
  const doc=bar.ownerDocument,win=doc.defaultView;
  const scene=workbench.mounts.sceneEmpty;
  const title=tr('跑一圈','Run one lap');
  const description=tr('切换到定圆试验区，按 10 倍比例从起点发车，过线停稳后暂停仿真。',
    'Reset to the circular test pad at 10× scale. Brake at the finish and pause the simulation.');
  let state=lap.status(),dismissed=false,manual=false;
  function start(){
    dismissed=false;
    return execute('playground_lap_run',{scenarioId:course.id});
  }
  const run=button(title,start,'v3-button v3-primary v3-lap-launch');
  run.title=description;
  actions.prepend(run);
  const invite=create('div',null,'v3-lap-invite'),copy=create('div');
  const launch=button(title,start,'v3-button v3-primary');
  launch.title=description;
  copy.append(create('strong',tr('定圆绕圈 · 双主控联动','Guided lap · two controllers')),
    create('span',tr('自动装载固件，逆时针通过 3 个检查点，停稳后暂停仿真。约 40 秒。','Load firmware and pass three gates counterclockwise. Pauses after stopping. About 40 s.')));
  invite.append(plotRoute(doc).svg,copy,launch);
  scene?.querySelector('.v3-course-intro')?.after(invite);
  const panel=create('div',null,'v3-lap-panel'),map=plotRoute(doc);
  const summary=create('div',null,'v3-lap-summary'),heading=create('strong'),sub=create('span');
  heading.setAttribute('role','status');heading.setAttribute('aria-live','polite');
  summary.append(heading,sub);
  const stats=create('div',null,'v3-lap-stats');
  function metric(label){
    const cell=create('div'),number=create('strong','—'),caption=create('span',label);
    cell.append(caption,number);stats.append(cell);
    return {number,caption};
  }
  const timer=metric(tr('仿真用时','Sim time')),distance=metric(tr('场地里程','Course')),
    error=metric(tr('最大偏差','Max error')),delta=metric(tr('车速','Speed'));
  const controls=create('div',null,'v3-lap-actions');
  const stop=button(tr('停车','Stop'),()=>execute('playground_lap_stop',{scope:'lap'}),'v3-button v3-lap-stop');
  const rerun=button(tr('再跑一圈','Run again'),start,'v3-button v3-primary');
  const resume=button(tr('继续','Resume'),()=>execute('run_start'),'v3-button v3-primary');
  const fresh=button(tr('用新版示例新建项目','New example project'),()=>workbench.newLapProject(),'v3-button v3-primary');
  const restore=button(tr('恢复链路并重试','Reconnect and retry'),async()=>{
    restore.disabled=true;
    try{
      await execute('run_radio_link',{id:'control-radio',enabled:true});
      await start();
    }finally{restore.disabled=false;}
  },'v3-button v3-primary');
  const save=button(tr('轨迹 CSV','Path CSV'),()=>{
    const url=win.URL.createObjectURL(new win.Blob([lapCsv(lap.trace())],{type:'text/csv'}));
    const a=create('a');a.href=url;a.download='aiesp-circle-lap.csv';a.click();win.setTimeout(()=>win.URL.revokeObjectURL(url),1000);
  });
  save.title=tr('导出轨迹与车速','Download trajectory and speed');
  const close=button('×',()=>{dismissed=true;render();run.focus();},'v3-button v3-lap-close');
  close.setAttribute('aria-label',tr('收起绕圈结果','Dismiss lap result'));
  close.title=close.getAttribute('aria-label');
  controls.append(resume,stop,fresh,restore,rerun,save,close);
  panel.append(map.svg,summary,stats,controls);
  bar.append(panel);
  const fmt=(number,unit,digits=2)=>Number.isFinite(number)?number.toFixed(digits)+' '+unit:'—';
  const put=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
  function render(){
    const s=state;
    const showing=s.active||s.stage!=='idle'&&!dismissed;
    const hasTrack=s.samples>1,done=!s.active;
    const isFailure=s.stage==='failed'||s.stage==='interrupted';
    const old=s.reason==='old-firmware'||s.reason==='unsupported';
    const blocked=manual||s.active;
    invite.hidden=bar.hidden||showing;
    run.disabled=launch.disabled=rerun.disabled=blocked;
    panel.hidden=!showing;
    bar.classList.toggle('v3-lap-visible',showing);
    if(!showing)return;
    panel.dataset.phase=s.stage;
    map.draw(lap.trace(),s.checkpoints);
    stats.hidden=!hasTrack;
    stop.hidden=done;
    resume.hidden=s.stage!=='paused';
    stop.disabled=s.stage==='braking';
    put(stop,['checking','loading','starting','positioning','preparing'].includes(s.stage)?tr('取消','Cancel'):tr('停车','Stop'));
    close.hidden=!done;
    fresh.hidden=!old;
    restore.hidden=!done||s.reason!=='link-down';
    rerun.hidden=!done||old||s.driveIssued&&!s.stopped||!!s.reason&&['link-down','manual-drive','other-venue','recording'].includes(s.reason);
    put(rerun,isFailure?tr('重试','Retry'):tr('再跑一圈','Run again'));
    save.hidden=!done||!hasTrack;
    put(heading,tr(...stages[s.stage])+(hasTrack?tr(' · 场地 10×',' · 10× course'):''));
    const step=tr('检查点 ','Gates ')+s.checkpoints+'/3';
    if(isFailure){
      const text=tr(...(reasons[s.reason]??reasons.runtime));
      put(sub,text+(s.stopped?tr(' 已停稳。',' Stopped.'):s.driveIssued?tr(' 请检查底盘是否停稳。',' Check that the chassis stopped.'):''));
    }else if(s.passed){
      put(sub,step+tr(' · 已确认四轮停稳',' · Wheel stop verified'));
    }else if(s.stage==='driving'){
      put(sub,step+' · '+Math.floor(100*s.progress)+'%');
    }else{
      put(sub,s.stage==='braking'?tr('校验轮速和车身速度','Checking wheel and body speed'):
        s.stage==='paused'?tr('计时已暂停','Clock paused'):tr('StackChan + Core2 · 场地 10×','StackChan + Core2 · 10× scale'));
    }
    put(timer.caption,s.crossed?tr('过线用时','Lap time'):tr('仿真用时','Sim time'));
    put(distance.caption,s.crossed?tr('单圈里程','Lap path'):tr('场地里程','Course'));
    put(timer.number,fmt(s.lapTimeS??s.totalSimTimeS,'s'));
    put(distance.number,fmt(s.lapDistanceM??s.totalCourseDistanceM,'m'));
    distance.number.title=tr('设备原尺寸 ','Native size ')+fmt((s.lapDistanceM??s.totalCourseDistanceM)/course.scale,'m',3);
    put(error.number,fmt(s.maxErrorM,'m'));
    put(delta.caption,done?tr('距起点','From start'):tr('车速','Speed'));
    put(delta.number,done?fmt(s.fromStartM,'m'):fmt(s.speedMps,'m/s'));
    stats.title=tr('场地放大 10 倍。用时与里程截至过线，距起点以停稳位置计算。','10× scale. Time and distance to the line. Final offset measured at rest.');
  }
  function refresh(value){
    const config=value.workspace.playground;
    run.hidden=!!config&&config.id!=='ground';
    invite.hidden=bar.hidden||state.active||!dismissed&&state.stage!=='idle';
    if(!state.active&&state.stage!=='idle'&&config?.scenarioId!==course.id&&state.samples)dismissed=true;
    render();
  }
  refresh(project.get());
  return {
    update(next){state=next;if(state.active)dismissed=false;render();},
    busy(value){if(value!==manual){manual=value;render();}},
    refresh,
    clear(){if(!state.active){dismissed=true;render();}},
    dispose(){invite.remove();panel.remove();run.remove();},
  };
}
