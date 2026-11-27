#!/usr/bin/env node
// Real Three.js assembly checks, with texture decoding stubbed; no GPU claim.
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
import {applyShellAppearance} from '../web/platform/shell-appearance.js';
const args=process.argv.slice(2),option=name=>args[args.indexOf(name)+1];if(!args.includes('--ids'))throw Error('Use --ids ID,ID [--write DIRECTORY]');const ids=option('--ids').split(',');if(ids.some(id=>!/^([a-z0-9][a-z0-9-]{0,79})$/.test(id)))throw Error('Invalid model ID');
const platform=new URL('../web/platform/',import.meta.url),digest=b=>createHash('sha256').update(b).digest('hex'),results=[];
const original={fetch:globalThis.fetch,document:globalThis.document,texture:THREE.TextureLoader.prototype.loadAsync};
try{
 globalThis.fetch=async input=>new Response(await readFile(new URL(input)));
 globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},fillText(){},measureText:()=>({width:10})})})};
 THREE.TextureLoader.prototype.loadAsync=async()=>new THREE.Texture();
 for(const id of ids){
  const base=new URL(`assets/${id}/`,platform),bytes=await readFile(new URL('model.json',base)),meta=JSON.parse(bytes),model=createManufacturerModel({id,model:{url:`./assets/${id}/model.json`},controls:[]},null);
  try{
   for(const[file,hash]of Object.entries(meta.artifacts))assert.equal(digest(await readFile(new URL(file,base))),hash,`${id}/${file}: source changed`);
   await model.ready;assert.equal(model.group.userData.inspectionError,undefined);assert.equal(model.buttons.length,0);assert.equal(Object.keys(model.connectors).length,0,'Unverified mating must not expose cable anchors');
   const unknown=model.group.getObjectByName('pcb-main');assert.equal(unknown?.userData.label,'UNKNOWN');const unknownSpec=meta.derivedParts.find(x=>x.id==='pcb-main'),labelSide=unknownSpec.geometry.labelSide??'both';for(const side of labelSide==='both'?['front','back']:[labelSide])assert.ok(unknown.children.some(x=>x.name.includes('unknown-'+side)));if(id.includes('env-pro'))assert.ok(model.group.getObjectByName('pcb-known-front-0'),'Source-photo face exists separately from unknown rear');
   model.group.updateMatrixWorld(true);const bounds=new THREE.Box3().setFromObject(model.group),size=bounds.getSize(new THREE.Vector3()).toArray(),target=['width','height','depth'].map(k=>meta.dimensions[k]);
   if(target.every(Number.isFinite))for(let i=0;i<3;i++)assert.ok(Math.abs(size[i]-target[i])<=.1,`${id}: full assembly axis${i}=${size[i]} vs ${target[i]}`);
   const positions=model.group.children.map(x=>[x,x.position.clone()]),pcbPos=unknown.position.clone();
   const inspection=model.group.userData.inspection;if(inspection)inspection.setProgress(1);else assert.equal(meta.presentation.inspectionGroups.length,0,'A single soldered assembly must not invent disassembly groups');assert.deepEqual(unknown.position.toArray(),pcbPos.toArray(),'PCB remains fixed');
   for(const group of meta.presentation.inspectionGroups){const deltas=group.parts.map(name=>{const object=model.group.getObjectByName(name),before=positions.find(([x])=>x===object);assert.ok(before,`${id}/${name} exists`);return object.position.clone().sub(before[1]).toArray();});for(const delta of deltas)assert.ok(delta.every((v,i)=>Math.abs(v-deltas[0][i])<1e-10),`${id}/${group.id}: attached paper/component keeps relative placement`);}
   if(inspection){inspection.setProgress(.35);inspection.setProgress(0);}for(const[x,p]of positions)assert.deepEqual(x.position.toArray(),p.toArray(),'Exact inspection reset');
   const surfaces=[];model.group.traverse(x=>{if(x.isMesh&&!(model.group.userData.shellMeshes||[]).includes(x))surfaces.push([x,x.material.color?.getHex(),x.material.map,x.material.metalness]);});
   for(const shell of [{color:'#d7ab52',opacity:1,finish:'metal'},{color:'#8456cf',opacity:.36,finish:'plastic'}])for(const x of model.group.userData.shellMeshes||[])applyShellAppearance(x,{shell});
   for(const[x,color,map,metalness]of surfaces){assert.equal(x.material.color?.getHex(),color,'Paper/PCB/pins keep material color');assert.equal(x.material.map,map);assert.equal(x.material.metalness,metalness);}
   results.push({id,modelSha256:digest(bytes),geometrySha256:meta.artifacts[meta.binary],completeBoundsMm:{min:bounds.min.toArray(),max:bounds.max.toArray(),size},targetMm:target.every(Number.isFinite)?target:null,dimensionScope:meta.dimensions.scope??'Native source case and whole assembly, tolerance0.1mm',artifacts:'passed',controlsAndCableAnchors:'none',unknownLabel:labelSide+'; visibility assessed separately',inspectionRigidGroupsAndReset:inspection?'passed':'not applicable: one soldered board assembly',nonShellMaterialInvariance:'passed'});
  }catch(error){error.message=id+': '+error.message;throw error;}finally{model.dispose();}
 }
 if(process.argv.includes('--write')){const folder=new URL(option('--write').replace(/\/?$/,'/'),new URL('../',import.meta.url));await mkdir(folder,{recursive:true});await writeFile(new URL('three-assembly-check.json',folder),JSON.stringify({schemaVersion:'1',method:'Actual createManufacturerModel/Three.Box3; TextureLoader and Canvas shims. No browser GPU, iframe, optical fit or guest behavior acceptance.',results},null,2)+'\n');}
 console.log(JSON.stringify(results,null,2));
}finally{globalThis.fetch=original.fetch;globalThis.document=original.document;THREE.TextureLoader.prototype.loadAsync=original.texture;}
