import * as THREE from '../../vendor/three.module.min.js';
import {identityMeshPose} from './imported-mesh-schema.js';
import {listImportedMeshes, loadImportedMeshAsset, meshResource} from './imported-mesh.js';

const MM_PER_M = 1000;
const defaults = {
  color:[1,1,1,1], emissive:[0,0,0], metallic:1, roughness:1,
  alphaMode:'OPAQUE', alphaCutoff:0.5, doubleSided:false,
};

function unitGroup() {
  const group = new THREE.Group();
  group.scale.setScalar(MM_PER_M);
  return group;
}

function assignPose(object, pose, units = 1) {
  object.matrixAutoUpdate = true;
  object.position.fromArray(pose.positionM.map(value => value * units));
  object.rotation.set(...pose.rotationRad, 'XYZ');
  object.scale.fromArray(pose.scale);
}

function assignSource(object, transform) {
  object.matrixAutoUpdate = !transform.matrix;
  if (transform.matrix) {
    object.matrix.fromArray(transform.matrix);
    object.matrixWorldNeedsUpdate = true;
  } else {
    object.position.fromArray(transform.positionM);
    object.quaternion.fromArray(transform.rotation);
    object.scale.fromArray(transform.scale);
  }
}

function sourcePose(transform) {
  const position = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  if (transform.matrix) new THREE.Matrix4().fromArray(transform.matrix).decompose(position,rotation,scale);
  else {
    position.fromArray(transform.positionM);
    rotation.fromArray(transform.rotation);
    scale.fromArray(transform.scale);
  }
  const euler = new THREE.Euler().setFromQuaternion(rotation, 'XYZ');
  return {positionM:position.toArray(), rotationRad:[euler.x,euler.y,euler.z], scale:scale.toArray()};
}

function createPrimitive(entry) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(entry.positions,3));
  if (entry.indices) geometry.setIndex(new THREE.BufferAttribute(entry.indices,1));
  if (entry.normals) geometry.setAttribute('normal',new THREE.BufferAttribute(entry.normals,3));
  else geometry.computeVertexNormals();
  if (entry.colors) geometry.setAttribute('color',new THREE.BufferAttribute(entry.colors,entry.colorLanes,entry.normalizedColors));
  geometry.computeBoundingBox();
  const style = entry.material ?? defaults;
  const material = new THREE.MeshStandardMaterial({
    color:new THREE.Color().setRGB(...style.color.slice(0,3)),
    emissive:new THREE.Color().setRGB(...style.emissive),
    metalness:style.metallic, roughness:style.roughness,
    vertexColors:!!entry.colors, opacity:style.alphaMode==='OPAQUE' ? 1 : style.color[3],
    alphaTest:style.alphaMode==='MASK' ? style.alphaCutoff : 0,
    transparent:style.alphaMode==='BLEND', side:style.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    depthWrite:style.alphaMode!=='BLEND',
  });
  return {geometry,material};
}

function setAnchor(anchor, mount, poses) {
  const pose = mount && poses.get(mount.bodyId);
  anchor.visible = !mount || !!pose;
  if (pose) {
    anchor.position.fromArray(pose.positionM.map(value => value * MM_PER_M));
    anchor.quaternion.fromArray(pose.rotation).normalize();
  } else {
    anchor.position.set(0,0,0);
    anchor.quaternion.identity();
  }
}

