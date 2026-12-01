import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {analyzeConnectionTopology} from '../web/platform/connection-topology.js';
import {definitionWithAddressOption} from '../web/platform/accessory-planner.js';

const read = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)));
const data = read('web/platform/catalog/accessory-connections.json');
const accessories = read('web/platform/catalog/accessories.json').items;
const products = read('web/platform/catalog/products.json').items;
const exclusions = new Set(read('docs/platform/research/m5-accessory-resource-scope-20261126.json').newStandaloneModelExcludedSkus);
const analyze = (host, definition, fromPortId) => analyzeConnectionTopology({host, nodes:[{id:'module',definition}],
  edges:[{id:'wire',from:{nodeId:host.id,portId:fromPortId},to:{nodeId:'module',portId:'in'}}],sources:data.sources});

test('PaHub configured addresses resolve only the mux own-address collision and keep multi-channel conflicts',()=>{
 const modulePath=fileURLToPath(new URL('./build-m5-accessory-connections.py',import.meta.url)),snapshotPath=fileURLToPath(new URL('../docs/platform/research/m5-pahub-address-options-20261126.json',import.meta.url));
 const fixture=JSON.parse(execFileSync('python',['-c',`
import importlib.util,json,sys,copy,tempfile,pathlib
spec=importlib.util.spec_from_file_location('mux',sys.argv[1]);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
row=json.load(open(sys.argv[2]));data=json.load(open(sys.argv[3]));base=next(d for d in data['definitions'] if d.get('sku')=='U040-B-V21');before=copy.deepcopy(base)
definition,receipts=m.reviewed_mux_address_options(base,row['entry'],row['knowledge']);assert base==before
with tempfile.TemporaryDirectory() as folder:
 m.PLATFORM=pathlib.Path(folder);(m.PLATFORM/'mux.json').write_text(json.dumps(row['knowledge']))
 entry={**row['entry'],'knowledgeUrl':'./mux.json'};definitions=[copy.deepcopy(base)];sources=[]
 m.append_reviewed_mux_options({'accessories':[entry]},definitions,sources)
 assert definitions==[definition] and sources==receipts
rejected=[]
for mode in ['chip','range','default','switch-method','linked-source','source-hash','missing-source','definition-sku','bridge-kind','configured-default','port-count']:
 knowledge=copy.deepcopy(row['knowledge']);d=copy.deepcopy(base);facts={f['id']:f for f in knowledge['facts']}
 if mode=='chip': facts['identity']['value']['controller']='PCA9546A'
 elif mode=='range': facts['mux-address']['value']['range']=['0x70','0x7F']
 elif mode=='default': facts['mux-address']['value']['default']='0x71'
 elif mode=='switch-method': facts['mux-address']['value']['selection']='unknown orientation'
 elif mode=='linked-source': knowledge['sources'][0]['status']='linked'
 elif mode=='source-hash': knowledge['sources'][0]['sha256']='unknown'
 elif mode=='missing-source': knowledge['sources']=[]
 elif mode=='definition-sku': d['sku']='U040'
 elif mode=='bridge-kind': d['bridge']['kind']='passive'
 elif mode=='configured-default': d['bridge']['muxAddress']=113
 else: d['bridge']['downstreamPortIds'].pop()
 try: m.reviewed_mux_address_options(d,row['entry'],knowledge)
 except ValueError: rejected.append(mode)
print(json.dumps({'definition':definition,'sources':receipts,'rejected':rejected}))
`,modulePath,snapshotPath,fileURLToPath(new URL('../web/platform/catalog/accessory-connections.json',import.meta.url))],{encoding:'utf8'}));
 assert.equal(fixture.rejected.length,11);
 const mux=fixture.definition,sources=[...new Map([...data.sources,...fixture.sources].map(s=>[s.id,s])).values()],context={...data,sources};
 assert.equal(mux.bridge.muxAddress,0x70);assert.equal(mux.bridge.selection,'multiple');assert.deepEqual(mux.addressOptions.map(o=>o.muxAddress),[112,113,114,115,116,117,118,119]);
 const selected=definitionWithAddressOption(mux,'mux-71',context),host=data.hosts.find(h=>h.id==='m5stack-stopwatch-i2c');
 assert.equal(selected.bridge.selection,'multiple');assert.equal(mux.bridge.muxAddress,0x70);
 const branch=(definition,leaves)=>analyzeConnectionTopology({host,sources,nodes:[{id:'mux',definition},...leaves.map((definition,i)=>({id:'leaf-'+i,definition}))],edges:[{id:'up',from:{nodeId:host.id,portId:'grove'},to:{nodeId:'mux',portId:'in'}},...leaves.map((_,i)=>({id:'down-'+i,from:{nodeId:'mux',portId:'port-'+(i+1)},to:{nodeId:'leaf-'+i,portId:'in'}}))]});
 const env=data.definitions.find(d=>d.sku==='U001-C'),co2a=data.definitions.find(d=>d.sku==='U103'),co2b=data.definitions.find(d=>d.sku==='U104');
 assert.ok(branch(mux,[env]).diagnostics.some(d=>d.code==='I2C_ADDRESS_CONFLICT'&&d.address===0x70));
 const changed=branch(selected,[env]);assert.ok(!changed.diagnostics.some(d=>d.code==='I2C_ADDRESS_CONFLICT'));assert.equal(changed.electricalCompatibility,'unknown');assert.equal(changed.simulationSupport,'unavailable');
 const repeated=branch(selected,[co2a,co2b]);assert.ok(repeated.diagnostics.some(d=>d.code==='I2C_ADDRESS_CONFLICT'&&d.address===0x62));assert.ok(repeated.diagnostics.some(d=>d.code==='MUX_MULTICHANNEL'));assert.equal(repeated.canConnect,false);
});

