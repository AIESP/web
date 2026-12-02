import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {analyzeConnectionTopology} from '../web/platform/connection-topology.js';

// Synthetic circuits exercise planner semantics; these are not hardware receipts.
const sourceIds=['synthetic-circuit'];
const sources=[{id:'synthetic-circuit',url:'https://example.org/synthetic-circuit'}];
const pins=(signals=['sda','scl','vcc','gnd'])=>signals.map((signal,index)=>({id:String(index+1),signal}));
const output=(id='a',overrides={})=>({id,direction:'out',connector:'HY2.0-4P',protocols:['i2c'],voltageV:5,logicV:3.3,receiveLogicRangeV:[3,3.6],receiveRangeV:[0,3.6],pins:pins().map((pin,index)=>({...pin,...(index<2?{gpio:10+index}:{})})),sourceIds,...overrides});
const input=(id='in',overrides={})=>({id,direction:'in',connector:'HY2.0-4P',protocols:['i2c'],supplyRangeV:[4.5,5.5],logicRangeV:[3,3.6],driveLogicV:3.3,pins:pins(),sourceIds,...overrides});
const device=(id,address=0x23,overrides={})=>({id,definition:{id,ports:[input()],device:{protocol:'i2c',addresses:[address],sourceIds},...overrides}});
const identity={'1':'1','2':'2','3':'3','4':'4'};
const hub=(id,kind='passive',overrides={})=>({id,definition:{id,ports:[input(),output('p1'),output('p2')],bridge:{kind,upstreamPortId:'in',downstreamPortIds:['p1','p2'],pinMaps:{p1:identity,p2:identity},sourceIds,...overrides}}});
const edge=(id,from,port,to,toPort='in')=>({id,from:{nodeId:from,portId:port},to:{nodeId:to,portId:toPort}});
const plan=(nodes,edges,overrides={})=>({host:{id:'host',ports:[output()]},nodes,edges,sources:structuredClone(sources),...overrides});
const codes=result=>result.diagnostics.map(item=>item.code);
const compatible=result=>assert.equal(result.electricalCompatibility,'compatible',JSON.stringify(result.diagnostics));

const sourceCircuit=id=>{
  const p=plan([device('light')],[edge('wire','host','a','light')]);
  p.sources[0].id=id;p.host.ports[0].sourceIds=[id];
  p.nodes[0].definition.ports[0].sourceIds=[id];p.nodes[0].definition.device.sourceIds=[id];
  return p;
};

test('catalog source identities do not invalidate an unrelated sourced circuit',()=>{
  const catalog=JSON.parse(readFileSync(new URL('../web/platform/catalog/accessory-connections.json',import.meta.url)));
  const schema=JSON.parse(readFileSync(new URL('../web/platform/schemas/knowledge.schema.json',import.meta.url)));
  const pattern=new RegExp(schema.$defs.sourceId.pattern);
  for(const source of catalog.sources)assert.match(source.id,pattern);
  const p=plan([device('light')],[edge('wire','host','a','light')]);p.sources.push(...catalog.sources);
  const result=analyzeConnectionTopology(p);assert.ok(!codes(result).includes('SOURCE'));compatible(result);
});

test('source metadata accepts its schema namespace and 160-character limit without changing the circuit',()=>{
  for(const id of ['Ab_1.0-tag',...[100,101,110,160].map(length=>'a'.repeat(length))]){
    const p=sourceCircuit(id),before=structuredClone(p),result=analyzeConnectionTopology(p);
    compatible(result);assert.equal(result.canConnect,true);assert.deepEqual(p,before);
  }
});

test('source metadata rejects invalid names and overlong identities',()=>{
  for(const id of ['',null,12,'_bad','-bad','a b','a/b','a\nb','a:b','来源','a'.repeat(161)]){
    const result=analyzeConnectionTopology(sourceCircuit(id));
    assert.ok(codes(result).includes('SOURCE'),JSON.stringify(id));assert.equal(result.canConnect,false);
  }
});

test('source metadata still requires unique identities and HTTPS URLs',()=>{
  const duplicate=sourceCircuit('a'.repeat(110));duplicate.sources.push({...duplicate.sources[0]});
  assert.ok(codes(analyzeConnectionTopology(duplicate)).includes('SOURCE'));
  for(const url of ['http://example.org/source','javascript:void(0)','not a URL']){
    const p=sourceCircuit('a'.repeat(110));p.sources[0].url=url;
    assert.ok(codes(analyzeConnectionTopology(p)).includes('SOURCE'));
  }
});

