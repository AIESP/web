async page=>{
  const records=[],base='<caller-origin>/tools/lilygo-bar-model-review.html?id=lilygo-t-display-bar',dir='docs/platform/evidence/ports-lilygo-20261201-stage22/browser';
  const poses=[{id:'pad-middle',target:[-8.45,-3,-.6226],delta:[-4,-7,-18]},{id:'pad-square-end',target:[-8.45,12.2045,-.6226],delta:[-3,3,-15]},{id:'usb-control',target:[-.0775,-34.7787,-2.3048],delta:[2,-20,-8]}],jitters=[[0,0,0],[.0005,0,0],[-.0005,0,0],[0,.0005,0],[0,-.0005,0]];
  await page.setViewportSize({width:1000,height:800});
  for(const variant of['before','after']){
    await page.goto(base+(variant==='before'?'&variant=before':''));await page.waitForFunction(()=>window.ready);
    for(const pose of poses)for(let i=0;i<jitters.length;i++){
      const result=await page.evaluate(async({variant,pose,jitter})=>{
        const T=await import('/platform/vendor/three.module.min.js'),root=model.group,m=root.userData.provenance;root.quaternion.identity();root.userData.inspection.setProgress(0);root.updateMatrixWorld(true);
        const camera=review.camera;camera.position.copy(new T.Vector3(...pose.target)).add(new T.Vector3(...pose.delta)).add(new T.Vector3(...jitter));camera.up.set(0,1,0);camera.lookAt(new T.Vector3(...pose.target));review.render();
        const proof=await(await fetch('/docs/platform/evidence/ports-lilygo-20261201-stage22/native-header-pad-profiles.json')).json(),frame=new T.Matrix4().fromArray(m.sourceTransform.matrixRows.flat().map((_,i,a)=>a[(i%4)*4+Math.floor(i/4)])),toPixel=p=>{const q=p.project(camera);return[(q.x+1)*500,(1-q.y)*400]},drills=proof.rows.find(q=>q.side==='back').physicalPads.map(q=>{
          const c=new T.Vector3(...q.nativeRawCentreMm,-.6226048).applyMatrix4(frame),xy=toPixel(c.clone()),projectedRadius=r=>[toPixel(c.clone().add(new T.Vector3(r,0,0))),toPixel(c.clone().add(new T.Vector3(0,r,0)))].map(p=>Math.hypot(p[0]-xy[0],p[1]-xy[1]));return{id:q.sourceRowOrder,sourcePadShape:q.sourcePadShape,centrePixels:xy,drillRadiusPixels:projectedRadius(.45),outerRadiusPixels:projectedRadius(.75)};
        });
        const hash=async url=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await(await fetch(url,{cache:'no-store'})).arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join(''),material=model.parts['gpio-header-native-13p-copper'].material,gl=review.renderer.getContext();
        return{variant,pose:pose.id,jitter,camera:{position:camera.position.toArray(),quaternion:camera.quaternion.toArray(),fov:camera.fov,aspect:camera.aspect,near:camera.near,far:camera.far},rootMatrix:root.matrixWorld.toArray(),allNativeAndDerivedPartsVisible:m.parts.every(p=>model.parts[p.name].visible),material:{enabled:material.polygonOffset,factor:material.polygonOffsetFactor,units:material.polygonOffsetUnits},modelSha256:await hash('/platform/assets/'+m.id+'/model.json'+(variant==='before'?'?variant=before':'')),geometrySha256:await hash('/platform/assets/'+m.id+'/'+m.binary),factorySha256:await hash('/platform/manufacturer-model.js'),catalogSha256:await hash('/platform/catalog/products.json'),depthBits:gl.getParameter(gl.DEPTH_BITS),webgl2:typeof WebGL2RenderingContext!=='undefined'&&gl instanceof WebGL2RenderingContext,projectedBackDrills:drills};
      },{variant,pose,jitter:jitters[i]});
      if(!result.allNativeAndDerivedPartsVisible)throw Error('Geometry hidden');if(result.material.enabled!==(variant==='after'))throw Error('Actual material flag mismatch');const file=dir+'/copper-'+variant+'-'+pose.id+'-'+i+'.png';await page.locator('canvas').screenshot({path:file});records.push({...result,screenshot:file});
    }
  }
  return{schemaVersion:1,records,sameFactoryBeforeAfter:true,noGeometryAnchorNormalOrCameraRepair:true,pairScope:'Same e424 factory, undeclared native copper material versus explicit factor-1/units-2 only. No claim that current factory rejects the valid field.',limits:['Source13barepads/twoplanes only; no connection,manufacturing or firmware certification.','Paired subpixel camera jitters measure local coplanar surface ownership on this GPU, not a universal flicker/colour guarantee.']};
}
