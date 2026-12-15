import test from 'node:test';
import assert from 'node:assert/strict';
import {createDefaultScene} from '../web/platform/catalog.js';
import {createProjectStore} from '../web/platform/v3/project-storage.js';
import {createWorkbenchServices} from '../web/platform/v3/workbench-services.js';

const catalog={products:[{id:'test-s3',name:'Test controller',controls:[],interfaces:[],runtime:{board:'stopwatch',status:'partial'}}],accessories:[],firmwares:[]};
let sequence=0;
async function fixture(t){
  const state={scene:createDefaultScene(catalog,'test-s3'),product:catalog.products[0],stats:{},status:'configured'};
  const api={observe:async()=>structuredClone(state),subscribe:()=>()=>{},capabilities:async()=>({productSystem:{configurable:true}}),
    configureProject:async(scene,_namespace,{system}={})=>{state.scene=scene;state.productSystem=system;return state;},
    configureSystem:async spec=>{state.productSystem=spec;return state;}};
  const store=createProjectStore({name:`model-editor-tools-${++sequence}`});
  const services=await createWorkbenchServices({api,catalog,store,getScene:()=>state.scene,pageUrl:'https://example.com/platform/?workbench=3',storage:null});
  t.after(()=>services.dispose());return {services,store};
}
const cube={id:'base',shape:'box',sizeM:[.1,.02,.1]};
const triangle='solid bracket\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 10 0 0\nvertex 0 10 0\nendloop\nendfacet\nendsolid bracket';

test('AI builds an independent mechanical assembly and edits individual parts without replacing its siblings',async t=>{
  const {services}=await fixture(t),controller=services.project.controller;
  await services.execute('model_save',{id:'bracket',name:'Bracket',parts:[cube]});
  await services.execute('model_part_set',{modelId:'bracket',part:{id:'post',parentId:'base',name:'Post',shape:'cylinder',sizeM:[.01,.1,.01],positionM:[0,.05,0]}});
  const before=controller.get().models[0];assert.equal(before.productId,undefined);assert.equal(before.parts.length,2);
  assert.deepEqual(await services.execute('model_part_read',{modelId:'bracket'}),before);
  assert.deepEqual((await services.execute('model_part_read',{modelId:'bracket',partId:'post'})).part,before.parts[1]);
  await assert.rejects(services.execute('model_part_remove',{modelId:'bracket',partId:'base'}),error=>error.code==='MECHANICAL_DEPENDENCY');
  assert.deepEqual(controller.get().models[0],before);
  await services.execute('model_part_remove',{modelId:'bracket',partId:'post'});
  assert.deepEqual(controller.get().models[0].parts[0],before.parts[0]);
  await services.execute('model_part_remove',{modelId:'bracket',partId:'base'});assert.equal(controller.get().models.length,0);
});