test('source metadata does not relax entity identity limits or electrical evidence',()=>{
  for(const [code,change]of [['HOST',p=>p.host.id='h'.repeat(101)],['NODE',p=>p.nodes[0].id='n'.repeat(101)],['PORT',p=>p.nodes[0].definition.ports[0].id='p'.repeat(101)],['ADAPTER',p=>p.adapters=[{id:'a'.repeat(101)}]]]){
    const p=sourceCircuit('a'.repeat(110));change(p);assert.ok(codes(analyzeConnectionTopology(p)).includes(code),code);
  }
  for(const change of [p=>p.sources[0].status='linked',p=>p.host.ports[0].pins=[]]){
    const p=sourceCircuit('a'.repeat(110));change(p);const result=analyzeConnectionTopology(p);
    assert.equal(result.electricalCompatibility,'unknown');assert.equal(result.canConnect,false);
  }
});

test('direct sourced connection separates electrical compatibility from unavailable simulation',()=>{
  const result=analyzeConnectionTopology(plan([device('light')],[edge('wire','host','a','light')]));
  compatible(result);assert.equal(result.canConnect,true);assert.equal(result.simulationSupport,'unavailable');assert.deepEqual(result.routes[0].viaNodeIds,[]);assert.deepEqual(result.routes[0].addresses,[0x23]);
});

test('host exposes multiple independent ports and does not apply manufacturer restrictions',()=>{
  const a=device('a'),b=device('b');a.definition.manufacturer='Other';b.definition.manufacturer='M5Stack';
  const result=analyzeConnectionTopology(plan([a,b],[edge('w1','host','a','a'),edge('w2','host','b','b')],{host:{id:'host',manufacturer:'Third brand',ports:[output(),output('b',{pins:pins().map((p,i)=>({...p,...(i<2?{gpio:20+i}:{})}))})]}}));
  compatible(result);assert.equal(result.routes.length,2);
});

test('a source-output accessory is rejected even with the same connector and voltage',()=>{
  const leaf=device('supply');leaf.definition.ports[0].powerRole='source';
  const p=plan([leaf],[edge('wire','host','a','supply')]);
  let result=analyzeConnectionTopology(p);
  assert.ok(codes(result).includes('POWER_SOURCE_CONFLICT'));assert.equal(result.canConnect,false);assert.equal(result.simulationSupport,'unavailable');
  p.host.ports[0].powerRole='source';delete p.host.ports[0].voltageV;
  result=analyzeConnectionTopology(p);assert.ok(codes(result).includes('POWER_SOURCE_CONFLICT'));
  p.host.ports[0].powerRole='unknown';
  result=analyzeConnectionTopology(p);assert.ok(!codes(result).includes('POWER_SOURCE_CONFLICT'));assert.ok(codes(result).includes('REVERSE_POWER_UNMODELED'));assert.equal(result.canConnect,false);
});

test('passive hubs and pin adapters do not authorize merging supply outputs',()=>{
  const supply=device('supply');supply.definition.ports[0].powerRole='source';
  const p=plan([hub('h1'),hub('h2'),supply],[edge('up','host','a','h1'),edge('mid','h1','p1','h2'),edge('power','h2','p1','supply')]);
  let result=analyzeConnectionTopology(p);
  assert.ok(result.diagnostics.some(d=>d.code==='POWER_SOURCE_CONFLICT'&&d.edgeId==='power'));assert.equal(result.canConnect,false);
  p.adapters=[{id:'identity',kind:'passive',fromConnector:'HY2.0-4P',toConnector:'HY2.0-4P',pinMap:identity,sourceIds}];p.edges[2].adapterId='identity';
  result=analyzeConnectionTopology(p);assert.ok(codes(result).includes('POWER_SOURCE_CONFLICT'));
  p.host.ports[0].powerRole='unknown';
  result=analyzeConnectionTopology(p);assert.ok(!codes(result).includes('POWER_SOURCE_CONFLICT'));assert.ok(codes(result).includes('REVERSE_POWER_UNMODELED'));
});

