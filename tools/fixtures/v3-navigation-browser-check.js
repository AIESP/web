// Run only in a disposable profile at ?workbench=pro&lang=zh-CN&example=none.
// All projects, clipboard writes and file edits below are isolated fixtures.
async page=>{
  const assert=(ok,message)=>{if(!ok)throw Error(message);};
  const ready=()=>page.waitForFunction(()=>!!window.aiespWorkbench?.getProject()&&!document.querySelector('.v3-project-progress'));
  const frame=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  const params=()=>new URLSearchParams(new URL(page.url()).hash.slice(1));
  const click=selector=>page.locator(selector).click();
  const menu=async id=>{await click('#v3-project-menu-button');await click('[data-project-action="'+id+'"]');};
  const tab=label=>page.locator('.dv-tab').filter({hasText:label}).click();
  const matches=async(fields,label)=>{
    try{
      await page.waitForFunction(expected=>{
        const hash=new URLSearchParams(location.hash.slice(1));
        const w=window.aiespWorkbench;
        return w&&!document.querySelector('.v3-project-progress,#workbench-error[open]')&&
          w.getProject().projectId===hash.get('projectId')&&w.space===hash.get('space')&&
          Object.entries(expected).every(([key,value])=>hash.get(key)===value);
      },fields,{timeout:12000});
      await frame();
      assert(Object.entries(fields).every(([key,value])=>params().get(key)===value),'Unstable address '+label);
    }catch{throw Error(label+' '+JSON.stringify(await page.evaluate(()=>({
      active:window.aiespWorkbench?.space,panels:[...document.querySelectorAll('.dv-active-tab')].map(e=>e.textContent),
      error:!!document.querySelector('#workbench-error[open]'),fields:[...new URLSearchParams(location.hash.slice(1))].filter(([k])=>k!=='projectId'),
    }))));}
  };
  await ready();
  assert(await page.evaluate(async()=>{
    const {createProjectStore}=await import('./v3/project-storage.js');
    const store=createProjectStore();
    try{return new URL(location.href).searchParams.get('example')==='none'&&store.info().persistent&&
      (await store.list()).length===1&&aiespWorkbench.getProject().name==='设备实验台';}finally{store.close();}
  }),'Only run in a fresh test profile.');
  const a=params().get('projectId');
  assert(a&&await page.title()==='AIESP Pro · 产品实验台','Pro title and project ID');
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.__viewLink=value;}}}));
  await matches({panel:'device',space:'build',mode:'3d',diagram:'control'},'initial');
  await click('.v3-whole-connections [data-diagram-view=power]');
  await matches({diagram:'power'},'power diagram');
  await click('.v3-whole-connections [data-diagram-view=mechanical]');
  await matches({diagram:'mechanical'},'mechanical diagram');
  await page.goBack();await matches({diagram:'power'},'Back to power');
  assert(await page.locator('.v3-whole-connections [data-diagram-view=power]').getAttribute('aria-selected')==='true','Wrong diagram tab');
  await click('#view-2d');await matches({mode:'2d'},'2D');
  await page.goBack();await matches({mode:'3d'},'Back 3D');
  assert(await page.locator('#view-3d').getAttribute('aria-pressed')==='true','3D button');
  await click('[data-workspace=program]');
  await matches({space:'program',resource:'project',panel:'code',file:'main/main.c'},'source');
  await tab('串口与事件');
  await matches({space:'program',panel:'serial',also:'code'},'serial');
  await click('[data-resource=firmware]');
  await matches({resource:'firmware',panel:'serial'},'firmware');
  await click('#v3-ai-tab-tasks');
  await matches({ai:'tasks'},'AI log');
  await click('.v3-global-actions [aria-label="设置"]');
  await click('#v3-settings-tab-model');
  await matches({settings:'model'},'model settings');
  await page.goBack();await matches({settings:'general'},'Back general settings');
  await page.goBack();await matches({settings:null},'Back from settings');
  assert(!await page.locator('.v3-settings-dialog').isVisible(),'Settings remained open');
  await page.goForward();await matches({settings:'general'},'Forward settings');
  await page.keyboard.press('Escape');
  await matches({settings:null},'dismiss settings');
  await click('[data-resource=models]');
  await matches({resource:'models',panel:'models',also:'serial'},'models from Code');
  await page.getByRole('button',{name:'添加部件',exact:true}).click();
  await matches({modelTab:'edit'},'part edit');
  const partId=params().get('partId');
  assert(partId,'Part edit needs a part ID');
  await page.getByRole('tab',{name:/部件列表/}).click();
  await matches({modelTab:'parts',partId},'parts list');
  await page.goBack();await matches({modelTab:'edit',partId},'Back to edit');
  await menu('link');await page.waitForFunction(()=>!!window.__viewLink);
  const link=new URL(await page.evaluate(()=>window.__viewLink));
  assert(link.search==='?workbench=pro&lang=zh-CN'&&link.hash===new URL(page.url()).hash,'Incorrect copy link');
  await page.reload();await ready();
  await matches({space:'program',resource:'models',panel:'models',also:'serial',ai:'tasks',partId,modelTab:'edit'},'reload a view');
  assert(await page.evaluate(()=>aiespWorkbench.projectModels.getSelection()?.partId)===partId,'Part selection missing after reload');
  assert(await page.evaluate(()=>aiespWorkbench.stage==='models'&&document.querySelector('#v3-ai-tab-tasks').getAttribute('aria-selected')==='true'&&
    !!document.querySelector('[data-resource=models][aria-pressed=true]')&&
    [...document.querySelectorAll('.dv-active-tab')].some(el=>el.textContent.includes('串口'))),'Reloaded canvas/tabs disagree');
  await page.evaluate(async()=>{
    await aiespWorkbench.execute('project_write_file',{path:'main/url-marker.h',content:'#define FIRST_PROJECT 42\n',expectedContent:null});
    await aiespWorkbench.saveProject({wait:true});
  });
  await menu('new');
  await page.locator('.v3-starter-dialog [name=starter][value=servo-bench]').check();
  await page.locator('.v3-starter-dialog input[maxlength="240"]').fill('导航测试乙');
  await click('.v3-starter-dialog .v3-primary');
  await matches({space:'build',resource:'accessories',panel:'motion',also:'sensors'},'new project');
  const b=params().get('projectId');
  assert(b&&a!==b&&!page.url().includes(encodeURIComponent('导航测试乙')),'Project identity');
  await page.goBack();
  await matches({projectId:a,space:'program',resource:'models',panel:'models',also:'serial'},'Back to A');
  assert(await page.evaluate(()=>aiespWorkbench.getProject().files['main/url-marker.h']==='#define FIRST_PROJECT 42\n'),'A lost source');
  await page.goForward();await matches({projectId:b,panel:'motion'},'Forward to B');
  assert(await page.evaluate(()=>aiespWorkbench.getProject().name==='导航测试乙'&&!aiespWorkbench.getProject().files['main/url-marker.h']),'Mixed projects');
  await click('[data-workspace=simulate]');
  await matches({space:'simulate',panel:'scene'},'scene');
  await tab('场地测试');await matches({panel:'course-trials',also:'scene'},'trials');
  const scene=page.url();
  await menu('open');
  const picker=page.locator('.v3-project-choice[aria-label="设备实验台"]');
  const projectUrl=new URL(await picker.getAttribute('href'));
  assert(projectUrl.hash==='#projectId='+a,'Project menu href');
  await picker.click();await matches({projectId:a},'picker A');
  await page.goto(scene);await ready();
  await matches({projectId:b,panel:'course-trials',also:'scene'},'direct B');
  assert(await page.evaluate(()=>aiespWorkbench.stage==='scene'&&document.querySelector('.dv-active-tab')&&
    [...document.querySelectorAll('.dv-active-tab')].some(el=>el.textContent.includes('场地测试'))),'Missing scene or course panel');
  await page.goto(link.href);await ready();
  await matches({projectId:a,resource:'models',panel:'models',ai:'tasks'},'copied link to A');
  await click('a[data-edition=basic]');
  await page.waitForFunction(()=>!!window.espTester&&!!document.querySelector('[aria-current=page][data-edition=basic]'));
  assert(await page.title()==='AIESP Basic · 产品实验台'&&new URL(page.url()).hash===''&&!await page.evaluate(()=>!!window.aiespWorkbench),'Basic edition');
  await click('a[data-edition=pro]');await ready();await matches({projectId:a,space:'program',panel:'models'},'Basic to Pro');
  const clean=new URL('./',page.url());clean.search='?workbench=pro&lang=zh-CN';clean.hash='projectId=missing-test-id';
  await page.goto(clean.href);
  // Only the fragment changed, so an active editor can refuse the switch.
  await page.locator('#workbench-error[open]').waitFor({state:'visible'});
  assert(await page.evaluate(()=>aiespWorkbench.getProject().files['main/url-marker.h']==='#define FIRST_PROJECT 42\n'),'Same-document failure changed the editor');
  await page.locator('#workbench-error').getByRole('button',{name:'返回工作台'}).click();
  await matches({projectId:a},'same-document link failure');
  await page.goto('about:blank');await page.goto(clean.href);
  await page.locator('#v3-startup [data-failed]').waitFor({state:'visible'});
  assert(await page.getByText(/本浏览器中找不到这个项目/).isVisible()&&!await page.evaluate(()=>!!window.aiespWorkbench),'Missing project silently activated');
  await click('#v3-startup a');await ready();
  await matches({projectId:a},'recover from missing ID');
  assert(await page.evaluate(async()=>{
    const {createProjectStore}=await import('./v3/project-storage.js');const store=createProjectStore();
    try{return (await store.list()).length===2&&aiespWorkbench.getProject().files['main/url-marker.h']==='#define FIRST_PROJECT 42\n';}
    finally{store.close();}
  }),'Unexpected project creation or edit');
  return {passed:true,editions:2,projects:2,history:true,missingProject:true,modelSettings:true,serial:true,source:true,scene:true};
}