test('human STL options and AI local resource import share exact validated source bytes and editable node removal',async t=>{
  const {services}=await fixture(t),controller=services.project.controller;
  const first=await services.project.importMesh(new File([triangle],'bracket.stl'),{unit:'mm',upAxis:'z-up'});
  assert.equal(first.source.original.format,'stl');
  const context=controller.getContext(),firstNode=first.nodes.find(node=>node.mesh).id;
  await services.project.editMesh({id:first.id,nodeId:firstNode,name:'Human edit'},{expected:context});
  assert.equal(controller.get().models[0].placements[0].name,'Human edit');
  const humanSnapshot=controller.get();
  await assert.rejects(services.project.editMesh({id:first.id,nodeId:firstNode,visible:false},{expected:context}),error=>error.code==='STALE_CONTEXT');
  assert.deepEqual(controller.get(),humanSnapshot);
  const sources=await services.execute('model_mesh_sources'),source=sources.find(source=>source.type==='model-source');
  assert.equal(source.path,'bracket.stl');
  await services.execute('model_mesh_import',{sourceResourceId:source.id,unit:'mm',upAxis:'z-up',id:'second',name:'Second'});
  const second=controller.get().models.find(model=>model.id==='second');
  assert.equal(second.assetId,first.assetId);assert.deepEqual(second.source.original,first.source.original);
  const nodeId=second.nodes.find(node=>node.mesh).id;
  await services.execute('model_mesh_edit',{id:'second',nodeId,name:'Bracket plate',visible:false});
  const edited=controller.get().models.find(model=>model.id==='second');
  assert.equal(edited.placements.find(part=>part.nodeId===nodeId).visible,false);
  await services.execute('model_mesh_edit',{id:'second',nodeId,visible:true});
  assert.equal(controller.get().models.find(model=>model.id==='second').placements[0].visible,true);
  const paint=await services.execute('model_mesh_edit',{id:'second',nodeId,color:'#EF401A'});
  assert.equal(paint.color,'#ef401a');
  await services.execute('model_mesh_edit',{id:'second',color:'#4488cc'});
  const inspect=()=>services.execute('model_mesh_inspect',{id:'second',nodeId});
  const result=await inspect();
  assert.equal(result.nodes.length,1);
  assert.equal(result.color,'#4488cc');
  assert.equal(result.nodes[0].effectiveColor,'#ef401a');
  assert.equal(result.nodes[0].placement.name,'Bracket plate');
  assert.equal(controller.get().models[0].placements[0].color,undefined);
  await services.execute('model_mesh_edit',{id:'second',nodeId,color:null});
  assert.equal((await inspect()).nodes[0].effectiveColor,'#4488cc');
  await services.execute('model_mesh_edit',{id:'second',color:null});
  assert.equal((await inspect()).nodes[0].effectiveColor,null);
  const snapshot=structuredClone(controller.get());
  await assert.rejects(services.execute('model_mesh_edit',{id:'second',color:'blue'}));
  await assert.rejects(services.project.editMesh({id:'second',nodeId,color:7},{expected:controller.getContext()}));
  await assert.rejects(services.execute('model_mesh_import',{sourceResourceId:source.id,path:'../bracket.stl',unit:'mm',upAxis:'z-up'}),error=>error.code==='MODEL_IMPORT_PATH');
  assert.deepEqual(controller.get(),snapshot);
  await services.project.removeMesh('second',{expected:controller.getContext()});
  assert.ok(controller.get().resources.some(resource=>resource.id===first.assetId));
});

test('AI mechanical editing changes the applied rigid body and blocks deletion of a model-bound body',async t=>{
  const {services}=await fixture(t);
  await services.execute('system_mount_set',{base:'example',mounts:[]});
  await services.execute('model_save',{id:'cover',name:'Cover',mount:{bodyId:'lever'},parts:[cube]});
  await services.execute('model_assembly_edit',{operation:{type:'body.patch',id:'lever',patch:{collision:{friction:.91},massKg:.08}}});
  const system=services.project.controller.get().system;
  assert.equal(system.plant.bodies.find(body=>body.id==='lever').collision.friction,.91);
  assert.equal(system.plant.bodies.find(body=>body.id==='lever').massKg,.08);
  const inspect=await services.execute('model_assembly_inspect',{bodyId:'lever'});
  assert.ok(inspect);
  await assert.rejects(services.execute('model_assembly_edit',{operation:{type:'body.remove',id:'lever'}}),error=>error.code==='MECHANICAL_DEPENDENCY');
  assert.deepEqual(services.project.controller.get().system,system);
});

test('AI reads authored project topology with bounded summary and explicit relation categories',async t=>{
  const {services}=await fixture(t);
  await services.execute('system_mount_set',{base:'example',mounts:[]});
  const summary=await services.execute('project_connections',{});
  assert.equal(summary.summary.controllers,1);assert.ok(summary.summary.bodies>0);
  assert.equal(summary.nodes,undefined);assert.equal(summary.edges,undefined);
  const mechanics=await services.execute('project_connections',{view:'mechanical'});
  assert.ok(mechanics.nodes.some(node=>node.kind==='body'));assert.ok(mechanics.edges.length>0);
  assert.ok(mechanics.edges.every(edge=>edge.category==='mechanical'&&typeof edge.path==='string'));
  await assert.rejects(services.execute('project_connections',{scopeControllerId:'missing'}),error=>error.code==='PROJECT_TARGET_NOT_FOUND');
});

