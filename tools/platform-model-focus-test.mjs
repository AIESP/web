import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createModelFocus} from '../web/platform/model-focus.js';
import {frameAssembly} from '../web/platform/viewer-camera.js';
import {createSceneView} from '../web/platform/scene-view.js';
import {createAccessoryPreviewFeedback} from '../web/platform/accessory-planner.js';
import {pickVisibleSurface} from '../web/platform/scene-interaction.js';

const marker = () => {const mesh=new THREE.Mesh(new THREE.PlaneGeometry(8,4),new THREE.MeshBasicMaterial());mesh.name='unknown-back-structure';return mesh;};
const definition = [{id:'unknown',label:'背面 UNKNOWN',partId:'unknown-back-structure'}];
function pixels(mesh,camera,width,height){mesh.updateWorldMatrix(true,true);const box=new THREE.Box2(),p=new THREE.Vector3(),a=mesh.geometry.getAttribute('position');for(let i=0;i<a.count;i++){p.fromBufferAttribute(a,i).applyMatrix4(mesh.matrixWorld).project(camera);box.expandByPoint(new THREE.Vector2(p.x,p.y));}return {width:box.getSize(new THREE.Vector2()).x*width/2,height:box.getSize(new THREE.Vector2()).y*height/2,centre:box.getCenter(new THREE.Vector2()).toArray()};}

test('opt-in resolution is model-local, unique, visible and accepts real nested UNKNOWN meshes',()=>{
 const root=new THREE.Group(),pcb=new THREE.Group(),label=marker(),foreignRoot=new THREE.Group(),foreign=marker();root.add(pcb);pcb.add(label);foreignRoot.add(foreign);const focus=createModelFocus();
 focus.setModel(root,{pcb});assert.deepEqual(focus.getTargets(),[]);assert.equal(focus.getObject(),null);
 focus.setModel(root,{pcb},definition);assert.deepEqual(focus.getTargets(),[{id:'unknown',label:'背面 UNKNOWN'}]);focus.select('unknown');assert.equal(focus.getObject(),label);
 const copy=focus.getTargets();copy[0].id='mutated';assert.equal(focus.getSelectedId(),'unknown');
 for(const bad of ['absent',foreign,{},1])assert.throws(()=>focus.select(bad));assert.equal(focus.getObject(),label,'Wrong target must not retarget current view');
 focus.setModel(root,{'unknown-back-structure':foreign},definition);assert.deepEqual(focus.getTargets(),[],'Foreign instance cannot be smuggled through a same-name parts entry');
 focus.setModel(root,{pcb},[...definition,...definition]);assert.deepEqual(focus.getTargets(),[],'Duplicate target IDs are ambiguous');
 const duplicate=marker();pcb.add(duplicate);focus.setModel(root,{pcb},definition);assert.deepEqual(focus.getTargets(),[],'Repeated nested names are ambiguous');focus.setModel(root,{'unknown-back-structure':duplicate},definition);assert.deepEqual(focus.getTargets(),[],'An own parts key cannot conceal two actual same-name objects');pcb.remove(duplicate);
 focus.setModel(root,{alias:label},[{id:'alias',label:'Alias',partId:'alias'}]);assert.deepEqual(focus.getTargets(),[],'Only actual unique names resolve; aliases are not inferred');
 label.visible=false;focus.setModel(root,{pcb},definition);assert.deepEqual(focus.getTargets(),[]);label.visible=true;
 focus.setModel(root,{pcb},definition);focus.select('unknown');root.remove(pcb);assert.equal(focus.getObject(),null,'Detached old object cannot keep a camera target');
});

