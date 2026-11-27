#!/usr/bin/env node
// Check logical evidence and its pinned material objects without printing personal values.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,lstatSync,readFileSync} from 'node:fs';
import {resolve,join,sep} from 'node:path';
import {gunzipSync} from 'node:zlib';

const args=process.argv.slice(2),roots=[];
let manifest='config/material-workspace.json',explicitManifest=false;
for(let i=0;i<args.length;i++){
  if(args[i]==='--material-manifest'){manifest=args[++i];explicitManifest=true;if(!manifest)throw Error('--material-manifest requires a path');}
  else if(args[i].startsWith('--'))throw Error('Unknown option: '+args[i]);
  else roots.push(args[i]);
}
if(!roots.length)roots.push('docs/evidence');
const root=process.cwd(),hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const safePath=(base,name)=>{
  if(typeof name!=='string'||!name||name.includes('\\')||name.includes('\0')||name.split('/').some(p=>!p||p==='.'||p==='..')||name.startsWith('/'))throw Error('Unsafe material path');
  const path=resolve(base,name);if(!path.startsWith(resolve(base)+sep))throw Error('Material path escapes its root');
  let current=base;if(lstatSync(current).isSymbolicLink())throw Error('Symlink material root');
  for(const part of name.split('/')){current=join(current,part);if(existsSync(current)&&lstatSync(current).isSymbolicLink())throw Error('Symlink material path: '+name);}
  return path;
};
const matches=name=>roots.some(pattern=>{
  const escaped=pattern.replace(/\/$/,'').split('*').map(part=>part.replace(/[.+?^${}()|[\]\\]/g,'\\$&')).join('.*');
  return new RegExp('^'+escaped+'(?:/.*)?$').test(name);
});
const validReceipt=entry=>{
  if(!entry||!Number.isSafeInteger(entry.bytes)||entry.bytes<0||!/^[a-f0-9]{64}$/.test(entry.sha256||''))throw Error('Invalid material content receipt');
};
const checked=(path,entry)=>{
  validReceipt(entry);const bytes=readFileSync(path);
  if(bytes.length!==entry.bytes||hash(bytes)!==entry.sha256)throw Error('Material bytes/hash mismatch: '+entry.path);
  return bytes;
};
const inputs=new Map(),add=(name,bytes)=>{if(!inputs.has(name))inputs.set(name,bytes);};
let materialFiles=0,metadataFiles=0;
if(explicitManifest||existsSync(resolve(root,manifest))){
  const manifestPath=safePath(root,manifest),raw=readFileSync(manifestPath),layout=JSON.parse(raw);
  if(layout.schemaVersion!==1||!Array.isArray(layout.modules)||!Array.isArray(layout.coreFiles))throw Error('Unsupported material workspace');
  add(manifest,raw); // Core lock metadata must pass the same privacy patterns.
  const modules=new Map(),logicalPaths=new Set();
  for(const module of layout.modules){
    if(typeof module.id!=='string'||modules.has(module.id)||!['runtime','full'].includes(module.profile))throw Error('Invalid or duplicate material module');
    const identity=/^([a-z0-9][a-z0-9-]*)-(runtime|sources)$/.exec(module.id);
    const expected=module.id==='research-evidence'?'archives/research-evidence':identity?`materials/${identity[1]}/${identity[2]}`:null;
    if(!expected||module.path!==expected)throw Error('Unexpected material mount path: '+module.id);
    const location=safePath(root,module.path),file=safePath(location,'manifest.json'),bytes=readFileSync(file);
    if(!/^[a-f0-9]{64}$/.test(module.manifestSha256||'')||hash(bytes)!==module.manifestSha256)throw Error('Material manifest hash mismatch: '+module.id);
    const value=JSON.parse(bytes);
    if(value.schemaVersion!==1||value.id!==module.id||!Array.isArray(value.files)||!Array.isArray(value.metadataFiles)||!Array.isArray(value.dependencies))throw Error('Invalid material manifest: '+module.id);
    modules.set(module.id,{location,value});add(module.path+'/manifest.json',bytes);metadataFiles++;
  }
  for(const [id,{location,value}]of modules){
    if(new Set(value.dependencies).size!==value.dependencies.length||value.dependencies.some(dependency=>dependency===id||!modules.has(dependency)))throw Error('Missing or invalid material dependency: '+id);
    for(const entry of value.metadataFiles){
      if(entry.path!=='README.md'&&!/^(controllers|accessories|shared)\//.test(entry.path))throw Error('Invalid material metadata path');
      add(layout.modules.find(module=>module.id===id).path+'/'+entry.path,checked(safePath(location,entry.path),entry));metadataFiles++;
    }
    for(const entry of value.files){
      safePath(root,entry.path);validReceipt(entry);
      if(logicalPaths.has(entry.path)||![0o644,0o755].includes(entry.mode))throw Error('Duplicate or invalid logical material path: '+entry.path);
      logicalPaths.add(entry.path);
      const allowed=id==='research-evidence'?/^(research\/|docs\/(research|platform\/(research|evidence)|evidence)\/)/:/^web\/platform\/(assets|knowledge)\//;
      if(!allowed.test(entry.path))throw Error('Material cannot replace core content: '+entry.path);
      const owner=entry.storage?.module;
      if(!modules.has(owner)||(owner!==id&&!value.dependencies.includes(owner)))throw Error('Undeclared material dependency: '+id);
      const source=safePath(modules.get(owner).location,entry.storage.path);
      if(!matches(entry.path))continue;
      const bytes=checked(source,entry),assembled=safePath(root,entry.path);
      if(existsSync(assembled)){
        checked(assembled,entry);
        if((lstatSync(assembled).mode&0o777)!==entry.mode)throw Error('Assembled mode mismatch: '+entry.path);
      }
      add(entry.path,bytes);materialFiles++;
    }
  }
  for(const entry of layout.coreFiles){
    safePath(root,entry.path);validReceipt(entry);
    if(logicalPaths.has(entry.path))throw Error('Core/material path collision: '+entry.path);
    if(matches(entry.path))add(entry.path,checked(safePath(root,entry.path),entry));
  }
}
const tracked=execFileSync('git',['ls-files','-z','--',...roots],{encoding:'utf8'}).split('\0').filter(Boolean);
for(const file of tracked)add(file,readFileSync(safePath(root,file)));
if(!materialFiles&&!tracked.length)throw Error('No evidence matched the requested logical paths.');
const rules=[
  ['personal home-directory label', /\/(?:Users|home)\/(?!alice(?:[/\s"'`\\<>]|$))[^/\s"'`\\<>]+/],
  ['email or personal SSH target', /\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/i],
  ['local hostname', /\b[\w-]+\.local\b/],
  ['personal application inventory', /Discord|Telegram|Signal(?: Beta)?\.app|zoom\.us/i],
  ['raw process inventory', /^\s*\d+\s+\d+\.\d+\s+\/(?:Applications|System)\//m],
  ['host identity field', /User ID:\s*\d+|HostKeyAlias=|\b(?:HostName|ComputerName|Serial Number|Hardware UUID):/i],
];
let failed=0,compressed=0;
for(const[file,input]of inputs){
  let bytes=input;if(file.endsWith('.gz')){bytes=gunzipSync(bytes);compressed++;}
  if(bytes.includes(0))continue; // Binary artifacts still require manual review.
  for(const[label,pattern]of rules)if(pattern.test(bytes.toString('utf8'))){console.error(`${file}: ${label}`);failed++;}
}
if(failed)process.exitCode=1;
else console.log(`PASS: ${inputs.size} inputs checked (${materialFiles} logical material files, ${metadataFiles} material metadata files, ${compressed} gzip files); no configured privacy patterns found. Manual review is still required.`);
