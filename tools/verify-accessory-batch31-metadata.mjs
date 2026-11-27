// Bind a metadata-only completeness change to the original CPU image evidence.
// Both scene directories must be produced by the actual export-accessory-review.mjs.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
const args=process.argv.slice(2),arg=name=>args[args.indexOf(name)+1];
if(!['--before','--after','--baseline'].every(x=>args.includes(x)))throw Error('Usage: node verify-accessory-batch31-metadata.mjs --before OLD_SCENES --after NEW_SCENES --baseline COMMIT [--write]');
const before=resolve(arg('--before')),after=resolve(arg('--after')),baseline=arg('--baseline');
assert.match(baseline,/^[a-f0-9]{40}$/);
const root=new URL('../',import.meta.url),ids=['m5stack-neo-hex-a045b','m5stack-unit-mini-fan-u063','m5stack-unit-rca-u155','m5stack-unit-mini-tof90-u196','m5stack-unit-zigbee-u110'];
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const oldBytes=path=>execFileSync('git',['show',`${baseline}:${path}`],{cwd:root,maxBuffer:32*1024*1024});
const current=async path=>JSON.parse(await readFile(new URL(path,root)));
const oldJson=path=>JSON.parse(oldBytes(path));
const fields=['schemaVersion','id','unit','binary','strideFloats','parts','derivedParts','dimensions','presentation','referencePhotos','textures','sourceTransform','connectorAnchors'];
const cpuFields=['schemaVersion','id','unit','geometry','variants','textures','expanded','boundsMm','referencePhotos'];
const select=(object,keys)=>Object.fromEntries(keys.map(k=>[k,object[k]]));
const toolSha256=digest(await readFile(new URL(import.meta.url))),exporterSha256=digest(await readFile(new URL('tools/export-accessory-review.mjs',root))),loaderSha256=digest(await readFile(new URL('web/platform/manufacturer-model.js',root)));
const checkedAt=new Date().toISOString().replace(/\.\d{3}Z$/,'Z');
for(const id of ids){
 const base=`web/platform/assets/${id}/`,oldRaw=oldBytes(base+'model.json'),newRaw=await readFile(new URL(base+'model.json',root)),old=JSON.parse(oldRaw),next=JSON.parse(newRaw),oldPlan=oldJson(base+'model-plan.json'),newPlan=await current(base+'model-plan.json'),isZigbee=id.endsWith('u110'),isFan=id.endsWith('u063'),hasFunctionalGap=isZigbee||isFan;
 assert.deepEqual(select(next,fields),select(old,fields),'All geometry/UV/materials/UNKNOWN/inspection/connectors unchanged');
 const oldArtifacts={...old.artifacts},newArtifacts={...next.artifacts};delete oldArtifacts['model-plan.json'];delete newArtifacts['model-plan.json'];assert.deepEqual(newArtifacts,oldArtifacts);
 const normalizedPlan=structuredClone(newPlan);normalizedPlan.reproducer.sha256=oldPlan.reproducer.sha256;
 if(hasFunctionalGap){
  assert.equal(newPlan.modelCompleteness.status,'partial');assert.equal(newPlan.modelCompleteness.fullIncludedProductModeled,false);assert.equal(next.completeness.fullIncludedProductModeled,false);
  const missing=next.omittedComponents.find(p=>p.id===(isFan?'functional-propellers':'functional-antenna'));assert.ok(missing&&missing.listedAsIncluded&&!missing.excludedAsConsumable);if(isFan)assert.equal(missing.quantity,2);
  delete normalizedPlan.modelCompleteness;delete normalizedPlan.omittedFunctionalComponents;normalizedPlan.omittedComponents.pop();normalizedPlan.limitations.shift();
  assert.deepEqual(next.limitations.slice(1),old.limitations);assert.deepEqual(next.omittedComponents.slice(0,-1),old.omittedComponents);
 }else{assert.deepEqual(next.limitations,old.limitations);assert.deepEqual(next.omittedComponents,old.omittedComponents);assert.equal(next.completeness,undefined);}
 assert.deepEqual(normalizedPlan,oldPlan,'Only builder SHA and explicit functional-component completeness metadata changed in plan');
 const oldKnowledge=oldJson(`web/platform/knowledge/${id}.json`),newKnowledge=await current(`web/platform/knowledge/${id}.json`);
 assert.deepEqual(newKnowledge.facts,oldKnowledge.facts);assert.deepEqual(newKnowledge.unknowns.map(({notes,...data})=>data),oldKnowledge.unknowns.map(({notes,...data})=>data),'Unknown identities/null values/source references remain unchanged');const unknownNoteChanges=newKnowledge.unknowns.filter((entry,i)=>entry.notes!==oldKnowledge.unknowns[i].notes).map((entry,i)=>({id:entry.id,after:entry.notes,before:oldKnowledge.unknowns.find(old=>old.id===entry.id).notes}));assert.deepEqual(newKnowledge.sources,oldKnowledge.sources);
 const aBytes=await readFile(join(before,id+'.json')),bBytes=await readFile(join(after,id+'.json')),a=JSON.parse(aBytes),b=JSON.parse(bBytes);
 assert.equal(a.modelSha256,digest(oldRaw));assert.equal(b.modelSha256,digest(newRaw));assert.deepEqual(select(a,cpuFields),select(b,cpuFields),'Actual Three input to CPU renderer must be identical');
 const fingerprint=digest(JSON.stringify(select(a,cpuFields))),images=[];
 for(const name of ['offline-review.jpg','unknown-face.png']){const path=`docs/platform/evidence/${id}/${name}`,bytes=await readFile(new URL(path,root));assert.equal(digest(bytes),digest(oldBytes(path)));images.push({file:name,sha256:digest(bytes),byteIdenticalToBaseline:true});}
 const textures=[];for(const t of a.textures)if(t.sourceFile)textures.push({id:t.id,file:t.sourceFile.split('/').at(-1),sha256:digest(await readFile(t.sourceFile))});
 const receipt={schemaVersion:'1',id,checkedAt,toolSha256,exporterSha256,loaderSha256,sceneFieldsExcludedFromCpuInput:{modelSha256:'Document identity only',sourceModelFile:'Unchanged filesystem locator',limitations:'Documentation only, not consumed by CPU renderer',assets:'Hash ledger only; every non-plan asset is separately required byte-identical'},baselineCommit:baseline,renderedModelSha256:digest(oldRaw),currentModelSha256:digest(newRaw),status:'metadata-only-cpu-inputs-identical',method:'Before/after actual createManufacturerModel export, exact geometry/UV/world matrices, original/gold/purple variants, inspection expansion, bounds, source photo records and texture bytes. No new CPU rendering claimed.',cpuInputFields:cpuFields,cpuInputSha256:fingerprint,beforeSceneSha256:digest(aBytes),afterSceneSha256:digest(bBytes),runtimeModelFieldsUnchanged:fields,allNonPlanArtifactsByteIdentical:true,knowledgeFactsAndSourcesUnchanged:true,knowledgeUnknownDataExceptNotesUnchanged:true,unknownNoteChanges,textures,images,renderEvidenceReuse:'Original CPU receipts preserve the old rendered model SHA. Current metadata identity is bound only by this exact input comparison, not a fabricated rerender.',scope:isZigbee?'U110 partial main-unit preview; included functional SMA antenna missing, not a consumable.':isFan?'U063 motor-body partial preview; two included functional propellers missing, not consumables.':'Only shared builder SHA/plan artifact/model identity refreshed; no per-product completeness or geometry change.'};
 if(args.includes('--write'))await writeFile(new URL(`docs/platform/evidence/${id}/metadata-completeness-binding.json`,root),JSON.stringify(receipt,null,2)+'\n');
 console.log(JSON.stringify({id,cpuInputSha256:fingerprint,imagesUnchanged:images.length,status:'passed'}));
}
