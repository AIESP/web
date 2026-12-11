import {add,IDENTITY,inverseRotation,multiplyRotation,normalize,rotate,scale,sub,ZERO} from '../system/product-plant-math.js';

export const PLAYGROUND_SENSOR_LIMITS = Object.freeze({
  maxSensors:12,maxBeams:4096,
  positionM:Object.freeze([-5000,5000]),
  rotationDeg:Object.freeze([-360,360]),
  fovDeg:Object.freeze([5,160]),
  horizontalFovDeg:Object.freeze([1,360]),
  verticalFovDeg:Object.freeze([0,160]),
  samples:Object.freeze([1,720]),
  channels:Object.freeze([1,16]),
  maxRangeM:Object.freeze([.1,200]),
});
const limits = PLAYGROUND_SENSOR_LIMITS;
const DEG_TO_RAD = Math.PI/180;
const EPSILON = 1e-12;
const ID = /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,63}$/;
const invalid = message=>Object.assign(new TypeError(message),{code:'INVALID_PLAYGROUND_SENSOR'});

function requireFields(value,fields,label) {
  if (!value || typeof value!=='object' || Array.isArray(value) ||
    ![Object.prototype,null].includes(Object.getPrototypeOf(value)) ||
    Object.keys(value).some(key=>!fields.includes(key))) {
    throw invalid('Invalid '+label+'.');
  }
}

function identifier(value,label) {
  if (typeof value!=='string' || !ID.test(value)) throw invalid('Invalid '+label+'.');
  return value;
}

function number(value,[min,max],label) {
  if (!Number.isFinite(value) || value<min || value>max) {
    throw invalid(label+' must be between '+min+' and '+max+'.');
  }
  return value;
}

function finiteVector(value,length) {
  return Array.isArray(value) && value.length===length && Array.from(value).every(Number.isFinite);
}

function triplet(value,[min,max],label) {
  if (!finiteVector(value,3) || value.some(component=>component<min || component>max)) {
    throw invalid(label+' must have three finite components between '+min+' and '+max+'.');
  }
  return [...value];
}

function normalizeMount(value) {
  requireFields(value,['type','controllerId','bodyId'],'sensor mount');
  if (value.type==='world' && value.controllerId===undefined && value.bodyId===undefined) return {type:'world'};
  if (value.type!=='vehicle') throw invalid('Choose a world or vehicle sensor mount.');
  return {
    type:'vehicle',
    ...(value.controllerId===undefined?{}:{controllerId:identifier(value.controllerId,'controller ID')}),
    ...(value.bodyId===undefined?{}:{bodyId:identifier(value.bodyId,'body ID')}),
  };
}

function normalizeSensor(value) {
  const camera = value?.type==='camera';
  const mountFields = ['id','name','type','mount','positionM','rotationDeg'];
  const sensorFields = camera ? ['fovDeg'] : ['horizontalFovDeg','verticalFovDeg','samples','channels','maxRangeM'];
  requireFields(value,[...mountFields,...sensorFields],'sensor configuration');
  if (!camera && value.type!=='lidar') throw invalid('Choose a camera or LiDAR sensor.');
  const id = identifier(value.id,'sensor ID');
  const name = value.name===undefined ? id : value.name;
  if (typeof name!=='string' || !name.trim() || name.length>80 || /[\u0000-\u001f\u007f]/.test(name)) {
    throw invalid('A sensor name must contain 1 to 80 printable characters.');
  }
  const common = {
    id,name:name.trim(),type:value.type,
    mount:normalizeMount(value.mount===undefined?{type:'world'}:value.mount),
    positionM:triplet(value.positionM===undefined?ZERO:value.positionM,limits.positionM,'Sensor position in metres'),
    rotationDeg:triplet(value.rotationDeg===undefined?ZERO:value.rotationDeg,limits.rotationDeg,'Sensor rotation in degrees'),
  };
  if (camera) {
    return {...common,fovDeg:number(value.fovDeg===undefined?60:value.fovDeg,limits.fovDeg,'Camera field of view')};
  }
  const samples = number(value.samples===undefined?180:value.samples,limits.samples,'Horizontal samples');
  const channels = number(value.channels===undefined?1:value.channels,limits.channels,'Vertical channels');
  if (!Number.isInteger(samples) || !Number.isInteger(channels) || samples*channels>limits.maxBeams) {
    throw invalid('LiDAR requires whole sample and channel counts with at most '+limits.maxBeams+' beams.');
  }
  return {
    ...common,samples,channels,
    horizontalFovDeg:number(value.horizontalFovDeg===undefined?360:value.horizontalFovDeg,limits.horizontalFovDeg,'Horizontal field of view'),
    verticalFovDeg:number(value.verticalFovDeg===undefined?0:value.verticalFovDeg,limits.verticalFovDeg,'Vertical field of view'),
    maxRangeM:number(value.maxRangeM===undefined?30:value.maxRangeM,limits.maxRangeM,'Maximum range in metres'),
  };
}

export function normalizeSensors(input) {
  if (input===undefined) return [];
  if (!Array.isArray(input) || input.length>limits.maxSensors) {
    throw invalid('A playground supports up to '+limits.maxSensors+' sensors.');
  }
  const sensors = Array.from(input,normalizeSensor);
  if (new Set(sensors.map(sensor=>sensor.id)).size!==sensors.length) throw invalid('Sensor IDs must be distinct.');
  return sensors;
}

function axisRotation(angle,axis) {
  const quaternion = [0,0,0,Math.cos(angle/2)];
  quaternion[axis] = Math.sin(angle/2);
  return quaternion;
}

