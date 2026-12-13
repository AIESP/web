import * as THREE from '../../vendor/three.module.min.js';
import {mechanicalSelectionKey} from './mechanical-models.js';
import {xiaoKitLabel} from '../examples/seeed-xiao-robot-kit/labels.js';

const names={chassis:'底盘',wheel:'车轮',carrier:'承载架',steering:'转向架','hip-upper':'上连杆','hip-lower':'下连杆',
  'arm-upper':'上臂','arm-forearm':'前臂','arm-gripper':'夹爪',frame:'框架',bracket:'支架','motor-bracket':'电机支架',
  cover:'盖板',housing:'外壳',base:'底座',plate:'安装板',mount:'安装座',axle:'轮轴',shaft:'轴',ground:'地面'};
const directions={rf:'右前',fr:'右前',lf:'左前',fl:'左前',rr:'右后',lr:'左后',l:'左',r:'右',left:'左',right:'右',front:'前',rear:'后'};
const slug=value=>String(value ?? '').trim().toLowerCase().replace(/[\s_]+/g,'-');

/** Display aliases do not rename a CAD node or replace a user's chosen name. */
export function mechanicalDisplayName(part,locale='zh-CN') {
  const name=part?.name ?? part?.id ?? '';
  if (/^en\b/i.test(locale)) return xiaoKitLabel(part?.selection?.modelId,part?.id,name);
  if (part?.name && slug(part.name)!==slug(part.id)) return name;
  const tokens=slug(part?.id ?? name).split('-'),direction=directions[tokens.at(-1)];
  if (direction) tokens.pop();
  const noun=names[tokens.join('-')];
  return noun ? (direction ?? '')+(direction && noun==='车轮'?'轮':noun) : name;
}

export function mechanicalSearchMatch(part,query,locale='zh-CN') {
  const words=String(query ?? '').trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const text=[part.id,part.name,mechanicalDisplayName(part,locale)].join(' ').toLocaleLowerCase();
  return words.every(word=>text.includes(word));
}

export function mechanicalAxisChoice(axis) {
  if (!Array.isArray(axis) || axis.length!==3) return 'y';
  const index=axis.findIndex(value=>Math.abs(Math.abs(value)-1)<1e-6);
  if (index<0 || axis.some((value,i)=>i!==index && Math.abs(value)>1e-6)) return 'custom';
  return (axis[index]<0?'-':'')+['x','y','z'][index];
}

export function mechanicalPoseFrame(project,selection) {
  const model=project.models?.find(model=>model.id===selection?.modelId);if (!model) return null;
  if (selection.partId) {
    const part=model.parts.find(part=>part.id===selection.partId),parent=model.parts.find(item=>item.id===part?.parentId);
    return parent ? {kind:'part',...parent} : {kind:'model',id:model.id,name:model.name};
  }
  const placement=selection.nodeId ? model.placements?.find(item=>item.nodeId===selection.nodeId) : model;
  if (placement?.mount) return {kind:'body',id:placement.mount.bodyId,name:placement.mount.bodyId};
  if (selection.nodeId) {
    const part=model.nodes.find(item=>item.id===selection.nodeId);
    const parentId=placement?.parentId===null?null:placement?.parentId ?? part?.parentId;
    const parent=model.nodes.find(item=>item.id===parentId);
    if (parent) return {kind:'part',...parent};
  }
  if (model.productId) return {kind:'product',id:model.jointId ?? model.anchor,name:model.jointId ?? model.anchor};
  return {kind:'assembly',id:model.id,name:model.name};
}

/** Part-local mesh extents, excluding other authored parts and orientation-dependent world AABBs. */
export function measureMechanicalSelection(models,selection) {
  const root=selection?.nodeId || selection?.partId ? models.getObject?.(selection) : models.getVisualObject?.(selection) ?? models.getObject?.(selection);
  if (!root) return null;
  root.updateWorldMatrix(true,true);
  const inverse=root.matrixWorld.clone().invert(),bounds=new THREE.Box3(),key=mechanicalSelectionKey(selection),part=!!(selection.nodeId || selection.partId);
  root.traverseVisible(mesh=>{
    if (!mesh.isMesh || !mesh.geometry || mesh.userData.pickIgnore || mesh.userData.framingIgnore) return;
    if (![].concat(mesh.material ?? []).some(material=>material.visible!==false && material.opacity>0)) return;
    if (part) {
      let owner=mesh;
      while (owner && owner!==root && !owner.userData.modelSelection) owner=owner.parent;
      if (owner?.userData.modelSelection && mechanicalSelectionKey(owner.userData.modelSelection)!==key) return;
    }
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    bounds.union(mesh.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse,mesh.matrixWorld)));
  });
  if (bounds.isEmpty()) return null;
  const scale=selection.kind==='imported' && !part?[1,1,1]:models.getAssemblyTransform?.(selection)?.scale ?? root.scale.toArray();
  const unit=selection.kind==='imported' && selection.nodeId?1000:1;
  return {sizeMm:bounds.getSize(new THREE.Vector3()).toArray().map((value,i)=>value*Math.abs(scale[i])*unit),
    frame:part?'part-local':'assembly'};
}
