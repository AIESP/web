import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {filterAuditListings,validateSavedPlan,buildConnectionGraph,officialPairAssessment,definitionWithAddressOption,createAccessoryPreviewFeedback,accessoryPreviewLimitations,auditPreviewSelection} from '../web/platform/accessory-planner.js';

test('preview limitations deduplicate before the display cap without altering source notes',()=>{
  const entry={limitations:['Model appearance only','Firmware unverified'],visual:{limitations:['Model appearance only','Internal layout unknown']}};
  const original=JSON.stringify(entry),expected=[...new Set([...entry.limitations,...entry.visual.limitations])];assert.equal(expected.length,3);assert.deepEqual(accessoryPreviewLimitations(entry),expected);assert.equal(JSON.stringify(entry),original);
  const notes=Array.from({length:8},(_,i)=>`Distinct limitation ${i}`);assert.deepEqual(accessoryPreviewLimitations({limitations:notes.slice(0,3),visual:{limitations:notes}}),notes.slice(0,7),'Duplicates must not consume the slots for later distinct scope gaps');assert.deepEqual(accessoryPreviewLimitations(null),[]);
});
test('family rows expose each actual SKU and exact searches never choose a sibling model',()=>{
  const skus=['A035-A','A035-B','A035-C','A035-D','A035-E'],modelsForFamily=skus.map((sku,i)=>({id:`strip-${i}`,sku,visual:{modelUrl:`./assets/strip-${i}/model.json`}})),row={skus,catalogIds:[...modelsForFamily.map(entry=>entry.id),'missing-model']},original=JSON.stringify(row);
  const choice=auditPreviewSelection(row,[...modelsForFamily,{id:'unrelated',sku:'OTHER',visual:{modelUrl:'./assets/other/model.json'}}],' a035-e ');assert.equal(choice.entries.length,5);assert.equal(choice.entries.find(entry=>entry.id===choice.selectedId).sku,'A035-E');assert.equal(choice.entries.find(entry=>entry.id===choice.selectedId).visual.modelUrl,'./assets/strip-4/model.json');assert.equal(JSON.stringify(row),original);
  const family={skus:['module','PSU'],catalogIds:['module-model']},models=[{id:'module-model',sku:'module',visual:{modelUrl:'./assets/module/model.json'}}];assert.equal(auditPreviewSelection(family,models,'PSU').selectedId,null,'An unmodeled PSU must not open the same-listing module');
  const remote={id:'previous-variant',sku:'R',visual:{previewUrl:'https://example.invalid/preview?model=R'}};assert.equal(auditPreviewSelection({skus:['R'],catalogIds:[remote.id]},[remote],'R').selectedId,remote.id,'A previous-volume variant remains explicitly selectable without WebGL');
});

