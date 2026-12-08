import * as THREE from './vendor/three.module.min.js';

const TAU=Math.PI*2;
const AXES={x:[1,0,0],y:[0,1,0],z:[0,0,1]};
const BASES={x:[[0,1,0],[0,0,1]],y:[[0,0,1],[1,0,0]],z:[[1,0,0],[0,1,0]]};
const zero=value=>value===0?0:value;
function finite(value){if(!Number.isFinite(value))throw Error('Rotation values must be finite');return value;}
function axisVector(axis){if(typeof axis!=='string'||!Object.hasOwn(AXES,axis))throw Error('Rotation axis must be x, y or z');return new THREE.Vector3(...AXES[axis]);}
function quaternion(value){
  if(!Array.isArray(value)||value.length!==4||!value.every(Number.isFinite))throw Error('Rotation requires a finite quaternion');
  const length=Math.hypot(...value);if(!Number.isFinite(length)||length===0)throw Error('Rotation quaternion must have a nonzero finite length');
  return new THREE.Quaternion(...value.map(n=>n/length));
}
function point(value){if(!value||!Number.isFinite(value.x)||!Number.isFinite(value.y))throw Error('Rotation requires a finite screen point');return value;}
function radiusValue(radius){if(!Number.isFinite(radius)||radius<=0)throw Error('Rotation radius must be positive and finite');return radius;}
function viewBasis(axis,orientation,camera){
  axisVector(axis);const q=quaternion(orientation),inverse=quaternion(camera).invert();
  return BASES[axis].map(value=>new THREE.Vector3(...value).applyQuaternion(q).applyQuaternion(inverse));
}

// The gizmo follows scene-local axes: compose on the right rather than add
// Euler components, so successive rotations retain their chosen local axis.
export function rotationQuaternion(value,axis,degrees){
  const normal=axisVector(axis),q=quaternion(value);finite(degrees);
  return q.multiply(new THREE.Quaternion().setFromAxisAngle(normal,(degrees%360)*Math.PI/180)).normalize().toArray().map(zero);
}

// In each plane, increasing theta is a right-handed rotation about its axis.
export function rotationCirclePoint(axis,angle){
  axisVector(axis);finite(angle);const [u,v]=BASES[axis];
  return new THREE.Vector3(...u).multiplyScalar(Math.cos(angle)).addScaledVector(new THREE.Vector3(...v),Math.sin(angle));
}

// Orthographic HUD projection in CSS pixels. z is the unit-ring depth in
// camera coordinates; it is not a model-space length or perspective distance.
export function projectRotationPoint(axis,angle,orientation,camera,center,radius){
  finite(angle);point(center);radiusValue(radius);const [u,v]=viewBasis(axis,orientation,camera);
  const p=u.multiplyScalar(Math.cos(angle)).addScaledVector(v,Math.sin(angle));
  return {x:finite(center.x+radius*p.x),y:finite(center.y-radius*p.y),z:finite(p.z)};
}

// Invert the projected ellipse, not the angle around its screen-space centre.
// A nearly edge-on plane cannot determine an angle reliably; the controller
// chooses a tangent drag there instead of amplifying tiny pointer errors.
export function rotationPointerAngle(axis,orientation,camera,center,radius,pointer){
  point(center);point(pointer);radiusValue(radius);const [u,v]=viewBasis(axis,orientation,camera);
  const a=u.x,b=v.x,c=-u.y,d=-v.y,determinant=a*d-b*c;
  if(Math.abs(determinant)<.001)return null;
  const x=finite((pointer.x-center.x)/radius),y=finite((pointer.y-center.y)/radius);
  const cosine=(x*d-b*y)/determinant,sine=(a*y-x*c)/determinant;
  if(Math.hypot(cosine,sine)<1e-12)return null;
  return zero(Math.atan2(sine,cosine));
}

// Share the actual projected tick strokes between rendering and hit testing.
// Screen distance stays in CSS pixels even on a tilted or edge-on plane.
export function rotationRulerTicks(axis,orientation,camera,center,radius,startAngle=0){
  point(center);radiusValue(radius);finite(startAngle);const [u,v]=viewBasis(axis,orientation,camera);
  const screen=(angle,r)=>{const c=Math.cos(angle),s=Math.sin(angle);return {x:center.x+r*(u.x*c+v.x*s),y:center.y-r*(u.y*c+v.y*s)};};
  return Array.from({length:72},(_,i)=>{const angle=startAngle+i/72*TAU,major=i%3===0;return {major,from:screen(angle,radius),to:screen(angle,radius+(major?11:5))};});
}

export function rotationRulerDistance(pointer,ticks){
  point(pointer);if(!Array.isArray(ticks))throw Error('Rotation ruler requires tick segments');let distance=Infinity;
  for(const tick of ticks){
    const a=point(tick.from),b=point(tick.to),dx=b.x-a.x,dy=b.y-a.y,length=dx*dx+dy*dy;
    const t=length?Math.max(0,Math.min(1,((pointer.x-a.x)*dx+(pointer.y-a.y)*dy)/length)):0;
    distance=Math.min(distance,Math.hypot(pointer.x-a.x-t*dx,pointer.y-a.y-t*dy));
  }
  return distance;
}

export function signedRotationDelta(previous,current){
  finite(previous);finite(current);let delta=((current%TAU)-(previous%TAU))%TAU;
  if(delta>Math.PI)delta-=TAU;else if(delta<-Math.PI)delta+=TAU;
  return zero(delta);
}

export function snapRotationDegrees(degrees,options={}){
  finite(degrees);if(!options||typeof options!=='object'||Array.isArray(options)||options.fine!==undefined&&typeof options.fine!=='boolean')throw Error('Invalid rotation snap settings');
  const step=options.fine?1:5;
  // Math.round alone rounds negative half-steps toward zero. Matching both
  // directions keeps equal clockwise/counterclockwise drags symmetric.
  return zero(finite(Math.sign(degrees)*Math.floor(Math.abs(degrees)/step+.5)*step));
}