test('reviewed U125 power output cannot become a 5 V load or merge through passive hubs',()=>{
  const modulePath=fileURLToPath(new URL('./build-m5-accessory-connections.py',import.meta.url));
  const snapshotPath=fileURLToPath(new URL('../docs/platform/research/m5-power-source-circuit-20261126.json',import.meta.url));
  const fixture=JSON.parse(execFileSync('python',['-c',`
import importlib.util,json,sys,copy
spec=importlib.util.spec_from_file_location('power',sys.argv[1]);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
row=json.load(open(sys.argv[2]));entry=row['entry'];knowledge=row['knowledge'];before=copy.deepcopy(knowledge)
definition,receipts=m.reviewed_power_source_plan(entry,knowledge);assert knowledge==before
rejected=[]
for mode in ['load','i2c','pass-through','input-voltage','output-voltage','pin-role','controller','linked','missing-source','missing-hash','missing-bytes','missing-time']:
 changed=copy.deepcopy(knowledge);facts={f['id']:f for f in changed['facts']}
 if mode=='load': facts['grove-interface']['value']['red']='5V INPUT'
 elif mode=='i2c': facts['grove-interface']['value']['i2c']=True
 elif mode=='pass-through': facts['grove-interface']['value']['passThrough']=True
 elif mode=='input-voltage': facts['electrical-boundaries']['value']['inputV']=[3.3,5]
 elif mode=='output-voltage': facts['electrical-boundaries']['value']['outputV']=3.3
 elif mode=='pin-role': facts['electrical-boundaries']['value']['grove']['yellow']='SDA'
 elif mode=='controller': facts['identity']['value']['controller']='UNKNOWN'
 elif mode=='linked': changed['sources'][0]['status']='linked'
 elif mode=='missing-source': changed['sources']=[]
 elif mode=='missing-hash': changed['sources'][0].pop('sha256')
 elif mode=='missing-bytes': changed['sources'][0].pop('bytes')
 else: changed['sources'][0].pop('fetchedAt')
 try: m.reviewed_power_source_plan(entry,changed)
 except ValueError: rejected.append(mode)
print(json.dumps({'definition':definition,'sources':receipts,'rejected':rejected}))
`,modulePath,snapshotPath],{encoding:'utf8'}));
  assert.equal(fixture.rejected.length,12);
  const definition=fixture.definition,port=definition.ports[0],sources=[...data.sources,...fixture.sources];
  assert.equal(port.powerRole,'source');assert.equal(port.supplyRangeV,undefined);assert.deepEqual(port.protocols,[]);
  assert.equal(definition.bridge,undefined);assert.equal(definition.device,undefined);assert.equal(definition.simulation.status,'unavailable');
  assert.deepEqual(port.pins.filter(p=>['yellow','white'].includes(p.id)).map(p=>p.signal),['not-connected','not-connected']);
  const host=structuredClone(data.hosts.find(h=>h.id==='m5stack-stopwatch-i2c'));
  const hub=data.definitions.find(d=>d.sku==='U006'&&d.ports[0].protocols.includes('i2c'));
  const direct=()=>analyzeConnectionTopology({host,sources,nodes:[{id:'power',definition}],edges:[{id:'wire',from:{nodeId:host.id,portId:'grove'},to:{nodeId:'power',portId:'in'}}]});
  let result=direct();assert.ok(result.diagnostics.some(d=>d.code==='POWER_SOURCE_CONFLICT'));assert.equal(result.canConnect,false);
  result=analyzeConnectionTopology({host,sources,nodes:[{id:'hub',definition:hub},{id:'power',definition}],edges:[{id:'up',from:{nodeId:host.id,portId:'grove'},to:{nodeId:'hub',portId:'in'}},{id:'merge',from:{nodeId:'hub',portId:'port-1'},to:{nodeId:'power',portId:'in'}}]});
  assert.ok(result.diagnostics.some(d=>d.code==='POWER_SOURCE_CONFLICT'&&d.edgeId==='merge'));assert.equal(result.simulationSupport,'unavailable');
  const hostPort=host.ports.find(p=>p.id==='grove');delete hostPort.voltageV;
  result=direct();assert.ok(!result.diagnostics.some(d=>d.code==='POWER_SOURCE_CONFLICT'));assert.ok(result.diagnostics.some(d=>d.code==='REVERSE_POWER_UNMODELED'));assert.equal(result.canConnect,false);
});

