import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {applyProjectChanges,createProject,createProjectController,validateProject} from '../web/platform/v3/project.js';
import {applyProjectTargetChanges,projectTargetStorageIdentity} from '../web/platform/v3/project-targets.js';
import {createProjectStore} from '../web/platform/v3/project-storage.js';
import {createProjectZip,readProjectZip} from '../web/platform/v3/project-zip.js';
import {projectModelProductBindings,detachModelProductBindings,upsertModelProductBinding,validateModelProductBindingReferences} from '../web/platform/v3/model-electronics.js';
import {validateImportedMeshModel,identityMeshPose} from '../web/platform/v3/models/imported-mesh-schema.js';
import {STACKOMA_PRODUCT_BINDINGS,STACKOMA_V6_ASSEMBLY_SHA} from '../web/platform/v3/examples/stackoma-v6/products.js';

const source = {format:'glb2',name:'machine.glb',axis:'y-up',unit:'m'};
const asset = {id:'mesh-asset',type:'model-mesh',storage:'local',mime:'model/gltf-binary',sha256:'a'.repeat(64),bytes:28};
function model(id='machine') {
  return {kind:'imported-mesh',id,name:'Mechanical assembly',assetId:asset.id,pose:identityMeshPose(),source,
    nodes:[{id:'frame',name:'Frame',mesh:false},{id:'board-a',name:'Board A',parentId:'frame',mesh:true},
      {id:'screen-a',name:'Screen A',parentId:'board-a',mesh:true},{id:'board-b',name:'Board B',parentId:'frame',mesh:true},
      {id:'screen-b',name:'Screen B',parentId:'board-b',mesh:true}],placements:[]};
}
const bindingA = {controllerId:'primary',productId:'controller-a',nodeId:'board-a',replaceNodes:['screen-a'],positionM:[0,0.01,0],rotationRad:[0,0,0]};
const bindingB = {controllerId:'secondary',productId:'controller-b',nodeId:'board-b',replaceNodes:['screen-b'],positionM:[0,-0.01,0],rotationRad:[Math.PI/2,0,0]};
function project() {
  const controller=createProjectController(createProject({projectId:'model-electronics-fixture',scene:{schemaVersion:'1',productId:'controller-a'},
    models:[model()],resources:[asset],files:{'src/main.cpp':'primary firmware'},build:{},system:{},workspace:{selectedModel:'machine'}}));
  controller.applyTargets([{type:'add',target:{id:'secondary',name:'Controller B',scene:{schemaVersion:'1',productId:'controller-b'},system:{}},
    firmware:{files:{'src/main.cpp':'secondary firmware'},build:{configuration:'kept'}}}]);
  return controller.get();
}
async function stackoma() {
  const bytes=await readFile(new URL('../web/platform/v3/examples/stackoma-v6/stackoma-v6.aiesp.zip',import.meta.url));
  return readProjectZip(new Blob([bytes]));
}

test('model product bindings are optional, normalized, editable and unrelated to imported node names',()=>{
  const before=project();
  assert.deepEqual(projectModelProductBindings(before),[]);
  const result=upsertModelProductBinding(before,{modelId:'machine',binding:{controllerId:'primary',productId:'controller-a',nodeId:'board-a'}});
  assert.deepEqual(result.bindings,[{controllerId:'primary',productId:'controller-a',nodeId:'board-a',replaceNodes:[],positionM:[0,0,0],rotationRad:[0,0,0]}]);
  const after=applyProjectChanges(before,result.operations).project;
  assert.deepEqual(projectModelProductBindings(after),result.bindings.map(binding=>({modelId:'machine',...binding})));
  const edited=upsertModelProductBinding(after,{modelId:'machine',binding:bindingA});
  assert.equal(edited.bindings.length,1);assert.deepEqual(edited.bindings[0].positionM,[0,0.01,0]);
  assert.equal(before.models[0].productBindings,undefined);
  assert.deepEqual(before.models[0].nodes,edited.model.nodes);
});

test('schema refuses unknown fields, unknown source nodes, duplicate controllers/ownership and unsafe poses',()=>{
  for (const bindings of [
    [{...bindingA,unexpected:true}],
    [{...bindingA,nodeId:'missing'}],
    [{...bindingA,replaceNodes:['missing']}],
    [{...bindingA,replaceNodes:['screen-a','screen-a']}],
    [bindingA,{...bindingB,controllerId:'primary'}],
    [bindingA,{...bindingB,nodeId:'screen-a'}],
    [{...bindingA,positionM:[Infinity,0,0]}],
    [{...bindingA,rotationRad:[0,10,0]}],
    Array.from({length:65},()=>bindingA),
  ]) assert.throws(()=>validateImportedMeshModel({...model(),productBindings:bindings}),{code:'INVALID_IMPORTED_MESH'});
  const sameFrame = validateImportedMeshModel({...model(),productBindings:[{...bindingA,replaceNodes:['board-a','screen-a']}]});
  assert.equal(sameFrame.productBindings[0].replaceNodes.length,2);
});

