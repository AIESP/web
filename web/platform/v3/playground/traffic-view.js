import * as THREE from '../../vendor/three.module.min.js';
import {createGroundActorModel} from './ground-furniture.js';

export function createGroundTrafficView(root) {
  const group=new THREE.Group(),models=new Map();
  group.name='ground-traffic-targets';
  group.userData.dynamicScene=true;
  root.add(group);
  let current=null;

  function release(model) {
    const geometries=new Set(),materials=new Set();
    model.traverse(object=>{
      if (object.geometry) geometries.add(object.geometry);
      for (const material of [].concat(object.material??[])) materials.add(material);
    });
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    model.removeFromParent();
  }

  function update(snapshot) {
    current=snapshot;
    const live=new Set();
    for (const actor of snapshot?.actors??[]) {
      live.add(actor.id);
      let model=models.get(actor.id);
      if (!model) {
        model=createGroundActorModel({THREE,actor});
        if (!model) {
          model=new THREE.Mesh(new THREE.BoxGeometry(...actor.sizeM),
            new THREE.MeshStandardMaterial({color:actor.color,roughness:.65}));
        }
        model.name=actor.id;
        model.traverse(object=>{
          object.userData.framingIgnore=true;
          object.userData.pickIgnore=true;
          object.raycast=()=>{};
          if (object.isMesh) {
            object.castShadow=true;
            object.receiveShadow=true;
          }
        });
        models.set(actor.id,model);
        group.add(model);
      }
      // Each car owns its materials. Only the two rear lenses share this
      // paint, so no per-frame clones or extra disposal path are needed.
      if(typeof actor.braking==='boolean' && model.userData.braking!==actor.braking){
        model.userData.braking=actor.braking;
        model.traverse(part=>{
          if(part.name!=='rear-brake-light')return;
          part.material.emissive.setHex(0xff1608);
          part.material.emissiveIntensity=actor.braking?1.8:0;
        });
      }
      if(typeof actor.beaconOn==='boolean' && model.userData.beaconOn!==actor.beaconOn){
        model.userData.beaconOn=actor.beaconOn;
        model.traverse(part=>{
          if(part.name!=='warning-beacon')return;
          part.material.emissive.copy(part.material.color);
          part.material.emissiveIntensity=(part.position.x<0)===actor.beaconOn?2.4:.06;
        });
      }
      model.position.fromArray(actor.positionM);
      model.rotation.fromArray(actor.rotationRad??[0,0,0]);
    }
    for (const [id,model] of models) {
      if (live.has(id)) continue;
      release(model);models.delete(id);
    }
  }

  return {
    update,
    get snapshot(){return current;},
    dispose(){
      for (const model of models.values()) release(model);
      models.clear();group.removeFromParent();
    },
  };
}
