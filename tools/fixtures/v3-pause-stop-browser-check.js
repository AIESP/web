// Fresh zh-CN context, example=none. A real WASM session is paused while
// waiting on a controlled provider. Stop precisely before IDB commit.
async page=>{
  if(!page.url().includes('example=none'))throw Error('Requires an isolated blank project');
  const cancel=await page.evaluateHandle(async()=>{
    const w=aiespWorkbench;
    const {createAgentSession}=await import('./v3/agent/session.js');
    const {createTaskCheckpointStore}=await import('./v3/agent/task-checkpoints.js');
    const {projectContext}=await import('./v3/project.js');
    const getContext=()=>projectContext(w.getProject());
    const store=createTaskCheckpointStore({getContext});
    if(await store.peek())throw Error('Expected an empty test store');
    const counts={model:0,stops:0};
    const provider={complete:(_, {signal})=>new Promise((resolve,reject)=>{
      counts.model++;
      document.documentElement.dataset.pauseProbe='waiting';
      signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
    })};
    const session=await createAgentSession({registry:{list:()=>[],execute:()=>{throw Error('No tools expected');}},
      getContext,provider,onEvent:w.onAgentEvent});
    w.setAgentSession(session,'fixture');
    w.showAi();
    const original=IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put=function(...args){
      const req=original.apply(this,args);
      if(this.transaction.db.name==='aiesp-agent-pauses-v1'&&args[0]?.key?.startsWith('agent-pause/')){
        req.addEventListener('success',()=>{
          const stop=[...document.querySelectorAll('.v3-ai-composer button')].find(el=>el.textContent.trim()==='停止任务');
          if(!stop?.disabled&&stop){counts.stops++;stop.click();}
        },{once:true});
      }
      return req;
    };
    return {counts,store,restore(){
      IDBObjectStore.prototype.put=original;
      delete document.documentElement.dataset.pauseProbe;
      store.close();
    }};
  });
  try{
    const prompt=page.locator('.v3-ai-composer textarea');
    await prompt.fill('请只说明当前设备的结构');
    await prompt.press('Enter');
    await page.waitForFunction(()=>document.documentElement.dataset.pauseProbe==='waiting');
    await page.getByRole('button',{name:'暂停任务',exact:true}).click();
    await page.locator('.v3-ai-progress[data-ai-status=cancelled]').waitFor({timeout:12000});
    const result=await cancel.evaluate(async({counts,store})=>{
      const saved=await store.peek();
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      return {...counts,projectId:aiespWorkbench.getProject().projectId,saved:!!saved,status:aiespWorkbench.getAgentState().status,
        canResume:[...document.querySelectorAll('.v3-ai-composer button')].some(n=>n.textContent.trim()==='继续任务'&&!n.disabled)};
    });
    if(result.model!==1||result.stops!==1||result.saved||result.canResume||result.status!=='cancelled')
      throw Error('Stopping during pause commit left a resumable task: '+JSON.stringify(result));
    await cancel.evaluate(f=>f.restore());
    await page.reload();
    await page.waitForFunction(()=>!!window.aiespWorkbench?.getProject());
    const stored=await page.evaluate(async id=>{
      if(aiespWorkbench.getProject().projectId!==id)throw Error('Wrong project after reload');
      const {createTaskCheckpointStore}=await import('./v3/agent/task-checkpoints.js');
      const {projectContext}=await import('./v3/project.js');
      const store=createTaskCheckpointStore({getContext:()=>projectContext(aiespWorkbench.getProject())});
      try{return !!(await store.peek());}finally{store.close();}
    },result.projectId);
    if(stored||await page.getByRole('button',{name:'继续任务',exact:true,disabled:false}).count())
      throw Error('Reload restored a cancelled task');
    const {projectId,...evidence}=result;
    return {...evidence,reloaded:true,storedAfterReload:stored};
  }finally{
    await cancel.evaluate(f=>f.restore()).catch(()=>{});
    await cancel.dispose();
  }
}