test('each modeled non-DIY accessory can be selected in a connection plan without a native route claim', () => {
  const ids = new Set(data.definitions.map(d => d.catalogId || d.id));
  for (const entry of accessories.filter(a => a.visual?.modelUrl && !exclusions.has(a.sku))) {
    assert.ok(ids.has(entry.id), 'missing ' + entry.sku);
  }
  for (const draft of data.definitions.filter(d => d.coverageDraft)) {
    assert.equal(draft.simulation.status,'unavailable');
    assert.ok(draft.ports.every(p => p.pins.length === 0));
    assert.ok(!draft.device?.addresses);
  }
});

test('an ATOMIC model and a host pin table remain an unknown electrical connection', () => {
  const host = data.hosts.find(h => h.id === 'm5stack-c123:physical-draft');
  const definition = data.definitions.find(d => d.sku === 'A149');
  const port = host.ports.find(p => p.id === 'atomic-bus');
  const original = products.find(p => p.id === host.productId).interfaces.find(i => i.id === port.id);
  // Visual anchors and added CAD/photo references do not grant an electrical
  // map. Keep every pin-table fact exact while allowing those observations.
  for (const field of ['id','name','type','external','pins','notes','pinMapReference']) assert.deepEqual(port.interfaceAudit[field],original[field],field);
  for (const source of port.interfaceAudit.sourceIds) assert.ok(original.sourceIds.includes(source),'The original pin-table source remains referenced');
  assert.equal(port.interfaceAudit.pins.length,9);
  assert.deepEqual(port.pins,[]);
  assert.deepEqual(port.protocols,[]);
  assert.equal(port.voltageV,undefined);
  const result = analyze(host,definition,port.id);
  assert.equal(result.electricalCompatibility,'unknown');
  assert.equal(result.canConnect,false);
  assert.equal(result.simulationSupport,'unavailable');
});

