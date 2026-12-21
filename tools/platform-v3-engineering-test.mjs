import assert from 'node:assert/strict';
import test from 'node:test';
import {createProject,applyProjectChanges} from '../web/platform/v3/project.js';
import {applyProjectTargetChanges,resolveProjectTarget} from '../web/platform/v3/project-targets.js';
import {createMemoryProjectMetadata,createProjectStore,hashProjectBytes} from '../web/platform/v3/project-storage.js';
import {createProjectZip,readProjectZip} from '../web/platform/v3/project-zip.js';
import {sourceBinding,sourceFolders,sourceMatchLabels,newSourcePath,firmwareEntry,findProjectSource,defaultSourcePath} from '../web/platform/v3/firmware/source-navigation.js';
import {DEFAULT_FIRMWARE_TEMPLATE} from '../web/platform/v3/firmware/client.js';
import {inspectFirmwareBuild} from '../web/platform/v3/firmware/build-service.js';
import {firmwareRunContext,projectFirmwareType} from '../web/platform/v3/firmware/run-context.js';
import {recoverMissingBuilds} from '../web/platform/v3/firmware/build-recovery.js';
import {tracePeripheral,relatedJoint,jointPeripheral,peripheralRoute} from '../web/platform/v3/system/peripheral-context.js';
import {telemetryValues,createSignalTrace} from '../web/platform/v3/signals.js';
import {filterSerial} from '../web/platform/v3/instruments.js';
import {headDriveFault,chassisMotion} from '../web/platform/v3/examples/stackoma-v6/drive-ui.js';

const scene={schemaVersion:'1',productId:'fixture',firmware:null};
const single=()=>createProject({projectId:crypto.randomUUID(),name:'Manual',scene,files:{'main/main.c':'void app_main(){}'}});
const next=(project,...ops)=>applyProjectTargetChanges(project,ops).project;
const board=(id,firmwareScopeId)=>({type:'add',target:{id,name:id,scene,...(firmwareScopeId?{firmwareScopeId}:{})},
  ...(firmwareScopeId?{}:{firmware:{files:{'main/io.h':'','main/body.c':'void app_main(void) {}'}}})});

test('source binding follows an independent target and retains the chosen owner for shared sources',()=>{
  const project=next(single(),board('drive'),board('dual','drive'),board('peer','primary'));
  const path='firmware/drive/main/body.c';
  assert.equal(sourceBinding(project,path,'primary').controllerId,'drive');
  assert.equal(sourceBinding(project,path,'dual').controllerId,'dual');
  assert.equal(sourceBinding(project,'main/main.c','peer').controllerId,'peer');
  const removed=next(project,{type:'remove',targetId:'dual'},{type:'remove',targetId:'drive'});
  assert.equal(removed.files[path],project.files[path]);
  assert.equal(sourceBinding(removed,path).controllerId,undefined);
  assert.equal(sourceBinding(removed,'main/main.c').controllerId,'primary');
});

test('file sidebar groups identical devices and retained code without changing paths',()=>{
  const product=id=>({id,name:'StopWatch'});
  const standalone=single();
  assert.deepEqual(sourceFolders(standalone,product),[
    {root:'',prefix:'main/',owners:['StopWatch'],paths:['main/main.c']},
  ]);
  const project=next(standalone,board('drive'),board('peer','primary'));
  const path='firmware/drive/main/drivers/main.c';
  const sample={...project,files:{...project.files,[path]:'void drive(){}'}};
  const folders=sourceFolders(sample,product);
  assert.deepEqual(folders.map(folder=>folder.owners),[['StopWatch (primary)','StopWatch (peer)'],['StopWatch (drive)']]);
  assert.deepEqual(folders.map(folder=>folder.prefix),['main/','firmware/drive/main/']);
  assert.deepEqual(folders.flatMap(folder=>folder.paths).sort(),Object.keys(sample.files).sort());
  assert.equal(path.slice(folders[1].prefix.length),'drivers/main.c');
  const retained=next(project,{type:'remove',targetId:'drive'});
  const orphan=sourceFolders(retained,product).find(folder=>folder.root==='firmware/drive/');
  assert.deepEqual(orphan.owners,[]);
  assert.ok(orphan.paths.includes('firmware/drive/main/body.c'));
  assert.equal(sourceFolders({...standalone,files:{...standalone.files,'README.md':'doc'}},product)[0].prefix,'');
});

