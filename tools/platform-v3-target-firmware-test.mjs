import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createDefaultScene,validateScene} from '../web/platform/catalog.js';
import {createWorkbenchServices} from '../web/platform/v3/workbench-services.js';
import {requestsStackomaLap,workbenchEntry} from '../web/platform/stackoma-lap-entry.js';
import {createProjectStore,hashProjectBytes} from '../web/platform/v3/project-storage.js';
import {controllerIdentity,projectPlantBodies} from '../web/platform/v3/controller-identity.js';
import {readProjectZip} from '../web/platform/v3/project-zip.js';
import {applyProjectTargetChanges} from '../web/platform/v3/project-targets.js';

const clone=value=>structuredClone(value);
const catalog={products:[
  {id:'board-a',name:'Controller A',manufacturer:'Tests',chip:'esp32s3',controls:[],interfaces:[],runtime:{board:'stackchan',status:'partial',flashMb:16}},
  {id:'board-b',name:'Controller B',manufacturer:'Tests',chip:'esp32',controls:[],interfaces:[],runtime:{board:'core2',status:'partial',flashMb:16}},
],accessories:[],firmwares:[]};
let sequence=0;
function guest(id,testCatalog=catalog){
  let state={scene:createDefaultScene(testCatalog,id),status:'configured',stats:{time:0},serialByPort:{uart0:'',uart1:'',usb:''},firmware:null};
  const listeners=new Set(),calls=[];
  function publish(){for(const listener of listeners)listener({type:'state',state:clone(state)});return clone(state);}
  return {calls,failLoad:null,
    observe:async()=>clone(state),capabilities:async()=>({}),subscribe(listener){listeners.add(listener);return()=>listeners.delete(listener);},
    async configureProject(scene,namespace){calls.push('configure');state={...state,scene:clone(scene),namespace,status:'configured',firmware:null};return publish();},
    async loadFirmware(source){calls.push('load');if(this.failLoad)throw this.failLoad;const sha256=source.sha256??await hashProjectBytes(await (source.file??source.files[0]).arrayBuffer());state={...state,status:'ready',firmware:{artifacts:[{kind:'app',sha256,bytes:3}]}};return publish();},
    async start(){calls.push('start');state={...state,status:'running',stats:{time:state.stats.time+1}};return publish();},
    async pause(){calls.push('pause');state={...state,status:'paused'};return publish();},
    async reset(){calls.push('reset');state={...state,status:'running',stats:{time:0}};return publish();},
    async resetPaused(){calls.push('resetPaused');state={...state,status:'paused',stats:{time:0}};return publish();},
    async dispose(){calls.push('dispose');listeners.clear();},
    async cancelPendingLoad(){return clone(state);},
  };
}
async function fixture(t,options={}){
  const primary=guest('board-a'),peers=[];
  const services=await createWorkbenchServices({api:primary,catalog,getScene:()=>createDefaultScene(catalog,'board-a'),
    store:createProjectStore({name:`target-firmware-${++sequence}`,indexedDB:null}),storage:null,pageUrl:'https://example.com/web/platform/?workbench=3',
    createTargetRuntime:()=>{const peer=guest('board-b');peers.push(peer);return peer;},replacePageUrl:()=>{},...options});
  t.after(()=>services.dispose());
  await services.project.addTarget({id:'chassis',name:'Controller B',productId:'board-b',firmware:'separate'});
  return {services,primary,peer:peers[0],peers};
}
const binary=(name,bytes)=>new File([new Uint8Array(bytes)],name);

test('staging two binary sources preserves both workers and keeps target assets and boot modes independent',async t=>{
  const {services,primary,peer,peers}=await fixture(t);
  await primary.start();await peer.start();
  const beforePrimary=await primary.observe(),beforePeer=await peer.observe(),calls=[primary.calls.length,peer.calls.length];
  await services.project.importTargetFirmware('primary',{file:binary('a.bin',[1,2,3]),bootMode:'app-direct'});
  await services.project.importTargetFirmware('chassis',{file:binary('b.bin',[9,8,7]),bootMode:'rom'});
  assert.deepEqual(await primary.observe(),beforePrimary);assert.deepEqual(await peer.observe(),beforePeer);
  assert.deepEqual([primary.calls.length,peer.calls.length],calls);assert.equal(peers.length,1);
  const a=services.project.controller.getTarget('primary'),b=services.project.controller.getTarget('chassis');
  assert.equal(a.build.imported.bootMode,'app-direct');assert.equal(b.build.imported.bootMode,'rom');
  assert.notEqual(a.build.imported.fingerprint,b.build.imported.fingerprint);
  assert.ok(a.resources.every(resource=>resource.firmwareTargetId===undefined||resource.firmwareTargetId==='primary'));
  assert.ok(b.resources.every(resource=>resource.firmwareScopeId==='chassis'));
  await services.execute('firmware_load',{source:'project',controllerId:'chassis'});
  assert.deepEqual(await primary.observe(),beforePrimary);assert.equal((await peer.observe()).status,'ready');
  assert.equal(peers.length,1);
});

