import {SHAPE_FIELDS,partParameters} from './part-shapes.js';
import {materialChannels} from './model-material.js';
import {IMPORTED_MESH_KIND} from './imported-mesh-schema.js';

export const MAX_PROJECT_MODELS = 24;
export const MAX_MODEL_PARTS = 24;
export {MODEL_SHAPES} from './part-shapes.js';
const ID = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;
const ZERO = [0,0,0];
const IDENTITY = [0,0,0,1];

function invalid(message) {
  throw Object.assign(new Error(message),{code:'INVALID_PARAMETRIC_MODEL'});
}

function properties(value,allowed,label) {
  if (!value || ![Object.prototype,null].includes(Object.getPrototypeOf(value)) ||
    Object.getOwnPropertySymbols(value).length ||
    Object.entries(Object.getOwnPropertyDescriptors(value)).some(([key,descriptor])=>
      !allowed.includes(key) || !Object.hasOwn(descriptor,'value'))) {
    invalid(label+' has unknown or invalid fields.');
  }
}

function vector(value,length,low,high,label) {
  if (!Array.isArray(value) || value.length!==length ||
    Array.from(value).some(entry=>!Number.isFinite(entry) || entry<low || entry>high)) {
    invalid(label+' must contain '+length+' finite values between '+low+' and '+high+'.');
  }
  return [...value];
}

function quaternion(value,label) {
  const rotation=vector(value ?? IDENTITY,4,-1,1,label),norm=Math.hypot(...rotation);
  if (norm<1e-6) invalid(label+' needs a nonzero quaternion.');
  return rotation.map(component=>component/norm);
}

function part(value) {
  properties(value,['id','name','shape','sizeM','positionM','rotation','color','opacity','parentId','finish',...SHAPE_FIELDS],'Model part');
  if (typeof value.id!=='string' || !ID.test(value.id)) invalid('Use a stable model part ID.');
  const sizeM=vector(value.sizeM,3,0.0005,1,'Model part dimensions');
  const {color,opacity}=materialChannels(value.color??'#71857c',value.opacity,invalid);
  if(opacity!==undefined&&(!Number.isFinite(opacity)||opacity<0||opacity>1))invalid('Opacity must be a number from 0 to 1.');
  if (typeof color!=='string' || !/^#[a-f\d]{6}$/i.test(color)) invalid('Model color must be #RRGGBB or #RRGGBBAA.');
  if (value.parentId!==undefined && (typeof value.parentId!=='string' || !ID.test(value.parentId))) invalid('Use a stable parent part ID.');
  if (value.name!==undefined && (typeof value.name!=='string' || !value.name.trim() || value.name.length>100)) invalid('Supply a short part name.');
  return {id:value.id,shape:value.shape,sizeM,...partParameters(value,invalid),
    positionM:vector(value.positionM ?? ZERO,3,-1,1,'Model part position'),
    rotation:quaternion(value.rotation,'Model part rotation'),color:color.toLowerCase(),
    ...(opacity===undefined?{}:{opacity}),
    ...(value.parentId===undefined ? {} : {parentId:value.parentId}),
    ...(value.name===undefined ? {} : {name:value.name.trim()})};
}

// X is right, Y is up and Z points toward the device's front in the local CAD.
// Cylinders use local Y as their axis. Size gives the full width, height, and depth.
export function validateParametricModel(value) {
  properties(value,['id','name','productId','anchor','jointId','positionM','rotation','scale','mount','parts'],'Parametric model');
  if (typeof value.id!=='string' || !ID.test(value.id)) invalid('Use a stable model ID.');
  if (value.productId!==undefined && (typeof value.productId!=='string' || !ID.test(value.productId))) invalid('Specify a valid target product ID.');
  if (typeof value.name!=='string' || !value.name.trim() || value.name.length>100) invalid('Supply a short model name.');
  const anchor=value.anchor ?? (value.productId ? 'top' : 'origin');
  if (!['origin','top'].includes(anchor)) invalid('Model anchor must be top or origin.');
  if (value.jointId!==undefined && (typeof value.jointId!=='string' || !ID.test(value.jointId))) {
    invalid('Use one of the product model joint IDs.');
  }
  if (!Array.isArray(value.parts) || !value.parts.length || value.parts.length>MAX_MODEL_PARTS) {
    invalid('Supply 1–'+MAX_MODEL_PARTS+' solid parts.');
  }
  const parts=Array.from(value.parts,part);
  if (new Set(parts.map(entry=>entry.id)).size!==parts.length) invalid('Model part IDs must be unique.');
  const byId=new Map(parts.map(entry=>[entry.id,entry]));
  for (const entry of parts) {
    const seen=new Set([entry.id]);let parent=entry.parentId;
    while (parent!==undefined) {
      if (!byId.has(parent) || seen.has(parent)) invalid('Model parts require existing parents without cycles.');
      seen.add(parent);parent=byId.get(parent).parentId;
    }
  }
  if (value.mount!==undefined) {
    properties(value.mount,['bodyId'],'Model body mount');
    if (typeof value.mount.bodyId!=='string' || !ID.test(value.mount.bodyId)) invalid('Use a valid simulation body ID.');
  }
  const scale=value.scale===undefined ? undefined : vector(value.scale,3,.001,1000,'Model scale');
  return {id:value.id,name:value.name.trim(),...(value.productId===undefined?{}:{productId:value.productId}),anchor,
    ...(value.jointId!==undefined ? {jointId:value.jointId} : {}),
    positionM:vector(value.positionM ?? ZERO,3,value.productId===undefined?-100:-1,value.productId===undefined?100:1,'Model position'),
    ...(value.rotation===undefined?{}:{rotation:quaternion(value.rotation,'Model rotation')}),
    ...(scale ? {scale} : {}),...(value.mount?{mount:{bodyId:value.mount.bodyId}}:{}),parts};
}

export function validateProjectModels(value) {
  if (!Array.isArray(value) || value.length>MAX_PROJECT_MODELS) invalid('A project can have up to '+MAX_PROJECT_MODELS+' models.');
  const models=Array.from(value,validateParametricModel);
  if (new Set(models.map(model=>model.id)).size!==models.length) invalid('Project model IDs must be unique.');
  return models;
}

export function upsertParametricModel(project,value) {
  const model=validateParametricModel(value);
  if (model.productId!==undefined && model.productId!==project.scene?.productId) invalid('The model must target the controller selected in this project.');
  const models=project.models ?? [];
  const existing=models.find(entry=>entry.id===model.id);
  if (existing?.kind===IMPORTED_MESH_KIND) invalid('This ID already belongs to an imported mesh.');
  const next=existing ? models.map(entry=>entry.id===model.id ? model : entry) : [...models,model];
  if(next.length>MAX_PROJECT_MODELS)invalid('A project can have up to '+MAX_PROJECT_MODELS+' models.');
  validateProjectModels(next.filter(entry=>entry.kind!==IMPORTED_MESH_KIND));
  return {model,models:next};
}