test('late source-bounded models remain reachable by exact SKU with their partial scope notes',async()=>{
  const [audit,catalog]=await Promise.all(['accessory-audit','accessories'].map(name=>readFile(new URL(`../web/platform/catalog/${name}.json`,import.meta.url),'utf8').then(JSON.parse))),before=JSON.stringify(catalog);
  for(const sku of ['K012-C-V12','M002','A004-V3','A098','A114','A003-V3','A167','A134-V2']){
    const entry=catalog.items.find(item=>item.manufacturer==='M5Stack'&&item.sku===sku),rows=audit.listings.filter(item=>item.skus.includes(sku));assert.ok(entry,sku);assert.equal(rows.length,1,sku);
    const row=rows[0],choice=auditPreviewSelection(row,catalog.items,sku.toLowerCase());assert.equal(choice.selectedId,entry.id,`${sku} must open its exact local model`);assert.equal(choice.requestedSku,sku);assert.equal(row.support,'3d-only',`${sku} must not inherit a behavior badge`);assert.equal(entry.model.status,'visual-only');assert.ok(entry.visual.modelUrl.startsWith('./assets/'));
    assert.ok(filterAuditListings(audit.listings,{search:sku,support:'catalogued'}).includes(row));assert.ok(!filterAuditListings([row],{search:sku,support:'pending'}).length);
    const notes=accessoryPreviewLimitations(choice.entries.find(item=>item.id===choice.selectedId));assert.match(notes.join('\n'),/PARTIAL|不新增独立GPIO或真实接线权限/,'Source-bounded scope may be stated explicitly in Chinese and need not be the first note');assert.ok(notes.some(note=>/UNKNOWN|未知|未还原|未核/.test(note)),`${sku} must retain source/hidden-structure limitations`);
  }
  assert.equal(JSON.stringify(catalog),before,'Selecting previews must not enable or edit behavior definitions');
});
test('every cataloged exact-SKU audit model is linked and unmodeled variants never select a sibling',async()=>{
  const [audit,catalog]=await Promise.all(['accessory-audit','accessories'].map(name=>readFile(new URL(`../web/platform/catalog/${name}.json`,import.meta.url),'utf8').then(JSON.parse)));
  const hasPreview=entry=>typeof entry.visual?.modelUrl==='string'||typeof entry.visual?.previewUrl==='string';let checked=0,unmodeled=0;
  for(const entry of catalog.items.filter(item=>item.manufacturer==='M5Stack'&&hasPreview(item))){
    for(const row of audit.listings.filter(item=>item.skus.includes(entry.sku))){assert.ok(row.catalogIds.includes(entry.id),`${row.id} lacks exact ${entry.sku} mapping`);assert.equal(auditPreviewSelection(row,catalog.items,entry.sku).selectedId,entry.id);checked++;}
  }
  for(const row of audit.listings)for(const sku of row.skus){
    if(catalog.items.some(entry=>entry.manufacturer==='M5Stack'&&entry.sku===sku&&hasPreview(entry)))continue;
    assert.equal(auditPreviewSelection(row,catalog.items,sku).selectedId,null,`${sku} must not silently choose a modeled sibling`);unmodeled++;
  }
  assert.ok(checked>200);assert.ok(unmodeled>20);const psu=audit.listings.find(row=>row.skus.includes('A024-B'));assert.ok(psu);for(const sku of ['A024-B','A024-C','A024-D']){const entry=catalog.items.find(item=>item.sku===sku&&item.manufacturer==='M5Stack');assert.ok(entry,sku);assert.equal(auditPreviewSelection(psu,catalog.items,sku).selectedId,entry.id,'A reviewed PSU must open its own appearance, never the same-listing stepmotor');assert.equal(entry.visual.unit,'mm');assert.equal(entry.dimensions,null);assert.equal(entry.model.status,'visual-only');assert.equal(entry.visual.scaleCalibration,undefined);assert.equal(entry.visual.estimation.status,'estimated-mm');assert.equal(entry.visual.estimation.leadLengthMm,null);assert.equal(entry.visual.estimation.electricalPermissions,'none');}
});

