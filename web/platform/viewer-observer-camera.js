import * as THREE from './vendor/three.module.min.js';

export const OBSERVER_FOV_MIN=15;
export const OBSERVER_FOV_MAX=110;
const POLE=Math.PI/2-THREE.MathUtils.degToRad(.5);
// Keep the model's diagonal at the orbit target at least 5% of the
// shorter viewport dimension, independent of the model's physical units.
const MIN_ORBIT_FRACTION=.05;
const EPSILON=1e-10;
const boundedNumber=value=>Number.isFinite(value)&&Math.abs(value)<=1e12;
const finiteVector=value=>Array.isArray(value)&&value.length===3&&value.every(boundedNumber)
  ?new THREE.Vector3(...value):value?.isVector3&&[value.x,value.y,value.z].every(boundedNumber)?value.clone():null;
const axis=value=>value==='z'?new THREE.Vector3(0,0,1):value==='y'?new THREE.Vector3(0,1,0):finiteVector(value);
const usableVector=value=>{const result=axis(value);return result&&result.lengthSq()>EPSILON?result.normalize():null;};
const corners=box=>{
  if(!box||box.isEmpty())return [];
  const result=[];
  for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z])result.push(new THREE.Vector3(x,y,z));
  return result;
};
const validBounds=value=>value?.isBox3&&!value.isEmpty()&&[...value.min.toArray(),...value.max.toArray()].every(Number.isFinite);
const visibleMaterial=object=>[].concat(object.material||[]).some(material=>material.visible!==false&&(material.opacity===undefined||material.opacity>0));

// World millimetres, independent of the renderer. Helpers are excluded through
// their whole subtree, so a large construction grid cannot dwarf a small PCB.
export function visibleObserverBounds(root,{partOnly=false}={}) {
  const bounds=new THREE.Box3();
  if(!root?.traverseVisible)return bounds;
  root.updateWorldMatrix(true,true);
  root.traverseVisible(object=>{
    if(!object.geometry||!visibleMaterial(object))return;
    for(let node=object;node;node=node.parent){
      if(node.userData?.framingIgnore||node.userData?.pickIgnore)return;
      if(node===root)break;
      if(partOnly&&node.userData?.modelSelection&&node.userData.modelSelection!==root.userData?.modelSelection)return;
    }
    let box;
    if(object.isInstancedMesh||object.isSkinnedMesh){object.computeBoundingBox();box=object.boundingBox;}
    else {if(!object.geometry.boundingBox)object.geometry.computeBoundingBox();box=object.geometry.boundingBox;}
    if(validBounds(box))bounds.union(box.clone().applyMatrix4(object.matrixWorld));
  });
  return bounds;
}

function basis(back,up) {
  const right=new THREE.Vector3().crossVectors(up,back);
  if(right.lengthSq()<EPSILON)right.crossVectors(Math.abs(back.z)<.9?new THREE.Vector3(0,0,1):new THREE.Vector3(1,0,0),back);
  right.normalize();
  return {right,up:new THREE.Vector3().crossVectors(back,right).normalize(),back};
}

function normalizedView(value) {
  const eye=finiteVector(value?.eyeMm),target=finiteVector(value?.targetMm),up=finiteVector(value?.up);
  if(!eye||!target||!up||up.lengthSq()<EPSILON||eye.distanceToSquared(target)<EPSILON||!Number.isFinite(value?.fov)||value.fov<OBSERVER_FOV_MIN||value.fov>OBSERVER_FOV_MAX)return null;
  if(value.mode!==undefined&&value.mode!=='orbit'&&value.mode!=='free')return null;
  if(value.context!==undefined&&value.context!==null&&(typeof value.context!=='string'||!value.context||value.context.length>256))return null;
  let quaternion=null,viewOffset=null;
  if(value.quaternion!==undefined){
    if(!Array.isArray(value.quaternion)||value.quaternion.length!==4||!value.quaternion.every(boundedNumber))return null;
    quaternion=new THREE.Quaternion(...value.quaternion);if(quaternion.lengthSq()<EPSILON)return null;quaternion.normalize();
  }
  if(value.viewOffset!==undefined&&value.viewOffset!==null){
    const view=value.viewOffset,keys=['fullWidth','fullHeight','width','height','offsetX','offsetY'];
    if(!view||typeof view!=='object'||!keys.every(key=>boundedNumber(view[key]))||!['fullWidth','fullHeight','width','height'].every(key=>view[key]>0)||typeof view.enabled!=='boolean')return null;
    if(view.enabled)viewOffset=Object.fromEntries(['enabled',...keys].map(key=>[key,view[key]]));
  }
  return {eyeMm:eye.toArray(),targetMm:target.toArray(),up:up.normalize().toArray(),fov:value.fov,mode:value.mode==='free'?'free':'orbit',
    ...(quaternion?{quaternion:quaternion.toArray()}:{}),viewOffset};
}

