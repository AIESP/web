import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createSceneView} from '../web/platform/scene-view.js';

// Real scene attachment, source anchors, saved framing and camera projection;
// only DOM/GPU plumbing and the small model's transport are replaced.
test('known port selection fits magnified/saved views, preserves inspection and leaves unknown ports untouched',async()=>{
 const saved=Object.fromEntries(['document','window','ResizeObserver','requestAnimationFrame','fetch'].map(k=>[k,globalThis[k]])),add=THREE.Group.prototype.add,projection=THREE.PerspectiveCamera.prototype.updateProjectionMatrix;
 const element=()=>({style:{},dataset:{},classList:{toggle(){}},setAttribute(){},removeAttribute(){},addEventListener(){},removeEventListener(){},append(){},replaceChildren(){},getContext(){return {fillRect(){},fillText(){}};},clientWidth:800,clientHeight:600});
 const geometry=new THREE.BoxGeometry(100,60,4).toNonIndexed(),p=geometry.attributes.position,n=geometry.attributes.normal,values=[];
 for(let i=0;i<p.count;i++)values.push(p.getX(i),p.getY(i),p.getZ(i),n.getX(i),n.getY(i),n.getZ(i));
 const binary=new Float32Array(values),metadata={unit:'mm',strideFloats:6,binary:'geometry.bin',parts:[{name:'body',role:'shell',byteOffset:0,vertexCount:p.count}],connectorAnchors:[{id:'known',type:'GPIO',parentPart:'body',positionMm:[45,20,2],normal:[0,0,1],tangent:[1,0,0],sourceIds:['fixture'],allowConnections:false}],provenance:{sources:[{id:'fixture'}]},presentation:{focusTargets:[{id:'body-focus',label:'Body',partId:'body'}],inspectionGroups:[{id:'board',parts:['body'],offsetMm:[0,0,20],sourceIds:['fixture'],notes:'Synthetic viewing offset, not product mechanical evidence.'}]}};
 let view,assembly,camera;const notices=[],flush=async()=>{for(let i=0;i<15;i++)await new Promise(r=>setImmediate(r));};
 try{
  globalThis.document={createElement:element,createElementNS(){throw Error('No GPU in scene lifecycle test');}};globalThis.window={devicePixelRatio:1,addEventListener(){},removeEventListener(){}};globalThis.ResizeObserver=class{observe(){}disconnect(){}};globalThis.requestAnimationFrame=()=>1;
  globalThis.fetch=async url=>new Response(new URL(url).pathname.endsWith('model.json')?JSON.stringify(metadata):binary.buffer);
  THREE.Group.prototype.add=function(...objects){for(const o of objects)if(o.name==='device-assembly')assembly=o;return add.apply(this,objects);};
  THREE.PerspectiveCamera.prototype.updateProjectionMatrix=function(){if(this.fov===32)camera=this;return projection.call(this);};
  const mount=element();view=createSceneView(mount,{onUnsupported:m=>notices.push(m)});view.setProduct({id:'port-framing-fixture',model:{url:'./assets/port-framing-fixture/model.json'},runtime:{},controls:[],interfaces:[{id:'known',type:'GPIO',modelAnchorId:'known',sourceIds:['fixture']},{id:'unknown',type:'GPIO'}]});await flush();assert.equal(mount.dataset.modelStatus,'ready');
  view.setAssemblyPresentation({graph:{devices:[],links:[]},ports:[{id:'device:host',host:true,ports:[{id:'known',connector:'GPIO',direction:'unknown'},{id:'unknown',connector:'GPIO',direction:'unknown'}]}]});
  view.setAssemblyPoses({'device:host':[13,-7,2]});const poses=view.getAssemblyPoses();
  const host=assembly.getObjectByName('port-framing-fixture'),inspection=host.userData.inspection,anchor=host.getObjectByName('connector:known:mouth');assert.ok(anchor&&inspection);assert.equal(view.getFocusTargets()[0].id,'body-focus');
  const within=()=>{assembly.updateWorldMatrix(true,true);camera.updateMatrixWorld();const ndc=anchor.getWorldPosition(new THREE.Vector3()).project(camera);assert.ok(Math.abs(ndc.x)<=1&&Math.abs(ndc.y)<=1&&ndc.z>=-1&&ndc.z<=1,`selected mouth must be in the actual viewport: ${ndc.toArray()}`);};
  for(const focus of ['body-focus','']){
   const orientation=focus?new THREE.Quaternion().setFromEuler(new THREE.Euler(.2,.1,0)).toArray():view.getOrientation();
   view.setPageView({orientation,zoom:.4,pan:focus?[23,-9,0]:[0,0,0],focus,inspection:0,frame:focus?{poses:{},inspection:0}:null});inspection.setProgress(.75);const before=host.getObjectByName('body').position.toArray();
   view.selectAssemblyPort({nodeId:'device:host',portId:'known'},{animate:false});
   const state=view.getPageView();assert.equal(state.zoom,1);assert.deepEqual(state.pan,[0,0,0]);assert.equal(state.focus,'');assert.equal(state.frame,null);assert.equal(state.inspection,.75);assert.deepEqual(host.getObjectByName('body').position.toArray(),before);assert.deepEqual(view.getAssemblyPoses(),poses);within();
  }
  view.setPageView({orientation:view.getOrientation(),zoom:.4,pan:[12,-8,0],focus:'body-focus',inspection:0,frame:{poses:{},inspection:0}});inspection.setProgress(.75);const before=view.getPageView();
  view.selectAssemblyPort({nodeId:'device:host',portId:'unknown'},{animate:false});assert.deepEqual(view.getPageView(),before,'an unresolved direction must not reset zoom, focus, framing or inspection');assert.ok(notices.some(m=>m.includes('定位资料不足')));
 }finally{view?.dispose();geometry.dispose();THREE.Group.prototype.add=add;THREE.PerspectiveCamera.prototype.updateProjectionMatrix=projection;for(const[k,v]of Object.entries(saved))if(v===undefined)delete globalThis[k];else globalThis[k]=v;}
});
