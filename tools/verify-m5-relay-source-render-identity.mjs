// Compare the actual loader output with retained published metadata in four views.
import assert from 'node:assert/strict';
import {readFile,writeFile}from'node:fs/promises';
import {gunzipSync}from'node:zlib';
import {createHash}from'node:crypto';
import * as THREE from'../web/platform/vendor/three.module.min.js';
import {createManufacturerModel}from'../web/platform/manufacturer-model.js';
import {applyShellAppearance}from'../web/platform/shell-appearance.js';

const args=process.argv.slice(2);let outputPath=null,fixturePath='docs/platform/research/m5-relay-sourceid-fixtures/',hasFixture=false;
for(let i=0;i<args.length;i++){
 if(args[i]==='--fixtures'||args[i]==='--output'){
  const flag=args[i],value=args[++i];if(!value||value.startsWith('-'))throw Error('Expected a path after '+flag);
  if(flag==='--fixtures'){if(hasFixture)throw Error('Duplicate --fixtures');fixturePath=value;hasFixture=true;}
  else{if(outputPath!==null)throw Error('Duplicate output path');outputPath=value;}
 }else{if(args[i].startsWith('-')||outputPath!==null)throw Error('Usage: checker [output.json] [--fixtures directory] [--output output.json]');outputPath=args[i];}
}
const root=new URL('../',import.meta.url),fixtures=new URL(fixturePath,root);
const fixtureBytes=await readFile(new URL('manifest.json',fixtures)),manifest=JSON.parse(fixtureBytes),sha=b=>createHash('sha256').update(b).digest('hex');
const saved={fetch:globalThis.fetch,document:globalThis.document,textureLoad:THREE.TextureLoader.prototype.loadAsync};
let oldMetadata=null,currentId=null;
const array=a=>a?Array.from(a):null;
function attribute(a){if(!a)return null;const values=[];for(let i=0;i<a.count;i++)for(let c=0;c<a.itemSize;c++)values.push(a.getComponent(i,c));return{itemSize:a.itemSize,count:a.count,normalized:a.normalized,values};}
function texture(t){if(!t)return null;return{source:t.userData.retainedSource??null,canvasText:t.image?._recordedText??null,canvasSize:t.image?._recordedText?[t.image.width,t.image.height]:null,colorSpace:t.colorSpace,anisotropy:t.anisotropy,offset:t.offset.toArray(),repeat:t.repeat.toArray(),rotation:t.rotation,wrapS:t.wrapS,wrapT:t.wrapT,flipY:t.flipY,matrix:t.matrix.toArray(),mapping:t.mapping,channel:t.channel};}
function material(m){const row={type:m.type,color:m.color?.toArray()??null,emissive:m.emissive?.toArray()??null};for(const key of ['opacity','transparent','side','depthTest','depthWrite','alphaTest','blending','metalness','roughness','transmission','thickness','clearcoat','clearcoatRoughness','polygonOffset','polygonOffsetFactor','polygonOffsetUnits','visible','vertexColors','wireframe','toneMapped','premultipliedAlpha','alphaHash','alphaToCoverage','colorWrite','emissiveIntensity'])if(m[key]!==undefined)row[key]=m[key];for(const key of ['map','alphaMap','normalMap','roughnessMap','metalnessMap','emissiveMap','envMap'])row[key]=texture(m[key]);return row;}
function snapshot(model){model.group.updateMatrixWorld(true);const rows=[];function visit(object,path){const row={path,name:object.name,type:object.type,visible:object.visible,renderOrder:object.renderOrder,frustumCulled:object.frustumCulled,matrix:object.matrix.toArray(),worldMatrix:object.matrixWorld.toArray(),layers:object.layers.mask};if(object.isMesh){row.attributes=Object.fromEntries(Object.keys(object.geometry.attributes).sort().map(key=>[key,attribute(object.geometry.getAttribute(key))]));row.index=attribute(object.geometry.index);row.drawRange={start:object.geometry.drawRange.start,count:String(object.geometry.drawRange.count)};row.groups=object.geometry.groups;row.materials=[].concat(object.material).map(material);row.inputOccluder=object.userData.inputOccluder??null;}rows.push(row);object.children.forEach((child,i)=>visit(child,path+'/'+i));}visit(model.group,'0');return rows;}
const results=[];
try{
 globalThis.fetch=async input=>{const url=new URL(input);return new Response(oldMetadata&&url.pathname.endsWith('/'+currentId+'/model.json')?JSON.stringify(oldMetadata):await readFile(url));};
 globalThis.document={createElement:()=>{const canvas={width:0,height:0,_recordedText:[]};canvas.getContext=()=>({fillRect(){},fillText(text,...args){canvas._recordedText.push([text,...args]);},measureText:()=>({width:10})});return canvas;}};
 THREE.TextureLoader.prototype.loadAsync=async url=>{const u=new URL(url),t=new THREE.Texture();t.userData.retainedSource={file:u.pathname.split('/').at(-1),sha256:sha(await readFile(u))};return t;};
 for(const entry of manifest.items){
  currentId=entry.id;const sourceRecord=entry.snapshots['model.json'],packed=await readFile(new URL(sourceRecord.file,fixtures));assert.equal(sha(packed),sourceRecord.gzipSha256);const source=gunzipSync(packed);assert.equal(sha(source),sourceRecord.sha256);const previous=JSON.parse(source),currentBytes=await readFile(new URL('web/platform/assets/'+currentId+'/model.json',root));
  const states=[];
  for(const state of ['original','gold','purple-clear','expanded']){
   const snapshots=[];
   for(const before of [true,false]){
    oldMetadata=before?previous:null;const model=createManufacturerModel({id:currentId,model:{url:'./assets/'+currentId+'/model.json'}},null);
    try{await model.ready;assert.equal(model.group.userData.inspectionError,undefined);if(state==='expanded')model.group.userData.inspection.setProgress(1);else if(state!=='original')for(const shell of model.group.userData.shellMeshes)applyShellAppearance(shell,{shell:state==='gold'?{color:'#d7ab52',opacity:1,finish:'metal'}:{color:'#8456cf',opacity:.36,finish:'plastic'}});snapshots.push(snapshot(model));}finally{model.dispose();}
   }
   assert.deepEqual(snapshots[1],snapshots[0],currentId+' '+state+' render payload changed');
   states.push({state,actualMeshes:snapshots[1].filter(x=>x.attributes).length,renderPayloadSha256:sha(JSON.stringify(snapshots[1])),byteIdenticalGeometryMaterialsTexturesAndTransforms:true});
  }
  results.push({id:currentId,oldModelSha256:sourceRecord.sha256,currentModelSha256:sha(currentBytes),states});console.log(currentId,states[0].actualMeshes+' actual meshes ×4 states identical');
 }
}finally{globalThis.fetch=saved.fetch;globalThis.document=saved.document;THREE.TextureLoader.prototype.loadAsync=saved.textureLoad;}
const report={schemaVersion:1,fixtureManifestSha256:sha(fixtureBytes),checkerSha256:sha(await readFile(new URL(import.meta.url))),results,status:'passed',scope:'Actual Three.js loader mesh attributes, UVs, indexes, draw ranges, material and texture configuration plus all object transforms match retained published metadata in four states. Canvas text operations and texture file hashes retained. CPU scene-graph comparison; no browser GPU, physical pin1, electrical or mating validation.'};
if(outputPath)await writeFile(outputPath,JSON.stringify(report,null,2)+'\n');
