import * as THREE from '../../vendor/three.module.min.js';
import {OrbitControls} from './vendor/OrbitControls.js';

export function createPlaygroundOrbit({camera,canvas,root,onChange=()=>{},onBegin=()=>{}}) {
  let controls=null,up=null,synchronizing=false;
  const worldPoint=positionM=>root.localToWorld(new THREE.Vector3(...positionM).multiplyScalar(1000));
  const localPoint=point=>root.worldToLocal(point.clone()).multiplyScalar(.001).toArray();

  function getView() {
    if (!controls) return null;
    root.updateWorldMatrix(true,false);
    return {eyeM:localPoint(camera.position),targetM:localPoint(controls.target)};
  }

  function update({view,enabled,maxDistanceM=2000}) {
    if (!enabled) {
      if (controls) controls.enabled=false;
      return;
    }
    if (!controls || !up.equals(camera.up)) {
      controls?.dispose();
      up=camera.up.clone();
      controls=new OrbitControls(camera,canvas);
      controls.minDistance=20;
      controls.enableDamping=false;
      controls.rotateSpeed=.8;
      controls.zoomSpeed=.9;
      controls.screenSpacePanning=true;
      controls.addEventListener('start',onBegin);
      controls.addEventListener('change',()=>{
        if (!synchronizing && controls.enabled) onChange(getView());
      });
    }
    root.updateWorldMatrix(true,false);
    controls.enabled=true;
    controls.maxDistance=maxDistanceM*1000;
    controls.maxTargetRadius=maxDistanceM*1000;
    synchronizing=true;
    try {
      controls.target.copy(worldPoint(view.targetM));
      controls.update();
    } finally {synchronizing=false;}
  }

  function zoom(factor) {
    if (!controls?.enabled || !Number.isFinite(factor) || factor<=0) return false;
    const offset=camera.position.clone().sub(controls.target);
    const distance=THREE.MathUtils.clamp(offset.length()*factor,controls.minDistance,controls.maxDistance);
    camera.position.copy(controls.target).add(offset.setLength(distance));
    controls.update();
    return true;
  }

  return {update,zoom,getView,
    deactivate(){if(controls)controls.enabled=false;},
    dispose(){controls?.dispose();controls=null;},
  };
}
