// Start with the Chinese XIAO Robot Kit demo in an isolated desktop context.
// Interrupt the GLB only, then hold the real compressed bytes at 68%.
async page=>{
  const check=(ok,hint)=>{if(!ok)throw Error(hint);};
  await page.addInitScript(()=>{
    const fetch=window.fetch;
    let attempts=0;
    window.fetch=async function(input,options){
      const path=new URL(input.url??input,location.href).pathname;
      if(!path.endsWith('/robot.glb.gz'))return fetch(input,options);
      if(++attempts<=2)return new Response('',{status:503});
      const response=await fetch(input,options);
      if(!response.ok)return response;
      const bytes=new Uint8Array(await response.arrayBuffer());
      const split=Math.ceil(bytes.length*.681);
      return new Response(new ReadableStream({start(stream){
        stream.enqueue(bytes.slice(0,split));
        window.resumeAssembly=()=>{stream.enqueue(bytes.slice(split));stream.close();};
      }}),{headers:response.headers});
    };
  });
  await page.reload({waitUntil:'domcontentloaded'});
  const indicator=page.locator('.v3-model-download');
  await page.locator('.v3-model-download[data-phase=failed]').waitFor();
  check(!await page.locator('#v3-startup').count(),'Download failure left a full-page blocker');
  check(await page.locator('#start-runtime').isEnabled(),'The firmware is independent of the GLB');
  const selection=await page.evaluate(async()=>{
    const w=aiespWorkbench,id=w.getProject().models[0].id;
    const result=await w.execute('model_select',{kind:'imported',modelId:id,nodeId:'leg-right'});
    await w.execute('model_mesh_color',{id,nodeIds:['leg-right','foot-right','leg-left','foot-left'],color:'#FF8C00',opacity:0.5});
    await w.execute('project_write_file',{path:'main/note.c',content:'// keep me'});
    return result;
  });
  check(selection.selection.nodeId==='leg-right'&&selection.download.phase==='failed','Part tree lost the staged selection');
  if(!await indicator.locator('button').isVisible())await indicator.locator('summary').click();
  await indicator.getByRole('button',{name:'重新下载'}).click();
  await page.waitForFunction(()=>document.querySelector('.v3-model-download progress')?.value===68);
  const bytes=await indicator.locator('summary').getAttribute('title');
  check(bytes.includes('10.2 / 15.0 MB'),'Compressed byte totals differ from the pinned asset');
  await page.locator('.v3-project-button').click();
  for(const id of ['save','manual','export'])check(await page.locator('[data-project-action='+id+']').isDisabled(),id+' should wait for the GLB');
  check(await page.locator('[data-project-action=exit]').isEnabled(),'Cannot exit the demo');
  await page.locator('.v3-project-button').click();
  const results=await page.evaluate(async()=>{
    const w=aiespWorkbench,results=[];
    for(const action of ['project_save','project_download_zip','project_export_manual','workbench_capture']){
      try{await w.execute(action,{});results.push('unexpected success');}catch(error){results.push(error.code);}
    }
    window.resumeAssembly();
    return results;
  });
  check(results.every(code=>code==='MODEL_DOWNLOADING'),'Tools bypassed download guards');
  await indicator.waitFor({state:'detached'});
  await page.locator('#scene-mount[data-imported-mesh-preview]').waitFor();
  check(await page.locator('[data-project-action=save]').isEnabled(),'Saving never recovered');
  const state=await page.evaluate(()=>{
    const w=aiespWorkbench,p=w.getProject(),m=p.models[0],ids=[];
    for(const part of m.nodes.filter(p=>p.mesh)){
      const node=w.projectModels.getMeshNode({modelId:m.id,nodeId:part.id});
      if(node?.children.some(child=>child.isMesh&&child.material.color.getHexString()==='ff8c00'&&child.material.transparent&&child.material.opacity===.5))ids.push(part.id);
    }
    return {ids:ids.sort(),note:p.files['main/note.c']};
  });
  check(state.ids.join(',')==='foot-left,foot-right,leg-left,leg-right','The queued materials were not rendered');
  check(state.note==='// keep me','A retry reset the project');
  return {bytes,parts:state.ids,guards:results.length};
}
