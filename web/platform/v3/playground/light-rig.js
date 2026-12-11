import * as THREE from '../../vendor/three.module.min.js';
import {lightDirection} from './lighting.js';

const createLight=light=>{
  if (light.type==='sun') return new THREE.DirectionalLight(light.color,light.intensity);
  if (light.type==='spot') return new THREE.SpotLight(light.color,light.intensity*1e6,light.rangeM*1000,
    THREE.MathUtils.degToRad(light.angleDeg),.28,2);
  return new THREE.PointLight(light.color,light.intensity*1e6,light.rangeM*1000,2);
};

export function createPlaygroundLightRig(group) {
  const root=new THREE.Group();
  root.name='playground-light-rig';
  group.add(root);
  let signature=null,sunDirection=null,hasShadows=false;
  function clear() {
    for (const entry of root.children) entry.shadow?.dispose();
    root.clear();
  }
  return {
    get sunDirection(){return sunDirection;},
    get hasShadows(){return hasShadows;},
    set(definitions) {
      const next=JSON.stringify(definitions);
      if (next===signature) return;
      signature=next;clear();sunDirection=null;hasShadows=false;
      for (const definition of definitions) {
        if (!definition.enabled || definition.intensity<=0) continue;
        const light=createLight(definition);
        light.name='playground-light:'+definition.id;
        root.add(light);
        if (definition.type==='sun') {
          const direction=lightDirection(definition);
          light.target.position.set(0,0,-3.2);
          light.position.fromArray(direction).multiplyScalar(15).add(light.target.position);
          root.add(light.target);
          if (!hasShadows) {
            hasShadows=true;sunDirection=direction;
            light.castShadow=true;
            const camera=light.shadow.camera;
            Object.assign(camera,{near:20,far:40_000,left:-6500,right:6500,top:7000,bottom:-7000});
            camera.updateProjectionMatrix();
            light.shadow.mapSize.set(1024,1024);
            light.shadow.bias=-.00012;
            light.shadow.normalBias=.75;
          }
        } else {
          light.position.fromArray(definition.positionM);
          if (definition.type==='spot') {
            light.target.position.fromArray(lightDirection(definition)).add(light.position);
            root.add(light.target);
          }
        }
      }
    },
    dispose(){clear();root.removeFromParent();},
  };
}
