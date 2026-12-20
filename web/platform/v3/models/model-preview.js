import * as THREE from '../../vendor/three.module.min.js';
import {upsertParametricModel,validateProjectModels} from './parametric-model.js';
import {IMPORTED_MESH_KIND,validateImportedMeshModel} from './imported-mesh-schema.js';
import {createImportedMeshLayer} from './imported-mesh-preview.js';
import {mountImportedMeshPanel} from './imported-mesh-panel.js';
import {describeMechanicalModels,findMechanicalSelection,mechanicalSelectionKey,mechanicalSystems} from './mechanical-models.js';
import {assertProjectContext,projectError} from '../project.js';
import {copyParts,primitiveSizeMm,nextPartCenterMm,independentCenterMm} from './part-placement.js';
import {partGeometry,partMaterial,createPartPreview} from './part-mesh.js';
import {shapeName,defaultParameters,mergePart,scaledPart} from './part-shapes.js';
import {downloadSketchStl} from './sketch-stl.js';
import {placeSketch} from './sketch-placement.js';
import {roundCase} from './round-case.js';
import {createPartHistory} from './part-history.js';
import {kitMountOptions} from './kit-mounts.js';

const MM_PER_M = 1000;
const toM = value=>value/MM_PER_M;

// The socket's local axes survive chassis edits and removal of the board.
// Look from the component side (+Z in product space) and above the carrier
// to clear its lower edge. Keep a PCB-sized field of view even when empty.
export function kitMountView(node,preset) {
  const direction=new THREE.Vector3(0,0,1).applyEuler(new THREE.Euler(...preset.rotationRad));
  direction.y+=.65;
  const target=new THREE.Vector3(...preset.positionM);
  const eye=node.localToWorld(target.clone().addScaledVector(direction.normalize(),.078));
  node.localToWorld(target);
  const up=new THREE.Vector3(0,1,0).transformDirection(node.matrixWorld);
  if(Math.abs(up.dot(eye.clone().sub(target).normalize()))>.99)up.set(0,0,1).transformDirection(node.matrixWorld);
  return {mode:'orbit',eyeMm:eye.toArray(),targetMm:target.toArray(),up:up.toArray(),fov:30};
}

// The sketch lives in part XY even when its parent is rotated or scaled.
// The inverse transpose keeps the camera normal to a sheared sketch face.
export function sketchCameraAxes(part){
  part.updateWorldMatrix(true,false);
  const normal=new THREE.Matrix3().getNormalMatrix(part.matrixWorld);
  const forward=new THREE.Vector3(0,0,1).applyNormalMatrix(normal);
  const up=new THREE.Vector3(0,1,0).transformDirection(part.matrixWorld);
  return {forward:forward.toArray(),up:up.toArray()};
}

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
    const mesh=new THREE.Mesh(partGeometry(part),partMaterial(part));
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

