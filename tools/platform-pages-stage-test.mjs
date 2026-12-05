#!/usr/bin/env node
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,access,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {readModelBinary} from '../web/platform/model-binary.js';
import {fingerprintAsset,fingerprintRenderer} from '../web/platform/adaptation-score.js';
import {pathToFileURL} from 'node:url';
const script=new URL('./stage-platform-pages.mjs',import.meta.url);

test('Pages retains live model bytes and source receipts while leaving large CAD inputs in Git',async()=>{
  const root=await mkdtemp(join(tmpdir(),'platform-pages-stage-')),source=join(root,'web'),destination=join(root,'public');
  const put=async(name,body)=>{const file=join(source,name);await mkdir(join(file,'..'),{recursive:true});await writeFile(file,body);};
  try{
    for(const name of ['products','firmwares'])await put(`platform/catalog/${name}.json`,JSON.stringify({items:[]}));
    await put('wasm/fw/demo-stopwatch.json','internal');await put('wasm/fw/public/platform-stopwatch.bin','internal');await put('wasm/fw/public/public-example.bin','public');
    const familyPhoto='declared family reference',familySha=createHash('sha256').update(familyPhoto).digest('hex');
    await put('platform/assets/family/reference.png',familyPhoto);
    await put('platform/assets/device/model.json',JSON.stringify({binary:'geometry.bin',markerLabel:'__model_negative_zero__',referencePhotos:[{file:'reference.png',sharedAssetProductId:'family',sourceSha256:familySha}],parts:[{texture:{file:'surface.png'}}],derivedParts:[{kind:'label',texture:'label.webp'},{kind:'photo-surface',texture:'board.png'}]}).replace('{','{"signedZero":-0,'));
    for(const [name,body]of [['geometry.bin','live geometry'],['surface.png','live texture'],['source-manifest.json','source provenance'],['source.STEP','source CAD'],['board.kicad_pcb','source PCB'],['source.stl','source mesh']])await put(`platform/assets/device/${name}`,body);
    await put('platform/assets/device/label.webp','live label');await put('platform/assets/device/board.png','live board photo');
    const rightsFiles=['LICENSE','LICENCE','NOTICE','COPYING','COPYRIGHT','RIGHTS-third-party'];
    for(const name of rightsFiles)await put(`platform/assets/device/${name}`,`retained ${name} attribution`);
    await put('platform/main.js',"import {decode} from './model-binary.js'; import './vendor/three.module.min.js'; const wasm=new URL('../wasm/esp32sim.wasm',import.meta.url); const filename='guest.js'; const sheet=new URL('./assembly.css',import.meta.url); const sibling=new URL('../styles/shell.css',import.meta.url); const vendor=new URL('./vendor/library.css',import.meta.url); const pinned=new URL('./fixed.css?v=manual',import.meta.url);");
    await put('platform/assembly.css','.assembly-picker{position:absolute}.assembly-port{display:flex}');
    await put('styles/shell.css','.shell{display:grid}');
    await put('platform/index.html','<script type="module" src="main.js"></script>');
    const retainedDownloads=[['platform/assets/m5stack-stopwatch/source.stl','downloadable StopWatch CAD'],['platform/assets/m5stack-papermono/source.stl','downloadable PaperMono CAD']];
    for(const [name,body]of retainedDownloads)await put(name,body);
    const receipt=JSON.parse(execFileSync(process.execPath,[script.pathname,source,destination],{encoding:'utf8'}));
    assert.equal(receipt.omittedSourceArchives.length,3);assert.equal(receipt.sourceArchiveBytes,31);assert.ok(receipt.publishedBytes>0&&receipt.publishedBytes<receipt.publishedByteLimit);
    assert.deepEqual(receipt.retainedSourceDownloads.slice().sort((a,b)=>a.path.localeCompare(b.path)),retainedDownloads.map(([path,body])=>({path,bytes:Buffer.byteLength(body)})).sort((a,b)=>a.path.localeCompare(b.path)));
    assert.equal(receipt.retainedSourceDownloadBytes,retainedDownloads.reduce((sum,[,body])=>sum+Buffer.byteLength(body),0));
    for(const [name]of retainedDownloads)assert.deepEqual(await readFile(join(destination,name)),await readFile(join(source,name)));
    for(const name of ['surface.png','label.webp','board.png','source-manifest.json'])assert.deepEqual(await readFile(join(source,'platform/assets/device',name)),await readFile(join(destination,'platform/assets/device',name)));
    for(const name of rightsFiles)assert.deepEqual(await readFile(join(source,'platform/assets/device',name)),await readFile(join(destination,'platform/assets/device',name)),'Rights without a file extension remain in the published runtime');
    const metadata=JSON.parse(await readFile(join(destination,'platform/assets/device/model.json'))),compressed=await readFile(join(destination,'platform/assets/device',metadata.binary));
    assert.equal(metadata.binaryCompression,'gzip');
    assert.ok(Object.is(metadata.signedZero,-0));assert.equal(metadata.markerLabel,'__model_negative_zero__');
    assert.equal(await readFile(join(destination,'platform/assets/device/reference.png'),'utf8'),familyPhoto);assert.equal(receipt.sharedReferencePhotos.length,1);
    assert.deepEqual(Buffer.from(await readModelBinary(new Response(compressed),metadata.binaryCompression)),await readFile(join(source,'platform/assets/device/geometry.bin')),'The actual browser binary decoder recovers every original geometry byte');
    assert.equal(metadata.artifacts[metadata.binary],createHash('sha256').update(compressed).digest('hex'));
    assert.equal(receipt.compressedGeometry.length,1);await assert.rejects(access(join(destination,'platform/assets/device/geometry.bin')),{code:'ENOENT'});
    const main=await readFile(join(destination,'platform/main.js'),'utf8');
    assert.ok(main.includes(`'./model-binary.js?v=${receipt.cacheVersion}'`));assert.ok(main.includes(`'../wasm/esp32sim.wasm?v=${receipt.cacheVersion}'`));
    assert.ok(main.includes(`'./assembly.css?v=${receipt.cacheVersion}'`),'Dynamically loaded styles must bypass the old stylesheet cache together with their module');
    assert.ok(main.includes(`'../styles/shell.css?v=${receipt.cacheVersion}'`));
    assert.ok(main.includes("'./vendor/library.css'"));assert.ok(main.includes("'./fixed.css?v=manual'"),'An explicit stylesheet version must not be overwritten');
    assert.equal(await readFile(join(destination,'platform/assembly.css'),'utf8'),await readFile(join(source,'platform/assembly.css'),'utf8'));
    assert.ok(main.includes("'./vendor/three.module.min.js'"));assert.ok(main.includes("filename='guest.js'"),'Guest filenames are not module URLs');
    assert.ok((await readFile(join(destination,'platform/index.html'),'utf8')).includes(`src="main.js?v=${receipt.cacheVersion}"`));
    for(const name of ['source.STEP','board.kicad_pcb','source.stl']){await access(join(source,'platform/assets/device',name));await assert.rejects(access(join(destination,'platform/assets/device',name)),{code:'ENOENT'});}
    for(const name of ['wasm/fw/demo-stopwatch.json','wasm/fw/public/platform-stopwatch.bin'])await assert.rejects(access(join(destination,name)),{code:'ENOENT'});
    assert.equal(await readFile(join(destination,'wasm/fw/public/public-example.bin'),'utf8'),'public');
    assert.throws(()=>execFileSync(process.execPath,[script.pathname,source,destination],{stdio:'pipe'}),/Command failed/,'staging still refuses to overwrite an existing tree');
  }finally{await rm(root,{recursive:true,force:true});}
});

