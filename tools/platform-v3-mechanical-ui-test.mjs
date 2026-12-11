import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {mechanicalAxisChoice,mechanicalDisplayName,mechanicalPoseFrame,mechanicalSearchMatch,measureMechanicalSelection} from '../web/platform/v3/models/mechanical-model-ui.js';

test('mechanical display names explain common parts and positions without renaming source IDs or custom labels',()=>{
  const part={id:'wheel-rf',name:'wheel-rf'};
  assert.equal(mechanicalDisplayName(part),'右前轮');assert.equal(part.name,'wheel-rf');
  assert.equal(mechanicalDisplayName({id:'hip-upper-lr',name:'hip-upper-lr'}),'左后上连杆');
  assert.equal(mechanicalDisplayName({id:'arm-gripper-l'}),'左夹爪');
  assert.equal(mechanicalDisplayName({...part,name:'备用轮'}),'备用轮');
  assert.equal(mechanicalDisplayName(part,'en-US'),'wheel-rf');
  assert.equal(mechanicalDisplayName({id:'custom-cad-piece',name:'custom-cad-piece'}),'custom-cad-piece');
});

test('parts can be found by Chinese position, semantic name and stable CAD ID',()=>{
  const part={id:'hip-upper-rf',name:'hip-upper-rf'};
  assert.equal(mechanicalSearchMatch(part,'右前 连杆'),true);assert.equal(mechanicalSearchMatch(part,'UPPER-RF'),true);
  assert.equal(mechanicalSearchMatch(part,'左后'),false);assert.equal(mechanicalSearchMatch({...part,name:'相机支架'},'相机'),true);
});

test('joint display preserves negative and oblique axes instead of silently replacing them with a positive cardinal axis',()=>{
  assert.equal(mechanicalAxisChoice([-1,0,0]),'-x');assert.equal(mechanicalAxisChoice([0,-1,0]),'-y');
  assert.equal(mechanicalAxisChoice([0,0,1]),'z');assert.equal(mechanicalAxisChoice([Math.SQRT1_2,Math.SQRT1_2,0]),'custom');
});

test('pose descriptions distinguish a direct body-local offset from inherited geometry frames and product anchors',()=>{
  const project={models:[{id:'assembly',kind:'imported-mesh',name:'Assembly',nodes:[{id:'root'},{id:'wheel',parentId:'root'},{id:'cap',parentId:'wheel'}],placements:[{nodeId:'wheel',mount:{bodyId:'wheel-rf'}}]}]};
  assert.equal(mechanicalPoseFrame(project,{kind:'imported',modelId:'assembly',nodeId:'wheel'}).kind,'body');
  assert.deepEqual(mechanicalPoseFrame(project,{kind:'imported',modelId:'assembly',nodeId:'cap'}),{kind:'part',id:'wheel',parentId:'root'});
  project.models[0].placements.push({nodeId:'cap',parentId:null});
  assert.equal(mechanicalPoseFrame(project,{kind:'imported',modelId:'assembly',nodeId:'cap'}).kind,'assembly');
  project.models.push({id:'hat',name:'Hat',productId:'board',anchor:'top',parts:[{id:'brim'},{id:'crown',parentId:'brim'}]});
  assert.equal(mechanicalPoseFrame(project,{kind:'parametric',modelId:'hat'}).kind,'product');
  assert.equal(mechanicalPoseFrame(project,{kind:'parametric',modelId:'hat',partId:'crown'}).id,'brim');
});

test('mesh dimensions exclude other authored parts and remain stable when the observer rotates',t=>{
  const selection={kind:'parametric',modelId:'frame',partId:'bracket'},root=new THREE.Group();
  const mesh=new THREE.Mesh(new THREE.BoxGeometry(40,20,30),new THREE.MeshBasicMaterial());mesh.userData.modelSelection=selection;root.add(mesh);
  const child=new THREE.Mesh(new THREE.BoxGeometry(400,200,300),new THREE.MeshBasicMaterial());child.position.x=100;child.userData.modelSelection={...selection,partId:'other'};mesh.add(child);
  root.rotation.set(.3,.8,.6);root.scale.setScalar(1.3);
  const models={getObject:()=>mesh,getAssemblyTransform:()=>({scale:[1.3,1.3,1.3]})};
  t.after(()=>root.traverse(object=>{object.geometry?.dispose();object.material?.dispose();}));
  const first=measureMechanicalSelection(models,selection).sizeMm;
  first.forEach((value,i)=>assert.ok(Math.abs(value-[52,26,39][i])<1e-6));
  root.rotation.set(.9,.1,1.1);const second=measureMechanicalSelection(models,selection).sizeMm;
  second.forEach((value,i)=>assert.ok(Math.abs(value-first[i])<1e-6));
});

test('GLB metre geometry and whole-assembly scaling are converted once into millimetres',t=>{
  const visual=new THREE.Group(),model=new THREE.Group(),units=new THREE.Group(),part=new THREE.Group();
  visual.add(model);model.add(units);units.scale.setScalar(1000);units.add(part);model.scale.setScalar(2);
  const selection={kind:'imported',modelId:'cad',nodeId:'part'};part.userData.modelSelection=selection;
  const mesh=new THREE.Mesh(new THREE.BoxGeometry(.04,.02,.03),new THREE.MeshBasicMaterial());mesh.userData.modelSelection=selection;part.add(mesh);
  const models={getObject:choice=>choice.nodeId?part:model,getVisualObject:()=>visual,getAssemblyTransform:()=>({scale:[2,2,2]})};
  t.after(()=>{mesh.geometry.dispose();mesh.material.dispose();});
  const partSize=measureMechanicalSelection(models,selection).sizeMm,allSize=measureMechanicalSelection(models,{kind:'imported',modelId:'cad'}).sizeMm;
  [partSize,allSize].forEach(size=>size.forEach((value,i)=>assert.ok(Math.abs(value-[80,40,60][i])<1e-5)));
});
