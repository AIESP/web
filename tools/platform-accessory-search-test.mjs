import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {accessoryIndex,searchAccessories,searchProducts} from '../web/platform/catalog-selection.js';
import {accessoryRole,actuatorQuery} from '../web/platform/accessory-search.js';
import {listActuatorPresets} from '../web/platform/v3/system/actuator-presets.js';
import {createDefaultScene,createLocalAccessory} from '../web/platform/catalog.js';
import {assemblyDevice,previewAccessory} from '../web/platform/accessory-preview.js';
import {initialAssembly,addAssemblyDevice,addAssemblyDeviceAtPort,HOST_NODE} from '../web/platform/assembly.js';
import {accessoriesForAssemblyPort} from '../web/platform/assembly-picker.js';
import {filterAuditListings} from '../web/platform/accessory-planner.js';
import {createWorkbenchServices} from '../web/platform/v3/workbench-services.js';
import {createProjectStore} from '../web/platform/v3/project-storage.js';
import {createToolDiscovery} from '../web/platform/v3/agent/tool-discovery.js';

const json = async name => JSON.parse(await readFile(new URL('../web/platform/catalog/'+name+'.json',import.meta.url),'utf8'));
const [products,parts,routes,audit] = await Promise.all(['products','accessories','accessory-connections','accessory-audit'].map(json));
const catalog={products:products.items,accessories:parts.items,firmwares:[]},connections={...routes,audit};
const find=accessoryIndex(catalog.accessories),skus=q=>find(q).map(d=>d.sku),entry=sku=>catalog.accessories.find(d=>d.sku===sku);
const watch='m5stack-stopwatch',core='m5stack-k010-v11',stack='m5stack-k151';
function draft(productId=watch) {
  const scene=createDefaultScene(catalog,productId);
  return {scene,graph:initialAssembly(scene,catalog,connections),catalog,connections};
}
const check=(snapshot,sku)=>previewAccessory(snapshot,entry(sku));

test('舵机 and servo retain all original name, connector and controller matches and distinguish complete products',()=>{
  const old=['U165','U223','U076-B','U075','M014-B','M025-B','A180','U222'];
  assert.deepEqual(skus('舵机'),skus('ＳｅＲＶＯ'));
  for(const sku of old)assert.ok(skus('舵机').includes(sku),sku);
  assert.deepEqual(skus('M5Stack 舵机 Ｕ１６５'),['U165']);
  assert.deepEqual(skus('伺服电机'),skus('servo'));
  assert.deepEqual(skus('舵机驱动器'),skus('servo driver'));
  assert.deepEqual(skus('舵机 驱动板'),skus('servo driver'));
  for(const sku of ['U165','U076-B','M014-B','U222','U223','A100'])assert.equal(accessoryRole(entry(sku)),'servo-driver');
  for(const sku of ['U075','A180']){
    assert.equal(accessoryRole(entry(sku)),'servo-assembly');
    assert.ok(!skus('舵机驱动器').includes(sku));
  }
  assert.equal(accessoryRole(entry('U041-B')),'servo-io');
  assert.ok(!skus('servo driver').includes('U041-B'));
  assert.deepEqual(skus('舵机本体'),[]);
  assert.ok(find('舵机').every(d=>d.model.status==='visual-only'));
  assert.deepEqual(skus('舵机 U027'),[]);
  assert.deepEqual(skus('missing-no-such-accessory'),[]);
});

test('motor, stepper and common sensor queries are bilingual, with no role inferred from a misleading fragment',()=>{
  for (const [zh,en,sku] of [['电机','motor','U059'],['步进电机','stepper','M035'],['按键','button','U027'],
    ['温湿度','humidity','U001-D'],['继电器','relay','U023'],['超声波','ultrasonic','U098-B1'],['蜂鸣器','buzzer','U132']]){
    assert.ok(skus(zh).includes(sku),zh);
    assert.deepEqual(skus(zh),skus(en),zh);
  }
  assert.deepEqual(skus('步进电机').sort(),['A132','M012','M035','M039-V11']);
  assert.ok(!skus('stepper').includes('U198'));
  assert.ok(!skus('motor').includes('U165'));
  assert.ok(!skus('彩灯').includes('U119'),'OLED is not an RGB LED accessory');
  assert.ok(skus('旋钮').includes('U198'));
  assert.ok(skus('光照').includes('U136'));
  assert.ok(!skus('摄像头').includes('A068'),'battery for a camera is not a camera');
});