test('entry detection ignores comments, prototypes, strings and headers, and scoped creation never escapes main/',()=>{
  const target=resolveProjectTarget(next(single(),board('drive')),'drive');
  target.files['main/a.c']='void app_main(void); /* void app_main(void) { } */\n// app_main(){\nconst char *s="app_main() {";';
  target.files['main/a.h']='void app_main(){}';
  assert.equal(firmwareEntry(target),'firmware/drive/main/body.c');
  assert.equal(defaultSourcePath(target),'main/module.c');
  target.files['main/module.c']='';
  assert.equal(defaultSourcePath(target),'main/module2.c');
  assert.deepEqual(newSourcePath(target,' main/driver/io.h '),{path:'firmware/drive/main/driver/io.h'});
  assert.equal(newSourcePath(target,'main/IO.h').error,'exists');
  for(const path of ['../main/main.c','main/../control.c','firmware/drive/main/a.c','readme.md','main/io.c\0','main/CMakeLists.txt']){
    assert.equal(newSourcePath(target,path).error,'invalid');
  }
  assert.equal(firmwareEntry({...target,files:{}}),undefined);
});

test('search is literal, bounded, case insensitive and produces editor coordinates',()=>{
  const files={'main/main.c':'header\r\n前缀😀 [RPM]\r\n[rpm]\n','main/other.c':'[rpm]'};
  const {results,truncated}=findProjectSource(files,' [rpm] ',2);
  assert.equal(truncated,true);
  assert.deepEqual(results.map(r=>[r.line,r.column]),[[2,6],[3,1]]);
  assert.equal(findProjectSource(files,'MAIN.C').results[0].path,'main/main.c');
  assert.deepEqual(findProjectSource(files,'  ').results,[]);
});

test('source hits distinguish the controller from a retained copy without losing line or column',()=>{
  const watch={...scene,productId:'m5stack-stopwatch'};
  const initial=createProject({scene:watch,files:DEFAULT_FIRMWARE_TEMPLATE});
  const product=id=>({id,name:'StopWatch'}),zh=text=>text,en=(_,text)=>text;
  assert.deepEqual(sourceMatchLabels(initial,product,en)('main/main.c'),{state:'assigned',label:'Controller · StopWatch'});
  const pair=next(initial,{type:'setFirmwareRoot',root:'firmware/primary/'},
    {type:'add',target:{id:'extra',name:'Old alias',scene:watch},firmware:{files:DEFAULT_FIRMWARE_TEMPLATE}});
  const primary='firmware/primary/main/main.c',extra='firmware/extra/main/main.c';
  const both=sourceMatchLabels(pair,product,zh);
  assert.equal(both(primary).label,'主控 · StopWatch (primary)');
  assert.equal(both(extra).label,'主控 · StopWatch (extra)');
  const retained=next(pair,{type:'remove',targetId:'extra'});
  const label=sourceMatchLabels(retained,product,zh);
  const {results}=findProjectSource(retained.files,'AIESP_BUILD_OK');
  assert.deepEqual(results.map(({path,line,column,excerpt})=>[path,line,column,excerpt,label(path).state]),[
    [extra,6,11,'puts("AIESP_BUILD_OK");','unassigned'],
    [primary,6,11,'puts("AIESP_BUILD_OK");','assigned'],
  ]);
  assert.deepEqual(findProjectSource(retained.files,'main/main.c').results.map(hit=>label(hit.path).label),
    ['无关联主控 · 仅编辑','主控 · StopWatch']);
  assert.equal(sourceMatchLabels(retained,product,en)(extra).label,'Unassigned · edit only');
  assert.equal(sourceBinding(retained,extra).controllerId,undefined);
});

