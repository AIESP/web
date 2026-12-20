// Run only in a new isolated zh-CN Chromium context with example=none.
// Exercises two real locally saved projects; no changes to an existing profile.
// The fixture deliberately causes two browser script errors and one rejected
// promise. The runner must account for exactly those three page errors.
async page=>{
  const check=(ok,msg)=>{if(!ok)throw Error(msg);};
  const frames=count=>page.evaluate(async n=>{while(n--)await new Promise(resolve=>requestAnimationFrame(resolve));},count);
  const call=(name,args={})=>page.evaluate(([name,args])=>aiespWorkbench.execute(name,args),[name,args]);
  const watch='M5Stack StopWatch',bench='舵机与车轮体验';
  const notice='ResizeObserver loop completed with undelivered notifications.';
  const dialog=page.locator('#workbench-error[open]'),progress=page.locator('.v3-project-progress');
  const header=page.locator('.v3-project-button');
  const menu=async action=>{await header.click();await page.locator('[data-project-action="'+action+'"]').click();};
  const ready=async name=>{
    await page.waitForFunction(n=>aiespWorkbench.getProject().name===n&&
      document.querySelector('.v3-project-button').textContent.includes(n)&&
      !document.querySelector('.v3-project-progress, .v3-project-choice, #v3-header[inert]'),name,{timeout:25000});
    await frames(6);
  };
  const choose=async name=>{
    await menu('open');
    await page.locator('.v3-project-choice[aria-label="'+name+'"]').click();
  };
  const open=async name=>{await choose(name);await ready(name);};
  const save=async()=>check(await page.evaluate(async()=>{
    const r=await aiespWorkbench.saveProject({wait:true});return !!r&&r.persistent!==false;
  }),'A durable test store is required');
  const dismiss=async()=>{
    await dialog.getByRole('button',{name:'返回工作台'}).click();
    await dialog.waitFor({state:'detached'});await frames(2);
  };
  // Compare authored content, not presentation revisions or simulator epochs.
  const snapshot=()=>page.evaluate(async()=>{
    const p=aiespWorkbench.getProject();
    const fields=[p.projectId,p.name,p.scene.productId,p.files,p.models,p.system,p.resources,p.build,p.workspace.playground];
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(fields)));
    return Array.from(new Uint8Array(hash)).join('.');
  });
  const original=await page.evaluate(async()=>{
    if(new URL(location.href).searchParams.get('example')!=='none'||!navigator.locks)return false;
    const {createProjectStore}=await import('./v3/project-storage.js');
    const store=createProjectStore();
    try{
      const current=aiespWorkbench.getProject(),items=await store.list();
      return current.name==='设备实验台'&&!current.models?.length&&items.length===1&&items[0].projectId===current.projectId;
    }finally{store.close();}
  });
  check(original,'Use a fresh temporary test profile');
  await call('controller_replace',{controllerId:'primary',productId:'m5stack-stopwatch'});
  await call('project_rename',{name:watch});
  await call('project_write_file',{path:'main/switch-marker.h',content:'#define WATCH_BUILD 17\n',expectedContent:null});
  await call('model_save',{id:'bracket',name:'Test bracket',parts:[{id:'base',shape:'box',sizeM:[.016,.006,.003]}]});
  await page.evaluate(async()=>{const w=aiespWorkbench;await w.setSpace('build');w.openPanel('device');w.showWorkspace();});
  await frames(6);await save();
  let sourceHash=await snapshot();
  await menu('new');
  await page.locator('.v3-starter-dialog [name="starter"][value="servo-bench"]').check();
  await page.locator('.v3-starter-dialog input[maxlength="240"]').fill(bench);
  await page.locator('.v3-starter-dialog .v3-primary').click();
  await ready(bench);
  await call('playground_configure',{id:'ground',scenarioId:'straight-lane',vehicleScale:5});
  await page.evaluate(async()=>{const w=aiespWorkbench;await w.setSpace('simulate');w.openPanel('scene');w.showWorkspace();});
  await frames(6);await save();
  const benchHash=await snapshot();
  const benchId=await page.evaluate(()=>aiespWorkbench.getProject().projectId);
  check(benchHash!==sourceHash&&await page.evaluate(()=>aiespWorkbench.getProject().scene.productId==='m5stack-stopwatch'),'Expected the same controller in two different projects');
  await open(watch);
  check(sourceHash===await snapshot()&&!await dialog.count(),'Initial watch read-back');
  // Block the app's own storage lock to hold the old project during an
  // open. No timer assumptions about when the platform reaches the lock.
  const duringOpen=async work=>{
    await page.evaluate(()=>new Promise(resolve=>{
      navigator.locks.request('aiesp-projects:aiesp-projects-v1',()=>new Promise(release=>{
        const timeout=setTimeout(release,20000);
        window.__releaseSwitch=()=>{clearTimeout(timeout);release();};resolve();
      }));
    }));
    try{
      await choose(bench);
      await page.evaluate(async()=>{
        const until=performance.now()+5000;
        do{
          const locks=await navigator.locks.query();
          if(locks.pending.some(x=>x.name==='aiesp-projects:aiesp-projects-v1'))return;
          await new Promise(resolve=>requestAnimationFrame(resolve));
        }while(performance.now()<until);
        throw Error('No pending project lock for the selected target');
      });
      check(await progress.isVisible()&&(await progress.innerText()).includes(bench),'No progress for a pending activation');
      await work();
    }finally{await page.evaluate(()=>{window.__releaseSwitch();delete window.__releaseSwitch;});}
    await ready(bench);
    check(await snapshot()===benchHash,'Opening changed project content');
    check(await page.evaluate(()=>aiespWorkbench.space==='simulate'&&aiespWorkbench.stage==='scene'&&
      !!document.querySelector('#scene-mount canvas')?.clientWidth),'Lost field view');
  };
  const warnings=()=>page.evaluate(()=>window.__switchReports);
  await page.evaluate(msg=>{
    window.__switchReports=[];
    addEventListener('error',event=>{
      if(event.isTrusted&&event.message===msg&&event.error==null)
        window.__switchReports.push({line:event.lineno,column:event.colno,prevented:event.defaultPrevented});
    });
  },notice);
  const nativeNotice=async()=>{
    // A browser-generated event, not a fabricated ErrorEvent.
    const before=(await warnings()).length;
    await page.evaluate(async()=>{
      const box=document.createElement('div');
      box.style.cssText='position:fixed;left:-50px;top:0;width:8px;height:8px';
      const ro=new ResizeObserver(()=>{box.style.width='12px';});
      try{
        document.body.append(box);ro.observe(box);
        for(let i=0;i<5;i++)await new Promise(resolve=>requestAnimationFrame(resolve));
      }finally{ro.disconnect();box.remove();}
    });
    const seen=await warnings();
    check(seen.length===before+1&&!seen.at(-1).prevented,'Lost or intercepted a native diagnostic');
  };
  await duringOpen(async()=>{
    await page.keyboard.press('Escape');
    check(await page.evaluate(()=>document.querySelector('#v3-header').inert&&!!document.querySelector('.v3-project-progress')),'Esc made the outgoing project interactive');
    const sizes=await page.evaluate(async()=>{
      const mount=document.querySelector('#scene-mount'),original=Object.getOwnPropertyDescriptor(document,'hidden');
      const width=mount.style.width,heights=[mount.clientHeight];
      try{
        for(const hidden of [true,false]){
          Object.defineProperty(document,'hidden',{get:()=>hidden,configurable:true});
          document.dispatchEvent(new Event('visibilitychange'));
          mount.style.width=hidden?(mount.clientWidth-4)+'px':width;
          for(let i=0;i<5;i++)await new Promise(resolve=>requestAnimationFrame(resolve));
          heights.push(mount.clientHeight);
        }
      }finally{
        if(original)Object.defineProperty(document,'hidden',original);else delete document.hidden;
        document.dispatchEvent(new Event('visibilitychange'));mount.style.width=width;
      }
      return heights;
    });
    check(sizes[0]>0&&new Set(sizes).size===1&&!(await warnings()).length,'Visibility changed canvas height during activation');
    await nativeNotice();
    check(!await dialog.count(),'Layout notification opened a failure dialog');
  });
  check(!await dialog.count(),'Native warning interrupted the target');
  await open(watch);
  check(sourceHash===await snapshot(),'Watch source or bracket changed');
  // Fault only one read of the target. Change the returned copy, never the
  // stored records. An aborted transaction simulates a transient read error.
  const failRead=async(fault='abort')=>{
    await menu('open');
    await page.evaluate(({id,fault})=>{
      const original=IDBObjectStore.prototype.get;
      window.__undoFault=()=>{IDBObjectStore.prototype.get=original;};
      IDBObjectStore.prototype.get=function(key){
        const request=original.call(this,key);
        if(this.transaction.db.name==='aiesp-projects-v1'&&this.transaction.mode==='readonly'&&key==='project/'+id){
          window.__undoFault();
          if(fault==='abort')this.transaction.abort();
          else request.addEventListener('success',()=>{
            const row=structuredClone(request.result);
            if(fault==='corrupt')row.value.bytes+=1;
            Object.defineProperty(request,'result',{value:fault==='missing'?undefined:row});
          },{once:true});
        }
        return request;
      };
    },{id:benchId,fault});
    try{
      await page.locator('.v3-project-choice[aria-label="'+bench+'"]').click();
      await dialog.waitFor({timeout:5000});
    }finally{await page.evaluate(()=>{window.__undoFault();delete window.__undoFault;});}
    await progress.waitFor({state:'detached'});
    check((await dialog.locator('h2').innerText()).includes('未能读取项目'),'Missing read error');
    const [code,hint]={
      abort:['STORAGE_FAILED','浏览器未能读取目标项目'],
      corrupt:['STORAGE_CORRUPT','完整性检查'],
      missing:['PROJECT_NOT_FOUND','重新选择项目'],
    }[fault];
    check((await dialog.locator('#workbench-error-message').innerText()).includes(hint),'No recovery hint for '+fault);
    check((await dialog.locator('pre').textContent()).includes(code),'Missing '+code);
  };
  const retryRead=dialog.getByRole('button',{name:'重新打开项目'});
  for(const fault of ['missing','corrupt']){
    await failRead(fault);
    check(!await retryRead.count(),'Unsafe retry for '+fault);
    await dismiss();
    check(await snapshot()===sourceHash&&!await progress.count(),'Changed the source on '+fault);
  }
  await failRead();
  const context=dialog.locator('.error-context');
  check((await context.innerText()).includes(bench)&&(await context.innerText()).includes(watch),'Missing failed target or active project');
  check(await context.getByRole('status').innerText().then(s=>s.includes(watch)),'Failed read claimed the target was active');
  check(sourceHash===await snapshot(),'Failed load altered the source');
  await retryRead.click();
  await ready(bench);
  check(await snapshot()===benchHash&&!await dialog.count(),'Read retry failed');
  await open(watch);
  check(await snapshot()===sourceHash,'Retry changed the source');

  // Model/agent operations can change a project while a modal is visible.
  // Reusing the old authorization must not discard that independent edit.
  await failRead();
  await call('project_write_file',{path:'main/switch-change.h',content:'#define KEEP_EDIT 1\n',expectedContent:null});
  const modified=await snapshot();
  check(modified!==sourceHash,'Missing concurrent edit');
  await retryRead.click();
  await dialog.waitFor({state:'detached'});await frames(6);
  check(await page.getByText('当前项目或编辑状态已变化，请核对后重新选择项目。',{exact:true}).isVisible(),'Stale retry has no notice');
  check(!await page.locator('#v3-header').evaluate(e=>e.inert)&&!await progress.count(),'Read failure locked the workspace');
  check(await snapshot()===modified,'Stale read retry discarded changes');
  sourceHash=modified;
  await save();

  // Deliver a genuine uncaught script error with the same text as the
  // browser's deferred notification. Only the browser notice may be skipped.
  const script=new URL('./switch-sentinel.js?testOnly=hidden-parameter',page.url()).href;
  await page.route(script,route=>route.fulfill({contentType:'text/javascript',body:'setTimeout(()=>{throw new TypeError('+JSON.stringify(notice)+')},0)'}));
  await duringOpen(async()=>{
    await page.addScriptTag({url:script});
    await dialog.waitFor({timeout:5000});
    check((await dialog.locator('h2').innerText()).includes('页面发生错误'),'Actual exception hidden');
    const detail=await dialog.locator('pre').textContent();
    check(detail.includes('switch-sentinel.js:1:')&&!detail.includes('hidden-parameter')&&!detail.includes('://'),'Unsafe or missing script location');
    const rows=await context.innerText();
    check(rows.includes('报错时项目')&&rows.includes(watch)&&rows.includes(bench)&&rows.includes('主控'),'Missing switch context');
    await nativeNotice();
    check(await dialog.locator('pre').textContent()===detail,'Resize replaced a real error');
    const second=new URL('./other-sentinel.js?testOnly=hidden-parameter',page.url()).href;
    await page.route(second,route=>route.fulfill({contentType:'text/javascript',body:'setTimeout(()=>{throw new RangeError('+JSON.stringify(notice)+')},0)'}));
    await page.addScriptTag({url:second});
    await page.waitForFunction(()=>document.querySelector('#workbench-error pre')?.textContent.includes('other-sentinel.js:1:'),null,{timeout:5000});
    const both=await dialog.locator('pre').textContent();
    check(await dialog.count()===1&&both.includes(detail)&&both.includes('RangeError')&&!both.includes('hidden-parameter'),'Lost one of two identical messages');
  });
  check((await context.getByRole('status').innerText()).includes(bench),'Stale project after activation');
  check(!decodeURIComponent(await dialog.locator('a#report-runtime-issue').getAttribute('href')).includes(bench),'Project name added to issue report');
  await dismiss();
  check(await snapshot()===benchHash,'Returning to the workbench changed the bench');

  // Promise rejections must not pass through the native layout filter.
  await page.evaluate(msg=>{setTimeout(()=>Promise.reject(new Error(msg)),0);},notice);
  await dialog.waitFor({timeout:5000});
  check((await dialog.locator('pre').textContent()).includes(notice),'Unhandled rejection suppressed');
  await dismiss();
  const deferred=(await warnings()).length;
  check(deferred===2,'Unexpected resize loop');
  await open(watch);check(await snapshot()===sourceHash,'Source content changed after retry');
  await open(bench);check(await snapshot()===benchHash,'Bench content changed after retry');
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>!!window.aiespWorkbench?.getProject());
  await ready(bench);
  check(await snapshot()===benchHash&&!await dialog.count(),'Reload did not restore the active project');
  await open(watch);
  check(sourceHash===await snapshot()&&!await dialog.count(),'Source project lost on reload');
  return {passed:true,distinctProjects:true,deferred,missingAndCorruptGuarded:true,failedReadRecovered:true,staleRetryBlocked:true,exceptionPreserved:true,distinctSources:2,rejectionPreserved:true,reloaded:true};
}