test('supply-role declarations are independent of tree direction and retain legacy loads',()=>{
  const p=plan([device('load')],[edge('wire','host','a','load')]);
  const before=analyzeConnectionTopology(p);compatible(before);
  p.host.ports[0].powerRole='source';p.nodes[0].definition.ports[0].powerRole='sink';
  assert.deepEqual(analyzeConnectionTopology(p),before);
  for(const role of ['unknown','sink']){p.host.ports[0].powerRole=role;const result=analyzeConnectionTopology(p);assert.equal(result.electricalCompatibility,'unknown');assert.equal(result.canConnect,false);}
  p.host.ports[0].powerRole='bidirectional';assert.ok(codes(analyzeConnectionTopology(p)).includes('POWER_ROLE'));
  p.host.ports[0].powerRole='source';p.nodes[0].definition.ports[0].powerRole='unknown';assert.equal(analyzeConnectionTopology(p).electricalCompatibility,'unknown');
});

test('nested passive hubs retain host nets and permit different I2C addresses',()=>{
  const result=analyzeConnectionTopology(plan([hub('h1'),hub('h2'),device('light'),device('env',0x44)],[edge('w1','host','a','h1'),edge('w2','h1','p1','h2'),edge('w3','h2','p1','light'),edge('w4','h1','p2','env')]));
  compatible(result);assert.deepEqual(result.routes.find(x=>x.nodeId==='light').viaNodeIds,['h1','h2']);assert.equal(result.routes.find(x=>x.nodeId==='env').i2cBus,result.routes.find(x=>x.nodeId==='light').i2cBus);
});

test('parallel duplicate addresses remain conflicts across nested hubs',()=>{
  const result=analyzeConnectionTopology(plan([hub('h1'),hub('h2'),device('one'),device('two')],[edge('w1','host','a','h1'),edge('w2','h1','p1','h2'),edge('w3','h2','p1','one'),edge('w4','h1','p2','two')]));
  assert.equal(result.electricalCompatibility,'incompatible');assert.ok(codes(result).includes('I2C_ADDRESS_CONFLICT'));assert.equal(result.edges.find(e=>e.id==='w3').electricalCompatibility,'incompatible');
});

test('a partial I2C footprint preserves definite fixed-address conflicts and never implies complete compatibility',()=>{
  const partial=device('partial',0x14);partial.definition.device.addressesComplete=false;
  let result=analyzeConnectionTopology(plan([hub('h'),partial,device('fixed',0x14)],[edge('up','host','a','h'),edge('left','h','p1','partial'),edge('right','h','p2','fixed')]));
  assert.ok(codes(result).includes('I2C_ADDRESS_UNKNOWN'));assert.ok(codes(result).includes('I2C_ADDRESS_CONFLICT'));assert.equal(result.canConnect,false);
  result=analyzeConnectionTopology(plan([partial],[edge('wire','host','a','partial')]));assert.equal(result.electricalCompatibility,'unknown');assert.equal(result.simulationSupport,'unavailable');
  partial.definition.device.addresses=[];result=analyzeConnectionTopology(plan([partial],[edge('wire','host','a','partial')]));assert.equal(result.electricalCompatibility,'unknown');
  partial.definition.device.addresses=[0x14];partial.definition.device.addressesComplete=true;compatible(analyzeConnectionTopology(plan([partial],[edge('wire','host','a','partial')])));
  partial.definition.device.addressesComplete='true';assert.ok(codes(analyzeConnectionTopology(plan([partial],[edge('wire','host','a','partial')]))).includes('I2C_ADDRESS_DECLARATION'));
});

test('unknown address settings do not hide a known SDA/GPIO driver conflict',()=>{
  const partial=device('partial');partial.definition.device.addresses=[];partial.definition.device.addressesComplete=false;
  const gpio={id:'gpio',definition:{ports:[input('in',{protocols:['gpio'],pins:pins(['signal1','signal2','vcc','gnd'])})],device:{protocol:'gpio',signals:[{signal:'signal1',mode:'output'}],sourceIds}}};
  const p=plan([partial,gpio],[edge('i2c','host','a','partial'),edge('digital','host','b','gpio')],{host:{id:'host',ports:[output(),output('b',{protocols:['gpio'],pins:pins(['signal1','signal2','vcc','gnd']).map((pin,i)=>({...pin,...(i<2?{gpio:10+i}:{})}))})]}});
  assert.ok(codes(analyzeConnectionTopology(p)).includes('SIGNAL_CONTENTION'));
});

