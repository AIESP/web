// Check actual Three.js assemblies without a browser or fake firmware input.
// Image decoding is replaced; UV/alpha visual acceptance remains independent.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
import {applyShellAppearance} from '../web/platform/shell-appearance.js';
const ids=['m5stack-chain-blank-u210','m5stack-chain-mount-u211','m5stack-chain-return-a154','m5stack-unit-grove2grove-u148','m5stack-unit-typec2grove-u151'];
assert.ok(ids.length&&ids.every(id=>/^[a-z0-9-]+$/.test(id)),'Pass explicit accessory catalog IDs.');
const base=new URL('../web/platform/',import.meta.url),catalog=JSON.parse(await readFile(new URL('../docs/platform/research/m5-accessory-batch10-candidates.json',import.meta.url))).items;
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const original={fetch:globalThis.fetch,document:globalThis.document,loadAsync:THREE.TextureLoader.prototype.loadAsync};
const results=[];
try{
 globalThis.fetch=async url=>new Response(await readFile(new URL(url)));
 globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},fillText(){},measureText:()=>({width:10})})})};
 THREE.TextureLoader.prototype.loadAsync=async()=>new THREE.Texture();
 for(const id of ids){
  const entry=catalog.find(item=>item.id===id);assert.equal(entry?.model.status,'visual-only');
  const url=new URL(entry.visual.modelUrl,base),metadataBytes=await readFile(url),meta=JSON.parse(metadataBytes);
  for(const [file,hash] of Object.entries(meta.artifacts))assert.equal(digest(await readFile(new URL(file,url))),hash,`${id}/${file}: altered artifact`);
  const model=createManufacturerModel({id,model:{url:entry.visual.modelUrl}});
  try{
   await model.ready;assert.equal(model.buttons.length,0,'A visual preview cannot operate the host buttons');assert.ok(Object.values(model.connectors).every(port=>port.allowConnections!==true),'No preview connector may enable connected cabling; the USB-C key remains visual-only.');
   assert.equal(model.group.userData.inspectionError,undefined);
   const projectedTextures=[];
   for(const part of meta.parts)if(part.texture){
    const face=model.group.getObjectByName(`${part.name}-photo-surface`),vertices=face?.geometry?.getAttribute('position')?.count||0;
    assert.ok(face?.isMesh&&vertices>0&&face.geometry.getAttribute('uv')?.count===vertices&&face.material.map,`${id}/${part.name}: declared photo projection produced no textured triangles`);
    projectedTextures.push({part:part.name,vertices});
   }
   for(const part of meta.derivedParts||[])if(['photo-surface','label'].includes(part.kind)){
    const face=model.group.getObjectByName(part.id),vertices=face?.geometry?.getAttribute('position')?.count||0;
    assert.ok(face?.isMesh&&vertices>0&&face.material.map,`${id}/${part.id}: declared photo/label has no actual textured surface`);
    projectedTextures.push({part:part.id,vertices});
   }
   let unknown=false;const initial=[];model.group.updateMatrixWorld(true);
   model.group.traverse(object=>{if(object.userData.label==='UNKNOWN')unknown=true;initial.push([object,object.position.clone(),object.quaternion.clone()]);if(object.isMesh){const a=object.geometry.getAttribute('position');assert.ok(a.count>0);for(const value of a.array)assert.ok(Number.isFinite(value));}});
   // A native common PCB outline can retain unknown layout with a separate
   // sourced carrier label instead of the loader's placeholder primitive.
   unknown ||= (meta.derivedParts||[]).some(part=>part.id?.startsWith('pcb-unknown')&&['label','printed-marking'].includes(part.kind)&&model.group.getObjectByName(part.id));
   assert.ok(unknown,'Unknown board layout must retain an actual UNKNOWN label surface; readability is a separate visual check');
   const bounds=new THREE.Box3().setFromObject(model.group),size=bounds.getSize(new THREE.Vector3()).toArray(),target=[meta.dimensions.width,meta.dimensions.height,meta.dimensions.depth];
   const deviations=size.map((value,axis)=>({axis,measuredMm:value,catalogTargetMm:target[axis],differenceMm:value-target[axis]}));
   // Include the stated 0.2 mm boundary; Float32 CAD export can differ by a
   // few nanometres. Preserve >0.05 mm discrepancies rather than hiding the
   // known 54.0 drawing / 54.2 catalog conflicts behind a boolean result.
   for(let i=0;i<3;i++)assert.ok(Number.isFinite(target[i])&&Math.abs(size[i]-target[i])<=.2+1e-5,`${id}: complete assembly ${size} differs from target ${target}`);
   const shells=model.group.userData.shellMeshes||[],nonShell=[];
   model.group.traverse(object=>{if(object.isMesh&&!shells.includes(object))for(const material of [].concat(object.material))nonShell.push([material,material.color?.getHex(),material.opacity]);});
   for(const preset of [{shell:{color:'#d7ab52',opacity:1,finish:'metal'}},{shell:{color:'#8456cf',opacity:.36,finish:'plastic'}},null])for(const mesh of shells)applyShellAppearance(mesh,preset);
   for(const [material,color,opacity]of nonShell){assert.equal(material.color?.getHex(),color,'Shell recolor must preserve paper/PCB/control/connector color');assert.equal(material.opacity,opacity);}
   const inspection=model.group.userData.inspection;
   if(inspection){inspection.setProgress(1);inspection.setProgress(.4);inspection.setProgress(0);for(const [object,position,quaternion]of initial){assert.deepEqual(object.position.toArray(),position.toArray());assert.deepEqual(object.quaternion.toArray(),quaternion.toArray());}}
   results.push({id,modelSha256:digest(metadataBytes),geometrySha256:meta.artifacts[meta.binary],completeBoundsMm:size,targetMm:target,toleranceMm:.2,numericEpsilonMm:1e-5,deviationsOver0_05Mm:deviations.filter(row=>Math.abs(row.differenceMm)>.05),projectedTextures,sourceArtifacts:'passed',guestInputIsolation:'passed',materialIsolation:'passed',inspectionReset:inspection?'passed':'not-declared',browserGpuAndPhotoAlignment:'not-tested'});
  }finally{model.dispose();}
 }
 console.log(JSON.stringify({method:'actual createManufacturerModel / Three.Box3; image decoding test double; no GPU/browser claim',results},null,2));
}finally{globalThis.fetch=original.fetch;globalThis.document=original.document;THREE.TextureLoader.prototype.loadAsync=original.loadAsync;}