/**
 * Observer-only navigation. No event listeners, scene transforms or guest input.
 * The caller arbitrates pointer/touch/keyboard ownership before calling methods.
 * eyeMm/targetMm and bounds are world-space millimetres. setContext/fit up and
 * forward hints are root-local; forward points from the target toward the eye.
 * onChange receives (serializableView, {reason,context}).
 */
export function createViewerObserverCamera({camera,onChange=()=>{},rotateSpeed=.8,lookDegreesPerPixel=.18}={}) {
  if(!camera?.isPerspectiveCamera)throw new TypeError('An actual PerspectiveCamera is required.');
  let root=null,bounds=new THREE.Box3(),context=null,mode='orbit',disposed=false;
  let target=new THREE.Vector3(),up=usableVector(camera.up)||new THREE.Vector3(0,1,0);
  let viewport={width:1,height:1},limits={minDistanceMm:0,maxDistanceMm:Infinity};
  const views=new Map();
  const eye=()=>camera.getWorldPosition(new THREE.Vector3());
  const worldDirection=(value,fallback)=>{
    const direction=usableVector(value)||fallback.clone();
    if(root){root.updateWorldMatrix(true,false);direction.transformDirection(root.matrixWorld);}
    return direction.normalize();
  };
  const diagonal=()=>validBounds(bounds)?Math.max(.001,bounds.getSize(new THREE.Vector3()).length()):100;
  const tanHalfFov=()=>Math.tan(THREE.MathUtils.degToRad(camera.getEffectiveFOV()/2));
  function distanceLimits() {
    const size=diagonal(),aspect=Number.isFinite(camera.aspect)&&camera.aspect>0?camera.aspect:1;
    const max=Number.isFinite(limits.maxDistanceMm)?limits.maxDistanceMm:
      mode==='orbit'&&validBounds(bounds)?size/(2*tanHalfFov()*Math.min(1,aspect)*MIN_ORBIT_FRACTION):size*10000;
    return {min:Math.max(.0001,limits.minDistanceMm||size*.00005),max:Math.max(size*2,max)};
  }
  const currentBack=()=>{const back=eye().sub(target);return back.lengthSq()>EPSILON?back.normalize():camera.getWorldDirection(new THREE.Vector3()).negate();};
  const localPosition=position=>camera.parent?camera.parent.worldToLocal(position.clone()):position;
  const presentation=()=>({worldQuaternion:camera.getWorldQuaternion(new THREE.Quaternion()),viewOffset:camera.view?.enabled?{...camera.view}:null});

  function getView() {
    return {eyeMm:eye().toArray(),targetMm:target.toArray(),up:up.toArray(),fov:camera.fov,mode,context,
      quaternion:camera.getWorldQuaternion(new THREE.Quaternion()).toArray(),viewOffset:camera.view?.enabled?{...camera.view}:null};
  }
  function remember() {if(context!==null)views.set(context,getView());}
  function publish(reason) {remember();onChange(getView(),{reason,context});return true;}

  function updateClip() {
    camera.updateWorldMatrix(true,false);
    const points=corners(bounds),size=diagonal(),position=eye(),forward=camera.getWorldDirection(new THREE.Vector3());
    let closest=Infinity,farthest=0;
    for(const point of points){const depth=point.sub(position).dot(forward);closest=Math.min(closest,depth);farthest=Math.max(farthest,depth);}
    // A free observer inside the assembly needs a small near plane. Outside it,
    // improve depth precision without clipping nearby reference-grid geometry.
    const base=Math.max(.0001,Math.min(1,size*.0001));
    camera.near=closest>base*2?Math.max(base,Math.min(closest*.4,size*.02)):base;
    camera.far=Math.max(10,camera.near*2,farthest+size*.5,position.distanceTo(target)+size*2);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    return {near:camera.near,far:camera.far};
  }

  function apply(position,lookTarget=target,{worldQuaternion=null,viewOffset=null}={}) {
    const back=position.clone().sub(lookTarget);
    if(back.lengthSq()<EPSILON)return false;
    const axes=basis(back.normalize(),up);
    const quaternion=worldQuaternion?.clone()||new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(axes.right,axes.up,axes.back));
    if(camera.parent){
      const parentQuaternion=camera.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
      quaternion.premultiply(parentQuaternion);
    }
    camera.position.copy(localPosition(position));camera.quaternion.copy(quaternion);camera.up.copy(up);
    camera.clearViewOffset();
    if(viewOffset){
      const aspect=camera.aspect;
      camera.setViewOffset(viewOffset.fullWidth,viewOffset.fullHeight,viewOffset.offsetX,viewOffset.offsetY,viewOffset.width,viewOffset.height);
      // A saved projection shift must not restore an obsolete viewport aspect.
      camera.aspect=aspect;
    }
    updateClip();
    return true;
  }

  function setView(value,{notify=true}={}) {
    if(disposed)return false;
    const view=normalizedView(value);if(!view)return false;
    target.fromArray(view.targetMm);up.fromArray(view.up);camera.fov=view.fov;mode=view.mode;
    // Old saved orbits could be thousands of model lengths away. Only
    // constrain the radius, preserving the user's pan, orientation and FOV.
    const position=new THREE.Vector3(...view.eyeMm);
    if(mode==='orbit'&&validBounds(bounds)){
      const {max}=distanceLimits();
      if(position.distanceTo(target)>max)position.sub(target).setLength(max).add(target);
    }
    apply(position,target,{worldQuaternion:view.quaternion?new THREE.Quaternion(...view.quaternion):null,viewOffset:view.viewOffset});
    if(notify)return publish('restore');
    remember();return true;
  }

  function updateBounds(options={}) {
    if(disposed)return false;
    if(Object.hasOwn(options,'root'))root=options.root;
    bounds=validBounds(options.bounds)?options.bounds.clone():root?visibleObserverBounds(root):bounds;
    updateClip();return true;
  }

  function fit(options={}) {
    if(disposed)return false;
    updateBounds(options);
    if(options.up!==undefined)up=worldDirection(options.up,new THREE.Vector3(0,1,0));
    const back=options.forward!==undefined?worldDirection(options.forward,new THREE.Vector3(0,0,1)):currentBack();
    const axes=basis(back,up),fill=Number.isFinite(options.fill)?THREE.MathUtils.clamp(options.fill,.1,.98):.86;
    const center=validBounds(bounds)?bounds.getCenter(new THREE.Vector3()):target.clone();
    const tangent=tanHalfFov(),aspect=Number.isFinite(camera.aspect)&&camera.aspect>0?camera.aspect:1;
    let distance=diagonal()*.01;
    for(const point of corners(bounds)){
      const delta=point.sub(center),depth=delta.dot(back);
      distance=Math.max(distance,depth+Math.abs(delta.dot(axes.up))/(tangent*fill),depth+Math.abs(delta.dot(axes.right))/(tangent*aspect*fill),depth+diagonal()*.005);
    }
    target.copy(center);mode='orbit';
    apply(center.clone().addScaledVector(back,distance));return publish('fit');
  }

  function adopt(options={}) {
    if(disposed)return false;
    updateBounds(options);
    if(options.up!==undefined)up=worldDirection(options.up,new THREE.Vector3(0,1,0));
    else up=usableVector(camera.up)||up;
    const position=eye(),direction=camera.getWorldDirection(new THREE.Vector3());
    const center=validBounds(bounds)?bounds.getCenter(new THREE.Vector3()):target;
    const selectedTarget=finiteVector(options.target);
    target=selectedTarget&&selectedTarget.distanceToSquared(position)>EPSILON?selectedTarget:position.clone().addScaledVector(direction,Math.max(diagonal()*.01,center.clone().sub(position).dot(direction)));
    mode=options.mode==='free'?'free':'orbit';
    // Preserve authored quaternion and any asymmetric framing offset exactly.
    // An orbit or fit clears that projection offset; translation preserves it.
    updateClip();return publish('adopt');
  }

  function setContext(id,options={}) {
    if(disposed||typeof id!=='string'||!id||id.length>256)return false;
    remember();context=id;
    root=Object.hasOwn(options,'root')?options.root:root;
    limits={minDistanceMm:Number.isFinite(options.minDistanceMm)&&options.minDistanceMm>0?options.minDistanceMm:0,
      maxDistanceMm:Number.isFinite(options.maxDistanceMm)&&options.maxDistanceMm>0?options.maxDistanceMm:Infinity};
    updateBounds(options);
    if(options.restore!==false&&views.has(id))return setView(views.get(id));
    if(options.fit===false)return adopt(options);
    // A new context starts at its own authored front, rather than inheriting an
    // unrelated product's orbit. Z-up CAD uses a horizontal -Y front by default.
    const localUp=usableVector(options.up)||new THREE.Vector3(0,1,0);
    const forward=options.forward??(Math.abs(localUp.z)>.9?[0,-1,0]:[0,0,1]);
    return fit({...options,up:options.up??[0,1,0],forward});
  }

  function orbit({dx=0,dy=0,height=viewport.height}={}) {
    if(disposed||![dx,dy,height].every(boundedNumber)||height<=0||(!dx&&!dy))return false;
    const position=eye(),offset=position.clone().sub(target),distance=offset.length();if(distance<EPSILON)return false;
    const vertical=THREE.MathUtils.clamp(offset.clone().normalize().dot(up),-1,1);
    const elevation=THREE.MathUtils.clamp(Math.asin(vertical)+dy/height*Math.PI*2*rotateSpeed,-POLE,POLE);
    const horizontal=offset.addScaledVector(up,-offset.dot(up));
    if(horizontal.lengthSq()<EPSILON)horizontal.copy(basis(currentBack(),up).right);
    horizontal.normalize().applyAxisAngle(up,-dx/height*Math.PI*2*rotateSpeed);
    const back=horizontal.multiplyScalar(Math.cos(elevation)).addScaledVector(up,Math.sin(elevation));
    mode='orbit';apply(target.clone().addScaledVector(back,distance));return publish('orbit');
  }

  function pan({dx=0,dy=0,height=viewport.height}={}) {
    if(disposed||![dx,dy,height].every(boundedNumber)||height<=0||(!dx&&!dy))return false;
    const position=eye(),pose=presentation(),axes={right:new THREE.Vector3(1,0,0).applyQuaternion(pose.worldQuaternion),up:new THREE.Vector3(0,1,0).applyQuaternion(pose.worldQuaternion)},scale=2*position.distanceTo(target)*tanHalfFov()/height;
    const delta=axes.right.multiplyScalar(-dx*scale).addScaledVector(axes.up,dy*scale);
    target.add(delta);apply(position.add(delta),target,pose);return publish('pan');
  }

  function dolly(factor) {
    if(disposed||!Number.isFinite(factor)||factor<=0||factor===1)return false;
    const position=eye(),offset=position.clone().sub(target),range=distanceLimits(),current=offset.length();
    // Resize and FOV changes keep the eye fixed. If that leaves it outside
    // the new limits, never move in the opposite direction on the next scroll.
    const distance=factor>1?Math.min(current*factor,Math.max(current,range.max)):Math.max(current*factor,Math.min(current,range.min));
    if(offset.lengthSq()<EPSILON||Math.abs(distance-current)<EPSILON)return false;
    apply(target.clone().add(offset.setLength(distance)),target,presentation());return publish('dolly');
  }

  function look({dx=0,dy=0}={}) {
    if(disposed||![dx,dy].every(boundedNumber)||(!dx&&!dy))return false;
    const position=eye(),direction=camera.getWorldDirection(new THREE.Vector3()),distance=Math.max(diagonal()*.001,position.distanceTo(target));
    const vertical=THREE.MathUtils.clamp(direction.dot(up),-1,1);
    const elevation=THREE.MathUtils.clamp(Math.asin(vertical)-THREE.MathUtils.degToRad(dy*lookDegreesPerPixel),-POLE,POLE);
    const horizontal=direction.addScaledVector(up,-vertical);
    if(horizontal.lengthSq()<EPSILON)horizontal.copy(basis(currentBack(),up).right);
    horizontal.normalize().applyAxisAngle(up,-THREE.MathUtils.degToRad(dx*lookDegreesPerPixel));
    direction.copy(horizontal).multiplyScalar(Math.cos(elevation)).addScaledVector(up,Math.sin(elevation));
    target.copy(position).addScaledVector(direction,distance);mode='free';apply(position);return publish('look');
  }

  function move({forward=0,right=0,up:vertical=0,distanceMm=0}={}) {
    if(disposed||![forward,right,vertical,distanceMm].every(boundedNumber)||!distanceMm)return false;
    const direction=camera.getWorldDirection(new THREE.Vector3()),strafe=new THREE.Vector3().crossVectors(direction,up);
    if(strafe.lengthSq()<EPSILON)strafe.copy(basis(currentBack(),up).right);else strafe.normalize();
    const delta=direction.multiplyScalar(forward).addScaledVector(strafe,right).addScaledVector(up,vertical);
    if(delta.lengthSq()<EPSILON)return false;
    delta.normalize().multiplyScalar(distanceMm);const position=eye().add(delta),pose=presentation();target.add(delta);mode='free';apply(position,target,pose);return publish('move');
  }

  function setFov(value) {
    if(disposed||!Number.isFinite(value))return false;
    const fov=THREE.MathUtils.clamp(value,OBSERVER_FOV_MIN,OBSERVER_FOV_MAX);
    if(camera.fov===fov)return false;
    camera.fov=fov;updateClip();return publish('fov');
  }

  function resize(width,height) {
    if(disposed||![width,height].every(Number.isFinite)||width<=0||height<=0)return false;
    viewport={width,height};camera.aspect=width/height;updateClip();return true;
  }

  // Adopt the actual camera rather than assuming an origin or presentation.
  const initialEye=eye(),direction=camera.getWorldDirection(new THREE.Vector3());
  target.copy(initialEye).addScaledVector(direction,Math.max(1,initialEye.length()));
  return {setContext,fit,adopt,updateBounds,updateClip,orbit,pan,dolly,look,move,setFov,resize,getView,setView,
    suspend(){if(disposed)return false;remember();context=null;return true;},
    getBounds:()=>bounds.clone(),
    getSavedViews(){remember();return Object.fromEntries([...views].map(([id,view])=>[id,structuredClone(view)]));},
    setSavedViews(value){
      if(disposed||!value||typeof value!=='object'||Array.isArray(value))return false;
      const entries=Object.entries(value);if(entries.length>256)return false;
      const normalized=entries.map(([id,view])=>[id,normalizedView(view)]);
      if(normalized.some(([id,view])=>!id||id.length>256||!view))return false;
      views.clear();for(const [id,view]of normalized)views.set(id,view);return true;
    },
    dispose(){remember();disposed=true;},
  };
}