test('Pages rejects an excluded file used by any actual loader dependency shape',async()=>{
  const root=await mkdtemp(join(tmpdir(),'platform-pages-dependency-')),source=join(root,'web');
  try{
    await mkdir(join(source,'platform/catalog'),{recursive:true});await mkdir(join(source,'platform/assets/device'),{recursive:true});await mkdir(join(source,'wasm/fw/public'),{recursive:true});
    for(const name of ['products','firmwares'])await writeFile(join(source,`platform/catalog/${name}.json`),JSON.stringify({items:[]}));
    await writeFile(join(source,'platform/assets/device/source.stl'),'needed');
    await writeFile(join(source,'platform/assets/device/geometry.bin'),'live geometry');
    const cases=[
      ['binary',{binary:'source.stl'}],
      ['part-texture',{parts:[{texture:{file:'source.stl'}}]}],
      ['derived-label',{derivedParts:[{kind:'label',texture:'source.stl'}]}],
      ['derived-photo',{derivedParts:[{kind:'photo-surface',texture:'source.stl'}]}],
    ];
    for(const [name,patch]of cases){
      await writeFile(join(source,'platform/assets/device/model.json'),JSON.stringify({binary:'geometry.bin',...patch}));
      assert.throws(()=>execFileSync(process.execPath,[script.pathname,source,join(root,`public-${name}`)],{stdio:'pipe'}),error=>String(error.stderr).includes('live model dependency'),name);
    }
  }finally{await rm(root,{recursive:true,force:true});}
});