test('shared search labels name every controller while the editor keeps the selected owner',()=>{
  const peer=board('peer','primary'),other=board('other');
  peer.target.scene={...scene,productId:'board-b'};
  other.target.scene={...scene,productId:'board-c'};
  const shared=next(single(),peer,other);
  const product=id=>({id,name:{fixture:'Board A','board-b':'Board B','board-c':'Board C'}[id]});
  const describe=sourceMatchLabels(shared,product,(_,en)=>en);
  const path='main/main.c';
  assert.deepEqual(describe(path),{state:'shared',label:'Shared source · Board A, Board B'});
  assert.equal(sourceMatchLabels(shared,product,zh=>zh)(path).label,'共享源码 · Board A、Board B');
  assert.equal(sourceBinding(shared,path,'peer').controllerId,'peer');
  assert.deepEqual(describe('firmware/other/main/body.c'),{state:'assigned',label:'Controller · Board C'});
});

test('build freshness is about exact scoped sources and board binding, independent of selected import',async()=>{
  const target=resolveProjectTarget(next(single(),board('drive')),'drive');
  target.build.imported={format:'image'};
  let info=await inspectFirmwareBuild(target);
  assert.equal(info.selected,'import');assert.equal(info.buildState,'missing');
  target.build.lastBuild={sourceFingerprint:info.sourceFingerprint,receipt:{freertosTickHz:1000}};
  info=await inspectFirmwareBuild(target);
  assert.equal(info.buildState,'current');assert.equal(info.builtTickHz,1000);
  target.files['main/io.h']='// changed';
  assert.equal((await inspectFirmwareBuild(target)).buildState,'stale');
  target.build.lastBuild.receipt.target='esp32';
  assert.equal((await inspectFirmwareBuild(target)).buildState,'mismatch');
});

test('a saved source edit explains what Start does without declaring an imported image stale',async()=>{
  const target=resolveProjectTarget(single());
  const context=opts=>firmwareRunContext({target,tr:zh=>zh,buildState:'missing',...opts});
  assert.equal(projectFirmwareType(target),null);
  assert.match(context({}).hint,/选择现有固件/);
  target.build.imported={format:'image'};
  assert.equal(projectFirmwareType(target),(await inspectFirmwareBuild(target)).selected);
  assert.equal(context({}).showEditor,false);
  assert.match(context({}).hint,/无法确认/);
  const edited=context({edited:true});
  assert.match(edited.selection,/导入固件/);
  assert.match(edited.hint,/启动不会编译源码/);
  assert.equal(edited.showEditor,true);
  assert.equal(context({buildState:'dirty'}).showEditor,true);
  assert.equal(context({edited:true,buildState:'unassigned'}).showEditor,false);
  target.scene.firmware={url:'https://example.test/fixture.bin'};
  assert.equal(projectFirmwareType(target),(await inspectFirmwareBuild(target)).selected);
  const remote=context({edited:true,tr:(_,en)=>en});
  assert.match(remote.selection,/remote firmware/i);
  assert.match(remote.hint,/Build and load/);
  assert.doesNotMatch(JSON.stringify(remote),/fixture.bin/);
});

