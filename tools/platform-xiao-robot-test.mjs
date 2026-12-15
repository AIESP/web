import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createDefaultScene,validateScene} from '../web/platform/catalog.js';
import {readXiaoPwm,XIAO_PLUS,xiaoPwmAxes} from '../web/platform/xiao-robot-pwm.js';
import {createProjectController} from '../web/platform/v3/project.js';
import {createProjectStore} from '../web/platform/v3/project-storage.js';
import {createProjectFromStarter} from '../web/platform/v3/project-starters.js';
import {createProjectZip,readProjectZip} from '../web/platform/v3/project-zip.js';
import {resolveProjectTarget} from '../web/platform/v3/project-targets.js';
import {readSerialCommands} from '../web/platform/v3/serial-commands.js';
import {telemetryValues} from '../web/platform/v3/signals.js';
import {inspectFirmwareBuild} from '../web/platform/v3/firmware/build-service.js';
import {editImportedMesh,removeImportedMesh,loadImportedMeshAsset} from '../web/platform/v3/models/imported-mesh.js';
import {kitMountView} from '../web/platform/v3/models/model-preview.js';
import {kitMountOptions,mountKitController,prepareKitRestore} from '../web/platform/v3/models/kit-mounts.js';
import {projectModelProductBindings} from '../web/platform/v3/model-electronics.js';
import {mechanicalDisplayName,mechanicalSearchMatch} from '../web/platform/v3/models/mechanical-model-ui.js';
import {createXiaoMotionPreview} from '../web/platform/v3/examples/seeed-xiao-robot-kit/motion.js';

const root=new URL('../web/platform/',import.meta.url),kit='seeed-xiao-robot-kit';
const json=async name=>JSON.parse(await readFile(new URL(name,root)));
const catalog=Object.fromEntries(await Promise.all(['products','accessories','firmwares'].map(async name=>[
  name,(await json('catalog/'+name+'.json')).items,
])));
const board=catalog.products.find(item=>item.id===XIAO_PLUS);
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const fetchImpl=async url=>{
  assert.match(url.searchParams.get('v'),/^[0-9a-f]{64}$/);
  return new Response(await readFile(url));
};
const store=createProjectStore({name:crypto.randomUUID()});
const starter={starter:kit,name:'Replacement test'};
const deps={catalog,store,fetchImpl,validateScene:scene=>validateScene(scene,catalog)};
const {project}=await createProjectFromStarter(starter,deps);
const {scene}=project;

test('bare XIAO Plus owns its board CAD only, U3 is an empty carrier seat, each kit part has source provenance',async()=>{
  const boardModel=await json('assets/'+XIAO_PLUS+'/model.json');
  const cad=await json('assets/'+kit+'/assembly.json');
  assert.equal(board.runtime.board,XIAO_PLUS);
  assert.ok(!board.display);
  assert.equal(boardModel.parts.length,25);
  assert.ok(boardModel.parts.every(part=>part.sourceNode.startsWith('1.8.')));
  assert.ok(boardModel.connectorAnchors.every(anchor=>anchor.allowConnections===false));
  assert.equal(xiaoPwmAxes(createDefaultScene(catalog,XIAO_PLUS)),null);
  const model=project.models[0],resource=project.resources.find(item=>item.id===model.assetId);
  assert.equal(model.id,kit);assert.equal(resource.sha256,cad.sha256);
  const glb=await loadImportedMeshAsset({model,resource,store});
  assert.equal(glb.instances.length,33);assert.equal(glb.statistics.triangles,cad.triangles);
  const seat=model.nodes.find(node=>node.id==='xiao-slot');
  assert.equal(seat.mesh,false);assert.equal(seat.parentId,'carrier');
  assert.ok(model.nodes.every(node=>cad.nodes[node.id]));
  assert.deepEqual(projectModelProductBindings(project),[{modelId:kit,...cad.binding}]);
  for(const item of scene.accessories)assert.ok(cad.nodes[item.parameters.nodeId]);
  assert.equal(sha(await readFile(new URL('assets/'+kit+'/robot.glb.gz',root))),cad.gzipSha256);
});

test('socket inspection follows the edited chassis without a mounted board or a scene transform',()=>{
  const model=project.models[0],parent=new THREE.Group(),node=new THREE.Group();
  parent.scale.setScalar(1000);parent.add(node);
  parent.rotation.set(.02,.6,.01);parent.position.set(-45,0,100);
  node.position.set(0,.073,-.004);
  const preset={...model.bindingPresets[0],positionM:[.004,.003,.002]};
  parent.updateMatrix();
  const before=parent.matrix.clone();
  const view=kitMountView(node,preset);
  const target=new THREE.Vector3(...view.targetMm),eye=new THREE.Vector3(...view.eyeMm);
  assert.ok(target.distanceTo(node.localToWorld(new THREE.Vector3(...preset.positionM)))<1e-6);
  assert.ok(Math.abs(eye.distanceTo(target)-78)<.001);
  const local=node.worldToLocal(eye.clone()).sub(new THREE.Vector3(...preset.positionM));
  assert.ok(local.y>0&&local.z<0);
  assert.deepEqual(parent.matrix,before);
  assert.equal(node.children.length,0);
});