test('part focus keeps closed-shell and sibling-instance occlusion in the complete assembly',()=>{
 const assembly=new THREE.Group(),local=new THREE.Group(),sibling=new THREE.Group(),label=marker(),other=marker(),shell=new THREE.Mesh(new THREE.BoxGeometry(18,12,1),new THREE.MeshBasicMaterial({transparent:true,opacity:.2}));
 label.userData.control='local-key';other.userData.control='sibling-key';other.position.z=2;shell.position.z=4;shell.userData.inputOccluder=true;local.add(label,shell);sibling.add(other);assembly.add(local,sibling);
 const focus=createModelFocus();focus.setModel(local,{},definition);assert.equal(focus.getTargets().length,1,'An independently named sibling is outside this model');focus.select('unknown');assert.equal(focus.getObject(),label);
 const snapshot=()=>[label,other,shell].map(object=>({parent:object.parent.uuid,position:object.position.toArray(),quaternion:object.quaternion.toArray(),scale:object.scale.toArray(),visible:object.visible,geometry:object.geometry.uuid,material:object.material.uuid,opacity:object.material.opacity,userData:structuredClone(object.userData)})),before=snapshot();
 const camera=new THREE.PerspectiveCamera(32,800/450,2,3000);frameAssembly(camera,focus.getObject(),{zoom:1,fill:.86});const ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2(),camera);
 assert.equal(pickVisibleSurface(ray,assembly)?.object,shell,'Focusing an internal part must leave the closed shell in the picker');
 shell.visible=false;assert.equal(pickVisibleSurface(ray,assembly)?.object,other,'The nearer sibling instance still occludes the selected local part');
 other.visible=false;assert.equal(pickVisibleSurface(ray,assembly)?.object,label);other.visible=true;shell.visible=true;
 focus.reset();assert.deepEqual(snapshot(),before,'Camera framing does not change geometry, visibility, materials, hierarchy or input metadata');
 assembly.traverse(object=>{object.geometry?.dispose();object.material?.dispose();});
});

test('actual Three projection enlarges an 8 mm marker on a 2 m strip and reset preserves original whole-view camera',()=>{
 const measurements=[];
 for(const [width,height]of[[800,450],[360,720]]){
  const orbit=new THREE.Group(),root=new THREE.Group(),body=new THREE.Mesh(new THREE.BoxGeometry(10,2000,.4),new THREE.MeshBasicMaterial()),holder=new THREE.Group(),label=marker();orbit.add(root);root.add(body,holder);holder.add(label);holder.position.set(0,-800,-.22);orbit.rotation.set(-.13,-.25,.025);
  const focus=createModelFocus();focus.setModel(root,{holder},definition);const camera=new THREE.PerspectiveCamera(32,width/height,2,3000);frameAssembly(camera,root,{zoom:1,fill:.86});const defaultCamera={position:camera.position.toArray(),projection:camera.projectionMatrix.toArray()},before=pixels(label,camera,width,height);assert.ok(before.width<5);
  const pose=holder.position.toArray();focus.select('unknown');frameAssembly(camera,focus.getObject(),{zoom:1,fill:.86});const after=pixels(label,camera,width,height);assert.ok(after.width>=200,JSON.stringify(after));assert.ok(Math.hypot(...after.centre)<1e-6);
  holder.position.x+=20;frameAssembly(camera,focus.getObject(),{zoom:1,fill:.86});const followed=pixels(label,camera,width,height);assert.ok(Math.hypot(...followed.centre)<1e-6,'Framing follows the actual moved inspection part');holder.position.fromArray(pose);
  focus.reset();frameAssembly(camera,focus.getObject()||root,{zoom:1,fill:.86});assert.deepEqual(camera.position.toArray(),defaultCamera.position);assert.deepEqual(camera.projectionMatrix.toArray(),defaultCamera.projection);assert.deepEqual(holder.position.toArray(),pose);measurements.push({viewport:[width,height],markerMm:[8,4],stripMm:2000,defaultPixels:before.width,focusedPixels:after.width,followedInspectionCentreNdc:followed.centre});
 }
 console.log('model-focus camera projections',JSON.stringify(measurements));
});

