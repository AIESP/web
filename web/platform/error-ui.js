import {currentLocale} from './i18n.js';
import {buildRunIssueUrl,redactIssueText} from './firmware-run-ui.js';
import {burnerProjectUrl} from './firmware-download-access.js';
import {workbenchDemo,workbenchEntry} from './shared-startup.js';

export function expectedCancellation(error) {
  return ['FETCH_ABORTED','FLASH_CANCELLED','RECOVERY_CANCELLED','SESSION_REPLACED'].includes(error?.code)||error?.name==='AbortError';
}
// A native resize notification may be delivered on the next frame. Do not
// turn it into a project failure or replace a real error already on screen.
export function deferredResizeNotice(event,win) {
  return !!win&&event?.isTrusted===true&&event.target===win&&event.error==null&&
    !event.lineno&&!event.colno&&
    (event.message==='ResizeObserver loop completed with undelivered notifications.'||
      event.message==='ResizeObserver loop limit exceeded');
}

// Only show source locations on this device. Never copy raw stacks,
// absolute paths, script queries, or project names into issue templates.
export function pageScriptLocations(error,event,base=globalThis.location?.href){
  const locations=new Set();
  function add(url,line,column){
    if(!url||!Number.isSafeInteger(line)||line<=0||locations.size>=6)return;
    try{
      const root=new URL('.',base),file=new URL(url);
      if(!/^https?:$/.test(file.protocol)||file.origin!==root.origin||!file.pathname.startsWith(root.pathname))return;
      const name=file.pathname.split('/').pop();
      if(!/^[\w.-]{1,80}\.(?:m?js|html)$/.test(name))return;
      locations.add(name+':'+line+(Number.isSafeInteger(column)&&column>0?':'+column:''));
    }catch{/* Incomplete browser locations are common for cross-origin scripts. */}
  }
  add(event?.filename,event?.lineno,event?.colno);
  try{
    if(typeof error?.stack==='string'){
      for(const frame of error.stack.slice(0,5000).split('\n')){
        // Chromium, Safari and Firefox put line and column after the URL.
        const match=frame.match(/^(?:\s*at\s+(?:[^()]*\()?|[^\s@]*@)(https?:\/\/[^\s()]+):(\d+):(\d+)\)?$/);
        if(match)add(match[1],Number(match[2]),Number(match[3]));
      }
    }
  }catch{/* An exception may expose a throwing stack getter. */}
  return [...locations];
}

let active=null;
export function finishErrorTransition(transition,readProject){
  // A genuine error dialog can outlive the switch. Update only the dialog
  // created during this particular transition and retain its original context.
  if(!transition||active?.transition!==transition||!active.dialog.open)return;
  active.showCurrent(readProject());
}

