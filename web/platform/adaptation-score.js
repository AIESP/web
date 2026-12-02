// Scores are evidence summaries. Catalog/model presence never awards points.
import {geometryAssetName,geometryAssetUrl} from './geometry-transport.js';
import {brandAssets} from './brand-assets.js';
export const COMPLETION_RUBRIC='completion-v1';
export const APPEARANCE_RUBRIC='appearance-v1';
export const APPEARANCE_ITEMS=Object.freeze([
  {id:'silhouette',name:'外形与比例',weight:25},
  {id:'openings',name:'开孔与缺口',weight:25},
  {id:'connectors',name:'接口数量、位置与朝向',weight:25},
  {id:'surface',name:'标签、颜色与贴图',weight:15},
  {id:'render',name:'破面、穿插与闪烁',weight:10},
]);
export const RENDERER_ENTRIES=Object.freeze(['manufacturer-model.js','scene-view.js']);
const hash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const text=(value,max=2000)=>typeof value==='string'&&value.length<=max;
const strings=(value,max=40)=>Array.isArray(value)&&value.length<=max&&value.every(v=>text(v));
const fileName=value=>text(value,200)&&value.length>0&&!value.includes('\\')&&!value.startsWith('/')&&!value.split('/').some(p=>p==='..'||p==='.'||!p)&&!/[\x00-\x1f%?#:]/.test(value);
export const canonicalFileList=files=>JSON.stringify([...files].sort((a,b)=>a.file.localeCompare(b.file,'en')));
export async function sha256(bytes){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(n=>n.toString(16).padStart(2,'0')).join('');}

export function assetFiles(metadata){
  const files=new Set();
  if(metadata.binary){try{files.add(geometryAssetName(metadata));}catch(error){throw Error('模型依赖路径无效。',{cause:error});}}
  for(const part of [...(metadata.parts||[]),...(metadata.derivedParts||[]),...(metadata.derivedSurfaces||[])]){
    const texture=typeof part.texture==='string'?part.texture:part.texture?.file;if(texture){if(!fileName(texture))throw Error('模型依赖路径无效。');files.add(texture);}
  }
  for(const texture of metadata.textures||[])if(texture.file){if(!fileName(texture.file))throw Error('模型依赖路径无效。');files.add(texture.file);}
  return [...files].sort();
}
export async function fingerprintAsset(modelUrl,{read,hashBytes=sha256,distribution=read?null:brandAssets}={}){
  const transports=[];
  if(!read)read=async url=>{const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw Error(`模型依赖 HTTP ${r.status}`);return new Uint8Array(await r.arrayBuffer());};
  const bytes=await read(modelUrl),plain=modelUrl.pathname.endsWith('.gz')?new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()):bytes;
  const metadata=JSON.parse(new TextDecoder().decode(plain));
  const files=[{file:modelUrl.pathname.split('/').at(-1),sha256:await hashBytes(bytes)}];
  for(const file of assetFiles(metadata)){const url=file===metadata.binary?geometryAssetUrl(metadata,modelUrl):new URL(file,modelUrl),mapped=await distribution?.mapped(url,file===metadata.binary?'geometry':'texture',metadata.artifacts?.[file]);if(mapped)transports.push({file,...mapped.receipt});files.push({file,sha256:await hashBytes(mapped?mapped.bytes:await read(url))});}
  files.sort((a,b)=>a.file.localeCompare(b.file,'en'));
  return {sha256:await hashBytes(new TextEncoder().encode(canonicalFileList(files))),files,...(transports.length?{transports}:{})};
}
export async function fingerprintRenderer(platformUrl,{read,hashBytes=sha256}={}){
  if(!read)read=async url=>{const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw Error(`渲染依赖 HTTP ${r.status}`);return new Uint8Array(await r.arrayBuffer());};
  const base=new URL('./',platformUrl),files=[],seen=new Set(),pending=RENDERER_ENTRIES.map(entry=>new URL(entry,base));
  while(pending.length){
    const url=pending.pop();url.search='';if(seen.has(url.href))continue;seen.add(url.href);
    if(url.origin!==base.origin||!url.pathname.startsWith(base.pathname))throw Error('渲染依赖必须在本地平台目录。');
    const bytes=await read(url),code=new TextDecoder().decode(bytes);files.push({file:decodeURIComponent(url.pathname.slice(base.pathname.length)),sha256:await hashBytes(bytes)});
    for(const match of code.matchAll(/(?:\bfrom\s*|\bimport\s*)['"](\.\.?\/[^'"]+\.(?:js|mjs)(?:\?[^'"]*)?)['"]/g))pending.push(new URL(match[1],url));
  }
  files.sort((a,b)=>a.file.localeCompare(b.file,'en'));
  return {sha256:await hashBytes(new TextEncoder().encode(canonicalFileList(files))),files};
}

export function validateAppearanceReview(value){
  if(!value||value.format!=='esp-appearance-review'||value.schemaVersion!==1||value.rubricVersion!==APPEARANCE_RUBRIC||!text(value.subjectId,120)||!value.subjectId||!Number.isFinite(Date.parse(value.reviewedAt)))throw Error('外观评审格式、对象或量表版本无效。');
  const reviewer=value.reviewer,bindings=value.bindings;
  if(!reviewer||!['model','human'].includes(reviewer.kind)||!text(reviewer.name,150)||!reviewer.name||!text(reviewer.version,150)||!bindings||!hash(bindings.assetSha256)||!hash(bindings.rendererSha256))throw Error('评审人或资产、渲染器绑定缺失。');
  if(!text(bindings.capture?.description,3000)||!bindings.capture.description||!hash(bindings.capture?.sha256))throw Error('截图的相机、材质、爆炸图状态及捕获配置 hash 必须记录。');
  for(const name of ['references','renders']){const key=name==='references'?'id':'view';if(!Array.isArray(bindings[name])||bindings[name].length<1||bindings[name].length>40||bindings[name].some(x=>!x||!text(x[key],150)||!x[key]||!hash(x.sha256)))throw Error('参考照与渲染截图必须逐张绑定 SHA-256。');}
  if(!Array.isArray(value.items)||value.items.length!==APPEARANCE_ITEMS.length||new Set(value.items.map(x=>x?.id)).size!==APPEARANCE_ITEMS.length)throw Error('必须逐项列出五个外观维度；不可省略未知项。');
  const items=APPEARANCE_ITEMS.map(def=>{
    const item=value.items.find(x=>x?.id===def.id);
    if(!item||(item.score!==null&&(!Number.isInteger(item.score)||item.score<0||item.score>4))||!strings(item.visibleEvidence)||!strings(item.limitations)||item.score!==null&&!item.visibleEvidence.length||item.score===null&&!item.limitations.length)throw Error(`外观维度 ${def.id} 的分值或依据无效。`);
    return {id:def.id,score:item.score,visibleEvidence:[...item.visibleEvidence],limitations:[...item.limitations]};
  });
  if(!strings(value.limitations))throw Error('评审限制格式无效。');
  // Import cannot grant project approval, even if the input claims otherwise.
  return {format:value.format,schemaVersion:1,subjectId:value.subjectId,rubricVersion:APPEARANCE_RUBRIC,reviewer:{kind:reviewer.kind,name:reviewer.name,version:reviewer.version},reviewedAt:new Date(value.reviewedAt).toISOString(),bindings:{assetSha256:bindings.assetSha256,rendererSha256:bindings.rendererSha256,capture:{description:bindings.capture.description,sha256:bindings.capture.sha256},references:bindings.references.map(x=>({id:x.id,sha256:x.sha256})),renders:bindings.renders.map(x=>({view:x.view,sha256:x.sha256}))},items,limitations:[...value.limitations],verdict:'draft'};
}
export function appearanceAssessment(review,{assetSha256,rendererSha256}={}){
  if(!review)return {state:'unscored',score:null,coverage:0};
  review=validateAppearanceReview(review);
  if(!hash(assetSha256)||!hash(rendererSha256))return {state:'unchecked',score:null,coverage:0,review};
  if(review.bindings.assetSha256!==assetSha256||review.bindings.rendererSha256!==rendererSha256)return {state:'stale',score:null,coverage:0,review};
  const seen=review.items.filter(x=>x.score!==null),coverage=APPEARANCE_ITEMS.filter(def=>seen.some(x=>x.id===def.id)).reduce((sum,x)=>sum+x.weight,0);
  const earned=seen.reduce((sum,item)=>sum+APPEARANCE_ITEMS.find(x=>x.id===item.id).weight*item.score/4,0);
  return {state:coverage===100?'draft':'incomplete',score:coverage===100?Math.round(earned*10)/10:null,coverage,earned,review};
}
export function reviewTemplate(subject,rendererSha256){
  return {format:'esp-appearance-review',schemaVersion:1,subjectId:subject.id,rubricVersion:APPEARANCE_RUBRIC,reviewer:{kind:'human',name:'待填写',version:'1'},reviewedAt:new Date().toISOString(),bindings:{assetSha256:subject.asset?.sha256||'',rendererSha256:rendererSha256||'',capture:{description:'填写每张截图的相机位置／朝向、viewport、材质、爆炸图进度及固件画面状态；保留可重现配置文件或捕获脚本。',sha256:''},references:[{id:'填写精确型号官方参考照',sha256:''}],renders:[{view:'填写正面、背面、接口近景等',sha256:''}]},items:APPEARANCE_ITEMS.map(x=>({id:x.id,score:null,visibleEvidence:[],limitations:['尚未评审']})),limitations:['只评截图中可见的外观；不代表精确尺寸、插合公差或电气、固件验收。'],verdict:'draft'};
}

const outcomePoints={verified:1,partial:.5,missing:0,failed:0};
const hasEvidence=row=>Array.isArray(row.evidence)&&row.evidence.length>0&&row.evidence.every(e=>text(e?.path,300)&&hash(e?.sha256));
export function inventoryAssessment(inventory,field){
  const rows=inventory?.[field]||[];
  const verified=rows.filter(r=>r.status==='verified'&&hasEvidence(r)).length,partial=rows.filter(r=>r.status==='partial'&&hasEvidence(r)).length;
  const unknown=rows.filter(r=>!Object.hasOwn(outcomePoints,r.status)||!hasEvidence(r)).length;
  const complete=inventory?.complete===true&&rows.length>0&&unknown===0;
  return {state:complete?'scored':rows.length?'incomplete':'unscored',score:complete?Math.round(rows.reduce((s,r)=>s+outcomePoints[r.status],0)/rows.length*1000)/10:null,total:inventory?.complete===true?rows.length:null,listed:rows.length,verified,partial,unknown,rows,scope:inventory?.scope||null};
}
export function assessSubject(subject,inventory,review,bindings){
  if(review&&review.subjectId!==subject.id)throw Error('外观评审不能用于其他型号。');
  const appearance=appearanceAssessment(review,bindings),components=inventoryAssessment(inventory?.components,'items'),functions=inventoryAssessment(inventory?.functions,'items'),firmware=inventoryAssessment(inventory?.firmware,'items');
  const values=[appearance.score,components.score,functions.score,firmware.score];
  return {rubricVersion:COMPLETION_RUBRIC,appearance,components,functions,firmware,overall:values.every(v=>v!==null)?Math.round((values[0]*.25+values[1]*.25+values[2]*.3+values[3]*.2)*10)/10:null};
}
