import test from 'node:test';
import assert from 'node:assert/strict';
import {createDefaultScene} from '../web/platform/catalog.js';
import {createWorkbenchServices} from '../web/platform/v3/workbench-services.js';
import {createProjectStore,hashProjectBytes} from '../web/platform/v3/project-storage.js';

const clone=value=>structuredClone(value);
const catalog={products:[
  {id:'board-a',name:'Controller A',manufacturer:'Tests',chip:'esp32s3',controls:[],interfaces:[],runtime:{board:'stackchan',status:'partial',flashMb:16}},
  {id:'board-b',name:'Controller B',manufacturer:'Tests',chip:'esp32',controls:[],interfaces:[],runtime:{board:'core2',status:'partial',flashMb:16}},
],accessories:[],firmwares:[]};
let sequence=0;
function guest(id){
  let state={scene:createDefaultScene(catalog,id),status:'configured',stats:{time:0},serialByPort:{uart0:'',uart1:'',usb:''},firmware:null};
  const listeners=new Set(),calls=[];
  function publish(){for(const listener of listeners)listener({type:'state',state:clone(state)});return clone(state);}
  return {calls,failLoad:null,
    observe:async()=>clone(state),capabilities:async()=>({}),subscribe(listener){listeners.add(listener);return()=>listeners.delete(listener);},
    async configureProject(scene,namespace){calls.push('configure');state={...state,scene:clone(scene),namespace,status:'configured',firmware:null};return publish();},
    async loadFirmware(source){calls.push('load');if(this.failLoad)throw this.failLoad;const sha256=source.sha256??await hashProjectBytes(await (source.file??source.files[0]).arrayBuffer());state={...state,status:'ready',firmware:{artifacts:[{kind:'app',sha256,bytes:3}]}};return publish();},
    async start(){calls.push('start');state={...state,status:'running',stats:{time:state.stats.time+1}};return publish();},
    async pause(){calls.push('pause');state={...state,status:'paused'};return publish();},
    async reset(){calls.push('reset');state={...state,status:'running',stats:{time:0}};return publish();},
    async resetPaused(){calls.push('resetPaused');state={...state,status:'paused',stats:{time:0}};return publish();},
    async dispose(){calls.push('dispose');listeners.clear();},
    async cancelPendingLoad(){return clone(state);},
  };
}
async function fixture(t,options={}){
  const primary=guest('board-a'),peers=[];
  const services=await createWorkbenchServices({api:primary,catalog,getScene:()=>createDefaultScene(catalog,'board-a'),
    store:createProjectStore({name:`target-firmware-${++sequence}`,indexedDB:null}),storage:null,pageUrl:'https://example.com/web/platform/?workbench=3',
    createTargetRuntime:()=>{const peer=guest('board-b');peers.push(peer);return peer;},replacePageUrl:()=>{},...options});
  t.after(()=>services.dispose());
  await services.project.addTarget({id:'chassis',name:'Controller B',productId:'board-b',firmware:'separate'});
  return {services,primary,peer:peers[0],peers};
}
const binary=(name,bytes)=>new File([new Uint8Array(bytes)],name);

test('staging two binary sources preserves both workers and keeps target assets and boot modes independent',async t=>{
  const {services,primary,peer,peers}=await fixture(t);
  await primary.start();await peer.start();
  const beforePrimary=await primary.observe(),beforePeer=await peer.observe(),calls=[primary.calls.length,peer.calls.length];
  await services.project.importTargetFirmware('primary',{file:binary('a.bin',[1,2,3]),bootMode:'app-direct'});
  await services.project.importTargetFirmware('chassis',{file:binary('b.bin',[9,8,7]),bootMode:'rom'});
  assert.deepEqual(await primary.observe(),beforePrimary);assert.deepEqual(await peer.observe(),beforePeer);
  assert.deepEqual([primary.calls.length,peer.calls.length],calls);assert.equal(peers.length,1);
  const a=services.project.controller.getTarget('primary'),b=services.project.controller.getTarget('chassis');
  assert.equal(a.build.imported.bootMode,'app-direct');assert.equal(b.build.imported.bootMode,'rom');
  assert.notEqual(a.build.imported.fingerprint,b.build.imported.fingerprint);
  assert.ok(a.resources.every(resource=>resource.firmwareTargetId===undefined||resource.firmwareTargetId==='primary'));
  assert.ok(b.resources.every(resource=>resource.firmwareScopeId==='chassis'));
  await services.execute('firmware_load',{source:'project',controllerId:'chassis'});
  assert.deepEqual(await primary.observe(),beforePrimary);assert.equal((await peer.observe()).status,'ready');
  assert.equal(peers.length,1);
});