test('separate exclusive mux channels isolate duplicate addresses while mux occupies upstream address',()=>{
  const nodes=[hub('mux','i2c-mux',{muxAddress:0x70,selection:'exclusive'}),device('one'),device('two')];
  const edges=[edge('w1','host','a','mux'),edge('w2','mux','p1','one'),edge('w3','mux','p2','two')];
  compatible(analyzeConnectionTopology(plan(nodes,edges)));
  nodes[1].definition.device.addresses=[0x70];const conflict=analyzeConnectionTopology(plan(nodes,edges));assert.ok(codes(conflict).includes('I2C_ADDRESS_CONFLICT'));
});

test('multi-channel mux selection does not promise isolation',()=>{
  const result=analyzeConnectionTopology(plan([hub('mux','i2c-mux',{muxAddress:0x70}),device('one'),device('two')],[edge('w1','host','a','mux'),edge('w2','mux','p1','one'),edge('w3','mux','p2','two')]));
  assert.ok(codes(result).includes('MUX_MULTICHANNEL'));assert.ok(codes(result).includes('I2C_ADDRESS_CONFLICT'));assert.equal(result.canConnect,false);
});

test('same exclusive branch still rejects duplicate addresses',()=>{
  const result=analyzeConnectionTopology(plan([hub('mux','i2c-mux',{muxAddress:0x70,selection:'exclusive'}),hub('h'),device('one'),device('two')],[edge('w1','host','a','mux'),edge('w2','mux','p1','h'),edge('w3','h','p1','one'),edge('w4','h','p2','two')]));assert.ok(codes(result).includes('I2C_ADDRESS_CONFLICT'));
});

test('GPIO modules on separate hub signal wires coexist; push-pull contention fails',()=>{
  const gp=pins(['signal1','signal2','vcc','gnd']);
  const h=hub('h');h.definition.ports=h.definition.ports.map(p=>({...p,protocols:['gpio'],pins:gp}));
  const gpio=(id,signal)=>({id,definition:{ports:[input('in',{protocols:['gpio'],pins:gp})],device:{protocol:'gpio',signals:[{signal,mode:'output'}],sourceIds}}});
  const p=plan([h,gpio('button','signal1'),gpio('pir','signal2')],[edge('w1','host','a','h'),edge('w2','h','p1','button'),edge('w3','h','p2','pir')],{host:{id:'host',ports:[output('a',{protocols:['gpio'],pins:gp.map((p,i)=>({...p,...(i<2?{gpio:10+i}:{})}))})]}});
  compatible(analyzeConnectionTopology(p));p.nodes[2].definition.device.signals[0].signal='signal1';const bad=analyzeConnectionTopology(p);assert.ok(codes(bad).includes('SIGNAL_CONTENTION'));assert.equal(bad.canConnect,false);
});

test('I2C and GPIO output cannot independently drive a shared host pin',()=>{
  const p=plan([device('sensor'),{id:'digital',definition:{ports:[input('in',{protocols:['gpio'],pins:pins(['signal1','signal2','vcc','gnd'])})],device:{protocol:'gpio',signals:[{signal:'signal1',mode:'output'}],sourceIds}}}],[edge('w1','host','a','sensor'),edge('w2','host','b','digital')],{host:{id:'host',ports:[output(),output('b',{protocols:['gpio'],pins:pins(['signal1','signal2','vcc','gnd']).map((p,i)=>({...p,...(i<2?{gpio:10+i}:{})}))})]}});
  assert.ok(codes(analyzeConnectionTopology(p)).includes('SIGNAL_CONTENTION'));
});

test('passive Qwiic adapter maps pins but does not convert 5V to 3.3V',()=>{
  const leaf=device('qwiic');leaf.definition.ports=[input('in',{connector:'JST-SH-4P-1mm',supplyRangeV:[3,3.6],pins:pins(['gnd','vcc','sda','scl'])})];
  const p=plan([leaf],[{...edge('w1','host','a','qwiic'),adapterId:'qwiic-grove'}],{adapters:[{id:'qwiic-grove',kind:'passive',fromConnector:'HY2.0-4P',toConnector:'JST-SH-4P-1mm',pinMap:{'1':'3','2':'4','3':'2','4':'1'},sourceIds}]});
  assert.ok(codes(analyzeConnectionTopology(p)).includes('SUPPLY_VOLTAGE'));p.host.ports[0].voltageV=3.3;compatible(analyzeConnectionTopology(p));delete p.edges[0].adapterId;assert.ok(codes(analyzeConnectionTopology(p)).includes('CONNECTOR_MISMATCH'));
});

