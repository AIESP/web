import * as THREE from '../../vendor/three.module.min.js';

export function projectedVehiclePixels(camera,bounds,viewportHeight) {
  if (bounds.isEmpty()) return 0;
  camera.updateMatrixWorld();
  const sphere=bounds.getBoundingSphere(new THREE.Sphere());
  const depth=-sphere.center.clone().applyMatrix4(camera.matrixWorldInverse).z;
  if (depth<=sphere.radius) return Infinity;
  return sphere.radius*camera.projectionMatrix.elements[5]*viewportHeight/(depth-sphere.radius);
}

export function createVehicleSceneLod(scene,vehicle) {
  const size=24,pixels=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++) {
    const radius=Math.hypot(x-(size-1)/2,y-(size-1)/2),at=(y*size+x)*4;
    pixels.set(radius<8?[40,185,130,255]:radius<11?[255,255,255,255]:[0,0,0,0],at);
  }
  const texture=new THREE.DataTexture(pixels,size,size,THREE.RGBAFormat);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.magFilter=THREE.LinearFilter;texture.needsUpdate=true;
  const material=new THREE.SpriteMaterial({map:texture,depthTest:false,depthWrite:false,sizeAttenuation:false});
  const marker=new THREE.Sprite(material);
  marker.name='vehicle-location';marker.visible=false;marker.renderOrder=100;
  marker.userData.framingIgnore=marker.userData.pickIgnore=true;
  scene.add(marker);
  let representation='model';

  function render(camera,height,draw) {
    vehicle.updateWorldMatrix(true,true);
    const bounds=new THREE.Box3();
    vehicle.traverseVisible(object=>{
      if(!object.isMesh||!object.geometry||object.userData.pickIgnore||object.userData.framingIgnore)return;
      if(![].concat(object.material??[]).some(material=>material.visible&&material.opacity>0))return;
      if(!object.geometry.boundingBox)object.geometry.computeBoundingBox();
      if(object.geometry.boundingBox&&!object.geometry.boundingBox.isEmpty()) {
        bounds.union(object.geometry.boundingBox.clone().applyMatrix4(object.matrixWorld));
      }
    });
    const simplify=!bounds.isEmpty()&&projectedVehiclePixels(camera,bounds,height)<8;
    representation=simplify?'location-marker':'model';
    if (!simplify) return draw();
    const visible=vehicle.visible;
    marker.position.copy(bounds.getCenter(new THREE.Vector3()));
    marker.scale.setScalar(24/(Math.max(1,height)*camera.projectionMatrix.elements[5]));
    vehicle.visible=false;marker.visible=true;
    try {return draw();}
    finally {vehicle.visible=visible;marker.visible=false;}
  }
  return {render,get representation(){return representation;},
    dispose(){marker.removeFromParent();material.dispose();texture.dispose();}};
}