test('catalog ordering, aliases, interface, chip, local DIY and empty search stay intact',()=>{
  const local=createLocalAccessory({name:'DIY servo knob'});
  const items=[{...entry('U165'),aliases:['my hat'],manufacturerAliases:['vendor'],family:{id:'test',name:'Demo'}},
    {id:'hidden',name:'Servo hidden',pickerVisible:false},local];
  const before=structuredClone(items);
  const ids=q=>searchAccessories(items,q).map(d=>d.id);
  assert.deepEqual(ids('vendor my demo HY2.0 stm32'),[items[0].id]);
  assert.deepEqual(ids('DIY 舵机 knob'),[local.id]);
  assert.deepEqual(ids('hidden'),[]);
  assert.equal(ids('   ').length,2);
  assert.deepEqual(searchProducts(items,'舵机'),[],'controller search is not expanded');
  assert.deepEqual(items,before);
  assert.equal(find('').length,catalog.accessories.filter(d=>d.pickerVisible!==false).length);
  for(const d of catalog.accessories.filter(d=>d.pickerVisible!==false)){
    assert.ok(find(d.id).some(result=>result.id===d.id),d.id);
  }
});

test('generic presets have separate IDs, reference voltages and driver requirements in both locales',()=>{
  for (const locale of ['zh-CN','en']){
    const presets=listActuatorPresets({locale}),search=actuatorQuery(presets);
    const ids=q=>search(q).map(d=>d.id);
    assert.deepEqual(ids('舵机本体'),['micro-position-servo','standard-position-servo','continuous-servo']);
    assert.deepEqual(ids('generic SERVO'),ids('舵机'));
    assert.deepEqual(ids('通用 位置舵机 ５Ｖ'),['micro-position-servo']);
    assert.deepEqual(ids('连续舵机'),['continuous-servo']);
    assert.deepEqual(ids('马达'),['compact-geared-dc','standard-geared-dc']);
    assert.deepEqual(ids('有刷电机'),ids('geared motor'));
    assert.deepEqual(ids('电机 12V'),['standard-geared-dc']);
    assert.deepEqual(ids('舵机驱动器'),[]);
    assert.deepEqual(ids('M5Stack servo'),[]);
    assert.deepEqual(ids('stepper'),[]);
    assert.ok(search('').every(d=>d.estimated && d.driver.startsWith('pca9685-') && !find(d.id).length));
  }
});

test('port-first synonyms can narrow validated choices but cannot admit a HAT or generic actuator to Grove',()=>{
  const {scene,graph}=draft(),target={nodeId:HOST_NODE,portId:'grove'};
  const results=(query,options={})=>accessoriesForAssemblyPort(scene,graph,catalog,connections,target,{query,...options}).choices.map(choice=>choice.definition.sku);
  assert.ok(results('舵机').includes('U165'));
  assert.deepEqual(results('舵机'),results('servo'));
  assert.ok(!results('舵机').includes('U075'));
  assert.deepEqual(results('舵机本体'),[]);
  assert.deepEqual(results('按键 U027',{brand:'M5Stack',group:'unit'}),['U027']);
  assert.deepEqual(results('missing-catalog-item'),[]);
  assert.deepEqual(graph.devices,[]);
});

test('planner retains exact query and collection/support filters and expands only linked catalog IDs',()=>{
  const row=audit.listings.find(item=>item.catalogIds?.includes(entry('U165').id));
  const listings=[{...row,title:'Unit',notes:[],handle:'unit'},{id:'legacy',title:'旧名称',notes:['archive record'],skus:['test']}];
  assert.equal(filterAuditListings(listings,{search:'舵机',support:'catalogued'},find)[0],listings[0]);
  assert.equal(filterAuditListings(listings,{search:'archive record'},find)[0],listings[1]);
  assert.deepEqual(filterAuditListings(listings,{search:'舵机',support:'pending'},find),[]);
  assert.deepEqual(filterAuditListings(listings,{search:'舵机',collection:'nonexistent'},find),[]);
});