test('imported part colors use the edited part names and never fall back to an assembly-wide edit',async t=>{
  const {services}=await fixture(t),controller=services.project.controller;
  const model=await services.project.importMesh(new File([triangle],'plate.stl'),{unit:'mm',upAxis:'z-up'});
  const id=model.id,nodeId=model.nodes.find(part=>part.mesh).id;
  const run=(name,args)=>services.execute(name,args);
  await run('model_mesh_edit',{id,nodeId,name:'Left mount'});
  await run('model_mesh_edit',{id,color:'#808080'});
  const context=(await run('model_context',{})).models.find(part=>part.id===id);
  assert.equal(context.nextOffset,null);
  assert.deepEqual(context.colorParts,[{nodeId,name:'Left mount'}]);
  const prior=controller.get();
  for(const bad of [{},{nodeIds:[]},{nodeIds:[nodeId,nodeId]},{nodeIds:nodeId},{nodeIds:[nodeId,'missing']},
    {nodeIds:[nodeId],color:'yellow'},{nodeIds:[nodeId],visible:false}]){
    await assert.rejects(run('model_mesh_color',{id,color:'#ffff00',...bad}));
    assert.deepEqual(controller.get(),prior);
  }
  const result=await run('model_mesh_color',{id,nodeIds:[nodeId],color:'#FFFF00'});
  assert.deepEqual(result.parts,[{nodeId,name:'Left mount',color:'#ffff00',effectiveColor:'#ffff00'}]);
  assert.equal(controller.get().revision,prior.revision+1);
  const reset=await run('model_mesh_color',{id,nodeIds:[nodeId],color:null});
  assert.equal(reset.parts[0].color,null);
  assert.equal(reset.parts[0].effectiveColor,'#808080');
  assert.deepEqual(controller.get().models,prior.models);
});

test('AI can set, inspect and clear RGBA or opacity alone without losing a part tint or assembly defaults',async t=>{
  const {services}=await fixture(t),controller=services.project.controller;
  const model=await services.project.importMesh(new File([triangle],'plate.stl'),{unit:'mm',upAxis:'z-up'});
  const id=model.id,nodeId=model.nodes.find(part=>part.mesh).id;
  const run=(name,args)=>services.execute(name,{id,...args});
  const batch=options=>run('model_mesh_color',{nodeIds:[nodeId],...options});
  const initial=controller.get();
  for(const bad of [{},{opacity:-0.01},{opacity:1.01},{opacity:'0.2'},{color:'#FFFF00AA',opacity:0.5},
    {color:'#FFFF00GG'},{color:'#FFF8'},{color:'#FF00CC',opacity:72},{nodeIds:[nodeId,'missing'],opacity:0.25}]){
    await assert.rejects(batch(bad));
    assert.deepEqual(controller.get(),initial);
  }
  const value=await run('model_mesh_edit',{color:'#34567840'});
  assert.equal(value.opacity,64/255);assert.equal(value.color,'#345678');
  const tint=await batch({color:'#FF8C0080'});
  assert.equal(tint.parts[0].color,'#ff8c00');assert.equal(tint.parts[0].effectiveOpacity,128/255);
  const clear=await batch({opacity:0});
  assert.equal(clear.opacityOnly,true);assert.equal(clear.parts[0].color,'#ff8c00');assert.equal(clear.parts[0].effectiveOpacity,0);
  const context=(await services.execute('model_context',{})).models.find(x=>x.id===id);
  assert.equal(context.opacity,64/255);assert.equal(context.colorParts[0].opacity,0);
  assert.equal((await batch({color:'#FFFFFF'})).parts[0].effectiveOpacity,0);
  const inspected=await run('model_mesh_inspect',{nodeId});
  assert.equal(inspected.nodes[0].effectiveColor,'#ffffff');assert.equal(inspected.nodes[0].effectiveOpacity,0);
  assert.equal((await batch({opacity:null})).parts[0].effectiveOpacity,64/255);
  await batch({color:null});
  await run('model_mesh_edit',{color:null,opacity:null});
  assert.deepEqual(controller.get().models,initial.models);
});

test('model_save and model_part_set return normalized opacity without changing parent, geometry, or siblings',async t=>{
  const {services}=await fixture(t);
  const read=()=>services.execute('model_part_read',{modelId:'screen'});
  await services.execute('model_save',{id:'screen',name:'Windscreen',parts:[cube,
    {id:'glass',parentId:cube.id,shape:'box',sizeM:[.09,.14,.002],positionM:[0,.07,-.02],color:'#2387AB80'}]});
  const original=await read(),glass=original.parts[1];
  assert.equal(glass.opacity,128/255);
  const receipt=await services.execute('model_part_set',{modelId:original.id,part:{...glass,opacity:0.35}});
  assert.deepEqual(receipt.part,{...glass,opacity:0.35});
  assert.deepEqual((await read()).parts,[original.parts[0],receipt.part]);
  await assert.rejects(services.execute('model_part_set',{modelId:original.id,part:{...glass,opacity:1.1}}));
  assert.deepEqual((await read()).parts,[original.parts[0],receipt.part]);
});

