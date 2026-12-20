import * as THREE from './vendor/three.module.min.js';

import {inside,ringsCross,validatePlateContours} from './plate-contours.js';

// Called after contour validation; reject even a supported-corner rectangle
// when it crosses a concave edge or completely encloses a through-hole.
export function plateSupportsRectangle({outlineMm,holesMm=[]},center,size) {
  const [x,y]=center,[w,h]=size,ring=[[x-w/2,y-h/2],[x+w/2,y-h/2],[x+w/2,y+h/2],[x-w/2,y+h/2]];
  return ring.every(p=>inside(p,outlineMm))&&!ringsCross(ring,outlineMm)&&!holesMm.some(hole=>ringsCross(ring,hole)||inside(hole[0],ring)||inside(ring[0],hole));
}
// Shared strict contour contract for extruded plates and planar display faces.
export function createPlateShape({outlineMm,holesMm=[]}={}) {
  validatePlateContours(outlineMm,holesMm);
  const points=(ring,clockwise)=>{const result=ring.map(p=>new THREE.Vector2(...p));if(THREE.ShapeUtils.isClockWise(result)!==clockwise)result.reverse();return result;};
  const shape=new THREE.Shape(points(outlineMm,true));
  shape.holes=holesMm.map(ring=>new THREE.Path(points(ring,false)));
  return shape;
}
export function createPlateGeometry({outlineMm,holesMm=[],depthMm}={}) {
  if(!Number.isFinite(depthMm)||depthMm<=0||depthMm>5000)throw Error('Invalid plate depth');
  const shape=createPlateShape({outlineMm,holesMm});
  return new THREE.ExtrudeGeometry(shape,{depth:depthMm,bevelEnabled:false,steps:1,curveSegments:1}).translate(0,0,-depthMm/2);
}
