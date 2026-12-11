import * as THREE from '../../vendor/three.module.min.js';
import {upsertParametricModel,validateProjectModels} from './parametric-model.js';
import {IMPORTED_MESH_KIND} from './imported-mesh-schema.js';
import {createImportedMeshLayer} from './imported-mesh-preview.js';
import {mountImportedMeshPanel} from './imported-mesh-panel.js';
import {describeMechanicalModels,findMechanicalSelection,mechanicalSelectionKey,mechanicalSystems} from './mechanical-models.js';

const MM_PER_M = 1000;
const toM = value=>value/MM_PER_M;

function describeAnchors(root) {
  if (!root) return [];
  const anchors=[];
  for (const parent of [root,...(root.userData.servoJoints || [])]) {
    parent.updateWorldMatrix(true,true);
    const inverse=parent.matrixWorld.clone().invert(), bounds=new THREE.Box3(), local=new THREE.Matrix4();
    parent.traverseVisible(object=>{
      if (!object.isMesh || !object.geometry || object.userData.projectModel ||
        object.userData.pickIgnore || object.userData.framingIgnore ||
        ![].concat(object.material || []).some(material=>material.visible && material.opacity>0)) return;
      if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
      local.multiplyMatrices(inverse,object.matrixWorld);
      bounds.union(object.geometry.boundingBox.clone().applyMatrix4(local));
    });
    const center=bounds.getCenter(new THREE.Vector3()), size=bounds.getSize(new THREE.Vector3());
    const jointId=parent===root ? null : parent.userData.servoId;
    // These coordinates are in the joint's own frame, so the placement follows its pose.
    if (!bounds.isEmpty()) {
      anchors.push({parent,jointId,anchor:'top',positionM:[center.x,bounds.max.y,center.z].map(toM),
        boundsM:size.toArray().map(toM)});
    }
    anchors.push({parent,jointId,anchor:'origin',positionM:[0,0,0],boundsM:size.toArray().map(toM)});
  }
  return anchors;
}

function geometry(part) {
  const [width,height,depth]=part.sizeM.map(value=>value*MM_PER_M);
  if (part.shape==='box') return new THREE.BoxGeometry(width,height,depth);
  const round=part.shape==='sphere'
    ? new THREE.SphereGeometry(0.5,24,16)
    : new THREE.CylinderGeometry(0.5,0.5,1,36);
  round.scale(width,height,depth);
  return round;
}

function projection(model,anchor) {
  const group=new THREE.Group();
  group.name='project-model:'+model.id;
  group.position.fromArray(model.positionM.map((value,index)=>(value+anchor.positionM[index])*MM_PER_M));
  group.quaternion.fromArray(model.rotation ?? [0,0,0,1]);
  group.scale.fromArray(model.scale ?? [1,1,1]);
  group.userData.projectModel=true;
  group.userData.modelSelection={kind:'parametric',modelId:model.id};
  group.userData.modelAnchorOffsetM=anchor.positionM;
  const parts=new Map();
  for (const part of model.parts) {
    const mesh=new THREE.Mesh(geometry(part),new THREE.MeshStandardMaterial({color:part.color,roughness:.74}));
    mesh.name=part.id;
    mesh.position.fromArray(part.positionM.map(value=>value*MM_PER_M));
    mesh.quaternion.fromArray(part.rotation);
    mesh.userData.projectModel=true;
    mesh.userData.modelSelection={kind:'parametric',modelId:model.id,partId:part.id};
    mesh.userData.modelPartId=part.id;
    parts.set(part.id,mesh);
    group.add(mesh);
  }
  for (const part of model.parts) if (part.parentId) parts.get(part.parentId).add(parts.get(part.id));
  group.userData.modelParts=parts;
  anchor.parent.add(group);
  return group;
}