test('the target panel and timeline obey the same drive lock as registered commands without replacing guests',async t=>{
  const {services,primary,peer,peers}=await fixture(t);
  const lap={activeStage:null};
  services.setWorkbench({playground:{lap}});
  for(const controllerId of ['primary','chassis']){
    await services.project.importTargetFirmware(controllerId,binary(controllerId+'.bin',[1,2,3]));
    await services.project.loadTargetFirmware({source:'project',controllerId});
  }
  await services.execute('run_start');
  const before=[...primary.calls,...peer.calls],context=services.project.controller.getContext();
  lap.activeStage='driving';
  assert.equal(services.activeLapStage,'driving');
  for(const controllerId of ['primary','chassis']){
    await assert.rejects(services.project.loadTargetFirmware({source:'project',controllerId}),{code:'LAP_IN_PROGRESS'});
    await assert.rejects(services.execute('firmware_load',{source:'project',controllerId}),{code:'LAP_IN_PROGRESS'});
    await assert.rejects(services.execute('run_pause',{controllerId}),{code:'LAP_IN_PROGRESS'});
  }
  for(const name of ['timeline_record','timeline_replay','run_restart']){
    await assert.rejects(services.execute(name),{code:'LAP_IN_PROGRESS'});
  }
  assert.deepEqual([...primary.calls,...peer.calls],before);
  assert.deepEqual(services.project.controller.getContext(),context);
  await services.execute('run_pause');
  for(const api of [primary,peer])assert.equal((await api.observe()).status,'paused');
  lap.activeStage='paused';
  await services.execute('run_start');
  for(const api of [primary,peer])assert.equal((await api.observe()).status,'running');
  lap.activeStage=null;
  await services.project.loadTargetFirmware({source:'project',controllerId:'chassis'});
  assert.equal((await peer.observe()).status,'ready');
  assert.equal((await primary.observe()).status,'running');
  assert((await services.execute('timeline_record')).recording);
  assert(!(await services.execute('timeline_stop')).recording);
  assert.equal(services.runtimes.get('primary'),primary);
  assert.equal(services.runtimes.get('chassis'),peer);
  assert.equal(peers.length,1);
});

test('target run, pause and reset never change the other clock, worker, firmware or target epoch',async t=>{
  const {services,primary,peer,peers}=await fixture(t);
  await services.project.importTargetFirmware('primary',binary('a.bin',[1,2,3]));
  await services.project.importTargetFirmware('chassis',binary('b.bin',[9,8,7]));
  await services.execute('firmware_load',{source:'project',controllerId:'primary'});
  await services.execute('firmware_load',{source:'project',controllerId:'chassis'});
  const before=await primary.observe();
  await services.execute('run_start',{controllerId:'chassis'});
  assert.equal((await peer.observe()).status,'running');assert.deepEqual(await primary.observe(),before);
  await services.project.addTarget({id:'third',name:'Unloaded controller C',productId:'board-b',firmware:'separate'});
  assert.equal(peers.length,2);assert.equal(services.runtimes.get('chassis'),peer);assert.equal((await peer.observe()).status,'running');
  await services.project.removeTarget('third');
  const context=services.project.controller.getTargetContext('primary');
  await services.execute('run_pause',{controllerId:'chassis'});assert.equal((await peer.observe()).status,'paused');
  await services.execute('run_restart',{controllerId:'chassis',paused:true,rtcEpochMs:1000});
  assert.deepEqual(await primary.observe(),before);assert.deepEqual(services.project.controller.getTargetContext('primary'),context);
  assert.equal(peers.length,2);assert.equal(services.runtimes.get('chassis'),peer);
  await services.execute('run_start');assert.equal((await primary.observe()).status,'running');assert.equal((await peer.observe()).status,'running');
  await assert.rejects(services.execute('run_start',{controllerId:'missing'}),{code:'UNKNOWN_CONTROLLER'});
});

test('selecting a project controller aligns system tools without replacing a worker, source, media or configuration',async t=>{
  const {services,primary,peer,peers}=await fixture(t);
  await services.project.importTargetFirmware('primary',binary('a.bin',[1,2,3]));
  await services.project.importTargetFirmware('chassis',binary('b.bin',[9,8,7]));
  await services.execute('firmware_load',{source:'project',controllerId:'primary'});
  await services.execute('firmware_load',{source:'project',controllerId:'chassis'});
  await services.execute('run_start');
  const project=services.project.controller.get(),before=[await primary.observe(),await peer.observe()],calls=[primary.calls.length,peer.calls.length];
  const selected=await services.execute('controller_select',{controllerId:'chassis'});
  assert.deepEqual(selected,{controllerId:'chassis',productId:'board-b',name:'Controller B'});
  assert.equal(services.system.targetId(),'chassis');
  await services.execute('controller_select',{controllerId:'primary',focus:false});
  assert.equal(services.system.targetId(),'primary');
  await assert.rejects(services.execute('controller_select',{productId:'board-b'}),{code:'PROJECT_CONTROLLER_REQUIRED'});
  await assert.rejects(services.execute('controller_select',{controllerId:'missing'}),{code:'PROJECT_TARGET_NOT_FOUND'});
  assert.deepEqual(services.project.controller.get(),project);assert.deepEqual([await primary.observe(),await peer.observe()],before);
  assert.deepEqual([primary.calls.length,peer.calls.length],calls);assert.equal(peers.length,1);assert.equal(services.runtimes.get('chassis'),peer);
});