function eulerRotation([pitch,yaw,roll],yawFirst) {
  const x = axisRotation(pitch,0);
  const y = axisRotation(yaw,1);
  const z = axisRotation(roll,2);
  return multiplyRotation(yawFirst?multiplyRotation(y,x):multiplyRotation(x,y),z);
}

function unitQuaternion(rotation) {
  if (!finiteVector(rotation,4) || Math.abs(Math.hypot(...rotation)-1)>1e-3) return null;
  return normalize(rotation);
}

// Sensor Euler angles use intrinsic YXZ, with local forward -Z and up +Y.
export function resolveSensorPose(sensor,bodyPose=null) {
  const positionM = sensor.positionM ?? ZERO;
  const rotation = eulerRotation(scale(sensor.rotationDeg ?? ZERO,DEG_TO_RAD),true);
  if (sensor.mount?.type!=='vehicle') return {positionM:[...positionM],rotation};
  const bodyRotation = unitQuaternion(bodyPose?.rotation);
  if (!bodyRotation || !finiteVector(bodyPose?.positionM,3)) return null;
  return {
    positionM:add(bodyPose.positionM,rotate(bodyRotation,positionM)),
    rotation:multiplyRotation(bodyRotation,rotation),
  };
}

function firstSurface(near,far) {
  if (near>far || far<0) return Infinity;
  return near>=0 ? near : far;
}

function boxDistance(origin,direction,halfSize) {
  let near = -Infinity, far = Infinity;
  for (let axis=0;axis<3;axis++) {
    const half = halfSize[axis];
    const offset = origin[axis];
    const slope = direction[axis];
    if (Math.abs(slope)<EPSILON) {
      if (Math.abs(offset)>half) return Infinity;
      continue;
    }
    const low = (-half-offset)/slope;
    const high = (half-offset)/slope;
    near = Math.max(near,Math.min(low,high));
    far = Math.min(far,Math.max(low,high));
  }
  return firstSurface(near,far);
}

function cylinderDistance([x,y,z],[dx,dy,dz],radius,halfHeight) {
  const a = dx*dx+dz*dz;
  const c = x*x+z*z-radius*radius;
  let near = -Infinity, far = Infinity;
  if (a<EPSILON*EPSILON) {
    if (c>0) return Infinity;
  } else {
    const b = x*dx+z*dz;
    const discriminant = b*b-a*c;
    if (discriminant<0) return Infinity;
    const offset = Math.sqrt(discriminant);
    near = (-b-offset)/a;
    far = (-b+offset)/a;
  }
  if (Math.abs(dy)<EPSILON) {
    if (Math.abs(y)>halfHeight) return Infinity;
  } else {
    const lower = (-halfHeight-y)/dy;
    const upper = (halfHeight-y)/dy;
    near = Math.max(near,Math.min(lower,upper));
    far = Math.min(far,Math.max(lower,upper));
  }
  return firstSurface(near,far);
}

function prepareCollider(item,positionM) {
  // Collider rotations match the preset's XYZ Euler transforms in Rapier.
  const inverse = inverseRotation(eulerRotation(item.rotationRad ?? ZERO,false));
  const origin = rotate(inverse,sub(positionM,item.positionM));
  const halfSize = item.shape==='box' ? scale(item.sizeM,.5) : null;
  return {id:item.id,distance(direction) {
    const local = rotate(inverse,direction);
    return halfSize ? boxDistance(origin,local,halfSize)
      : cylinderDistance(origin,local,item.radiusM,item.heightM/2);
  }};
}

function beamAngle(index,count,fovDeg,wrap=false) {
  if (count===1) return 0;
  return (index/(wrap?count:count-1)-.5)*fovDeg*DEG_TO_RAD;
}

// Scan against the solid preset proxies. Visual textures, glass attenuation
// and material reflectance do not enter the distance calculation.
export function scanPlaygroundLidar(preset,sensor,pose) {
  const config = normalizeSensor(sensor);
  if (config.type!=='lidar') throw invalid('A scan needs a LiDAR sensor.');
  const rotation = unitQuaternion(pose?.rotation);
  if (!rotation || !finiteVector(pose?.positionM,3)) throw invalid('A scan needs a resolved sensor pose.');
  const {channels,samples,horizontalFovDeg,verticalFovDeg,maxRangeM} = config;
  const colliders = preset.objects.filter(item=>item.solid && ['box','cylinder'].includes(item.shape))
    .map(item=>prepareCollider(item,pose.positionM));
  const rangesM = [], pointsM = [], objectIds = [];
  for (let channel=0;channel<channels;channel++) {
    const elevation = beamAngle(channel,channels,verticalFovDeg);
    const horizontal = Math.cos(elevation), vertical = Math.sin(elevation);
    for (let sample=0;sample<samples;sample++) {
      const azimuth = beamAngle(sample,samples,horizontalFovDeg,horizontalFovDeg===360);
      const direction = rotate(rotation,[horizontal*Math.sin(azimuth),vertical,-horizontal*Math.cos(azimuth)]);
      let closest = maxRangeM, hit = null;
      for (const collider of colliders) {
        const distance = collider.distance(direction);
        if (distance<closest || (hit===null && distance===closest)) {
          closest = distance;
          hit = collider;
        }
      }
      rangesM.push(hit?closest:null);
      pointsM.push(hit?add(pose.positionM,scale(direction,closest)):null);
      objectIds.push(hit?.id ?? null);
    }
  }
  return {rangesM,pointsM,objectIds,samples,channels};
}
