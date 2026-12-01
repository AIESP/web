async page=>{
 const ids=['metalio-ink4','metalio-ink4-plus','cloudzao-claw-154','cloudzao-claw4'],results=[],errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 for(const id of ids){
  await page.goto(`http://127.0.0.1:8936/platform/review-lane-01.html?id=${id}`);
  await page.waitForFunction(()=>document.body.dataset.ready==='true',null,{timeout:30000});
  const result=await page.evaluate(async()=>{
   const THREE=await import('./vendor/three.module.min.js'),r=window.laneReview,g=r.current.group,meta=r.current.meta;
   if(!g.userData.inspection)throw Error(g.userData.inspectionError||'Missing inspection');
   const baseline=g.children.map(p=>[p.name,p.position.toArray()]),anchors=[];
   g.traverse(o=>{if(o.userData.kind==='connector-anchor')anchors.push(o);});
   const ports=anchors.map(o=>({name:o.name,parent:o.parent.name,local:o.matrix.clone()}));
   g.rotation.set(.31,-.58,.21);
   for(const f of [0,.5,1,0]){
    g.userData.inspection.setProgress(f);g.updateMatrixWorld(true);
    for(let i=0;i<anchors.length;i++){
     const a=anchors[i],local=a.parent.matrixWorld.clone().invert().multiply(a.matrixWorld);
     if(Math.max(...local.elements.map((v,k)=>Math.abs(v-ports[i].local.elements[k])))>1e-6)throw Error('Anchor lost rigid carrier');
    }
   }
   g.rotation.set(0,0,0);g.updateMatrixWorld(true);
   if(JSON.stringify(baseline)!==JSON.stringify(g.children.map(p=>[p.name,p.position.toArray()])))throw Error('Reset drift');
   const pcb=r.current.model.parts['pcb-main'];if(!pcb?.getObjectByName('pcb-main-unknown-front')||!pcb?.getObjectByName('pcb-main-unknown-back'))throw Error('Missing UNKNOWN side');
   const ray=new THREE.Raycaster();const screen=r.current.model.parts.screen;
   const samples=[];const [w,h]=meta.presentation.screen.sizeMm,[x,y,z]=meta.presentation.screen.positionMm;
   const front=g.getObjectByName(meta.id==='cloudzao-claw-154'?'front-glass-frame':'front-cover');
   for(const [dx,dy]of [[0,0],[-w/2+.02,0],[w/2-.02,0],[0,-h/2+.02],[0,h/2-.02]]){
    ray.set(new THREE.Vector3(x+dx,y+dy,50),new THREE.Vector3(0,0,-1));
    const hit=ray.intersectObject(front)[0];samples.push({xy:[x+dx,y+dy],coverFrontZMm:hit?.point.z??null,framebufferZMm:z,framebufferOffsetMm:hit?z-hit.point.z:null});
   }
   const finalPorts=anchors.map(o=>{
    const normal=new THREE.Vector3(...o.userData.normal).transformDirection(o.parent.matrixWorld),expected=o.name.includes('expansion')?new THREE.Vector3(-1,0,0):new THREE.Vector3(0,-1,0);
    if(normal.distanceTo(expected)>1e-6)throw Error('Outward normal changed: '+o.name);
    return {name:o.name,parent:o.parent.name,mouthMm:g.worldToLocal(o.getWorldPosition(new THREE.Vector3())).toArray(),outwardNormal:normal.toArray()};
   });
   return {id:meta.id,bodySizeMm:meta.presentation.bodySizeMm,modelLoaded:true,unknownBothSides:true,rigidAnchors:finalPorts,reset:true,screenLocalSamples:samples,physicalStackVerified:false};
  });results.push(result);
  const span=Math.max(...result.bodySizeMm)*1.2,d=span*3;
  for(const view of ['front','oblique','bottom','expanded','expanded-back']){
   await page.evaluate(({view,span,d})=>{
    const r=window.laneReview;r.current.group.userData.inspection.setProgress(view.startsWith('expanded')?1:0);
    const p={front:[0,0,d],oblique:[-d,d*.65,d],bottom:[0,-d,0],expanded:[d,0,d*.35],'expanded-back':[-d,0,-d*.35]};
    r.show(view,{position:p[view],up:view==='bottom'?[0,0,1]:[0,1,0],span:view.startsWith('expanded')?span*1.5:span});
   },{view,span,d});
   await page.locator('#render canvas').screenshot({path:`output/playwright/cloudzao-followup-20261202/${id}-${view}.png`});
  }
 }
 if(errors.length)throw Error(errors.join('\n'));
 return {items:results,pageErrors:errors,firmwareExecuted:false,physicalCalibrationComplete:false};
}