test('actual hardware labels expose a stale project alias instead of disguising an unrelated controller',async t=>{
  const {services}=await fixture(t);
  services.project.controller.applyTargets([{type:'configure',targetId:'primary',name:'The previous controller'}]);
  const target=services.project.controller.getTarget('primary'),identity=controllerIdentity(target,id=>catalog.products.find(product=>product.id===id));
  assert.equal(identity.name,'Controller A');assert.equal(identity.alias,'The previous controller');assert.equal(identity.productId,'board-a');
  assert.equal((await services.execute('controller_list')).find(target=>target.id==='primary').productName,'Controller A');
});

test('selected controller context, knowledge and model metadata agree while legacy run_read still reads the primary',async t=>{
  const scopedCatalog={...catalog,products:catalog.products.map((product,index)=>({...product,
    dimensions:index?{unit:'mm',width:54,height:54,depth:16}:{unit:'mm',width:70,height:100,depth:40},knowledgeUrl:`./knowledge/${product.id}.json`}))};
  const fetched=[];
  const {services}=await fixture(t,{catalog:scopedCatalog,browserFetch:async url=>{fetched.push(String(url));return new Response(JSON.stringify({summary:'Scoped facts',facts:[],sources:[]}));}});
  services.setWorkbench({modelPresentation:()=>({productId:'board-a',status:'ready',catalogDimensionsMm:[70,100,40],anchors:[{id:'primary-top'}]})});
  await services.project.importTargetFirmware('primary',binary('head.bin',[1,2,3]));
  await services.project.importTargetFirmware('chassis',binary('chassis.bin',[9,8,7]));
  await services.execute('firmware_load',{controllerId:'primary',source:'project'});await services.execute('firmware_load',{controllerId:'chassis',source:'project'});
  services.project.selectController('chassis',{focus:false});
  const selected=services.project.getControllerContext();
  assert.equal(selected.id,'chassis');assert.equal(selected.productId,'board-b');assert.equal(selected.firmwareRoot,'firmware/chassis/');
  assert.equal(selected.role,'additional');assert.equal(selected.roleSource,'project-instance');
  const context=await services.execute('project_context');
  assert.equal(context.selectedTargetId,'chassis');assert.equal(context.run.productId,'board-b');assert.equal(context.system.controllerId,'chassis');
  assert.ok(context.selectedFiles.length>0&&context.selectedFiles.every(path=>path.startsWith('firmware/chassis/')));
  assert.deepEqual(context.controllers.map(target=>[target.id,target.productId,target.run.productId]),[['primary','board-a','board-a'],['chassis','board-b','board-b']]);
  assert.notEqual(context.controllers[0].run.firmware.artifacts[0].sha256,context.controllers[1].run.firmware.artifacts[0].sha256);
  assert.equal((await services.execute('run_read')).productId,'board-a');
  assert.equal((await services.execute('knowledge_read')).id,'board-b');assert.ok(fetched.at(-1).endsWith('/board-b.json'));
  assert.equal((await services.execute('knowledge_read',{id:'board-a'})).id,'board-a');
  const model=await services.execute('model_context');
  assert.equal(model.productId,'board-b');assert.deepEqual(model.selectedCatalogDimensionsMm,[54,54,16]);assert.equal(model.presentation,null);
  assert.equal(model.displayedHostPresentation.productId,'board-a');assert.equal(model.presentationControllerId,'primary');
  assert.deepEqual((await services.execute('model_context',{controllerId:'primary'})).presentation.anchors,[{id:'primary-top'}]);
});

test('unstarted assemblies have complete initial body poses and live poses from each controller supersede only that body',()=>{
  const project={system:{},controllers:{targets:[{id:'primary'},{id:'chassis',system:{plant:{bodies:[{id:'base',positionM:[0,1,0]},{id:'wheel'}]}}}]}};
  const before=projectPlantBodies(project);
  assert.deepEqual(before.map(body=>body.rotation),[[0,0,0,1],[0,0,0,1]]);
  assert.deepEqual(before[1].positionM,[0,0,0]);assert.ok(before.every(body=>body.source==='configuration'&&body.controllerId==='chassis'));
  const live=projectPlantBodies(project,new Map([['chassis',{plant:{bodies:[{id:'base',positionM:[0,2,0],rotation:[0,0,1,0]}]}}]]));
  assert.deepEqual(live[0].positionM,[0,2,0]);assert.equal(live[0].source,'runtime');assert.equal(live[1].source,'configuration');
  assert.deepEqual(project.controllers.targets[1].system.plant.bodies[0],{id:'base',positionM:[0,1,0]});
});

test('project context stays compact for complex mechanics while run_read retains actual detailed telemetry',async t=>{
  const {services,peer}=await fixture(t),observe=peer.observe;
  const bodies=Array.from({length:64},(_,index)=>({id:'body-'+index,positionM:[index,0,0],detail:'sample'.repeat(100)}));
  peer.observe=async()=>({...await observe(),productSystem:{cycle:12,time:.1,devices:[{instanceId:'servo',kind:'pwm'}],plant:{bodies,joints:[],actuators:[],mounts:[],sensors:[],environment:{externalJointTorqueNm:{}}}}});
  const context=await services.execute('project_context',{controllerId:'chassis'});
  assert.equal(context.run.system.counts.bodies,64);assert.equal(context.controllers[1].run.system.counts.bodies,64);
  assert.equal(context.run.system.bodies,undefined);assert.equal(context.run.system.detailsTool,'run_read');
  assert.ok(JSON.stringify(context).length<6000,'Discovery must not repeat every rigid-body sample in project overview');
  const detailed=await services.execute('run_read',{controllerId:'chassis'});
  assert.deepEqual(detailed.system.bodies,bodies);
});