test('bad adapter pin mapping, unsupported active adapters and wrong logic levels fail closed',()=>{
  const p=plan([device('sensor')],[{...edge('w1','host','a','sensor'),adapterId:'a'}],{adapters:[{id:'a',kind:'passive',fromConnector:'HY2.0-4P',toConnector:'HY2.0-4P',pinMap:{...identity,'1':'4','4':'1'},sourceIds}]});
  assert.ok(codes(analyzeConnectionTopology(p)).includes('PIN_SIGNAL'));
  p.adapters[0].pinMap=identity;p.adapters[0].kind='level-shifter';assert.equal(analyzeConnectionTopology(p).electricalCompatibility,'unknown');
  p.adapters[0].kind='passive';p.host.ports[0].logicV=5;assert.ok(codes(analyzeConnectionTopology(p)).includes('LOGIC_VOLTAGE'));
});

test('unknown evidence, missing electrical ratings, forwarding maps and device address stay unknown',()=>{
  const variants=[p=>p.nodes[0].definition.ports[0].sourceIds=[],p=>p.sources[0]={...p.sources[0],status:'linked'},p=>delete p.host.ports[0].voltageV,p=>delete p.nodes[0].definition.device.addresses];
  for(const mutate of variants){const p=plan([device('sensor')],[edge('w1','host','a','sensor')]);mutate(p);const result=analyzeConnectionTopology(p);assert.equal(result.electricalCompatibility,'unknown',JSON.stringify(result));assert.equal(result.canConnect,false);assert.equal(result.simulationSupport,'unavailable');}
  const h=hub('h');delete h.definition.bridge.pinMaps;const result=analyzeConnectionTopology(plan([h,device('sensor')],[edge('w1','host','a','h'),edge('w2','h','p1','sensor')]));assert.ok(codes(result).includes('BRIDGE_PIN_MAP_UNKNOWN'));assert.equal(result.canConnect,false);
});

test('unknown endpoints, occupied sockets and multiple upstream paths are rejected',()=>{
  const p=plan([device('one'),device('two')],[edge('w1','host','a','one'),edge('w2','host','a','two')]);const result=analyzeConnectionTopology(p);assert.ok(codes(result).includes('SOCKET_OCCUPIED'));assert.equal(result.edges[0].electricalCompatibility,'incompatible');
  p.edges[1].to.nodeId='missing';assert.ok(codes(analyzeConnectionTopology(p)).includes('ENDPOINT'));
  p.edges[1]=edge('w2','host','a','one');assert.ok(codes(analyzeConnectionTopology(p)).includes('MULTIPLE_UPSTREAM'));
});

test('disconnected cycles, reversed directions and bounded depth terminate with diagnostics',()=>{
  const p=plan([hub('a'),hub('b')],[edge('w1','a','p1','b'),edge('w2','b','p1','a')]);assert.ok(codes(analyzeConnectionTopology(p)).includes('CYCLE'));
  const direct=plan([device('leaf')],[edge('w','host','a','leaf')]);direct.host.ports[0].direction='in';assert.ok(codes(analyzeConnectionTopology(direct)).includes('PORT_DIRECTION'));
  const deep=plan([hub('a'),device('leaf')],[edge('w1','host','a','a'),edge('w2','a','p1','leaf')],{limits:{maxDepth:1}});assert.ok(codes(analyzeConnectionTopology(deep)).includes('DEPTH_LIMIT'));
  assert.ok(codes(analyzeConnectionTopology({...direct,limits:{maxNodes:1},nodes:[device('a'),device('b')]})).includes('TOPOLOGY_LIMIT'));
});

