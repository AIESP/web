import {buildRunIssueUrl,redactIssueText} from './firmware-run-ui.js';
import {burnerProjectUrl} from './firmware-download-access.js';
import {workbenchDemo,workbenchEntry} from './shared-startup.js';

export function expectedCancellation(error) {
  return ['FETCH_ABORTED','FLASH_CANCELLED','RECOVERY_CANCELLED','SESSION_REPLACED'].includes(error?.code)||error?.name==='AbortError';
}
// A native resize notification may be delivered on the next frame. Do not
// turn it into a project failure or replace a real error already on screen.
export function deferredResizeNotice(event,win) {
  return event?.isTrusted===true&&event.target===win&&event.error==null&&
    (event.message==='ResizeObserver loop completed with undelivered notifications.'||
      event.message==='ResizeObserver loop limit exceeded');
}

let active=null;
export function showErrorDialog({error,message,context={},kind='operation',failure,recovery}={}) {
  if(expectedCancellation(error))return;
  const key=`${error?.code||''}:${message}`;
  if(active?.key===key)return;
  const node=(tag,text,className)=>{const el=document.createElement(tag);if(text)el.textContent=text;if(className)el.className=className;return el;};
  const previousFocus=active?.previousFocus||document.activeElement;
  if(active){active.dialog.remove();active=null;}
  const dialog=node('dialog',null,'firmware-run-confirm workbench-error');dialog.id='workbench-error';dialog.setAttribute('aria-labelledby','workbench-error-title');dialog.setAttribute('aria-describedby','workbench-error-message');
  const title=node('h2',failure?'仿真已停止':error?.code==='FIRMWARE_AUTH_REQUIRED'?'固件下载需要验证':kind==='startup'?'设备启动失败':kind==='page'?'页面发生错误':'操作未完成');title.id='workbench-error-title';
  const detail=node('p',message||'发生未知错误，请查看错误详情。');detail.id='workbench-error-message';
  const contextLabel=node('p',context.product?.name,'helper');contextLabel.setAttribute('data-i18n-skip','');
  const diagnostics=node('details',null,'error-diagnostics'),summary=node('summary','错误详情');
  const diagnostic=failure ? '\n'+JSON.stringify(failure,null,2) : '';
  const code=node('pre',redactIssueText(`${error?.code||'UI_ERROR'}\n${error?.message||message||''}${diagnostic}`).slice(0,3000));code.setAttribute('data-i18n-skip','');diagnostics.append(summary,code);
  const note=node('p','报告会打开 GitHub 草稿，附带设备、固件和经脱敏的日志；请检查后自行提交。','helper');
  const retry=kind==='page' && document.documentElement.dataset.v3Startup==='failed';
  const actions=node('div',null,'dialog-actions'),close=node('button',retry?'重新加载':'返回工作台','button'),report=node('a','报告问题 ↗','button primary');close.type='button';
  report.id='report-runtime-issue';report.target='_blank';report.rel='noopener noreferrer';report.href=buildRunIssueUrl({...context,state:{...context.state,lastError:error}});
  if(retry&&workbenchDemo(location.href)){
    const back=node('a','返回普通工作台','error-source-link');
    back.href=workbenchEntry(location.href);dialog.append(back);
  }
  if(error?.code==='INCOMPLETE_IMAGE'&&context.product?.id==='m5stack-k151'&&document.body.dataset.mode==='studio'){
    const demo=node('a','用内置双主控固件跑一圈 ↗','error-source-link');
    demo.href=workbenchEntry(location.href,{demo:'stackoma-lap'});demo.target='_blank';demo.rel='noopener noreferrer';dialog.append(demo);
  }
  const officialUrl=burnerProjectUrl(error?.details?.url);
  if(officialUrl&&['FIRMWARE_AUTH_REQUIRED','FIRMWARE_DOWNLOAD_RESPONSE'].includes(error?.code)){
    const official=node('a','前往 M5Burner 验证并下载 ↗','error-source-link');official.href=officialUrl;official.target='_blank';official.rel='noopener noreferrer';dialog.append(official);
  }
  actions.append(close,report);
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
  document.body.append(dialog);active={key,dialog,previousFocus};dialog.showModal();close.focus();
}