const previewFixture=()=>{
  const elements={mount:{dataset:{}},status:{textContent:''},controls:Array.from({length:5},()=>({disabled:false})),inspectionControl:{hidden:false},inspectionInput:{value:'0'}};
  return {...elements,feedback:createAccessoryPreviewFeedback(elements)};
};
test('WebGL creation failure survives delayed model ready, inspection and next selection',()=>{
  const ui=previewFixture();ui.feedback.loading();ui.feedback.onModeChange('2d',true);
  const failed=ui.status.textContent;assert.match(failed,/无法创建 WebGL/);
  ui.mount.dataset.modelStatus='ready';ui.feedback.onModelReady();ui.feedback.onInspectionChange({available:true,progress:.5});ui.feedback.modelStateChanged();
  assert.equal(ui.status.textContent,failed);assert.ok(ui.controls.every(control=>control.disabled));assert.equal(ui.inspectionControl.hidden,true);
  ui.feedback.loading();ui.mount.dataset.modelStatus='error';ui.feedback.modelStateChanged();ui.feedback.onModelReady();
  assert.equal(ui.status.textContent,failed);assert.ok(ui.controls.every(control=>control.disabled));
});
test('loaded metadata alone never advertises a rendered preview',()=>{
  const ui=previewFixture();ui.feedback.loading();ui.mount.dataset.modelStatus='ready';ui.feedback.onModelReady();
  assert.doesNotMatch(ui.status.textContent,/拖动旋转/);assert.ok(ui.controls.every(control=>control.disabled));
  ui.feedback.onModeChange('3d',false);ui.feedback.onInspectionChange({available:true,progress:.5});
  assert.match(ui.status.textContent,/拖动旋转/);assert.ok(ui.controls.every(control=>!control.disabled));assert.equal(ui.inspectionControl.hidden,false);assert.equal(ui.inspectionInput.value,'50');
  ui.mount.dataset.modelStatus='error';ui.feedback.onModeChange('2d',false);ui.feedback.modelStateChanged();
  assert.match(ui.status.textContent,/模型或纹理加载失败/);assert.ok(ui.controls.every(control=>control.disabled));assert.equal(ui.inspectionControl.hidden,true);
});
test('viewer import failure keeps the source link guidance and disables 3D controls',()=>{
  const ui=previewFixture();ui.feedback.loading();ui.feedback.error(new Error('module unavailable'));
  assert.match(ui.status.textContent,/module unavailable.*模型来源 JSON/);assert.ok(ui.controls.every(control=>control.disabled));assert.equal(ui.inspectionControl.hidden,true);
});
test('official negative compatibility evidence applies only to the exact host and accessory SKU',()=>{
 const listing={skus:['A131'],officialIncompatibilities:[{layerSku:'A131',hostSku:'C008-C',sourceId:'official'},{layerSku:'OTHER',hostSku:'C123'}]};
 assert.equal(officialPairAssessment(listing,'C008-C').status,'incompatible');
 assert.equal(officialPairAssessment(listing,'C123').status,'unknown');
 assert.equal(officialPairAssessment(listing,'C008').status,'unknown');
 assert.equal(officialPairAssessment({skus:['A131']},'C008-C').status,'unknown');
});

const source={id:'doc',url:'https://example.org/source'};
const data={sources:[source],hosts:[{id:'host',name:'Host',ports:[{id:'grove',direction:'out'}]}],definitions:[{id:'hub',ports:[{id:'in',direction:'in'},{id:'out-1',direction:'out'},{id:'out-2',direction:'out'}]},{id:'sensor',ports:[{id:'in',direction:'in'}]}],adapters:[{id:'qwiic-grove'}]};
const saved=nodes=>({format:'esp-accessory-plan',schemaVersion:'1',hostId:'host',nodes});
const node=(number,definitionId,parentId='',fromPortId='',toPortId='in')=>({id:`module-${number}`,definitionId,parentId,fromPortId,toPortId});

test('audit combines search, family, protocol and actual catalog membership',()=>{
  const listings=[{id:'dual',title:'Dual Button',skus:['U025'],collection:'unit',protocols:['GPIO'],catalogIds:['m5stack-u025']},{id:'chain',title:'Chain Key',skus:['U206'],collection:'for-chain',protocols:['UART'],catalogIds:[]},{id:'kit',title:'ATOM kit',skus:['K044'],collection:'for-atom',protocols:['SPI'],catalogIds:['m5stack-k044'],classification:'controller-kit'}];
  assert.deepEqual(filterAuditListings(listings,{search:'u025',collection:'unit',protocol:'GPIO',support:'catalogued'}),[listings[0]]);
  assert.deepEqual(filterAuditListings(listings,{support:'pending'}),[listings[1]]);
  assert.deepEqual(filterAuditListings(listings,{search:'key',collection:'unit'}),[]);
  assert.deepEqual(filterAuditListings(listings,{search:'K044'}),[listings[2]]);
});

test('scope filtering keeps per-SKU review separate from a mixed storefront listing or model presence',()=>{
  const electronic={id:'sensor',skuCategories:['electronic-accessory'],catalogIds:[]};
  const mixed={id:'multi-variant-listing',skuCategories:['electronic-accessory','cable-or-adapter-resource'],catalogIds:['visual-model']};
  const controller={id:'controller-kit',skuCategories:['controller-or-controller-kit'],catalogIds:['controller']};
  const unknown={id:'unreviewed',catalogIds:['model']};
  const listings=[electronic,mixed,controller,unknown];
  assert.deepEqual(filterAuditListings(listings,{scope:'electronic-accessory'}),[electronic,mixed]);
  assert.deepEqual(filterAuditListings(listings,{scope:'cable-or-adapter-resource',support:'catalogued'}),[mixed]);
  assert.deepEqual(filterAuditListings(listings,{scope:'controller-or-controller-kit'}),[controller]);
  assert.deepEqual(filterAuditListings(listings,{scope:'electronic-accessory',support:'pending'}),[electronic]);
});

