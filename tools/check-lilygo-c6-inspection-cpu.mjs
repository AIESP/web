#!/usr/bin/env node
// Current public modules, Object3D carriers only. No WebGL/browser or CAD generation.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const args=Object.fromEntries(Array.from({length:(process.argv.length-2)/2},(_,i)=>[process.argv[2+i*2].replace(/^--/,''),process.argv[3+i*2]]));
assert(args.model&&args['module-root']);
const hash=b=>createHash('sha256').update(b).digest('hex');
const m=JSON.parse(fs.readFileSync(args.model,'utf8'));
assert.equal(hash(fs.readFileSync(args.model)),'d2985d9c8d902a124768fba312fa36c6803de393b15b3f487635d32c9884748c');
const moduleFiles=['vendor/three.module.min.js','model-inspection.js','model-port-anchors.js','model-scale.js'];
const moduleRoot=path.resolve(args['module-root']);
const [THREE,{createModelInspection},{attachModelPortAnchors,modelPortViewAnchor},{manufacturerModelScale,manufacturerModelEstimate}]=await Promise.all(moduleFiles.map(p=>import(pathToFileURL(path.join(moduleRoot,p)))));
const makeGroup=model=>{const group=new THREE.Group();for(const p of model.parts){const part=new THREE.Object3D();part.name=p.name;group.add(part);}return group;};
const group=makeGroup(m);
group.userData.inspection=createModelInspection(group,m.presentation?.inspectionGroups,m.provenance?.sources);
assert.equal(group.userData.inspection,null);
assert(!Object.hasOwn(group.userData,'inspectionError'));
assert.deepEqual(m.presentation.inspectionGroups,[]);
assert.equal(manufacturerModelScale(m).metadata,m);
assert.equal(manufacturerModelEstimate(m).status,'estimated-mm');
attachModelPortAnchors(group,m,[]);
const parent=group.getObjectByName('pcb-main');
const poses=[[0,0,0],[.37,-.61,.29],[1.2,Math.PI,.73],[0,0,0]];
let maximum=0;
for(const rotation of poses){
 group.rotation.set(...rotation,'XYZ');group.updateMatrixWorld(true);
 for(const q of m.connectorAnchors){
  const anchor=modelPortViewAnchor(group,q.id);assert.equal(anchor.parent,parent);assert.equal(anchor.userData.visualOnly,true);
  const expected=new THREE.Vector3(...q.positionMm).applyMatrix4(parent.matrixWorld);
  maximum=Math.max(maximum,expected.distanceTo(anchor.getWorldPosition(new THREE.Vector3())));
 }
}
assert(maximum<1e-6);
let oldNegative=null;
if(args['before-model']){
 const old=JSON.parse(fs.readFileSync(args['before-model'],'utf8'));assert.equal(hash(fs.readFileSync(args['before-model'])),'956a8f1678954faf034a1ff390d66e31e34ebecd91673b29473a8b14a146488b');
 assert.throws(()=>createModelInspection(makeGroup(old),old.presentation.inspectionGroups,old.provenance.sources),/Invalid model inspection group/);
 assert.deepEqual(m.parts,old.parts);assert.deepEqual(m.derivedParts,old.derivedParts);assert.deepEqual(m.connectorAnchors,old.connectorAnchors);
 const restored=structuredClone(m);restored.presentation.inspectionGroups=old.presentation.inspectionGroups;assert.deepEqual(restored,old);
 oldNegative={modelSha256:'956a8f1678954faf034a1ff390d66e31e34ebecd91673b29473a8b14a146488b',actualProductionFunctionRejectsZeroOffsets:true,onlyInspectionGroupsChanged:true};
}
const result={modelSha256:hash(fs.readFileSync(args.model)),actualModuleFiles:moduleFiles.map(p=>({path:p,sha256:hash(fs.readFileSync(path.join(moduleRoot,p)))})),actualCreateModelInspectionReturnedNull:true,inspectionErrorPresent:false,explodeControllerInvented:false,staticRigidModel:true,readonlyAnchors:4,anchorCarrier:'pcb-main',rotationAndResetPoseCount:4,maximumCarrierPositionNumericError:maximum,old956aZeroOffsetNegative:oldNegative,noWebglBrowserGpuOrCadRebuild:true};
if(args.report)fs.writeFileSync(args.report,JSON.stringify(result,null,2)+'\n');
console.log('PASS: actual createModelInspection returns null without error; static C6 + 4 readonly anchors rotate/reset; no explode controller');