test('explicit primary replacement retains both firmware folders, binary assets and the untouched running secondary',async t=>{
  const {services,primary,peer,peers}=await fixture(t);
  await services.project.importTargetFirmware('primary',binary('a.bin',[1,2,3]));
  await services.project.importTargetFirmware('chassis',binary('b.bin',[9,8,7]));
  await services.execute('firmware_load',{source:'project',controllerId:'chassis'});await services.execute('run_start',{controllerId:'chassis'});
  const before=services.project.controller.get(),secondary=await peer.observe(),namespace=(await primary.observe()).namespace;
  const replaced=await services.project.configureTarget('primary',{scene:createDefaultScene(catalog,'board-b'),name:'Controller B'});
  assert.equal(replaced.scene.productId,'board-b');assert.equal((await primary.observe()).scene.productId,'board-b');
  assert.equal((await primary.observe()).namespace,namespace ?? null);
  assert.deepEqual(await peer.observe(),secondary);assert.equal(services.runtimes.get('chassis'),peer);assert.equal(peers.length,1);
  const after=services.project.controller.get();
  assert.deepEqual(after.files,before.files);assert.deepEqual(after.resources,before.resources);assert.deepEqual(after.build,before.build);
  assert.equal(after.controllers.targets.find(target=>target.id==='primary').name,'Controller B');
});

test('explicit secondary replacement keeps its storage namespace and never configures the primary',async t=>{
  const {services,primary,peer,peers}=await fixture(t);
  const namespace=(await peer.observe()).namespace,primaryState=await primary.observe(),before=services.project.controller.get();
  await services.execute('controller_replace',{controllerId:'chassis',productId:'board-a'});
  const replacement=services.runtimes.get('chassis');
  assert.notEqual(replacement,peer);assert.equal(peers.length,2);assert.equal((await replacement.observe()).namespace,namespace);
  assert.deepEqual(await primary.observe(),primaryState);assert.equal((await replacement.observe()).scene.productId,'board-a');
  assert.deepEqual(services.project.controller.get().files,before.files);assert.ok(peer.calls.includes('dispose'));
});

test('stale target edits and mechanical bindings reject replacement before configuring any guest',async t=>{
  const {services,primary,peer}=await fixture(t);
  const expected=services.project.controller.getTargetContext('primary'),calls=[primary.calls.length,peer.calls.length];
  services.project.controller.applyTargets([{type:'configure',targetId:'primary',name:'New alias'}]);
  await assert.rejects(services.project.configureTarget('primary',{scene:createDefaultScene(catalog,'board-b'),expected}),{code:'STALE_TARGET_CONTEXT'});
  services.project.controller.applyTargets([{type:'configure',targetId:'primary',system:{plant:{mounts:[{id:'carrier',bodyId:'body',target:{kind:'controller',id:'board-a'}}]}}}]);
  await assert.rejects(services.execute('controller_replace',{controllerId:'primary',productId:'board-b'}),{code:'CONTROLLER_BOUND'});
  services.project.controller.applyTargets([{type:'configure',targetId:'chassis',system:{plant:{mounts:[{id:'carrier',bodyId:'body',target:{kind:'controller',id:'board-b'}}]}}}]);
  await assert.rejects(services.execute('controller_remove',{id:'chassis'}),{code:'CONTROLLER_BOUND'});
  assert.deepEqual([primary.calls.length,peer.calls.length],calls);
});

test('a partial primary replacement failure restores the owning project without losing source or secondary execution',async t=>{
  const {services,primary,peer}=await fixture(t);
  await services.project.importTargetFirmware('chassis',binary('b.bin',[9,8,7]));
  await services.execute('firmware_load',{source:'project',controllerId:'chassis'});
  await services.execute('run_start',{controllerId:'chassis'});
  const before=services.project.controller.get(),secondary=await peer.observe(),configure=primary.configureProject;
  let rejected=false;
  primary.configureProject=async function(...args){
    const state=await configure.apply(this,args);
    if(!rejected && args[0].productId==='board-b'){rejected=true;throw Object.assign(new Error('Fixture partial rejection'),{code:'FIXTURE_REJECTION'});}
    return state;
  };
  await assert.rejects(services.project.configureTarget('primary',{scene:createDefaultScene(catalog,'board-b')}),{code:'FIXTURE_REJECTION'});
  const after=services.project.controller.get();
  assert.deepEqual(after.scene,before.scene);assert.deepEqual(after.files,before.files);assert.deepEqual(after.resources,before.resources);
  assert.equal((await primary.observe()).scene.productId,'board-a');assert.deepEqual(await peer.observe(),secondary);
});