test('cross-brand physical declarations are indexed without a compatibility whitelist', () => {
  const host = data.hosts.find(h => h.id === 'lilygo-t-deck:physical-draft');
  const result = analyze(host,data.definitions.find(d => d.sku === 'U025'),'grove');
  assert.equal(result.electricalCompatibility,'unknown');
  assert.equal(result.canConnect,false);
  assert.equal(result.simulationSupport,'unavailable');
});

test('broad Grove/GPIO labels do not acquire a connector footprint or a firmware pin map', () => {
  for (const [id,portId] of [['seeed-sensecap-watcher:physical-draft','grove'],['lilygo-ttgo-t-display:physical-draft','i2c-header']]) {
    const host = data.hosts.find(h => h.id === id);
    const port = host.ports.find(p => p.id === portId);
    assert.equal(port.connector,undefined);
    assert.deepEqual(port.protocols,[]);
    assert.deepEqual(port.pins,[]);
    const result = analyze(host,data.definitions.find(d => d.sku === 'U025'),portId);
    assert.equal(result.electricalCompatibility,'unknown');
    assert.equal(result.canConnect,false);
  }
  const host = data.hosts.find(h => h.id === 'lilygo-t-embed-cc1101:physical-draft');
  assert.deepEqual(host.ports.filter(p => p.connector === 'JST-SH-4P').map(p => p.id),['qwiic-1','qwiic-2']);
});

test('a combined USB-C and Grove declaration does not become one fictitious mating footprint', () => {
  const definition = data.definitions.find(d => d.sku === 'T002');
  const entry = accessories.find(a => a.sku === 'T002');
  assert.deepEqual(definition.ports[0].interfaceAudit,entry.connector);
  assert.equal(definition.ports[0].connector,undefined);
  const result = analyze(data.hosts.find(h => h.id === 'm5stack-stopwatch-gpio'),definition,'grove');
  assert.equal(result.electricalCompatibility,'unknown');
  assert.equal(result.canConnect,false);
  assert.ok(!result.diagnostics.some(d => d.code === 'CONNECTOR_MISMATCH'));
});

test('adding coverage does not replace reviewed circuit maps or hide shared-address conflicts', () => {
  const button = data.definitions.find(d => d.sku === 'U025');
  assert.equal(button.coverageDraft,undefined);
  assert.equal(button.device.protocol,'gpio');
  assert.equal(button.device.signals.length,2);
  const host = data.hosts.find(h => h.id === 'm5stack-stopwatch-i2c');
  const hub = data.definitions.find(d => d.sku === 'U006' && d.bridge?.kind === 'passive' && d.ports[0].protocols.includes('i2c'));
  const color = data.definitions.find(d => d.sku === 'U009');
  const tof = data.definitions.find(d => d.sku === 'U010');
  const result = analyzeConnectionTopology({host,nodes:[{id:'hub',definition:hub},{id:'color',definition:color},{id:'tof',definition:tof}],sources:data.sources,
    edges:[{id:'up',from:{nodeId:host.id,portId:'grove'},to:{nodeId:'hub',portId:'in'}},
      ...['color','tof'].map((id,i)=>({id,from:{nodeId:'hub',portId:'port-'+(i+1)},to:{nodeId:id,portId:'in'}}))]});
  assert.ok(result.diagnostics.some(d => d.code === 'I2C_ADDRESS_CONFLICT'));
  assert.equal(result.canConnect,false);
});