test('import uses reviewed current definitions and ignores exported analysis',()=>{
  const input={plan:saved([node(1,'hub','host','grove'),node(2,'sensor','module-1','out-1')]),analysis:{electricalCompatibility:'compatible'},graph:{host:{id:'forged'}}};
  const plan=validateSavedPlan(input,data),graph=buildConnectionGraph(plan,data);
  assert.equal(graph.host,data.hosts[0]);assert.equal(graph.nodes[0].definition,data.definitions[0]);assert.equal(graph.nodes[1].definition,data.definitions[1]);
  assert.deepEqual(graph.edges[1],{id:'link-module-2',from:{nodeId:'module-1',portId:'out-1'},to:{nodeId:'module-2',portId:'in'}});
  assert.equal(plan.analysis,undefined);assert.deepEqual(graph.sources,[source]);
});

test('unconnected drafts stay visible without producing a false connection',()=>{
  const plan=validateSavedPlan(saved([node(1,'sensor'),node(2,'sensor','host','')]),data);
  const graph=buildConnectionGraph(plan,data);assert.equal(graph.nodes.length,2);assert.deepEqual(graph.edges,[]);
});

test('import rejects stale sources of identity, duplicate ids and missing endpoint ports',()=>{
  for(const bad of [
    {...saved([]),hostId:'old-host'},saved([node(1,'old-sensor')]),saved([node(1,'sensor'),node(1,'sensor')]),
    saved([node(1,'sensor','unknown','grove')]),saved([node(1,'sensor','host','not-a-port')]),
    saved([node(1,'sensor','host','grove','out')]),saved([{...node(1,'sensor'),adapterId:'unknown-adapter'}]),
    saved(Array.from({length:33},(_,index)=>node(index+1,'sensor'))),saved([{...node(1,'sensor'),id:'__proto__'}]),
  ])assert.throws(()=>validateSavedPlan(bad,data));
});

test('a serial or hub cycle remains in the graph for the engine to diagnose',()=>{
  const plan=validateSavedPlan(saved([node(1,'hub','module-2','out-1'),node(2,'hub','module-1','out-1')]),data);
  assert.equal(buildConnectionGraph(plan,data).edges.length,2);
});

test('a selected adapter survives round trip as an explicit declaration',()=>{
  const plan=validateSavedPlan(saved([{...node(1,'sensor','host','grove'),adapterId:'qwiic-grove'}]),data);
  assert.equal(buildConnectionGraph(plan,data).edges[0].adapterId,'qwiic-grove');
  assert.equal(buildConnectionGraph(plan,data).adapters[0],data.adapters[0]);
});