const workbenchUrl='https://example.com/web/platform/?workbench=3&lang=zh-CN';
const demoUrl=workbenchEntry(workbenchUrl,{lap:true});
test('the fixed demo is distinct from a project, shared scene, arbitrary action or recording',()=>{
  assert.equal(demoUrl,workbenchUrl+'&demo=stackoma-lap');
  assert.equal(workbenchEntry(demoUrl),workbenchUrl);
  assert.equal(workbenchEntry(workbenchUrl+'&example=none#project=my-private-project',{lap:true}),demoUrl);
  assert.equal(requestsStackomaLap(demoUrl),true);
  for(const value of [workbenchUrl,demoUrl.replace('=3','=2'),demoUrl.replace('stackoma-lap','other'),
    ...['&example=none','&workbench=3','&demo=stackoma-lap','&command=run_start','#scene=abc','#project=abc','#recording=abc','#autostart=1'].map(s=>demoUrl+s)]){
    assert.equal(requestsStackomaLap(value),false,value);
  }
});

test('an unavailable or modified demo archive stops startup before recovering any active project or firmware',async()=>{
  for(const [body,status,code] of [['unavailable',404,'EXAMPLE_UNAVAILABLE'],['invalid',200,'INVALID_EXAMPLE']]){
    const primary=guest('board-a'),access=[];
    await assert.rejects(createWorkbenchServices({api:primary,catalog,pageUrl:demoUrl,
      getScene:()=>createDefaultScene(catalog,'board-a'),defaultExample:true,
      storage:{getItem:k=>access.push(k),setItem:k=>access.push(k)},
      browserFetch:async()=>new Response(body,{status})}),{code});
    assert.deepEqual(access,[]);assert.deepEqual(primary.calls,[]);
  }
});

async function stackomaFixture(t,{corrupt=true,demo=false}={}){
  const catalog=Object.fromEntries(await Promise.all(['products','accessories','firmwares'].map(async name=>[
    name,JSON.parse(await readFile(new URL(`../web/platform/catalog/${name}.json`,import.meta.url),'utf8')).items,
  ])));
  const archive=await readFile(new URL('../web/platform/v3/examples/stackoma-v6/stackoma-v6.aiesp.zip',import.meta.url));
  const validate=scene=>validateScene(scene,catalog),seed=await readProjectZip(new Blob([archive]),{validateScene:validate});
  const broken=corrupt?applyProjectTargetChanges(seed.project,[{type:'configure',targetId:'primary',scene:createDefaultScene(catalog,'metalio-ink4-plus')}],{validateScene:validate}).project:clone(seed.project);
  broken.models[0].pose.positionM[0]+=.007;broken.files['firmware/primary/main/user-note.c']='// preserve user source\n';
  const store=createProjectStore({name:`target-repair-${++sequence}`,indexedDB:null});
  await store.importArchive(broken,seed.assets,{validateScene:validate,expectedRevision:null});
  const primary=guest(broken.scene.productId,catalog),peers=[],access=[];
  const services=await createWorkbenchServices({api:primary,catalog,store,
    getScene:()=>broken.scene,storage:{getItem:key=>{access.push(key);return key.endsWith(':legacy')?null:broken.projectId;},setItem:key=>access.push(key)},
    pageUrl:demo?demoUrl:'https://example.com/web/platform/?workbench=3',replacePageUrl:()=>{},
    browserFetch:async()=>new Response(archive),createTargetRuntime:()=>{const peer=guest('m5stack-k010-v11',catalog);peers.push(peer);return peer;}});
  t.after(()=>services.dispose());
  return {services,primary,peer:services.runtimes.get('chassis'),peers,store,catalog,access,broken};
}

test('the lap link isolates both prebuilt images and leaves the saved project, edits and active pointer alone',async t=>{
  const {services,store,access,broken}=await stackomaFixture(t,{demo:true});
  t.after(()=>store.close());
  const p=services.project,initial=p.controller.get();
  assert.equal(p.demo.runLap,true);assert.equal(p.share(),demoUrl);
  assert.notEqual(initial.projectId,broken.projectId);assert.equal(initial.workspace.guestNetwork,'offline');
  assert.equal(initial.scene.productId,'m5stack-k151');assert.equal(initial.files['firmware/primary/main/user-note.c'],undefined);
  for(const id of ['primary','chassis']){
    const value=p.controller.getTarget(id);
    assert.equal(value.build.imported.format,'build');assert.equal(value.build.imported.paths.length,4);
    const fingerprint=value.build.imported.fingerprint;
    assert.ok(fingerprint);assert.equal(value.build.selection.type,'import');
    for(const path of value.build.imported.paths){
      const resource=value.resources.find(r=>r.id===path);
      assert.equal((await p.store.getAsset(resource.sha256)).byteLength,resource.bytes);
    }
  }
  const receipt=await p.saveProject({background:true});
  assert.equal(receipt.persistent,false);assert.deepEqual(access,[]);
  assert.deepEqual(await store.load(broken.projectId),broken);
  assert.equal(await store.load(initial.projectId),null);
});

