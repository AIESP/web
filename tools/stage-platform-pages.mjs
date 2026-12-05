#!/usr/bin/env node
// Tests use the repository's fixtures; Pages receives a separate public tree.
import {cp, mkdir, readdir, rm, access, readFile, writeFile, stat} from 'node:fs/promises';
import {resolve, join, relative, extname, dirname, sep} from 'node:path';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {packModelGeometry} from './model-geometry-pack.mjs';
import {deduplicateReferencePhotos,modelJson} from './reference-photo-transport.mjs';
import {deduplicateGeneratedGeometry} from './pages-geometry-transport.mjs';
import {compactPublishedKnowledge,checkPublishedKnowledge} from './knowledge-publication.mjs';
import {prepareCatalogPublication,finishCatalogPublication,checkPublishedCatalogs} from './catalog-publication.mjs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const hash=data=>createHash('sha256').update(data).digest('hex');
import {INTERMEDIATE_MARKER,publicationInventory,readIntermediate,assertPublicationBudget} from './brand-asset-publication.mjs';
const argv=process.argv.slice(2),intermediate=argv.includes('--brand-raw-intermediate'),positional=argv.filter(a=>a!=='--brand-raw-intermediate');
if(positional.some(a=>a.startsWith('--'))||positional.length>2)throw Error('Usage: stage-platform-pages.mjs [source] [destination] [--brand-raw-intermediate]');
const [sourceArg = 'web', destinationArg = 'target/pages'] = positional;
const source = resolve(sourceArg), destination = resolve(destinationArg);
if(await readIntermediate(source))throw Error('An intermediate cannot be staged or deployed by the ordinary stager');
if (destination === source || !relative(source, destination).startsWith('..')) throw new Error('Publish destination must be outside the source tree.');
let exists = false;
try { await access(destination); exists = true; } catch (error) { if (error.code !== 'ENOENT') throw error; }
if (exists) throw new Error('Use a new staging directory; this command does not overwrite an existing tree.');
for (const [name, forbidden] of [['products', ['generic-esp32s3']], ['firmwares', ['platform-stopwatch-diagnostic', 'esp32sim-s3-hello']]]) {
  const catalog = JSON.parse(await readFile(join(source, 'platform/catalog', `${name}.json`), 'utf8'));
  if (catalog.items.some(item => forbidden.includes(item.id))) throw new Error(`Internal test fixtures are still listed in public ${name}.`);
}
// Rebuilding inputs stay in Git. Publish all model receipts plus actual geometry,
// textures and the explicit review-page downloads, rather than source archives.
const sourceFormats=new Set(['.step','.stp','.stl','.kicad_pcb','.kicad_sch','.kicad_mod','.wrl','.3mf']);
// These two existing model-review pages offer the original STL as a download.
// Preserve those exact user-facing targets, not every source mesh in Git.
const retainedSourceDownloadPaths=new Set(['platform/assets/m5stack-stopwatch/source.stl','platform/assets/m5stack-papermono/source.stl']);
const walk=async function*(directory){for(const entry of await readdir(directory,{withFileTypes:true})){const path=join(directory,entry.name);if(entry.isDirectory())yield*walk(path);else if(entry.isFile())yield path;}};
const assetsRoot=join(source,'platform/assets'),liveAssets=new Set(),protectedReferencePhotos=new Set(),protectedGeometry=new Set(),assetFiles=new Set(),models=[],sharedReferencePhotos=[];
try{await access(join(assetsRoot,'_pages-geometry'));throw Error('Source contains reserved published geometry transport assets');}catch(error){if(error.code!=='ENOENT')throw error;}
const reviewImages=new Set(['m5stack-stopwatch','m5stack-papermono','m5stack-gps-u032-v11','m5stack-mosaico']);
for(const name of await readdir(join(source,'platform')))if(/(?:model-review|review-lane-\d+)\.js$/.test(name)){
  const text=await readFile(join(source,'platform',name),'utf8');
  for(const match of text.matchAll(/['"](m5stack-[a-z0-9-]+)['"]/g))reviewImages.add(match[1]);
}
const assetPath=(base,name)=>{
  const path=resolve(base,name);
  if(!path.startsWith(assetsRoot+sep))throw new Error('Model dependency must stay inside platform/assets.');
  return path;
};
// Alternate model filenames participate only when a catalog declares them.
// Keep the historical canonical scan, without treating arbitrary JSON as models.
const declaredModels=new Set();
const collectDeclaredModels=value=>{
  if(Array.isArray(value)){value.forEach(collectDeclaredModels);return;}
  if(!value||typeof value!=='object')return;
  for(const url of [value.model?.url,value.visual?.modelUrl])if(typeof url==='string'&&/^(?:\.\/)?assets\//.test(url)){
    const name=url.split(/[?#]/)[0];
    if(extname(name).toLowerCase()==='.json')declaredModels.add(assetPath(join(source,'platform'),name));
  }
  Object.values(value).forEach(collectDeclaredModels);
};
for(const name of await readdir(join(source,'platform/catalog')))if(name.endsWith('.json'))collectDeclaredModels(JSON.parse(await readFile(join(source,'platform/catalog',name),'utf8')));
for await(const path of walk(assetsRoot)){
  assetFiles.add(path);
  if(!path.endsWith('/model.json')&&!declaredModels.has(path))continue;
  const model=JSON.parse(await readFile(path,'utf8'));models.push({path,model});liveAssets.add(path);
  // Public review pages can inspect any catalog model, including its references.
  for(const photo of model.referencePhotos||[])if(photo?.file){
    const asset=assetPath(dirname(path),photo.file);
    try{await access(asset);liveAssets.add(asset);}
    catch(error){
      if(error.code!=='ENOENT'||!/^[a-z0-9][a-z0-9-]*$/.test(photo.sharedAssetProductId||''))throw error;
      const original=assetPath(join(assetsRoot,photo.sharedAssetProductId),photo.file),bytes=await readFile(original),sha256=hash(bytes);
      if(photo.sourceSha256!==sha256)throw new Error('Shared reference photograph SHA-256 mismatch: '+relative(source,asset));
      liveAssets.add(original);sharedReferencePhotos.push({path:relative(source,asset),sourcePath:relative(source,original),sha256});
    }
  }
  for(const name of [model.binary,...[...(model.parts||[]),...(model.derivedParts||[]),...(model.derivedSurfaces||[])].map(part=>typeof part.texture==='string'?part.texture:part.texture?.file),...(model.textures||[]).map(texture=>texture.file)].filter(Boolean)){
    const asset=assetPath(dirname(path),name);
    if(sourceFormats.has(extname(asset).toLowerCase()))throw new Error(`A live model dependency uses an excluded source format: ${relative(source,asset)}`);
    await access(asset);liveAssets.add(asset);protectedReferencePhotos.add(asset);
  }
}
for(const path of declaredModels)if(!assetFiles.has(path))await readFile(path); // Preserve missing-input failure.
// Firmware profiles load pinned symbol ELFs independently of model.json.
for(const path of assetFiles)if(relative(assetsRoot,path).startsWith('firmware-profiles/')&&path.endsWith('/profile.json')){
  const profile=JSON.parse(await readFile(path,'utf8')),symbols=profile.symbols;
  if(!symbols||!/^[a-zA-Z0-9][a-zA-Z0-9._-]*\.elf$/.test(symbols.file||'')||!Number.isSafeInteger(symbols.bytes)||symbols.bytes<=0||symbols.bytes>65536)throw new Error('Invalid firmware profile symbol dependency.');
  const dependency=assetPath(dirname(path),symbols.file),bytes=await readFile(dependency);
  if(bytes.length!==symbols.bytes||hash(bytes)!==symbols.sha256)throw new Error('Firmware profile symbol checksum mismatch.');
  liveAssets.add(dependency);
}
// Catalogs may declare local images independently from model textures.
const collect=value=>{
  if(typeof value==='string'&&/^(?:\.\/)?assets\//.test(value)){
    const path=resolve(source,'platform',value.split(/[?#]/)[0]);
    if(path.startsWith(assetsRoot+sep)){liveAssets.add(path);protectedReferencePhotos.add(path);protectedGeometry.add(path);}
  }else if(Array.isArray(value))value.forEach(collect);
  else if(value&&typeof value==='object')Object.values(value).forEach(collect);
};
for(const name of await readdir(join(source,'platform/catalog')))if(name.endsWith('.json'))collect(JSON.parse(await readFile(join(source,'platform/catalog',name),'utf8')));
// Literal HTML/JS/CSS and retained Markdown/SVG links keep their image paths. Dynamic legacy review
// filenames are protected separately by the existing review-folder inventory.
for await(const path of walk(source)){
  const extension=extname(path);
  if(path.startsWith(assetsRoot+sep)&&!['.md','.svg'].includes(extension)||/(?:^|\/)vendor\//.test(path)||!['.html','.js','.mjs','.css','.md','.svg'].includes(extension))continue;
  const text=await readFile(path,'utf8');
  for(const match of text.matchAll(/(?:^|[\s"'`(,=])([^"'`()\s<>]+\.(?:png|jpe?g|webp|gif|avif|svg|bin(?:\.gz)?|pages\.gz)(?:[?#][^"'`()\s<>]*)?)/gi)){
    const name=match[1].split(/[?#]/)[0];if(/^[a-z]+:|^\/\//i.test(name)||name.includes('${'))continue;
    for(const base of [dirname(path),source]){
      const asset=resolve(base,name.replace(/^\//,''));
      if(asset.startsWith(assetsRoot+sep)){liveAssets.add(asset);protectedReferencePhotos.add(asset);protectedGeometry.add(asset);}
    }
  }
}
// A declared local download may name the generated transport explicitly. Such
// paths must survive even when another model has the same generated bytes.
const protectDeclared=(value,base)=>{
  if(typeof value==='string'){
    const name=value.split(/[?#]/)[0];
    if(/\.pages\.gz$/.test(name)&&!/^([a-z]+:|\/\/)/i.test(name)){
      const path=resolve(base,name);if(path.startsWith(assetsRoot+sep))protectedGeometry.add(path);
    }
  }
  else if(Array.isArray(value))value.forEach(item=>protectDeclared(item,base));
  else if(value&&typeof value==='object')Object.values(value).forEach(item=>protectDeclared(item,base));
};
for(const {path,model}of models)protectDeclared(model,dirname(path));
for(const path of assetFiles)if(reviewImages.has(relative(assetsRoot,path).split(sep)[0])&&/\.(?:png|jpe?g|webp|gif|avif|svg)$/i.test(path))protectedReferencePhotos.add(path);
const sourceArchive=path=>{
  const name=relative(source,path),asset=relative(assetsRoot,path);
  if(!name.startsWith('platform/assets/'))return false;
  if(!assetFiles.has(path))return false;
  if(retainedSourceDownloadPaths.has(name))return false;
  if(sourceFormats.has(extname(path).toLowerCase()))return true;
  if(path.endsWith('/model-plan.json'))return true;
  const filename=path.split(sep).at(-1),rights=/^(?:licen[cs]e|notice|copying|copyright|rights)(?:[._-].*)?$/i.test(filename);
  if(liveAssets.has(path)||/\.(?:json(?:\.gz)?|md|txt|svg)$/i.test(path)||/license/i.test(filename)||rights)return false;
  if(reviewImages.has(asset.split(sep)[0])&&/\.(?:png|jpe?g|webp|svg)$/i.test(path))return false;
  return true;
};
const omittedSourceArchives=[];
const retainedSourceDownloads=[];
let sourceArchiveBytes=0,retainedSourceDownloadBytes=0;
for await(const path of walk(source)){
  if(retainedSourceDownloadPaths.has(relative(source,path))){const bytes=(await stat(path)).size;retainedSourceDownloads.push({path:relative(source,path),bytes});retainedSourceDownloadBytes+=bytes;}
  if(sourceArchive(path)){omittedSourceArchives.push(relative(source,path));sourceArchiveBytes+=(await stat(path)).size;}
}
await mkdir(destination, {recursive: true});
await cp(source, destination, {recursive: true,filter:path=>!sourceArchive(path)});
for(const photo of sharedReferencePhotos)await cp(join(source,photo.sourcePath),join(destination,photo.path));
// The generic loader supports bounded gzip and lossless vertex-byte transport;
// the three older specialized loaders still need their original arrayBuffer.
const rawLoaderDirectories=new Set(['m5stack-stopwatch','m5stack-papermono','m5stack-gps-u032-v11']);
const compressedGeometry=[],generatedUses=[],compressedPaths=new Map(),rawStillNeeded=new Set(),packedCache=new Map();let packedCacheBytes=0;
for(const {path,model}of models){
  if(!model.binary)continue;
  const raw=assetPath(dirname(path),model.binary);
  if(!/\.bin(?:\.gz)?$/.test(model.binary)||model.binaryCompression&&model.binaryCompression!=='gzip'||rawLoaderDirectories.has(relative(assetsRoot,path).split(sep)[0])){rawStillNeeded.add(raw);continue;}
  const name=model.binary+'.pages.gz',published=join(destination,relative(source,raw))+'.pages.gz';
  let record=compressedPaths.get(raw);
  if(!record){
    const sourceData=await readFile(raw),data=model.binaryCompression==='gzip'?gunzipSync(sourceData,{maxOutputLength:64*1024*1024}):sourceData;
    const expandedSha256=hash(data);let packed=packedCache.get(expandedSha256);
    if(!packed){packed=packModelGeometry(data,model.binaryCompression==='gzip'?sourceData:undefined);while(packedCache.size&&packedCacheBytes+packed.data.length>64*1024*1024){const key=packedCache.keys().next().value;packedCacheBytes-=packedCache.get(key).data.length;packedCache.delete(key);}if(packed.data.length<=64*1024*1024){packedCache.set(expandedSha256,packed);packedCacheBytes+=packed.data.length;}}
    const compressed=packed.data;
    if(model.binaryCompression==='gzip'&&compressed.length>=sourceData.length){rawStillNeeded.add(raw);continue;}
    await writeFile(published,compressed);
    record={path:relative(source,raw),publishedPath:relative(destination,published),sourceBytes:sourceData.length,sourceSha256:hash(sourceData),expandedBytes:data.length,expandedSha256,publishedBytes:compressed.length,publishedSha256:hash(compressed),compression:packed.compression};
    compressedPaths.set(raw,record);compressedGeometry.push(record);
  }
  generatedUses.push({modelPath:relative(source,path).split(sep).join('/'),model,record,sourceBinary:model.binary});
  model.binary=name;model.binaryCompression=record.compression;model.artifacts={...model.artifacts,[name]:record.publishedSha256};
  await writeFile(join(destination,relative(source,path)),modelJson(model));
}
for(const raw of compressedPaths.keys())if(!rawStillNeeded.has(raw))await rm(join(destination,relative(source,raw)));
const geometryTransport=await deduplicateGeneratedGeometry({destination,records:compressedGeometry,uses:generatedUses,protectedFiles:new Set([...protectedGeometry].map(path=>relative(source,path).split(sep).join('/')))});
const referencePhotoTransport=await deduplicateReferencePhotos({sourceAssetsRoot:assetsRoot,publishedAssetsRoot:join(destination,'platform/assets'),models,protectedFiles:new Set([...protectedReferencePhotos].map(path=>relative(assetsRoot,path).split(sep).join('/')))});
// This final writer covers models untouched by either transport. It preserves
// negative zero and changes only the publication's JSON whitespace.
const compactedModels={models:models.length,prettyBytes:0,bytes:0,savedBytes:0};
for(const {path,model}of models){
  const published=join(destination,relative(source,path));compactedModels.prettyBytes+=Buffer.byteLength(modelJson(model));
  const bytes=modelJson(model,{compact:true});await writeFile(published,bytes);compactedModels.bytes+=Buffer.byteLength(bytes);
}
compactedModels.savedBytes=compactedModels.prettyBytes-compactedModels.bytes;
// A local browser-benchmark map contains machine paths; the runtime only needs
// local/model_q4.bin. Exclude this exact map, preserving the rest of local/.
const excluded = ['wasm/fw/demo-stopwatch.json','wasm/fw/local/pocket-tank-assets.json'];
for (const name of await readdir(join(destination, 'platform/firmware')).catch(error => { if (error.code === 'ENOENT') return []; throw error; })) if (/^waveshare-c5-.*-probe\.bin$/.test(name)) excluded.push(`platform/firmware/${name}`);
for (const name of await readdir(join(destination, 'wasm/fw/public'))) if (name.startsWith('platform-stopwatch')) excluded.push(`wasm/fw/public/${name}`);
for (const path of excluded) await rm(join(destination, path), {force: true});
for (const path of excluded) {
  let present = false;
  try { await access(join(destination, path)); present = true; } catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (present) throw new Error(`Test fixture leaked into public output: ${path}`);
}
// A new metadata transport must reach the same revision of its decoder, even
// when previous module, WASM or dynamically loaded stylesheet URLs remain cached.
let cacheVersion;
try{cacheVersion=execFileSync('git',['-C',source,'rev-parse','--short=12','HEAD'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();}
catch{cacheVersion=hash(await readFile(new URL(import.meta.url))).slice(0,12);}
for await(const path of walk(destination)){
  const name=relative(destination,path);
  if(name.startsWith('platform/assets/')||/(?:^|\/)vendor\//.test(name)||!['.js','.mjs','.html'].includes(extname(path)))continue;
  const text=await readFile(path,'utf8');
  const versioned=(all,start,quote,url)=>/(?:^|\/)vendor\//.test(url)?all:`${start}${quote}${url}?v=${cacheVersion}${quote}`;
  let updated=text.replace(/(\bfrom\s*|\bimport\s*(?:\(\s*)?)(['"])(\.{1,2}\/[a-zA-Z0-9_.\/-]+\.(?:js|mjs))\2/g,versioned);
  updated=updated.replace(/(\b(?:new\s+(?:URL|Worker)|fetch)\s*\(\s*)(['"])((?:\.{1,2}\/)?[a-zA-Z0-9][a-zA-Z0-9_.\/-]*\.(?:js|mjs|wasm|css))\2/g,versioned);
  if(path.endsWith('.html'))updated=updated.replace(/(\b(?:src|href)=["'])([^"':?#]+\.(?:js|mjs|css))(["'])/g,(all,start,url,end)=>/(?:^|\/)vendor\//.test(url)?all:`${start}${url}?v=${cacheVersion}${end}`);
  if(updated!==text)await writeFile(path,updated);
}
// Geometry/reference transport changes model manifests and cache rewriting changes
// renderer bytes. Bind the staged audit to the final published bytes.
const knowledgePublication=await compactPublishedKnowledge({source,destination});
const catalogPlan=await prepareCatalogPublication({source,destination});
let adaptationAudit=null;
try{await access(join(destination,'platform/catalog/adaptation-audit.json'));adaptationAudit=true;}catch(error){if(error.code!=='ENOENT')throw error;}
if(adaptationAudit){
  execFileSync(process.execPath,[fileURLToPath(new URL('./build-adaptation-audit.mjs',import.meta.url)),'--platform-root',join(destination,'platform')],{stdio:['ignore','pipe','inherit']});
  const audit=JSON.parse(await readFile(join(destination,'platform/catalog/adaptation-audit.json'),'utf8'));
  adaptationAudit={artifactScope:audit.artifactScope,rendererSha256:audit.renderer.sha256,subjects:audit.counts.subjects};
}
const catalogPublication=await finishCatalogPublication(catalogPlan);
const checkedKnowledge=await checkPublishedKnowledge({source,destination});
const checkedCatalogs=await checkPublishedCatalogs({source,destination});
let publishedBytes=0;
for await(const path of walk(destination))publishedBytes+=(await stat(path)).size;
if(!intermediate)assertPublicationBudget(publishedBytes);
let intermediateReceipt=null;
if(intermediate){
 const checkedModels=JSON.parse(execFileSync(process.execPath,[fileURLToPath(new URL('./check-staged-model-assets.mjs',import.meta.url)),source,destination],{encoding:'utf8',maxBuffer:16*1024*1024}));
 const inventory=await publicationInventory(destination),marker={schemaVersion:1,status:'NOT_DEPLOYABLE',originalSource:source,...inventory,checkedModels,checkedKnowledge,checkedCatalogs,geometryAssociations:compressedGeometry,capDeferredOnly:true,budgetExceeded:publishedBytes>1_000_000_000,publishedByteLimit:1_000_000_000};
 await writeFile(join(destination,INTERMEDIATE_MARKER),JSON.stringify(marker)+'\n');intermediateReceipt={status:marker.status,inventorySha256:inventory.inventorySha256,files:inventory.files.length,bytes:inventory.bytes,budgetExceeded:marker.budgetExceeded};
}
console.log(JSON.stringify({publicSite: destinationArg,intermediate:intermediateReceipt,cacheVersion,excludedInternalFixtures: excluded,omittedSourceArchives,sourceArchiveBytes,retainedSourceDownloads,retainedSourceDownloadBytes,sharedReferencePhotos,referencePhotoTransport,compressedGeometry,geometryTransport,compactedModels,knowledgePublication,checkedKnowledge,catalogPublication,checkedCatalogs,adaptationAudit,publishedBytes,publishedByteLimit:1_000_000_000}, null, 2));
