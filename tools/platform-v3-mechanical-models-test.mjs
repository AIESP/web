import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createProject,createProjectController} from '../web/platform/v3/project.js';
import {readProjectZip} from '../web/platform/v3/project-zip.js';
import {STACKOMA_PRODUCT_BINDINGS} from '../web/platform/v3/examples/stackoma-v6/products.js';
import {identityMeshPose,validateImportedMeshModel} from '../web/platform/v3/models/imported-mesh-schema.js';
import {editImportedMesh} from '../web/platform/v3/models/imported-mesh.js';
import {createMeshProjection} from '../web/platform/v3/models/imported-mesh-preview.js';
import {createProjectModelLayer} from '../web/platform/v3/models/model-preview.js';
import {validateParametricModel,upsertParametricModel} from '../web/platform/v3/models/parametric-model.js';
import {describeMechanicalModels,describeMechanicalRemoval,flattenMechanicalParts,mechanicalSystems} from '../web/platform/v3/models/mechanical-models.js';

const near=(actual,expected)=>actual.forEach((value,index)=>assert.ok(Math.abs(value-expected[index])<1e-6,actual+' != '+expected));
const source={statistics:{triangles:1},meshes:new Map([[0,[{positions:new Float32Array([0,0,0,.1,0,0,0,.1,0])}]]]),instances:[
  {id:'assembly',name:'Assembly',parentId:undefined,transform:{positionM:[0,0,0],rotation:[0,0,0,1],scale:[1,1,1]}},
  {id:'carrier',name:'Carrier',parentId:'assembly',meshIndex:0,transform:{positionM:[.1,0,0],rotation:[0,0,0,1],scale:[1,1,1]}},
  {id:'cover',name:'Cover',parentId:'carrier',meshIndex:0,transform:{positionM:[0,.2,0],rotation:[0,0,0,1],scale:[1,1,1]}},
]};
const imported=()=>validateImportedMeshModel({kind:'imported-mesh',id:'machine',name:'Machine',assetId:'asset',pose:identityMeshPose(),
  nodes:[{id:'assembly',name:'Assembly',mesh:false},{id:'carrier',name:'Carrier',parentId:'assembly',mesh:true},
    {id:'cover',name:'Cover',parentId:'carrier',mesh:true}],placements:[],source:{format:'glb2',name:'machine.glb',axis:'y-up',unit:'m'}});

test('mechanical view excludes library electronics but preserves all project records and physical links',async()=>{
  const bytes=await readFile(new URL('../web/platform/v3/examples/stackoma-v6/stackoma-v6.aiesp.zip',import.meta.url));
  const {project}=await readProjectZip(new Blob([bytes]));
  const before=structuredClone(project),models=describeMechanicalModels(project,{bindings:STACKOMA_PRODUCT_BINDINGS});
  const assembly=models.find(model=>model.id==='stackoma-v6'),ids=assembly.parts.map(part=>part.id);
  assert.equal(assembly.independentBodies,true);
  assert.ok(ids.includes('chassis'));assert.ok(ids.includes('wheel-rf'));
  for (const id of ['stackchan-unit','stackchan-head','stackchan-display','core2-unit','core2-display']) assert.ok(!ids.includes(id));
  const wheel=assembly.parts.find(part=>part.id==='wheel-rf');
  assert.equal(wheel.physics.controllerId,'chassis');assert.equal(wheel.physics.body.id,'wheel-rf');assert.ok(wheel.physics.joints.length);
  assert.ok(assembly.parts.find(part=>part.id==='chassis').physics.mounts.some(mount=>mount.target.kind==='controller'));
  assert.deepEqual(project,before);assert.equal(mechanicalSystems(project)[0].controllerId,'chassis');
  assert.equal(new Set(flattenMechanicalParts(assembly.parts).map(part=>part.id)).size,assembly.parts.length);
});

