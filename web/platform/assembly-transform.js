// Presentation poses belong to individual assembly nodes, never to guest IMU
// inputs. Quaternions use xyzw order in each node's parent coordinate frame.
export function normalizeAssemblyRotation(value) {
  if(!Array.isArray(value)||value.length!==4||!Array.from(value).every(Number.isFinite))throw new TypeError('Assembly rotation requires four finite xyzw components');
  const scale=Math.max(...value.map(Math.abs));
  if(scale===0)throw new TypeError('Assembly rotation must not be zero');
  const scaled=value.map(component=>component/scale),length=Math.hypot(...scaled);
  return scaled.map(component=>component/length);
}

export function isAssemblyRotation(value) {
  return Array.isArray(value)&&value.length===4&&Array.from(value).every(Number.isFinite)&&Math.abs(Math.hypot(...value)-1)<=1e-6;
}

export function normalizeAssemblyRotations(value={}) {
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length>33)throw new TypeError('Assembly rotations require at most 33 node quaternions');
  return Object.fromEntries(Object.entries(value).map(([id,rotation])=>{
    if(!id||id.length>160)throw new TypeError('Invalid assembly rotation node');
    return [id,normalizeAssemblyRotation(rotation)];
  }));
}
