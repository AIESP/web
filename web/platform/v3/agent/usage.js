// Workbench preferences are non-sensitive and independent of the connection,
// project and SDK's optional hard cap. A resumed job keeps its own options.
const key='aiesp.v3.agentUsage';
const turns=[12,24,48],intervals=[0,16000,32000,96000,192000];
const fmt=n=>n.toLocaleString('en-US');
export function workbenchUsageOptions(saved){
  const maxTurns=turns.includes(saved?.maxTurns)?saved.maxTurns:turns[0];
  const pauseEveryTokens=intervals.includes(saved?.pauseEveryTokens)?saved.pauseEveryTokens:null;
  // Includes message history, receipts and the schemas selected for this turn.
  // Discovery does not count unrelated tools in the local directory.
  return {maxTurns,maxOutputTokens:4096,maxContextBytes:256*1024,maxTotalTokens:null,pauseEveryTokens:pauseEveryTokens||null};
}

export function mountUsageSetting({win,text,button,tr,open}){
  const root=text('details','v3-usage-setting'),summary=text('summary');
  const overview=text('span','v3-muted'),fields=text('div','v3-usage-fields');
  const help=text('p','helper'),readout=text('p','v3-usage-readout');
  const meter=button('','v3-muted v3-usage-meter');
  meter.setAttribute('aria-haspopup','dialog');
  summary.append(text('strong','',tr('任务用量','Task usage')),overview);
  root.append(summary,readout,fields,help);
  let saved;
  try{saved=JSON.parse(win.localStorage.getItem(key));}catch{/* Defaults also work in a private window. */}
  let options=workbenchUsageOptions(saved);
  function select(label,choices,value,format){
    const row=text('label','v3-field'),input=text('select');
    row.append(text('span','',label),input);
    for(const n of choices)input.append(new win.Option(format(n),String(n)));
    input.value=String(value);
    input.addEventListener('change',change);
    fields.append(row);
    return input;
  }
  const turnLabel=n=>tr(n+' 轮',n+' turns');
  const formatInterval=n=>n?tr('每 '+fmt(n)+' tokens','Every '+fmt(n)+' tokens'):tr('不自动暂停','No auto-pause');
  const limit=select(tr('模型调用轮数上限','Model turns per task'),turns,options.maxTurns,turnLabel);
  const interval=select(tr('按累计用量暂停','Pause by token usage'),intervals,options.pauseEveryTokens||0,formatInterval);
  function paint(persisted=true){
    overview.textContent=turnLabel(options.maxTurns)+' · '+formatInterval(options.pauseEveryTokens);
    help.textContent=tr('只影响新任务。每轮最多输出 4,096 tokens，最后一轮只做总结。输入和输出按服务上报的用量累加，包括每轮重发的历史。','Applies to new tasks. Each request allows 4,096 output tokens. The last turn is for reporting only. Usage includes reported input and output, including history sent again.')+
      (options.pauseEveryTokens?tr(' 每轮回复后检查用量，可能超过设定值。达到阈值后会先暂停，点「继续任务」再执行后续工具。服务未上报的用量无法计入。',' Checked after each reply, so usage can exceed the interval. Resume to allow pending tools. Unreported usage cannot be counted.'):'')+
      (persisted?'':tr(' 此选择仅在本页生效。',' Preferences apply to this page only.'));
  }
  function change(){
    const prefs={maxTurns:Number(limit.value),pauseEveryTokens:Number(interval.value)};
    options=workbenchUsageOptions(prefs);
    try{win.localStorage.setItem(key,JSON.stringify(prefs));paint();}catch{paint(false);}
  }
  function focus(){
    root.open=true;
    interval.focus({preventScroll:true});
    root.scrollIntoView({block:'nearest'});
  }
  meter.addEventListener('click',()=>{open();focus();});
  function update({usage,turn,maxTurns,received}={}){
    const turnText=maxTurns&&turn?tr('第 '+turn+'/'+maxTurns+' 轮','Turn '+turn+'/'+maxTurns):'';
    const total=Number.isFinite(usage?.totalTokens)?fmt(usage.totalTokens)+' tokens':'';
    const partial=total&&usage?.partial?tr('部分用量','Partial usage'):'';
    const parts=[turnText,total,...[
      [tr('输入','Input'),usage?.inputTokens],[tr('输出','Output'),usage?.outputTokens],
    ].map(([title,n])=>Number.isFinite(n)?title+' '+fmt(n):''),partial];
    if(received&&!total)parts.push(tr('服务未上报总用量','No total reported'));
    readout.textContent=parts.filter(Boolean).join(' · ');
    readout.hidden=!readout.textContent;
    meter.replaceChildren();
    if(turnText)meter.append(text('span','',turnText));
    if(total)meter.append(text('span','',(partial?'≥ ':'')+total));
    meter.hidden=readout.hidden;
    meter.title=readout.textContent;
    meter.setAttribute('aria-label',tr('查看任务用量','View task usage')+' · '+readout.textContent);
  }
  function pauseMessage({usage,interval},next){
    const total=fmt(usage.totalTokens);
    return tr('累计 '+total+' tokens，已按设置暂停。'+(next?'下一步将'+next+'。':'')+'点「继续任务」后，每新增 '+fmt(interval)+' tokens 再暂停。',
      'Paused at '+total+' tokens. '+(next?'Up next · '+next+'. ':'')+'Resume to continue. Pauses every additional '+fmt(interval)+' tokens.');
  }
  paint();update();
  return {root,meter,focus,update,pauseMessage,get options(){return {...options};}};
}