test('a current build is distinct from the project selection and the image actually loaded',async()=>{
  const target=resolveProjectTarget(single());
  const segments=[0,0x8000,0x10000].map((offset,index)=>({offset,bytes:512,sha256:String(index+1).repeat(64)}));
  target.build.selection={type:'import'};
  target.build.lastBuild={receipt:{device:{productId:scene.productId},artifacts:[{path:'flasher_args.json'},...segments]}};
  const guest={productId:scene.productId,status:'paused',firmware:{
    source:'local',artifacts:[{kind:'flash',sha256:'a'.repeat(64)}],localLayout:{segments:structuredClone(segments)}}};
  const context=(options={})=>firmwareRunContext({target,guest,buildState:'current',tr:zh=>zh,...options});
  assert.equal(context().verified,true);
  assert.match(context().active,/已装载本机构建 · aaaaaaaaaa/);
  assert.match(context().selection,/导入固件/);
  assert.equal(context({guest:{...guest,status:'configured'}}).active,'');
  assert.equal(context({guest:{...guest,productId:'other'}}).active,'');
  for(const buildState of ['stale','dirty','unavailable','mismatch','checking','unknown']){
    assert.equal(context({buildState}).verified,false);
  }
  for(const modification of [{offset:0x20000},{bytes:1024},{sha256:'b'.repeat(64)}]){
    const other=structuredClone(guest);
    Object.assign(other.firmware.localLayout.segments.at(-1),modification);
    const staged=context({guest:other});
    assert.equal(staged.verified,false);
    assert.match(staged.hint,/装载最新构建产物/);
    assert.equal(staged.showEditor,true);
  }
  guest.firmware.localLayout.segments.pop();
  assert.equal(context().verified,false);
  const pending=context({edited:true,buildState:'missing'});
  assert.match(pending.hint,/保存源码不会更新/);
  assert.equal(pending.verified,false);
});

function fixture(){
  const name=crypto.randomUUID(),records=new Map(),files=new Map();
  const blobs={async get(k){return files.get(k)?.slice()??null;},async put(k,v){files.set(k,v.slice());},async remove(k){files.delete(k);}};
  return {records,files,store:()=>createProjectStore({name,blobs,metadata:createMemoryProjectMetadata({name,records})})};
}
function withBuild(initial,receipt,id='drive'){
  const ref={type:'firmware-file',storage:'local',group:'build',path:'app.bin',sha256:receipt.sha256,bytes:receipt.bytes,id:'image-'+id};
  const build={lastBuild:{paths:[ref.id],format:'build',fingerprint:receipt.sha256},selection:{type:'build'}};
  if(!initial.controllers)return applyProjectChanges(initial,[{type:'set',field:'build',value:build},{type:'set',field:'resources',value:[ref]}]).project;
  return next(initial,{type:'setFirmware',targetId:id,build,resources:[ref]});
}

test('linked build images survive loss of the external build cache after save, reopen and ZIP round trip',async()=>{
  const h=fixture(),store=h.store(),bytes=new Uint8Array(152000).fill(42);
  const asset=await store.putAsset(bytes,{kind:'derived'});
  assert.equal(asset.blobStorage,'external');
  const project=withBuild(next(single(),board('drive')),asset);
  await store.save(project);
  assert.equal(h.records.get('asset/'+asset.sha256).value.blobStorage,'metadata');
  assert.equal(h.files.has(asset.sha256),false);
  const reopened=h.store(),saved=await reopened.load(project.projectId);
  assert.deepEqual(await reopened.getAsset(asset.sha256),bytes);
  assert.equal(await recoverMissingBuilds(saved,reopened),saved);
  const zip=await createProjectZip(saved,{getAsset:reopened.getAsset});
  const parsed=await readProjectZip(zip);
  assert.equal(parsed.project.resources[0].sha256,asset.sha256);
  assert.equal(parsed.project.files['firmware/drive/main/body.c'],project.files['firmware/drive/main/body.c']);
});

test('a shared source directory keeps each controller’s own selected image across storage and ZIP',async()=>{
  const h=fixture(),store=h.store();
  let project=next(single(),board('drive'),board('peer','drive'));
  const images=new Map();
  for(const id of ['drive','peer']){
    const asset=await store.putAsset('target '+id,{kind:'derived'});
    images.set(id,asset.sha256);
    project=withBuild(project,asset,id);
  }
  await store.save(project);
  h.files.clear();
  const reopened=h.store(),saved=await reopened.load(project.projectId);
  const bundle=await readProjectZip(await createProjectZip(saved,{getAsset:reopened.getAsset}));
  for(const data of [saved,bundle.project]){
    for(const [id,hash] of images){
      const target=resolveProjectTarget(data,id);
      assert.equal(target.build.selection.type,'build');
      assert.equal(target.build.lastBuild.fingerprint,hash);
      const [image]=target.build.lastBuild.paths;
      assert.equal(data.resources.find(item=>item.id===image)?.sha256,hash);
    }
    assert.equal(resolveProjectTarget(data,'drive').firmwareScopeId,resolveProjectTarget(data,'peer').firmwareScopeId);
  }
});

