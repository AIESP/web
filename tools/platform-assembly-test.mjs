import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {HOST_NODE,assemblyContext,initialAssembly,assemblyCandidates,assemblyPair,assemblyDiagnostics,addAssemblyDevice,editAssembly,createAssemblyHistory,validateAssemblyShape} from '../web/platform/assembly.js';
import {projectAssemblyScene} from '../web/platform/assembly-runtime.js';
import {createDefaultScene,validateScene,encodeScene,decodeScene} from '../web/platform/catalog.js';
import {accessoryBrowserChoices} from '../web/platform/accessory-selection.js';
const json=async name=>JSON.parse(await readFile(new URL(`../web/platform/catalog/${name}.json`,import.meta.url)));
const catalog={products:(await json('products')).items,accessories:(await json('accessories')).items,firmwares:(await json('firmwares')).items};
const connections=await json('accessory-connections');connections.audit=await json('accessory-audit');
const scene=id=>createDefaultScene(catalog,id),context=(s,g)=>assemblyContext({...s,assembly:g},catalog,connections);
const device=(catalogId,id='a')=>({id,catalogId,parameters:{kept:42}});
const add=(s,g,d)=>addAssemblyDevice(g,d,s,catalog,connections);
const connect=(s,g,id,a,b,kind='cable',replace=false)=>editAssembly(g,{type:'connect',id,a,b,kind,replace},context(s,g));

test('single physical Grove location auto-connects a real adapted button, without applying runtime',()=>{
  const s=scene('m5stack-stopwatch'),g=initialAssembly(s,catalog,connections),result=add(s,g,device('m5stack-unit-button-u027'));
  assert.equal(result.automatic,true);assert.equal(result.candidates.length,1);assert.equal(s.accessories.length,0);
  assert.deepEqual(result.graph.links[0].a,{nodeId:HOST_NODE,portId:'grove'});
  const next=projectAssemblyScene(s,result.graph,catalog);
  assert.equal(next.accessories[0].wiring.mode,'physical');assert.equal(validateScene(next,catalog).valid,true);
});

test('unique occupied socket requires explicit replacement and retains old instance/parameters',()=>{
  const s=scene('m5stack-stopwatch');let g=initialAssembly(s,catalog,connections);g=add(s,g,device('m5stack-unit-button-u027')).graph;
  const result=add(s,g,device('m5stack-unit-angle-u005','b'));assert.equal(result.automatic,false);assert.equal(result.candidates.length,1);assert.ok(result.candidates[0].occupied);
  const before=structuredClone(result.graph),pair=result.candidates[0];
  assert.throws(()=>connect(s,before,'replacement',pair.a,pair.b),{code:'ASSEMBLY_OCCUPIED'});assert.deepEqual(before,result.graph);
  g=connect(s,before,'replacement',pair.a,pair.b,'cable',true);
  assert.equal(g.devices.length,2);assert.deepEqual(g.devices[0].parameters,{kept:42});assert.equal(g.links.find(l=>l.b?.nodeId==='a').a,null);
  assert.equal(projectAssemblyScene(s,g,catalog).accessories.find(d=>d.id==='a').wiring.mode,'visual');
});

test('one free socket plus one occupied compatible socket remains a multi-position choice',()=>{
  const s=scene('m5stack-c147');let g=initialAssembly(s,catalog,connections);const r=add(s,g,device('m5stack-chain-key-u206'));assert.equal(r.candidates.length,2);assert.equal(r.automatic,false);
  g=connect(s,r.graph,'first',r.candidates[0].a,r.candidates[0].b,'bridge');
  const second=add(s,g,device('m5stack-chain-key-u206','b'));
  const hostChoices=second.candidates.filter(c=>c.a.nodeId===HOST_NODE);assert.equal(hostChoices.length,2);assert.equal(hostChoices.filter(c=>c.occupied).length,1);assert.equal(second.automatic,false);assert.ok(second.candidates.some(c=>c.a.nodeId==='a'&&c.a.portId==='out'));
});