test('explicit Stackoma repair restores only controller definitions and retains edited models, firmware bytes and storage scopes',async t=>{
  const {services,primary,peer,peers,store}=await stackomaFixture(t);
  const before=services.project.controller.get(),primaryNamespace=(await primary.observe()).namespace,peerNamespace=(await peer.observe()).namespace;
  await services.project.restoreExampleControllers();
  const after=services.project.controller.get();
  assert.equal(after.scene.productId,'m5stack-k151');assert.equal(services.project.controller.getTarget('chassis').scene.productId,'m5stack-k010-v11');
  assert.equal(services.project.getControllerContext('primary').role,'head');assert.equal(services.project.getControllerContext('chassis').role,'chassis');
  assert.equal(services.project.getControllerContext('chassis').roleSource,'stackoma-v6-profile');
  assert.deepEqual(after.models,before.models);assert.deepEqual(after.files,before.files);assert.deepEqual(after.resources,before.resources);assert.deepEqual(after.build,before.build);
  assert.equal((await primary.observe()).namespace,primaryNamespace);assert.equal((await services.runtimes.get('chassis').observe()).namespace,peerNamespace);
  assert.equal(services.runtimes.get('chassis'),peer);assert.equal(peers.length,1);
  for(const resource of before.resources){const value=await store.getAsset(resource.sha256);assert.equal(await hashProjectBytes(value),resource.sha256);}
});

function detachedModelPlan(services){return async(bodyIds,{project,controllerId})=>{
  assert.equal(controllerId,'chassis');assert.ok(bodyIds.includes('chassis'));
  const bodies=new Set(bodyIds),models=clone(project.models);
  for(const model of models){
    if(bodies.has(model.mount?.bodyId))delete model.mount;
    for(const placement of model.placements ?? [])if(bodies.has(placement.mount?.bodyId)){
      delete placement.mount;placement.pose={positionM:[.11,.22,.33],rotationRad:[0,0,0],scale:[1,1,1]};
    }
  }
  return {models,context:services.project.controller.getContext()};
};}

test('explicit bound-controller removal merges prepared mechanical poses and CAD detach in one revision while retaining all firmware data',async t=>{
  const {services,primary,peer,peers,store,catalog:stackomaCatalog}=await stackomaFixture(t,{corrupt:false});
  services.setWorkbench({projectModels:{prepareDetachBodies:detachedModelPlan(services)}});
  await services.execute('firmware_load',{controllerId:'primary',source:'project'});await services.execute('run_start');
  const before=services.project.controller.get(),primaryBefore=await primary.observe();
  await assert.rejects(services.execute('controller_remove',{id:'chassis'}),{code:'CONTROLLER_BOUND'});
  await services.execute('controller_remove',{id:'chassis',detachBindings:true});
  const after=services.project.controller.get(),model=after.models.find(model=>model.id==='stackoma-v6');
  assert.equal(after.revision,before.revision+1);assert.deepEqual(after.controllers.targets.map(target=>target.id),['primary']);
  assert.deepEqual(after.controllers.links,[]);assert.ok(after.controllers.firmwareScopes.some(scope=>scope.id==='chassis'));
  assert.deepEqual(after.files,before.files);assert.deepEqual(after.resources,before.resources);assert.deepEqual(after.build,before.build);assert.deepEqual(after.scene,before.scene);
  assert.deepEqual(model.productBindings.map(binding=>binding.controllerId),['primary']);
  assert.equal(model.placements.find(placement=>placement.nodeId==='core2-unit').visible,false);
  assert.ok(model.placements.filter(placement=>placement.pose).some(placement=>placement.pose.positionM[0]===.11));
  assert.ok(model.placements.every(placement=>!placement.mount));assert.deepEqual(model.source,before.models[0].source);
  assert.deepEqual(await primary.observe(),primaryBefore);assert.equal(peers.length,1);assert.ok(peer.calls.includes('dispose'));
  await assert.rejects(services.execute('controller_select',{productId:'metalio-ink4-plus'}),{code:'PROJECT_CONTROLLER_REQUIRED'});
  await assert.rejects(services.project.configureScene(createDefaultScene(stackomaCatalog,'metalio-ink4-plus')),{code:'PROJECT_CONTROLLER_REQUIRED'});
  for(const resource of before.resources)assert.equal(await hashProjectBytes(await store.getAsset(resource.sha256)),resource.sha256);
});

for(const failure of ['prepare','stale','invalid-remaining-binding'])test(`bound-controller ${failure} rejection retains the project, live guests and original bindings`,async t=>{
  const {services,primary,peer,peers}=await stackomaFixture(t,{corrupt:failure==='invalid-remaining-binding'});
  await peer.start();
  const expected=services.project.controller.get(),primaryBefore=await primary.observe();
  let accepted=expected;
  const prepared=detachedModelPlan(services);
  services.setWorkbench({projectModels:{async prepareDetachBodies(...args){
    if(failure==='prepare')throw Object.assign(new Error('Fixture model preparation failed'),{code:'MODEL_DETACH_FAILED'});
    if(failure==='stale'){services.project.controller.apply([{type:'writeFile',path:'firmware/primary/main/late.c',content:'// concurrent edit\n'}]);accepted=services.project.controller.get();}
    return prepared(...args);
  }}});
  await assert.rejects(services.execute('controller_remove',{id:'chassis',detachBindings:true}),{code:failure==='prepare'?'MODEL_DETACH_FAILED':failure==='stale'?'STALE_CONTEXT':'MODEL_BINDING_PRODUCT_MISMATCH'});
  const after=services.project.controller.get();
  assert.deepEqual(after.controllers,accepted.controllers);assert.deepEqual(after.models,expected.models);assert.deepEqual(after.resources,expected.resources);
  assert.equal(services.runtimes.get('chassis'),peer);assert.equal((await peer.observe()).status,'running');assert.equal(peers.length,1);assert.deepEqual(await primary.observe(),primaryBefore);
  if(failure==='stale')assert.equal(after.files['firmware/primary/main/late.c'],'// concurrent edit\n');else assert.deepEqual(after.files,expected.files);
});

