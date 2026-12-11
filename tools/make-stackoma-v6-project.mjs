import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename,dirname,join,resolve} from 'node:path';
import {createDefaultScene,validateScene} from '../web/platform/catalog.js';
import {preserveFirmwareSource} from '../web/platform/v3/firmware/build-service.js';
import {prepareImportedMesh} from '../web/platform/v3/models/imported-mesh.js';
import {applyProjectChanges,createProject} from '../web/platform/v3/project.js';
import {applyProjectTargetChanges,projectFirmwareResourceId} from '../web/platform/v3/project-targets.js';
import {hashProjectBytes} from '../web/platform/v3/project-storage.js';
import {createProjectZip,readProjectZip} from '../web/platform/v3/project-zip.js';
import {createStackomaV6System} from '../web/platform/v3/examples/stackoma-v6/electronics.js';
import {createStackomaV6ModelMounts,createStackomaV6PlantSpec} from '../web/platform/v3/examples/stackoma-v6/plant.js';
import {STACKOMA_EXAMPLE_ID} from '../web/platform/v3/examples/stackoma-v6/starter.js';
import {STACKOMA_V6_ASSEMBLY_SHA} from '../web/platform/v3/examples/stackoma-v6/products.js';

const [cadPath,headPath,chassisPath,outputPath] = process.argv.slice(2);
if (!outputPath) throw new Error('Usage: node tools/make-stackoma-v6-project.mjs <assembly.glb> <head build> <chassis build> <output.aiesp.zip>');
const stamp = '2026-12-11T00:00:00.000Z';
const cadSha = STACKOMA_V6_ASSEMBLY_SHA;
const catalog = Object.fromEntries(await Promise.all(['products','accessories','firmwares'].map(async name=>[
  name,JSON.parse(await readFile(new URL(`../web/platform/catalog/${name}.json`,import.meta.url),'utf8')).items,
])));
const validate = scene=>validateScene(scene,catalog);
const assets = new Map();
const store = {async putAsset(bytes,{mime}={}){
  const data=new Uint8Array(bytes),sha256=await hashProjectBytes(data);
  assets.set(sha256,{data,mime});
  return {sha256,bytes:data.byteLength};
}};

async function sourceFiles(role) {
  const common=['protocol.c','protocol.h','link.c','link.h','stackoma-profile.h'];
  const roleFiles=role==='head' ? ['head.c','head-display.c','head-display.h'] : ['chassis.c','actuators.c','actuators.h'];
  const files=await Promise.all([...common,...roleFiles].map(async file=>{
    const path=`main/${file}`;
    return [path,await readFile(new URL(`../examples/stackoma-v6/${path}`,import.meta.url),'utf8')];
  }));
  return Object.fromEntries([...files,['main/stackoma-config.h','#pragma once\n#define CONFIG_STACKOMA_SIMULATOR 1\n']]);
}

async function firmware(dir, chip, scopeId) {
  const layoutPath='flasher_args.json';
  const layout=await readFile(join(dir,layoutPath));
  const {flash_files,extra_esptool_args,flash_settings}=JSON.parse(layout);
  assert.equal(extra_esptool_args.chip,chip);
  assert.equal(flash_settings.flash_size,'16MB');
  const files=await Promise.all([layoutPath,...Object.values(flash_files)].map(async path=>{
    assert.match(path,/^(?:[a-z0-9_./-]+)\.(?:bin|json)$/i);
    assert.ok(!path.includes('..')&&!path.startsWith('/'));
    const file=new File([path===layoutPath?layout:await readFile(join(dir,path))],basename(path));
    Object.defineProperty(file,'webkitRelativePath',{value:path});
    return file;
  }));
  const {resources,...imported}=await preserveFirmwareSource(store,{files,bootMode:'rom'},
    {group:'import',scopeId,firmwareResourceId:projectFirmwareResourceId});
  return {build:{imported,selection:{type:'import'}},resources};
}

