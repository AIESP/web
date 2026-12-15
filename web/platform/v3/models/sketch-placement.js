import {nextPartCenterMm} from './part-placement.js';
import {MAX_MODEL_PARTS,validateParametricModel} from './parametric-model.js';

// Choose a plane once, on insertion. Thereafter the ordinary part pose
// controls orientation and the editable sketch stays in its own XY frame.
export function sketchPose(sizeM,plane='XY'){
  const [w,h,d]=sizeM,k=Math.SQRT1_2;
  switch(plane){
    case 'XY':return {extent:[w,h,d],rotation:[0,0,0,1]};
    case 'XZ':return {extent:[w,d,h],rotation:[-k,0,0,k]};
    case 'YZ':return {extent:[d,h,w],rotation:[0,k,0,k]};
    default:throw new RangeError('Choose XY, XZ or YZ.');
  }
}

export function sketchAssembly({modelId,partId='part-1',name,geometry,plane,color='#398f86',independentPositionM}){
  const {extent,rotation}=sketchPose(geometry.sizeM,plane);
  return validateParametricModel({id:modelId,name,anchor:'origin',positionM:independentPositionM?.(extent)??[0,0,0],
    parts:[{id:partId,name,...geometry,rotation,color,finish:'satin'}]});
}

export function placeSketch(project,{target,destination,name,geometry,plane,color},independentPositionM,en){
  const models=project.models??[],model=models.find(m=>m.id===target?.modelId&&m.parts);
  if(destination==='new'){
    let i=1;while(models.some(m=>m.id==='sketch-'+i))i++;
    return {model:sketchAssembly({modelId:'sketch-'+i,name,geometry,plane,color,independentPositionM}),partId:'part-1'};
  }
  const source=model?.parts.find(p=>p.id===target.partId);
  if(!model||destination==='child'&&!source||destination==='edit'&&source?.shape!=='extrusion')
    throw new RangeError(en?'The target part changed.':'目标部件已改变。');
  if(destination==='edit'){
    const changed={...source,name,...geometry,color};
    return {model:{...model,parts:model.parts.map(p=>p===source?changed:p)},partId:source.id};
  }
  if(model.parts.length>=MAX_MODEL_PARTS)throw new RangeError(en?'This assembly is full. Create an independent part.':'装配已满，请改为新建独立装配。');
  const parentId=destination==='child'?source.id:undefined;
  const {extent,rotation}=sketchPose(geometry.sizeM,plane);
  const positionM=nextPartCenterMm(model.parts,parentId,extent.map(n=>n*1000)).map(n=>n/1000);
  let i=1;while(model.parts.some(p=>p.id==='part-'+i))i++;
  const part={id:'part-'+i,name,...geometry,rotation,positionM,color,finish:'satin',...(parentId?{parentId}:{})};
  return {model:{...model,parts:[...model.parts,part]},partId:part.id};
}