test('Pages follows declared alternate product and visual models without expanding unrelated JSON',async()=>{
  const root=await mkdtemp(join(tmpdir(),'platform-pages-declared-model-')),source=join(root,'web'),destination=join(root,'public');
  const put=async(name,body)=>{const file=join(source,name);await mkdir(join(file,'..'),{recursive:true});await writeFile(file,body);};
  try{
    await put('platform/catalog/products.json',JSON.stringify({items:[{id:'declared',model:{url:'./assets/device/model-alternate.json?v=fixture#part'}}]}));
    await put('platform/catalog/accessories.json',JSON.stringify({items:[{id:'visual',visual:{modelUrl:'assets/device/visual-alternate.json'}}]}));
    await put('platform/catalog/firmwares.json',JSON.stringify({items:[]}));
    await put('wasm/fw/public/example.bin','public');
    const canonical=JSON.stringify({binary:'canonical.bin',parts:[]});
    await put('platform/assets/device/model.json',canonical);await put('platform/assets/device/canonical.bin','canonical geometry');
    for(const filename of ['model-alternate.json','visual-alternate.json']){
      const stem=filename.slice(0,-5);
      await put(`platform/assets/device/${filename}`,JSON.stringify({binary:`${stem}.bin`,parts:[{texture:{file:`${stem}.png`}}],referencePhotos:[{file:`${stem}.jpg`}]}));
      for(const [extension,body]of [['bin',`${stem} geometry`],['png',`${stem} texture`],['jpg',`${stem} photograph`]])await put(`platform/assets/device/${stem}.${extension}`,body);
    }
    await put('platform/assets/device/unrelated.json','{"binary":"missing-unrelated.bin"}');
    await put('platform/assets/device/unreferenced.bin','unrelated geometry');
    const receipt=JSON.parse(execFileSync(process.execPath,[script.pathname,source,destination],{encoding:'utf8'}));
    assert.equal(receipt.compressedGeometry.length,3,'Canonical model plus only two catalog-declared alternate models');
    for(const filename of ['model.json','model-alternate.json','visual-alternate.json']){
      const published=JSON.parse(await readFile(join(destination,'platform/assets/device',filename)));
      const original=JSON.parse(await readFile(join(source,'platform/assets/device',filename)));
      const packed=await readFile(join(destination,'platform/assets/device',published.binary));
      assert.deepEqual(Buffer.from(await readModelBinary(new Response(packed),published.binaryCompression)),await readFile(join(source,'platform/assets/device',original.binary)));
      for(const photo of original.referencePhotos||[])await access(join(destination,'platform/assets/device',photo.file));
      for(const part of original.parts)if(part.texture)await access(join(destination,'platform/assets/device',part.texture.file));
    }
    assert.equal(await readFile(join(source,'platform/assets/device/model.json'),'utf8'),canonical,'Canonical source is unchanged');
    await assert.rejects(access(join(destination,'platform/assets/device/unreferenced.bin')),{code:'ENOENT'});
  }finally{await rm(root,{recursive:true,force:true});}
});

