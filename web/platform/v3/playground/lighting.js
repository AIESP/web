import {WATER_INSPECTION_LIGHTS} from './water-course.js';

export const LIGHT_TYPES = Object.freeze(['sun','point','spot']);
export const MAX_PLAYGROUND_LIGHTS = 8;
export const LIGHT_INTENSITY_MAX = Object.freeze({sun:6,point:250,spot:250});
export const LIGHT_POSITION_LIMIT_M = 2000;
export const LIGHT_RANGE_M = Object.freeze([.1,80]);
export const LIGHT_ANGLE_DEG = Object.freeze([5,85]);

const DEG = Math.PI / 180;
const idPattern = /^[a-z0-9][a-z0-9-]{0,47}$/;
const baseKeys = ['id','name','type','enabled','color','intensity'];
const directionKeys = ['azimuthDeg','elevationDeg'];
const localKeys = ['positionM','rangeM'];
const fields = {
  sun:[...baseKeys,...directionKeys],
  point:[...baseKeys,...localKeys],
  spot:[...baseKeys,...localKeys,...directionKeys,'angleDeg'],
};
const defaults = {
  ground:[
    {id:'sun',name:'Sun',type:'sun',color:'#fff5e2',intensity:2.2,azimuthDeg:230,elevationDeg:49},
    {id:'course-lamp',name:'Course lamp',type:'spot',enabled:false,color:'#fff0d3',intensity:16,
      positionM:[7,8,-12],azimuthDeg:290,elevationDeg:-53,rangeM:24,angleDeg:32},
  ],
  air:[
    {id:'sun',name:'Sun',type:'sun',color:'#ffeddd',intensity:1.85,azimuthDeg:213,elevationDeg:38},
    {id:'yard-lamp',name:'Yard lamp',type:'spot',color:'#ffedc8',intensity:18,
      positionM:[-2.18,1.86,-3.8],azimuthDeg:112,elevationDeg:-38,rangeM:6,angleDeg:35},
  ],
  water:[
    {id:'sun',name:'Sun',type:'sun',color:'#fff5e3',intensity:1.75,azimuthDeg:211,elevationDeg:46},
    {id:'pier-lamp',name:'Pier lamp',type:'point',color:'#ffe9be',intensity:10,
      positionM:[1.38,1,.56],rangeM:4},
    ...WATER_INSPECTION_LIGHTS,
  ],
};

function invalid(message) {
  return Object.assign(new TypeError(message),{code:'INVALID_PLAYGROUND'});
}

function number(value,fallback,[min,max],key) {
  const resolved = value===undefined ? fallback : value;
  if (!Number.isFinite(resolved) || resolved<min || resolved>max) {
    throw invalid(key+' must be between '+min+' and '+max+'.');
  }
  return resolved;
}

function normalizeLight(value) {
  if (!value || typeof value!=='object' || Array.isArray(value) || !Object.hasOwn(fields,value.type) ||
      Object.keys(value).some(key=>!fields[value.type].includes(key)) ||
      typeof value.id!=='string' || !idPattern.test(value.id)) {
    throw invalid('A playground light needs a valid ID, type and settings for that type.');
  }
  const {id,type} = value;
  const name = value.name===undefined ? id : value.name;
  const enabled = value.enabled===undefined ? true : value.enabled;
  const color = value.color===undefined ? '#ffffff' : value.color;
  if (typeof name!=='string' || !name.trim() || name.trim().length>48 ||
      typeof enabled!=='boolean' || typeof color!=='string' || !/^#[0-9a-f]{6}$/i.test(color)) {
    throw invalid('A playground light needs a name, an enabled state and a six-digit hex color.');
  }
  const result = {id,name:name.trim(),type,enabled,color:color.toLowerCase(),
    intensity:number(value.intensity,type==='sun'?2:12,[0,LIGHT_INTENSITY_MAX[type]],'intensity')};
  if (type!=='point') {
    result.azimuthDeg = number(value.azimuthDeg,215,[0,360],'azimuthDeg');
    result.elevationDeg = number(value.elevationDeg,type==='sun'?45:-40,[type==='sun'?0:-90,90],'elevationDeg');
  }
  if (type!=='sun') {
    const position = value.positionM===undefined ? [0,2,-1] : value.positionM;
    if (!Array.isArray(position) || position.length!==3 ||
        !Array.from(position).every(axis=>Number.isFinite(axis) && Math.abs(axis)<=LIGHT_POSITION_LIMIT_M)) {
      throw invalid('positionM needs three finite coordinates within ±'+LIGHT_POSITION_LIMIT_M+' metres.');
    }
    result.positionM = [...position];
    result.rangeM = number(value.rangeM,6,LIGHT_RANGE_M,'rangeM');
  }
  if (type==='spot') result.angleDeg = number(value.angleDeg,32,LIGHT_ANGLE_DEG,'angleDeg');
  return result;
}

/** Normalize the project light list into metre-based scene data. */
export function normalizeLights(presetId,input) {
  if (!Object.hasOwn(defaults,presetId)) throw invalid('Choose a built-in playground before configuring its lights.');
  const source = input===undefined ? defaults[presetId] : input;
  if (!Array.isArray(source) || source.length>MAX_PLAYGROUND_LIGHTS) {
    throw invalid('A playground accepts up to '+MAX_PLAYGROUND_LIGHTS+' lights.');
  }
  const lights = Array.from(source,normalizeLight);
  if (new Set(lights.map(light=>light.id)).size!==lights.length) {
    throw invalid('Playground light IDs must be unique.');
  }
  return lights;
}

// In the Y-up scene, azimuth 0° is -Z and 90° is +X. Positive elevation is
// upward. The sun vector points from the scene to the emitter, while the
// spot vector points from its position to its target. Spot angleDeg is the
// half-angle of its beam. Local light intensities are in candela.
export function lightDirection({azimuthDeg,elevationDeg}) {
  const azimuth = azimuthDeg*DEG;
  const elevation = elevationDeg*DEG;
  const horizontal = Math.cos(elevation);
  return [Math.sin(azimuth)*horizontal,Math.sin(elevation),-Math.cos(azimuth)*horizontal];
}
