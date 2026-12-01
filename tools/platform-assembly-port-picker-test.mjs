import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {HOST_NODE,assemblyContext,initialAssembly,addAssemblyDeviceAtPort,createAssemblyHistory} from '../web/platform/assembly.js';
import {connectionPanelWidth} from '../web/platform/connection-resize.js';
import {installAutomation} from '../web/platform/automation.js';
import {accessoriesForAssemblyPort,assemblyReachableNodes,assemblyDisplayPorts,layoutAssemblyDiagram} from '../web/platform/assembly-picker.js';
const json=async name=>JSON.parse(await readFile(new URL('../web/platform/catalog/'+name+'.json',import.meta.url)));
const products=(await json('products')).items,accessories=(await json('accessories')).items,connections=await json('accessory-connections');connections.audit=await json('accessory-audit');const catalog={products,accessories};
const sceneFor=id=>({productId:id,accessories:[]}),device=(id,catalogId)=>({id,catalogId,parameters:structuredClone(accessories.find(d=>d.id===catalogId).parameters||{})});
const hub='m5stack-unit-hub-u006',sensor='m5stack-unit-dlight-u136';
test('unresolved historical ports retain old endpoints while fresh selection uses explicit physical identities',()=>{
 const product=structuredClone(products.find(p=>p.id==='m5stack-k151'));
 product.interfaces.find(p=>p.id==='grove-1').legacyUnmapped=true;
 product.interfaces.find(p=>p.id==='grove-1').replacementPortIds=['physical-a'];
 product.interfaces.push({id:'physical-a',name:'PORT.A',external:true,type:'HY2.0-4P',pins:[],sourceIds:['fixture']});
 const fixture={products:[product],accessories},scene=sceneFor(product.id),empty=initialAssembly(scene,fixture,connections);
 let ctx=assemblyContext({...scene,assembly:empty},fixture,connections),node=ctx.nodes.get(HOST_NODE);
 assert.ok(node.ports.some(p=>p.id==='grove-1'),'historical API identity remains available');
 assert.ok(!assemblyDisplayPorts(node).some(p=>p.id==='grove-1'),'unused unresolved identities do not clutter new selection');
 assert.ok(assemblyDisplayPorts(node).some(p=>p.id==='physical-a'));
 const graph={...empty,devices:[device('kept-hub',hub)],links:[{id:'keep-old',kind:'cable',a:{nodeId:HOST_NODE,portId:'grove-1'},b:{nodeId:'kept-hub',portId:'in'}}]},before=structuredClone(graph);
 ctx=assemblyContext({...scene,assembly:graph},fixture,connections);node=ctx.nodes.get(HOST_NODE);
 assert.ok(assemblyDisplayPorts(node).some(p=>p.id==='grove-1'),'old connected endpoint stays visible');assert.deepEqual(graph,before,'no automatic reconnect to the newly named port');
 const choices=accessoriesForAssemblyPort(scene,graph,fixture,connections,{nodeId:HOST_NODE,portId:'grove-1'});assert.equal(choices.choices.length,0,'new pairing needs an explicit known physical identity');
});
test('retired internal signal groups remain visible only when an old graph references their exact ID',()=>{
 for(const type of ['HY2.0-4P','GPIO']){
  const product={id:'test:retired-port',name:'Retired signal group fixture',interfaces:[{id:'old-b',name:'Old B',type,external:false,legacyUnmapped:true,sourceIds:['fixture']},{id:'physical-a',name:'PORT.A',type:'HY2.0-4P',external:true,sourceIds:['fixture']}]},fixture={products:[product],accessories},scene=sceneFor(product.id),empty=initialAssembly(scene,fixture,connections);
  assert.ok(!assemblyDisplayPorts(assemblyContext({...scene,assembly:empty},fixture,connections).nodes.get(HOST_NODE)).some(p=>p.id==='old-b'));
  const graph={...empty,devices:[device('kept-hub',hub)],links:[{id:'keep-old',kind:'cable',a:{nodeId:HOST_NODE,portId:'old-b'},b:{nodeId:'kept-hub',portId:'in'}}]},before=structuredClone(graph),ctx=assemblyContext({...scene,assembly:graph},fixture,connections),visible=assemblyDisplayPorts(ctx.nodes.get(HOST_NODE));
  assert.ok(visible.some(p=>p.id==='old-b'&&p.legacyUnmapped));assert.ok(visible.some(p=>p.id==='physical-a'));assert.deepEqual(graph,before);
  assert.equal(accessoriesForAssemblyPort(scene,graph,fixture,connections,{nodeId:HOST_NODE,portId:'old-b'}).choices.length,0);
 }
});
test('CoreS3-SE keeps historical B/C graph endpoints without offering nonexistent external Grove sockets',()=>{
 const scene=sceneFor('m5stack-k128-se'),empty=initialAssembly(scene,catalog,connections),fresh=assemblyDisplayPorts(assemblyContext({...scene,assembly:empty},catalog,connections).nodes.get(HOST_NODE));
 for(const id of ['port-b','port-c']){
  assert.ok(!fresh.some(p=>p.id===id));const graph={...empty,devices:[device('kept-hub',hub)],links:[{id:'kept-'+id,kind:'cable',a:{nodeId:HOST_NODE,portId:id},b:{nodeId:'kept-hub',portId:'in'}}]},before=structuredClone(graph),ctx=assemblyContext({...scene,assembly:graph},catalog,connections);
  assert.ok(assemblyDisplayPorts(ctx.nodes.get(HOST_NODE)).some(p=>p.id===id&&p.legacyUnmapped));assert.equal(accessoriesForAssemblyPort(scene,graph,catalog,connections,{nodeId:HOST_NODE,portId:id}).choices.length,0);assert.deepEqual(graph,before);
 }
});
test('StackChan port-first picker uses exact endpoint compatibility and keeps all brands/families reachable',()=>{
 const scene=sceneFor('m5stack-k151'),graph=initialAssembly(scene,catalog,connections),target={nodeId:HOST_NODE,portId:'grove-b'};
 const choices=accessoriesForAssemblyPort(scene,graph,catalog,connections,target);assert.equal(choices.brand,'*');assert.ok(choices.choices.some(row=>row.definition.id===hub));assert.ok(choices.choices.every(row=>row.inputs.length));assert.ok(!choices.choices.some(row=>row.definition.connector?.type==='ATOMIC-9P'));
 const filtered=accessoriesForAssemblyPort(scene,graph,catalog,connections,target,{brand:'M5Stack',group:'unit',query:'U006'});assert.deepEqual(filtered.choices.map(row=>row.definition.id),[hub]);assert.equal(filtered.groupLabel,'系列');
 const ctx=assemblyContext({...scene,assembly:graph},catalog,connections),ports=assemblyDisplayPorts(ctx.nodes.get(HOST_NODE));assert.ok(ports.some(p=>p.id==='micro-sd'&&p.displayOnly));assert.ok(ports.some(p=>p.id==='usb-c'));
 assert.equal(accessoriesForAssemblyPort(scene,graph,catalog,connections,{nodeId:HOST_NODE,portId:'usb-c'}).choices.length,0);
});
test('add at a selected port is atomic, preserves an occupied branch and undoes as one operation',()=>{
 const scene=sceneFor('m5stack-k151'),empty=initialAssembly(scene,catalog,connections),target={nodeId:HOST_NODE,portId:'grove-b'};
 const first=addAssemblyDeviceAtPort(empty,device('hub:one',hub),target,scene,catalog,connections).graph;
 const nested=addAssemblyDeviceAtPort(first,device('sensor:one',sensor),{nodeId:'hub:one',portId:'port-1'},scene,catalog,connections).graph;
 assert.deepEqual(empty.devices,[]);const snapshot=structuredClone(nested);
 assert.throws(()=>addAssemblyDeviceAtPort(nested,device('hub:two',hub),target,scene,catalog,connections),{code:'ASSEMBLY_OCCUPIED'});assert.deepEqual(nested,snapshot);
 const history=createAssemblyHistory();history.push(nested);const replaced=addAssemblyDeviceAtPort(nested,device('hub:two',hub),target,scene,catalog,connections,{replace:true}).graph;
 assert.equal(replaced.devices.length,3);assert.ok(replaced.links.some(l=>l.a?.nodeId==='hub:one'&&l.b?.nodeId==='sensor:one'));assert.ok(replaced.links.some(l=>l.a===null&&l.b?.nodeId==='hub:one'));assert.ok(!assemblyReachableNodes(replaced).has('sensor:one'));assert.deepEqual(history.undo(replaced),nested);
});
test('recursive hub endpoints and same-SKU instances stay distinct and layout avoids default overlaps',()=>{
 const scene=sceneFor('m5stack-k151');let graph=initialAssembly(scene,catalog,connections);
 graph=addAssemblyDeviceAtPort(graph,device('hub:one',hub),{nodeId:HOST_NODE,portId:'grove-a'},scene,catalog,connections).graph;
 graph=addAssemblyDeviceAtPort(graph,device('hub:two',hub),{nodeId:'hub:one',portId:'port-2'},scene,catalog,connections).graph;
 graph=addAssemblyDeviceAtPort(graph,device('sensor:one',sensor),{nodeId:'hub:two',portId:'port-3'},scene,catalog,connections).graph;
 const ctx=assemblyContext({...scene,assembly:graph},catalog,connections),layout=layoutAssemblyDiagram(graph,ctx);assert.equal(assemblyReachableNodes(graph).size,4);assert.ok(layout.points.get('sensor:one')[0]>layout.points.get('hub:two')[0]);assert.equal(new Set([...layout.points.values()].map(String)).size,4);
 assert.equal(graph.links.at(-1).a.portId,'port-3');assert.equal(graph.links.at(-1).a.nodeId,'hub:two');
});
test('ambiguous child inputs require a choice and rejected connector plans do not mutate the graph',()=>{
 const scene=sceneFor('m5stack-k151'),base=initialAssembly(scene,catalog,connections),multi={id:'test:multi',name:'Two inputs',parameters:{},connector:{type:'HY2.0-4P'}};
 const defs={...catalog,accessories:[...accessories,multi]},profiles={...connections,definitions:[...connections.definitions,{catalogId:multi.id,ports:['in-a','in-b'].map(id=>({id,direction:'in',connector:'HY2.0-4P',protocols:[],pins:[]}))}]};
 assert.throws(()=>addAssemblyDeviceAtPort(base,{id:'test:one',catalogId:multi.id,parameters:{}},{nodeId:HOST_NODE,portId:'grove-a'},scene,defs,profiles),{code:'ASSEMBLY_INPUT_CHOICE'});assert.equal(base.devices.length,0);
 const added=addAssemblyDeviceAtPort(base,{id:'test:one',catalogId:multi.id,parameters:{}},{nodeId:HOST_NODE,portId:'grove-a'},scene,defs,profiles,{inputPortId:'in-b'});assert.equal(added.link.b.portId,'in-b');
 assert.throws(()=>addAssemblyDeviceAtPort(base,device('test:wrong',hub),{nodeId:HOST_NODE,portId:'usb-c'},scene,catalog,connections),{code:'ASSEMBLY_INCOMPATIBLE'});
});

