import {circleCourse as course} from '../../playground/circle-course.js';
import {hairpinCourse as bend,hairpinPoint,hairpinPath} from '../../playground/hairpin-course.js';
import {runLapFromUi} from '../../../stackoma-lap-entry.js';
import {createRoadLauncher,createRoadPanel} from './road-ui.js';
import {confirmedLap,isRoadTest,lapProblem} from '../../playground/lap-result.js';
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

function plotRoute(doc,hairpin=false){
  const make=(tag,attrs)=>{
    const node=doc.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
    return node;
  };
  const {radiusM:r}=course;
  const plan=hairpin?bend:course;
  const xy=([x,,z])=>[(x-plan.x).toFixed(3),(z-plan.z).toFixed(3)];
  const start=hairpin?xy(hairpinPoint(0)):[r,0];
  const svg=make('svg',{viewBox:hairpin?'-8 -9 27 18':'-8 -8 16 16','aria-hidden':true,class:'v3-lap-plot','data-route':plan.id});
  const path=make('polyline',{fill:'none',stroke:'currentColor','stroke-width':.64,'stroke-linecap':'round','stroke-linejoin':'round'});
  const car=make('circle',{r:1,fill:'currentColor',stroke:'var(--panel,white)','stroke-width':.32});
  const checkpoints=hairpin?bend.gatesM.map(s=>xy(hairpinPoint(s))):
    [1,2,3].map(i=>[r*Math.cos(i*Math.PI/2),-r*Math.sin(i*Math.PI/2)]);
  const gates=checkpoints.map(([cx,cy])=>make('circle',{cx,cy,r:.76}));
  const lane=attrs=>hairpin?make('polyline',{points:hairpinPath().map(xy).join(' '),...attrs}):
    make('circle',{cx:0,cy:0,r,...attrs});
  svg.append(lane({fill:'none',stroke:'var(--line)','stroke-width':1.8}),
    lane({fill:'none',stroke:'var(--muted)','stroke-dasharray':'.75 .75','stroke-width':.27}),
    make('path',{d:hairpin?'M16 -7v3.5':'M3.8 0h3.4',stroke:'var(--ink)','stroke-width':.38}),path,...gates,car);
  function draw(points,count){
    const line=points.map(({x,z})=>xy([x,0,z]));
    path.setAttribute('points',line.join(' '));
    const [x,z]=line.at(-1)??start;
    car.setAttribute('cx',x);car.setAttribute('cy',z);
    gates.forEach((g,i)=>g.setAttribute('fill',i<count?'currentColor':'var(--muted)'));
  }
  draw([],0);
  return {svg,draw};
}

export function lapCsv(points,scenarioId=course.id){
  const hairpin=scenarioId===bend.id;
  const header='time_s,course_x_m,course_z_m,course_speed_m_s,'+
    (hairpin?'lateral_error_m,station_m,heading_error_deg':'radial_error_m');
  return [header,...points.map(({timeS,x,z,speedMps,offsetM,stationM,headingError})=>[
    timeS-points[0].timeS,x,z,speedMps,...(hairpin?[offsetM,stationM,headingError*180/Math.PI]:
      [Math.abs(Math.hypot(x-course.x,z-course.z)-course.radiusM)]),
  ].map(n=>Number.isFinite(n)?n.toFixed(5):'').join(','))].join('\r\n')+'\r\n';
}

