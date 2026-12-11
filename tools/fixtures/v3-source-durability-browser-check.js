// Run only in a fresh, task-owned browser profile. Uses a separate test database;
// it never clears or changes the active workbench project's data.
// The caller owns browser cleanup. A real reload removes any JS asset cache.
async page => {
  const name='aiesp-source-durability-browser-'+Date.now();
  const seed=await page.evaluate(async name=>{
    const {createProjectStore}=await import('/web/platform/v3/project-storage.js');
    const {readProjectZip}=await import('/web/platform/v3/project-zip.js');
    const {createProject,createProjectController}=await import('/web/platform/v3/project.js');
    const {upsertParametricModel}=await import('/web/platform/v3/models/parametric-model.js');
    const response=await fetch('/web/platform/v3/examples/stackoma-v6/stackoma-v6.aiesp.zip');
    const archive=await readProjectZip(await response.blob()),store=createProjectStore({name,blobs:null});
    try {
      await store.importArchive(archive.project,archive.assets);
      const controller=createProjectController(archive.project);
      const added=upsertParametricModel(controller.get(),{id:'browser-test-bracket',name:'Persistence bracket',
        parts:[{id:'plate',shape:'box',sizeM:[0.06,0.004,0.02],positionM:[0,0.15,0]}]});
      controller.apply([{type:'set',field:'models',value:added.models},
        {type:'writeFile',path:'user/persistence.c',content:'// retained across project switch and reload\n'}]);
      await store.save(controller.get());
      const other=createProject({projectId:'source-test-new-project',name:'Separate project',scene:{schemaVersion:'1',productId:'m5stack-k151'},files:{'main/main.c':'// independent new project\n'}});
      await store.save(other);
      const reopened=await store.load(archive.project.projectId);
      if(reopened.files['user/persistence.c']!=='// retained across project switch and reload\n')throw Error('Project switch lost source edits');
      return {projectId:reopened.projectId,models:reopened.models.length,assetHashes:[...new Set(reopened.resources.filter(resource=>resource.storage==='local').map(resource=>resource.sha256))]};
    } finally {store.close();}
  },name);
  await page.reload();
  const result=await page.evaluate(async({name,seed})=>{
    const {createProjectStore,hashProjectBytes}=await import('/web/platform/v3/project-storage.js');
    const {createProjectZip,readProjectZip}=await import('/web/platform/v3/project-zip.js');
    const store=createProjectStore({name,blobs:null}),restored=createProjectStore({name:name+'-restored',blobs:null});
    try {
      const project=await store.load(seed.projectId);
      if(project.models.length!==seed.models||!project.models.some(model=>model.id==='browser-test-bracket'))throw Error('Reload lost the saved mechanical part');
      if(project.files['user/persistence.c']!=='// retained across project switch and reload\n')throw Error('Reload lost source edits');
      const zip=await createProjectZip(project,{getAsset:store.getAsset}),archive=await readProjectZip(zip);
      await restored.importArchive(archive.project,archive.assets);
      const after=await restored.load(seed.projectId);
      if(JSON.stringify(after)!==JSON.stringify(project))throw Error('ZIP changed the project');
      let sourceBytes=0;
      for(const hash of seed.assetHashes) {
        const bytes=await restored.getAsset(hash);
        if(await hashProjectBytes(bytes)!==hash)throw Error('A restored source does not match its receipt');
        sourceBytes+=bytes.length;
      }
      return {passed:true,persistent:store.info().persistent,reloaded:true,projectSwitch:true,customModels:true,sourceEdits:true,
        zipRoundtrip:true,sourceAssetsVerified:seed.assetHashes.length,sourceBytesVerified:sourceBytes,requiresOpfs:false};
    } finally {store.close();restored.close();}
  },{name,seed});
  if(!result.persistent)throw Error('Browser regression needs real IndexedDB, not a memory store');
  return result;
}