test('explicit bindings require an existing controller with its actual product and one physical placement per controller',()=>{
  const p=project();
  assert.throws(()=>upsertModelProductBinding(p,{modelId:'machine',binding:{...bindingA,controllerId:'missing'}}),{code:'MODEL_BINDING_CONTROLLER_MISSING'});
  assert.throws(()=>upsertModelProductBinding(p,{modelId:'machine',binding:{...bindingA,productId:'different'}}),{code:'MODEL_BINDING_PRODUCT_MISMATCH'});
  const assigned=applyProjectChanges(p,upsertModelProductBinding(p,{modelId:'machine',binding:bindingA}).operations).project;
  const duplicated={...assigned,models:[...assigned.models,model('second-model')]};
  assert.throws(()=>upsertModelProductBinding(duplicated,{modelId:'second-model',binding:bindingA}),{code:'MODEL_BINDING_CONFLICT'});
  duplicated.models[1].productBindings=[bindingA];
  assert.throws(()=>validateProject(duplicated),{code:'MODEL_BINDING_CONFLICT'});
  assert.throws(()=>upsertModelProductBinding(p,{modelId:'missing',binding:bindingA}),{code:'MODEL_MESH_NOT_FOUND'});
});

test('legacy Stackoma fallback requires its exact released GLB hash and explicit empty bindings disable it',async()=>{
  const {project:p}=await stackoma(),before=structuredClone(p);
  const actual=projectModelProductBindings(p);
  assert.deepEqual(actual,STACKOMA_PRODUCT_BINDINGS.map(binding=>({modelId:binding.modelId,...Object.fromEntries(Object.entries(binding).filter(([key])=>key!=='modelId'))})));
  assert.deepEqual(p,before);
  p.name='Unrelated title';p.models[0].id='renamed-mechanics';
  assert.deepEqual(projectModelProductBindings(p).map(binding=>binding.modelId),['renamed-mechanics','renamed-mechanics']);
  p.models[0].productBindings=[];
  assert.deepEqual(projectModelProductBindings(p),[]);
  delete p.models[0].productBindings;
  p.resources.find(resource=>resource.sha256===STACKOMA_V6_ASSEMBLY_SHA).sha256='b'.repeat(64);
  assert.deepEqual(projectModelProductBindings(p),[]);
});

test('old drifted Stackoma controller scenes stay readable for repair while explicit stale bindings are rejected',async()=>{
  const {project:p}=await stackoma();
  p.scene.productId='cloudzao-ink4-plus';
  assert.doesNotThrow(()=>validateProject(p));
  assert.equal(projectModelProductBindings(p).find(binding=>binding.controllerId==='primary').productId,'m5stack-k151');
  p.models[0].productBindings=projectModelProductBindings(p).map(({modelId:_,...binding})=>binding);
  assert.throws(()=>validateProject(p),{code:'MODEL_BINDING_PRODUCT_MISMATCH'});
});

test('detaching one Stackoma controller materializes the other binding and never loses mechanical geometry or source bytes',async()=>{
  const {project:p}=await stackoma(),before=structuredClone(p),result=detachModelProductBindings(p,'chassis',{hideSource:true});
  assert.equal(result.detached.length,1);assert.equal(result.detached[0].controllerId,'chassis');
  const changed=result.models.find(model=>model.id==='stackoma-v6');
  assert.deepEqual(changed.productBindings,STACKOMA_PRODUCT_BINDINGS.filter(binding=>binding.controllerId==='primary').map(({modelId:_,...binding})=>binding));
  assert.equal(changed.placements.find(placement=>placement.nodeId==='core2-unit').visible,false);
  assert.equal(changed.placements.find(placement=>placement.nodeId==='core2-display').visible,false);
  assert.deepEqual(changed.nodes,before.models[0].nodes);
  assert.equal(changed.assetId,before.models[0].assetId);assert.deepEqual(changed.source,before.models[0].source);
  assert.deepEqual(p,before);assert.deepEqual(result.operations[0].field,'models');
  assert.deepEqual(projectModelProductBindings({...p,models:result.models}).map(binding=>binding.controllerId),['primary']);
  const noOp=detachModelProductBindings(p,'unrelated');
  assert.deepEqual(noOp.operations,[]);assert.deepEqual(noOp.detached,[]);
});