test('source IDs remain unique and resolvable for every new declaration', () => {
  assert.equal(new Set(data.sources.map(s => s.id)).size,data.sources.length);
  assert.equal(new Set(data.hosts.map(s => s.id)).size,data.hosts.length);
  assert.equal(new Set(data.definitions.map(s => s.id)).size,data.definitions.length);
  const ids = new Set(data.sources.map(s => s.id));
  for (const entry of [...data.hosts,...data.definitions].filter(e => e.coverageDraft)) {
    for (const port of entry.ports) {
      assert.ok(port.sourceIds.length);
      for (const id of port.sourceIds) assert.ok(ids.has(id),id);
    }
  }
});

test('only an explicitly reviewed external Chain transport gets a serial draft; unknown pin maps stay unknown', () => {
  // Synthetic catalog fixtures exercise the generator boundary; no fabricated
  // document receipt or hardware electrical rating is used in these fixtures.
  const modulePath = fileURLToPath(new URL('./build-m5-accessory-connections.py',import.meta.url));
  const fixture = JSON.parse(execFileSync('python',['-c',`
import importlib.util,json,sys
spec=importlib.util.spec_from_file_location('coverage',sys.argv[1]);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def entry(sku): return {'id':'synthetic-'+sku,'sku':sku,'name':sku,'visual':{'modelUrl':'fixture.js'},'connector':{'type':'HY2.0-4P'},'sources':[{'id':'link','url':'https://example.org/fixture','status':'linked'}]}
definitions=[];hosts=[];sources=[]
m.append_coverage_drafts({'accessories':[entry('CHAIN-FIXTURE'),entry('INTERNAL-UART')],'products':[]},definitions,hosts,sources,[{'skus':['CHAIN-FIXTURE'],'externalHostProtocol':{'value':'Chain UART cascade'}},{'skus':['INTERNAL-UART'],'externalHostProtocol':{'value':'I2C'},'protocolCandidates':['UART','Chain']}])
print(json.dumps({'definitions':definitions,'sources':sources}))
`,modulePath],{encoding:'utf8'}));
  const chain = fixture.definitions.find(d => d.sku === 'CHAIN-FIXTURE');
  const internal = fixture.definitions.find(d => d.sku === 'INTERNAL-UART');
  assert.equal(chain.bridge.kind,'chain');
  assert.equal(chain.ports.length,2);
  assert.equal(chain.bridge.pinMaps,undefined);
  assert.equal(internal.bridge,undefined);
  assert.deepEqual(internal.ports[0].protocols,[]);
  assert.ok(fixture.sources.every(s => s.status === 'linked' && !s.fetchedAt));
  const host = data.hosts.find(h => h.id === 'm5stack-c147');
  const result = analyzeConnectionTopology({host,nodes:[{id:'module',definition:chain}],sources:[...data.sources,...fixture.sources],edges:[{id:'wire',from:{nodeId:host.id,portId:'chain-uart1'},to:{nodeId:'module',portId:'in'}}]});
  assert.equal(result.electricalCompatibility,'unknown');
  assert.equal(result.simulationSupport,'unavailable');
  assert.equal(result.canConnect,false);
});

