import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {readProjectZip} from '../web/platform/v3/project-zip.js';
import {projectConnectionGraph} from '../web/platform/v3/system/project-diagram.js';
import {createBenchSystemSpec} from '../web/platform/v3/system/system-spec.js';

const archive=await readFile(new URL('../web/platform/v3/examples/stackoma-v6/stackoma-v6.aiesp.zip',import.meta.url));
const {project:seed}=await readProjectZip(new Blob([archive]));
const copy=value=>structuredClone(value);
const pointer=(value,path)=>path.split('/').slice(1).reduce((item,key)=>item?.[key.replace(/~1/g,'/').replace(/~0/g,'~')],value);
const one=(graph,kind,id,controllerId='chassis')=>graph.nodes.find(node=>node.kind===kind&&node.entityId===id&&node.controllerId===controllerId);

test('the default project exposes both controllers, every I2C/RS485 device, battery, rail and actual binding',()=>{
  const before=JSON.stringify(seed),graph=projectConnectionGraph(seed);
  assert.deepEqual(graph.summary,{controllers:2,peripherals:5,routedDevices:5,i2cDevices:1,rs485Devices:4,accessories:0,cables:0,
    logicalLinks:1,packs:2,rails:9,actuators:18,sensors:0,mounts:6,bodies:28,joints:30});
  assert.deepEqual(graph.nodes.filter(node=>node.protocol==='RS485'&&node.kind==='device').map(node=>[node.entityId,node.port,node.address]),[
    ['wheel-rf','port-a',1],['wheel-lf','mbus-uart',2],['wheel-lr','mbus-uart',3],['wheel-rr','port-a',4],
  ]);
  assert.equal(one(graph,'device','servo2').address,0x42);
  assert.equal(graph.edges.filter(edge=>edge.kind==='actuator-supply').length,18);
  assert.equal(graph.edges.filter(edge=>edge.kind==='actuator-control'&&edge.channels.length).length,14);
  assert.equal(graph.edges.filter(edge=>edge.kind==='mount-body').length,6);
  assert.equal(graph.nodes.some(node=>node.kind==='unresolved'),false);
  assert.equal(JSON.stringify(seed),before,'Graph inspection cannot modify the project.');
});

test('every default node, edge and displayed field points at authored data; model-derived input edges disclose their basis',()=>{
  const graph=projectConnectionGraph(seed),ids=new Set(graph.nodes.map(node=>node.id));
  assert.equal(ids.size,graph.nodes.length);assert.equal(new Set(graph.edges.map(edge=>edge.id)).size,graph.edges.length);
  for(const node of graph.nodes){
    assert.notEqual(pointer(seed,node.path),undefined,`Missing node provenance ${node.path}`);
    assert.equal(node.provenance.path,node.path);assert.equal(node.provenance.source,node.source);
    for(const fact of node.facts)assert.notEqual(pointer(seed,fact.path),undefined,`Missing field provenance ${fact.path}`);
  }
  for(const edge of graph.edges){
    assert.ok(ids.has(edge.from)&&ids.has(edge.to));assert.notEqual(pointer(seed,edge.path),undefined);
    assert.equal(edge.provenance.path,edge.path);
    if(edge.modelRule)assert.ok(edge.provenance.basis||edge.kind==='logical-link');
    for(const path of edge.provenance.paths??[])assert.notEqual(pointer(seed,path),undefined);
  }
  const rail=one(graph,'power-rail','logic-5v');
  assert.equal(rail.consumers.length,0);
  assert.ok(!graph.edges.some(edge=>edge.from===rail.id&&edge.to===one(graph,'controller','chassis').id),'A rail name is not a controller supply binding.');
  assert.match(graph.notes.map(note=>note.message).join('\n'),/不按电源轨名称/);
  assert.equal(graph.nodes.filter(node=>node.kind==='bus').some(node=>node.facts.some(fact=>/SDA|SCL|GPIO/.test(fact.value))),false);
});