/** One project mesh rendered in the assembly frame, with optional body-local placement overrides. */
export function createMeshProjection(source) {
  const root = new THREE.Group();
  const anchor = new THREE.Group();
  const modelRoot = new THREE.Group();
  const scaledSource = unitGroup();
  root.add(anchor);
  anchor.add(modelRoot);
  modelRoot.add(scaledSource);
  root.userData.projectModel = true;
  const primitives = new Map([...source.meshes].map(([id,list]) => [id,list.map(createPrimitive)]));
  const nodes = new Map();
  const slots = new Map();
  // Instances can share geometry and materials. A color edit is local to
  // the selected node and must not tint other instances of the same mesh.
  const materialEdits=new Map();
  function applyMaterial(mesh,color,opacity){
    const original=materialEdits.get(mesh);
    if(!color&&opacity===undefined){
      if(original){
        mesh.material.dispose();
        mesh.material=original;
        materialEdits.delete(mesh);
      }
      return;
    }
    const source=original??mesh.material;
    if(!original){
      materialEdits.set(mesh,source);
      mesh.material=source.clone();
    }
    const material=mesh.material;
    const vertexColors=color?false:source.vertexColors;
    const transparent=opacity===undefined?source.transparent:opacity<1;
    const alphaTest=opacity===undefined?source.alphaTest:0;
    if(material.transparent!==transparent||material.vertexColors!==vertexColors||material.alphaTest!==alphaTest)
      material.needsUpdate=true;
    if(color)material.color.set(color);
    else material.color.copy(source.color);
    material.vertexColors=vertexColors;
    material.opacity=opacity??source.opacity;
    material.transparent=transparent;
    material.alphaTest=alphaTest;
    material.depthWrite=opacity===undefined?source.depthWrite:!transparent;
  }
  let mounted = null;
  for (const instance of source.instances) {
    const object = new THREE.Group();
    object.name = instance.id;
    object.userData.projectModel = true;
    for (const primitive of primitives.get(instance.meshIndex) ?? []) {
      const mesh = new THREE.Mesh(primitive.geometry,primitive.material);
      mesh.userData.projectModel = true;
      object.add(mesh);
    }
    nodes.set(instance.id,{instance,object});
  }

  function updateBodies(poses) {
    setAnchor(anchor,mounted,poses);
    for (const {object,mount} of slots.values()) setAnchor(object,mount,poses);
  }

  return {
    root,
    statistics:source.statistics,
    updateBodies,
    place(model, poses) {
      root.name = 'imported-mesh:' + model.id;
      root.userData.modelSelection={kind:'imported',modelId:model.id};
      modelRoot.userData.modelSelection={kind:'imported',modelId:model.id};
      mounted = model.mount ?? null;
      assignPose(modelRoot,model.pose,MM_PER_M);
      const placements = new Map(model.placements.map(entry => [entry.nodeId,entry]));
      for (const [id,{instance,object}] of nodes) {
        const placement = placements.get(id);
        object.userData.modelSelection={kind:'imported',modelId:model.id,nodeId:id};
        object.userData.modelPartName=placement?.name ?? instance.name;
        object.visible=placement?.visible!==false;
        for (const mesh of object.children) {
          if (mesh.isMesh) {
            mesh.userData.modelSelection=object.userData.modelSelection;
            applyMaterial(mesh,placement?.color??model.color,placement?.opacity??model.opacity);
          }
        }
        let slot = slots.get(id);
        if (placement?.mount) {
          if (!slot) {
            slot = {object:new THREE.Group(), scaled:unitGroup(), mount:null};
            slot.object.add(slot.scaled);
            root.add(slot.object);
            slots.set(id,slot);
          }
          slot.mount = placement.mount;
          if (object.parent !== slot.scaled) slot.scaled.add(object);
          assignPose(object,placement.pose ?? identityMeshPose());
        } else {
          const parentId=placement?.parentId===null ? null : placement?.parentId ?? instance.parentId;
          const parent = nodes.get(parentId)?.object ?? scaledSource;
          if (object.parent !== parent) parent.add(object);
          if (slot) {
            slot.object.removeFromParent();
            slots.delete(id);
          }
          if (placement?.pose) assignPose(object,placement.pose);
          else assignSource(object,instance.transform);
        }
      }
      updateBodies(poses);
    },
    sourcePose(nodeId) {
      const instance = nodes.get(nodeId)?.instance;
      return instance ? sourcePose(instance.transform) : null;
    },
    meshNode(nodeId) { return root.parent ? (nodeId===undefined ? modelRoot : nodes.get(nodeId)?.object) ?? null : null; },
    editablePose(nodeId) {
      const object=nodeId===undefined ? modelRoot : nodes.get(nodeId)?.object;
      if (!object || !root.parent) return null;
      object.updateMatrix();
      const pose=sourcePose({matrix:object.matrix.toArray()});
      if (nodeId===undefined) pose.positionM=pose.positionM.map(value=>value/MM_PER_M);
      return pose;
    },
    observedPose(nodeId) {
      const object = nodeId === undefined ? modelRoot : nodes.get(nodeId)?.object;
      if (!object || !root.parent) return null;
      for (let parent = object; parent && parent !== root; parent = parent.parent) {
        if (!parent.visible) return null;
      }
      const local = root.parent.worldToLocal(object.getWorldPosition(new THREE.Vector3()));
      return {positionM:local.toArray().map(value => value / MM_PER_M)};
    },
    dispose() {
      root.removeFromParent();
      for(const mesh of materialEdits.keys())mesh.material.dispose();
      materialEdits.clear();
      for (const list of primitives.values()) {
        for (const {geometry,material} of list) {
          geometry.dispose();
          material.dispose();
        }
      }
      root.clear();
      nodes.clear();
      slots.clear();
    },
  };
}