test('reviewed CO2 variants collide on a parallel hub, ENV-III collides with the mux address, and Qwiic does not supply 5 V', () => {
  // These synthetic fact contracts check graph consequences, not sensor output
  // or acquisition evidence. Actual records are checked by the generator.
  const modulePath = fileURLToPath(new URL('./build-m5-accessory-connections.py',import.meta.url));
  const fixture = JSON.parse(execFileSync('python',['-c',`
import importlib.util,json,sys,copy
spec=importlib.util.spec_from_file_location('coverage',sys.argv[1]);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
definitions=[];sources=[];negative=0
for sku,addresses in [('U001-C',[68,112]),('U103',[98]),('U104',[98]),('U169',[119]),('U199',[17])]:
 entry={'id':'fixture-'+sku,'sku':sku,'name':'Synthetic '+sku}
 knowledge={'facts':[{'id':'host-interface','basis':'official','sourceIds':['synthetic'],'value':{'protocol':'I2C','addresses':addresses,'pins':{'black':'GND','red':'5V','yellow':'SDA','white':'SCL'},'voltageV':5}},{'id':'published-i2c-pullups','basis':'official','sourceIds':['synthetic'],'value':{'rail':'unknown in synthetic fixture'}}],'sources':[{'id':'synthetic','status':'fetched','url':'https://example.org/synthetic-circuit'}]}
 definition,receipts=m.reviewed_sensor_plan(entry,knowledge);definitions.append(definition);sources.extend(receipts)
 for mode in ('wrong-address','wrong-pin','linked-source'):
  changed=copy.deepcopy(knowledge)
  if mode=='wrong-address': changed['facts'][0]['value']['addresses']=[0]
  elif mode=='wrong-pin': changed['facts'][0]['value']['pins']['yellow']='TX'
  else: changed['sources'][0]['status']='linked'
  try: m.reviewed_sensor_plan(entry,changed)
  except ValueError: negative+=1
print(json.dumps({'definitions':definitions,'sources':sources,'rejected':negative}))
`,modulePath],{encoding:'utf8'}));
  assert.equal(fixture.rejected,15);
  const sources = [...data.sources,...fixture.sources];
  const host = data.hosts.find(h => h.id === 'm5stack-stopwatch-i2c');
  const definition = sku => fixture.definitions.find(d => d.sku === sku);
  const branch = (hub,skus) => analyzeConnectionTopology({host,sources,nodes:[{id:'hub',definition:hub},...skus.map(sku=>({id:sku,definition:definition(sku)}))],
    edges:[{id:'upstream',from:{nodeId:host.id,portId:'grove'},to:{nodeId:'hub',portId:'in'}},...skus.map((sku,i)=>({id:sku,from:{nodeId:'hub',portId:'port-'+(i+1)},to:{nodeId:sku,portId:'in'}}))]});
  const hub = data.definitions.find(d => d.sku === 'U006' && d.ports[0].protocols.includes('i2c'));
  const co2 = branch(hub,['U103','U104']);
  assert.ok(co2.diagnostics.some(d => d.code === 'I2C_ADDRESS_CONFLICT'));
  const mux = structuredClone(data.definitions.find(d => d.sku === 'U040-B-V21'));
  mux.bridge.selection = 'exclusive';
  assert.ok(branch(mux,['U001-C']).diagnostics.some(d => d.code === 'I2C_ADDRESS_CONFLICT'));
  const qwiic = data.hosts.find(h => h.id === 'm5stack-dk001');
  const lowSupply = analyzeConnectionTopology({host:qwiic,sources,adapters:data.adapters,nodes:[{id:'sensor',definition:definition('U103')}],
    edges:[{id:'wire',from:{nodeId:qwiic.id,portId:'qwiic'},to:{nodeId:'sensor',portId:'in'},adapterId:'qwiic-grove-proposed-passive-map'}]});
  assert.ok(lowSupply.diagnostics.some(d => d.code === 'SUPPLY_VOLTAGE'));
  for (const result of [co2,lowSupply]) {
    assert.equal(result.canConnect,false);
    assert.equal(result.simulationSupport,'unavailable');
  }
  for (const d of fixture.definitions) {
    assert.equal(d.ports[0].logicRangeV,undefined);
    assert.equal(d.ports[0].driveLogicV,undefined);
  }
});