export function mountLapUI({bar,actions,workbench,lap,create,button,tr,execute,project}){
  const doc=bar.ownerDocument,win=doc.defaultView;
  const scene=workbench.mounts.sceneEmpty;
  const title=tr('定圆','Circle');
  const hairpinTitle=tr('平地发卡弯','Flat hairpin');
  const hairpinHint=tr('切换到平地发卡弯，直行 16 m，右转 180°，再直行 16 m。过线停稳后暂停仿真。',
    'Reset to the flat hairpin. Drive 16 m, turn right 180°, then drive 16 m. Brake and pause after crossing.');
  const description=tr('切换到定圆试验区，按 10 倍比例从起点发车，过线停稳后暂停仿真。',
    'Reset to the circular test pad at 10× scale. Brake at the finish and pause the simulation.');
  const upgrade=tr('用新版示例新建项目','New example project');
  let state=lap.status(),dismissed=false,manual=false,starting=false,stopping=false;
  async function start(scenarioId){
    if(manual||state.active||starting||stopping)return;
    starting=true;render();
    try{return await runLapFromUi({execute,controller:project,lap,scenarioId});}
    finally{starting=false;render();}
  }
  const createExample=()=>workbench.newLapProject();
  const launcher=createRoadLauncher({scene,actions,create,button,tr,start,newExample:createExample,
    reopen:()=>{dismissed=false;render();close.focus();}});
  const panel=create('div',null,'v3-lap-panel');
  let map=plotRoute(doc);
  const summary=create('div',null,'v3-lap-summary'),heading=create('strong'),sub=create('span');
  heading.setAttribute('role','status');heading.setAttribute('aria-live','polite');
  const review=create('div',null,'v3-lap-review');
  const toggle=button('',()=>{
    review.hidden=!review.hidden;
    toggle.setAttribute('aria-expanded',String(!review.hidden));
  },'v3-lap-review-toggle');
  toggle.setAttribute('aria-expanded','false');
  review.hidden=toggle.hidden=true;
  summary.append(heading,sub,toggle);
  const stats=create('div',null,'v3-lap-stats');
  function metric(label){
    const cell=create('div'),number=create('strong','—'),caption=create('span',label);
    cell.append(caption,number);stats.append(cell);
    return {number,caption};
  }
  const timer=metric(tr('仿真用时','Sim time')),distance=metric(tr('场地里程','Course')),
    error=metric(tr('最大偏差','Max error')),delta=metric(tr('车速','Speed'));
  const controls=create('div',null,'v3-lap-actions');
  const stop=button(tr('停车','Stop'),async()=>{
    if(!state.active||stopping)return;
    stopping=true;render();
    try{await execute('playground_lap_stop',{scope:'lap'});}
    finally{stopping=false;render();}
  },'v3-button v3-lap-stop');
  const rerun=button(tr('再跑一圈','Run again'),()=>start(state.scenarioId),'v3-button v3-primary');
  const alternate=button(hairpinTitle,()=>start(state.scenarioId===bend.id?course.id:bend.id),'v3-button v3-lap-alternate');
  const resume=button(tr('继续','Resume'),()=>execute('run_start'),'v3-button v3-primary');
  const fresh=button(upgrade,createExample,'v3-button v3-primary');
  const restore=button(tr('恢复链路并重试','Reconnect and retry'),async()=>{
    const initial=project.getContext().projectId,receipt=state;
    restore.disabled=true;
    try{
      await execute('run_radio_link',{id:'control-radio',enabled:true});
      if(project.getContext().projectId===initial&&receipt===state)await start(receipt.scenarioId);
    }finally{restore.disabled=false;}
  },'v3-button v3-primary');
  function download(name,type,content){
    const url=win.URL.createObjectURL(new win.Blob([content],{type}));
    const a=create('a');a.href=url;a.download=name;a.click();win.setTimeout(()=>win.URL.revokeObjectURL(url),1000);
  }
  const save=button(tr('轨迹 CSV','Path CSV'),()=>download('aiesp-'+state.scenarioId+'.csv','text/csv',lapCsv(lap.trace(),state.scenarioId)));
  save.title=tr('导出轨迹与车速','Download trajectory and speed');
  const close=button('×',()=>{dismissed=true;render();launcher.focus();},'v3-button v3-lap-close');
  controls.append(resume,stop,fresh,restore,rerun,alternate,save);
  const roads=createRoadPanel({create,button,tr,controls,download});
  controls.append(close);
  panel.append(map.svg,summary,stats,roads.main,controls,review,roads.details);
  bar.append(panel);
  const fmt=(number,unit,digits=2)=>Number.isFinite(number)?number.toFixed(digits)+' '+unit:'—';
  const put=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
  function showGates(s){
    const table=create('table');
    table.setAttribute('aria-label',tr('发卡弯检查点实测','Hairpin gate readings'));
    const header=table.createTHead().insertRow(),body=table.createTBody();
    for(const text of [tr('检查点','Gate'),tr('累计用时','Time'),tr('场地速度','Speed'),tr('横向偏差','Offset')]){
      const th=create('th',text);th.scope='col';header.append(th);
    }
    const labels=[tr('进弯','Entry'),tr('弯心','Apex'),tr('出弯','Exit')];
    s.gates.forEach((g,i)=>{
      const row=body.insertRow(),name=create('th',labels[i]);name.scope='row';row.append(name);
      for(const v of [fmt(g.elapsedS,'s'),fmt(g.speedMps,'m/s'),fmt(Math.abs(g.offsetM),'m')])row.insertCell().textContent=v;
    });
    const limits=create('div',null,'v3-lap-limits');
    limits.append(create('strong',tr('停车朝向偏差 ','Final heading error ')+Math.abs(s.headingErrorDeg).toFixed(1)+'°'),
      create('span',tr('底盘中心横偏 ≤ 0.75 m，过线后朝向偏差 ≤ 12°，停车距终点 ≤ 1 m。',
        'Centre offset ≤ 0.75 m, heading error after crossing ≤ 12°, stop within 1 m.')));
    review.replaceChildren(table,limits);
  }
  function render(){
    const s=state,hairpin=s.scenarioId===bend.id;
    const showing=s.active||s.stage!=='idle'&&!dismissed;
    const hasTrack=s.samples>1,done=!s.active;
    const isFailure=s.stage==='failed'||s.stage==='interrupted';
    const old=s.reason==='old-firmware'||s.reason==='unsupported';
    const road=isRoadTest(s),series=s.scenarioId==='road-series';
    const blocked=manual||s.active||starting||stopping;
    launcher.render({blocked,hidden:bar.hidden||showing,hasReport:road&&done&&s.stage!=='idle'});
    rerun.disabled=alternate.disabled=blocked;
    roads.render(showing&&road?s:null);
    panel.hidden=!showing;
    toggle.hidden=!showing||!hairpin||!confirmedLap(s);
    sub.hidden=!toggle.hidden;
    if(toggle.hidden){
      review.hidden=true;
      toggle.setAttribute('aria-expanded','false');
    }else{
      put(toggle,tr('3/3 · 四轮停稳 · 分段数据','3/3 · Stopped · Gate data'));
      showGates(s);
    }
    bar.classList.toggle('v3-lap-visible',showing);
    if(!showing)return;
    panel.dataset.phase=s.stage==='passed'&&!confirmedLap(s)?'failed':s.stage;
    panel.dataset.route=s.scenarioId;
    panel.dataset.active=String(!!s.active);
    panel.classList.toggle('v3-road-panel',road);
    map.svg.toggleAttribute('hidden',road);summary.hidden=road;stats.hidden=road||!hasTrack;
    stop.hidden=done;
    resume.hidden=s.stage!=='paused';resume.disabled=stopping;
    stop.disabled=stopping||!road&&s.stage==='braking';
    put(stop,stopping?tr('正在中止','Stopping'):series?tr('中止联测','Stop tests'):
      ['checking','loading','starting','positioning','preparing'].includes(s.stage)?tr('取消','Cancel'):tr('停车','Stop'));
    close.hidden=!done;
    fresh.hidden=!done||!old;
    const current=s.currentResult??s;
    const stopPending=current.driveIssued&&(!current.stopped||!current.wheelStopConfirmed);
    restore.hidden=!done||s.reason!=='link-down'||stopPending;
    rerun.hidden=!done||old||stopPending||!!s.reason&&['link-down','manual-drive','other-venue','recording'].includes(s.reason);
    put(rerun,series?tr('重跑联测','Rerun all'):isFailure?tr('重试','Retry'):road||hairpin?tr('再跑一次','Run again'):tr('再跑一圈','Run again'));
    alternate.hidden=road||!done||!confirmedLap(s);
    put(alternate,hairpin?title:hairpinTitle);
    alternate.title=hairpin?description:hairpinHint;
    close.title=road?tr('收起路测结果','Dismiss road test results'):hairpin?tr('收起发卡弯结果','Dismiss hairpin result'):tr('收起绕圈结果','Dismiss lap result');
    close.setAttribute('aria-label',close.title);
    save.hidden=road||!done||!hasTrack;
    if(road)return;
    if(map.svg.getAttribute('data-route')!==s.scenarioId){
      const previous=map.svg;
      map=plotRoute(doc,hairpin);
      previous.replaceWith(map.svg);
    }
    map.draw(lap.trace(),s.checkpoints);
    const phase=s.stage==='failed'&&!s.driveIssued?tr('未发车','Did not start'):
      hairpin&&s.stage==='passed'?tr('发卡弯通过','Hairpin passed'):
      hairpin&&s.stage==='paused'?tr('发卡弯已暂停','Hairpin paused'):
      hairpin&&s.stage==='driving'?tr('发卡弯','Hairpin')+' · '+
        [tr('直道','Approach'),tr('入弯','Turn in'),tr('过弯心','Past apex'),tr('回正','Straighten')][s.checkpoints]:
      tr(...stages[s.stage]);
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
    put(timer.caption,s.crossed?tr('过线用时',hairpin?'Time':'Lap time'):tr('仿真用时','Sim time'));
    put(distance.caption,s.crossed?(hairpin?tr('过线里程','Distance'):tr('单圈里程','Lap path')):tr('场地里程','Course'));
    put(timer.number,fmt(s.lapTimeS??s.totalSimTimeS,'s'));
    put(distance.number,fmt(s.lapDistanceM??s.totalCourseDistanceM,'m'));
    distance.number.title=tr('设备原尺寸 ','Native size ')+fmt((s.lapDistanceM??s.totalCourseDistanceM)/course.scale,'m',3);
    put(error.caption,hairpin?tr('最大横偏','Max offset'):tr('最大偏差','Max error'));
    put(error.number,fmt(s.maxErrorM,'m'));
    put(delta.caption,done?(hairpin?tr('距终点','To finish'):tr('距起点','From start')):tr('车速','Speed'));
    put(delta.number,done?fmt(hairpin?s.fromFinishM:s.fromStartM,'m'):fmt(s.speedMps,'m/s'));
    stats.title=hairpin?tr('场地 10 倍。最大横偏按底盘中心计算，上限 0.75 m。停车距终点不超过 1 m，朝向偏差不超过 12°。',
      '10× course. Chassis centre within 0.75 m of the line. Stop within 1 m and 12° of the finish.'):tr('场地放大 10 倍。用时与里程截至过线，距起点以停稳位置计算。','10× scale. Time and distance to the line. Final offset measured at rest.');
  }
  function refresh(value){
    const config=value.workspace.playground;
    // Offer a separate example before starting either guest of a known old
    // project. A custom firmware still goes through the live protocol check.
    launcher.refresh(value,legacyStackomaLap(value),legacyStackomaLap(value,'road-series'));
    const current=state.currentScenarioId??state.scenarioId;
    if(!state.active&&state.stage!=='idle'&&config?.scenarioId!==current&&state.samples)dismissed=true;
    render();
  }
  refresh(project.get());
  return {
    update(next){state=next;if(state.active)dismissed=false;render();},
    busy(value){if(value!==manual){manual=value;render();}},
    refresh,focusTest:launcher.focusTest,
    clear(){if(!state.active){dismissed=true;render();}},
    dispose(){launcher.dispose();panel.remove();},
  };
}