test('loose cable end survives unplug, moves to another port, and invalid moves are atomic',()=>{
  const s=scene('m5stack-c147');let g=initialAssembly(s,catalog,connections),r=add(s,g,device('m5stack-chain-key-u206'));g=connect(s,r.graph,'wire',r.candidates[0].a,r.candidates[0].b);
  g=editAssembly(g,{type:'unplug',id:'wire',side:'a'},context(s,g));assert.equal(g.links[0].a,null);assert.equal(g.links[0].b.nodeId,'a');
  const before=structuredClone(g);assert.throws(()=>connect(s,g,'wire',{nodeId:HOST_NODE,portId:'no-port'},g.links[0].b),{code:'ASSEMBLY_INCOMPATIBLE'});assert.deepEqual(g,before);
  g=connect(s,g,'wire',{nodeId:HOST_NODE,portId:'chain-uart2'},g.links[0].b);assert.equal(g.links[0].id,'wire');assert.equal(g.links[0].a.portId,'chain-uart2');
});

test('Atom/Stick bottom connectors auto-create direct mates, never invented cables',()=>{
  for(const [host,accessory] of [['m5stack-c123','m5stack-atomic-rs485-a131'],['m5stack-k016-p','m5stack-hat-pir-u054']]){
    const s=scene(host),result=add(s,initialAssembly(s,catalog,connections),device(accessory));assert.equal(result.automatic,true);assert.equal(result.graph.links[0].kind,'direct');
    const pair=result.candidates[0];assert.equal(pair.status,'draft');assert.match(pair.reasons.join(' '),/装配/);
    assert.equal(projectAssemblyScene(s,result.graph,catalog).accessories[0].wiring.mode,'visual');
  }
});

test('M024 source-backed stock pass-through permits explicit stack layers without invented electrical maps',()=>{
  const s=scene('m5stack-k001');let r=add(s,initialAssembly(s,catalog,connections),device('m5stack-module-bus-m024'));assert.equal(r.graph.links[0].kind,'stack');
  let g=r.graph;r=add(s,g,device('m5stack-module-servo2-m014b','b'));assert.equal(r.automatic,false);
  const layer=r.candidates.find(c=>c.a.nodeId==='a'&&c.a.portId==='stack-top');assert.ok(layer);g=connect(s,r.graph,'layer',layer.a,layer.b,'stack');
  assert.equal(g.links.filter(l=>l.kind==='stack').length,2);assert.equal(assemblyPair(context(s,g),layer.a,layer.b).status,'draft');
  assert.equal(context(s,g).nodes.get('b').ports.some(p=>p.direction==='out'),false,'no downstream face inferred for Servo2');
});

test('removing a middle Chain node keeps downstream cable loose, never adds a bypass',()=>{
  const s=scene('m5stack-c147');let r=add(s,initialAssembly(s,catalog,connections),device('m5stack-chain-key-u206')),g=connect(s,r.graph,'up',r.candidates[0].a,r.candidates[0].b);
  r=add(s,g,device('m5stack-chain-key-u206','b'));const target=r.candidates.find(c=>c.a.nodeId==='a');g=connect(s,r.graph,'down',target.a,target.b);
  const history=createAssemblyHistory();history.push(g);const before=structuredClone(g);g=editAssembly(g,{type:'remove',id:'a'},context(s,g));
  assert.equal(g.devices.length,1);assert.equal(g.links.find(l=>l.id==='down').a,null);assert.equal(g.links.filter(l=>l.a?.nodeId===HOST_NODE&&l.b?.nodeId==='b').length,0);assert.deepEqual(history.undo(g),before);
});