test('Pages rejects missing or root-escaping declared alternate models',async()=>{
  const root=await mkdtemp(join(tmpdir(),'platform-pages-declared-negative-')),source=join(root,'web');
  const put=async(name,body)=>{const file=join(source,name);await mkdir(join(file,'..'),{recursive:true});await writeFile(file,body);};
  try{
    await put('platform/catalog/firmwares.json',JSON.stringify({items:[]}));
    await put('platform/assets/device/unrelated.json','{}');
    for(const [name,url,message]of [['missing','./assets/device/missing.json','ENOENT'],['escape','./assets/../../outside.json','inside platform/assets']]){
      await put('platform/catalog/products.json',JSON.stringify({items:[{id:'declared',model:{url}}]}));
      assert.throws(()=>execFileSync(process.execPath,[script.pathname,source,join(root,name)],{stdio:'pipe'}),error=>String(error.stderr).includes(message));
    }
  }finally{await rm(root,{recursive:true,force:true});}
});

test('Pages keeps specialized loaders and review photographs while omitting unused reconstruction inputs',async()=>{
  const root=await mkdtemp(join(tmpdir(),'platform-pages-sources-')),source=join(root,'web'),destination=join(root,'public');
  const put=async(name,body)=>{const file=join(source,name);await mkdir(join(file,'..'),{recursive:true});await writeFile(file,body);};
  try{
    for(const name of ['products','firmwares'])await put(`platform/catalog/${name}.json`,JSON.stringify({items:[]}));
    await put('wasm/fw/public/public-example.bin','public');
    await put('platform/review-lane-01.js',"const ids=['m5stack-review-test'];");
    await put('platform/assets/m5stack-stopwatch/model.json',JSON.stringify({binary:'geometry.bin',provenance:{source:'retained'}}));
    await put('platform/assets/m5stack-stopwatch/geometry.bin','raw bytes used by the old specialized loader');
    const symbols=Buffer.from([0x7f,0x45,0x4c,0x46]),profileRoot='platform/assets/firmware-profiles/stackchan-fixture';
    await put(`${profileRoot}/symbols.elf`,symbols);
    await put(`${profileRoot}/profile.json`,JSON.stringify({symbols:{file:'symbols.elf',bytes:symbols.length,sha256:createHash('sha256').update(symbols).digest('hex')}}));
    await put('platform/assets/m5stack-review-test/reference-photo.webp','review image');
    for(const name of ['source.step.gz','official.zip','unused-photo.jpg','model-plan.json'])await put(`platform/assets/m5stack-review-test/${name}`,'reconstruction input');
    const receipt=JSON.parse(execFileSync(process.execPath,[script.pathname,source,destination],{encoding:'utf8'}));
    assert.equal(receipt.compressedGeometry.length,0);
    assert.equal(JSON.parse(await readFile(join(destination,'platform/assets/m5stack-stopwatch/model.json'))).binary,'geometry.bin');
    assert.equal(await readFile(join(destination,'platform/assets/m5stack-stopwatch/geometry.bin'),'utf8'),'raw bytes used by the old specialized loader');
    assert.deepEqual(await readFile(join(destination,profileRoot,'symbols.elf')),symbols,'A pinned firmware runtime dependency is published even when its extension resembles a source artifact');
    for(const name of ['reference-photo.webp','unused-photo.jpg'])await access(join(destination,'platform/assets/m5stack-review-test',name));
    for(const name of ['source.step.gz','official.zip','model-plan.json']){
      await access(join(source,'platform/assets/m5stack-review-test',name));
      await assert.rejects(access(join(destination,'platform/assets/m5stack-review-test',name)),{code:'ENOENT'});
    }
  }finally{await rm(root,{recursive:true,force:true});}
});