export function createProjectModelLayer({onChange=()=>{}}={}) {
  let models=[],host=null,assemblyRoot=null,product=null,status='unavailable',anchors=null,signature='[]',bodies=new Map();
  const placed=new Map();
  const bodyAnchors=new Map();
  const getAnchors=()=>anchors ??= describeAnchors(host);
  function clear() {
    for (const group of placed.values()) {
      group.removeFromParent();
      group.traverse(mesh=>{mesh.geometry?.dispose();mesh.material?.dispose();});
    }
    for (const anchor of bodyAnchors.values()) anchor.removeFromParent();
    bodyAnchors.clear();
    placed.clear();
  }
  function rebuild() {
    clear();
    for (const model of models) {
      if (model.productId!==undefined && model.productId!==product?.id && !model.mount) continue;
      let anchor;
      if (model.mount) {
        if (!assemblyRoot) continue;
        const bodyAnchor=new THREE.Group();
        assemblyRoot.add(bodyAnchor);bodyAnchors.set(model.id,bodyAnchor);
        anchor={parent:bodyAnchor,positionM:[0,0,0]};
      } else if (model.productId===undefined) {
        if (!(assemblyRoot ?? host)) continue;
        anchor={parent:assemblyRoot ?? host,positionM:[0,0,0]};
      } else anchor=getAnchors().find(item=>item.anchor===model.anchor && item.jointId===(model.jointId ?? null));
      if (anchor) placed.set(model.id,projection(model,anchor));
    }
    updateBodies();
    onChange();
  }
  function updateBodies() {
    for (const model of models) {
      const anchor=bodyAnchors.get(model.id),body=bodies.get(model.mount?.bodyId);
      if (!anchor) continue;
      anchor.visible=!!body;
      if (body) {anchor.position.fromArray(body.positionM.map(value=>value*MM_PER_M));anchor.quaternion.fromArray(body.rotation);}
    }
  }
  return {
    setHost({root=null,assemblyRoot:nextAssemblyRoot=null,product:nextProduct=null,status:nextStatus='unavailable'}={}) {
      if (root===host && nextAssemblyRoot===assemblyRoot && nextProduct?.id===product?.id && nextStatus===status) return;
      clear();
      host=root;
      assemblyRoot=nextAssemblyRoot;
      product=nextProduct;
      status=nextStatus;
      anchors=null;
      rebuild();
    },
    setBodies(value=[]) {bodies=new Map(value.map(body=>[body.id,body]));updateBodies();},
    getObject({modelId,partId}) {const group=placed.get(modelId);return partId===undefined ? group ?? null : group?.userData.modelParts.get(partId) ?? null;},
    editablePose(selection) {
      const object=this.getObject(selection);if (!object) return null;
      const euler=new THREE.Euler().setFromQuaternion(object.quaternion,'XYZ');
      return {positionM:object.position.toArray().map((value,i)=>value/MM_PER_M-(selection.partId===undefined ? object.userData.modelAnchorOffsetM[i] : 0)),
        rotationRad:[euler.x,euler.y,euler.z],scale:object.scale.toArray()};
    },
    setModels(value=[]) {
      const parametric=value.filter(model=>model.kind!==IMPORTED_MESH_KIND);
      const next=JSON.stringify(parametric);
      if (signature===next) return;
      models=validateProjectModels(parametric);
      signature=next;
      rebuild();
    },
    getPresentation({includeAnchors=true}={}) {
      const bounds=product?.dimensions;
      const catalogDimensionsMm=bounds?.unit==='mm' && [bounds.width,bounds.height,bounds.depth].every(Number.isFinite)
        ? [bounds.width,bounds.height,bounds.depth] : null;
      return {productId:product?.id ?? null,status,catalogDimensionsMm,
        anchors:includeAnchors ? getAnchors().map(({parent,...item})=>structuredClone(item)) : [],
        models:models.map(model=>{
          const group=placed.get(model.id);
          return {id:model.id,name:model.name,productId:model.productId,parts:model.parts.length,
            anchor:model.anchor,jointId:model.jointId ?? null,mounted:!!group,
            ...(group?{mountPositionM:group.position.toArray().map(toM),
              devicePositionM:(host ?? assemblyRoot).worldToLocal(group.getWorldPosition(new THREE.Vector3())).toArray().map(toM)}:{})};
        }),
      };
    },
    dispose() { clear();host=null;assemblyRoot=null;product=null;anchors=null;models=[];signature='[]';status='unavailable';bodies.clear(); },
  };
}