test('missing legacy derived build keeps receipt and sources, leaves imports and other targets untouched',async()=>{
  for(const id of ['primary','drive','peer']){
    const h=fixture(),store=h.store();
    const asset=await store.putAsset('derived '+id,{kind:'derived'});
    const project=withBuild(id==='primary'?single():next(single(),board('drive'),board('peer','drive')),asset,id);
    const prior=structuredClone(project);
    h.files.clear();
    const changed=await recoverMissingBuilds(project,store);
    const target=resolveProjectTarget(changed,id);
    assert.deepEqual(project,prior);
    assert.deepEqual(changed.files,prior.files);
    assert.equal(target.build.lastBuild,undefined);
    assert.equal(target.build.unavailableBuild.fingerprint,asset.sha256);
    assert.equal(target.build.selection.type,'build');
    assert.equal((await inspectFirmwareBuild(target)).buildState,'unavailable');
    assert.equal(changed.resources.length,0);
    if(id!=='primary')assert.deepEqual(changed.build,project.build);
    await store.save(changed);
    assert.deepEqual((await store.load(project.projectId)).files,project.files);
  }
});

test('a missing original or a transient storage failure never authorizes dropping a build',async()=>{
  const asset={sha256:await hashProjectBytes('unique'),bytes:6};
  const project=withBuild(single(),asset);
  const store={getAsset:async()=>{throw Object.assign(Error('missing'),{assetKind:'source',code:'STORAGE_CORRUPT',assetSha256:asset.sha256});}};
  assert.equal(await recoverMissingBuilds(project,store),project);
  store.getAsset=async()=>{throw Object.assign(Error('offline'),{code:'STORAGE_UNAVAILABLE',assetKind:'derived'});};
  await assert.rejects(recoverMissingBuilds(project,store),{code:'STORAGE_UNAVAILABLE'});
});

test('trace follows explicit PWM, direction, sensor and rail ids without inferring wiring from model names',()=>{
  const spec={electronics:{port:'i2c',devices:[{instanceId:'driver',kind:'pca9685',address:64},{instanceId:'angle',kind:'as5600',address:54}],
    rs485:[{instanceId:'wheel',port:'uart',address:2}]},
    plant:{actuators:[{id:'axis',jointId:'elbow',pwm:{instanceId:'driver',channel:3},reversePwm:{instanceId:'driver',channel:4},railId:'servo'},
      {id:'velocity',jointId:'axle',drive:{instanceId:'wheel'},railId:'missing'}],
      sensors:[{instanceId:'angle',jointId:'elbow'}],joints:[{id:'elbow',parentId:'arm',childId:'forearm'}],
      mounts:[{id:'on-arm',bodyId:'arm',target:{id:'driver',kind:'accessory'}}],
      powerNetwork:{rails:[{id:'pack',voltageV:12},{id:'servo',voltageV:6,inputRailId:'pack'}]}}};
  const route=tracePeripheral(spec,'driver');
  assert.equal(peripheralRoute(route),'I²C · i2c · 0x40');
  assert.equal(route.mounts[0].bodyId,'arm');
  assert.deepEqual(route.links[0].channels,[3,4]);
  assert.deepEqual(route.links[0].rails.map(r=>r.id),['pack','servo']);
  assert.deepEqual(tracePeripheral(spec,'wheel').links[0].rails,[{id:'missing',missing:true}]);
  assert.equal(peripheralRoute(tracePeripheral(spec,'wheel')),'RS485 · uart · 2');
  assert.equal(relatedJoint(route,'other'),'elbow');
  assert.equal(jointPeripheral(spec,'elbow','angle'),'angle');
  assert.equal(jointPeripheral(spec,'axle'),'wheel');
  assert.equal(tracePeripheral(spec,'forearm'),null);
});

