#!/usr/bin/env node
// One CI entry point. A missing committed opt-in keeps ordinary local staging.
import {readFile,mkdir,access,writeFile,stat} from 'node:fs/promises';
import {resolve,join,dirname,relative,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync,spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {prepareDistribution,createPendingDistribution,verifyPublicDistribution} from './brand-assets.mjs';
import {assertPublicationBudget} from './brand-asset-publication.mjs';
const TOOL_ROOT=dirname(fileURLToPath(import.meta.url)),ROOT=dirname(TOOL_ROOT),CONFIG='config/pages-publication.json',BRANDS=Object.freeze(['cloudzao','espressif','lilygo','m5stack','seeed','waveshare']),PIN=/^[a-f0-9]{40}$/,ID=/^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const hash=b=>createHash('sha256').update(b).digest('hex'),json=x=>JSON.stringify(x,null,2)+'\n',exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const abort=s=>{if(s?.aborted)throw s.reason||new DOMException('Aborted','AbortError');};
const git=(root,args)=>execFileSync('git',['-C',root,...args],{maxBuffer:64*1024*1024,stdio:['ignore','pipe','pipe']});
const TRANSIENT_PUBLIC_TRANSPORT=new Set(['ECONNRESET','ETIMEDOUT','EAI_AGAIN','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','UND_ERR_SOCKET']);
function transientPublicTransport(error){
 if(!(error instanceof Error)||['AbortError','TimeoutError'].includes(error.name)||error.code==='ABORT_ERR')return false;
 return TRANSIENT_PUBLIC_TRANSPORT.has(error.code)||(error.name==='TypeError'&&error.message==='fetch failed'&&TRANSIENT_PUBLIC_TRANSPORT.has(error.cause?.code));
}
async function publicRetryBackoff(ms,signal){
 abort(signal);await new Promise((resolve,reject)=>{const cleanup=()=>{clearTimeout(timer);signal?.removeEventListener('abort',stop);},stop=()=>{cleanup();reject(signal.reason||new DOMException('Aborted','AbortError'));},timer=setTimeout(()=>{cleanup();resolve();},ms);signal?.addEventListener('abort',stop,{once:true});if(signal?.aborted)stop();});
}
// Retry only fetch rejecting before a Response exists. Never read/retry its body.
export async function fetchPublicWithTransportRetry(input,options={}, {fetchImpl=(...args)=>fetch(...args)}={}){
 abort(options.signal);if(typeof input!=='string'&&!(input instanceof URL))throw Error('Publication fetch requires a fixed URL');const url=new URL(input).href,request={...options},method=request.method??'GET';if(!['HEAD','GET'].includes(method))throw Error('Publication retry supports only HEAD or GET');
 for(let attempt=0;attempt<3;attempt++){abort(request.signal);try{const response=await fetchImpl(url,{...request});if(request.signal?.aborted){response.body?.cancel().catch(()=>{});abort(request.signal);}return response;}catch(error){abort(request.signal);if(attempt===2||!transientPublicTransport(error))throw error;await publicRetryBackoff(attempt===0?100:250,request.signal);}}
}

export function validatePagesPublicationConfig(value){
 if(!exact(value,['schemaVersion','mode','brands','models'])||value.schemaVersion!==1||value.mode!=='brand-raw')throw Error('Unsupported Pages publication configuration');
 if(!exact(value.brands,BRANDS)||BRANDS.some(b=>!PIN.test(value.brands[b])))throw Error('Configure exactly six fixed40hex brand commits');
 if(!Array.isArray(value.models)||!value.models.length||value.models.length>8192||value.models.some(m=>typeof m!=='string'||!ID.test(m))||new Set(value.models).size!==value.models.length)throw Error('Models must be a nonempty unique physical-directory list');
 return structuredClone(value);
}
async function committedConfig(root,commit){
 let tracked;try{tracked=git(root,['show',commit+':'+CONFIG]);}catch(e){if(!/does not exist|exists on disk, but not in/.test(String(e.stderr)))throw e;}
 let body;try{body=await readFile(join(root,CONFIG));}catch(e){if(e.code!=='ENOENT')throw e;}
 if(!tracked&&!body)return null;if(!tracked||!body||!tracked.equals(body))throw Error('Pages publication configuration must match the current committed file');
 return{value:validatePagesPublicationConfig(JSON.parse(body)),sha256:hash(body),bytes:body.length};
}
export async function checkPagesPublicationInputs({root,sourceWeb,commit,config,signal}){
 for(const brand of BRANDS){abort(signal);const path='materials/'+brand,pin=git(root,['ls-tree',commit,path]).toString().split(/\s+/)[2];if(pin!==config.brands[brand])throw Error('Configured brand commit differs from fixed core gitlink: '+brand);const repo=join(root,path);if(git(repo,['rev-parse','HEAD']).toString().trim()!==pin)throw Error('Material checkout is not at its fixed core commit: '+brand);git(repo,['cat-file','-e',pin+'^{commit}']);const manifest=JSON.parse(git(repo,['show',pin+':distribution/v1/manifest.json']));if(manifest.schemaVersion!==1||!Array.isArray(manifest.objects))throw Error('Existing schema1 packed distribution manifest required: '+brand);const sources=new Set(manifest.objects.flatMap(o=>(o.sources||[]).map(s=>s.materialSource?.commit)));for(const original of sources){abort(signal);if(!PIN.test(original||''))throw Error('Distribution source commit must be fixed40hex: '+brand);try{git(repo,['cat-file','-e',original+'^{commit}']);}catch{throw Error('Missing fixed source commit; checkout full submodule history: '+brand+'/'+original);}}}
 for(const id of config.models){abort(signal);if(['m5stack-stopwatch','m5stack-papermono','m5stack-gps-u032-v11'].includes(id))throw Error('Specialized local-only model cannot be selected: '+id);const path=join(sourceWeb,'platform/assets',id,'model.json');let s;try{s=await stat(path);}catch(e){if(e.code==='ENOENT')throw Error('Unknown selected model directory: '+id);throw e;}if(!s.isFile())throw Error('Selected model metadata is not a file: '+id);}
}
export async function runPublicationCommand(script,args,{signal}={}){
 abort(signal);await new Promise((resolve,reject)=>{const grouped=process.platform!=='win32',child=spawn(process.execPath,[join(TOOL_ROOT,script),...args],{stdio:['ignore','inherit','inherit'],detached:grouped});const stop=()=>{try{if(grouped)process.kill(-child.pid,'SIGTERM');else child.kill('SIGTERM');}catch(e){if(e.code!=='ESRCH')reject(e);}};signal?.addEventListener('abort',stop,{once:true});if(signal?.aborted)stop();const cleanup=()=>signal?.removeEventListener('abort',stop);child.once('error',e=>{cleanup();reject(e);});child.once('exit',(code,why)=>{cleanup();if(signal?.aborted)reject(signal.reason||new DOMException('Aborted','AbortError'));else code===0?resolve():reject(Error(`${script} failed (${why||code})`));});});abort(signal);
}
async function absent(path){try{await access(path);throw Error('Publication output/work directory already exists: '+path);}catch(e){if(e.code!=='ENOENT')throw e;}}
export async function publishPlatformPages({root=ROOT,sourceWeb=join(root,'web'),output=join(root,'target/pages'),signal,fetchImpl=(...a)=>fetch(...a),runCommand=runPublicationCommand}={}){
 root=resolve(root);sourceWeb=resolve(sourceWeb);output=resolve(output);abort(signal);const rel=relative(sourceWeb,output);if(!rel||rel!=='..'&&!rel.startsWith('..'+sep))throw Error('Publication destination must be outside source');
 const commit=git(root,['rev-parse','HEAD']).toString().trim(),descriptor=await committedConfig(root,commit);abort(signal);
 if(!descriptor){await runCommand('stage-platform-pages.mjs',[sourceWeb,output],{signal});await runCommand('check-staged-model-assets.mjs',[sourceWeb,output],{signal});return{schemaVersion:1,status:'CHECKED_LOCAL_PUBLICATION',mode:'local',coreCommit:commit,ordinaryStageAndChecker:true};}
 const config=descriptor.value;await checkPagesPublicationInputs({root,sourceWeb,commit,config,signal});const work=output+'.brand-raw-work';await absent(output);await absent(work);await mkdir(work,{recursive:true});
 const intermediate=join(work,'intermediate'),prepared=join(work,'prepared'),pending=join(work,'pending.json'),index=join(work,'public-index.json');let phase='intermediate';
 try{
  await runCommand('stage-platform-pages.mjs',[sourceWeb,intermediate,'--brand-raw-intermediate'],{signal});abort(signal);
  phase='committed-prepare';await prepareDistribution({root,sourceWeb:intermediate,output:prepared,modelIds:config.models,transport:'committed',coreCommit:commit,commits:config.brands});abort(signal);
  phase='local-bind';await createPendingDistribution({draft:join(prepared,'draft.json'),materialsRoot:root,commits:config.brands,output:pending});abort(signal);
  phase='public-verify';await verifyPublicDistribution({candidate:pending,output:index,fetchImpl:(url,options)=>fetchPublicWithTransportRetry(url,{...options,signal},{fetchImpl})});abort(signal);
  phase='final-assemble';await runCommand('brand-assets.mjs',['assemble','--source-web',intermediate,'--index',index,'--output',output],{signal});abort(signal);const final=JSON.parse(await readFile(output+'.brand-assets-receipt.json'));
  if(final.status!=='FINAL_CHECKED_WITHIN_CAP'||!final.finalChecks?.checkedModels?.allDecodedGeometryBytesIdentical||!final.finalChecks?.closure?.allPresent||!final.finalChecks.checkedKnowledge||!final.finalChecks.checkedCatalogs)throw Error('Assembler did not return a complete production publication check');assertPublicationBudget(final.publishedBytes);abort(signal);
  const receipt={schemaVersion:1,status:'CHECKED_BRAND_RAW_PUBLICATION',mode:'brand-raw',coreCommit:commit,configuration:{path:CONFIG,sha256:descriptor.sha256,bytes:descriptor.bytes},brandCommits:config.brands,models:config.models,logicalIndexGeneratedFromThisIntermediate:true,transport:'committed',finalBytes:final.publishedBytes,finalReceipt:output+'.brand-assets-receipt.json',work};await writeFile(join(work,'publication-receipt.json'),json(receipt));return receipt;
 }catch(error){await writeFile(join(work,'publication-failure.json'),json({schemaVersion:1,status:'FAILED_NOT_DEPLOYABLE',phase,coreCommit:commit,error:String(error.message),aborted:!!signal?.aborted}));throw error;}
}
async function main(){const args=process.argv.slice(2);if(args.length>2||args.some(v=>v.startsWith('--')))throw Error('Usage: publish-platform-pages.mjs [source-web] [new-output]');const controller=new AbortController(),stop=()=>controller.abort(new DOMException('Publication cancelled','AbortError'));process.once('SIGINT',stop);process.once('SIGTERM',stop);try{const result=await publishPlatformPages({sourceWeb:args[0]?resolve(args[0]):undefined,output:args[1]?resolve(args[1]):undefined,signal:controller.signal});console.log(json(result));}finally{process.removeListener('SIGINT',stop);process.removeListener('SIGTERM',stop);}}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(e=>{console.error(e.message);process.exitCode=1;});