test('imported source edits keep immutable node identity, validate hierarchy and are reversible',()=>{
  const project={models:[imported()]};
  const edited=editImportedMesh(project,{id:'machine',nodeId:'cover',name:'New cover',visible:false,parentId:null}).model;
  assert.deepEqual(edited.nodes,project.models[0].nodes);
  assert.deepEqual(edited.placements[0],{nodeId:'cover',name:'New cover',visible:false,parentId:null});
  assert.equal(describeMechanicalModels({...project,models:[edited]})[0].parts.find(part=>part.id==='cover').parentId,null);
  assert.throws(()=>editImportedMesh(project,{id:'machine',nodeId:'assembly',parentId:'cover'}),{code:'INVALID_IMPORTED_MESH'});
  assert.throws(()=>editImportedMesh(project,{id:'machine',nodeId:'cover',parentId:'missing'}),{code:'INVALID_IMPORTED_MESH'});
  const restored=editImportedMesh({...project,models:[edited]},{id:'machine',nodeId:'cover',name:null,visible:true}).model;
  assert.equal(restored.placements[0].name,undefined);assert.equal(restored.placements[0].visible,true);
});

test('selected imported child keeps its authored parent transform, raycasts and edits without rotating assembly',()=>{
  const projection=createMeshProjection(source),host=new THREE.Group();host.add(projection.root);
  try {
    const model=imported();model.pose.positionM=[.5,0,0];model.pose.rotationRad=[0,0,Math.PI/2];projection.place(model,new Map());
    const root=projection.meshNode(),carrier=projection.meshNode('carrier'),cover=projection.meshNode('cover');
    assert.ok(root);near(projection.observedPose('cover').positionM,[.3,.1,0]);
    const rootQuaternion=root.quaternion.clone(),carrierQuaternion=carrier.quaternion.clone();
    model.placements=[{nodeId:'cover',pose:{...identityMeshPose(),rotationRad:[.4,0,0]}}];projection.place(model,new Map());
    assert.equal(root.quaternion.angleTo(rootQuaternion),0);assert.equal(carrier.quaternion.angleTo(carrierQuaternion),0);
    assert.equal(cover.parent,carrier);near(projection.editablePose('cover').rotationRad,[.4,0,0]);
    assert.equal(cover.children[0].raycast,THREE.Mesh.prototype.raycast);
    assert.deepEqual(cover.children[0].userData.modelSelection,{kind:'imported',modelId:'machine',nodeId:'cover'});
    model.placements=[{nodeId:'cover',visible:false}];projection.place(model,new Map());assert.equal(cover.visible,false);
    model.placements=[{nodeId:'cover',visible:true,parentId:null}];projection.place(model,new Map());assert.notEqual(cover.parent,carrier);
    near(projection.editablePose().positionM,[.5,0,0]);
  } finally {projection.dispose();}
});

test('generic parametric mechanics have real editable part hierarchy and follow a mounted body independently of controller',()=>{
  const model=validateParametricModel({id:'bracket',name:'Bracket',mount:{bodyId:'platform'},rotation:[0,0,0,1],scale:[1,1,1],
    parts:[{id:'base',shape:'box',sizeM:[.04,.01,.03],positionM:[0,.01,0]},
      {id:'lid',name:'Lid',parentId:'base',shape:'box',sizeM:[.03,.005,.02],positionM:[0,.02,0]}]});
  const controller=createProjectController(createProject({scene:{schemaVersion:'1',productId:'unrelated-controller'}}));
  controller.apply([{type:'set',field:'models',value:upsertParametricModel(controller.get(),model).models}]);
  const layer=createProjectModelLayer(),host=new THREE.Group();
  try {
    layer.setHost({assemblyRoot:host,product:{id:'unrelated-controller'},status:'ready'});layer.setModels([model]);
    layer.setBodies([{id:'platform',positionM:[.2,.1,0],rotation:[0,0,0,1]}]);
    const base=layer.getObject({modelId:'bracket',partId:'base'}),lid=layer.getObject({modelId:'bracket',partId:'lid'});
    assert.equal(lid.parent,base);host.updateMatrixWorld(true);near(lid.getWorldPosition(new THREE.Vector3()).toArray(),[200,130,0]);
    near(layer.editablePose({modelId:'bracket',partId:'lid'}).positionM,[0,.02,0]);
    const object=layer.getObject({modelId:'bracket'});layer.setBodies([{id:'platform',positionM:[.3,.2,0],rotation:[0,0,0,1]}]);
    assert.equal(layer.getObject({modelId:'bracket'}),object);host.updateMatrixWorld(true);near(lid.getWorldPosition(new THREE.Vector3()).toArray(),[300,230,0]);
    assert.throws(()=>validateParametricModel({...model,parts:model.parts.map(part=>part.id==='base'?{...part,parentId:'lid'}:part)}),{code:'INVALID_PARAMETRIC_MODEL'});
  } finally {layer.dispose();}
});