test('signal timestamps distinguish physics and bus feedback, and a target never becomes feedback',()=>{
  const state={stats:{time:5},productSystem:{time:4.99,drive:[{instanceId:'wheel',targetSpeedRadS:Math.PI,feedback:{speedRadS:-Math.PI*2,currentA:0,voltageV:12}}],
    plant:{simTimeS:4.985,bodies:[{id:'chassis',linearVelocityMps:[3,8,4]}],actuators:[{jointId:'hip',angleRad:Math.PI/2,targetAngleRad:null,estimatedTorqueNm:.4}],
      battery:{voltageV:12,currentA:1,soc:.75}}}};
  const values=()=>Object.fromEntries(telemetryValues(state).map(row=>[row.id,row]));
  const rows=values();
  assert.equal(rows['body:chassis:horizontal'].value,5);assert.equal(rows['body:chassis:horizontal'].timeS,4.985);
  assert.ok(Math.abs(rows['drive:wheel:rpm'].value+60)<1e-10);assert.equal(rows['drive:wheel:rpm'].timeS,4.99);
  assert.equal(rows['joint:hip:angle'].value,90);assert.equal(rows['battery:soc'].value,75);
  assert.equal(rows['joint:hip:target'],undefined);assert.equal(rows['joint:hip:torque'],undefined);
  delete state.productSystem.drive[0].feedback;
  assert.equal(values()['drive:wheel:rpm'],undefined);assert.ok(values()['drive:wheel:target']);
});

test('rotation defaults to speed in rad/s while passive and position joints show angles',()=>{
  const joints=['axle','hip','passive'].map(id=>({id,kind:'revolute',angleRad:Math.PI,speedRadS:1.25}));
  const actuators=[{kind:'pwm-continuous',jointId:'axle',targetSpeedRadS:2},
    {kind:'pwm-position',jointId:'hip',targetAngleRad:0}];
  const rows=telemetryValues({productSystem:{plant:{joints,actuators,simTimeS:2}}});
  const first=id=>rows.find(row=>row.instanceId===id);
  assert.equal(first('axle').id,'joint:axle:speed');
  assert.equal(first('axle').value,1.25);
  assert.equal(rows.find(row=>row.id==='joint:axle:target-speed').value,2);
  assert.equal(rows.find(row=>row.id==='joint:axle:angle').value,180);
  assert.equal(first('hip').id,'joint:hip:angle');
  assert.equal(first('passive').id,'joint:passive:angle');
});

test('signal chart deduplicates paused timestamps, bounds history, and clears on channel change and clock reset',()=>{
  const trace=createSignalTrace(2),push=(timeS,value,id='a')=>trace.push({id,timeS,value});
  push(0,0);push(1,1);push(1,2);push(2,4);
  assert.deepEqual(trace.read(),[{timeS:1,value:2},{timeS:2,value:4}]);
  push(0,5);assert.equal(trace.read().length,1);
  push(1,6,'b');assert.deepEqual(trace.read(),[{timeS:1,value:6}]);
  push(null,5);assert.deepEqual(trace.read(),[]);
});

test('serial display filtering is literal and does not alter the raw stream',()=>{
  const raw='warm up\n~AIESP_RADIO:abcd\nHAL [A].*\r\n';
  assert.equal(filterSerial(raw),'warm up\nHAL [A].*\r\n');
  assert.equal(filterSerial(raw,'[a].*'),'HAL [A].*\r');
  assert.equal(filterSerial(raw,'',true),raw);
});

test('drive acknowledgement, physical horizontal speed and reported peripheral faults remain distinct',()=>{
  const body={id:'chassis',positionM:[1,2,3],linearVelocityMps:[.3,1,-.4]};
  assert.equal(chassisMotion({bodies:[body],simTimeS:1}).speed,.5);
  assert.equal(chassisMotion({bodies:[body],simTimeS:1,fault:'unavailable'}),null);
  const tr=(_,en)=>en;
  assert.equal(headDriveFault('STACKOMA HEAD STATUS state=2 reason=0',tr),null);
  assert.match(headDriveFault('STACKOMA HEAD STATUS state=3 reason=4',tr),/PWM/);
});