test('detaching preserves existing per-part edits and only changes requested binding source visibility',()=>{
  const p=project();p.models[0].productBindings=[bindingA,bindingB];
  p.models[0].placements=[{nodeId:'board-b',name:'Custom carrier',parentId:null,pose:{...identityMeshPose(),positionM:[0.2,0.3,0.4]},mount:{bodyId:'platform'}}];
  const result=detachModelProductBindings(p,'secondary',{hideSource:true}),changed=result.models[0];
  assert.deepEqual(changed.placements[0],{...p.models[0].placements[0],visible:false});
  assert.deepEqual(changed.productBindings,[bindingA]);
  const visible=detachModelProductBindings(p,'secondary');
  assert.deepEqual(visible.models[0].placements,p.models[0].placements);
  assert.deepEqual(p.models[0].productBindings,[bindingA,bindingB]);
});

test('controller removal/replacement rejects live bindings and succeeds with one atomic detached draft',()=>{
  const p=project();p.models[0].productBindings=[bindingA,bindingB];
  const before=structuredClone(p),primaryMedia=projectTargetStorageIdentity(p,'primary'),secondaryMedia=projectTargetStorageIdentity(p,'secondary');
  assert.throws(()=>applyProjectTargetChanges(p,[{type:'remove',targetId:'secondary'}]),{code:'MODEL_BINDING_CONTROLLER_MISSING'});
  assert.throws(()=>applyProjectTargetChanges(p,[{type:'configure',targetId:'secondary',scene:{schemaVersion:'1',productId:'different'}}]),{code:'MODEL_BINDING_PRODUCT_MISMATCH'});
  const detached=detachModelProductBindings(p,'secondary',{hideSource:true});
  const collection=structuredClone(p.controllers);collection.targets=collection.targets.filter(target=>target.id!=='secondary');collection.links=[];
  const after=applyProjectChanges(p,[...detached.operations,{type:'set',field:'controllers',value:collection}]).project;
  assert.equal(after.controllers.targets.length,1);
  assert.equal(after.files['firmware/secondary/src/main.cpp'],'secondary firmware');
  assert.deepEqual(after.resources,p.resources);
  assert.equal(after.controllers.firmwareScopes.find(scope=>scope.id==='secondary').build.configuration,'kept');
  assert.equal(projectTargetStorageIdentity(after,'primary'),primaryMedia);
  assert.equal(secondaryMedia,p.projectId+'/controller/secondary');
  assert.deepEqual(after.models[0].nodes,p.models[0].nodes);assert.deepEqual(p,before);
  const removedLast=upsertModelProductBinding(after,{modelId:'machine',binding:null,controllerId:'primary'});
  assert.deepEqual(removedLast.bindings,[]);
  assert.deepEqual(projectModelProductBindings({...after,models:removedLast.models}),[]);
});

test('editable bindings and explicit detach survive checked ZIP restore without touching original mesh bytes',async()=>{
  const archive=await stackoma(),store=createProjectStore({name:'model-bindings-original'}),restored=createProjectStore({name:'model-bindings-restored'});
  try {
    await store.importArchive(archive.project,archive.assets);
    const controller=createProjectController(archive.project),before=controller.get();
    controller.apply(detachModelProductBindings(before,'chassis',{hideSource:true}).operations);
    const packaged=await readProjectZip(await createProjectZip(controller.get(),{getAsset:store.getAsset}));
    await restored.importArchive(packaged.project,packaged.assets);
    const after=await restored.load(before.projectId),resource=after.resources.find(resource=>resource.sha256===STACKOMA_V6_ASSEMBLY_SHA);
    assert.deepEqual(projectModelProductBindings(after).map(binding=>binding.controllerId),['primary']);
    assert.equal(after.models[0].placements.find(placement=>placement.nodeId==='core2-unit').visible,false);
    assert.deepEqual(await restored.getAsset(resource.sha256),await store.getAsset(resource.sha256));
    assert.deepEqual(after.files,before.files);
    assert.deepEqual(after.controllers.firmwareScopes,before.controllers.firmwareScopes);
    assert.deepEqual(after.controllers.links,before.controllers.links);
    assert.equal(after.controllers.generation,before.controllers.generation);
    assert.deepEqual(after.controllers.targets.map(target=>[target.id,target.epoch]),before.controllers.targets.map(target=>[target.id,target.epoch]));
    assert.equal(after.controllers.targets[0].revision,before.controllers.targets[0].revision+1);
    assert.doesNotThrow(()=>validateModelProductBindingReferences(after));
  } finally {store.close();restored.close();}
});
