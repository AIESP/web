import * as THREE from './vendor/three.module.min.js';

// The viewer's familiar slight tilt is independent of a product's upright
// assembly datum. Neither transform changes native CAD or framebuffer pixels.
export function defaultViewerOrientation(presentation,{front=false}={}) {
  const tilt=front ? new THREE.Quaternion() : new THREE.Quaternion().setFromEuler(new THREE.Euler(-.13,-.25,.025));
  const rotation=presentation?.defaultRotation;
  if(rotation===undefined)return tilt;
  if(!Array.isArray(rotation)||rotation.length!==3||!rotation.every(v=>Number.isFinite(v)&&Math.abs(v)<=Math.PI*2))throw Error('Invalid model default rotation');
  return tilt.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)));
}
