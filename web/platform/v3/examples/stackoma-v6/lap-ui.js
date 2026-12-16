import {circleCourse as course} from '../../playground/circle-course.js';
import {runLapFromUi} from '../../../stackoma-lap-entry.js';
import {lapProblem} from '../../playground/lap-result.js';
import {legacyStackomaLap} from './lap-run.js';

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
  const upgrade=tr('用新版示例新建项目','New example project');
  const keep=tr('当前示例缺少绕圈固件。新建项目会保留原项目和固件。','This example lacks guided steering. A new copy preserves your original project and firmware.');
  let state=lap.status(),dismissed=false,manual=false,legacy=false;
  function start(){
    dismissed=false;
    return runLapFromUi({execute,controller:project,lap});
  }
  const createExample=()=>workbench.newLapProject();
  const begin=()=>legacy?createExample():start();
  const run=button(title,begin,'v3-button v3-primary v3-lap-launch');
  actions.prepend(run);
  const invite=create('div',null,'v3-lap-invite'),copy=create('div');
  const launch=button(title,begin,'v3-button v3-primary');
  const prompt=create('strong'),hint=create('span');
  copy.append(prompt,hint);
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
  const fresh=button(upgrade,createExample,'v3-button v3-primary');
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
  const close=button('×',()=>{dismissed=true;render();(launch.offsetWidth?launch:run).focus();},'v3-button v3-lap-close');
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
    const phase=s.stage==='failed'&&!s.driveIssued?tr('未发车','Did not start'):tr(...stages[s.stage]);
    put(heading,phase+(hasTrack?tr(' · 场地 10×',' · 10× course'):''));
    const step=tr('检查点 ','Gates ')+s.checkpoints+'/3';
    if(isFailure){
      put(sub,lapProblem(s,tr));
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
    // Offer a separate example before starting either guest of a known old
    // project. A custom firmware still goes through the live protocol check.
    legacy=legacyStackomaLap(value);
    put(prompt,legacy?tr('定圆绕圈 · 旧版示例','Guided lap · older example'):tr('定圆绕圈 · 双主控联动','Guided lap · two controllers'));
    put(hint,legacy?keep:tr('自动装载固件，逆时针通过 3 个检查点，停稳后暂停仿真。约 40 秒。','Load firmware and pass three gates counterclockwise. Pauses after stopping. About 40 s.'));
    put(launch,legacy?upgrade:title);
    const switchPad=config?.id==='ground'&&config.scenarioId&&config.scenarioId!==course.id;
    put(run,legacy?tr('新建绕圈示例','New lap example'):switchPad?tr('切到定圆区跑一圈','Switch to lap pad'):title);
    run.classList.toggle('v3-primary',!switchPad);
    run.title=launch.title=legacy?keep:description;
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
