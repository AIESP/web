#!/usr/bin/env node
// Real Three.js CPU assembly/ray/material checks. No browser/WebGL acceptance.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
import {applyShellAppearance} from '../web/platform/shell-appearance.js';
const root=new URL('../',import.meta.url),identities=['m5stack-chain-joystick-u205','m5stack-chain-key-u206','m5stack-chain-encoder-u207','m5stack-chain-angle-u208','m5stack-chain-tof-u209','m5stack-unit-chainbus-u212'];
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const nativeFetch=globalThis.fetch,nativeDocument=globalThis.document,nativeLoader=THREE.TextureLoader.prototype.loadAsync;
const receipts=[];
try{
  // DOM/texture decoding are deliberately stubbed; the actual model loader,
  // geometries, transforms, bounds, materials and raycaster run unchanged.
  globalThis.document={createElement:()=>({getContext:()=>({fillText(){}})})};
  globalThis.fetch=async url=>new Response(await readFile(new URL(url)));
  THREE.TextureLoader.prototype.loadAsync=async function(url){const bytes=await readFile(new URL(url)),texture=new THREE.Texture();texture.userData.sourceSha256=digest(bytes);return texture;};
  for(const id of identities){
    const base=new URL(`web/platform/assets/${id}/`,root),metadataBytes=await readFile(new URL('model.json',base)),metadata=JSON.parse(metadataBytes),model=createManufacturerModel({id,model:{url:`./assets/${id}/model.json`},controls:[]},null);
    try{
      await model.ready;model.group.updateMatrixWorld(true);assert.equal(model.group.userData.inspectionError,undefined);
      for(const[name,hash]of Object.entries(metadata.artifacts))assert.equal(digest(await readFile(new URL(name,base))),hash,`${id}: changed artifact ${name}`);
      const box=new THREE.Box3().setFromObject(model.group),completeBoundsMm={min:box.min.toArray(),max:box.max.toArray(),size:box.getSize(new THREE.Vector3()).toArray()},targetMm=id.endsWith('u212')?[24,29.8,8]:[23.9,23.9,{u205:30.4,u206:34.35,u207:29.8,u208:28.2,u209:16}[id.slice(-4)]];
      assert.ok(completeBoundsMm.size.every((value,i)=>Math.abs(value-targetMm[i])<=.2),`${id}: complete assembly dimensions`);
      const paperIds=id.endsWith('u212')?['front-pin-paper-in','front-pin-paper-out']:['bottom-paper-pin-in','bottom-paper-direction','bottom-paper-pin-out'];
      const beforePaper=paperIds.map(name=>model.parts[name]);for(const mesh of beforePaper)assert.ok(mesh?.isMesh,`${id}: missing paper ${mesh?.name}`);
      const paint=mesh=>mesh.userData.inspectionCompanions?.[0]||mesh;
      const materialState=beforePaper.map(mesh=>({name:mesh.name,color:paint(mesh).material.color.getHexString(),opacity:paint(mesh).material.opacity,transparent:paint(mesh).material.transparent,depthWrite:paint(mesh).material.depthWrite,map:paint(mesh).material.map?.userData.sourceSha256}));
      assert.ok(materialState.every(item=>item.map&&item.opacity===1&&!item.transparent&&item.depthWrite));
      const hitCounts=[];
      for(const mesh of beforePaper){
        const def=id.endsWith('u212')?metadata.derivedSurfaces.find(item=>item.name===mesh.name):metadata.derivedParts.find(item=>item.id===mesh.name);
        const [w,h]=def.sizeMm||def.geometry.sizeMm,center=def.positionMm||def.geometry.centerMm;let sampled=0;
        for(const dx of [-.45,0,.45])for(const dy of [-.45,0,.45]){
          const point=new THREE.Vector3(center[0]+w*dx,center[1]+h*dy,center[2]),back=!id.endsWith('u212'),origin=point.clone().add(new THREE.Vector3(0,0,back?-10:10)),direction=new THREE.Vector3(0,0,back?1:-1),hit=new THREE.Raycaster(origin,direction).intersectObject(model.group,true)[0];
          assert.ok(hit&&(hit.object===mesh||hit.object===paint(mesh)),`${id} ${mesh.name}: paper is occluded at ${dx},${dy}: ${hit?.object.name}`);sampled++;
        }
        hitCounts.push({part:mesh.name,samples:sampled,firstVisibleHit:true});
      }
      for(const shell of model.group.userData.shellMeshes)applyShellAppearance(shell,{shell:{color:'#d7ab52',opacity:1,finish:'metal'}});
      for(const [i,mesh]of beforePaper.entries()){const material=paint(mesh).material;assert.equal(material.color.getHexString(),materialState[i].color);assert.equal(material.opacity,1);assert.equal(material.map.userData.sourceSha256,materialState[i].map);}
      for(const shell of model.group.userData.shellMeshes)applyShellAppearance(shell,{shell:{color:'#8456cf',opacity:.36,finish:'plastic'}});
      for(const mesh of beforePaper){assert.equal(paint(mesh).material.opacity,1);assert.equal(paint(mesh).material.transparent,false);}
      const pcb=model.parts['pcb-main'],pcbSpec=metadata.derivedParts.find(part=>part.id==='pcb-main');assert.equal(pcb.userData.label,'UNKNOWN');assert.equal(pcb.children.filter(child=>child.name.startsWith('pcb-main-unknown-')).length,2);
      const inspection=model.group.userData.inspection;assert.ok(inspection);const assemblyPositions=Object.fromEntries(Object.entries(model.parts).map(([name,part])=>[name,part.position.toArray()]));inspection.setProgress(1);model.group.updateMatrixWorld(true);
      for(const mesh of beforePaper){if(id.endsWith('u212'))assert.equal(mesh.position.z,assemblyPositions[mesh.name][2]+14);else assert.deepEqual(mesh.position.toArray(),assemblyPositions[mesh.name]);}
      const unknownSurfaces=pcb.children.filter(child=>child.name.startsWith('pcb-main-unknown-')).map(marker=>{
        marker.geometry.computeBoundingBox();const extent=marker.geometry.boundingBox;for(const[axis,index]of[['x',0],['y',1]])assert.ok(Math.abs(marker.position[axis])+(extent.max[axis]-extent.min[axis])/2<=pcbSpec.geometry.sizeMm[index]/2,`${id}: UNKNOWN exceeds its board support`);
        return {name:marker.name,localCenterMm:marker.position.toArray(),worldCenterMm:marker.getWorldPosition(new THREE.Vector3()).toArray(),sizeMm:[extent.max.x-extent.min.x,extent.max.y-extent.min.y]};
      });
      inspection.setProgress(0);for(const[name,part]of Object.entries(model.parts))assert.deepEqual(part.position.toArray(),assemblyPositions[name],`${id}: inspection reset drift`);
      const holes=[];
      if(id.endsWith('u207')){
        for(const x of [-5.3,5.3])for(const y of [-5.3,5.3]){
          const hit=new THREE.Raycaster(new THREE.Vector3(x,y,80),new THREE.Vector3(0,0,-1)).intersectObject(model.group,true)[0];assert.ok(hit&&hit.object.name!=='encoder-red-knob',`${id}: blind hole remains`);holes.push({centerMm:[x,y],firstVisibleObject:hit.object.name,zMm:hit.point.z});
        }
      }
      receipts.push({schemaVersion:'1',productId:id,modelSha256:digest(metadataBytes),geometrySha256:digest(await readFile(new URL(metadata.binary,base))),command:'node tools/verify-chain-paper.mjs --write',status:'passed-static-three-assembly',completeBoundsMm,targetMm,toleranceMm:.2,artifactHashes:'passed',paperFirstHitChecks:hitCounts,paperMaterialChecks:{originalGoldPurpleKeepOpaquePaper:true,textureHashes:materialState},inspectionReset:true,unknownSurfaces,encoderHoles:holes,limitations:['CPU geometry/material/ray checks use the actual Three loader; DOM canvas and image decoding are test doubles.','No WebGL screenshot, browser interaction, font readability or hardware fit is certified. Source-photo comparisons and browser gold/purple/UNKNOWN readability remain separate acceptance.']});
    }finally{model.dispose();}
  }
}finally{globalThis.fetch=nativeFetch;globalThis.document=nativeDocument;THREE.TextureLoader.prototype.loadAsync=nativeLoader;}
if(process.argv.includes('--write'))for(const receipt of receipts){const folder=new URL(`docs/platform/evidence/${receipt.productId}/`,root);await mkdir(folder,{recursive:true});await writeFile(new URL('paper-assembly-check.json',folder),JSON.stringify(receipt,null,2)+'\n');}
console.log(JSON.stringify({passed:receipts.length,products:receipts.map(item=>({id:item.productId,paperSamples:item.paperFirstHitChecks.reduce((sum,c)=>sum+c.samples,0),holes:item.encoderHoles.length}))},null,2));
