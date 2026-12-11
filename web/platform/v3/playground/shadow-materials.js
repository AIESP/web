import * as THREE from '../../vendor/three.module.min.js';

// Three r180's shared default shadow material can retain a texture uniform
// after its source field has been disposed. Keep shadow state within a layer.
export function createCourseShadowMaterials() {
  const variants=new Map();
  function apply(mesh) {
    if (!mesh.isMesh) return;
    const materials=[].concat(mesh.material??[]);
    const specialized=materials.some(material=>material.alphaTest>0||material.alphaMap||material.displacementMap||material.clippingPlanes?.length);
    const key=specialized?materials.map(material=>material.uuid).join(':'):'opaque';
    let pair=variants.get(key);
    if (!pair) {
      pair={depth:new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking}),distance:new THREE.MeshDistanceMaterial()};
      variants.set(key,pair);
    }
    mesh.customDepthMaterial=pair.depth;
    mesh.customDistanceMaterial=pair.distance;
  }
  return {apply,dispose(){for(const pair of variants.values()){pair.depth.dispose();pair.distance.dispose();}variants.clear();}};
}
