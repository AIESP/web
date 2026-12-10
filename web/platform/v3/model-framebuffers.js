import * as THREE from '../vendor/three.module.min.js';

export function mountModelFramebuffers({models, runtimes, bindings, redraw, subscribe}) {
  const mounted = new Map();
  let disposed = false;

  function remove(entry) {
    entry.off();
    entry.texture?.dispose();
    entry.mesh.removeFromParent();
    entry.mesh.geometry.dispose();
    entry.mesh.material.dispose();
    for (const [node,visible] of entry.originalVisibility) node.visible=visible;
  }

  function connect(binding,node,runtime,extra) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({toneMapped:false}));
    mesh.name=`live-framebuffer:${binding.controllerId}`;
    mesh.visible=false;
    mesh.rotation.fromArray(binding.rotationRad);
    mesh.position.fromArray(binding.offsetM);
    mesh.userData.pickIgnore=true;
    const originalVisibility = new Map([...node.children,...extra].map(child=>[child,child.visible]));
    node.add(mesh);
    const entry = {node,runtime,mesh,originalVisibility,texture:null,frame:null,valid:false,epoch:0};
    function clear() {
      entry.epoch++;
      entry.frame=null;
      mesh.visible=false;
      for (const [part,visible] of originalVisibility) part.visible=visible;
      redraw();
    }
    function paint(frame) {
      if (disposed || mounted.get(binding.controllerId)!==entry || !entry.valid) return;
      const {width,height,pixels,frameNumber}=frame;
      if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width<1 || height<1 ||
          width*height>4_000_000 || pixels?.length!==width*height*4) return;
      if (entry.frame && frameNumber<entry.frame.frameNumber) return;
      if (!entry.texture || entry.texture.image.width!==width || entry.texture.image.height!==height) {
        entry.texture?.dispose();
        const texture=new THREE.DataTexture(new Uint8Array(pixels.length),width,height,THREE.RGBAFormat);
        texture.flipY=true;
        texture.colorSpace=THREE.SRGBColorSpace;
        entry.texture=texture;
        mesh.material.map=texture;
        mesh.material.needsUpdate=true;
        const scale=Math.min(binding.sizeM[0]/width,binding.sizeM[1]/height);
        mesh.scale.set(width*scale,height*scale,1);
      }
      entry.texture.image.data.set(pixels);
      entry.texture.needsUpdate=true;
      for (const part of originalVisibility.keys()) part.visible=false;
      mesh.visible=true;
      entry.frame={width,height,frameNumber};
      redraw();
    }
    entry.off=runtime.subscribe(event=>{
      if (event.type==='state') {
        entry.valid=event.state.scene?.productId===binding.productId;
        if (!entry.valid || ['configured','loading','disposed','error'].includes(event.state.status)) clear();
      } else if (event.type==='frame') paint(event);
    });
    void runtime.observe().then(async state=>{
      if (disposed || mounted.get(binding.controllerId)!==entry) return;
      entry.valid=state.scene?.productId===binding.productId;
      if (!entry.valid || !state.frame) return;
      const epoch=entry.epoch;
      const latest=await runtime.capture({format:'rgba'});
      if (entry.epoch===epoch) paint(latest);
    }).catch(()=>{});
    return entry;
  }

  function sync() {
    if (disposed) return;
    for (const binding of bindings) {
      const {controllerId,modelId,nodeId}=binding;
      const node=models.getMeshNode({modelId,nodeId});
      let runtime;
      try { runtime=runtimes.get(controllerId); } catch { /* The controller was removed. */ }
      const previous=mounted.get(controllerId);
      if (previous?.node===node && previous?.runtime===runtime) continue;
      if (previous) { remove(previous);mounted.delete(controllerId); }
      if (!node || !runtime) continue;
      const extra=(binding.hideNodes ?? []).map(id=>models.getMeshNode({modelId,nodeId:id})).filter(Boolean);
      mounted.set(controllerId,connect(binding,node,runtime,extra));
    }
    redraw();
  }

  const offModels=models.subscribeMeshNodes(sync);
  const offControllers=subscribe(event=>{if (event.type==='controllers-changed'||event.type==='project-open') sync();});
  return {
    observe:()=>[...mounted].map(([controllerId,entry])=>({controllerId,attached:true,frame:entry.frame})),
    dispose() {
      disposed=true;
      offModels();offControllers();
      for (const entry of mounted.values()) remove(entry);
      mounted.clear();
    },
  };
}
