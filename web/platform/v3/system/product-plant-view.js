import {validateProductPlantSpec} from './product-plant-spec.js';

export function describeProductMeshes(value) {
  const {bodies} = validateProductPlantSpec(value);
  return bodies.map(({id, kind, positionM, rotation, appearance}) => ({id, kind, positionM, rotation, appearance}));
}

function createMesh(THREE, shape) {
  let geometry;
  switch (shape.shape) {
    case 'box': geometry = new THREE.BoxGeometry(...shape.sizeM); break;
    case 'sphere': geometry = new THREE.SphereGeometry(shape.radiusM, 24, 16); break;
    case 'cylinder': geometry = new THREE.CylinderGeometry(shape.radiusM, shape.radiusM, shape.heightM, 32); break;
  }
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({color: shape.color}));
  mesh.position.fromArray(shape.positionM);
  mesh.quaternion.fromArray(shape.rotation);
  return mesh;
}

// Adapts product poses to the workbench's existing Three.js scene. The caller
// owns its scene, camera and frame loop. This binding owns only meshes.
export function createProductSceneBinding(THREE, value) {
  const {bodies, mounts} = validateProductPlantSpec(value);
  const group = new THREE.Group();
  group.name = 'product-plant';
  const poses = new Map();
  const meshes = [];
  for (const body of bodies) {
    const mesh = createMesh(THREE, body.appearance);
    const pose = new THREE.Group();
    pose.name = body.id;
    pose.position.fromArray(body.positionM);
    pose.quaternion.fromArray(body.rotation);
    pose.add(mesh);
    group.add(pose);
    poses.set(body.id, pose);
    meshes.push(mesh);
  }
  for (const mount of mounts) {
    const anchor = new THREE.Group();
    anchor.name = `mount:${mount.id}`;
    anchor.userData = {target: mount.target, geometry: 'parametric-proxy',
      collisionMode: mount.collision ? 'collider' : 'visual', massKg: mount.massKg};
    anchor.position.fromArray(mount.positionM);
    anchor.quaternion.fromArray(mount.rotation);
    const proxy = createMesh(THREE, mount.appearance);
    anchor.add(proxy);
    poses.get(mount.bodyId).add(anchor);
    meshes.push(proxy);
  }
  return {
    group,
    update(snapshot) {
      for (const body of snapshot.bodies) {
        const pose = poses.get(body.id);
        if (!pose) continue;
        pose.position.fromArray(body.positionM);
        pose.quaternion.fromArray(body.rotation);
      }
    },
    dispose() {
      for (const mesh of meshes) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      meshes.length = 0;
      poses.clear();
      group.clear();
      group.removeFromParent();
    },
  };
}
