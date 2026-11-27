import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {APPEARANCE_ITEMS,appearanceAssessment,validateAppearanceReview,inventoryAssessment,assessSubject,fingerprintAsset,fingerprintRenderer,reviewTemplate} from '../web/platform/adaptation-score.js';
import {isPickerProduct} from '../web/platform/catalog-selection.js';
const h='1'.repeat(64),h2='2'.repeat(64),proof={path:'docs/platform/evidence/test.json',sha256:h},binding={assetSha256:h,rendererSha256:h2};
const review=()=>({schemaVersion:1,format:'esp-appearance-review',subjectId:'board-a',rubricVersion:'appearance-v1',reviewedAt:'2026-11-27T00:00:00Z',reviewer:{kind:'human',name:'Fixture reviewer',version:'1'},bindings:{...binding,capture:{description:'Test-only fixed orthographic front, native color, inspection 0%, idle screen.',sha256:h},references:[{id:'official-front',sha256:h}],renders:[{view:'front',sha256:h2}]},items:APPEARANCE_ITEMS.map(x=>({id:x.id,score:3,visibleEvidence:['Test-only visible observation'],limitations:[]})),limitations:['Test-only review; no physical or firmware acceptance.'],verdict:'approved'});
test('catalog/model presence alone awards no completion points',()=>{
  const result=assessSubject({id:'board-a',asset:{status:'available'},runtime:{status:'verified'}},null,null,binding);
  assert.equal(result.overall,null);for(const key of ['appearance','components','functions','firmware'])assert.equal(result[key].score,null);
});
test('import cannot grant approval; appearance points never alter runtime scores',()=>{
  const value=validateAppearanceReview(review());assert.equal(value.verdict,'draft');assert.equal(appearanceAssessment(value,binding).score,75);
  const result=assessSubject({id:'board-a'},null,value,binding);assert.equal(result.appearance.score,75);assert.equal(result.functions.score,null);assert.equal(result.overall,null);
  assert.throws(()=>assessSubject({id:'board-b'},null,value,binding),/其他型号/);
});
test('unseen dimensions stay unknown and do not inflate an average',()=>{
  const value=review();value.items[1]={id:'openings',score:null,visibleEvidence:[],limitations:['Back side absent']};
  const result=appearanceAssessment(value,binding);assert.equal(result.state,'incomplete');assert.equal(result.coverage,75);assert.equal(result.score,null);assert.equal(result.earned,56.25);
  value.items.pop();assert.throws(()=>validateAppearanceReview(value),/五个/);
});
test('current byte bindings are required and stale reviews cannot contribute',()=>{
  assert.equal(appearanceAssessment(review()).state,'unchecked');
  assert.equal(appearanceAssessment(review(),{...binding,assetSha256:h2}).score,null);
  assert.equal(appearanceAssessment(review(),{...binding,rendererSha256:h}).state,'stale');
});
test('invalid/forged/missing evidence and scores are rejected',()=>{
  for(const change of [r=>r.items[0].score=5,r=>r.items[0].score=.5,r=>r.items[0].score='4',r=>r.items[0].visibleEvidence=[],r=>r.items[1].id='silhouette',r=>r.bindings.assetSha256='not-a-hash',r=>r.bindings.references=[],r=>r.bindings.renders=[{id:'front',sha256:h}],r=>r.reviewer.kind='certified']){const value=review();change(value);assert.throws(()=>validateAppearanceReview(value));}
});
test('unknown inventory denominator and unproved outcomes remain unscored',()=>{
  const items=[{status:'verified',evidence:[proof]},{status:'partial',evidence:[proof]},{status:'missing',evidence:[proof]}];
  const draft=inventoryAssessment({complete:false,items},'items');assert.equal(draft.total,null);assert.equal(draft.score,null);assert.equal(draft.listed,3);assert.equal(draft.verified,1);
  const finished=inventoryAssessment({complete:true,items},'items');assert.equal(finished.score,50);
  assert.equal(inventoryAssessment({complete:true,items:[...items,{status:'unknown',evidence:[]}]},'items').score,null);
  assert.equal(inventoryAssessment({complete:true,items:[{status:'verified',evidence:['a claim']}]},'items').score,null);
  assert.equal(inventoryAssessment({complete:true,items:[]},'items').score,null);
});
test('a four-dimension index requires four known scores and preserves weighting',()=>{
  const inv={complete:true,items:[{status:'verified',evidence:[proof]}]},inventory={components:inv,functions:inv,firmware:{complete:true,items:[{status:'missing',evidence:[proof]}]}};
  assert.equal(assessSubject({id:'board-a'},inventory,review(),binding).overall,73.8);
  inventory.firmware.complete=false;assert.equal(assessSubject({id:'board-a'},inventory,review(),binding).overall,null);
});
test('asset identity changes when binary, texture or model bytes change',async()=>{
  const metadata={binary:'geometry.bin',parts:[{texture:{file:'paper.png'}}],derivedParts:[{texture:'side.png'}]},data=new Map([['model.json',JSON.stringify(metadata)],['geometry.bin','binary'],['paper.png','paper'],['side.png','side']]);
  const read=async url=>new TextEncoder().encode(data.get(url.pathname.split('/').at(-1))),hashBytes=b=>createHash('sha256').update(b).digest('hex'),url=new URL('https://test.invalid/subpath/assets/x/model.json');
  const original=await fingerprintAsset(url,{read,hashBytes});assert.equal(original.files.length,4);
  for(const name of ['geometry.bin','paper.png','model.json']){const old=data.get(name);data.set(name,old+' ');assert.notEqual((await fingerprintAsset(url,{read,hashBytes})).sha256,original.sha256);data.set(name,old);}
  data.set('model.json',JSON.stringify({binary:'../escape.bin'}));await assert.rejects(fingerprintAsset(url,{read,hashBytes}),/路径/);
});
test('renderer identity includes transitive local imports, not just its entrypoint',async()=>{
  const root=new URL('../web/platform/',import.meta.url),read=async url=>new Uint8Array(await readFile(url)),hashBytes=b=>createHash('sha256').update(b).digest('hex'),result=await fingerprintRenderer(root,{read,hashBytes});
  assert.ok(result.files.some(f=>f.file==='manufacturer-model.js'));assert.ok(result.files.some(f=>f.file==='vendor/three.module.min.js'));assert.ok(result.files.some(f=>f.file==='model-binary.js'));assert.ok(result.files.some(f=>f.file==='scene-view.js'));assert.ok(result.files.some(f=>f.file==='shell-appearance.js'));assert.ok(result.files.some(f=>f.file==='viewer-camera.js'));
});
test('renderer traverses versioned Pages imports and avoids duplicate files',async()=>{
  const texts=new Map([['manufacturer-model.js',"import {x} from './shared.js?v=receipt';"],['scene-view.js',"import {x} from './shared.js?v=receipt'; import {y} from './nested.mjs?v=receipt';"],['shared.js','export const x=1;'],['nested.mjs','export const y=2;']]),read=async url=>new TextEncoder().encode(texts.get(url.pathname.split('/').at(-1))),hashBytes=b=>createHash('sha256').update(b).digest('hex');
  const result=await fingerprintRenderer(new URL('https://test.invalid/repo/platform/'),{read,hashBytes});assert.equal(result.files.length,4);assert.ok(result.files.some(f=>f.file==='nested.mjs'));assert.equal(new Set(result.files.map(f=>f.file)).size,result.files.length);
});
test('whole directory audit retains every catalog object without inferring scores',async()=>{
  const audit=JSON.parse(await readFile(new URL('../web/platform/catalog/adaptation-audit.json',import.meta.url))),products=JSON.parse(await readFile(new URL('../web/platform/catalog/products.json',import.meta.url))).items,accessories=JSON.parse(await readFile(new URL('../web/platform/catalog/accessories.json',import.meta.url))).items;
  assert.deepEqual(new Set(audit.subjects.map(s=>s.id)),new Set([...products,...accessories].map(s=>s.id)));
  assert.equal(audit.counts.controllers,products.filter(isPickerProduct).length);assert.equal(audit.counts.internalProducts,products.filter(p=>!isPickerProduct(p)).length);assert.equal(audit.subjects.find(s=>s.id==='m5stack-u120').kind,'internal-product');
  for(const subject of audit.subjects){const result=assessSubject(subject,subject.inventory,null);assert.equal(result.overall,null);assert.equal(result.appearance.score,null);}
  const atoms3=audit.subjects.find(s=>s.id==='m5stack-c123'),result=assessSubject(atoms3,atoms3.inventory,null);assert.equal(result.functions.verified,1);assert.equal(result.firmware.verified,3);assert.equal(result.firmware.score,null);
  const template=reviewTemplate(atoms3,audit.renderer.sha256);assert.equal(template.items.length,5);assert.ok(template.items.every(x=>x.score===null));assert.equal(template.verdict,'draft');
});