export function showErrorDialog({error,message,context={},kind='operation',failure,recovery,project,transition,event,retryOpen}={}) {
  if(expectedCancellation(error))return;
  const key=`${kind}:${error?.code||''}:${message}`;
  const locations=kind==='page'?pageScriptLocations(error,event):[];
  const errorCode=error?.code||(kind==='page'?'PAGE_ERROR':'UI_ERROR');
  const type=kind==='page'&&typeof error?.name==='string'&&error.name!=='Error'?' · '+error.name:'';
  const source=kind==='page'?redactIssueText([errorCode+type,...locations].join('\n')).slice(0,640):'';
  if(active?.dialog.open&&active.key===key&&active.transition===transition&&active.projectId===project?.id&&active.productId===context.product?.id){
    // Identical messages can have distinct causes. Keep the first trace and
    // add new origins without interrupting a user reading the open dialog.
    if(source)active.noteSource(source);
    return;
  }
  const node=(tag,text,className)=>{const el=document.createElement(tag);if(text)el.textContent=text;if(className)el.className=className;return el;};
  const previousFocus=active?.previousFocus||document.activeElement;
  if(active){active.dialog.remove();active=null;}
  const dialog=node('dialog',null,'firmware-run-confirm workbench-error');dialog.id='workbench-error';dialog.setAttribute('aria-labelledby','workbench-error-title');dialog.setAttribute('aria-describedby','workbench-error-message');
  const tr=(zh,en)=>currentLocale()==='en'?en:zh;
  const title=node('h2',kind==='project-read'?tr('未能读取项目','Could not read project'):failure?'仿真已停止':error?.code==='FIRMWARE_AUTH_REQUIRED'?'固件下载需要验证':kind==='startup'?'设备启动失败':kind==='page'?'页面发生错误':'操作未完成');title.id='workbench-error-title';
  const detail=node('p',message||'发生未知错误，请查看错误详情。');detail.id='workbench-error-message';
  const contextLabel=node('div',null,'helper error-context');contextLabel.setAttribute('data-i18n-skip','');
  function field(label,value){
    if(!value)return;
    const row=node('div');row.append(node('span',label),node('bdi',value));contextLabel.append(row);
    return row;
  }
  const target=transition&&field(tr('打开目标','Opening'),transition.name);
  const origin=project&&field(transition?tr('报错时项目','Project at error'):tr('项目','Project'),project.name);
  if(context.product?.name)field(project||transition?tr('主控','Controller'):'',context.product.name);
  contextLabel.hidden=!contextLabel.childElementCount;
  function showCurrent(value){
    if(!value?.name)return;
    if(project?.id===value.id)origin?.remove();
    else if(value.name===transition.name)target?.remove();
    const row=field(tr('当前项目','Current project'),value.name);
    row.setAttribute('role','status');
  }
  const diagnostics=node('details',null,'error-diagnostics'),summary=node('summary','错误详情');
  const diagnostic=failure?'\n'+JSON.stringify(failure,null,2):locations.length?'\n'+locations.join('\n'):'';
  const code=node('pre',redactIssueText(`${errorCode}${type}\n${error?.message||message||''}${diagnostic}`).slice(0,3000));code.setAttribute('data-i18n-skip','');diagnostics.append(summary,code);
  const sources=new Set([source]);
  function noteSource(next){
    if(sources.has(next)||sources.size>=6)return;
    sources.add(next);
    code.textContent+='\n\n'+next;
    summary.textContent=tr('错误详情 · '+sources.size+' 条诊断','Error details · '+sources.size+' diagnostics');
  }
  const note=node('p','报告会打开 GitHub 草稿，附带设备、固件和经脱敏的日志；请检查后自行提交。','helper');
  const retry=kind==='page' && document.documentElement.dataset.v3Startup==='failed';
  const actions=node('div',null,'dialog-actions'),close=node('button',retry?'重新加载':'返回工作台','button'),report=node('a','报告问题 ↗','button primary');close.type='button';
  report.id='report-runtime-issue';report.target='_blank';report.rel='noopener noreferrer';report.href=buildRunIssueUrl({...context,state:{...context.state,lastError:error}});
  if(retry&&workbenchDemo(location.href)){
    const back=node('a','返回普通工作台','error-source-link');
    back.href=workbenchEntry(location.href);dialog.append(back);
  }
  if(error?.code==='INCOMPLETE_IMAGE'&&context.product?.id==='m5stack-k151'&&document.body.dataset.mode==='studio'){
    const requested=workbenchDemo(location.href);
    const demo=node('a',tr('用内置双主控固件打开独立演示 ↗','Open a separate demo with both firmware images ↗'),'error-source-link');
    demo.href=workbenchEntry(location.href,{demo:requested?.runLap?requested.id:'stackoma-lap'});demo.target='_blank';demo.rel='noopener noreferrer';dialog.append(demo);
  }
  const officialUrl=burnerProjectUrl(error?.details?.url);
  if(officialUrl&&['FIRMWARE_AUTH_REQUIRED','FIRMWARE_DOWNLOAD_RESPONSE'].includes(error?.code)){
    const official=node('a','前往 M5Burner 验证并下载 ↗','error-source-link');official.href=officialUrl;official.target='_blank';official.rel='noopener noreferrer';dialog.append(official);
  }
  actions.append(close,report);
  if(kind==='project-read'&&typeof retryOpen==='function'){
    report.classList.remove('primary');
    const retryRead=node('button',tr('重新打开项目','Retry opening project'),'button primary');
    retryRead.type='button';
    retryRead.addEventListener('click',()=>{retryRead.disabled=true;dialog.close();void retryOpen();},{once:true});
    actions.append(retryRead);
  }
  if(failure?.motionFault){
    const {bodyId,quantity,value,limit,unit}=failure.motionFault;
    const measured=quantity==='nonFinite'?null:Number(value.toPrecision(6));
    const values=node('p',quantity==='nonFinite'?bodyId:`${bodyId} · ${measured>limit?measured:value} ${unit} > ${limit} ${unit}`,'helper');
    values.setAttribute('data-i18n-skip','');
    dialog.append(values);
  }
  if(recovery){
    dialog.append(node('p',recovery.fork?
      '旧版实验台的滑座可能滑出台面。可新建带限位的副本，保留源码和固件。原项目、Flash 和 TF 卡数据留在原处。':
      '重新启动会从头运行已加载的固件，不会重放之前的控制指令。'));
    report.classList.remove('primary');
    const resume=node('button',recovery.fork?'创建限位副本':'重新启动仿真','button primary');
    resume.type='button';
    resume.addEventListener('click',()=>{resume.disabled=true;dialog.close();void recovery.run();},{once:true});
    actions.append(resume);
  }
  dialog.prepend(title,contextLabel,detail);dialog.append(diagnostics,note,actions);
  close.addEventListener('click',()=>retry?location.reload():dialog.close());
  dialog.addEventListener('close',()=>{
    if(active?.dialog===dialog)active=null;
    dialog.remove();if(previousFocus?.isConnected)previousFocus.focus();
  },{once:true});
  document.body.append(dialog);active={key,dialog,previousFocus,transition,projectId:project?.id,productId:context.product?.id,showCurrent,noteSource};dialog.showModal();close.focus();
}