test('desktop connection panel clamps to 40 percent and automation forwards explicit socket choices',async()=>{
 assert.equal(connectionPanelWidth(900,1280),512);assert.equal(connectionPanelWidth(10,1280),285);assert.equal(connectionPanelWidth(NaN,1280),285);assert.equal(connectionPanelWidth(400,1440),400);
 const calls=[],api=installAutomation({subscribe:()=>()=>{}},{target:{},assembly:{add:async(...args)=>{calls.push(args);return {id:'one'};}}});
 const options={target:{nodeId:HOST_NODE,portId:'grove-b'},replace:true};assert.deepEqual(await api.assemblyAdd(hub,options),{id:'one'});assert.deepEqual(calls,[[hub,options]]);
 const scene=sceneFor('m5stack-k151'),target=options.target,graph=addAssemblyDeviceAtPort(initialAssembly(scene,catalog,connections),device('hub:one',hub),target,scene,catalog,connections).graph;
 assert.throws(()=>addAssemblyDeviceAtPort(graph,device('hub:two',hub),target,scene,catalog,connections,{replace:'false'}),{code:'ASSEMBLY_OCCUPIED'});
});

test('remembered family is relaxed when the selected socket only accepts a different family',()=>{
 const scene=sceneFor('m5stack-c123'),graph=initialAssembly(scene,catalog,connections),target={nodeId:HOST_NODE,portId:'atomic-bus'};
 const choices=accessoriesForAssemblyPort(scene,graph,catalog,connections,target,{brand:'M5Stack',group:'unit'});assert.equal(choices.brand,'M5Stack');assert.equal(choices.group,'*');assert.ok(choices.choices.length);assert.ok(choices.choices.some(row=>row.definition.id==='m5stack-atomic-rs485-a131'));assert.ok(!choices.choices.some(row=>row.definition.id===hub));
});
