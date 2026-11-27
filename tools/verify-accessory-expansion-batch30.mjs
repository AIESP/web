// Check actual Three.js assemblies without a browser or fake firmware input.
// Image decoding is replaced; UV/alpha visual acceptance remains independent.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
import {applyShellAppearance} from '../web/platform/shell-appearance.js';
const ids=['m5stack-unit-asr-u194','m5stack-unit-lcd-u120','m5stack-unit-lorae220-433-u170-433','m5stack-unit-thermal2-u149','m5stack-unit-op90-u057'];
assert.ok(ids.length&&ids.every(id=>/^[a-z0-9-]+$/.test(id)),'Pass explicit accessory catalog IDs.');
const base=new URL('../web/platform/',import.meta.url),catalog=JSON.parse(await readFile(new URL('../docs/platform/research/m5-accessory-batch30-candidates.json',import.meta.url))).items;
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
   let unknown=false;const initial=[];model.group.updateMatrixWorld(true);
   model.group.traverse(object=>{if(object.userData.label==='UNKNOWN')unknown=true;initial.push([object,object.position.clone(),object.quaternion.clone()]);if(object.isMesh){const a=object.geometry.getAttribute('position');assert.ok(a.count>0);for(const value of a.array)assert.ok(Number.isFinite(value));}});
   // A native common PCB outline can retain unknown layout with a separate
   // sourced carrier label instead of the loader's placeholder primitive.
   unknown ||= (meta.derivedParts||[]).some(part=>part.id?.startsWith('pcb-unknown')&&['label','printed-marking'].includes(part.kind)&&model.group.getObjectByName(part.id));
   assert.ok(unknown,'Unknown board layout must retain an actual UNKNOWN label surface; readability is a separate visual check');
   const bounds=new THREE.Box3().setFromObject(model.group),size=bounds.getSize(new THREE.Vector3()).toArray(),displayTarget=[meta.dimensions.width,meta.dimensions.height,meta.dimensions.depth],nominal=meta.manufacturerModuleDimensions||meta.dimensions,target=[nominal.width,nominal.height,nominal.depth];
   const moduleBounds=new THREE.Box3();model.group.traverse(o=>{if(o.isMesh&&!o.name.startsWith('antenna-'))moduleBounds.expandByObject(o);});const moduleSize=moduleBounds.getSize(new THREE.Vector3()).toArray(),comparisonSize=id.includes('lorae220')?moduleSize:size;
   if(id.includes('lorae220')){
    assert.equal(meta.dimensions.scope,'inspection-layout');assert.equal(meta.dimensions.basis,'calculated');assert.equal(meta.dimensions.sourceId,undefined,'Layout extent is not an official physical dimension');assert.equal(meta.manufacturerModuleDimensions.sourceId,'official-docs');
    const envelope=meta.inspectionLayoutEnvelopeMm;assert.equal(envelope.scope,'inspection-layout');
    const antennaNames=['antenna-rod','antenna-hinge-visible','antenna-coupler','antenna-visible-metal-rim'];
    const declared=meta.presentation.inspectionGroups.find(q=>q.id==='antenna-resource');assert.deepEqual(declared.parts,antennaNames,'Four functional antenna parts must remain explicit');
    for(const name of antennaNames){const object=model.group.getObjectByName(name);assert.ok(object?.isMesh&&object.geometry.getAttribute('position').count>0);const sourcePart=meta.parts.find(p=>p.name===name);assert.ok(sourcePart.sourceIds.includes('photo-1'),'Antenna must retain exact kit-photo basis');}
    const seen=[];model.group.traverse(o=>{if(o.isMesh&&o.name.startsWith('antenna-'))seen.push(o.name);});assert.deepEqual(seen.sort(),[...antennaNames].sort());
    const rodBounds=new THREE.Box3().setFromObject(model.group.getObjectByName('antenna-rod')),couplerBounds=new THREE.Box3().setFromObject(model.group.getObjectByName('antenna-coupler'));
    const estimatedLength=rodBounds.getSize(new THREE.Vector3()).y+couplerBounds.max.x-rodBounds.getCenter(new THREE.Vector3()).x;
    assert.ok(Math.abs(estimatedLength-110)<1e-5,'The explicit photo-centerline interpretation must retain the documented nominal110mm, without pretending it proves physical length definition');
    for(let i=0;i<3;i++){assert.ok(Math.abs(size[i]-displayTarget[i])<1e-5,'Full detached display must match its explicit envelope');assert.ok(Math.abs(bounds.min.getComponent(i)-envelope.min[i])<1e-5);assert.ok(Math.abs(bounds.max.getComponent(i)-envelope.max[i])<1e-5);}
   }
   const deviations=comparisonSize.map((value,axis)=>({axis,measuredMm:value,catalogTargetMm:target[axis],differenceMm:value-target[axis]}));
   // Include the stated 0.2 mm boundary; Float32 CAD export can differ by a
   // few nanometres. Preserve >0.05 mm discrepancies rather than hiding the
   // known 54.0 drawing / 54.2 catalog conflicts behind a boolean result.
   for(let i=0;i<3;i++)assert.ok(Number.isFinite(target[i])&&Math.abs(comparisonSize[i]-target[i])<=.2+1e-5,`${id}: complete assembly ${size} differs from target ${target}`);
   const shells=model.group.userData.shellMeshes||[],nonShell=[];assert.equal(shells.length,2,'Source-native case components must participate in shell recolor');
   model.group.traverse(object=>{if(object.isMesh&&!shells.includes(object))for(const material of [].concat(object.material))nonShell.push([material,material.color?.getHex(),material.opacity]);});
   for(const preset of [{shell:{color:'#d7ab52',opacity:1,finish:'metal'}},{shell:{color:'#8456cf',opacity:.36,finish:'plastic'}},null])for(const mesh of shells)applyShellAppearance(mesh,preset);
   for(const [material,color,opacity]of nonShell){assert.equal(material.color?.getHex(),color,'Shell recolor must preserve paper/PCB/control/connector color');assert.equal(material.opacity,opacity);}
   const inspection=model.group.userData.inspection;
   if(inspection){inspection.setProgress(1);inspection.setProgress(.4);inspection.setProgress(0);for(const [object,position,quaternion]of initial){assert.deepEqual(object.position.toArray(),position.toArray());assert.deepEqual(object.quaternion.toArray(),quaternion.toArray());}}
   results.push({id,modelSha256:digest(metadataBytes),geometrySha256:meta.artifacts[meta.binary],completeBoundsMm:size,displayTargetMm:displayTarget,moduleOnlyBoundsMm:moduleSize,dimensionScope:id.includes('lorae220')?meta.displayExtentScope:'complete module',targetMm:target,toleranceMm:.2,numericEpsilonMm:1e-5,deviationsOver0_05Mm:deviations.filter(row=>Math.abs(row.differenceMm)>.05),sourceArtifacts:'passed',guestInputIsolation:'passed',materialIsolation:'passed',inspectionReset:inspection?'passed':'not-declared',browserGpuAndPhotoAlignment:'not-tested'});
  }finally{model.dispose();}
 }
 console.log(JSON.stringify({method:'actual createManufacturerModel / Three.Box3; image decoding test double; no GPU/browser claim',results},null,2));
}finally{globalThis.fetch=original.fetch;globalThis.document=original.document;THREE.TextureLoader.prototype.loadAsync=original.loadAsync;}