test('Hub upstream unplug retains downstream edges and isolated bus address conflicts are reported',()=>{
  const s=scene('m5stack-stopwatch');let r=add(s,initialAssembly(s,catalog,connections),device('m5stack-unit-hub-u006')),g=r.graph;
  r=add(s,g,device('m5stack-unit-dlight-u136','b'));let c=r.candidates.find(c=>c.a.nodeId==='a');g=connect(s,r.graph,'child',c.a,c.b);
  r=add(s,g,device('m5stack-unit-dlight-u136','c'));c=r.candidates.find(c=>c.a.nodeId==='a'&&!c.occupied);g=connect(s,r.graph,'duplicate',c.a,c.b);
  assert.ok(assemblyDiagnostics(g,context(s,g)).diagnostics.some(d=>/ADDRESS/.test(d.code)));
  g=editAssembly(g,{type:'unplug',id:g.links.find(l=>l.b.nodeId==='a').id,side:'a'},context(s,g));assert.equal(g.links.filter(l=>l.a?.nodeId==='a').length,2);
});

test('known protocol, voltage, source power, explicit SKU exclusions and closed loops are rejected',()=>{
  const s=scene('m5stack-c147');let r=add(s,initialAssembly(s,catalog,connections),device('m5stack-unit-dlight-u136'));assert.equal(r.candidates.length,0);
  const ctx=context(s,r.graph);assert.equal(assemblyPair(ctx,{nodeId:HOST_NODE,portId:'chain-uart1'},{nodeId:'a',portId:'in'}).allowed,false);
  const s2=scene('m5stack-k001'),bad=add(s2,initialAssembly(s2,catalog,connections),device('m5stack-module-extport-core2-m123'));assert.equal(bad.candidates.length,0);
  const s3=scene('m5stack-c147');r=add(s3,initialAssembly(s3,catalog,connections),device('m5stack-chain-key-u206'));let g=r.graph;r=add(s3,g,device('m5stack-chain-key-u206','b'));g=r.graph;
  g=connect(s3,g,'one',{nodeId:'a',portId:'out'},{nodeId:'b',portId:'in'},'bridge');assert.throws(()=>connect(s3,g,'two',{nodeId:'b',portId:'out'},{nodeId:'a',portId:'in'},'bridge'),{code:'ASSEMBLY_INVALID'});
  const fake=structuredClone(g);fake.links.push({id:'cycle',kind:'bridge',a:{nodeId:'b',portId:'out'},b:{nodeId:'a',portId:'in'}});assert.ok(validateAssemblyShape(fake).some(e=>e.message.includes('cycle')));
});

test('dirty graph is portable with stable instances, loose endpoints and layout; old v1 scenes remain valid',()=>{
  const s=scene('m5stack-stopwatch');assert.equal(validateScene(s,catalog).valid,true);let g=add(s,initialAssembly(s,catalog,connections),device('m5stack-unit-button-u027')).graph;
  g=editAssembly(g,{type:'unplug',id:g.links[0].id,side:'b'},context(s,g));g=editAssembly(g,{type:'position',id:'a',position:[430,150]},context(s,g));s.assembly=g;
  const shared=decodeScene(encodeScene(s));assert.deepEqual(shared.assembly,g);assert.equal(validateScene(shared,catalog).valid,true);assert.notEqual(g.revision,g.appliedRevision);
  const other={...shared,productId:'m5stack-c147'};assert.equal(validateScene(other,catalog).valid,false,'host port may not leak across selected products');
});

test('other manufacturers explicit physical connectors are editable, shape does not invent pin compatibility',()=>{
  const s={productId:'seeed:test',accessories:[]},cat={products:[{id:s.productId,name:'Seeed fixture',manufacturer:'Seeed',interfaces:[{id:'grove',type:'HY2.0-4P',external:true},{id:'internal',type:'I2C',external:false}]}],accessories:[{id:'other:unit',name:'Other accessory',manufacturer:'Other',connector:{type:'HY2.0-4P'}}]};
  const result=addAssemblyDevice(initialAssembly(s,cat,{}),device('other:unit'),s,cat,{});assert.equal(result.automatic,true);assert.equal(result.candidates[0].status,'draft');assert.equal(assemblyContext({...s,assembly:result.graph},cat,{}).nodes.get(HOST_NODE).ports.length,1);
});

