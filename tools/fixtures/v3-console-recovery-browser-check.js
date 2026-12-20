// Run on a fresh local ?workbench=3&example=none. The nested profile
// receives one synthetic legacy page and never accesses the user's storage.
async page=>{
  const check=(ok,msg)=>{if(!ok)throw Error(msg);};
  const url=new URL(page.url());
  check(url.searchParams.get('example')==='none','Blank starting project required');
  const {key,serialized,link}=await page.evaluate(async()=>{
    const {PAGE_STATE_KEY}=await import('./page-state.js');
    const {buildProjectShare}=await import('./v3/project-sharing.js');
    const current=aiespWorkbench.getProject();
    const key=PAGE_STATE_KEY+':'+new URL('.',location.href).pathname;
    const saved={version:1,identity:'workbench',savedAt:Date.now(),scene:current.scene,
      ui:{logs:{uart0:'old-page-only\n'},dom:{inputs:{'serial-port':'uart0','serial-input':'old-command'}}}};
    return {key,serialized:JSON.stringify(saved),link:buildProjectShare({...current,name:'回环测试'},location.href)};
  });
  const ctx=await page.context().browser().newContext({viewport:{width:1460,height:940}});
  try{
    await ctx.route('**/*',r=>new URL(r.request().url()).origin===url.origin?r.continue():r.abort());
    await ctx.addInitScript(({key,serialized,origin})=>{
      if(window===window.top&&location.origin===origin&&localStorage.getItem(key)===null)
        localStorage.setItem(key,serialized);
    },{key,serialized,origin:url.origin});
    const isolated=await ctx.newPage();
    const errors=[];isolated.on('pageerror',e=>errors.push(e.name));
    const inspect=async()=>{
      await isolated.waitForFunction(()=>!!window.aiespWorkbench?.getProject());
      await isolated.evaluate(()=>{
        aiespWorkbench.openPanel('serial');aiespWorkbench.showWorkspace();
      });
      await isolated.locator('#serial-port').selectOption('uart0');
      return isolated.evaluate(async({key,serialized})=>{
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        const p=aiespWorkbench.getProject();
        return {seen:document.querySelector('#serial-output').textContent.includes('old-page-only'),
          draft:document.querySelector('#serial-input').value==='old-command',
          kept:localStorage.getItem(key)===serialized,name:p.name,id:p.projectId};
      },{key,serialized});
    };
    await isolated.goto(url.href);
    const first=await inspect();
    check(first.seen&&first.kept,'Initial page migration lost previously visible history');
    await isolated.reload();
    const previous=await inspect();
    check(previous.id===first.id&&!previous.seen&&!previous.draft&&previous.kept,'Restoring a project misattributed legacy output');
    await isolated.goto('about:blank');
    await isolated.goto(link);
    const shared=await inspect();
    check(shared.id!==first.id&&shared.name==='回环测试'&&!shared.seen&&!shared.draft&&shared.kept,'Shared project received legacy records');
    check(errors.length===0,'An unexpected error occurred in the test page');
    return {migrated:first.seen,restored:previous.seen,shared:shared.seen,legacyPreserved:shared.kept};
  }finally{await ctx.close();}
}
