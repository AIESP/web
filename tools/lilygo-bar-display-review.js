async page=>{
  await page.waitForFunction(()=>window.ready);
  return await page.evaluate(async()=>{
    const T=await import('/platform/vendor/three.module.min.js'),root=model.group,m=root.userData.provenance,s=m.presentation.screen;
    const base='/docs/platform/evidence/ports-lilygo-20261201-stage22/';
    const build=await(await fetch(base+'front-stack-estimate.json')).json(),w=await(await fetch(base+'display-surface-witnesses.json')).json(),act=await(await fetch(base+'native-actuator-carriers.json')).json();
    root.quaternion.identity();root.userData.inspection.setProgress(0);root.updateMatrixWorld(true);
    const ray=new T.Raycaster(),aa=[],edges=[],contacts=[],bearings=[],caps=[],poses=[];
    function probe(name,x,y,z,d,expected,far=.02){
      ray.set(new T.Vector3(x,y,z),new T.Vector3(0,0,d));ray.far=far;
      const object=name==='live-display'?model.screen:model.parts[name],hit=ray.intersectObject(object,false)[0];
      if(!hit||Math.abs(hit.point.z-expected)>.001)throw Error('Source contact miss '+JSON.stringify({name,x,y,z,d,expected,actual:hit?.point.toArray()}));
      return hit;
    }
    const opaque=[];root.traverseVisible(o=>{if(o.isMesh&&!o.userData.pickIgnore&&!o.userData.framingIgnore&&o!==model.parts['display-estimated-glass'])opaque.push(o)});
    for(const u of[-.42,-.25,0,.25,.42])for(const v of[-.42,-.25,0,.25,.42]){
      const x=s.positionMm[0]+u*s.sizeMm[0],y=s.positionMm[1]+v*s.sizeMm[1];
      const g=probe('display-estimated-glass',x,y,20,-1,build.glassFrontZMm,30),live=probe('live-display',x,y,20,-1,s.positionMm[2],30),floor=probe('display-estimated-backing',x,y,build.glassBackZMm+.005,-1,build.glassBackZMm);
      if(live.uv.distanceTo(new T.Vector2(u+.5,v+.5))>1e-5)throw Error('FullAA continuous UV changed');
      ray.set(new T.Vector3(x,y,20),new T.Vector3(0,0,-1));ray.far=30;const first=ray.intersectObjects(opaque,false)[0];if(first?.object!==model.screen)throw Error('Opaque assembly blocks AA '+first?.object.name);
      aa.push({xyMm:[x,y],coverFrontZMm:g.point.z,liveZMm:live.point.z,backingTopZMm:floor.point.z,uv:live.uv.toArray(),firstOpaque:first.object.name});
    }
    for(const[x,y]of w.opaqueEdge128){const mask=probe('display-observed-black-border',x,y,20,-1,build.glassFrontZMm-.005,30);edges.push({xyMm:[x,y],opaqueMaskZMm:mask.point.z});}
    for(const[x,y]of w.glassSubstrateContactXYMm){
      const g=probe('display-estimated-glass',x,y,build.glassBackZMm-.005,1,build.glassBackZMm),b=probe('display-estimated-backing',x,y,build.glassBackZMm+.005,-1,build.glassBackZMm);contacts.push({xyMm:[x,y],glassBackZMm:g.point.z,backingTopZMm:b.point.z});
    }
    for(const q of w.nativeSupportBearingWitnesses){
      const[x,y]=q.xyMm,pcb=probe('pcb-native-front-face',x,y,.005,-1,0),post=probe('support-post-'+q.mount,x,y,-.005,1,0);
      const headZ=q.sourcePcbBackZMm,pcbback=probe('pcb-native-back-face',x,y,headZ-.005,1,headZ),head=probe('mount-screw-'+q.mount,x,y,headZ+.005,-1,headZ);
      const contact=q.postBracketContactZMm,pt=probe('support-post-'+q.mount,x,y,contact+.005,-1,contact),br=probe(q.bracket,x,y,contact-.005,1,contact);
      const top=q.bracketModuleContactZMm,flange=probe(q.bracket,x,y,top+.005,-1,top),module=probe('display-estimated-backing',x,y,top-.005,1,top);
      bearings.push({...q,pcbPostZMm:[pcb.point.z,post.point.z],pcbHeadZMm:[pcbback.point.z,head.point.z],postBracketZMm:[pt.point.z,br.point.z],bracketBackingZMm:[flange.point.z,module.point.z]});
    }
    const mat=new T.Matrix4().fromArray(m.sourceTransform.matrixRows.flat().map((_,i,a)=>a[(i%4)*4+Math.floor(i/4)]));
    for(const q of act.records){
      const f=q.actualFrontActuationFace,p=new T.Vector3(...f.boundsRawMm[0]).add(new T.Vector3(...f.boundsRawMm[1])).multiplyScalar(.5).applyMatrix4(mat),normal=new T.Vector3(...f.normalRaw).transformDirection(mat),origin=p.clone().addScaledVector(normal,1);
      ray.set(origin,normal.clone().negate());ray.far=1.01;const first=ray.intersectObjects(opaque,false)[0],cap=model.parts[q.actualCapPartId];
      if(first?.object!==cap)throw Error('Actual native button cap obscured '+q.actualCapPartId+' by '+first?.object.name);
      if((cap.userData.control??null)!==q.controlId)throw Error('Real control mapping mismatch '+q.actualCapPartId);
      caps.push({part:q.actualCapPartId,controlId:q.controlId,sourceFace:112,worldSurfaceMm:p.toArray(),actualFirstHit:first.object.name});
    }
    for(const progress of[0,.5,1,0]){
      root.userData.inspection.setProgress(progress);root.rotation.set(.3,-.4,.2);root.updateMatrixWorld(true);const groups={};
      for(const g of m.presentation.inspectionGroups){const base=model.parts[g.parts.find(n=>n!=='live-display')];groups[g.id]=Object.fromEntries(g.parts.map(n=>[n,base.worldToLocal((n==='live-display'?model.screen:model.parts[n]).getWorldPosition(new T.Vector3())).toArray()]));}
      poses.push({progress,groups,allPartsVisible:m.parts.every(q=>model.parts[q.name].visible)});
    }
    for(const pose of poses){if(!pose.allPartsVisible)throw Error('Part hidden');for(const[g,items]of Object.entries(pose.groups))for(const[n,p]of Object.entries(items))if(p.some((v,i)=>Math.abs(v-poses[0].groups[g][n][i])>1e-6))throw Error('Rigid pose drift '+n);}
    root.rotation.set(0,0,0);root.userData.inspection.setProgress(0);root.updateMatrixWorld(true);
    const hash=async url=>{const b=await(await fetch(url,{cache:'no-store'})).arrayBuffer();return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('')};
    const modelSHA=await hash('/platform/assets/'+m.id+'/model.json');if(modelSHA!==w.modelSha256)throw Error('Witness/model binding changed');
    return{modelSha256:modelSHA,geometrySha256:m.artifacts[m.binary],moduleSha256:Object.fromEntries(await Promise.all(['manufacturer-model.js','plate-geometry.js','model-inspection.js'].map(async f=>[f,await hash('/platform/'+f)]))),screen25Samples:aa,roundedOpaqueEdge128:edges,glassBackingContacts:contacts,fourActualNativeMountStacks:bearings,actualNativeCapChecks:caps,poses,syntheticLiveTexture:true,hiddenCellAndConcealedElectricalPathsUnknown:true,physicalMatingFirmwareProductionOpticalCalibrationAdded:false};
  });
}
