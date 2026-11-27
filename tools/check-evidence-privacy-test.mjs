import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {gzipSync} from 'node:zlib';
import {test} from 'node:test';
const script=new URL('./check-evidence-privacy.mjs',import.meta.url).pathname;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
function fixture(){
  const root=mkdtempSync(join(tmpdir(),'evidence-material-'));
  const put=(path,bytes)=>{mkdirSync(join(root,path,'..'),{recursive:true});writeFileSync(join(root,path),bytes);};
  const receipt=(path,bytes)=>({path,bytes:Buffer.byteLength(bytes),sha256:hash(bytes)});
  execFileSync('git',['init','--quiet'],{cwd:root});
  put('.gitignore','/docs/evidence/\n/materials/\n/archives/\n');execFileSync('git',['add','.gitignore'],{cwd:root});
  const data=gzipSync('Anonymous sample: /home/alice/input; elapsed 12 ms\n');
  const entry={...receipt('docs/evidence/sample.json.gz',data),mode:0o644,storage:{module:'common-runtime',path:'objects/sample.json.gz'}};
  const metadata='Public evidence index\n';
  const runtime={schemaVersion:1,id:'common-runtime',files:[],dependencies:[],metadataFiles:[receipt('README.md',metadata)]};
  const archive={schemaVersion:1,id:'research-evidence',files:[entry],dependencies:['common-runtime'],metadataFiles:[receipt('README.md',metadata)]};
  const layout={schemaVersion:1,coreFiles:[],modules:[]};
  for(const[id,path,value,profile]of [['common-runtime','materials/common/runtime',runtime,'runtime'],['research-evidence','archives/research-evidence',archive,'full']]){
    put(path+'/README.md',metadata);const bytes=JSON.stringify(value);put(path+'/manifest.json',bytes);
    layout.modules.push({id,path,profile,manifestSha256:hash(bytes)});
  }
  put('materials/common/runtime/objects/sample.json.gz',data);
  const save=()=>put('config/material-workspace.json',JSON.stringify(layout));save();
  const update=(id,edit)=>{const module=layout.modules.find(m=>m.id===id),path=module.path+'/manifest.json',value=JSON.parse(readFileSync(join(root,path)));edit(value);const bytes=JSON.stringify(value);put(path,bytes);module.manifestSha256=hash(bytes);save();};
  return{root,put,layout,save,update,entry,run:(paths=[])=>spawnSync(process.execPath,[script,...paths],{cwd:root,encoding:'utf8'}),close:()=>rmSync(root,{recursive:true,force:true})};
}
function check(edit,pattern){const f=fixture();try{edit(f);const result=f.run();assert.notEqual(result.status,0,result.stdout);assert.match(result.stderr,pattern);}finally{f.close();}}

test('ignored CAS evidence is scanned by logical name, including gzip and dependency metadata',()=>{
  const f=fixture();try{const result=f.run();assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/1 logical material files/);assert.match(result.stdout,/1 gzip files/);assert.match(result.stdout,/4 material metadata files/);}finally{f.close();}
});
test('sensitive compressed object fails without exposing the sensitive value',()=>{
  const f=fixture();try{const data=gzipSync('/home/private-operator/input');f.put('materials/common/runtime/objects/sample.json.gz',data);f.update('research-evidence',m=>Object.assign(m.files[0],{bytes:data.length,sha256:hash(data)}));const result=f.run();assert.equal(result.status,1);assert.match(result.stderr,/docs\/evidence\/sample.json.gz: personal home-directory label/);assert.doesNotMatch(result.stderr,/private-operator/);}finally{f.close();}
});
test('root research stays private material and compressed content is inspected',()=>{
  const f=fixture();try{
    f.update('research-evidence',m=>{m.files[0].path='research/sample.json.gz';});
    let result=f.run(['research']);assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/1 logical material files/);
    const data=gzipSync('/home/private-researcher/input');f.put('materials/common/runtime/objects/sample.json.gz',data);
    f.update('research-evidence',m=>Object.assign(m.files[0],{bytes:data.length,sha256:hash(data)}));
    result=f.run(['research']);assert.equal(result.status,1);assert.match(result.stderr,/research\/sample.json.gz: personal home-directory label/);assert.doesNotMatch(result.stderr,/private-researcher/);
  }finally{f.close();}
});
test('material metadata is scanned as well as evidence objects',()=>{
  check(f=>{const bytes='contact person@private.example';f.put('materials/common/runtime/README.md',bytes);f.update('common-runtime',m=>Object.assign(m.metadataFiles[0],{bytes:Buffer.byteLength(bytes),sha256:hash(bytes)}));},/README.md: email or personal SSH target/);
});
test('manifest and object hashes are mandatory',()=>{
  check(f=>f.put('archives/research-evidence/manifest.json','{}'),/manifest hash mismatch/);
  check(f=>f.put('materials/common/runtime/objects/sample.json.gz','changed'),/bytes\/hash mismatch/);
  check(f=>f.put('materials/common/runtime/README.md','changed'),/bytes\/hash mismatch/);
});
test('missing and undeclared object dependencies fail closed',()=>{
  check(f=>f.update('research-evidence',m=>m.dependencies.push('missing')),/Missing or invalid material dependency/);
  check(f=>f.update('research-evidence',m=>m.dependencies=[]),/Undeclared material dependency/);
});
test('assembled ignored copies cannot conceal corruption or symlinks',()=>{
  check(f=>f.put('docs/evidence/sample.json.gz','changed'),/bytes\/hash mismatch/);
  check(f=>{mkdirSync(join(f.root,'docs/evidence'),{recursive:true});symlinkSync(join(f.root,'materials/common/runtime/objects/sample.json.gz'),join(f.root,'docs/evidence/sample.json.gz'));},/Symlink material path/);
});
test('logical and storage traversal and core collisions are rejected',()=>{
  check(f=>{f.layout.modules[0].path='somewhere';f.save();},/Unexpected material mount path/);
  check(f=>f.update('research-evidence',m=>m.files[0].storage.path='../escape'),/Unsafe material path/);
  check(f=>f.update('research-evidence',m=>m.files[0].path='../escape'),/Unsafe material path/);
  check(f=>{f.layout.coreFiles=[f.entry];f.save();},/Core\/material path collision/);
});
test('tracked core evidence remains protected and empty selections fail',()=>{
  check(f=>{f.put('docs/evidence/core.txt','person@private.example');execFileSync('git',['add','-f','docs/evidence/core.txt'],{cwd:f.root});},/core.txt: email or personal SSH target/);
  const f=fixture();try{const result=f.run(['docs/evidence/absent*']);assert.notEqual(result.status,0);assert.match(result.stderr,/No evidence matched/);}finally{f.close();}
});