test('human download preparation pins the selected target source and never leaks verification data into project state',async t=>{
  const {services,primary,peer}=await fixture(t);
  await primary.start();const before=await primary.observe(),source={url:'https://firmware.example.com/remote.bin'},hash='a'.repeat(64),calls=[];
  await services.project.loadTargetFirmware({source:'remote',controllerId:'chassis',remoteSource:source},{prepareSource:async(value,options)=>{
    calls.push([value,options.controllerId]);return {...value,sha256:hash};
  }});
  assert.deepEqual(calls,[[source,'chassis']]);assert.deepEqual(await primary.observe(),before);
  assert.equal((await peer.observe()).firmware.artifacts[0].sha256,hash);
  assert.deepEqual(services.project.controller.getTarget('chassis').scene.firmware,{...source,sha256:hash});
  assert.equal(services.project.controller.getTarget('primary').scene.firmware,null);
});

test('human recovery retries the same target once, while model loads stay noninteractive and return structured failures',async t=>{
  const {services,peer}=await fixture(t);
  const source={url:'https://firmware.example.com/remote.bin',sha256:'a'.repeat(64)};
  const failure=Object.assign(new Error('Network blocked'),{code:'FETCH_FAILED',details:{url:source.url}});
  peer.failLoad=failure;let recovered=0;
  await services.project.loadTargetFirmware({source:'remote',controllerId:'chassis',remoteSource:source},{recoverSource:async(error,value)=>{
    recovered++;assert.equal(error,failure);assert.deepEqual(value,source);peer.failLoad=null;return true;
  }});
  assert.equal(recovered,1);assert.equal((await peer.observe()).status,'ready');
  peer.failLoad=failure;
  await assert.rejects(services.execute('firmware_load',{source:'project',controllerId:'chassis'}),error=>{
    assert.equal(error.code,'FETCH_FAILED');
    assert.equal(error.message,'A required download failed.');
    assert.deepEqual(error.details,{});
    assert.ok(!JSON.stringify(error).includes(source.url));
    return true;
  });
  assert.equal(recovered,1);
});

test('remote firmware rejects ambiguous, credentialed and invalid hash sources before changing a controller',async t=>{
  const {services,peer}=await fixture(t),before=peer.calls.length;
  const credentialsUrl=new URL('https://example.com/a.bin');credentialsUrl.username='test-user';credentialsUrl.password='test-password';
  for(const remoteSource of [{url:'javascript:alert(1)'},{url:credentialsUrl.href},{url:'https://example.com/a.bin',manifestUrl:'https://example.com/a.json'},{url:'https://example.com/a.bin',sha256:'invalid'}]){
    await assert.rejects(services.execute('firmware_load',{source:'remote',controllerId:'chassis',remoteSource}),error=>['INVALID_FIRMWARE_SOURCE','INVALID_ARGUMENTS'].includes(error.code));
  }
  assert.equal(peer.calls.length,before);
});

test('browser model tools use the same publisher-verification hook as human loads and cancellation preserves the running guest',async t=>{
  let cancelled=false,requests=0;
  const {services,peer}=await fixture(t,{prepareFirmwareSource:async source=>{
    requests++;
    if(cancelled)throw Object.assign(new Error('User cancelled publisher verification'),{code:'FETCH_ABORTED'});
    return {...source,sha256:'a'.repeat(64)};
  }});
  const args={source:'remote',controllerId:'chassis',remoteSource:{url:'https://firmware.example.com/a.bin'}};
  await services.execute('firmware_load',args);await services.execute('run_start',{controllerId:'chassis'});
  assert.equal(requests,1);
  const before=await peer.observe();cancelled=true;
  await assert.rejects(services.execute('firmware_load',args),{code:'FETCH_ABORTED'});
  assert.equal(requests,2);assert.deepEqual(await peer.observe(),before);
});

test('unassisted firmware verification failures retain an actionable error instead of becoming TOOL_FAILED',async t=>{
  const {services,peer}=await fixture(t);
  peer.failLoad=Object.assign(new Error('Authentication required'),{code:'FIRMWARE_AUTH_REQUIRED'});
  await assert.rejects(services.execute('firmware_load',{source:'remote',controllerId:'chassis',remoteSource:{url:'https://firmware.example.com/a.bin',sha256:'a'.repeat(64)}}),error=>{
    assert.equal(error.code,'FIRMWARE_AUTH_REQUIRED');assert.match(error.message,/Firmware panel/);return true;
  });
});