export function mountProjectModels({container,controller,sceneView,store,modelDownload,showPreview,inspectPeripheral,controllerLabel,onViewChange,locale='zh-CN',
  importMesh,editMesh,removeMesh,subscribeBodies,onError=()=>{},getBindings=()=>[],applySystem,
}) {
  let panel,selected=null,disposed=false,assemblyHost=null,productHost=null,bodyPoses=new Map(),observedBodies=new Map(),bodyProjectId=null;
  const meshObservers=new Set(),selectionObservers=new Set();
  const history=createPartHistory(controller);
  const preview=createPartPreview(()=>{if(!disposed)sceneView.refreshOverlayLayout?.();});
  const layer=createProjectModelLayer({onChange:()=>{preview.clear();panel?.refresh();sceneView.refreshProjectModels();}});
  const meshLayer=createImportedMeshLayer({store:modelDownload?.previewStore??store,onChange:()=>{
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
    history.edit(model.id,result.models,expected);
    panel?.refresh();
    return result.model;
  }
  let casePreview=null;
  function clearCasePreview(){
    if(!casePreview)return;
    casePreview.group.removeFromParent();
    casePreview.group.traverse(node=>{node.geometry?.dispose();node.material?.dispose();});
    casePreview=null;
    if(!disposed)sceneView.refreshOverlayLayout?.();
  }
  function withPreview(action){
    const parent=casePreview?.bound?productHost:assemblyHost;
    if(!casePreview||!parent||casePreview.group.parent)return preview.draw(action);
    const {group}=casePreview;
    parent.add(group);
    try{return action();}finally{group.removeFromParent();}
  }
  function makeCase(input,id){
    return roundCase({...input,id},{en:locale.startsWith('en'),independentPositionM:api.independentPositionM});
  }
  const api={
    getPresentation:options=>({...layer.getPresentation(options),importedMeshes:meshLayer.presentation(),assemblyBoundsM:api.getAssemblyBounds(),
      mechanicalModels:describeMechanicalModels(controller.get(),{bindings:getBindings()}),selection:api.getSelection()}),
    getMeshNode:meshLayer.getMeshNode,
    focusKitMount({modelId,nodeId}) {
      if(modelDownload?.modelId===modelId)modelDownload.assertReady();
      const seat=kitMountOptions(controller.get()).seats.find(s=>s.modelId===modelId&&s.preset.nodeId===nodeId);
      if(!seat)throw projectError('NOT_FOUND','Choose a mounting point from model_kit_mounts.');
      const node=meshLayer.getMeshNode({modelId,nodeId});
      if(!node)throw projectError('VIEW_UNAVAILABLE','Wait for the assembly to load.');
      showPreview?.('models');
      if(!sceneView.importedMeshPreview)throw projectError('VIEW_UNAVAILABLE','Open the 3D model view.');
      for(let part=node;part;part=part.parent)if(!part.visible)throw projectError('VIEW_UNAVAILABLE','Show the socket and its parent parts first.');
      sceneView.setObjectEditMode('observe');
      const view=sceneView.setObserverView(kitMountView(node,seat.preset));
      if(!view)throw projectError('VIEW_UNAVAILABLE','The model observer camera is unavailable.');
      return {modelId,nodeId,controllerId:seat.binding?.controllerId??null,view};
    },
    importedPose:(id,nodeId)=>meshLayer.observedPose(id,nodeId),
    getObject:object,
    previewPart:(part,pose)=>preview.set(object(),part,pose),
    clearPreview:preview.clear,
    withPreview,
    historyState:history.state,
    stepHistory(redo){
      const id=history.step(redo);
      if(id&&selected?.modelId!==id)api.select({kind:'parametric',modelId:id});
      panel?.refresh({force:true});
    },
    getVisualObject(selection=selected) {
      const target=object(selection);
      return selection?.kind==='imported' && !selection.nodeId ? target?.parent?.parent ?? target : target;
    },
    canSelect(selection){return mechanicalSelectionKey(selection)===mechanicalSelectionKey(selected)||panel?.guardDraft()!==false;},
    isTransformEditable(selection=selected) {return !panel?.hasDraft()&&!findMechanicalSelection(controller.get(),selection,options())?.independentBodies;},
    // Map the inspector's parent-local millimetres to the assembly axes,
    // independently of orbit, product anchors, body motion and model scale.
    getPositionFrame(selection=selected,parentId){
      const target=object(selection);
      if(!assemblyHost||!target)return null;
      const parent=selection.partId&&parentId!==undefined
        ?object({kind:'parametric',modelId:selection.modelId,partId:parentId||undefined}):target.parent;
      if(!parent)return null;
      parent.updateWorldMatrix(true,false);assemblyHost.updateWorldMatrix(true,false);
      const matrix=assemblyHost.matrixWorld.clone().invert().multiply(parent.matrixWorld);
      if(selection.nodeId)matrix.scale(new THREE.Vector3(.001,.001,.001));
      if(target.userData.modelAnchorOffsetM)matrix.multiply(new THREE.Matrix4().makeTranslation(...target.userData.modelAnchorOffsetM.map(n=>n*1000)));
      return Math.abs(matrix.determinant())>1e-15?matrix:null;
    },
    focusSelection({whole=false,reveal=true,normalToSketch=false}={}){
      const root=whole?undefined:api.getVisualObject();
      if(!whole&&!root)return false;
      const sketch=selected?.partId&&controller.get().models?.find(m=>m.id===selected.modelId)?.parts?.find(p=>p.id===selected.partId)?.shape==='extrusion';
      if(normalToSketch&&(!root||!sketch))return false;
      if(reveal)showPreview?.('models');
      sceneView.setObjectEditMode?.('observe');
      if(!preview.draw(()=>sceneView.fitObserverView?.({root,fill:whole?.76:normalToSketch?.72:.56,
        partOnly:!whole&&!!(selected?.partId||selected?.nodeId),...(whole&&sketch?{front:true}:{}),
        ...(normalToSketch?{orientation:sketchCameraAxes(root)}:{})})))return false;
      return sceneView.getObserverView?.()||true;
    },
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
    getAssemblyBounds(){
      const bounds=new THREE.Box3();
      for(const model of controller.get().models??[]){
        const box=api.getBounds({kind:model.kind===IMPORTED_MESH_KIND?'imported':'parametric',modelId:model.id});
        if(box)bounds.union(new THREE.Box3(new THREE.Vector3(...box.minM),new THREE.Vector3(...box.maxM)));
      }
      return bounds.isEmpty()?null:{minM:bounds.min.toArray(),maxM:bounds.max.toArray(),sizeM:bounds.getSize(new THREE.Vector3()).toArray(),frame:'assembly',rightAxis:'+X'};
    },
    poseForMount(bodyId,selection=selected,initialBody=null) {
      const transform=api.getAssemblyTransform(selection),body=initialBody ?? bodyPoses.get(bodyId);
      if (!transform || (bodyId && !body)) return null;
      const position=new THREE.Vector3(...transform.positionM),rotation=new THREE.Quaternion(...transform.rotation);
      if (body) {const inverse=new THREE.Quaternion(...body.rotation).invert();position.sub(new THREE.Vector3(...body.positionM)).applyQuaternion(inverse);rotation.premultiply(inverse);}
      const euler=new THREE.Euler().setFromQuaternion(rotation,'XYZ');
      return {positionM:position.toArray(),rotationRad:[euler.x,euler.y,euler.z],scale:transform.scale};
    },
    hasDraft:()=>panel?.hasDraft()??false,
    getPanelView:()=>({modelTab:panel?.getView(),modelId:selected?.modelId,partId:selected?.partId??selected?.nodeId}),
    restorePanelView({modelTab,modelId,partId}){
      // Resolve IDs against the mechanical tree. An electronics node removed
      // from this tree cannot become an editable part through a bookmark.
      const model=modelId&&describeMechanicalModels(controller.get(),options()).find(item=>item.id===modelId);
      const item=partId?model?.parts.find(part=>part.id===partId):model;
      const next=item?.selection??null;
      if(!api.canSelect(next))return false;
      api.select(next);
      panel?.showView(modelTab);
      return !modelId||!!next;
    },
    getSelection:()=>selected ? structuredClone(selected) : null,
    describeSelection:()=>findMechanicalSelection(controller.get(),selected,options()),
    select(value,{force=false}={}) {
      if(!force&&!api.canSelect(value))return null;
      const next=value && findMechanicalSelection(controller.get(),value,options()) ? structuredClone(value) : null;
      const changed=mechanicalSelectionKey(next)!==mechanicalSelectionKey(selected);
      if(changed)preview.clear();
      selected=next;panel?.refresh({force:changed});if(changed){notifySelection();onViewChange?.();}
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
      const model=selection.partId ? {...current,parts:current.parts.map(part=>part.id!==selection.partId ? part :
        scaledPart({...part,positionM:pose.positionM,rotation},pose.scale))} : {...current,positionM:pose.positionM,rotation,scale:pose.scale};
      return saveParametric(model,{expected});
    },
    async editSelection(update,{selection=selected,expected=controller.getContext()}={}) {
      if (!selection) return null;
      if (selection.kind==='imported') return updateImported({id:selection.modelId,nodeId:selection.nodeId,...update},{expected});
      const current=controller.get().models.find(model=>model.id===selection.modelId);
      if (!current) return null;
      let model=structuredClone(current);
      if (selection.partId) {
        const {pose,...patch}=update;
        if(patch.opacity===null)patch.opacity=undefined;
        model.parts=model.parts.map(part=>part.id===selection.partId?mergePart(part,patch):part);
      } else {
        if (update.name!==undefined) model.name=update.name;
        if (update.mount===null) delete model.mount;
        else if (update.mount!==undefined) model.mount=update.mount;
      }
      if (update.pose) {
        const rotation=new THREE.Quaternion().setFromEuler(new THREE.Euler(...update.pose.rotationRad,'XYZ')).toArray();
        if (selection.partId) model.parts=model.parts.map(part=>part.id!==selection.partId ? part :
          scaledPart({...part,positionM:update.pose.positionM,rotation},update.pose.scale));
        else Object.assign(model,{positionM:update.pose.positionM,rotation,scale:update.pose.scale});
      }
      return saveParametric(model,{expected});
    },
    async removeSelection({selection=selected,expected=controller.getContext()}={}) {
      if (!selection) return;
      assertProjectContext(controller.getContext(),expected);
      const project=controller.get();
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
        else history.edit(model.id,project.models.filter(item=>item.id!==model.id),expected);
      }
      if (mechanicalSelectionKey(selected)===mechanicalSelectionKey(selection)) api.select(null);
    },
    prepareDetachBodies(bodyIds,{project=controller.get(),controllerId}={}) {
      if ((!Array.isArray(bodyIds) && !(bodyIds instanceof Set)) || bodyIds.size>512 || bodyIds.length>512) {
        throw Object.assign(new Error('Supply a bounded list of simulation body IDs.'),{code:'INVALID_MODEL_BODY_IDS'});
      }
      const ids=new Set(bodyIds),source=controller.get(),detached=[];
      const owners=new Map();
      for (const entry of mechanicalSystems(source)) for (const body of entry.system.plant.bodies) {
        const list=owners.get(body.id) ?? [];list.push(entry.controllerId);owners.set(body.id,list);
      }
      const referenced=new Set((project.models ?? []).flatMap(model=>[model.mount?.bodyId,
        ...(model.placements ?? []).map(placement=>placement.mount?.bodyId)].filter(id=>id && ids.has(id))));
      for (const id of referenced) {
        const list=owners.get(id) ?? [];
        if (list.length>1 || (controllerId && list.length && !list.includes(controllerId))) {
          throw Object.assign(new Error('The body ID is ambiguous across controllers: '+id),{code:'MODEL_BODY_OWNER_AMBIGUOUS',detail:{bodyId:id,controllerIds:list}});
        }
      }
      const live=selection=>{
        const target=object(selection);
        if (!target || !assemblyHost) throw Object.assign(new Error('Wait for the model to load before detaching its simulation bodies.'),{code:'MODEL_MESH_NOT_READY'});
        target.updateWorldMatrix(true,false);return target;
      };
      const poseFromMatrix=matrix=>{
        const position=new THREE.Vector3(),rotation=new THREE.Quaternion(),scale=new THREE.Vector3();matrix.decompose(position,rotation,scale);
        const composed=new THREE.Matrix4().compose(position,rotation,scale);
        if (matrix.elements.some((value,i)=>Math.abs(value-composed.elements[i])>1e-6*Math.max(1,Math.abs(value)))) {
          throw Object.assign(new Error('This transformed hierarchy contains shear and cannot be detached without changing its geometry.'),{code:'MODEL_TRANSFORM_SHEAR'});
        }
        const euler=new THREE.Euler().setFromQuaternion(rotation,'XYZ');
        return {positionM:position.toArray(),rotationRad:[euler.x,euler.y,euler.z],scale:scale.toArray()};
      };
      const models=(project.models ?? []).map(original=>{
        const rootBound=ids.has(original.mount?.bodyId),nodeBound=(original.placements ?? []).some(placement=>ids.has(placement.mount?.bodyId));
        if (!rootBound && !nodeBound) return structuredClone(original);
        const model=structuredClone(original),kind=model.kind===IMPORTED_MESH_KIND?'imported':'parametric';
        if (nodeBound && model.mount && !rootBound) throw Object.assign(new Error('Detach the whole model from its remaining root body before removing these child-body bindings.'),{code:'MODEL_BODY_PARENT_REMAINS_BOUND'});
        if (rootBound) {
          const selection={kind,modelId:model.id};live(selection);
          const transform=api.getAssemblyTransform(selection),euler=new THREE.Euler().setFromQuaternion(new THREE.Quaternion(...transform.rotation),'XYZ');
          if (kind==='imported') model.pose={positionM:transform.positionM,rotationRad:[euler.x,euler.y,euler.z],scale:transform.scale};
          else {
            model.positionM=transform.positionM;model.rotation=transform.rotation;model.scale=transform.scale;model.anchor='origin';
            delete model.productId;delete model.jointId;
          }
          detached.push({modelId:model.id,bodyId:model.mount.bodyId});delete model.mount;
        }
        if (nodeBound) {
          const root=live({kind:'imported',modelId:model.id});
          const inverseSource=new THREE.Matrix4().multiplyMatrices(root.matrixWorld,new THREE.Matrix4().makeScale(MM_PER_M,MM_PER_M,MM_PER_M)).invert();
          for (const placement of model.placements) {
            if (!ids.has(placement.mount?.bodyId)) continue;
            const target=live({kind:'imported',modelId:model.id,nodeId:placement.nodeId});
            placement.pose=poseFromMatrix(new THREE.Matrix4().multiplyMatrices(inverseSource,target.matrixWorld));
            detached.push({modelId:model.id,nodeId:placement.nodeId,bodyId:placement.mount.bodyId});delete placement.mount;placement.parentId=null;
          }
        }
        return kind==='imported'?validateImportedMeshModel(model):model;
      });
      validateProjectModels(models.filter(model=>model.kind!==IMPORTED_MESH_KIND));
      return {models,operations:detached.length?[{type:'set',field:'models',value:models}]:[],detached,context:controller.getContext()};
    },
    updateCoordinateGuide(camera){
      if(!selected||!assemblyHost)return;
      assemblyHost.updateWorldMatrix(true,false);
      panel?.projectAxes(camera.matrixWorldInverse.clone().multiply(assemblyHost.matrixWorld));
    },
    getDeviceSizeMm:()=>layer.getPresentation({includeAnchors:false}).catalogDimensionsMm,
    independentPositionM(sizeM){
      const bounds=new THREE.Box3();
      if(assemblyHost&&productHost&&!sceneView.importedMeshPreview){
        assemblyHost.updateWorldMatrix(true,false);productHost.updateWorldMatrix(true,true);
        const inverse=assemblyHost.matrixWorld.clone().invert();
        productHost.traverseVisible(mesh=>{
          if(!mesh.isMesh||!mesh.geometry||mesh.userData.pickIgnore||mesh.userData.framingIgnore||mesh.userData.projectModel)return;
          if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
          bounds.union(mesh.geometry.boundingBox.clone().applyMatrix4(inverse.clone().multiply(mesh.matrixWorld)));
        });
      }
      const box=api.getAssemblyBounds();
      if(box)bounds.union(new THREE.Box3(new THREE.Vector3(...box.minM).multiplyScalar(1000),new THREE.Vector3(...box.maxM).multiplyScalar(1000)));
      const sizeMm=sizeM.map(x=>x*MM_PER_M);
      return independentCenterMm({deviceMm:api.getDeviceSizeMm(),bounds,sizeMm}).map(toM);
    },
    clearCasePreview,
    previewCase(input,fit){
      const bound=!!input.productId,key=JSON.stringify(input);
      if(bound?(!productHost||sceneView.importedMeshPreview):!assemblyHost){clearCasePreview();return false;}
      if(casePreview?.key!==key){
        clearCasePreview();
        const group=projection(makeCase(input,'case-preview'),{parent:new THREE.Group(),positionM:[0,0,0]});
        group.removeFromParent();
        // The draft is not a selectable project object.
        group.traverse(node=>{if(node.isMesh)node.raycast=()=>{};delete node.userData.modelSelection;});
        casePreview={key,bound,group};
        sceneView.refreshOverlayLayout?.();
      }
      if(fit)withPreview(()=>sceneView.fitObserverView?.({fill:.68}));
      return true;
    },
    downloadStl:part=>downloadSketchStl(container.ownerDocument,part,locale.startsWith('en')),
    saveSketch(input,fence){
      const expected=controller.getContext();
      if(!controller.canKeepModelDraft(fence))throw projectError('STALE_CONTEXT','The assembly changed.');
      const {model,partId}=placeSketch(controller.get(),input,api.independentPositionM,locale.startsWith('en'));
      const saved=saveParametric(model,{expected});
      showPreview?.('models');api.select({kind:'parametric',modelId:saved.id,partId});
      if(input.destination!=='edit'){
        const angled=input.plane==='XZ'||input.plane==='YZ';
        if(!angled||!api.focusSelection({normalToSketch:true,reveal:false}))sceneView.fitObserverView?.({fill:.76});
      }
      return saved.parts.find(part=>part.id===partId);
    },
    addCase(input){
      const project=controller.get();
      let n=1;while(project.models?.some(item=>item.id==='round-case-'+n))n++;
      const model=makeCase(input,'round-case-'+n);
      if(n>1)model.name+=' '+n;
      const saved=saveParametric(model);
      showPreview?.('models');api.select({kind:'parametric',modelId:saved.id,partId:'eye'});
      sceneView.fitObserverView?.({fill:.76});
      return saved;
    },
    copyPart(selection,options){
      const project=controller.get(),model=project.models.find(m=>m.id===selection.modelId&&m.parts);
      if(!model)throw projectError('NOT_FOUND','Select a parametric part.');
      const parts=copyParts(model,selection.partId,{...options,en:locale.startsWith('en')});
      saveParametric({...model,parts:[...model.parts,...parts]});
      showPreview?.('models');api.select({...selection,partId:parts[0].id});
      sceneView.fitObserverView?.({fill:.76});
      return parts;
    },
    addPrimitive(shape='box',{destination='child'}={}) {
      const project=controller.get(),current=destination==='new'?null:project.models?.find(model=>model.id===selected?.modelId && model.kind!==IMPORTED_MESH_KIND);
      const parent=destination==='child'?current?.parts.find(part=>part.id===selected?.partId):null;
      const deviceMm=api.getDeviceSizeMm(),sizeMm=primitiveSizeMm(shape,deviceMm,parent?.sizeM);
      const en=locale.startsWith('en');
      const positionM=current?null:api.independentPositionM(sizeMm.map(toM));
      let name=en?'Mechanical assembly':'机械装配',index=1;
      while ((project.models ?? []).some(model=>model.name===name)) name=(en?'Mechanical assembly ':'机械装配 ')+(++index);
      const model=current ? structuredClone(current) : {id:'mechanical-'+Date.now().toString(36),name,anchor:'origin',positionM,parts:[]};
      let n=1;while (model.parts.some(part=>part.id==='part-'+n)) n++;
      const part={id:'part-'+n,name:shapeName(shape,en)+' '+n,...defaultParameters(shape,sizeMm.map(toM)),
        shape,sizeM:sizeMm.map(toM),positionM:nextPartCenterMm(model.parts,parent?.id,sizeMm).map(toM),color:'#63877b',
        ...(parent ? {parentId:parent.id} : {})};
      model.parts.push(part);saveParametric(model);
      showPreview?.('models');api.select({kind:'parametric',modelId:model.id,partId:part.id});
      sceneView.fitObserverView?.({fill:.76});
      return part;
    },
    subscribeMeshNodes(listener){meshObservers.add(listener);listener();return ()=>meshObservers.delete(listener);},
    refresh(){panel?.refresh();},
    dispose() {
      disposed=true;off();offBodies?.();preview.clear();clearCasePreview();panel?.dispose();sceneView.setModelEditor?.(null);sceneView.setProjectModelLayer(null);
      meshObservers.clear();selectionObservers.clear();meshLayer.dispose();layer.dispose();
    },
  };
  sceneView.setProjectModelLayer({setHost(value){assemblyHost=value?.assemblyRoot ?? null;productHost=value?.root??null;layer.setHost(value);meshLayer.setHost(assemblyHost);}});
  panel=mountImportedMeshPanel({container,controller,store,modelDownload,layer:meshLayer,models:api,sceneView,showPreview,locale,onViewChange,
    importMesh,editMesh,removeMesh,onError,getBindings,applySystem,inspectPeripheral,controllerLabel});
  function sync(project) {
    if (disposed) return;
    const switched=bodyProjectId!==project.projectId;
    if(switched){observedBodies.clear();bodyProjectId=project.projectId;}
    syncBodies(project);
    layer.setModels(project.models ?? []);meshLayer.setProject(project);
    if(selected&&(switched||!findMechanicalSelection(project,selected,options())))api.select(null,{force:true});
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
  api.initialViewReady=Promise.all(meshLayer.pendingLoads());
  const off=controller.subscribe(({project})=>sync(project ?? controller.get()));
  const offBodies=subscribeBodies?.(bodies=>{observedBodies=new Map(bodies.filter(body=>Array.isArray(body.positionM)&&Array.isArray(body.rotation)).map(body=>[body.id,body]));syncBodies(controller.get());});
  sceneView.setModelEditor?.(api);
  return api;
}