test('kit names follow the UI language without renaming authored nodes',()=>{
  const selection={modelId:kit};
  for(const {nodeId:id,name} of project.models[0].placements){
    const row={id,name,selection};
    assert.equal(mechanicalDisplayName(row,'zh-CN'),name);
    assert.doesNotMatch(mechanicalDisplayName(row,'en'),/\p{Script=Han}/u);
  }
  const wheel={id:'wheel-left',name:'左轮轮毂',selection};
  assert.ok(mechanicalSearchMatch(wheel,'left hub','en'));
  assert.equal(mechanicalDisplayName({...wheel,name:'试验轮'},'en'),'试验轮');
  assert.equal(mechanicalDisplayName({...wheel,selection:{modelId:'custom'}},'en'),wheel.name);
});

test('self-test originated from the editable ESP-IDF source and ships with a complete flash build',async()=>{
  assert.equal(project.files['main/main.c'],await readFile(new URL('v3/examples/'+kit+'/main.c',root),'utf8'));
  const status=await inspectFirmwareBuild(project,board);
  assert.equal(status.buildState,'current');assert.equal(status.selected,'build');
  assert.equal(project.build.lastBuild.paths.length,4);
  const commands=readSerialCommands(project.workspace,resolveProjectTarget(project,'primary'));
  assert.deepEqual(commands.map(command=>command.data),['T','R','L','F','B','U','D','S']);
  assert.ok(commands.every(command=>command.port==='uart0'));
});

test('edit a part, unmount U3, save ZIP, reattach and exchange the body without overwriting the board or firmware',async()=>{
  const controller=createProjectController(project),apply=next=>controller.apply(next.operations,{expected:controller.getContext()});
  apply(editImportedMesh(controller.get(),{id:kit,nodeId:'wheel-left',name:'Prototype W2'}));
  const mount={modelId:kit,nodeId:'xiao-slot'};
  apply(mountKitController(controller.get(),{...mount,controllerId:null}));
  const detached=controller.get();
  assert.equal(projectModelProductBindings(detached).length,0);
  assert.equal(kitMountOptions(detached).seats[0].candidates[0].productId,XIAO_PLUS);
  assert.throws(()=>mountKitController(detached,{...mount,controllerId:'absent'}),{code:'MODEL_BINDING_CONFLICT'});
  const zipped=await createProjectZip(detached,{getAsset:store.getAsset});
  const {project:copy,assets}=await readProjectZip(zipped,{validateScene:deps.validateScene});
  assert.equal(assets.length,5);
  assert.equal(copy.models[0].placements.find(row=>row.nodeId==='wheel-left').name,'Prototype W2');
  assert.deepEqual(copy.models[0].bindingPresets,project.models[0].bindingPresets);
  assert.equal(projectModelProductBindings(copy).length,0);
  apply(mountKitController(copy,{...mount,controllerId:'primary'}));
  assert.deepEqual(projectModelProductBindings(controller.get()),projectModelProductBindings(project));
  apply(removeImportedMesh(controller.get(),kit));
  const bare=controller.get();
  assert.equal(bare.models.length,0);assert.equal(bare.resources.length,4);
  assert.deepEqual(bare.scene,scene);assert.deepEqual(bare.files,project.files);
  assert.equal(kitMountOptions(bare).available[0].id,kit);
  apply(await prepareKitRestore({project:bare,id:kit,store,fetchImpl}));
  const restored=controller.get();
  assert.deepEqual(restored.models,project.models);assert.deepEqual(restored.scene,scene);
  assert.deepEqual(restored.build,project.build);assert.deepEqual(restored.resources,project.resources);
  await assert.rejects(prepareKitRestore({project:restored,id:kit,store,fetchImpl}),{code:'MODEL_MESH_NOT_FOUND'});
  const mounted=await readProjectZip(await createProjectZip(restored,{getAsset:store.getAsset}));
  assert.deepEqual(projectModelProductBindings(mounted.project),projectModelProductBindings(project));
});

test('stale or unavailable model inputs never create a partial project',async()=>{
  for(const name of ['assembly.json','robot.glb.gz','self-test.aiesp.zip']){
    const temporary=createProjectStore({name:crypto.randomUUID()});
    await assert.rejects(createProjectFromStarter(starter,{...deps,store:temporary,fetchImpl:async url=>
      url.pathname.endsWith(name)?new Response('unavailable',{status:503}):fetchImpl(url)}),{code:'EXAMPLE_UNAVAILABLE'});
    assert.equal((await temporary.list()).length,0);
  }
  await assert.rejects(createProjectFromStarter(starter,{...deps,fetchImpl:async url=>{
    const bytes=await readFile(url);if(url.pathname.endsWith('assembly.json'))bytes[0]^=1;
    return new Response(bytes);
  }}),{code:'INVALID_EXAMPLE'});
});