async function stagedXiao(t,fetchMesh){
  const catalog=Object.fromEntries(await Promise.all(['products','accessories','firmwares'].map(async name=>[
    name,JSON.parse(await readFile(new URL('../web/platform/catalog/'+name+'.json',import.meta.url),'utf8')).items,
  ])));
  const board='seeed-xiao-esp32s3-plus',primary=guest(board,catalog),access=[],requests=[];
  const services=await createWorkbenchServices({api:primary,catalog,getScene:()=>createDefaultScene(catalog,board),
    pageUrl:workbenchUrl+'&demo=seeed-xiao-robot-kit',deferDemoModel:true,
    storage:{getItem:k=>access.push(k),setItem:k=>access.push(k)},replacePageUrl:()=>{},
    browserFetch:async(url,options)=>{
      const file=url.pathname.split('/').at(-1);
      requests.push(file);
      if(file==='robot.glb.gz')return fetchMesh(url,options);
      return new Response(await readFile(url));
    }});
  t.after(()=>services.dispose());
  const p=services.project,download=p.modelDownload,model=p.controller.get().models[0];
  return {services,primary,p,download,model,access,requests};
}

test('the XIAO demo allows firmware and part edits during download, retries only the GLB and exports verified edits',async t=>{
  let attempts=0;
  const {services,primary,p,download,model,access,requests}=await stagedXiao(t,async url=>{
    if(++attempts<=2)return new Response('temporary error',{status:503});
    return new Response(await readFile(url));
  });
  assert.deepEqual([...requests].sort(),['assembly.json','self-test.aiesp.zip']);
  const original=p.controller.get(),id=model.id;
  const mesh=original.resources.find(asset=>asset.id===model.assetId);
  assert.equal(download.pending,true);assert.equal(download.state.phase,'waiting');
  assert.equal(model.nodes.filter(n=>n.mesh).length,32);
  for(const asset of original.resources.filter(x=>x.storage==='local'&&x.id!==mesh.id)){
    assert.equal((await p.store.getAsset(asset.sha256)).byteLength,asset.bytes);
  }
  assert.equal(await p.store.load(original.projectId),null);
  assert.equal(await p.saveProject({background:true}),null);
  for(const action of [()=>p.saveProject(),()=>p.exportZip(),()=>p.saveDemoCopy('copy'),()=>services.execute('model_mesh_inspect',{id})])
    await assert.rejects(action(),{code:'MODEL_DOWNLOADING'});
  const phases=[];
  const stop=download.subscribe(state=>phases.push(state.phase));
  let rendered=false;
  const preview=download.previewStore.getAsset(mesh.sha256).then(bytes=>{rendered=true;return bytes;});
  await Promise.all([download.start(),download.start()]);
  assert.equal(attempts,2);assert.equal(download.state.phase,'failed');assert.equal(rendered,false);
  await assert.rejects(p.exportZip(),{code:'MODEL_DOWNLOAD_FAILED'});
  const context=(await services.execute('model_context',{})).models[0];
  assert.equal(context.download.phase,'failed');
  const nodeIds=context.colorParts.filter(n=>n.name.includes('前腿')).map(n=>n.nodeId);
  assert.equal(nodeIds.length,4);
  await services.execute('project_write_file',{path:'main/note.c',content:'// offline edit\n'});
  await services.execute('model_mesh_color',{id,nodeIds,color:'#FF8C00',opacity:0.5});
  await services.execute('run_start',{});
  assert.equal((await primary.observe()).status,'running');
  const modified=p.controller.get();
  await download.start();stop();
  assert.equal(await download.ready,true);
  assert.equal(download.pending,false);
  assert.equal((await preview).byteLength,mesh.bytes);
  assert.ok(phases.includes('verify'));assert.equal(phases.at(-1),'ready');
  assert.deepEqual(p.controller.get(),modified);
  assert.equal((await services.execute('model_context',{})).models[0].download,undefined);
  assert.equal((await primary.observe()).status,'running');
  assert.equal(requests.length,5);assert.equal(attempts,3);
  const zip=await p.exportZip();
  const {project}=await readProjectZip(zip);
  assert.equal(project.files['main/note.c'],'// offline edit\n');
  assert.deepEqual(project.models,modified.models);
  assert.equal(project.models[0].placements.filter(node=>node.color==='#ff8c00'&&node.opacity===0.5).length,4);
  assert.equal((await p.saveProject()).persistent,false);
  assert.deepEqual(access,[]);
});

test('discarding a staged assembly cancels its request and no longer blocks saving the board alone',async t=>{
  let cancelled=false;
  const {services,p,download,model}=await stagedXiao(t,(_url,{signal})=>new Promise((_,reject)=>{
    signal.addEventListener('abort',()=>{cancelled=true;reject(signal.reason);},{once:true});
  }));
  const loading=download.start();
  await services.execute('model_remove',{id:model.id});
  await loading;
  assert.equal(cancelled,true);assert.equal(download.pending,false);assert.equal(await download.ready,false);
  assert.equal(p.controller.get().models.length,0);
  assert.equal((await p.saveProject()).persistent,false);
});

test('a corrupt mesh cannot be exported and closing the demo releases the waiting renderer',async t=>{
  const {p,download,model,requests}=await stagedXiao(t,async url=>{
    const bytes=await readFile(url);
    bytes[bytes.length-1]^=1;
    return new Response(bytes);
  });
  const resource=p.controller.get().resources.find(x=>x.id===model.assetId);
  const preview=download.previewStore.getAsset(resource.sha256);
  await download.start();
  assert.equal(requests.length,3);assert.equal(download.state.code,'INVALID_EXAMPLE');
  await assert.rejects(p.exportZip(),{code:'MODEL_DOWNLOAD_FAILED'});
  download.dispose();
  assert.equal(await preview,null);
  await download.start();assert.equal(requests.length,3);
});