test('actual Seeed Grove ports match the documented physical family only; no M5 pin map or transport is inherited',()=>{
  for(const host of ['seeed-sensecap-watcher','seeed-sensecap-indicator']){
    const s=scene(host),result=add(s,initialAssembly(s,catalog,connections),device('m5stack-unit-dlight-u136'));
    const multiple=host==='seeed-sensecap-indicator';assert.equal(result.automatic,!multiple);
    assert.equal(result.candidates.length,multiple?2:1);assert.ok(result.candidates.every(p=>p.status==='draft'&&/不继承/.test(p.reasons.join(' '))));
    const graph=multiple?connect(s,result.graph,'explicit-port',result.candidates[0].a,result.candidates[0].b):result.graph;
    const ctx=context(s,graph);for(const id of multiple?['grove-adc','grove-i2c']:['grove'])assert.deepEqual(ctx.nodes.get(HOST_NODE).ports.find(p=>p.id===id).pins,[]);
    assert.equal(projectAssemblyScene(s,graph,catalog).accessories[0].wiring.mode,'visual');
  }
});

test('actual LILYGO Micro-USB and unknown USB/header roles never become inferred host outputs',()=>{
  const s=scene('lilygo-t-watch-s3'),g=initialAssembly(s,catalog,connections),ctx=context(s,g);
  assert.equal(ctx.nodes.get(HOST_NODE).ports.find(p=>p.id==='micro-usb').direction,'unknown');
  const cat={...catalog,accessories:[...catalog.accessories,{id:'test:usb',name:'unknown USB-C accessory',connector:{type:'USB-C'}}]};
  const other=scene('m5stack-c123'),result=addAssemblyDevice(initialAssembly(other,cat,connections),device('test:usb'),other,cat,connections);
  assert.equal(result.automatic,false);assert.equal(result.candidates.length,0);
});

test('GPS logical binding stays distinct from physical cables and stopping/removing it stops projection',()=>{
  const definition=catalog.accessories.find(d=>d.model.id==='uart-nmea'),s=scene('m5stack-stopwatch');
  s.accessories=[{id:'gps',catalogId:definition.id,parameters:structuredClone(definition.parameters),wiring:{mode:'logical',port:'uart1'}}];
  let g=initialAssembly(s,catalog,connections);assert.equal(g.devices[0].binding,'logical-uart1');assert.equal(g.links.length,0);
  assert.equal(projectAssemblyScene(s,g,catalog).accessories[0].wiring.mode,'logical');
  g=editAssembly(g,{type:'binding',id:'gps',enabled:false},context(s,g));assert.equal(projectAssemblyScene(s,g,catalog).accessories[0].wiring.mode,'visual');
  g=editAssembly(g,{type:'remove',id:'gps'},context(s,g));assert.equal(projectAssemblyScene(s,g,catalog).accessories.length,0);
});

test('brand first browsing uses exact official categories; all-brand retains interfaces and unclassified access',()=>{
  const items=[{id:'a',name:'M5Stack A',manufacturer:'M5Stack',connector:{type:'HY2.0-4P'}},{id:'b',name:'M5Stack B',manufacturer:'M5Stack',connector:{type:'M-BUS'}},{id:'c',name:'Other C',manufacturer:'Other',connector:{type:'HY2.0-4P'}}],audit=[{collection:'unit',catalogIds:['a']}];
  const m5=accessoryBrowserChoices(items,{brand:'M5Stack'},audit);assert.equal(m5.groupLabel,'系列');assert.deepEqual(new Set(m5.groups.map(g=>g.id)),new Set(['unit','unclassified']));assert.equal(accessoryBrowserChoices(items,{brand:'M5Stack',group:'unclassified'},audit).choices[0].id,'b');
  const all=accessoryBrowserChoices(items,{brand:'*',group:'HY2.0-4P'},audit);assert.equal(all.groupLabel,'接口');assert.deepEqual(new Set(all.choices.map(i=>i.id)),new Set(['a','c']));
});
