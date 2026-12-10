// Production workbench + real compiled ESP32-S3 images, in a task-owned browser.
// The foreground driver serves only an explicitly supplied controlled build.
async page => {
  const checks=[],assert=(value,message)=>{if(!value)throw Error(message);};
  const record=(name,value=true)=>checks.push({name,value});
  try {
  await page.waitForFunction(()=>Boolean(window.aiespWorkbench),undefined,{timeout:60000});
  await page.evaluate(async()=>{
    const {loadCatalog,createDefaultScene}=await import('./catalog.js');
    await espTester.configure(createDefaultScene(await loadCatalog(),'m5stack-k128'));
  });
  await page.waitForFunction(()=>aiespWorkbench.getProject().scene.productId==='m5stack-k128');
  await page.evaluate(()=>aiespWorkbench.showResource('firmware'));
  await page.locator('[data-firmware-tab="local"]').click();
  await page.evaluate(async()=>{
    const bytes=await (await fetch('/_project_fixture/merged.bin')).arrayBuffer(),file=new File([bytes],'older-merged.bin'),transfer=new DataTransfer();
    transfer.items.add(file);const input=document.getElementById('firmware-file');input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await page.waitForFunction(()=>aiespWorkbench.getProject().build.imported?.format==='image',undefined,{timeout:60000});
  await page.evaluate(async()=>{
    const source=await (await fetch('/tools/fixtures/v3-electronics-firmware/main/main.c')).text();
    await aiespWorkbench.execute('project_write_file',{path:'main/main.c',content:source});await aiespWorkbench.saveProject();
    const {createOpfsProjectBlobs,createProjectStore,hashProjectBytes}=await import('./v3/project-storage.js'),{preserveFirmwareSource}=await import('./v3/firmware/build-service.js'),{applyProjectChanges}=await import('./v3/project.js'),{createProjectZip}=await import('./v3/project-zip.js');
    const store=createProjectStore({blobs:createOpfsProjectBlobs()}),layout=await (await fetch('/_project_fixture/build/flasher_args.json')).json(),paths=['flasher_args.json',...Object.values(layout.flash_files)],files=[];
    for(const path of paths){const data=await (await fetch('/_project_fixture/build/'+path)).arrayBuffer(),file=new File([data],path.split('/').at(-1));Object.defineProperty(file,'webkitRelativePath',{value:path});files.push(file);}
    const encoded=await preserveFirmwareSource(store,{format:'build',files},{group:'build',kind:'derived'}),{resources,...selection}=encoded,current=aiespWorkbench.getProject();
    const sourceFingerprint=await hashProjectBytes(JSON.stringify(Object.entries(current.files).sort(([a],[b])=>a.localeCompare(b))));
    const candidate=applyProjectChanges(current,[
      {type:'rename',name:'Persistence B'},
      {type:'set',field:'build',value:{...current.build,lastBuild:{...selection,sourceFingerprint,receipt:{provenance:'controlled-existing-IDF-v5.5.3-build'}},selection:{type:'build'}}},
      {type:'set',field:'resources',value:[...current.resources.filter(item=>item.group!=='build'),...resources]},
    ]).project;
    window.__persistenceCheck={initialId:current.projectId,source,selectedAssetHashes:resources.map(resource=>resource.sha256),zip:await createProjectZip(candidate,{getAsset:hash=>store.getAsset(hash)})};
    store.close();
    const transfer=new DataTransfer();transfer.items.add(new File([__persistenceCheck.zip],'selected-build.aiesp.zip',{type:'application/zip'}));
    const input=document.querySelector('#v3-project-menu input[type=file]');input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await page.waitForFunction(()=>aiespWorkbench.getProject().name==='Persistence B'&&aiespWorkbench.getProject().projectId!==__persistenceCheck.initialId,undefined,{timeout:60000});
  const first=await page.evaluate(async()=>{
    const {createOpfsProjectBlobs,createProjectStore}=await import('./v3/project-storage.js'),store=createProjectStore({blobs:createOpfsProjectBlobs()}),current=aiespWorkbench.getProject();
    const saved=await store.load(current.projectId);store.close();
    if(saved.build.selection.type!=='build'||saved.build.imported.format!=='image'||saved.build.lastBuild.format!=='build')throw Error('The selected build was replaced by an older import.');
    sessionStorage.setItem('v3-persistence-test',JSON.stringify({projectB:current.projectId,source:__persistenceCheck.source,hashes:__persistenceCheck.selectedAssetHashes}));
    return {id:current.projectId,files:Object.keys(saved.files),selected: saved.build.selection.type,localFiles:saved.resources.filter(item=>item.group==='build').length};
  });
  record('actual-ui-local-import-and-selected-build-zip',first);
  await page.evaluate(async()=>{await aiespWorkbench.setSpace('simulate');await aiespWorkbench.saveProject();});
  await page.reload();await page.waitForFunction(()=>Boolean(window.aiespWorkbench),undefined,{timeout:60000});
  const restored=await page.evaluate(()=>{
    const expected=JSON.parse(sessionStorage.getItem('v3-persistence-test')),project=aiespWorkbench.getProject();
    return {id:project.projectId,source:project.files['main/main.c']===expected.source,selected:project.build.selection.type,space:aiespWorkbench.space,localLabel:document.getElementById('local-file-name').textContent};
  });
  assert(restored.id===first.id&&restored.source&&restored.selected==='build'&&restored.space==='simulate','Active project, source, selected artifact and layout must survive a full reload.');
  record('reload-project-source-artifact-and-layout',restored);
  await page.evaluate(async()=>{await aiespWorkbench.execute('firmware_load',{source:'project'});await aiespWorkbench.execute('run_start');await espTester.waitFor({serialIncludes:'V3_ELECTRONICS_READY',timeoutMs:120000});await aiespWorkbench.execute('run_pause');});
  const run=await page.evaluate(async()=>{
    const state=await espTester.observe(),{hashProjectBytes}=await import('./v3/project-storage.js'),id=aiespWorkbench.getProject().projectId;
    if(state.storage.scope.namespace!==await hashProjectBytes(id))throw Error('The loaded guest did not use its own project Flash namespace.');
    if(state.firmware.localLayout?.format!=='build'||state.firmware.localLayout.segments.length!==3)throw Error('The runtime did not retain the selected local build layout.');
    return {marker:state.serialByPort.uart0.includes('V3_ELECTRONICS_READY'),namespace:state.storage.scope.namespace,segments:state.firmware.localLayout.segments,artifacts:state.firmware.artifacts.map(({sha256,bytes,kind})=>({sha256,bytes,kind})),tfSlot:state.sdCard.slot};
  });record('real-rom-boot-selected-split-build',run);
  await page.evaluate(async()=>{
    const inspection=await espTester.inspectFirmwareConfiguration();if(!inspection.available)throw Error('The controlled fixture does not expose the supported test NVS partition.');
    await espTester.writeFirmwareConfiguration({type:'uiflow2',name:'Project-isolation fixture',server:'example.invalid',ssid:'AIESP_PERSISTENCE_B',password:''},{sessionId:inspection.sessionId});
    const image=(await espTester.exportSdCard()).bytes;image[image.length-100]=183;await espTester.attachSdCard({bytes:image});await espTester.flushSdCard();
    const state=await espTester.observe();if(state.storage.pristine||state.storage.changedPages<1)throw Error('The test did not make an owned Flash overlay.');
    const test=JSON.parse(sessionStorage.getItem('v3-persistence-test'));test.flashKey=state.storage.scope.key;test.flashPages=state.storage.changedPages;sessionStorage.setItem('v3-persistence-test',JSON.stringify(test));await aiespWorkbench.saveProject();
  });record('owned-flash-and-tf-markers-created');
  const download=page.waitForEvent('download');await page.locator('#v3-project-menu-button').click();await page.locator('[data-project-action="export"]').click();
  const exported=await download;assert(exported.suggestedFilename().endsWith('.aiesp.zip'),'The project menu must download a whole ZIP.');record('actual-project-menu-zip-download',exported.suggestedFilename());
  await page.evaluate(async()=>{
    const {createOpfsProjectBlobs,createProjectStore}=await import('./v3/project-storage.js'),{createProjectZip}=await import('./v3/project-zip.js'),{applyProjectChanges}=await import('./v3/project.js'),store=createProjectStore({blobs:createOpfsProjectBlobs()});
    const next=applyProjectChanges(aiespWorkbench.getProject(),[{type:'rename',name:'Persistence C'}]).project,zip=await createProjectZip(next,{getAsset:hash=>store.getAsset(hash)});store.close();
    const data=new Uint8Array(await zip.arrayBuffer()),needle=new TextEncoder().encode('AIESP_PERSISTENCE_B');
    for(let at=0;at<=data.length-needle.length;at++)if(needle.every((value,index)=>data[at+index]===value))throw Error('Private Flash content entered the portable project archive.');
    const transfer=new DataTransfer();transfer.items.add(new File([zip],'second-project.aiesp.zip',{type:'application/zip'}));const input=document.querySelector('#v3-project-menu input[type=file]');input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await page.waitForFunction(()=>aiespWorkbench.getProject().name==='Persistence C',undefined,{timeout:60000});
  await page.evaluate(async()=>aiespWorkbench.execute('firmware_load',{source:'project'}));
  const isolated=await page.evaluate(async()=>{
    const expected=JSON.parse(sessionStorage.getItem('v3-persistence-test')),state=await espTester.observe(),image=(await espTester.exportSdCard()).bytes;
    if(state.storage.scope.key===expected.flashKey||!state.storage.pristine||state.storage.changedPages!==0||image[image.length-100]===183)throw Error('A different project reused private Flash or TF state.');
    return {flashPristine:state.storage.pristine,flashPages:state.storage.changedPages,tfMarkerAbsent:image[image.length-100]!==183,differentScope:state.storage.scope.key!==expected.flashKey};
  });record('identical-firmware-new-project-private-storage-isolation',isolated);
  await page.locator('#v3-project-menu-button').click();await page.locator('[data-project-action="open"]').click();await page.locator('.v3-project-choice').filter({hasText:'Persistence B'}).click();
  await page.waitForFunction(()=>aiespWorkbench.getProject().name==='Persistence B',undefined,{timeout:60000});await page.evaluate(async()=>aiespWorkbench.execute('firmware_load',{source:'project'}));
  const original=await page.evaluate(async()=>{
    const expected=JSON.parse(sessionStorage.getItem('v3-persistence-test')),state=await espTester.observe(),image=(await espTester.exportSdCard()).bytes;
    if(state.storage.scope.key!==expected.flashKey||state.storage.pristine||state.storage.changedPages<1||image[image.length-100]!==183)throw Error('Reopening the original project did not restore its private data.');
    return {sameScope:state.storage.scope.key===expected.flashKey,flashPages:state.storage.changedPages,tfMarkerRestored:true};
  });record('original-project-private-storage-preserved',original);
  return {ok:true,checks,boundary:'Actual source/artifact persistence and ROM execution. Host-only NVS/TF markers test namespace isolation; this does not certify UIFlow or guest filesystem behavior.'};
  } catch(error) { return {ok:false,checks,error:{message:error.message}}; }
}