test('matching a connector, illustrative routing, UART injection and a projected physical route remain distinct',()=>{
  const d=draft(),before=structuredClone([d.scene,d.graph]);
  assert.deepEqual(check(d,'U027'),{state:'physical',portId:'grove',draft:false});
  assert.deepEqual(check(d,'U165'),{state:'visual',portId:'grove',draft:true});
  assert.deepEqual(check(d,'U032'),{state:'logical'});
  assert.deepEqual(check(d,'U075'),{state:'unmatched'});
  assert.deepEqual(check({...d,connections:routes},'U027'),{state:'unknown'});
  assert.deepEqual(check(draft(stack),'U027'),{state:'choose',free:3,draft:true,routable:'none'});
  assert.equal(check(draft(core),'U027').state,'visual');
  assert.deepEqual([d.scene,d.graph],before);
});

test('unapplied edits, occupied ports, hub alternatives, full drafts and conflicts never get overwritten',()=>{
  const d=draft(),add=(sku,id)=>addAssemblyDevice(d.graph,assemblyDevice(entry(sku),id),d.scene,catalog,connections).graph;
  const occupied=add('U027','probe:0'),prior=structuredClone(occupied);
  assert.equal(check({...d,graph:occupied},'U027').state,'occupied');
  assert.deepEqual(occupied,prior);
  const graph=add('U006','hub'),next={...d,graph};
  assert.equal(check(next,'U136').routable,'some');
  const port=n=>({nodeId:'hub',portId:'port-'+n});
  const attach=(base,n)=>addAssemblyDeviceAtPort(base,assemblyDevice(entry('U136'),'sensor-'+n),port(n),d.scene,catalog,connections).graph;
  const duplicate=attach(attach(graph,1),2),snapshot=structuredClone(duplicate);
  assert.equal(check({...d,graph:duplicate},'U032').state,'review','full graph conflicts must survive logical preview');
  assert.deepEqual(duplicate,snapshot);
  const full={...graph,devices:Array.from({length:32},(_,i)=>assemblyDevice(entry('U165'),'d'+i))};
  assert.equal(check({...d,graph:full},'U027').state,'full');
  assert.equal(d.scene.accessories.length,0);
});

test('web tools discover both catalogs, expose evidence of support and preview only the primary draft',async t=>{
  const d=draft(),state={scene:d.scene,product:catalog.products.find(p=>p.id===watch),stats:{},status:'configured'};
  const api={observe:async()=>structuredClone(state),subscribe:()=>()=>{},capabilities:async()=>({assembly:true}),assemblyObserve:()=>({graph:d.graph})};
  const services=await createWorkbenchServices({api,catalog,store:createProjectStore({name:'search-test',indexedDB:null}),
    getScene:()=>state.scene,pageUrl:'https://example.com/?workbench=3&example=none',storage:null,
    getAccessoryPreview:()=>({product:state.product,inspect:item=>previewAccessory(d,item)})});
  t.after(()=>services.dispose());
  const before=structuredClone(services.project.controller.get());
  for(const prompt of ['只读查找舵机及驱动器','Find servo accessories']){
    const initial=createToolDiscovery(services.registry.list(),{prompt}).snapshot().enabledNames;
    for(const name of ['catalog_search','actuator_presets','assembly_inspect'])assert.ok(initial.includes(name),name);
  }
  const run=services.execute;
  const results=query=>run('catalog_search',{collection:'accessories',query});
  const found=await results('舵机');
  assert.deepEqual(found,await results('servo'));
  assert.deepEqual(found.map(item=>item.sku).sort(),skus('舵机').sort());
  const driver=found.find(d=>d.sku==='U165');
  assert.equal(driver.role,'servo-driver');
  assert.equal(driver.simulation,'visual-only');
  assert.deepEqual(await results('no-match-here'),[]);
  assert.equal((await run('actuator_presets',{query:'舵机'})).length,3);
  assert.equal((await run('actuator_presets',{})).length,5);
  assert.equal((await run('assembly_inspect',{catalogId:driver.id})).proposedWiring.state,'visual');
  assert.deepEqual((await run('assembly_inspect',{})).graph,d.graph);
  await assert.rejects(run('assembly_inspect',{catalogId:'micro-position-servo'}));
  assert.deepEqual(services.project.controller.get(),before);
});