test('target run, pause and reset never change the other clock, worker, firmware or target epoch',async t=>{
  const {services,primary,peer,peers}=await fixture(t);
  await services.project.importTargetFirmware('primary',binary('a.bin',[1,2,3]));
  await services.project.importTargetFirmware('chassis',binary('b.bin',[9,8,7]));
  await services.execute('firmware_load',{source:'project',controllerId:'primary'});
  await services.execute('firmware_load',{source:'project',controllerId:'chassis'});
  const before=await primary.observe();
  await services.execute('run_start',{controllerId:'chassis'});
  assert.equal((await peer.observe()).status,'running');assert.deepEqual(await primary.observe(),before);
  await services.project.addTarget({id:'third',name:'Unloaded controller C',productId:'board-b',firmware:'separate'});
  assert.equal(peers.length,2);assert.equal(services.runtimes.get('chassis'),peer);assert.equal((await peer.observe()).status,'running');
  await services.project.removeTarget('third');
  const context=services.project.controller.getTargetContext('primary');
  await services.execute('run_pause',{controllerId:'chassis'});assert.equal((await peer.observe()).status,'paused');
  await services.execute('run_restart',{controllerId:'chassis',paused:true,rtcEpochMs:1000});
  assert.deepEqual(await primary.observe(),before);assert.deepEqual(services.project.controller.getTargetContext('primary'),context);
  assert.equal(peers.length,2);assert.equal(services.runtimes.get('chassis'),peer);
  await services.execute('run_start');assert.equal((await primary.observe()).status,'running');assert.equal((await peer.observe()).status,'running');
  await assert.rejects(services.execute('run_start',{controllerId:'missing'}),{code:'UNKNOWN_CONTROLLER'});
});

test('human download preparation pins the selected target source and never leaks verification data into project state',async t=>{
  const {services,primary,peer}=await fixture(t);
  await primary.start();const before=await primary.observe(),source={url:'https://firmware.example.com/remote.bin'},hash='a'.repeat(64),calls=[];
  await services.project.loadTargetFirmware({source:'remote',controllerId:'chassis',remoteSource:source},{prepareSource:async(value,options)=>{
    calls.push([value,options.controllerId]);return {...value,sha256:hash};
  }});
  assert.deepEqual(calls,[[source,'chassis']]);assert.deepEqual(await primary.observe(),before);
  assert.equal((await peer.observe()).firmware.artifacts[0].sha256,hash);
  assert.deepEqual(services.project.controller.getTarget('chassis').scene.firmware,{...source,sha256:hash});
  assert.equal(services.project.controller.getTarget('primary').scene.firmware,null);
});

test('human recovery retries the same target once, while model loads stay noninteractive and return structured failures',async t=>{
  const {services,peer}=await fixture(t);
  const source={url:'https://firmware.example.com/remote.bin',sha256:'a'.repeat(64)};
  const failure=Object.assign(new Error('Network blocked'),{code:'FETCH_FAILED',details:{url:source.url}});
  peer.failLoad=failure;let recovered=0;
  await services.project.loadTargetFirmware({source:'remote',controllerId:'chassis',remoteSource:source},{recoverSource:async(error,value)=>{
    recovered++;assert.equal(error,failure);assert.deepEqual(value,source);peer.failLoad=null;return true;
  }});
  assert.equal(recovered,1);assert.equal((await peer.observe()).status,'ready');
  peer.failLoad=failure;
  await assert.rejects(services.execute('firmware_load',{source:'project',controllerId:'chassis'}),{code:'TOOL_FAILED'});
  assert.equal(recovered,1);
});

test('remote firmware rejects ambiguous, credentialed and invalid hash sources before changing a controller',async t=>{
  const {services,peer}=await fixture(t),before=peer.calls.length;
  for(const remoteSource of [{url:'javascript:alert(1)'},{url:'https://user:secret@example.com/a.bin'},{url:'https://example.com/a.bin',manifestUrl:'https://example.com/a.json'},{url:'https://example.com/a.bin',sha256:'invalid'}]){
    await assert.rejects(services.execute('firmware_load',{source:'remote',controllerId:'chassis',remoteSource}),error=>['INVALID_FIRMWARE_SOURCE','INVALID_ARGUMENTS'].includes(error.code));
  }
  assert.equal(peer.calls.length,before);
});

test('browser model tools use the same publisher-verification hook as human loads and cancellation preserves the running guest',async t=>{
  let cancelled=false,requests=0;
  const {services,peer}=await fixture(t,{prepareFirmwareSource:async source=>{
    requests++;
    if(cancelled)throw Object.assign(new Error('User cancelled publisher verification'),{code:'FETCH_ABORTED'});
    return {...source,sha256:'a'.repeat(64)};
  }});
  const args={source:'remote',controllerId:'chassis',remoteSource:{url:'https://firmware.example.com/a.bin'}};
  await services.execute('firmware_load',args);await services.execute('run_start',{controllerId:'chassis'});
  assert.equal(requests,1);
  const before=await peer.observe();cancelled=true;
  await assert.rejects(services.execute('firmware_load',args),{code:'FETCH_ABORTED'});
  assert.equal(requests,2);assert.deepEqual(await peer.observe(),before);
});

test('unassisted firmware verification failures retain an actionable error instead of becoming TOOL_FAILED',async t=>{
  const {services,peer}=await fixture(t);
  peer.failLoad=Object.assign(new Error('Authentication required'),{code:'FIRMWARE_AUTH_REQUIRED'});
  await assert.rejects(services.execute('firmware_load',{source:'remote',controllerId:'chassis',remoteSource:{url:'https://firmware.example.com/a.bin',sha256:'a'.repeat(64)}}),error=>{
    assert.equal(error.code,'FIRMWARE_AUTH_REQUIRED');assert.match(error.message,/Firmware panel/);return true;
  });
});