test('scope and draft overrides respect the selected controller even when an existing panel projects its scene over the primary root',()=>{
  const chassis=seed.controllers.targets.find(target=>target.id==='chassis'),projection={...seed,scene:chassis.scene,system:chassis.system};
  const draft=copy(chassis.system);draft.electronics.rs485[0].address=17;
  const graph=projectConnectionGraph(projection,{scopeControllerId:'chassis',systemOverrides:{chassis:{system:draft,source:'draft'}}});
  assert.equal(graph.summary.controllers,1);assert.equal(graph.summary.routedDevices,5);
  assert.ok(graph.nodes.every(node=>node.controllerId==='chassis'));
  assert.equal(one(graph,'controller','chassis').productId,'m5stack-k010-v11');
  assert.equal(one(graph,'device','wheel-rf').address,17);assert.equal(one(graph,'device','wheel-rf').source,'draft');
  assert.equal(pointer(seed,one(graph,'device','wheel-rf').path).address,1,'Draft changes remain outside the saved project.');
  assert.equal(projectConnectionGraph(seed,{scopeControllerId:'primary'}).summary.routedDevices,0);
});

test('renamed instances and rails retain exact graph relationships without product-specific ID matching',()=>{
  const project=copy(seed),system=project.controllers.targets[1].system;
  project.name='Arbitrary test assembly';project.controllers.targets[1].name='Motion controller';
  system.electronics.devices[0].instanceId='custom-pwm-board';
  system.electronics.rs485[0].instanceId='front-drive-custom';
  for(const actuator of system.plant.actuators){
    if(actuator.pwm?.instanceId==='servo2')actuator.pwm.instanceId='custom-pwm-board';
    if(actuator.drive?.instanceId==='wheel-rf')actuator.drive.instanceId='front-drive-custom';
    if(actuator.railId==='wheel-12v')actuator.railId='root-supply-custom';
  }
  for(const mount of system.plant.mounts){if(mount.target.id==='servo2')mount.target.id='custom-pwm-board';if(mount.target.id==='wheel-rf')mount.target.id='front-drive-custom';}
  for(const rail of system.plant.powerNetwork.rails){if(rail.id==='wheel-12v')rail.id='root-supply-custom';if(rail.inputRailId==='wheel-12v')rail.inputRailId='root-supply-custom';}
  const graph=projectConnectionGraph(project);
  assert.equal(graph.nodes.some(node=>node.kind==='unresolved'),false);
  assert.ok(one(graph,'device','custom-pwm-board'));assert.ok(one(graph,'device','front-drive-custom'));assert.ok(one(graph,'power-rail','root-supply-custom'));
  assert.equal(graph.summary.routedDevices,5);assert.equal(graph.summary.actuators,18);
});

test('a 2.0 assembly keeps saved endpoints and open cable ends without duplicating scene accessory projections',()=>{
  const scene={productId:'board-x',accessories:[{id:'a',catalogId:'duplicate-projection'}],assembly:{revision:3,appliedRevision:2,
    devices:[{id:'a',catalogId:'sensor-a'},{id:'b',catalogId:'sensor-b'}],links:[
      {id:'wire-1',kind:'cable',a:{nodeId:'device:host',portId:'socket-alpha'},b:{nodeId:'a',portId:'in'}},
      {id:'wire-2',kind:'cable',a:{nodeId:'a',portId:'out'},b:{nodeId:'b',portId:'in'}},
      {id:'loose',kind:'cable',a:{nodeId:'b',portId:'spare'},b:null},
    ]}};
  const graph=projectConnectionGraph({scene,system:{}},{catalog:{products:[{id:'board-x',name:'Named controller'}],accessories:[{id:'sensor-a',name:'Named sensor'}]}});
  assert.equal(graph.summary.controllers,1);assert.equal(graph.summary.accessories,2);assert.equal(graph.summary.cables,3);
  assert.equal(graph.nodes.filter(node=>node.kind==='unplugged').length,1);assert.equal(graph.nodes.some(node=>node.kind==='unresolved'),false);
  assert.ok(graph.edges.filter(edge=>edge.kind==='cable').every(edge=>edge.draft));
  assert.equal(one(graph,'controller','primary','primary').label,'Named controller');
  assert.equal(graph.edges.find(edge=>edge.entityId==='wire-1').label,'socket-alpha ↔ in');
});