test('a stale target in an empty model list reports NOT_FOUND without creating or deleting anything',async t=>{
  const {services}=await fixture(t),project=services.project.controller.get();
  await assert.rejects(services.execute('model_part_set',{modelId:'missing',part:cube}),{code:'NOT_FOUND'});
  await assert.rejects(services.execute('model_part_remove',{modelId:'missing',partId:'base'}),{code:'NOT_FOUND'});
  assert.deepEqual(services.project.controller.get(),project);
});

test('AI edits a ring in place, including translucency, reparenting and a clean switch to roundedBox',async t=>{
  const {services}=await fixture(t);
  const arc={id:'lip',name:'Curved lip',shape:'ring',sizeM:[.056,.056,.008],wallM:.002,startDeg:23,sweepDeg:84,
    positionM:[.02,0,0],parentId:'base',opacity:.4,color:'#abcdef',finish:'metal'};
  const save=await services.execute('model_save',{id:'shell',name:'Shell',parts:[cube,arc]});
  const before=save.model.parts[1];
  const read=()=>services.execute('model_part_read',{modelId:'shell',partId:'lip'});
  const update=part=>services.execute('model_part_set',{modelId:'shell',part:{id:'lip',shape:'ring',sizeM:arc.sizeM,...part}});
  const shapes=(await services.execute('model_context',{})).geometry;
  assert.ok(shapes.shapes.includes('ring')&&shapes.shapes.includes('roundedBox'));
  assert.equal(shapes.booleanSubtract,false);assert.equal(shapes.printMeshExport,false);
  await read();
  await update({color:'#23802a'});
  assert.deepEqual((await read()).part,{...before,color:'#23802a'});
  await update({color:'#ffff0080'});
  const yellow=(await read()).part;
  assert.equal(yellow.opacity,128/255);assert.equal(yellow.wallM,.002);
  await assert.rejects(update({wallM:.04}));
  await assert.rejects(update({radiusM:.002}));
  assert.deepEqual((await read()).part,yellow);
  const patch=part=>services.execute('model_part_set',{modelId:'shell',part});
  await assert.rejects(patch({id:'lip'}),{code:'INVALID_MODEL'});
  await assert.rejects(patch({id:'no-match',sweepDeg:102}),{code:'INVALID_MODEL'});
  assert.deepEqual((await read()).part,yellow);
  const changed=await patch({id:'lip',sweepDeg:180});
  assert.deepEqual(changed.part,{...yellow,sweepDeg:180});
  assert.deepEqual((await read()).part,changed.part);
  await update({shape:'roundedBox',radiusM:.003,parentId:null});
  const after=(await read()).part;
  assert.equal(after.parentId,undefined);assert.equal(after.radiusM,.003);
  for(const key of ['wallM','startDeg','sweepDeg'])assert.ok(!(key in after));
  assert.equal(after.opacity,128/255);assert.equal(after.finish,'metal');assert.deepEqual(after.positionM,arc.positionM);
});

test('template and pattern tools are atomic, never reuse an existing ID and require an appropriate host',async t=>{
  const {services}=await fixture(t),id='round',modelId=id;
  const make=options=>services.execute('model_case_create',{id,...options});
  await assert.rejects(make({productId:'m5stack-stopwatch'}),{code:'INVALID_MODEL'});
  await assert.rejects(make({wallMm:-1}));
  const saved=await make({boreMm:5,wallMm:1.5});
  assert.equal(saved.created,true);assert.equal(saved.model.productId,undefined);
  const read=()=>services.execute('model_part_read',{modelId});
  await assert.rejects(make({}),{code:'MODEL_ID_IN_USE'});
  const pattern=(mode,count)=>services.execute('model_part_pattern',{modelId,partId:'left-lug',mode,...(count?{count}:{})});
  await assert.rejects(pattern('radial',24));
  await assert.rejects(pattern('copy',5));
  assert.deepEqual(await read(),saved.model);
  const copied=await pattern('copy');
  const other=await pattern('mirror');
  const array=await pattern('radial',4);
  const check=await read();
  assert.equal(check.parts.length,saved.model.parts.length+5);
  for(const result of [copied,other,array])for(const p of result.parts){
    assert.equal(p.parentId,'eye');assert.deepEqual(check.parts.find(part=>part.id===p.id),p);
  }
});
