// Shared Node/browser geometry check. The caller supplies the actual production
// modules; there is no substitute camera or connector implementation here.
export async function checkSeeedRound02Model(product,{THREE:T,createManufacturerModel,createAssemblyPreview,normalizeAssemblyPresentation,planVisiblePortCamera,frameAssembly,visibleRaycastMaterial,screenTexture=null}) {
 const require=(ok,message)=>{if(!ok)throw Error(message);};
 const visibleMeshes=root=>{const meshes=[];root.traverseVisible(o=>{if(o.isMesh&&o.geometry&&!o.userData.pickIgnore&&!o.userData.framingIgnore&&[].concat(o.material||[]).some(m=>m.visible&&m.opacity>0))meshes.push(o);});return meshes;};
 require(typeof visibleRaycastMaterial==='function','Production material/UV alpha filter missing');
 const model=createManufacturerModel(product,screenTexture),preview=createAssemblyPreview();
 try {
  const metadata=await model.ready;require(!model.group.userData.inspectionError,'Inspection groups unavailable');
  const scene=new T.Group(),overlay=new T.Group();scene.add(model.group,overlay);scene.updateMatrixWorld(true);
  const presentation=normalizeAssemblyPresentation({graph:{devices:[],links:[]},ports:[{id:'device:host',host:true,ports:product.interfaces.filter(p=>p.modelAnchorId).map(p=>({id:p.id,connector:p.type,direction:'unknown'}))}]}),rows=[];
  for(const anchor of metadata.connectorAnchors){
   require(anchor.allowConnections===false,'Observation anchor must not enable connections');
   const iface=product.interfaces.find(p=>p.modelAnchorId===anchor.id);require(iface,'Adopted catalog mapping missing: '+anchor.id);
   scene.quaternion.identity();scene.updateMatrixWorld(true);
   const state=preview.update({parent:overlay,relativeTo:scene,presentation,models:new Map([['device:host',{root:model.group,ready:true,connectors:model.connectors,bounds:new T.Box3().setFromObject(model.group)}]]),selected:{nodeId:'device:host',portId:iface.id}}),port=state.ports.find(p=>p.portId===iface.id)||state.ports[0];
   require(port?.focusPosition,'Runtime focus position missing');
   const supplied=port.focusSamples||[],samples=supplied.length?supplied:[port.focusPosition],target=port.focusTargetUuid?scene.getObjectByProperty('uuid',port.focusTargetUuid):null;
   require(!port.focusTargetUuid||target?.userData.kind==='connector-visual','Runtime focus target is not its connector visual');
   const isTargetSurface=object=>{if(!target)return false;for(let n=object;n;n=n.parent)if(n===target)return true;return false;};
   const checks=[];
   // Visibility is checked only in the neutral assembly. Inspection movement is
   // tested separately and is never used to hide a blocker from the camera.
   for(const aspect of [.46,1,2.2])for(const fill of [.86,.92]){
    scene.quaternion.identity();scene.updateMatrixWorld(true);
    const result=planVisiblePortCamera(scene,port.focusPosition,port.normal||port.focusDirection,{up:port.focusUp,front:port.focusFront,samples:supplied,target,aspect,fill,fov:32,near:2,zoom:1,frameRoot:scene});
    scene.quaternion.copy(result.orientation);scene.updateMatrixWorld(true);
    const camera=new T.PerspectiveCamera(32,aspect,2,3000);frameAssembly(camera,scene,{fill});camera.updateMatrixWorld(true);
    const eye=camera.getWorldPosition(new T.Vector3()),meshes=visibleMeshes(scene),observations=[];
    for(const [sampleIndex,p]of samples.entries()){
     const at=new T.Vector3(...p).applyMatrix4(scene.matrixWorld),distance=eye.distanceTo(at),ray=new T.Raycaster(eye,at.clone().sub(eye).normalize(),0,Math.max(0,distance-.001)),hit=ray.intersectObjects(meshes,false).find(visibleRaycastMaterial),targetHit=!!hit&&isTargetSurface(hit.object);
     observations.push({sampleIndex,focusSampleRootMm:[...p],sampleWorldMm:at.toArray(),distanceMm:distance,clear:!hit||targetHit,classification:!hit?'no-hit-before-sample':targetHit?'connector-visual-first-hit':'blocked-by-other-surface',firstHit:hit?{mesh:hit.object.name,parent:hit.object.parent?.name||'',pointMm:hit.point.toArray(),remainingMm:distance-hit.distance,targetSurface:targetHit}:null});
    }
    const actualClear=observations.every(p=>p.clear);require(result.clear!==true||actualClear,'Planner false-clear at '+anchor.id);
    checks.push({aspect,fill,fov:32,nearMm:2,epsilonMm:.001,plannerClear:result.clear,plannerTested:result.tested,plannerSamples:result.samples??null,orientation:result.orientation.toArray(),finiteEyeWorldMm:eye.toArray(),actualClear,observations});
   }
   scene.quaternion.identity();scene.updateMatrixWorld(true);
   const node=model.group.getObjectByName('connector:'+anchor.id+':mouth');require(node?.parent?.name===anchor.parentPart,'Anchor carrier mismatch');
   const local=node.position.clone(),rigidity=[];
   for(const rotation of [[0,0,0],[.3,.7,-.2]])for(const progress of [0,.5,1,0]){
    scene.rotation.set(...rotation);model.group.userData.inspection?.setProgress(progress);scene.updateMatrixWorld(true);
    const world=node.getWorldPosition(new T.Vector3()),residual=node.parent.worldToLocal(world.clone()).distanceTo(local);require(residual<1e-6,'Anchor drift');
    rigidity.push({rotation,progress,localResidualMm:residual,anchorWorldMm:world.toArray(),carrier:node.parent.name});
   }
   model.group.userData.inspection?.setProgress(0);scene.rotation.set(0,0,0);scene.updateMatrixWorld(true);
   rows.push({id:anchor.id,interfaceId:iface.id,type:anchor.type,parentPart:anchor.parentPart,focusPositionRootMm:port.focusPosition,normalRoot:port.normal||null,focusSamplesRootMm:supplied,focusSampleCount:supplied.length,effectiveSampleCount:samples.length,sampleSource:supplied.length?'all-runtime-focusSamples':'carrier-anchor-center-fallback-no-aperture-samples-declared',targetName:target?.name||null,targetKind:target?.userData.kind||null,checks,rigidity});
  }
  scene.rotation.set(0,0,0);scene.updateMatrixWorld(true);const framebuffer=[];
  require(model.screen&&metadata.presentation.screen,'Actual framebuffer carrier missing');
  const [w,h]=metadata.presentation.screen.sizeMm;
  for(const progress of [0,.5,1,0]){
   model.group.userData.inspection?.setProgress(progress);scene.updateMatrixWorld(true);const samples=[];
   for(const u of [-.499,0,.499])for(const v of [-.499,0,.499]){
    const at=model.screen.localToWorld(new T.Vector3(u*w,v*h,0)),normal=new T.Vector3(0,0,1).transformDirection(model.screen.matrixWorld),hit=new T.Raycaster(at.clone().addScaledVector(normal,100),normal.clone().negate()).intersectObject(model.group,true).find(x=>(x.object.userData.screen||x.object.userData.inputOccluder)&&visibleRaycastMaterial(x));
    require(hit?.object===model.screen,'Actual framebuffer obscured at '+progress+':'+u+','+v);
    samples.push({uv:[u,v],worldMm:at.toArray(),firstHit:hit.object.name});
   }
   framebuffer.push({progress,carrier:model.screen.parent.name,screenWorldMm:model.screen.getWorldPosition(new T.Vector3()).toArray(),samples});
  }
  model.group.userData.inspection?.setProgress(0);scene.updateMatrixWorld(true);
  const unresolved=rows.flatMap(r=>r.checks.filter(c=>c.plannerClear!==true||!c.actualClear).map(c=>({id:r.id,aspect:c.aspect,fill:c.fill,plannerClear:c.plannerClear,actualClear:c.actualClear})));
  return {productId:product.id,status:unresolved.length?'visibility-unresolved':'pass',rows,framebuffer,unresolved,summary:{anchors:rows.length,viewportChecks:rows.reduce((n,r)=>n+r.checks.length,0),sampleRays:rows.reduce((n,r)=>n+r.checks.reduce((n,c)=>n+c.observations.length,0),0),targetFirstHits:rows.reduce((n,r)=>n+r.checks.reduce((n,c)=>n+c.observations.filter(p=>p.classification==='connector-visual-first-hit').length,0),0),framebufferRays:framebuffer.reduce((n,f)=>n+f.samples.length,0),rotationInspectionStatesPerAnchor:8},method:'Actual production assembly-preview focus data, all supplied focusSamples or explicit carrier-center fallback; generic finite perspective camera fov32/aspect.46,1,2.2/fill.86,.92/near2. Ray far=sample distance minus0.001mm. Real per-face material/UV alphaTest uses production visibleRaycastMaterial. The first retained hit is accepted only if absent or a descendant of the runtime connector-visual focus target; all other blockers remain. Neutral assembly for visibility. Rotation and inspection[0,.5,1,0] are separate rigid-transform checks. Actual framebuffer near-edge/corner rays are checked at all four inspection states.',limits:'Geometry observations only. Carrier-only TRMNL anchors declare no aperture sample set; their centers are checked without inventing a PCB-sized aperture. Generic connector-visual samples and target-first-hit semantics do not certify calibrated lip/insertion area, pin1, electrical routing, firmware or hardware support.'};
 }finally{preview.dispose();model.dispose();}
}