test('exact motion sensor populations retain fixed conflicts while per-instance BMI270 choices resolve only their own address', () => {
  const modulePath=fileURLToPath(new URL('./build-m5-accessory-connections.py',import.meta.url));
  const snapshotPath=fileURLToPath(new URL('../docs/platform/research/m5-motion-address-footprints-20261126.json',import.meta.url));
  const fixture=JSON.parse(execFileSync('python',['-c',`
import importlib.util,json,sys,copy
spec=importlib.util.spec_from_file_location('motion',sys.argv[1]);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
rows=json.load(open(sys.argv[2]))['items'];definitions=[];sources=[];rejected=[]
for row in rows:
 entry=row['entry'];knowledge=row['knowledge'];before=copy.deepcopy(knowledge)
 definition,receipts=m.reviewed_motion_plan(entry,knowledge);assert knowledge==before
 definitions.append(definition);sources.extend(receipts)
 for mode in ['wrong-fixed','wrong-wire','missing-fetch']+(['switch-affects-fixed'] if definition.get('addressOptions') else [])+(['ghost-BMI270'] if entry['sku']=='U231' else []):
  changed=copy.deepcopy(knowledge);facts={f['id']:f for f in changed['facts']}
  if mode=='wrong-fixed': facts['address-footprint']['value']['fixed']=[0]
  elif mode=='wrong-wire': facts['rails']['value']['sourceWireMap']['yellow']='SCL'
  elif mode=='missing-fetch': changed['sources'][0]['status']='linked'
  elif mode=='switch-affects-fixed': facts['switch-reference']['value']['affectsSecondaryAddresses']=True
  else: facts['active-sensors']['value'].append('BMI270')
  try: m.reviewed_motion_plan(entry,changed)
  except ValueError: rejected.append(entry['sku']+':'+mode)
print(json.dumps({'definitions':definitions,'sources':sources,'rejected':rejected}))
`,modulePath,snapshotPath],{encoding:'utf8'}));
  assert.equal(fixture.rejected.length,19);
  const sources=[...new Map([...data.sources,...fixture.sources].map(s=>[s.id,s])).values()],context={...data,sources};
  const bySku=sku=>fixture.definitions.find(d=>d.sku===sku),selected=(sku,id)=>definitionWithAddressOption(bySku(sku),id,context);
  const host=data.hosts.find(h=>h.id==='m5stack-stopwatch-i2c'),hub=data.definitions.find(d=>d.sku==='U006'&&d.ports[0].protocols.includes('i2c'));
  const branch=definitions=>analyzeConnectionTopology({host,sources,nodes:[{id:'hub',definition:hub},...definitions.map((definition,i)=>({id:'sensor-'+i,definition}))],edges:[{id:'up',from:{nodeId:host.id,portId:'grove'},to:{nodeId:'hub',portId:'in'}},...definitions.map((_,i)=>({id:'link-'+i,from:{nodeId:'hub',portId:'port-'+(i+1)},to:{nodeId:'sensor-'+i,portId:'in'}}))]});
  const unresolved=branch([bySku('U228'),bySku('U228')]);assert.ok(unresolved.diagnostics.some(d=>d.code==='I2C_ADDRESS_UNKNOWN'));assert.equal(unresolved.canConnect,false);
  const same=branch([selected('U228','bmi270-0'),selected('U228','bmi270-0')]);assert.ok(same.diagnostics.some(d=>d.code==='I2C_ADDRESS_CONFLICT'&&d.address===0x68));
  const different=branch([selected('U228','bmi270-0'),selected('U228','bmi270-1')]);assert.ok(!different.diagnostics.some(d=>d.code==='I2C_ADDRESS_CONFLICT'));assert.equal(different.electricalCompatibility,'unknown');assert.equal(different.simulationSupport,'unavailable');
  for(const d of [bySku('U230'),selected('U230','bmi270-1')])assert.ok(branch([d,bySku('U231')]).diagnostics.some(d=>d.code==='I2C_ADDRESS_CONFLICT'&&d.address===0x14));
  const env=data.definitions.find(d=>d.sku==='U001-D');assert.ok(branch([selected('U230','bmi270-1'),env]).diagnostics.some(d=>d.code==='I2C_ADDRESS_CONFLICT'&&d.address===0x76));
  assert.deepEqual(bySku('U231').device.addresses,[0x14]);assert.equal(bySku('U231').addressOptions,undefined);assert.deepEqual(bySku('U185').device.addresses,[0x5A]);
  for(const d of fixture.definitions){assert.equal(d.ports[0].logicRangeV,undefined);assert.equal(d.ports[0].driveLogicV,undefined);assert.equal(d.simulation.status,'unavailable');}
});

