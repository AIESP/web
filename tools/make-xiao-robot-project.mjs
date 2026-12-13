// Run from a fully assembled checkout with the local ESP-IDF host binary.
// node tools/make-xiao-robot-project.mjs aiesp-tool-host/target/debug/aiesp-tool-host
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createDefaultScene,createLocalAccessory,validateScene} from '../web/platform/catalog.js';
import {createProject,createProjectController} from '../web/platform/v3/project.js';
import {hashProjectBytes,createProjectStore} from '../web/platform/v3/project-storage.js';
import {createProjectZip,readProjectZip} from '../web/platform/v3/project-zip.js';
import {createFirmwareBuildService,inspectFirmwareBuild} from '../web/platform/v3/firmware/build-service.js';

const bin=process.argv[2];
if(!bin)throw Error('Supply the local aiesp-tool-host executable.');
const folder=new URL('../web/platform/v3/examples/seeed-xiao-robot-kit/',import.meta.url);
const catalog=Object.fromEntries(await Promise.all(['products','accessories','firmwares'].map(async name=>[
  name,JSON.parse(await readFile(new URL(`../web/platform/catalog/${name}.json`,import.meta.url),'utf8')).items,
])));
// Keep the authored firmware separate from the original manufacturer geometry.
// starter.js joins these assets only after verifying their respective digests.
const scene=createDefaultScene(catalog,'seeed-xiao-esp32s3-plus');
const definitions=[
  ['robot-board','XIAO Robot Board V1.0','XIAO SMD',3.3,'GC9112 × 2. LEDC observation only. Encoder inputs, LSM6DS3TR-C and battery circuits are not simulated.'],
  ['n20','HR-N20-1218 · 101:1','6P',5,'5 V / 170 rpm no-load reference. Encoder feedback and torque are not modeled.'],
  ['ft1190m','Feetech FT1190M · FT-1190-C016','PWM',5,'50 Hz / 500–2500 µs. Pulse-to-angle preview, no physical position feedback.'],
];
scene.localAccessories=definitions.map(([id,name,type,voltage,description])=>
  createLocalAccessory({id:'local:xiao-'+id,name,description,connector:{type,voltage}}));
scene.accessories=[
  ['robot-board','robot-board','U3','carrier'],
  ['motor-left','n20','M2','motor-left'],['motor-right','n20','M1','motor-right'],
  ['servo-left','ft1190m','SERVO2','servo-left'],['servo-right','ft1190m','SERVO1','servo-right'],
].map(([id,part,connector,nodeId])=>({id,catalogId:'local:xiao-'+part,wiring:{mode:'visual'},
  parameters:{connector,nodeId,modelId:'seeed-xiao-robot-kit'}}));
const files={'main/main.c':await readFile(new URL('main.c',folder),'utf8')};
const stamp='2026-12-13T14:38:00.000Z';
const initial=createProject({name:'XIAO Robot Kit',projectId:'example-seeed-xiao-robot-kit',scene,files,
  now:stamp,workspace:{guestNetwork:'offline',serialCommands:[{controllerId:'primary',productId:scene.productId,items:[
    ['自检','Self-test','T'],['M1 右轮','M1 right','R'],['M2 左轮','M2 left','L'],
    ['双轮正转','Forward','F'],['双轮反转','Reverse','B'],['抬臂','Raise','U'],['落臂','Lower','D'],['停止并回中','Stop & center','S'],
  ].map(([label,labelEn,data])=>({label,labelEn,port:'uart0',data}))}]}});
const controller=createProjectController(initial);
const store=createProjectStore();
const service=createFirmwareBuildService({controller,store,catalog,api:{}});
const origin='http://127.0.0.1:8088',work=await mkdtemp(join(tmpdir(),'aiesp-xiao-self-test-'));
const child=spawn(resolve(bin),['--port','0','--origin',origin,'--work-root',work],{stdio:['ignore','pipe','inherit']});
const closed=once(child,'close'),lines=createInterface({input:child.stdout});
try{
  const [line]=await Promise.race([once(lines,'line'),closed.then(()=>{throw Error('The build host exited before pairing.');})]);
  const info=JSON.parse(line);
  assert.equal(info.event,'listening');
  const pairing=JSON.parse(await readFile(info.pairingFile,'utf8'));
  await service.connect({...pairing,fetchImpl:(url,options)=>fetch(url,{...options,headers:{...options.headers,Origin:origin}})});
  await service.build({assertCurrent(){},commit:fn=>fn()});
  const project=controller.get();
  project.build.selection={type:'build'};
  project.updatedAt=stamp;
  assert.equal(project.build.lastBuild.receipt.freertosTickHz,1000);
  const zip=await createProjectZip(project,{getAsset:store.getAsset});
  const bytes=new Uint8Array(await zip.arrayBuffer());
  const parsed=await readProjectZip(zip,{validateScene:scene=>validateScene(scene,catalog)});
  assert.deepEqual(parsed.project.files,files);
  assert.equal((await inspectFirmwareBuild(parsed.project,catalog.products.find(item=>item.id===scene.productId))).buildState,'current');
  assert.ok(!Buffer.from(bytes).includes(pairing.token));
  const digest=await hashProjectBytes(bytes);
  await writeFile(new URL('self-test.aiesp.zip',folder),bytes);
  console.log(JSON.stringify({sha256:digest,bytes:bytes.length}));
}finally{
  lines.close();
  if(child.exitCode===null)child.kill('SIGINT');
  await closed.catch(()=>{});
  await rm(work,{recursive:true,force:true});
}