test('legacy physical wiring uses its declared port and pins; downstream references may precede their upstream accessory',()=>{
  const graph=projectConnectionGraph({scene:{productId:'board-x',accessories:[
    {id:'sensor',catalogId:'sensor',wiring:{mode:'physical',viaAccessoryId:'hub',portId:'branch-2',tx:17,rx:16}},
    {id:'hub',catalogId:'hub',wiring:{mode:'physical',portId:'physical-port'}},
  ]},system:{}});
  assert.equal(graph.summary.accessories,2);assert.equal(graph.nodes.some(node=>node.kind==='unresolved'),false);
  const edge=graph.edges.find(edge=>edge.label==='branch-2');
  assert.ok(edge);assert.equal(graph.nodes.find(node=>node.id===edge.from).entityId,'hub');
  assert.deepEqual(edge.facts.filter(fact=>['tx','rx'].includes(fact.label)).map(fact=>[fact.label,fact.value]),[['tx','17'],['rx','16']]);
});

test('single-battery PWM and angle-sensor bindings remain distinct and do not invent absent addresses',()=>{
  const system=createBenchSystemSpec(),graph=projectConnectionGraph({scene:{productId:'custom-board'},system});
  assert.equal(graph.summary.packs,1);assert.equal(graph.summary.sensors,1);
  assert.equal(graph.edges.filter(edge=>edge.kind==='sensor-joint').length,1);assert.equal(graph.edges.filter(edge=>edge.kind==='sensor-device').length,1);
  assert.ok(graph.edges.some(edge=>edge.kind==='actuator-supply'&&edge.modelRule));
  const noAddress=copy(system);delete noAddress.electronics.devices[0].address;
  const unspecified=projectConnectionGraph({scene:{productId:'custom-board'},system:noAddress}).nodes.find(node=>node.kind==='device');
  assert.equal(unspecified.address,undefined);assert.equal(unspecified.facts.some(fact=>fact.label==='地址'),false);
});

test('missing referenced entities are visible unresolved references, never invented configured components',()=>{
  const project=copy(seed);project.controllers.targets[1].system.plant.actuators[0].railId='not-saved';
  const graph=projectConnectionGraph(project),missing=graph.nodes.find(node=>node.kind==='unresolved'&&node.entityId==='not-saved');
  assert.ok(missing);assert.equal(missing.resolved,false);assert.equal(graph.summary.rails,9);
  assert.ok(graph.notes.some(note=>note.path.endsWith('/actuators/0/railId')));
});

test('multiple controllers may reuse peripheral, body and power IDs without cross-wiring their networks',()=>{
  const project=copy(seed),spare=copy(project.controllers.targets[1]);spare.id='spare';spare.name='Spare motion controller';project.controllers.targets.push(spare);
  const graph=projectConnectionGraph(project),nodes=new Map(graph.nodes.map(node=>[node.id,node]));
  assert.equal(graph.summary.controllers,3);assert.equal(graph.summary.routedDevices,10);assert.equal(graph.summary.packs,4);assert.equal(graph.summary.rails,18);
  assert.equal(new Set(graph.nodes.map(node=>node.id)).size,graph.nodes.length);
  for(const edge of graph.edges.filter(edge=>edge.kind!=='logical-link')){
    assert.equal(nodes.get(edge.from).controllerId,edge.controllerId);assert.equal(nodes.get(edge.to).controllerId,edge.controllerId);
  }
  assert.equal(graph.nodes.some(node=>node.kind==='unresolved'),false);
});

test('an empty project has no invented controller, while a configured standalone controller remains visible without accessories',()=>{
  const empty=projectConnectionGraph({scene:null});assert.equal(empty.summary.controllers,0);assert.equal(empty.nodes.length,0);assert.equal(empty.edges.length,0);
  const single=projectConnectionGraph({scene:{productId:'standalone'},system:{}});
  assert.equal(single.summary.controllers,1);assert.equal(single.summary.peripherals,0);assert.equal(single.nodes.length,1);
});
