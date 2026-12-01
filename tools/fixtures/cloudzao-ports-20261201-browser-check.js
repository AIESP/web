// Run via the task-owned Playwright wrapper against the read-only payload overlay.
async page => {
 const ids=['metalio-ink4','metalio-ink4-plus','cloudzao-claw-154','cloudzao-claw4'],results=[],errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 for(const id of ids){
  await page.goto(`http://127.0.0.1:8935/platform/review-lane-01.html?id=${id}`);
  await page.waitForFunction(()=>document.body.dataset.ready==='true',null,{timeout:30000});
  const result=await page.evaluate(async()=>{
   const r=window.laneReview,m=r.current.model,g=m.group,meta=r.current.meta,port=m.connectors['usb-c'],anchorObject=g.getObjectByName('connector:usb-c:mouth');const connector=port||{anchor:anchorObject,normal:anchorObject&&new (await import('./vendor/three.module.min.js')).Vector3(...anchorObject.userData.normal)};
   if(!connector?.anchor)throw Error('Missing USB-C runtime anchor');
   if(!g.userData.inspection)throw Error(g.userData.inspectionError||'Missing inspection groups');
   const base=g.children.map(o=>[o.name,o.position.toArray()]);
   const carrier=m.parts['pcb-main'],relative=()=>{g.updateMatrixWorld(true);return carrier.matrixWorld.clone().invert().multiply(connector.anchor.matrixWorld).elements;},before=relative();
   g.rotation.set(.31,-.58,.21);
   const residuals=[];
   for(const f of [0,.5,1,0]){g.userData.inspection.setProgress(f);residuals.push(Math.max(...relative().map((v,i)=>Math.abs(v-before[i]))));}
   g.rotation.set(0,0,0);g.updateMatrixWorld(true);
   const reset=JSON.stringify(base)===JSON.stringify(g.children.map(o=>[o.name,o.position.toArray()]));
   const THREE=await import('./vendor/three.module.min.js'),{createAssemblyPreview}=await import('./assembly-preview.js'),preview=createAssemblyPreview(),previewParent=new THREE.Group();const presentation={nodes:new Map([['device:host',{id:'device:host',ports:[{id:'usb-c',name:'USB-C',direction:'out',connector:'USB-C'}]}]]),links:[]};const previewState=preview.update({parent:previewParent,relativeTo:g,presentation,models:new Map([['device:host',{root:g,ready:true,bounds:new THREE.Box3().setFromObject(g),connectors:m.connectors}]]),selected:{nodeId:'device:host',portId:'usb-c'}});if(previewState.ports[0]?.positionStatus!=='source-anchor')throw Error('Actual preview did not consume source anchor');preview.dispose();const anchor=connector.anchor.position.clone();connector.anchor.getWorldPosition(anchor);
   const n=connector.normal.clone().transformDirection(connector.anchor.matrixWorld);
   const normError=Math.hypot(n.x,n.y+1,n.z),finite=[];g.traverse(o=>{if(o.isMesh){const p=o.geometry.getAttribute('position');for(let i=0;i<p.count;i++)if(![p.getX(i),p.getY(i),p.getZ(i)].every(Number.isFinite))finite.push(o.name);}});
   if(!reset||Math.max(...residuals)>1e-6||normError>1e-6||finite.length)throw Error('Anchor numeric/rigid test failed');
   const allAnchors=[];for(const name of ['usb-c',...(meta.connectorAnchors||[]).map(p=>p.id).filter(id=>id!=='usb-c')]){const a=g.getObjectByName(`connector:${name}:mouth`);if(!a)throw Error('Unresolved '+name);const preview=createAssemblyPreview(),parent=new THREE.Group(),portType=name==='usb-c'?'USB-C':meta.connectorAnchors.find(p=>p.id===name).type;const state=preview.update({parent,relativeTo:g,presentation:{nodes:new Map([['device:host',{id:'device:host',ports:[{id:name,name,direction:'out',connector:portType}]}]]),links:[]},models:new Map([['device:host',{root:g,ready:true,bounds:new THREE.Box3().setFromObject(g),connectors:m.connectors}]]),selected:{nodeId:'device:host',portId:name}});if(state.ports[0]?.positionStatus!=='source-anchor')throw Error('Source preview missing '+name);allAnchors.push(state.ports[0]);preview.dispose();}const s=meta.presentation.screen,front=meta.parts.find(p=>['front-cover','front-glass-frame'].includes(p.name)),back=meta.derivedParts.find(p=>p.id==='display-backing'),size=meta.presentation.bodySizeMm;
   return {id:meta.id,allAnchors,preview:previewState.ports[0],anchorMm:anchor.toArray(),outwardNormal:n.toArray(),normalResidual:normError,rigidResiduals:residuals,reset,finiteGeometry:true,screen:{sizeMm:s.sizeMm,framebufferZMm:s.positionMm[2],coverFrontZMm:front.boundsMm[1][2],offsetMm:s.positionMm[2]-front.boundsMm[1][2],backing:back?.geometry||null},body:size,mechanicalCalibration:'draft; exact connector mount/mating/pin order and actual screen stack unverified',firmwareExecuted:false};
  });
  const span=Math.max(result.body[0],result.body[1])*1.35,d=span*3;
  for(const view of ['front','side','left','oblique','left-oblique','bottom','expanded','expanded-side']){
   await page.evaluate(({view,span,d})=>{const r=window.laneReview;r.current.group.userData.inspection.setProgress(view.startsWith('expanded')?1:0);const positions={front:[0,0,d],side:[d,0,0],left:[-d,0,0],'left-oblique':[-d,d*.65,d],oblique:[d,d*.65,d],bottom:[0,-d,0],expanded:[d,d*.65,d],'expanded-side':[d,0,d*.3]};r.show(view,{position:positions[view],up:view==='bottom'?[0,0,1]:[0,1,0],span:view.startsWith('expanded')?span*1.4:span});},{view,span,d});
   await page.locator('#render canvas').screenshot({path:`output/playwright/cloudzao/${id}-${view}.png`});
  }
  results.push(result);
 }
 if(errors.length)throw Error(errors.join('\n'));
 return {results,pageErrors:errors,visualReview:'screenshots require human/model inspection; numeric checks do not prove real-world fit'};
}