function visibleBodies(value) {
  return new Map((Array.isArray(value) ? value.slice(0,512) : []).filter(body =>
    body && typeof body.id === 'string' && Array.isArray(body.positionM) && body.positionM.length === 3 &&
    body.positionM.every(Number.isFinite) && Array.isArray(body.rotation) && body.rotation.length === 4 &&
    body.rotation.every(Number.isFinite),
  ).map(body => [body.id,body]));
}

export function createImportedMeshLayer({store,onChange=()=>{},onMotion=()=>{}} = {}) {
  const entries = new Map();
  let root = null;
  let poses = new Map();
  function load(entry) {
    if (!root || !store || entry.status !== 'waiting' || !entry.resource) return;
    entry.status = 'loading';
    entry.loading = loadImportedMeshAsset({model:entry.model,resource:entry.resource,store}).then(source => {
      if (entries.get(entry.model.id) !== entry) return;
      entry.projection = createMeshProjection(source);
      root?.add(entry.projection.root);
      entry.projection.place(entry.model,poses);
      entry.status = 'ready';
      onChange();
    }).catch(error => {
      if (entries.get(entry.model.id) !== entry) return;
      entry.projection?.dispose();
      entry.projection = null;
      entry.error = error.code ?? 'MODEL_MESH_READ_FAILED';
      entry.status = 'error';
      onChange();
    });
  }

  function remove(id) {
    entries.get(id)?.projection?.dispose();
    entries.delete(id);
  }

  return {
    setHost(next) {
      if (next === root) return;
      root = next;
      for (const entry of entries.values()) {
        if (entry.projection) {
          entry.projection.root.removeFromParent();
          root?.add(entry.projection.root);
        } else load(entry);
      }
      onChange();
    },
    setProject(project) {
      const models = listImportedMeshes(project);
      const activeIds = new Set(models.map(model=>model.id));
      let changed = false;
      for (const id of entries.keys()) {
        if (activeIds.has(id)) continue;
        remove(id);
        changed = true;
      }
      for (const model of models) {
        let resource = null;
        let error = null;
        try { resource = meshResource(project,model); }
        catch (failure) { error = failure.code; }
        const signature = JSON.stringify(model);
        const key = JSON.stringify([project.projectId, resource, model.nodes]);
        let entry = entries.get(model.id);
        if (entry?.key === key) {
          if (entry.signature === signature) continue;
          entry.model = model;
          entry.signature = signature;
          entry.projection?.place(model,poses);
        } else {
          remove(model.id);
          entry = {model,resource,key,signature,status:error?'error':'waiting',error};
          entries.set(model.id,entry);
          load(entry);
        }
        changed = true;
      }
      if (changed) onChange();
    },
    setBodies(value) {
      const next = visibleBodies(value);
      const choicesChanged = JSON.stringify([...poses.keys()]) !== JSON.stringify([...next.keys()]);
      poses = next;
      let mounted = false;
      for (const {model,projection} of entries.values()) {
        if (!projection || (!model.mount && !model.placements.some(entry => entry.mount))) continue;
        projection.updateBodies(poses);
        mounted = true;
      }
      if (choicesChanged) onChange();
      else if (mounted) onMotion();
    },
    // Snapshot only the reads already in progress. A missing renderer, an
    // unavailable resource or a later import must not hold up the first view.
    pendingLoads() { return [...entries.values()].filter(entry=>entry.status==='loading').map(entry=>entry.loading); },
    bodyIds() { return [...poses.keys()]; },
    sourcePose(id, nodeId) { return entries.get(id)?.projection?.sourcePose(nodeId) ?? null; },
    getMeshNode({modelId,nodeId}) { return entries.get(modelId)?.projection?.meshNode(nodeId) ?? null; },
    editablePose(id,nodeId) { return entries.get(id)?.projection?.editablePose(nodeId) ?? null; },
    observedPose(id, nodeId) { return entries.get(id)?.projection?.observedPose(nodeId) ?? null; },
    presentation() {
      return [...entries.values()].map(({model,status,error,projection}) => ({
        id:model.id, name:model.name, kind:model.kind, assemblyId:model.assemblyId ?? null,
        status, error:error ?? null, nodes:model.nodes.length, placed:!!projection?.root.parent,
        statistics:projection?.statistics ?? null,
      }));
    },
    dispose() {
      for (const id of entries.keys()) remove(id);
      root = null;
      poses.clear();
    },
  };
}
