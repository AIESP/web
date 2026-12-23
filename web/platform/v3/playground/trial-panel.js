import {confirmedLap,isRoadTest,lapProblem,lapTitle} from './lap-result.js';
import {gateName,roadMeasurements} from '../examples/stackoma-v6/road-ui-results.js';
import {createVehicleReadouts} from './trial-readouts.js';
import {TRIAL_METRICS,TRIAL_HISTORY_LIMIT,trialCsv,validateTrialRule} from './trial.js';

const format=value=>Number.isFinite(value)?Number(value.toFixed(4)).toString():'—';
const sign=value=>Number.isFinite(value)&&value>0?'+'+format(value):format(value);
const comparable=(a,b)=>JSON.stringify([a.rule.metric,a.context.conditions,a.context.controllerId,a.context.bodyId,
  a.context.vehicleScale,a.context.productId,a.rule.durationS])===JSON.stringify([b.rule.metric,b.context.conditions,b.context.controllerId,
  b.context.bodyId,b.context.vehicleScale,b.context.productId,b.rule.durationS]);

export function mountTrialPanel({container,create,button,tr,trials,context,execute,openCourse,reset,inspect,locate}){
  const doc=container.ownerDocument,win=doc.defaultView;
  const identity=create('div',null,'v3-trial-identity');
  const owner=create('strong'),hint=create('span',null,'v3-muted');
  const open=button(tr('选择场地','Choose course'),openCourse);
  const reposition=button(tr('回到起点','Return to start'),()=>perform(reset));
  const back=button(tr('返回场景','Back to scene'),openCourse,'v3-button v3-mobile-trials');
  let showManual=false;
  const manual=button(tr('自定义测量','Custom trial'),()=>{showManual=true;render();});
  identity.append(owner,hint,open,reposition,manual,back);
  const actions=create('div',null,'v3-trial-actions');
  const metric=create('select'),min=create('input'),max=create('input');
  metric.setAttribute('aria-label',tr('测试指标','Trial metric'));
  for(const [key,[zh,en,unit]] of Object.entries(TRIAL_METRICS)){
    metric.append(new win.Option(tr(zh,en)+' · '+unit,key));
  }
  for(const [input,label] of [[min,tr('下限','Min')],[max,tr('上限','Max')]]){
    input.type='number';input.step='any';input.placeholder=label;
    input.setAttribute('aria-label',tr('测试','Trial ')+label);
  }
  const duration=create('input');
  duration.type='number';duration.min='0.05';duration.max='86400';duration.step='any';
  duration.placeholder=tr('时长 (s)','Time (s)');
  duration.setAttribute('aria-label',tr('记录时长（仿真秒）','Duration in simulated seconds'));
  duration.title=tr('可留空。到时结束记录，固件继续运行。','Optional. Ends recording and leaves firmware running.');
  const begin=button(tr('开始记录','Record'),()=>perform(async()=>{
    const args={metric:metric.value};
    for(const [field,key] of [[min,'min'],[max,'max'],[duration,'durationS']]){
      if(field.validity.badInput)throw Error(tr('请输入有效数字。','Use a number.'));
      if(field.value!=='')args[key]=field.valueAsNumber;
    }
    try{validateTrialRule(args);}catch(error){
      if(error.code==='INVALID_TRIAL_DURATION')throw Error(tr('时长应在 0.05 至 86400 秒之间。','Use a duration of 0.05 to 86400 seconds.'));
      throw Error(tr('下限应小于或等于上限。','Minimum must not exceed maximum.'));}
    await execute('playground_trial_start',args);
    selectedId=null;
  }),'v3-button v3-primary');
  const finish=button(tr('结束记录','Finish'),()=>perform(async()=>{
    const result=await execute('playground_trial_finish');
    selectedId=result.id;
  }),'v3-button v3-primary');
  let choseMetric=false;
  metric.addEventListener('change',()=>{choseMetric=true;min.value=max.value='';message.textContent='';});
  actions.append(metric,min,create('span','–'),max,duration,begin,finish);
  const message=create('output',null,'v3-trial-message');
  message.setAttribute('role','status');
  const live=create('div',null,'v3-trial-readings');
  const tiles=['elapsedS','horizontalDisplacementM','distanceM','speedMps','verticalM','minVoltageV'].map(key=>{
    const [zh,en,unit]=TRIAL_METRICS[key],tile=create('div'),value=create('strong');
    const name=key==='speedMps'?tr('速度','Speed'):tr(zh,en);
    const caption=create('span',name);
    tile.append(caption,value);live.append(tile);
    return {key,value,unit,caption,name};
  });
  const result=create('div',null,'v3-trial-result');
  const history=create('select');
  history.setAttribute('aria-label',tr('测试记录','Trial history'));
  history.addEventListener('change',()=>{showManual=false;selectedId=Number(history.value);render();});
  const verdict=create('strong'),difference=create('span',null,'v3-muted');
  const csv=button('CSV',()=>download('csv')),json=button('JSON',()=>download('json'));
  csv.title=tr('下载采样明细','Download numeric samples');
  json.title=tr('下载测试条件、固件摘要和结果','Download conditions, firmware hashes and results');
  result.append(history,verdict,difference,csv,json);
  const chart=create('div',null,'v3-trial-chart');
  const summary=create('p',null,'v3-muted');
  const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 640 64');svg.setAttribute('preserveAspectRatio','none');svg.setAttribute('role','img');
  const axis=create('div',null,'v3-trial-axis');
  const low=create('span'),high=create('span');axis.append(high,low);chart.append(axis,svg);
  const help=create('details',null,'v3-trial-help');
  help.append(create('summary',tr('测量方式与记录保留','Measurements and retention')),
    create('p',tr('记录不会启动或停止固件。填写时长后，到达指定仿真时间的首个样本会结束记录，提前结束视为中断。留空上下限只记录数据，填写任一边界后按所选指标判定，含边界值。暂停期间仿真时间不变。','Recording does not control firmware. A duration ends recording at the first sample on or after that time. Ending early interrupts the trial. Leave bounds empty to record only. Limits are inclusive. Pausing freezes simulated time.')),
    create('p',tr('从点击开始记录时计量。水平位移取起点到终点在地面上的直线距离，沿初始朝向的位移以前进为正、后退为负。三维路程还包含上下起伏。读数按设备原尺寸计算，场地距离乘以放大比例。横轴为仿真用时，采样间的瞬时峰值可能遗漏。','The interval starts with Record. Horizontal displacement uses XZ endpoints. Motion along the initial heading is signed, positive forward. The 3D path includes vertical motion. Values use device metres. Course distances include magnification. The horizontal axis is simulated time. Peaks between samples may be missed.')),
    create('p',tr('在当前页面保留最近 '+TRIAL_HISTORY_LIMIT+' 次记录。切换项目或刷新前请下载。JSON 包含测试条件与固件摘要，CSV 包含采样值。超过 2048 点后等距抽取，统计仍使用所有样本。','The last '+TRIAL_HISTORY_LIMIT+' trials stay on this page. Download before changing projects or refreshing. JSON includes conditions and firmware hashes. CSV contains samples. Traces over 2048 points are thinned. Statistics include every sample.')));
  const readouts=createVehicleReadouts({create,button,tr,context,inspect,locate});
  container.replaceChildren(identity,readouts.root,actions,message,live,result,chart,summary,help);
  let selectedId=null,busy=false,timer=0,disposed=false;
  const outcomes={recording:tr('记录中','Recording'),recorded:tr('已记录','Recorded'),passed:tr('通过','Passed'),failed:tr('未通过','Failed'),insufficient:tr('有效样本不足','Insufficient samples'),interrupted:tr('已中断','Interrupted')};
  const reasons={'early-finish':tr('提前结束','Ended early'),'clock-reset':tr('时钟回退','Clock reset'),'no-sample':tr('物理读数中断','Missing physics data'),
    'conditions':tr('场地或环境变化','Conditions changed'),'reposition':tr('载具回到起点','Vehicle repositioned'),
    'runtime':tr('设备或固件已切换','Device or firmware changed'),'plant-fault':tr('物理计算异常','Physics error')};
  async function perform(action){
    if(busy||disposed)return;
    busy=true;message.textContent='';render();
    try{await action();}
    catch(error){message.textContent=error.message;}
    finally{busy=false;render();}
  }
  function download(extension){
    const report=trials.export(Number(history.value));
    const data=extension==='json'?JSON.stringify(report,null,2):trialCsv(report);
    const type=extension==='json'?'application/json':'text/csv';
    const url=win.URL.createObjectURL(new win.Blob([data],{type}));
    const link=create('a');link.href=url;link.download=`aiesp-${report.context.conditions.id}-trial-${report.id}.${extension}`;
    link.click();win.setTimeout(()=>win.URL.revokeObjectURL(url),1000);
  }
  function line(values,color,dashed=false){
    const path=doc.createElementNS(svg.namespaceURI,'polyline');
    path.setAttribute('points',values.join(' '));path.setAttribute('fill','none');
    path.setAttribute('stroke',color);path.setAttribute('stroke-width',dashed?'1':'2');
    path.setAttribute('vector-effect','non-scaling-stroke');
    if(dashed)path.setAttribute('stroke-dasharray','5 4');
    svg.append(path);
  }
  function draw(run){
    const trace=trials.read(run.id,{limit:2049});
    const guided=run.context.measurement==='guided-lap';
    const points=guided?trace.points.map(p=>({elapsedS:p.elapsedS,value:p.speedMps})):trace.points;
    const {min,max,unit}=guided?{unit:'m/s'}:run.rule;
    const valid=points.filter(p=>Number.isFinite(p.value));
    chart.hidden=valid.length<2;
    if(chart.hidden)return;
    const bounds=[min,max].filter(Number.isFinite),values=[...valid.map(p=>p.value),...bounds];
    const a=Math.min(...values),b=Math.max(...values);
    const y=value=>b===a?32:60-56*(value-a)/(b-a);
    const x=point=>point.elapsedS/(run.metrics.elapsedS||1)*640;
    high.textContent=format(b);low.textContent=a===b?'':format(a);
    svg.replaceChildren();
    const name=guided?tr('原尺寸速度','Native speed'):tr(...TRIAL_METRICS[run.rule.metric]);
    svg.setAttribute('aria-label',`${name} · ${format(a)} – ${format(b)} ${unit} · 0 – ${format(run.metrics.elapsedS)} s`);
    for(const bound of bounds)line([`0,${y(bound)}`,`640,${y(bound)}`],'#a65f20',true);
    line(valid.map(p=>`${x(p)},${y(p.value)}`),'var(--green,#28795c)');
  }
  function render(){
    if(disposed)return;
    const info=context(),data=trials.status(),active=data.current;
    const previous=data.history;
    readouts.render(info,active?null:data.latest);
    if(active)selectedId=null;
    const run=active??previous.find(row=>row.id===selectedId)??previous[0];
    if(active||!run)showManual=false;
    const guided=run?.context.measurement==='guided-lap';
    const focused=guided&&!showManual&&info?.scenarioId===run.context.conditions.scenarioId;
    manual.hidden=!focused||!!active;
    const running=info?.status==='running';
    open.hidden=!!info?.id;
    back.hidden=!info?.id;
    owner.textContent=info?.id?[info.scenarioName??info.id,info.name,info.bodyId].filter(Boolean).join(' · '):tr('尚未选择场地','Choose a course first');
    hint.textContent=!info?.id?'':!info.controllerId?tr('场地预览。接入运动机构或启用飞行仿真后可记录。','Explore the course. Add a moving mechanism or enable flight to record.')
      :!data.ready?tr('等待载具物理读数。请检查固件和接入状态。','Waiting for vehicle physics. Check firmware and connection.')
      :[tr('按原尺寸测量','Native scale'),tr('场地 ','Course ')+info.vehicleScale+'×',
        running?tr('运行中','Running'):info.status==='paused'?tr('已暂停','Paused'):tr('已就绪','Ready')].join(' · ');
    reposition.hidden=!info?.scenarioId||focused;
    reposition.disabled=busy||!!active||!data.ready||!!info?.timeline;
    reposition.textContent=running?tr('暂停并回到起点','Pause and return'):tr('回到起点','Return to start');
    begin.hidden=!!active;finish.hidden=!active;
    begin.disabled=busy||!data.ready;finish.disabled=busy;
    for(const control of [metric,min,max,duration])control.disabled=!!active||busy;
    if(!active&&!choseMetric&&!min.value&&!max.value)metric.value=info?.id==='ground'?'horizontalDisplacementM':'distanceM';
    if(active&&!guided){
      choseMetric=true;
      metric.value=active.rule.metric;min.value=String(active.rule.min??'');max.value=String(active.rule.max??'');duration.value=String(active.rule.durationS??'');
      selectedId=null;
    }
    finish.textContent=active?.rule.durationS?tr('提前结束','End early'):tr('结束记录','Finish');
    actions.hidden=!info?.id||focused;
    result.hidden=chart.hidden=live.hidden=!run;
    if(!run){
      summary.textContent=data.ready?tr('不填上下限只记录数据。开始记录后运行固件，再结束记录查看结果。','Leave limits blank to record only. Record, run, then finish to review.'):'';return;
    }
    const entries=active?[active,...previous]:previous;
    const key=entries.map(item=>[item.id,item.outcome]).join('|');
    if(history.dataset.key!==key){
      history.replaceChildren(...entries.map(item=>new win.Option(`#${item.id} · ${item.context.scenarioName??item.context.conditions.id}` ,String(item.id))));
      history.dataset.key=key;
    }
    history.value=String(run.id);history.disabled=!!active;
    csv.disabled=json.disabled=!!active;
    const {rule,metrics}=run;
    for(const {key,value,unit,caption,name}of tiles){
      const next=guided?({distanceM:'horizontalDistanceM',verticalM:'peakSpeedMps'}[key]??key):key;
      caption.textContent=guided&&next==='speedMps'?tr('原尺寸速度','Native speed'):
        guided&&!active&&key==='elapsedS'?tr('含制动用时','Incl. braking'):next===key?name:tr(...TRIAL_METRICS[next]);
      value.textContent=format(metrics[next])+' '+(TRIAL_METRICS[next]?.[2]??unit);
    }
    const ruleLabel=tr(...TRIAL_METRICS[rule.metric]);
    const limits=rule.min===undefined&&rule.max===undefined?'':` [${rule.min??'−∞'}, ${rule.max??'∞'}]`;
    verdict.dataset.outcome=run.outcome;
    const timing=rule.durationS===undefined?'':(run.outcome==='recording'?format(metrics.elapsedS)+' / ':'')+format(rule.durationS)+' s';
    verdict.textContent=[outcomes[run.outcome],timing,reasons[run.reason],`${ruleLabel} ${format(run.value)}${limits} ${rule.unit}`].filter(Boolean).join(' · ');
    if(guided)verdict.textContent=[outcomes[run.outcome],tr('原尺寸速度曲线 (m/s)','Native speed (m/s)'),reasons[run.reason]].filter(Boolean).join(' · ');
    const comparableRun=previous.find(item=>item.id<run.id&&['passed','failed','recorded'].includes(item.outcome)&&comparable(run,item));
    difference.textContent=comparableRun&&Number.isFinite(run.value)
      ?`${tr('对比','vs')} #${comparableRun.id}  ${sign(run.value-comparableRun.value)} ${rule.unit}`:'';
    const courseDistance=format(metrics.distanceM*run.context.vehicleScale);
    summary.textContent=[run.context.name,run.context.bodyId,`${run.samples} ${tr('个样本','samples')}`,
      `${tr('场地三维路程','Course 3D path')} ${courseDistance} m (${run.context.vehicleScale}×)`,
      `${format(run.start.timeS)} – ${format(run.last.timeS)} s`].filter(Boolean).join(' · ');
    draw(run);
    if(guided){
      const a=run.assessment;
      if(isRoadTest(a)){
        const outcome=run.outcome==='passed'&&!confirmedLap(a)?'failed':run.outcome;
        verdict.dataset.outcome=outcome;
        verdict.textContent=[lapTitle(a,tr),outcomes[outcome],tr('原尺寸速度曲线 (m/s)','Native speed (m/s)')].join(' · ');
        const measured=roadMeasurements(a,tr).map(([caption,value])=>caption+' '+value);
        const gates=(a.gates??[]).map(g=>gateName(g.id,a.scenarioId,tr)+' '+format(g.elapsedS)+' s');
        summary.textContent=[outcome!=='passed'&&lapProblem(a,tr),...measured,...gates,
          a.stopped&&a.wheelStopConfirmed&&tr('四轮停稳','Wheel stop verified'),
          run.samples+tr(' 个样本',' samples'),tr('场地 ','Course ')+a.vehicleScale+'×',
          tr('仿真器根据底盘位姿引导转向。JSON 含双主控固件摘要与判定条件。',
            'Steering uses simulated chassis pose. JSON includes both firmware hashes and test criteria.')].filter(Boolean).join(' · ');
        return;
      }
      const timings=Number.isFinite(a?.lapTimeS)?tr('过线 ',a.scenarioId==='hairpin-turn'?'Finish ':'Lap ')+a.lapTimeS+' s · ':'';
      summary.textContent=timings+run.samples+tr(' 个样本 · 以底盘的位置反馈引导转向，记录两块主控的固件摘要。',' samples · Steering uses chassis pose feedback. The record includes both firmware hashes.');
      if(a?.scenarioId==='hairpin-turn'){
        const gates={entry:tr('进弯','Entry'),apex:tr('弯心','Apex'),exit:tr('出弯','Exit')};
        const samples=a.gates.map(g=>gates[g.id]+' '+g.elapsedS.toFixed(2)+' s'+
          (Number.isFinite(g.speedMps)?' ('+g.speedMps.toFixed(2)+' m/s)':''));
        if(Number.isFinite(a.headingErrorDeg))samples.push(tr('结束时朝向偏差 ','Final heading error ')+Math.abs(a.headingErrorDeg).toFixed(1)+'°');
        if(a.reason)samples.unshift(lapProblem(a,tr));
        summary.textContent=[...samples,summary.textContent].join(' · ');
      }
    }
  }
  function schedule(){
    if(timer||disposed||!container.getClientRects().length)return;
    timer=win.setTimeout(()=>{timer=0;render();},140);
  }
  const observer=new win.ResizeObserver(render);observer.observe(container);
  render();
  return {render,schedule,dispose(){disposed=true;observer.disconnect();win.clearTimeout(timer);}};
}