test('chain forwarding regenerates serial links without claiming passive I2C expansion',()=>{
  const chainPins=pins(['tx','rx','vcc','gnd']);
  const ci=id=>input(id,{protocols:['chain'],pins:pins(['rx','tx','vcc','gnd'])});const co=id=>output(id,{protocols:['chain'],pins:chainPins});
  const a={id:'a',definition:{ports:[ci('in'),co('out')],device:{protocol:'chain',sourceIds},bridge:{kind:'chain',upstreamPortId:'in',downstreamPortIds:['out'],pinMaps:{out:identity},sourceIds}}};
  const b={id:'b',definition:{ports:[ci('in')],device:{protocol:'chain',sourceIds}}};
  const p=plan([a,b],[edge('w1','host','a','a'),edge('w2','a','out','b')],{host:{id:'host',ports:[co('a')]}});compatible(analyzeConnectionTopology(p));
  p.nodes[0].definition.bridge.downstreamPortIds.push('another');assert.ok(codes(analyzeConnectionTopology(p)).includes('CHAIN_BRANCH'));
  p.nodes[0].definition.bridge.downstreamPortIds=['out'];p.nodes[1].definition.ports[0].protocols=['i2c'];assert.ok(codes(analyzeConnectionTopology(p)).includes('PROTOCOL_MISMATCH'));
});

test('a passive serial extension retains root conductors without claiming an enumerated device',()=>{
  const ci=id=>input(id,{protocols:['chain'],pins:pins(['rx','tx','vcc','gnd'])});
  const co=id=>output(id,{protocols:['chain'],pins:pins(['tx','rx','vcc','gnd'])});
  const extension={id:'extension',definition:{ports:[ci('in'),co('out')],bridge:{kind:'passive-series',upstreamPortId:'in',downstreamPortIds:['out'],pinMaps:{out:identity},sourceIds}}};
  const leaf={id:'leaf',definition:{ports:[ci('in')],device:{protocol:'chain',sourceIds}}};
  const p=plan([extension,leaf],[edge('w1','host','a','extension'),edge('w2','extension','out','leaf')],{host:{id:'host',ports:[co('a')]}});
  const result=analyzeConnectionTopology(p);compatible(result);
  assert.deepEqual(result.routes[1].nets,result.routes[0].nets);
  assert.deepEqual(result.routes[1].viaNodeIds,['extension']);
  assert.equal(result.routes[0].addresses,undefined);
  assert.equal(result.simulationSupport,'unavailable');
  // An active repeater creates fresh link nets; the passive case must not.
  extension.definition.bridge.kind='chain';extension.definition.device={protocol:'chain',sourceIds};
  const active=analyzeConnectionTopology(p);compatible(active);assert.notEqual(active.routes[1].nets['1'],active.routes[0].nets['1']);
});

test('a passive serial extension cannot branch, swap data paths, convert voltage or translate I2C',()=>{
  const ci=id=>input(id,{protocols:['chain'],pins:pins(['rx','tx','vcc','gnd'])});
  const co=id=>output(id,{protocols:['chain'],pins:pins(['tx','rx','vcc','gnd'])});
  const extension={id:'extension',definition:{ports:[ci('in'),co('out')],bridge:{kind:'passive-series',upstreamPortId:'in',downstreamPortIds:['out'],pinMaps:{out:identity},sourceIds}}};
  const leaf={id:'leaf',definition:{ports:[ci('in')],device:{protocol:'chain',sourceIds}}};
  const p=plan([extension,leaf],[edge('w1','host','a','extension'),edge('w2','extension','out','leaf')],{host:{id:'host',ports:[co('a')]}});
  extension.definition.bridge.downstreamPortIds.push('another');assert.ok(codes(analyzeConnectionTopology(p)).includes('SERIES_BRANCH'));
  extension.definition.bridge.downstreamPortIds=['out'];extension.definition.bridge.pinMaps.out={...identity,'1':'2','2':'1'};assert.ok(codes(analyzeConnectionTopology(p)).includes('BRIDGE_SIGNAL_MAP'));
  extension.definition.bridge.pinMaps.out=identity;extension.definition.ports[1].voltageV=3.3;assert.ok(codes(analyzeConnectionTopology(p)).includes('PASSIVE_VOLTAGE_TRANSFORM'));
  extension.definition.ports[1].voltageV=5;extension.definition.ports[1].protocols=['i2c'];leaf.definition.ports[0].protocols=['i2c'];leaf.definition.device={protocol:'i2c',addresses:[0x23],sourceIds};assert.ok(codes(analyzeConnectionTopology(p)).includes('SERIES_PROTOCOL'));
  extension.definition.ports[1].protocols=['chain'];leaf.definition.ports[0].protocols=['chain'];leaf.definition.device={protocol:'chain',sourceIds};delete extension.definition.bridge.pinMaps;
  assert.equal(analyzeConnectionTopology(p).electricalCompatibility,'unknown');
});