test('Pages rebuilds adaptation bindings after packing and versioning the real published bytes',async()=>{
  const root=await mkdtemp(join(tmpdir(),'platform-pages-adaptation-')),source=join(root,'web'),destination=join(root,'public');
  const put=async(name,body)=>{const path=join(source,name);await mkdir(join(path,'..'),{recursive:true});await writeFile(path,body);};
  const read=async url=>new Uint8Array(await readFile(url)),hashBytes=bytes=>createHash('sha256').update(bytes).digest('hex');
  try{
    await put('platform/catalog/products.json',' '.repeat(4096)+JSON.stringify({items:[{id:'stage-test-controller',name:'Stage test',controls:[],interfaces:[],runtime:{status:'partial'},model:{url:'./assets/device/model.json'}}]}));
    for(const name of ['firmwares','accessories'])await put(`platform/catalog/${name}.json`,JSON.stringify({items:[]}));
    await put('platform/catalog/adaptation-inventories.json',JSON.stringify({schemaVersion:1,subjects:{}}));
    await put('platform/catalog/adaptation-audit.json','{}');await put('wasm/fw/public/public-example.bin','public');
    await put('platform/manufacturer-model.js',"import {color} from './surface.js'; export const value=color;");
    await put('platform/scene-view.js',"import {value} from './manufacturer-model.js'; export const view=value;");
    await put('platform/surface.js',"export const color='native';");
    const photo=Buffer.from('identical official reference\n'.repeat(2048));
    await put('platform/assets/device/model.json',JSON.stringify({binary:'geometry.bin',parts:[],referencePhotos:[{file:'photo.png',view:'front',sourceId:'retained-official'}]}));
    await put('platform/assets/canonical/model.json',JSON.stringify({binary:'geometry.bin',parts:[],referencePhotos:[{file:'photo.png',view:'front',sourceId:'retained-official'}]}));
    await put('platform/assets/device/photo.png',photo);await put('platform/assets/canonical/photo.png',photo);await put('platform/assets/canonical/geometry.bin',Buffer.alloc(288,1));
    await put('platform/assets/device/geometry.bin',Buffer.alloc(288,1));
    const sourceAsset=await fingerprintAsset(pathToFileURL(join(source,'platform/assets/device/model.json')),{read,hashBytes}),sourceRenderer=await fingerprintRenderer(pathToFileURL(join(source,'platform')+'/'),{read,hashBytes});
    const receipt=JSON.parse(execFileSync(process.execPath,[script.pathname,source,destination],{encoding:'utf8'})),audit=JSON.parse(await readFile(join(destination,'platform/catalog/adaptation-audit.json'),'utf8'));
    assert.equal(receipt.catalogPublication.applied,true);assert.equal(receipt.checkedCatalogs.files,5);assert.equal(audit.inputs.find(i=>i.path.endsWith('/catalog/products.json')).sha256,hashBytes(await readFile(join(destination,'platform/catalog/products.json'))));
    assert.equal(receipt.adaptationAudit.artifactScope,'published-tree');assert.equal(audit.counts.subjects,1);assert.equal(audit.counts.controllers,1);
    const publishedAsset=await fingerprintAsset(pathToFileURL(join(destination,'platform/assets/device/model.json')),{read,hashBytes}),publishedRenderer=await fingerprintRenderer(pathToFileURL(join(destination,'platform')+'/'),{read,hashBytes});
    assert.notEqual(sourceAsset.sha256,publishedAsset.sha256);assert.notEqual(sourceRenderer.sha256,publishedRenderer.sha256);
    assert.equal(audit.subjects[0].asset.sha256,publishedAsset.sha256);assert.equal(audit.renderer.sha256,publishedRenderer.sha256);assert.equal(audit.renderer.files.length,3,'Versioned imports remain in the dependency graph');
    const publishedModel=JSON.parse(await readFile(join(destination,'platform/assets/device/model.json'))),map=await readFile(join(destination,'platform/assets/reference-photo-transport.json'));
    assert.equal(receipt.referencePhotoTransport.aliases,1);assert.equal(publishedModel.referencePhotos[0].file,'../canonical/photo.png');assert.equal(publishedModel.referencePhotoTransport.sha256,hashBytes(map),'The fingerprinted descriptor binds the exact transport map');
    assert.equal(publishedAsset.files.find(file=>file.file==='model.json').sha256,hashBytes(await readFile(join(destination,'platform/assets/device/model.json'))));
    assert.ok(audit.inputs.every(x=>!x.path.includes(root)),'No staging machine path is retained in public bindings');
  }finally{await rm(root,{recursive:true,force:true});}
});
