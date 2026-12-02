#!/usr/bin/env node
// Derive inventory/evidence facts and byte bindings, without executing firmware.
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {resolve,relative} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {fingerprintAsset,fingerprintRenderer,COMPLETION_RUBRIC,APPEARANCE_RUBRIC} from '../web/platform/adaptation-score.js';
import {verifiedPublicationDistribution} from './brand-asset-publication.mjs';
import {createDefaultScene} from '../web/platform/catalog.js';
import {isPickerProduct} from '../web/platform/catalog-selection.js';
const root=resolve(fileURLToPath(new URL('..',import.meta.url))),args=process.argv.slice(2),option=(name,fallback)=>{const i=args.indexOf(name);return i<0?fallback:args[i+1];},platform=resolve(option('--platform-root',resolve(root,'web/platform')));
const output=resolve(option('--out',resolve(platform,'catalog/adaptation-audit.json'))),hashBytes=bytes=>createHash('sha256').update(bytes).digest('hex'),json=async path=>JSON.parse(await readFile(path)),read=async url=>new Uint8Array(await readFile(url));
const productPath=resolve(platform,'catalog/products.json'),accessoryPath=resolve(platform,'catalog/accessories.json'),inventoryPath=resolve(platform,'catalog/adaptation-inventories.json'),matrixPath=resolve(root,'docs/platform/evidence/m5-runtime-coverage-final-20261126/matrix.json');
const [products,accessories,inventories,matrix]=await Promise.all([productPath,accessoryPath,inventoryPath,matrixPath].map(json));
const distribution=option('--brand-index',null)?(await verifiedPublicationDistribution(platform,option('--brand-index'))).loader:null;
const renderer=await fingerprintRenderer(pathToFileURL(platform+'/'),{read,hashBytes});
const evidenceCache=new Map(),fileEvidence=async path=>{
  if(!path.startsWith('docs/platform/')||path.split('/').includes('..'))throw Error('Inventory evidence must be retained platform documentation');
  if(!evidenceCache.has(path)){const bytes=await readFile(resolve(root,path));evidenceCache.set(path,{path,sha256:hashBytes(bytes)});}
  return evidenceCache.get(path);
};
const expandedInventories=structuredClone(inventories.subjects);
for(const inventory of Object.values(expandedInventories))for(const field of ['components','functions','firmware'])if(inventory[field])for(const item of inventory[field].items){
  if(!['verified','partial','missing','failed','unknown'].includes(item.status)||!Array.isArray(item.evidencePaths))throw Error('Invalid curated inventory item');
  item.evidence=await Promise.all(item.evidencePaths.map(fileEvidence));delete item.evidencePaths;
  if(item.status!=='unknown'&&!item.evidence.length)throw Error('An asserted inventory outcome needs retained evidence');
}
// Failed distribution rows must survive the final fail-closed throw. Keep this
// diagnostic separate from the successful audit and remove machine paths/tokens.
const diagnosticText=(value,limit=512)=>{const urls=[];let text=String(value??'').replace(/(?:https?|file):\/\/[^\s"'<>]+/g,value=>{let safe='$LOCAL_FILE';try{const u=new URL(value);if(u.protocol!=='file:'){u.username='';u.password='';u.search='';u.hash='';safe=u.href;}}catch{}return`$URL${urls.push(safe)-1}$`;});text=text.replace(/(^|[\s("'=:\[])(?:[A-Za-z]:[\\/]|\/)[^\s"'<>),;\]]*/g,'$1$LOCAL_PATH').replace(/\$URL(\d+)\$/g,(_,i)=>urls[Number(i)]);return text.length>limit?text.slice(0,limit)+'…':text;};
const diagnosticError=error=>{const seen=new Set();let nodes=0;const visit=(e,depth=0)=>{if(!e||seen.has(e)||depth>=6||nodes++>=12)return null;seen.add(e);return{name:diagnosticText(e.name||'Error',80),message:diagnosticText(e.message||e),...(e.code?{code:diagnosticText(e.code,80)}:{}),...(e.cause?{cause:visit(e.cause,depth+1)}:{}),...(Array.isArray(e.errors)?{errors:e.errors.slice(0,4).map(x=>visit(x,depth+1)),omittedErrors:Math.max(0,e.errors.length-4)}:{})};};return visit(error);};
const assetFailures=[];
const rows=[];
for(const [catalogKind,items]of [['product',products.items],['accessory',accessories.items]])for(const item of items){
  const kind=catalogKind==='product'?isPickerProduct(item)?'controller':'internal-product':'accessory';
  const modelUrl=catalogKind==='product'?item.model?.url:item.visual?.modelUrl,knowledgeUrl=item.knowledgeUrl;
  let asset={status:'unavailable',modelUrl:modelUrl||null,sha256:null,files:[]},knowledge={status:'unavailable',facts:0,sources:0};
  if(modelUrl){
    const url=new URL(modelUrl,pathToFileURL(platform+'/'));if(!fileURLToPath(url).startsWith(platform+'/assets/'))throw Error('Model URL escapes local assets: '+item.id);
    try{asset={status:'available',modelUrl,...await fingerprintAsset(url,{read,hashBytes,...(distribution?{distribution}:{})})};}catch(error){asset.status='error';asset.reason=error.code==='ENOENT'?'声明的模型文件缺失':String(error.message);if(distribution)assetFailures.push({id:diagnosticText(item.id,160),kind:diagnosticText(kind,40),modelUrl:diagnosticText(String(modelUrl).split(/[?#]/,1)[0]),reason:diagnosticText(asset.reason),error:diagnosticError(error)});}
  }
  if(knowledgeUrl){const path=resolve(platform,knowledgeUrl);if(!path.startsWith(platform+'/knowledge/'))throw Error('Knowledge URL escapes local knowledge');const bytes=await readFile(path),data=JSON.parse(bytes);knowledge={status:'available',url:knowledgeUrl,sha256:hashBytes(bytes),facts:data.facts?.length||0,sources:data.sources?.length||0};}
  const retained=matrix.products.find(p=>p.productId===item.id),runtime=catalogKind==='product'?{status:item.runtime?.status||'unavailable',board:item.runtime?.board||null}:null;
  // Historical references stay historical even when current catalog flags change.
  const execution=retained?{scope:retained.functionalEvidence.scope,checkedAt:matrix.checkedAt,sourceRevision:matrix.sourceRevision,references:[...retained.functionalEvidence.exactReferences],sharedBoardReferences:[...retained.functionalEvidence.sharedBoardReferences],rerun:false}:null;
  rows.push({id:item.id,kind,name:item.name,manufacturer:item.manufacturer||'未标注',sku:item.sku||'',family:item.family||null,asset,knowledge,runtime,execution,defaultKeyMapping:catalogKind==='product'?createDefaultScene({products:[item]},item.id).keyMapping:null,declared:{display:!!item.display,controls:item.controls?.length||0,interfaces:item.interfaces?.length||0},limitations:item.limitations||[],inventory:expandedInventories[item.id]||null});
}
for(const id of Object.keys(expandedInventories))if(!rows.some(r=>r.id===id))throw Error('Unknown inventory subject '+id);
if(distribution&&rows.some(r=>r.asset.status==='error')){
 const diagnostics={schemaVersion:1,status:'FAILED_NOT_DEPLOYABLE',phase:'adaptation-audit',totalErrors:assetFailures.length,errors:assetFailures.slice(0,50),truncatedErrors:Math.max(0,assetFailures.length-50)};
 while(Buffer.byteLength(JSON.stringify(diagnostics))>256*1024&&diagnostics.errors.length>1){diagnostics.errors.pop();diagnostics.truncatedErrors++;}
 console.error('RAW_PUBLICATION_ASSET_ERRORS '+JSON.stringify(diagnostics));
 throw Error('Raw publication audit contains unresolved model dependencies');
}
const report={schemaVersion:1,rubricVersion:COMPLETION_RUBRIC,appearanceRubricVersion:APPEARANCE_RUBRIC,generatedAt:option('--timestamp',new Date().toISOString()),sourceRevision:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),artifactScope:args.includes('--platform-root')?'published-tree':'source-tree',inputs:await Promise.all([productPath,accessoryPath,inventoryPath,matrixPath].map(async path=>({path:path.startsWith(platform+'/')?`${args.includes('--platform-root')?'$PUBLISH_ROOT/platform':'web/platform'}/${relative(platform,path)}`:relative(root,path),sha256:hashBytes(await readFile(path))}))),renderer,counts:{controllers:products.items.filter(isPickerProduct).length,internalProducts:products.items.filter(p=>!isPickerProduct(p)).length,accessories:accessories.items.length,subjects:rows.length,inventoried:rows.filter(r=>r.inventory).length},subjects:rows};
if(option('--subject',null)){
  const subject=rows.find(r=>r.id===option('--subject'));if(!subject)throw Error('Unknown subject');
  console.log(JSON.stringify({subjectId:subject.id,asset:subject.asset,renderer},null,2));
}else if(args.includes('--check')){
  const existing=await json(output);report.generatedAt=existing.generatedAt;report.sourceRevision=existing.sourceRevision;
  if(JSON.stringify(report)!==JSON.stringify(existing))throw Error('Adaptation audit is stale; rebuild with node tools/build-adaptation-audit.mjs');
  console.log(JSON.stringify({valid:true,...report.counts}));
}else{await writeFile(output,JSON.stringify(report)+'\n');console.log(JSON.stringify({output:relative(root,output),...report.counts,rendererSha256:renderer.sha256}));}