test('exact simulation capability requires host port and complete ancestry; model status alone is insufficient',()=>{
  const p=plan([hub('h'),device('sensor')],[edge('w1','host','a','h'),edge('w2','h','p1','sensor')]);p.nodes[1].definition.simulation={status:'implemented'};
  assert.equal(analyzeConnectionTopology(p).routes[1].simulationSupport,'unavailable');
  p.simulationRoutes=[{nodeId:'h',hostPortId:'a',viaNodeIds:[],status:'implemented'},{nodeId:'sensor',hostPortId:'a',viaNodeIds:[],status:'implemented'}];assert.equal(analyzeConnectionTopology(p).simulationSupport,'unavailable');
  p.simulationRoutes[1].viaNodeIds=['h'];p.simulationRoutes[1].status='partial';assert.equal(analyzeConnectionTopology(p).simulationSupport,'partial');
  p.nodes[1].definition.ports[0].sourceIds=[];assert.equal(analyzeConnectionTopology(p).simulationSupport,'unavailable');
});

test('malformed data and missing host produce diagnostics without pretending a connection',()=>{
  for(const p of [null,{}, {host:{id:'host'},nodes:'bad'}, {host:{id:'host'},nodes:[null],edges:[null]}])assert.equal(analyzeConnectionTopology(p).canConnect,false);
});


test('UART and chain wires must mate TX with RX, not two TX drivers',()=>{
  const leaf={id:'serial',definition:{ports:[input('in',{protocols:['uart'],pins:pins(['tx','rx','vcc','gnd'])})],device:{protocol:'uart',sourceIds}}};
  const p=plan([leaf],[edge('wire','host','a','serial')],{host:{id:'host',ports:[output('a',{protocols:['uart'],pins:pins(['tx','rx','vcc','gnd'])})]}});
  assert.ok(codes(analyzeConnectionTopology(p)).includes('PIN_SIGNAL'));
  leaf.definition.ports[0].pins=pins(['rx','tx','vcc','gnd']);compatible(analyzeConnectionTopology(p));
});

test('a transparent hub cannot relabel SCL as SDA or convert supply levels',()=>{
  const h=hub('h');h.definition.bridge.pinMaps={p1:{...identity,'1':'2','2':'1'},p2:identity};
  const p=plan([h,device('sensor')],[edge('w1','host','a','h'),edge('w2','h','p1','sensor')]);
  assert.ok(codes(analyzeConnectionTopology(p)).includes('BRIDGE_SIGNAL_MAP'));
  h.definition.bridge.pinMaps.p1=identity;h.definition.ports[1].voltageV=3.3;assert.ok(codes(analyzeConnectionTopology(p)).includes('PASSIVE_VOLTAGE_TRANSFORM'));
});


test('accessory-driven logic checks receiver tolerance in the reverse direction',()=>{
  const leaf={id:'button',definition:{ports:[input('in',{protocols:['gpio'],pins:pins(['signal1','signal2','vcc','gnd'])})],device:{protocol:'gpio',signals:[{signal:'signal1',mode:'output'}],sourceIds}}};
  const p=plan([leaf],[edge('w','host','a','button')],{host:{id:'host',ports:[output('a',{protocols:['gpio'],pins:pins(['signal1','signal2','vcc','gnd'])})]}});
  compatible(analyzeConnectionTopology(p));leaf.definition.ports[0].driveLogicV=5;assert.ok(codes(analyzeConnectionTopology(p)).includes('REVERSE_LOGIC_VOLTAGE'));
  delete leaf.definition.ports[0].driveLogicV;assert.equal(analyzeConnectionTopology(p).electricalCompatibility,'unknown');
});