test('real async viewer clears targets on selection/reset and ignores an older pending model; no WebGL means no focus operation',async()=>{
 const keys=['document','window','ResizeObserver','requestAnimationFrame','fetch'],saved=Object.fromEntries(keys.map(k=>[k,globalThis[k]])),load=THREE.TextureLoader.prototype.loadAsync;
 const element=()=>({style:{},dataset:{},classList:{toggle(){}},setAttribute(){},removeAttribute(){},addEventListener(){},removeEventListener(){},append(){},replaceChildren(){},getContext(){return {fillRect(){}};},clientWidth:800,clientHeight:450});
 const vertices=new Float32Array([-5,-1000,0,0,0,1,5,-1000,0,0,0,1,5,1000,0,0,0,1,-5,-1000,0,0,0,1,5,1000,0,0,0,1,-5,1000,0,0,0,1]);
 const meta={unit:'mm',strideFloats:6,binary:'geometry.bin',parts:[{name:'body',role:'pcb',byteOffset:0,vertexCount:6}],derivedParts:[{kind:'label',id:'unknown-back-structure',texture:'unknown.png',geometry:{sizeMm:[8,4],centerMm:[0,-800,-.22]}}],presentation:{focusTargets:definition}};
 let view,release,startedResolve,delay=true,inputCount=0;const started=new Promise(resolve=>startedResolve=resolve),events=[];
 try{
  globalThis.document={createElement:element,createElementNS(){throw Error('No GPU in lifecycle regression');}};globalThis.window={devicePixelRatio:1,addEventListener(){},removeEventListener(){}};globalThis.ResizeObserver=class{observe(){}disconnect(){}};globalThis.requestAnimationFrame=()=>1;
  globalThis.fetch=async input=>{const url=new URL(input);return new Response(url.pathname.endsWith('model.json')?JSON.stringify(url.pathname.includes('focus-a')?meta:{...meta,derivedParts:[],presentation:{}}):vertices.buffer);};
  THREE.TextureLoader.prototype.loadAsync=()=>delay?new Promise(resolve=>{release=()=>resolve(new THREE.Texture());startedResolve();}):Promise.resolve(new THREE.Texture());
  const mount=element();view=createSceneView(mount,{onInput(){inputCount++;},onFocusChange(value){events.push(value);}});const a={id:'fixture-focus-a',model:{url:'./assets/fixture-focus-a/model.json'}},b={id:'fixture-focus-b',model:{url:'./assets/fixture-focus-b/model.json'}};
  view.setProduct(a,{previewOnly:true});await started;assert.deepEqual(view.getFocusTargets(),[]);view.setProduct(b,{previewOnly:true});for(let i=0;i<30&&mount.dataset.modelStatus!=='ready';i++)await new Promise(resolve=>setImmediate(resolve));assert.equal(mount.dataset.modelStatus,'ready');release();for(let i=0;i<5;i++)await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(view.getFocusTargets(),[],'Late old model cannot publish focus options');
  delay=false;view.setProduct(a,{previewOnly:true});for(let i=0;i<30&&mount.dataset.modelStatus!=='ready';i++)await new Promise(resolve=>setImmediate(resolve));assert.equal(view.getFocusTargets().length,1);assert.equal(view.focusTarget('unknown'),false,'Unavailable renderer cannot claim a camera operation');assert.throws(()=>view.focusTarget('absent'));view.resetView();assert.equal(events.at(-1).selectedId,'');view.setProduct(b,{previewOnly:true});assert.deepEqual(view.getFocusTargets(),[]);assert.equal(inputCount,0,'View navigation adds no guest input');
 }finally{view?.dispose();THREE.TextureLoader.prototype.loadAsync=load;for(const key of keys)if(saved[key]===undefined)delete globalThis[key];else globalThis[key]=saved[key];}
});

test('planner offers focus only for declared targets in usable 3D; late ready cannot override WebGL failure',()=>{
 const focusInput={value:'',disabled:false},focusControl={hidden:true},status={textContent:''},mount={dataset:{}},controls=[focusInput,{disabled:false}],inspectionControl={hidden:true},inspectionInput={value:'0'},options=[];
 const feedback=createAccessoryPreviewFeedback({mount,status,controls,inspectionControl,inspectionInput,focusControl,focusInput,setFocusOptions(value){options.push(value);}});
 feedback.loading();feedback.onModeChange('3d',false);feedback.onFocusChange({targets:[],selectedId:''});assert.equal(focusControl.hidden,true);
 feedback.onFocusChange({targets:[{id:'unknown',label:'背面 UNKNOWN'}],selectedId:'unknown'});assert.equal(focusControl.hidden,false);assert.equal(focusInput.disabled,false);assert.equal(focusInput.value,'unknown');
 feedback.onModeChange('2d',true);const failed=status.textContent;feedback.onFocusChange({targets:[{id:'unknown',label:'背面 UNKNOWN'}],selectedId:''});mount.dataset.modelStatus='ready';feedback.onModelReady();assert.equal(status.textContent,failed);assert.match(failed,/无法创建 WebGL/);assert.equal(focusInput.disabled,true);assert.equal(focusControl.hidden,true);
 feedback.loading();assert.deepEqual(options.at(-1),[]);assert.equal(focusInput.value,'');assert.equal(focusControl.hidden,true);
});
