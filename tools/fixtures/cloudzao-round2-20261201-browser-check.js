async page=>{
 const results=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
 for(const id of ['metalio-ink4','metalio-ink4-plus','cloudzao-claw-154']){
  await page.goto(`http://127.0.0.1:8935/platform/review-lane-01.html?id=${id}`);await page.waitForFunction(()=>document.body.dataset.ready==='true',null,{timeout:30000});
  results.push(await page.evaluate(async()=>{
   const THREE=await import('./vendor/three.module.min.js'),{createAssemblyPreview}=await import('./assembly-preview.js');const r=window.laneReview,m=r.current.model,g=m.group,meta=r.current.meta;
   if(!g.userData.inspection)throw Error(g.userData.inspectionError||'Inspection absent');
   const baseline=g.children.map(p=>[p.name,p.position.toArray()]);const ports=[];
   for(const id of ['usb-c',...(meta.connectorAnchors||[]).map(p=>p.id)]){
    const anchor=g.getObjectByName(`connector:${id}:mouth`);if(!anchor)throw Error('Missing '+id);const carrier=anchor.parent;const relative=()=>{g.updateMatrixWorld(true);return carrier.matrixWorld.clone().invert().multiply(anchor.matrixWorld).elements;};const base=relative();const residuals=[];
    g.rotation.set(.31,-.58,.21);for(const f of [0,.5,1,0]){g.userData.inspection.setProgress(f);residuals.push(Math.max(...relative().map((v,i)=>Math.abs(v-base[i]))));}g.rotation.set(0,0,0);g.updateMatrixWorld(true);if(Math.max(...residuals)>1e-6)throw Error('Rigid relation lost');
    const preview=createAssemblyPreview();const state=preview.update({parent:new THREE.Group(),relativeTo:g,presentation:{nodes:new Map([['device:host',{id:'device:host',ports:[{id,name:id,direction:'out',connector:id==='usb-c'?'USB-C':'microSD'}]}]]),links:[]},models:new Map([['device:host',{root:g,ready:true,bounds:new THREE.Box3().setFromObject(g),connectors:m.connectors}]]),selected:{nodeId:'device:host',portId:id}});
    if(state.ports[0]?.positionStatus!=='source-anchor')throw Error('Not a source anchor: '+id);const p=state.ports[0];if(Math.hypot(p.normal[0],p.normal[1]+1,p.normal[2])>1e-6)throw Error('Incorrect outward normal');ports.push({...p,rigidResiduals:residuals});preview.dispose();
   }
   if(JSON.stringify(baseline)!==JSON.stringify(g.children.map(p=>[p.name,p.position.toArray()])))throw Error('Reset drift');
   const power=m.parts['physical-power-key'];if(meta.id.endsWith('154')&&(g.getObjectByName('debug-boot')||!power?.userData.control))throw Error('Debug bar remains or power missing');
   return {id:meta.id,bodySizeMm:meta.presentation.bodySizeMm,ports,reset:true,powerPosition:power?.position.toArray(),unlocatedControls:meta.presentation.unlocatedControls||[],screen:meta.presentation.screen,firmwareExecuted:false};
  }));
  const b=results.at(-1).bodySizeMm,span=Math.max(...b)*1.4,d=span*3;
  for(const view of ['front','left','right','top','bottom','oblique','expanded']){
   await page.evaluate(({view,span,d})=>{const r=window.laneReview;r.current.group.userData.inspection.setProgress(view==='expanded'?1:0);const p={front:[0,0,d],left:[-d,0,0],right:[d,0,0],top:[0,d,0],bottom:[0,-d,0],oblique:[-d,d*.65,d],expanded:[d,0,d*.3]};r.show(view,{position:p[view],up:['top','bottom'].includes(view)?[0,0,1]:[0,1,0],span:view==='expanded'?span*1.4:span});},{view,span,d});
   await page.locator('#render canvas').screenshot({path:`output/playwright/cloudzao-round2/${id}-${view}.png`});
  }
 }
 if(errors.length)throw Error(errors.join('\n'));return {items:results,pageErrors:errors,physicalCalibrationComplete:false};
}
