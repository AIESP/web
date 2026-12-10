import {validateProductPlantSpec} from './product-plant-spec.js';

export function describeProductMeshes(value) {
  const {bodies} = validateProductPlantSpec(value);
  return bodies.map(({id, kind, positionM, rotation, appearance}) => ({id, kind, positionM, rotation, appearance}));
}

// Adapts product poses to the workbench's existing Three.js scene. The caller
// owns its scene, camera and frame loop. This binding owns only meshes.
export function createProductSceneBinding(THREE, value) {
  const group = new THREE.Group();
  group.name = 'product-plant';
  const poses = new Map();
  for (const body of describeProductMeshes(value)) {
    const shape = body.appearance;
    let geometry;
    switch (shape.shape) {
      case 'box': geometry = new THREE.BoxGeometry(...shape.sizeM); break;
      case 'sphere': geometry = new THREE.SphereGeometry(shape.radiusM, 24, 16); break;
      case 'cylinder': geometry = new THREE.CylinderGeometry(shape.radiusM, shape.radiusM, shape.heightM, 32); break;
    }
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({color: shape.color}));
    mesh.position.fromArray(shape.positionM);
    mesh.quaternion.fromArray(shape.rotation);
    const pose = new THREE.Group();
    pose.name = body.id;
    pose.position.fromArray(body.positionM);
    pose.quaternion.fromArray(body.rotation);
    pose.add(mesh);
    group.add(pose);
    poses.set(body.id, {pose, mesh});
  }
  return {
    group,
    update(snapshot) {
      for (const body of snapshot.bodies) {
        const item = poses.get(body.id);
        if (!item) continue;
        item.pose.position.fromArray(body.positionM);
        item.pose.quaternion.fromArray(body.rotation);
      }
    },
    dispose() {
      for (const {mesh} of poses.values()) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      poses.clear();
      group.clear();
      group.removeFromParent();
    },
  };
}
