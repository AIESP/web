import {MAX_MODEL_PARTS,validateParametricModel} from './parametric-model.js';
import * as THREE from '../../vendor/three.module.min.js';

import {reflectProfileX} from './sketch-profile.js';

// Use millimetres here, as in the parametric preview and the inspector.
// The persisted model and tool contract stay in metres.
const mm=value=>value*1000;
export function primitiveSizeMm(shape,deviceMm,parentSizeM){
  const span=Math.max(...(deviceMm??[64]));
  const base=Number.isFinite(span)&&span>0?Math.min(18,Math.max(3,Math.round(span*.15))):10;
  const size=parentSizeM?Math.min(base,Math.max(2,Math.round(Math.max(...parentSizeM.map(mm))*.6))):base;
  if(shape==='sphere')return [size,size,size];
  if(shape==='ring')return [size,size,Math.max(1,Math.round(size*.25))];
  const height=Math.max(1,Math.round(size/2));
  return [size,height,shape==='cylinder'?size:Math.max(1,Math.round(size*.75))];
}

// A full hierarchy can contain rotated siblings. Find the occupied extent
// along the insertion frame's local X using the actual part transforms.
export function nextPartCenterMm(parts,parentId,sizeMm){
  const matrices=new Map(),byId=new Map(parts.map(part=>[part.id,part]));
  function placement(part){
    if(!part)return new THREE.Matrix4();
    if(!matrices.has(part.id)){
      const local=new THREE.Matrix4().compose(new THREE.Vector3(...(part.positionM??[0,0,0]).map(mm)),
        new THREE.Quaternion(...(part.rotation??[0,0,0,1])),new THREE.Vector3(1,1,1));
      matrices.set(part.id,placement(byId.get(part.parentId)).clone().multiply(local));
    }
    return matrices.get(part.id);
  }
  const inverse=placement(byId.get(parentId)).clone().invert();
  let edge=-Infinity;
  for(const part of parts){
    const half=new THREE.Vector3(...part.sizeM.map(mm)).multiplyScalar(.5);
    const box=new THREE.Box3(half.clone().negate(),half).applyMatrix4(inverse.clone().multiply(placement(part)));
    if(box.min.y<=sizeMm[1]/2&&box.max.y>=-sizeMm[1]/2&&box.min.z<=sizeMm[2]/2&&box.max.z>=-sizeMm[2]/2)edge=Math.max(edge,box.max.x);
  }
  return [Number.isFinite(edge)?Math.ceil((edge+sizeMm[0]/2+1)*10-1e-8)/10:0,0,0];
}

export function independentCenterMm({deviceMm,bounds,sizeMm}){
  const box=bounds?.clone()??new THREE.Box3();
  if(box.isEmpty()&&deviceMm){
    const half=new THREE.Vector3(...deviceMm).multiplyScalar(.5);
    box.set(half.clone().negate(),half);
  }
  if(box.isEmpty())return [sizeMm[0],0,0];
  const span=Math.max(...box.getSize(new THREE.Vector3()).toArray());
  const gap=span>=150?40:Math.min(10,Math.max(2,Math.round(span*.05)));
  // Keep the first part close to the device without intersecting its bounds.
  const center=box.getCenter(new THREE.Vector3());
  return [Math.ceil(box.max.x+gap+sizeMm[0]/2),Math.round(center.y),Math.round(center.z)];
}

export function allowedParents(parts,partId){
  if(!partId)return parts;
  const children=new Map();
  for(const part of parts){
    if(!children.has(part.parentId))children.set(part.parentId,[]);
    children.get(part.parentId).push(part.id);
  }
  const skip=new Set([partId]);
  for(const id of skip)for(const child of children.get(id)??[])skip.add(child);
  return parts.filter(part=>!skip.has(part.id));
}

export function positionInFrame(values,matrix,inverse=false){
  return new THREE.Vector3(...values).applyMatrix4(inverse?matrix.clone().invert():matrix).toArray();
}

// Within a parametric assembly the shared model scale cancels, even if it
// is nonuniform. Parts have full dimensions, no independent scale or shear.
export function changePartParent(pose,previous,next){
  const relative=next.clone().invert().multiply(previous);
  const angles=new THREE.Euler().setFromRotationMatrix(
    relative.clone().multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...pose.rotationRad,'XYZ'))),'XYZ');
  return {...pose,positionM:positionInFrame(pose.positionM.map(mm),relative).map(value=>value/1000),
    rotationRad:[angles.x,angles.y,angles.z]};
}

// Copies are independent siblings. Apply a reflection to both frames to
// keep a proper rotation. An arc also needs its own local extent reflected.
export function copyParts(model,partId,{mode='copy',count=2,en=false}={}){
  const source=validateParametricModel(model).parts.find(p=>p.id===partId);
  if(!source||!['copy','mirror','radial'].includes(mode)||!Number.isInteger(count)||count<2||count>MAX_MODEL_PARTS)
    throw new RangeError(en?'Choose a part and 2–24 instances.':'请选择部件，阵列总数为 2 至 24。');
  const total=mode==='radial'?count:2;
  if(model.parts.length+total-1>MAX_MODEL_PARTS)throw new RangeError(en?'This assembly can hold up to 24 parts.':'本装配最多可放 24 个部件，请减少数量。');
  const ids=new Set(model.parts.map(p=>p.id)),copies=[];
  for(let i=1;i<total;i++){
    const clone=structuredClone(source);
    let n=1;while(ids.has('part-'+n))n++;
    clone.id='part-'+n;ids.add(clone.id);
    const label=mode==='mirror'?(en?'mirror':'镜像'):mode==='radial'?(en?'array':'阵列'):(en?'copy':'副本');
    clone.name=(source.name||source.id).slice(0,84)+' · '+label+' '+n;
    if(mode==='copy'){
      const half=new THREE.Vector3(...source.sizeM).multiplyScalar(.5);
      const rotated=new THREE.Box3(half.clone().negate(),half).applyMatrix4(
        new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion(...source.rotation)));
      clone.positionM[0]+=rotated.max.x-rotated.min.x+.001;
    }else if(mode==='mirror'){
      clone.positionM[0]*=-1;
      const [x,y,z,w]=source.rotation;
      clone.rotation=[x,-y,-z,w];
      if(source.shape==='extrusion')reflectProfileX(clone.profile);
      if(source.shape==='ring'&&source.sweepDeg<360)clone.startDeg=((180-source.startDeg-source.sweepDeg)%360+360)%360;
    }else{
      const turn=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),2*Math.PI*i/total);
      clone.positionM=new THREE.Vector3(...source.positionM).applyQuaternion(turn).toArray();
      clone.rotation=turn.multiply(new THREE.Quaternion(...source.rotation)).toArray();
    }
    copies.push(clone);
  }
  return copies;
}
