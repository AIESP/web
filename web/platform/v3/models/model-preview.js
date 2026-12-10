import * as THREE from '../../vendor/three.module.min.js';
import {validateProjectModels} from './parametric-model.js';
import {IMPORTED_MESH_KIND} from './imported-mesh-schema.js';
import {createImportedMeshLayer} from './imported-mesh-preview.js';
import {mountImportedMeshPanel} from './imported-mesh-panel.js';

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
  group.userData.projectModel=true;
  for (const part of model.parts) {
    const mesh=new THREE.Mesh(geometry(part),new THREE.MeshStandardMaterial({color:part.color,roughness:.74}));
    mesh.name=part.id;
    mesh.position.fromArray(part.positionM.map(value=>value*MM_PER_M));
    mesh.quaternion.fromArray(part.rotation);
    mesh.userData.projectModel=true;
    mesh.raycast=()=>{}; // Frame the geometry, but leave device interaction to the product model.
    group.add(mesh);
  }
  anchor.parent.add(group);
  return group;
}

export function createProjectModelLayer({onChange=()=>{}}={}) {
  let models=[],host=null,product=null,status='unavailable',anchors=null,signature='[]';
  const placed=new Map();
  const getAnchors=()=>anchors ??= describeAnchors(host);
  function clear() {
    for (const group of placed.values()) {
      group.removeFromParent();
      for (const mesh of group.children) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    }
    placed.clear();
  }
  function rebuild() {
    clear();
    for (const model of models) {
      if (!host || model.productId!==product?.id) continue;
      const anchor=getAnchors().find(item=>item.anchor===model.anchor && item.jointId===(model.jointId ?? null));
      if (anchor) placed.set(model.id,projection(model,anchor));
    }
    onChange();
  }
  return {
    setHost({root=null,product:nextProduct=null,status:nextStatus='unavailable'}={}) {
      if (root===host && nextProduct?.id===product?.id && nextStatus===status) return;
      clear();
      host=root;
      product=nextProduct;
      status=nextStatus;
      anchors=null;
      rebuild();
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
              devicePositionM:host.worldToLocal(group.getWorldPosition(new THREE.Vector3())).toArray().map(toM)}:{})};
        }),
      };
    },
    dispose() { clear();host=null;product=null;anchors=null;models=[];signature='[]';status='unavailable'; },
  };
}

export function mountProjectModels({container,controller,sceneView,store,showPreview,locale='zh-CN',
  importMesh,editMesh,removeMesh,subscribeBodies,onError,
}) {
  const en=locale.startsWith('en'), tr=(zh,english)=>en?english:zh;
  const doc=container.ownerDocument;
  const section=doc.createElement('section'), title=doc.createElement('h3'), list=doc.createElement('ul');
  section.className='v3-model-info';
  section.dataset.projectModelList='';
  list.className='v3-object-list';
  title.textContent=tr('参数化模型','Parametric models');
  section.append(title,list);
  if (showPreview) {
    const view=doc.createElement('button');
    view.type='button';
    view.className='v3-button';
    view.textContent=tr('查看三维模型','View 3D model');
    view.addEventListener('click',()=>{
      if(sceneView.importedMeshPreview)sceneView.setImportedMeshPreview(false);
      showPreview('device');
    });
    section.append(view);
  }
  const layer=createProjectModelLayer({onChange:()=>{
    const {models,productId}=layer.getPresentation({includeAnchors:false});
    list.replaceChildren(...models.map(model=>{
      const item=doc.createElement('li');
      item.dataset.projectModelId=model.id;
      item.textContent=model.name+' · '+(model.mounted ? tr('已放置','Placed') :
        model.productId!==productId ? tr('其他设备','Another device') : tr('等待可用的安装点','Waiting for an available anchor'));
      return item;
    }));
    if (!models.length) {
      const item=doc.createElement('li');
      item.className='helper';
      item.textContent=tr('让 AI 根据设备尺寸创建模型。','Ask AI to create a model using the device dimensions.');
      list.append(item);
    }
    sceneView.refreshProjectModels();
  }});
  container.append(section);
  let meshPanel;
  const meshObservers = new Set();
  const meshLayer=createImportedMeshLayer({store,onChange:()=>{
    if (sceneView.importedMeshPreview && !meshLayer.presentation().length) sceneView.setImportedMeshPreview(false);
    meshPanel?.refresh();
    for(const listener of meshObservers){
      try{listener();}catch(error){onError?.(error);}
    }
    sceneView.refreshProjectModels();
  },onMotion:()=>sceneView.refreshOverlayLayout?.()});
  sceneView.setProjectModelLayer({
    setHost(value){
      layer.setHost(value);
      meshLayer.setHost(value?.assemblyRoot ?? null);
    },
  });
  if (store) meshPanel=mountImportedMeshPanel({container,controller,store,layer:meshLayer,sceneView,showPreview,locale,
    importMesh,editMesh,removeMesh,onError});
  function sync(project) {
    layer.setModels(project.models ?? []);
    meshLayer.setProject(project);
  }
  sync(controller.get());
  const off=controller.subscribe(({project})=>sync(project ?? controller.get()));
  const offBodies=subscribeBodies?.(bodies=>meshLayer.setBodies(bodies));
  return {
    getPresentation:options=>({...layer.getPresentation(options),importedMeshes:meshLayer.presentation()}),
    getMeshNode:meshLayer.getMeshNode,
    importedPose:(id,nodeId)=>meshLayer.observedPose(id,nodeId),
    subscribeMeshNodes(listener){meshObservers.add(listener);listener();return ()=>meshObservers.delete(listener);},
    dispose() {
      off();offBodies?.();meshPanel?.dispose();sceneView.setProjectModelLayer(null);
      meshObservers.clear();meshLayer.dispose();layer.dispose();section.remove();
    },
  };
}