test('address choices are instance-local, survive import and never trust imported address arrays',()=>{
 const settingData=structuredClone(data),sensor=settingData.definitions.find(item=>item.id==='sensor');
 sensor.device={protocol:'i2c',addresses:[0x14],addressesComplete:false,sourceIds:['doc']};sensor.addressOptions=[{id:'switch-0',addresses:[0x14,0x68],sourceIds:['doc']},{id:'switch-1',addresses:[0x14,0x69],sourceIds:['doc']}];
 const before=structuredClone(sensor),plan=validateSavedPlan(saved([{...node(1,'sensor'),addressOptionId:'switch-0',addresses:[0]},{...node(2,'sensor'),addressOptionId:'switch-1'},{...node(3,'sensor')}]),settingData);
 const graph=buildConnectionGraph(plan,settingData);assert.deepEqual(graph.nodes.map(item=>item.definition.device.addresses),[[0x14,0x68],[0x14,0x69],[0x14]]);
 assert.deepEqual(graph.nodes.map(item=>item.definition.device.addressesComplete),[true,true,false]);assert.equal(plan.nodes[0].addresses,undefined);assert.deepEqual(validateSavedPlan(JSON.parse(JSON.stringify(plan)),settingData),plan);assert.deepEqual(sensor,before);
 graph.nodes[0].definition.device.addresses.push(0x22);assert.deepEqual(sensor,before);
 for(const invalid of ['stale-switch',42,{addresses:[0x68]}])assert.throws(()=>validateSavedPlan(saved([{...node(1,'sensor'),addressOptionId:invalid}]),settingData));
 assert.throws(()=>definitionWithAddressOption(sensor,'missing',settingData));
 for(const addresses of [[128],[-1],[0x14,0x14],[],['0x68']]){const changed=structuredClone(sensor);changed.addressOptions[0].addresses=addresses;assert.throws(()=>definitionWithAddressOption(changed,'switch-0',settingData));}
 const changed=structuredClone(sensor);changed.addressOptions[0].sourceIds=['not-a-source'];assert.throws(()=>definitionWithAddressOption(changed,'switch-0',settingData));
 const missingFixed=structuredClone(sensor);missingFixed.addressOptions[0].addresses=[0x68];assert.throws(()=>definitionWithAddressOption(missingFixed,'switch-0',settingData));
 const duplicateChoice=structuredClone(sensor);duplicateChoice.addressOptions.push(duplicateChoice.addressOptions[0]);assert.throws(()=>definitionWithAddressOption(duplicateChoice,'switch-0',settingData));
 for(const invalid of [0,false,null])assert.throws(()=>definitionWithAddressOption(sensor,invalid,settingData));
 for(const status of ['linked','unknown','failed']){const unfetched=structuredClone(settingData);unfetched.sources[0].status=status;assert.throws(()=>definitionWithAddressOption(sensor,'switch-0',unfetched));}
});

test('mux address choices are instance-local and do not change channel selection or a local device',()=>{
 const context=structuredClone(data),mux=context.definitions.find(d=>d.id==='hub');
 mux.bridge={kind:'i2c-mux',muxAddress:0x70,selection:'multiple',sourceIds:['doc']};
 mux.device={protocol:'i2c',addresses:[0x42],sourceIds:['doc']};
 mux.addressOptions=[{id:'mux-70',target:'mux',muxAddress:0x70,sourceIds:['doc']},{id:'mux-71',target:'mux',muxAddress:0x71,sourceIds:['doc']}];
 const before=structuredClone(mux),plan=validateSavedPlan(saved([{...node(1,'hub','host','grove'),addressOptionId:'mux-71',bridge:{muxAddress:0x77}},{...node(2,'hub')}]),context);
 const graph=buildConnectionGraph(plan,context);
 assert.deepEqual(graph.nodes.map(n=>n.definition.bridge.muxAddress),[0x71,0x70]);assert.deepEqual(graph.nodes.map(n=>n.definition.device.addresses),[[0x42],[0x42]]);
 assert.equal(graph.nodes[0].definition.bridge.selection,'multiple');assert.deepEqual(graph.nodes[0].definition.addressSelection,{id:'mux-71',target:'mux',sourceIds:['doc']});
 assert.equal(plan.nodes[0].bridge,undefined);assert.deepEqual(validateSavedPlan(JSON.parse(JSON.stringify(plan)),context),plan);assert.deepEqual(mux,before);
 graph.nodes[0].definition.bridge.muxAddress=0x77;assert.deepEqual(mux,before);
 for(const value of [-1,128,'0x71',null]){const changed=structuredClone(mux);changed.addressOptions[0].muxAddress=value;assert.throws(()=>definitionWithAddressOption(changed,'mux-70',context));}
 for(const change of [d=>d.addressOptions[0].addresses=[0x70],d=>d.addressOptions[0].target='device',d=>d.addressOptions[0].target='other',d=>d.bridge.kind='passive',d=>d.addressOptions[0].sourceIds=['missing']]){const changed=structuredClone(mux);change(changed);assert.throws(()=>definitionWithAddressOption(changed,'mux-70',context));}
 const unfetched=structuredClone(context);unfetched.sources[0].status='linked';assert.throws(()=>definitionWithAddressOption(mux,'mux-70',unfetched));
 const missing=structuredClone(mux);missing.addressOptions.push(missing.addressOptions[0]);assert.throws(()=>definitionWithAddressOption(missing,'mux-70',context));
});
