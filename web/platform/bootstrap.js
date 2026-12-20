// A failed module dependency prevents app.js from installing its own handlers.
// Keep this entry point dependency-free so loading failures still have an exit.
const root=document.documentElement;
const startup=root.hasAttribute('data-v3-startup') && document.body.dataset.mode==='studio';
function stylesheet(url) {
  return new Promise((resolve,reject)=>{
    const link=document.createElement('link');
    link.rel='stylesheet';link.href=url.href;
    link.onload=()=>resolve();
    link.onerror=()=>reject(new Error('Could not load '+url.pathname.split('/').pop()));
    document.head.append(link);
  });
}

// Fetch the shell alongside the shared runtime. Neither the legacy studio nor
// the embed requests the v3 graph. Wait for layout styles before measuring it.
async function loadWorkbench() {
  const [{mountV3Workbench},{createWorkbenchServices},{mountWorkbenchFeatures},{usePulseBrand},{readProLocation}]=await Promise.all([
    import('./v3/workbench.js'),import('./v3/workbench-services.js'),import('./v3/workbench-features.js'),import('./v3/branding/pulse-brand.js'),import('./v3/navigation.js'),
    // The document starts in the source language. Use the same saved, URL
    // and browser language priority as the workbench from the very first hint.
    import('./i18n.js').then(({t})=>{
      document.querySelector('#v3-startup [role=status]').textContent=t('正在加载工作台…');
    }),
    stylesheet(new URL('./v3/workbench.css',import.meta.url)),
    stylesheet(new URL('./v3/controller-pane.css',import.meta.url)),
    stylesheet(new URL('./v3/theme.css',import.meta.url)),
  ]);
  return {mountV3Workbench,createWorkbenchServices,mountWorkbenchFeatures,usePulseBrand,readProLocation};
}

try {
  const [{start},workbench]=await Promise.all([import('./app.js'),startup?loadWorkbench():null]);
  start(workbench);
} catch(cause) {
  if(startup)root.dataset.v3Startup='failed';
  const message='页面脚本加载失败，请刷新页面重试。';
  const error={code:'PAGE_LOAD_FAILED',message:cause?.message||message};
  try {
    const {showErrorDialog}=await import('./error-ui.js');
    showErrorDialog({error,message,kind:'page'});
  } catch {
    // If the dialog's modules also failed, basic native HTML still works.
    const dialog=document.createElement('dialog');dialog.id='workbench-error';dialog.className='firmware-run-confirm workbench-error';dialog.setAttribute('aria-labelledby','workbench-error-title');
    const heading=document.createElement('h2');heading.id='workbench-error-title';heading.textContent='页面发生错误';
    const detail=document.createElement('p');detail.textContent=message;
    const actions=document.createElement('div');actions.className='dialog-actions';
    const close=document.createElement('button');close.className='button';close.textContent=startup?(root.lang==='en'?'Reload':'重新加载'):'关闭';close.addEventListener('click',()=>startup?location.reload():dialog.close());
    const report=document.createElement('a');report.id='report-runtime-issue';report.className='button primary';report.textContent='报告问题 ↗';report.target='_blank';report.rel='noopener noreferrer';
    const url=new URL('https://github.com/AIESP/web/issues/new');url.searchParams.set('title','[页面加载] PAGE_LOAD_FAILED');url.searchParams.set('body','页面脚本或依赖未能加载。请补充浏览器版本、操作步骤和网络情况。');report.href=url.href;
    actions.append(close,report);dialog.append(heading,detail,actions);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();close.focus();
  }
}