test('analog outputs require a known entire voltage range within receiver limits',()=>{
  const leaf={id:'angle',definition:{ports:[input('in',{protocols:['gpio'],pins:pins(['signal1','signal2','vcc','gnd']),driveRangeV:[0,3.3]})],device:{protocol:'gpio',signals:[{signal:'signal2',mode:'analog-output'}],sourceIds}}};
  const p=plan([leaf],[edge('w','host','a','angle')],{host:{id:'host',ports:[output('a',{protocols:['gpio'],pins:pins(['signal1','signal2','vcc','gnd'])})]}});
  compatible(analyzeConnectionTopology(p));leaf.definition.ports[0].driveRangeV=[0,5];assert.ok(codes(analyzeConnectionTopology(p)).includes('REVERSE_ANALOG_VOLTAGE'));
  delete p.host.ports[0].receiveRangeV;assert.equal(analyzeConnectionTopology(p).electricalCompatibility,'unknown');
});

test('a Chain node MCU side-channel stays unknown without inheriting the serial forwarding circuit',()=>{
  const chainIn=input('in',{protocols:['chain'],pins:pins(['rx','tx','vcc','gnd'])});
  const chainOut=output('out',{protocols:['chain'],pins:pins(['tx','rx','vcc','gnd'])});
  const side={id:'unit',direction:'out',connector:'HY2.0-4P',voltageV:5,forwarding:'mcu-side-channel',sourceIds};
  const bridge={id:'chain',definition:{ports:[chainIn,chainOut,side],device:{protocol:'chain',sourceIds},bridge:{kind:'chain',upstreamPortId:'in',downstreamPortIds:['out'],pinMaps:{out:identity},sourceIds}}};
  const gpio={id:'button',definition:{ports:[input('in',{protocols:['gpio'],pins:pins(['signal1','signal2','vcc','gnd'])})],device:{protocol:'gpio',signals:[{signal:'signal2',mode:'open-drain'}],sourceIds}}};
  const p=plan([bridge,gpio],[edge('w1','host','a','chain'),edge('w2','chain','unit','button')],{host:{id:'host',ports:[output('a',{protocols:['chain'],pins:pins(['tx','rx','vcc','gnd'])})]}});
  const result=analyzeConnectionTopology(p);assert.equal(result.electricalCompatibility,'unknown');assert.equal(result.simulationSupport,'unavailable');assert.ok(codes(result).includes('BRIDGE_UNKNOWN'));assert.ok(!codes(result).includes('BRIDGE_PORT'));assert.ok(!codes(result).includes('CHAIN_PROTOCOL'));assert.ok(!codes(result).includes('CABLE_PIN_MAP'));
  // Unknown MCU behavior cannot suppress a known wrong supply or connector.
  side.voltageV=12;assert.ok(codes(analyzeConnectionTopology(p)).includes('SUPPLY_VOLTAGE'));
  side.voltageV=5;side.connector='other-connector';assert.ok(codes(analyzeConnectionTopology(p)).includes('CONNECTOR_MISMATCH'));
});

test('missing pin-map evidence stays unknown while an explicitly wrong mapping is incompatible',()=>{
  for(const unknownSide of ['host','accessory']){
    const p=plan([device('sensor')],[edge('wire','host','a','sensor')]);
    if(unknownSide==='host')delete p.host.ports[0].pins;else delete p.nodes[0].definition.ports[0].pins;
    const result=analyzeConnectionTopology(p);assert.equal(result.electricalCompatibility,'unknown');assert.ok(codes(result).includes('PIN_MAP_UNKNOWN'));assert.ok(!codes(result).includes('CABLE_PIN_MAP'));
  }
  const p=plan([device('sensor')],[{...edge('wire','host','a','sensor'),adapterId:'map'}],{adapters:[{id:'map',kind:'passive',fromConnector:'HY2.0-4P',toConnector:'HY2.0-4P',sourceIds}]});
  const missing=analyzeConnectionTopology(p);assert.equal(missing.electricalCompatibility,'unknown');assert.ok(codes(missing).includes('ADAPTER_PIN_MAP_UNKNOWN'));assert.ok(!codes(missing).includes('CABLE_PIN_MAP'));
  p.adapters[0].pinMap={...identity,'1':'2','2':'1'};assert.equal(analyzeConnectionTopology(p).electricalCompatibility,'incompatible');assert.ok(codes(analyzeConnectionTopology(p)).includes('PIN_SIGNAL'));
  p.adapters[0].pinMap={'1':'2','2':'2'};delete p.nodes[0].definition.ports[0].pins;const duplicate=analyzeConnectionTopology(p);assert.equal(duplicate.electricalCompatibility,'incompatible');assert.ok(codes(duplicate).includes('CABLE_PIN_MAP'));
});