const [head,chassis,headFiles,chassisFiles,cad]=await Promise.all([
  firmware(headPath,'esp32s3','primary'),firmware(chassisPath,'esp32','chassis'),
  sourceFiles('head'),sourceFiles('chassis'),readFile(cadPath),
]);
assert.equal(await hashProjectBytes(cad),cadSha,'Use the canonical released Stackoma V6 CAD export.');
let project=createProject({projectId:STACKOMA_EXAMPLE_ID,name:'Stackoma V6',now:stamp,
  scene:createDefaultScene(catalog,'m5stack-k151'),files:headFiles,workspace:{guestNetwork:'offline'}});
project=applyProjectTargetChanges(project,[
  {type:'configure',targetId:'primary',name:'StackChan · K151'},
  {type:'setFirmwareRoot',targetId:'primary',root:'firmware/primary/'},
  {type:'setFirmware',targetId:'primary',...head},
  {type:'add',target:{id:'chassis',name:'Core2 v1.1 · K010-V11',scene:createDefaultScene(catalog,'m5stack-k010-v11'),
    system:createStackomaV6System(createStackomaV6PlantSpec())},firmware:{files:chassisFiles}},
  {type:'setFirmware',targetId:'chassis',...chassis},
  {type:'setLinks',links:[{id:'control-radio',kind:'esp-now-logical',a:'primary',b:'chassis'}]},
],{now:stamp,validateScene:validate}).project;
const prepared=await prepareImportedMesh({file:new File([cad],'stackoma-v6.glb',{type:'model/gltf-binary'}),store,project,
  id:'stackoma-v6',name:'Stackoma V6',assemblyId:'stackoma-v6',
  preparation:'Released Stackoma V6 assembly. Source axes (X,Z,-Y) in metres, tire contact plane at Y=0, front toward -Z.'});
const model={...prepared.model,placements:createStackomaV6ModelMounts()};
project=applyProjectChanges(project,[...prepared.operations.filter(op=>op.field!=='models'),{type:'set',field:'models',value:[model]}],
  {now:stamp,validateScene:validate}).project;
const packed=await createProjectZip(project,{getAsset:async hash=>assets.get(hash)});
const scratch=await mkdtemp(join(tmpdir(),'aiesp-stackoma-project-'));
try {
  const temporary=join(scratch,'uncompressed.zip');
  const compressed=join(scratch,'compressed.zip');
  await writeFile(temporary,new Uint8Array(await packed.arrayBuffer()));
  execFileSync('python3',['-c',`
import sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as source, zipfile.ZipFile(sys.argv[2], 'w') as result:
    for member in source.infolist():
        result.writestr(member, source.read(member), compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
`,temporary,compressed]);
  const zip=await readFile(compressed);
  const reopened=await readProjectZip(zip,{validateScene:validate});
  assert.deepEqual(reopened.project,JSON.parse(JSON.stringify(project)));
  assert.equal(reopened.assets.length,assets.size);
  await writeFile(resolve(outputPath),zip);
  const recovery={archiveBytes:zip.length,archiveSha256:await hashProjectBytes(zip),
    assets:reopened.assets.map(({sha256,bytes,mime})=>({sha256,bytes,mime})).sort((a,b)=>a.sha256.localeCompare(b.sha256))};
  await writeFile(join(dirname(resolve(outputPath)),'recovery-assets.js'),
    '// Generated with the built-in project archive; only these exact bytes are eligible for recovery.\nexport const STACKOMA_RECOVERY_ASSETS = '+JSON.stringify(recovery,null,2)+';\n');
  console.log(JSON.stringify({projectId:project.projectId,controllers:project.controllers.targets.map(({id})=>id),
    cadSha256:cadSha,assetCount:assets.size,bytes:zip.length,sha256:await hashProjectBytes(zip)},null,2));
} finally {
  await rm(scratch,{recursive:true,force:true});
}
