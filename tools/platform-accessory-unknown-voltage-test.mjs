import test from 'node:test';
import assert from 'node:assert/strict';
import {loadCatalog,createLocalAccessory,validateLocalAccessory} from '../web/platform/catalog.js';
import {accessoryChoicesForProduct} from '../web/platform/accessory-selection.js';
import {createIllustrativeAccessory,createGroveCable} from '../web/platform/accessory-view.js';
import {verifiedGrove,GROVE_SIGNALS} from '../web/platform/grove-geometry.js';
import {analyzeConnectionTopology} from '../web/platform/connection-topology.js';
import {buildConnectionGraph} from '../web/platform/accessory-planner.js';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import * as THREE from '../web/platform/vendor/three.module.min.js';

// Synthetic metadata and circuits exercise the actual application functions.
// They are not a sourced pin map or a voltage claim for U020 or another product.
const entry=()=>({id:'synthetic-unknown-voltage',name:'Unknown voltage resource',manufacturer:'Synthetic',type:'custom',model:{id:'metadata-only',status:'visual-only'},parameters:{},connector:{type:'HY2.0-4P',voltage:null}});

test('public catalog loading and mechanical browsing retain explicit unknown voltage',async()=>{
  const saved=globalThis.fetch,item=entry();
  try{
    globalThis.fetch=async url=>new Response(JSON.stringify({schemaVersion:'1',revision:'synthetic',items:String(url).endsWith('/accessories.json')?[item]:[]}));
    const catalog=await loadCatalog();assert.equal(catalog.accessories[0].connector.voltage,null);
    const before=JSON.stringify(catalog.accessories),selected=accessoryChoicesForProduct({manufacturer:'Synthetic',interfaces:[{type:'HY2.0-4P',external:true}]},catalog.accessories,{id:item.id});
    assert.equal(selected.id,item.id);assert.equal(selected.choices[0].connector.voltage,null);assert.match(selected.notice,/电压资料待核实/);assert.equal(JSON.stringify(catalog.accessories),before);
  }finally{globalThis.fetch=saved;}
});

test('unknown-voltage illustration cannot create a cable from mechanical shape',()=>{
  const item=entry(),before=JSON.stringify(item),view=createIllustrativeAccessory(item),root=new THREE.Group();root.add(view.group);
  const host={type:'HY2.0-4P',allowConnections:true,pinOrder:[...GROVE_SIGNALS],sourceIds:['synthetic-circuit'],anchor:new THREE.Object3D(),normal:new THREE.Vector3(0,0,1)};root.add(host.anchor);
  assert.equal(verifiedGrove(host),true);assert.ok(view.connector);assert.equal(verifiedGrove(view.connector),false);assert.equal(createGroveCable(host,view.connector,root),null);assert.equal(JSON.stringify(item),before);
  view.group.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose();}});
});

test('actual electrical analyzer requires sourced voltages and pin maps independently',()=>{
  const sourceIds=['synthetic-circuit'],pins=signals=>signals.map((signal,i)=>({id:String(i+1),signal}));
  const plan={host:{id:'host',ports:[{id:'out',direction:'out',connector:'HY2.0-4P',protocols:['uart'],voltageV:5,logicV:3.3,receiveLogicRangeV:[3,3.6],pins:pins(['gnd','vcc','tx','rx']),sourceIds}]},nodes:[{id:'resource',definition:{id:'synthetic-resource',connector:entry().connector,ports:[{id:'in',direction:'in',connector:'HY2.0-4P',protocols:['uart'],supplyRangeV:[4.5,5.5],logicRangeV:[3,3.6],driveLogicV:3.3,pins:pins(['gnd','vcc','rx','tx']),sourceIds}],device:{protocol:'uart',sourceIds}}}],edges:[{id:'wire',from:{nodeId:'host',portId:'out'},to:{nodeId:'resource',portId:'in'}}],sources:[{id:'synthetic-circuit',url:'https://example.org/synthetic-circuit'}]};
  assert.equal(analyzeConnectionTopology(plan).canConnect,true,'Explicit independent circuit evidence remains usable; catalog metadata is not its proof.');
  for(const mode of ['input-voltage','output-voltage','pin-map','source']){
    const changed=structuredClone(plan),port=changed.nodes[0].definition.ports[0];
    if(mode==='input-voltage')port.supplyRangeV=null;
    else if(mode==='output-voltage')changed.host.ports[0].voltageV=null;
    else if(mode==='pin-map')port.pins=[];
    else port.sourceIds=[];
    const result=analyzeConnectionTopology(changed);assert.equal(result.canConnect,false,mode);assert.equal(result.simulationSupport,'unavailable',mode);assert.notEqual(result.electricalCompatibility,'compatible',mode);
  }
});

test('private DIY voltage validation keeps its existing positive-number contract',()=>{
  const local=createLocalAccessory({id:'local:known-voltage',name:'Explicit DIY voltage',connector:{type:'custom',voltage:3.3}});
  assert.equal(validateLocalAccessory(local).valid,true);
  const changed={...local,connector:{...local.connector,voltage:null}};assert.equal(validateLocalAccessory(changed).valid,false);assert.ok(validateLocalAccessory(changed).errors.some(e=>e.code==='VOLTAGE'));
});

test('real catalog draft builder and planner do not promote unknown metadata to circuit facts',()=>{
  const item={...entry(),sku:'SYNTHETIC',visual:{modelUrl:'./assets/synthetic-unknown-voltage/model.json'},sources:[{title:'Synthetic link only',url:'https://example.org/synthetic-resource',checkedAt:'2026-11-28'}]};
  const fixture=JSON.parse(execFileSync('python',['-c',`
import importlib.util,json,sys
spec=importlib.util.spec_from_file_location('drafts',sys.argv[1]);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
entry=json.loads(sys.argv[2]);definitions=[];sources=[]
m.append_coverage_drafts({'accessories':[entry],'products':[]},definitions,[],sources,[])
assert len(definitions)==1
print(json.dumps({'definition':definitions[0],'sources':sources}))
`,fileURLToPath(new URL('./build-m5-accessory-connections.py',import.meta.url)),JSON.stringify(item)],{encoding:'utf8'}));
  const port=fixture.definition.ports[0];assert.equal(port.interfaceAudit.voltage,null);assert.equal(port.voltageV,undefined);assert.equal(port.supplyRangeV,undefined);assert.deepEqual(port.pins,[]);assert.deepEqual(port.protocols,[]);
  const published=JSON.parse(readFileSync(new URL('../web/platform/catalog/accessory-connections.json',import.meta.url))),host=published.hosts.find(x=>x.id==='m5stack-stopwatch-i2c');assert.ok(host);
  const data={hosts:[host],definitions:[fixture.definition],sources:[...published.sources,...fixture.sources]},plan={hostId:host.id,nodes:[{id:'resource',definitionId:item.id,parentId:host.id,fromPortId:'grove',toPortId:'in'}]};
  const graph=buildConnectionGraph(plan,data),result=analyzeConnectionTopology(graph);assert.equal(graph.nodes[0].definition.ports[0].interfaceAudit.voltage,null);assert.equal(result.canConnect,false);assert.equal(result.simulationSupport,'unavailable');assert.notEqual(result.electricalCompatibility,'compatible');
});