test('removal describes exact retained physical and electronic references and source resource changes without mutating the project',async()=>{
  const bytes=await readFile(new URL('../web/platform/v3/examples/stackoma-v6/stackoma-v6.aiesp.zip',import.meta.url));
  const {project}=await readProjectZip(new Blob([bytes])),before=structuredClone(project);
  const root=describeMechanicalRemoval(project,{kind:'imported',modelId:'stackoma-v6'},{bindings:STACKOMA_PRODUCT_BINDINGS});
  assert.equal(root.sourcePart,false);assert.equal(root.removesModel,true);assert.equal(root.electronics.length,2);
  assert.ok(root.bodies.some(body=>body.bodyId==='chassis' && body.mounts.some(mount=>mount.target.kind==='controller')));
  assert.ok(root.bodies.some(body=>body.bodyId==='wheel-rf' && body.jointIds.length));
  assert.ok(root.retainedLinks.some(link=>link.a==='primary' && link.b==='chassis'));
  assert.equal(root.removedResources.length,1);assert.equal(root.retainedResources.length,0);
  const part=describeMechanicalRemoval(project,{kind:'imported',modelId:'stackoma-v6',nodeId:'chassis'},{bindings:STACKOMA_PRODUCT_BINDINGS});
  assert.equal(part.sourcePart,true);assert.equal(part.removesModel,false);assert.ok(part.affectedPartIds.includes('core2-unit'));
  assert.ok(!part.affectedPartIds.includes('wheel-rf'),'independent body slots must not be claimed as hidden children');
  assert.equal(part.removedResources.length,0);assert.equal(part.retainedResources.length,1);
  const shared={...project,models:[...project.models,{...project.models[0],id:'copy'}]};
  assert.equal(describeMechanicalRemoval(shared,{kind:'imported',modelId:'stackoma-v6'}).retainedResources.length,1);
  assert.deepEqual(project,before);
});

test('parametric parent removal explains descendants and generic static models can retain a travelled position',()=>{
  const model=validateParametricModel({id:'frame',name:'Frame',positionM:[2.5,.2,0],parts:[
    {id:'base',shape:'box',sizeM:[.1,.02,.1]},
    {id:'cover',shape:'box',sizeM:[.1,.01,.1],parentId:'base'},
    {id:'loose',shape:'sphere',sizeM:[.02,.02,.02]},
  ]});
  assert.deepEqual(model.positionM,[2.5,.2,0]);
  const impact=describeMechanicalRemoval({models:[model],resources:[]},{kind:'parametric',modelId:'frame',partId:'base'});
  assert.deepEqual(impact.affectedPartIds,['base','cover']);assert.equal(impact.removesModel,false);
  assert.equal(describeMechanicalRemoval({models:[model],resources:[]},{kind:'parametric',modelId:'frame'}).removesModel,true);
  assert.throws(()=>validateParametricModel({...model,productId:'board'}),{code:'INVALID_PARAMETRIC_MODEL'});
});
