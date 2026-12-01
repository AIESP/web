async page => {
 const origin=__ORIGIN__,out=__OUTPUT__,rows=[],failures=[],errors=[],loaded=new Map(),pending=[];
 page.on('pageerror',error=>errors.push(error.message));
 page.on('response',response=>{if(!response.url().startsWith(origin)||response.status()!==200)return;pending.push((async()=>{const bytes=await response.body();loaded.set(new URL(response.url()).pathname,{path:new URL(response.url()).pathname,bytes:bytes.length,sha256:Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex')});})().catch(()=>{}));});
 await page.setViewportSize({width:1660,height:1120});await page.goto(origin+'/platform/?lang=en');await page.waitForFunction(()=>window.espTester?.configure);
 await page.evaluate(async()=>{
  const T=await import('./vendor/three.module.min.js'),prior=T.Scene.prototype.onBeforeRender;window.__inspectionRegression={};
  T.Scene.prototype.onBeforeRender=function(renderer,scene,camera,...rest){if(this.getObjectByName('viewer-orbit'))Object.assign(__inspectionRegression,{scene:this,camera});return prior.call(this,renderer,scene,camera,...rest);};
  const {loadCatalog,createDefaultScene}=await import('./catalog.js'),catalog=await loadCatalog(),scene=createDefaultScene(catalog,'m5stack-k151');scene.firmware=null;
  scene.assembly={schemaVersion:'1',revision:0,appliedRevision:0,devices:[],positions3d:{},links:[{id:'saved-source',kind:'cable',a:{nodeId:'device:host',portId:'grove-a'},b:null},{id:'saved-legacy',kind:'cable',a:{nodeId:'device:host',portId:'grove-1'},b:null}]};scene.accessories=[];await espTester.configure(scene);
 });
 await page.waitForFunction(()=>document.querySelector('#scene-mount').dataset.modelStatus==='ready'&&__inspectionRegression.scene);await page.waitForTimeout(500);
 const slider=page.locator('#inspect-model');if(await slider.isDisabled())throw Error('ordinary inspection slider disabled');
 const input=async value=>{await slider.evaluate((el,v)=>{el.value=String(v);el.dispatchEvent(new Event('input',{bubbles:true}));},value);await page.waitForTimeout(400);};
 await input(0);await page.locator('[data-assembly-node="device:host"] [data-assembly-port="grove-a"]').click();await page.waitForTimeout(550);
 await page.waitForTimeout(180); // Keep the ordinary picker selection active throughout slider inputs.
 const capture=()=>page.evaluate(async()=>{
  const T=await import('./vendor/three.module.min.js'),{portViewSamples}=await import('./viewer-camera.js'),{scene,camera}=__inspectionRegression,base=scene.getObjectByName('device-assembly'),preview=scene.getObjectByName('assembly-connection-preview'),state=preview.userData.previewState,row=state.ports.find(p=>p.selected),anchor=base.getObjectByName('connector:grove-a:mouth'),marker=preview.getObjectByName('assembly-port-marker:device:host:grove-a');
  base.updateWorldMatrix(true,true);const world=object=>object.getWorldPosition(new T.Vector3()).toArray(),worldSamples=values=>values.map(p=>new T.Vector3(...p).applyMatrix4(base.matrixWorld).toArray()),fresh=portViewSamples(anchor,base),stored=row.focusSamples,viewer=JSON.parse(sessionStorage.getItem('aiesp:workbench-state:v1:'+location.pathname)).ui.viewer.state,observed=await espTester.observe();
  const legacy=state.ports.find(p=>p.nodeId==='device:host'&&p.portId==='grove-1');return{legacy:legacy?{positionStatus:legacy.positionStatus,normal:legacy.normal||null,focusDirection:legacy.focusDirection||null,focusSamples:legacy.focusSamples}:null,sliderValue:Number(document.querySelector('#inspect-model').value),percent:document.querySelector('#inspection-percent').textContent,selected:state.selected,ariaPressed:document.querySelector('[data-assembly-node="device:host"] [data-assembly-port="grove-a"]').getAttribute('aria-pressed'),positionStatus:row.positionStatus,markerWorld:world(marker),sourceWorld:world(anchor),storedFocusSamples:stored,freshFocusSamples:fresh,storedWorldSamples:worldSamples(stored),freshWorldSamples:worldSamples(fresh),anchorMatrixWorld:anchor.matrixWorld.toArray(),camera:{position:camera.position.toArray(),quaternion:camera.quaternion.toArray(),projection:camera.projectionMatrix.toArray()},viewer,previewLinks:state.links,savedLinks:observed.scene.assembly.links,runtimeStatus:observed.status,firmware:observed.firmware,accessories:observed.scene.accessories};
 });
 const before=await capture(),viewKey=value=>JSON.stringify(Object.fromEntries(['orientation','zoom','pan','focus','frame'].map(key=>[key,value[key]]))),distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
 for(const value of[0,25,50,75,100,0,0]){
  await input(value);const row=await capture();row.markerErrorMm=distance(row.markerWorld,row.sourceWorld);row.sampleErrorMm=Math.max(...row.storedWorldSamples.map((p,i)=>distance(p,row.freshWorldSamples[i])));row.navigationPreserved=viewKey(row.viewer)===viewKey(before.viewer);row.linksPreserved=JSON.stringify(row.savedLinks)===JSON.stringify(before.savedLinks);row.sourceMovementMm=distance(row.sourceWorld,before.sourceWorld);rows.push(row);
  if(row.sliderValue!==value||row.ariaPressed!=='true'||row.positionStatus!=='source-anchor'||row.markerErrorMm>1e-8||row.sampleErrorMm>1e-8||!row.navigationPreserved||!row.linksPreserved||row.runtimeStatus!=='configured'||row.firmware!==null||row.accessories.length||row.legacy?.positionStatus!=='schematic-position'||row.legacy?.normal||row.legacy?.focusDirection||row.legacy?.focusSamples?.length)failures.push({inspection:value,markerErrorMm:row.markerErrorMm,sampleErrorMm:row.sampleErrorMm,navigationPreserved:row.navigationPreserved,linksPreserved:row.linksPreserved});
  if(value===25||value===50||value===100)await page.locator('#device-stage').screenshot({path:out+'/inspection-'+value+'.png'});
 }
 // Exercise actual exported viewer guard behavior separately from the ordinary app.
 const boundaries=await page.evaluate(async()=>{
  const {createSceneView}=await import('./scene-view.js'),mount=document.createElement('div');mount.style.cssText='width:400px;height:300px';document.body.append(mount);const calls=[];const viewer=createSceneView(mount,{isRunning:()=>false,onInspectionChange:value=>calls.push(value)});
  try{
   const before=viewer.getInspection(),empty=viewer.setInspectionProgress(.5);viewer.setProduct({id:'no-model-regression',name:'No model',controls:[],runtime:{board:null}});const afterSet=viewer.getInspection(),count=calls.length,noModel=viewer.setInspectionProgress(.5),unchanged=viewer.setInspectionProgress(0),noExtraCallbacks=calls.length===count;
   const {loadCatalog}=await import('./catalog.js'),catalog=await loadCatalog(),product=catalog.products.find(p=>p.id==='m5stack-k151');
   const ready=async()=>{for(let i=0;i<1000&&mount.dataset.modelStatus==='loading';i++)await new Promise(resolve=>setTimeout(resolve,10));if(mount.dataset.modelStatus!=='ready')throw Error('isolated production viewer did not become ready');};
   viewer.setProduct(product);const loading=viewer.setInspectionProgress(.5);await ready();const pausedLike=viewer.setInspectionProgress(.5),repeatedCount=calls.length,repeated=viewer.setInspectionProgress(.5),repeatedNoCallbacks=calls.length===repeatedCount;
   viewer.setMode('2d');const flat=viewer.setInspectionProgress(.75);viewer.setMode('3d');viewer.setProduct(product,{previewOnly:true});await ready();const preview=viewer.setInspectionProgress(.25);
   return{before,empty,afterSet,noModel,unchanged,noExtraCallbacks,loading,pausedLike,repeated,repeatedNoCallbacks,flat,preview,previewOnly:viewer.previewOnly,running:false};
  }finally{viewer.dispose();mount.remove();}
 });
 if(boundaries.before.available||boundaries.empty.available||boundaries.noModel.available||!boundaries.noExtraCallbacks||boundaries.loading.available||boundaries.pausedLike.progress!==.5||!boundaries.repeatedNoCallbacks||boundaries.flat.progress!==0||boundaries.preview.progress!==.25)failures.push({problem:'no-inspection-guard-changed'});
 await Promise.allSettled(pending);return{rows,failures,errors,boundaries,actualLoadedBytes:[...loaded.values()],scope:'ordinary app select PortA once and input slider without reselect; separate real-viewer empty/no-model guards',firmwareExecuted:false};
}