export function mountProjectModels({container,controller,sceneView,store,showPreview,locale='zh-CN',
  importMesh,editMesh,removeMesh,subscribeBodies,onError=()=>{},getBindings=()=>[],applySystem,
}) {
  let panel,selected=null,disposed=false,assemblyHost=null,bodyPoses=new Map(),observedBodies=new Map(),bodyProjectId=null;
  const meshObservers=new Set(),selectionObservers=new Set();
  const layer=createProjectModelLayer({onChange:()=>{panel?.refresh();sceneView.refreshProjectModels();}});
  const meshLayer=createImportedMeshLayer({store,onChange:()=>{
    if (sceneView.importedMeshPreview && !meshLayer.presentation().length) sceneView.setImportedMeshPreview(false);
    panel?.refresh();
    for (const listener of meshObservers) {try {listener();} catch(error) {onError(error);}}
    notifySelection();
    sceneView.refreshProjectModels();
  },onMotion:()=>sceneView.refreshOverlayLayout?.()});
  const options=()=>({bindings:getBindings()});
  function notifySelection() {
    for (const listener of selectionObservers) {try {listener(selected ? structuredClone(selected) : null);} catch(error) {onError(error);}}
  }
  function object(selection=selected) {
    if (!selection) return null;
    return selection.kind==='imported' ? meshLayer.getMeshNode(selection) : layer.getObject(selection);
  }
  async function updateImported(update,{expected=controller.getContext()}={}) {
    const {editImportedMesh}=await import('./imported-mesh.js');
    const result=editMesh ? await editMesh(update,{expected}) : editImportedMesh(controller.get(),update);
    if (result.operations) controller.apply(result.operations,{expected});
    return result;
  }
  function saveParametric(model,{expected=controller.getContext()}={}) {
    const result=upsertParametricModel(controller.get(),model);
    controller.apply([{type:'set',field:'models',value:result.models}],{expected});
    return result.model;
  }
  const api={
    getPresentation:options=>({...layer.getPresentation(options),importedMeshes:meshLayer.presentation(),
      mechanicalModels:describeMechanicalModels(controller.get(),{bindings:getBindings()}),selection:api.getSelection()}),
    getMeshNode:meshLayer.getMeshNode,
    importedPose:(id,nodeId)=>meshLayer.observedPose(id,nodeId),
    getObject:object,
    getVisualObject(selection=selected) {
      const target=object(selection);
      return selection?.kind==='imported' && !selection.nodeId ? target?.parent?.parent ?? target : target;
    },
    isTransformEditable(selection=selected) {return !findMechanicalSelection(controller.get(),selection,options())?.independentBodies;},
    getAssemblyTransform(selection=selected) {
      const target=object(selection);if (!target || !assemblyHost) return null;
      assemblyHost.updateWorldMatrix(true,false);target.updateWorldMatrix(true,false);
      const matrix=new THREE.Matrix4().multiplyMatrices(assemblyHost.matrixWorld.clone().invert(),target.matrixWorld);
      const position=new THREE.Vector3(),rotation=new THREE.Quaternion(),scale=new THREE.Vector3();matrix.decompose(position,rotation,scale);
      if (selection.kind==='imported' && selection.nodeId) scale.divideScalar(MM_PER_M);
      return {positionM:position.toArray().map(toM),rotation:rotation.toArray(),scale:scale.toArray()};
    },
    getBounds(selection=selected) {
      const target=api.getVisualObject(selection);if (!target || !assemblyHost) return null;
      assemblyHost.updateWorldMatrix(true,false);target.updateWorldMatrix(true,true);
      const inverse=assemblyHost.matrixWorld.clone().invert(),bounds=new THREE.Box3();
      target.traverseVisible(mesh=>{
        if (!mesh.isMesh || !mesh.geometry || mesh.userData.pickIgnore) return;
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        bounds.union(mesh.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse,mesh.matrixWorld)));
      });
      return bounds.isEmpty()?null:{minM:bounds.min.toArray().map(toM),maxM:bounds.max.toArray().map(toM)};
    },
    poseForMount(bodyId,selection=selected,initialBody=null) {
      const transform=api.getAssemblyTransform(selection),body=initialBody ?? bodyPoses.get(bodyId);
      if (!transform || (bodyId && !body)) return null;
      const position=new THREE.Vector3(...transform.positionM),rotation=new THREE.Quaternion(...transform.rotation);
      if (body) {const inverse=new THREE.Quaternion(...body.rotation).invert();position.sub(new THREE.Vector3(...body.positionM)).applyQuaternion(inverse);rotation.premultiply(inverse);}
      const euler=new THREE.Euler().setFromQuaternion(rotation,'XYZ');
      return {positionM:position.toArray(),rotationRad:[euler.x,euler.y,euler.z],scale:transform.scale};
    },
    getSelection:()=>selected ? structuredClone(selected) : null,
    describeSelection:()=>findMechanicalSelection(controller.get(),selected,options()),
    select(value) {
      const next=value && findMechanicalSelection(controller.get(),value,options()) ? structuredClone(value) : null;
      const changed=mechanicalSelectionKey(next)!==mechanicalSelectionKey(selected);
      selected=next;panel?.refresh({force:changed});if (changed) notifySelection();
      return api.getSelection();
    },
    subscribeSelection(listener){selectionObservers.add(listener);listener(api.getSelection());return ()=>selectionObservers.delete(listener);},
    editablePose(selection=selected) {return !selection ? null : selection.kind==='imported'
      ? meshLayer.editablePose(selection.modelId,selection.nodeId) : layer.editablePose(selection);},
    getTransform(selection=selected) {return api.editablePose(selection);},
    getContext:()=>controller.getContext(),
    async applyTransform(pose,{selection=selected,expected=controller.getContext()}={}) {
      if (!selection) return null;
      if (!api.isTransformEditable(selection)) throw Object.assign(new Error(locale.startsWith('en')
        ? 'This assembly follows independent simulation bodies. Select a part or edit the body connections.'
        : '这套装配由多个独立仿真刚体控制。请选择具体部件，或修改刚体连接。'),{code:'MODEL_ASSEMBLY_HAS_BODY_MOUNTS'});
      pose={...api.editablePose(selection),...pose};
      if (selection.kind==='imported') return updateImported({id:selection.modelId,nodeId:selection.nodeId,pose},{expected});
      const current=controller.get().models?.find(model=>model.id===selection.modelId);
      if (!current) return null;
      const rotation=new THREE.Quaternion().setFromEuler(new THREE.Euler(...pose.rotationRad,'XYZ')).toArray();
      const model=selection.partId ? {...current,parts:current.parts.map(part=>part.id!==selection.partId ? part : {
        ...part,positionM:pose.positionM,rotation,sizeM:part.sizeM.map((value,i)=>value*pose.scale[i]),
      })} : {...current,positionM:pose.positionM,rotation,scale:pose.scale};
      return saveParametric(model,{expected});
    },
    async editSelection(update,{selection=selected,expected=controller.getContext()}={}) {
      if (!selection) return null;
      if (selection.kind==='imported') return updateImported({id:selection.modelId,nodeId:selection.nodeId,...update},{expected});
      const current=controller.get().models.find(model=>model.id===selection.modelId);
      if (!current) return null;
      let model=structuredClone(current);
      if (selection.partId) {
        model.parts=model.parts.map(part=>part.id!==selection.partId ? part : {...part,
          ...(update.name===undefined?{}:{name:update.name}),...(update.sizeM?{sizeM:update.sizeM}:{}),
          ...(update.shape?{shape:update.shape}:{}),...(update.color?{color:update.color}:{}),
          ...(update.parentId===undefined?{}:{parentId:update.parentId ?? undefined})});
      } else {
        if (update.name!==undefined) model.name=update.name;
        if (update.mount===null) delete model.mount;
        else if (update.mount!==undefined) model.mount=update.mount;
      }
      if (update.pose) {
        const rotation=new THREE.Quaternion().setFromEuler(new THREE.Euler(...update.pose.rotationRad,'XYZ')).toArray();
        if (selection.partId) model.parts=model.parts.map(part=>part.id!==selection.partId ? part : {...part,
          positionM:update.pose.positionM,rotation,sizeM:part.sizeM.map((value,i)=>value*update.pose.scale[i])});
        else Object.assign(model,{positionM:update.pose.positionM,rotation,scale:update.pose.scale});
      }
      return saveParametric(model,{expected});
    },
    async removeSelection({expected=controller.getContext()}={}) {
      if (!selected) return;
      const selection=selected,project=controller.get();
      const model=project.models.find(model=>model.id===selection.modelId);
      if (selection.kind==='imported') {
        if (selection.nodeId) await updateImported({id:model.id,nodeId:selection.nodeId,visible:false},{expected});
        else {
          const {removeImportedMesh}=await import('./imported-mesh.js');
          const result=removeMesh ? await removeMesh(model.id,{expected}) : removeImportedMesh(project,model.id);
          if (result.operations) controller.apply(result.operations,{expected});
        }
      } else {
        const excluded=new Set([selection.partId]);
        let changed=true;
        while (changed) {changed=false;for (const part of model.parts) if (excluded.has(part.parentId)&&!excluded.has(part.id)) {excluded.add(part.id);changed=true;}}
        const parts=model.parts.filter(part=>!excluded.has(part.id));
        if (selection.partId && parts.length) saveParametric({...model,parts},{expected});
        else controller.apply([{type:'set',field:'models',value:project.models.filter(item=>item.id!==model.id)}],{expected});
      }
      api.select(null);
    },
    addPrimitive(shape='box') {
      const project=controller.get(),current=project.models?.find(model=>model.id===selected?.modelId && model.kind!==IMPORTED_MESH_KIND);
      const model=current ? structuredClone(current) : {id:'mechanical-'+Date.now().toString(36),name:locale.startsWith('en')?'Mechanical assembly':'机械装配',anchor:'origin',positionM:[0,0,0],parts:[]};
      let n=1;while (model.parts.some(part=>part.id==='part-'+n)) n++;
      const part={id:'part-'+n,shape,sizeM:[.04,.02,.04],positionM:[0,.03,0],color:'#63877b',
        ...(current && selected?.partId ? {parentId:selected.partId} : {})};
      model.parts.push(part);saveParametric(model);
      api.select({kind:'parametric',modelId:model.id,partId:part.id});
      showPreview?.('models');return part;
    },
    subscribeMeshNodes(listener){meshObservers.add(listener);listener();return ()=>meshObservers.delete(listener);},
    refresh(){panel?.refresh();},
    dispose() {
      disposed=true;off();offBodies?.();panel?.dispose();sceneView.setModelEditor?.(null);sceneView.setProjectModelLayer(null);
      meshObservers.clear();selectionObservers.clear();meshLayer.dispose();layer.dispose();
    },
  };
  sceneView.setProjectModelLayer({setHost(value){assemblyHost=value?.assemblyRoot ?? null;layer.setHost(value);meshLayer.setHost(assemblyHost);}});
  panel=mountImportedMeshPanel({container,controller,store,layer:meshLayer,models:api,sceneView,showPreview,locale,
    importMesh,editMesh,removeMesh,onError,getBindings,applySystem});
  function sync(project) {
    if (disposed) return;
    if (bodyProjectId!==project.projectId) {observedBodies.clear();bodyProjectId=project.projectId;}
    syncBodies(project);
    layer.setModels(project.models ?? []);meshLayer.setProject(project);
    if (selected && !findMechanicalSelection(project,selected,options())) api.select(null);
    else {panel.refresh();notifySelection();}
  }
  function syncBodies(project) {
    const initial=mechanicalSystems(project).flatMap(({system})=>system.plant.bodies.map(body=>({id:body.id,
      positionM:body.positionM ?? [0,0,0],rotation:body.rotation ?? [0,0,0,1]})));
    bodyPoses=new Map(initial.map(body=>[body.id,body]));
    for (const [id,body] of observedBodies) bodyPoses.set(id,body);
    const bodies=[...bodyPoses.values()];meshLayer.setBodies(bodies);layer.setBodies(bodies);
  }
  sync(controller.get());
  const off=controller.subscribe(({project})=>sync(project ?? controller.get()));
  const offBodies=subscribeBodies?.(bodies=>{observedBodies=new Map(bodies.filter(body=>Array.isArray(body.positionM)&&Array.isArray(body.rotation)).map(body=>[body.id,body]));syncBodies(controller.get());});
  sceneView.setModelEditor?.(api);
  return api;
}
