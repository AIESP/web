// Run from a fully assembled checkout with the local ESP-IDF host binary.
// node tools/make-servo-bench-project.mjs aiesp-tool-host/target/debug/aiesp-tool-host
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createDefaultScene,validateScene} from '../web/platform/catalog.js';
import {createProject,createProjectController} from '../web/platform/v3/project.js';
import {hashProjectBytes,createProjectStore} from '../web/platform/v3/project-storage.js';
import {createProjectZip,readProjectZip} from '../web/platform/v3/project-zip.js';
import {createBenchSystemSpec} from '../web/platform/v3/system/system-spec.js';
import {createFirmwareBuildService,inspectFirmwareBuild} from '../web/platform/v3/firmware/build-service.js';

const bin=process.argv[2];
if(!bin)throw Error('Supply the local aiesp-tool-host executable.');
const folder=new URL('../web/platform/v3/examples/servo-bench/',import.meta.url);
const catalog=Object.fromEntries(await Promise.all(['products','accessories','firmwares'].map(async name=>[
  name,JSON.parse(await readFile(new URL(`../web/platform/catalog/${name}.json`,import.meta.url),'utf8')).items,
])));
const scene={...createDefaultScene(catalog,'m5stack-stopwatch'),firmware:null};
const files={'main/main.c':await readFile(new URL('main.c',folder),'utf8')};
const stamp='2026-12-12T00:00:00.000Z';
const initial=createProject({name:'Servo & wheel bench',projectId:'example-servo-bench',scene,files,
  now:stamp,system:createBenchSystemSpec(),workspace:{guestNetwork:'offline',
    serialCommands:[{controllerId:'primary',productId:scene.productId,items:[
      ['左摆','Left','L'],['回中','Center','C'],['右摆','Right','R'],['转轮','Spin','W'],['停轮','Stop','S'],['重设 PWM','Reset PWM','I'],
    ].map(([label,labelEn,data])=>({label,labelEn,port:'uart0',data}))}],
  }});
const controller=createProjectController(initial);
const store=createProjectStore();
const service=createFirmwareBuildService({controller,store,catalog,api:{}});
const origin='http://127.0.0.1:8088',work=await mkdtemp(join(tmpdir(),'aiesp-servo-demo-'));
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
  await writeFile(new URL('servo-bench.aiesp.zip',folder),bytes);
  console.log(JSON.stringify({sha256:digest,bytes:bytes.length}));
}finally{
  lines.close();
  if(child.exitCode===null)child.kill('SIGINT');
  await closed.catch(()=>{});
  await rm(work,{recursive:true,force:true});
}