test('Byte default profiles consume their own addresses and pass the same nets through the second socket', () => {
  const modulePath=fileURLToPath(new URL('./build-m5-accessory-connections.py',import.meta.url));
  const snapshotPath=fileURLToPath(new URL('../docs/platform/research/m5-byte-continuation-circuits-20261126.json',import.meta.url));
  const fixture=JSON.parse(execFileSync('python',['-c',`
import importlib.util,json,sys,copy
spec=importlib.util.spec_from_file_location('byte',sys.argv[1]);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
out={'definitions':[],'sources':[],'rejected':0}
for row in json.load(open(sys.argv[2]))['items']:
 entry=row['entry'];knowledge=row['knowledge'];definition,receipts=m.reviewed_byte_plan(entry,knowledge);out['definitions'].append(definition);out['sources'].extend(receipts)
 for mode in ['uart','port-count','forwarding','linked-source']:
  changed=copy.deepcopy(knowledge);facts={f['id']:f for f in changed['facts']}
  if mode=='uart': facts['external-port']['value']['protocol']='UART'
  elif mode=='port-count': facts['external-port']['value']['ports']=3
  elif mode=='forwarding': facts['topology-plan']['value']='Independent regenerated UART links'
  else: changed['sources'][0]['status']='linked'
  try: m.reviewed_byte_plan(entry,changed)
  except ValueError: out['rejected']+=1
print(json.dumps(out))
`,modulePath,snapshotPath],{encoding:'utf8'}));
  assert.equal(fixture.rejected,8);
  const sources=[...new Map([...data.sources,...fixture.sources].map(s=>[s.id,s])).values()];
  const host=data.hosts.find(h=>h.id==='m5stack-stopwatch-i2c'),bySku=sku=>fixture.definitions.find(d=>d.sku===sku);
  const chain=definitions=>analyzeConnectionTopology({host,sources,nodes:definitions.map((definition,i)=>({id:'byte-'+i,definition})),edges:definitions.map((_,i)=>({id:'wire-'+i,from:{nodeId:i?'byte-'+(i-1):host.id,portId:i?'out':'grove'},to:{nodeId:'byte-'+i,portId:'in'}}))});
  const different=chain([bySku('U192'),bySku('U191')]);
  assert.equal(different.electricalCompatibility,'unknown');assert.equal(different.simulationSupport,'unavailable');assert.ok(!different.diagnostics.some(d=>d.code==='I2C_ADDRESS_CONFLICT'));
  assert.equal(different.routes[0].i2cBus,different.routes[1].i2cBus);assert.deepEqual(different.routes[1].viaNodeIds,['byte-0']);
  assert.ok(chain([bySku('U191'),bySku('U191')]).diagnostics.some(d=>d.code==='I2C_ADDRESS_CONFLICT'&&d.address===0x46));
  const hub=data.definitions.find(d=>d.sku==='U006'&&d.ports[0].protocols.includes('i2c'));
  const throughHub=analyzeConnectionTopology({host,sources,nodes:[{id:'first',definition:bySku('U191')},{id:'hub',definition:hub},{id:'same',definition:bySku('U191')}],edges:[{id:'a',from:{nodeId:host.id,portId:'grove'},to:{nodeId:'first',portId:'in'}},{id:'b',from:{nodeId:'first',portId:'out'},to:{nodeId:'hub',portId:'in'}},{id:'c',from:{nodeId:'hub',portId:'port-1'},to:{nodeId:'same',portId:'in'}}]});
  assert.ok(throughHub.diagnostics.some(d=>d.code==='I2C_ADDRESS_CONFLICT'&&d.address===0x46));
  for(const definition of fixture.definitions){assert.equal(definition.bridge.kind,'passive');assert.equal(definition.device.protocol,'i2c');assert.equal(definition.ports[0].logicRangeV,undefined);assert.equal(definition.circuitObservations.physicalPin1Orientation,'unknown');}
});