const routed=[[2,20000,26214],[3,20000,0],[11,20000,0],[12,20000,0],[42,50,5636],[8,50,4194]];
const sample=(routes=routed,cycle=240000000)=>({type:'xiao-plus-ledc',clockHz:240000000,version:1,cycle,routes});
test('observe actual LEDC commands only, and distinguish open motor inputs, missing carrier, blocked drive and bad servo clocks',()=>{
  const snapshot=readXiaoPwm(sample(),scene);
  assert.deepEqual(snapshot.motors.map(motor=>motor.signedDuty),[.4,0]);
  assert.ok(Math.abs(snapshot.servos[0].pulseWidthUs-1720)<1&&snapshot.servos[1].targetDegrees<0);
  assert.equal(snapshot.motorOutput.feedback,false);
  const rows=telemetryValues(snapshot,'en');
  assert.equal(rows.length,6);assert.ok(rows.every(row=>row.group==='pwm'&&row.timeS===1));
  assert.ok(rows.every(row=>!row.id.includes('rpm')&&!row.name.includes('Feedback')));
  const open=readXiaoPwm(sample(routed.filter(([pin])=>pin!==3)),scene);
  assert.deepEqual(open.motors.map(item=>item.id),['M2']);
  const unplug=id=>({...scene,accessories:scene.accessories.filter(item=>item.id!==id)});
  assert.equal(readXiaoPwm(sample(),unplug('robot-board')),null);
  assert.deepEqual(readXiaoPwm(sample(),unplug('motor-left')).motors.map(item=>item.id),['M1']);
  assert.equal(readXiaoPwm(sample(),unplug('servo-left')).servos.length,1);
  assert.equal(readXiaoPwm(sample([...routed,routed[0]]),scene),null);
  for(const [pin,hz,duty] of [[3,20000,100],[3,5000,0],[42,100,4000],[42,50,50]]){
    const state=readXiaoPwm(sample(routed.map(r=>r[0]===pin?[pin,hz,duty]:r)),scene);
    assert.equal(pin===3?state.motors.length:state.servos.length,1);
  }
});

test('unloaded wheel motion uses guest time, does not rotate an idle sibling, and releases its own rotation on disconnect',()=>{
  const groups=new Map(project.models[0].nodes.map(node=>[node.id,new THREE.Group()]));
  const motion=createXiaoMotionPreview({binding:{modelId:kit,nodeId:'xiao-slot'},models:{getMeshNode:({nodeId})=>groups.get(nodeId)}});
  motion.connect(scene);
  motion.update(readXiaoPwm(sample(),scene));
  motion.update(readXiaoPwm(sample(routed,264000000),scene));
  const wheel=groups.get('wheel-right'),neutral=new THREE.Quaternion();
  assert.ok(wheel.quaternion.angleTo(neutral)>.5);
  assert.ok(groups.get('shoulder-left').quaternion.angleTo(neutral)>.2);
  assert.ok(groups.get('wheel-left').quaternion.equals(neutral));
  const prior=wheel.quaternion.clone();
  motion.update(readXiaoPwm(sample(routed,264000000),scene));
  assert.ok(wheel.quaternion.equals(prior));
  motion.clear();
  assert.ok(wheel.quaternion.equals(neutral)&&groups.get('shoulder-left').quaternion.equals(neutral));
});

test('前腿改成黄色 changes only four structural meshes in one revision and survives ZIP round-trip',async()=>{
  const target=['leg-right','foot-right','leg-left','foot-left'];
  const controller=createProjectController(project);
  const original=controller.get(),before=original.models[0];
  const edit=(ids,color)=>editImportedMesh(controller.get(),{id:kit,nodeIds:ids,color});
  assert.deepEqual(new Set(before.placements.filter(p=>p.name.includes('前腿')).map(p=>p.nodeId)),new Set(target));
  for(const keys of [[],[...target,'missing'],[...target,'xiao-slot'],[...target,target[0]]]){
    assert.throws(()=>edit(keys,'#FFFF00'));
    assert.deepEqual(controller.get(),original);
  }
  const change=edit(target,'#FFFF00');
  assert.equal(change.operations.length,1);
  controller.apply(change.operations);
  const saved=controller.get();
  assert.equal(saved.revision,original.revision+1);
  const expected=structuredClone(before);
  for(const placement of expected.placements)if(target.includes(placement.nodeId))placement.color='#ffff00';
  assert.deepEqual(saved.models[0],expected);
  assert.deepEqual(saved.scene,original.scene);
  assert.deepEqual(saved.files,original.files);
  const zip=await createProjectZip(saved,{getAsset:store.getAsset});
  const {project:reopened}=await readProjectZip(zip,{validateScene:deps.validateScene});
  assert.deepEqual(reopened.models,[expected]);
  controller.apply(edit(target,null).operations);
  assert.deepEqual(controller.get().models,original.models);
});
