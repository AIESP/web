// Actual Three assembly, exact contact identity and wrong-port/instance negatives.
// Texture decoding is stubbed: no browser/WebGL/photo-fit/hardware acceptance.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
const ids=['m5stack-base26-proto-k026b','m5stack-module-rs232f-m130'];
const platform=new URL('../web/platform/',import.meta.url),hash=b=>createHash('sha256').update(b).digest('hex');
const saved={fetch:globalThis.fetch,document:globalThis.document,texture:THREE.TextureLoader.prototype.loadAsync};
const utc=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(v)&&Number.isFinite(Date.parse(v));
const validatorText=await readFile(new URL('./platform-knowledge-test.mjs',import.meta.url),'utf8'),validatorBody=validatorText.slice(validatorText.indexOf('export function validateKnowledge'),validatorText.indexOf('\nconst index =')).replace('export ',''),validateKnowledge=new Function('assert','utc',validatorBody+';return validateKnowledge;')(assert,utc);
function meshList(group){const out=[];group.traverse(o=>{if(o.isMesh)out.push(o);});return out;}
function firstHit(meshes,point,normal){return new THREE.Raycaster(new THREE.Vector3(...point).addScaledVector(new THREE.Vector3(...normal),100),new THREE.Vector3(...normal).negate()).intersectObjects(meshes,false)[0]?.object;}
function checkTarget(hit,target,scope){assert.ok(hit===target,`${scope}: nearest object${hit?.name} differs from target${target?.name}`);}
function ancestry(object,parent){for(let p=object;p;p=p.parent)if(p===parent)return true;return false;}
try{
 globalThis.fetch=async url=>new Response(await readFile(new URL(url)));
 globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},fillText(){}})})};
 THREE.TextureLoader.prototype.loadAsync=async()=>new THREE.Texture();
 for(const id of ids){
  const base=new URL(`assets/${id}/`,platform),raw=await readFile(new URL('model.json',base)),meta=JSON.parse(raw),plan=JSON.parse(await readFile(new URL('model-plan.json',base))),model=createManufacturerModel({id,model:{url:`./assets/${id}/model.json`}},null);
  try{
   for(const[file,expected]of Object.entries(meta.artifacts))assert.equal(hash(await readFile(new URL(file,base))),expected,`${id}/${file}`);
   await model.ready;assert.equal(model.group.userData.inspectionError,undefined);assert.equal(model.buttons.length,0);assert.equal(Object.keys(model.connectors).length,0);assert.equal(meta.presentation.buttons,undefined);assert.equal(meta.presentation.screen,undefined);
   for(const p of [...meta.parts,...meta.derivedParts])for(const key of ['controlId','encoderId','ledIndex'])assert.equal(p[key],undefined);
   for(const p of meta.parts)assert.equal(model.group.userData.shellMeshes.includes(model.parts[p.name]),p.role==='shell','Only actual case shell is recolored');
   for(const p of meta.derivedParts.filter(p=>p.kind==='label'))assert.ok(!model.group.userData.shellMeshes.includes(model.parts[p.id]));
   model.group.updateMatrixWorld(true);const sceneMeshes=meshList(model.group),center=o=>new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()).toArray();
   const markerSupport=[];
   for(const marker of meta.derivedParts.filter(p=>p.kind==='label'&&p.id.startsWith('pcb-unknown'))){
    const support=model.parts[marker.id.includes('touch')?'pcb-touch':'pcb-main'],object=model.parts[marker.id];assert.ok(support&&object);const rot=new THREE.Euler(...marker.geometry.rotation),normal=new THREE.Vector3(0,0,1).applyEuler(rot),[w,h]=marker.geometry.sizeMm;
    for(const x of[-w/2,0,w/2])for(const y of[-h/2,0,h/2]){const point=new THREE.Vector3(x,y,0).applyEuler(rot).add(new THREE.Vector3(...marker.geometry.centerMm));assert.ok(new THREE.Raycaster(point.addScaledVector(normal,4),normal.clone().negate()).intersectObject(support,true).length,marker.id+' actual center/corners support');}
    markerSupport.push(marker.id);
   }
   assert.equal(markerSupport.length,id.endsWith('a180')?2:1);
   let grove=0,other=0;const allPins=[];
   for(const socket of meta.derivedParts.filter(p=>p.kind==='connector-visual')){
    assert.equal(socket.allowConnections,false);const group=model.parts[socket.id],anchor=meta.connectorAnchors.find(p=>p.id===socket.id),normal=new THREE.Vector3(0,0,1).applyEuler(new THREE.Euler(...socket.geometry.rotation)).toArray();assert.ok(new THREE.Vector3(...normal).distanceTo(new THREE.Vector3(...anchor.outwardNormal))<1e-6);assert.equal(anchor.allowConnections,false);
    const pins=meshList(group).filter(o=>/^socket-pin-/.test(o.name));assert.equal(pins.length,4);
    for(const pin of pins){assert.ok(ancestry(pin,group));checkTarget(firstHit(sceneMeshes,center(pin),normal),pin,id+'/'+socket.id);allPins.push({pin,group,normal});grove++;}
   }
   for(let row=0;row<15;row++)for(let col=0;col<2;col++){
    const pin=model.parts[`mbus-male-pin-${row}-${col}`];assert.ok(pin);const normal=id.endsWith('a180')?[0,-1,0]:[0,0,1];checkTarget(firstHit(sceneMeshes,center(pin),normal),pin,'M-BUS male');other++;
    if(id.endsWith('m130')){const female=model.parts[`mbus-female-contact-${row}-${col}`];assert.ok(female);checkTarget(firstHit(sceneMeshes,center(female),[0,0,-1]),female,'M-BUS female');other++;}
   }
   for(const probe of plan.contactProbes||[]){const pin=model.parts[probe.part];assert.ok(pin,probe.part);checkTarget(firstHit(sceneMeshes,probe.pointMm,probe.normal),pin,probe.id);allPins.push({pin,group:pin,normal:probe.normal,point:probe.pointMm});other++;}
   if(id.endsWith('k026b'))for(let i=0;i<20;i++){const pin=model.parts['resource-20p-pin-'+i];checkTarget(firstHit(sceneMeshes,center(pin),[0,0,1]),pin,'Included20P');other++;}
   const cavities=[];
   if(id.endsWith('m130'))for(let row=0;row<2;row++)for(let col=0;col<(row===0?5:4);col++){const x=(col-((row===0?5:4)-1)/2)*2.77,z=6.8+(row===0?-1.42:1.42),hits=new THREE.Raycaster(new THREE.Vector3(x,-34.801,z),new THREE.Vector3(0,1,0)).intersectObjects(sceneMeshes,false);assert.ok(!hits.length||hits[0].distance>2.55,'Female center must be a deep socket void, not a cap/malepeg');cavities.push({row,col,nearestDepthMm:hits[0]?.distance??null});}

   const negatives=[];
   if(allPins.filter(p=>/^socket-pin-/.test(p.pin.name)).length>=8){const a=allPins.find(p=>/^socket-pin-/.test(p.pin.name)),b=allPins.find(p=>p.group!==a.group&&p.pin.name===a.pin.name);assert.ok(b);const hit=firstHit(sceneMeshes,center(a.pin),a.normal);assert.equal(hit.name,b.pin.name,'Generic name-only test would incorrectly pass');assert.throws(()=>checkTarget(hit,b.pin,'wrong-port expected target'),/differs/);assert.equal(ancestry(hit,b.group),false);negatives.push('same-name contact in other port rejected by exact object and target ancestor');}
   // A separate full actual model clone is an independent instance despite identical part names.
   const source=allPins[0]??{pin:model.parts['mbus-male-pin-0-0'],normal:id.endsWith('a180')?[0,-1,0]:[0,0,1]};const foreign=model.group.clone(true);foreign.name=id+'-independent-negative-instance';foreign.position.addScaledVector(new THREE.Vector3(...source.normal),.2);foreign.updateMatrixWorld(true);const foreignMeshes=meshList(foreign),wrongHit=firstHit([...sceneMeshes,...foreignMeshes],source.point??center(source.pin),source.normal);assert.ok(wrongHit&&ancestry(wrongHit,foreign));assert.equal(wrongHit.name,source.pin.name,'Name-only or socket-pin regex would incorrectly accept other instance');assert.throws(()=>checkTarget(wrongHit,source.pin,'wrong-instance expected target'),/differs/);negatives.push('same-name contact in translated independent full instance rejected');
   const box=new THREE.Box3().setFromObject(model.group),size=box.getSize(new THREE.Vector3()).toArray(),target=[meta.dimensions.width,meta.dimensions.height,meta.dimensions.depth],tolerances=[.005,.005,.005];for(let a=0;a<3;a++)assert.ok(Math.abs(size[a]-target[a])<=tolerances[a]+1e-6,`${id} complete axis${a} ${size[a]} versus${target[a]}`);
   const subassemblies=[];
   for(const check of plan.subassemblyChecks){const bodyBox=new THREE.Box3();for(const mesh of sceneMeshes){let resource=false;for(let p=mesh;p;p=p.parent)if(p.name?.startsWith(check.excludePrefix))resource=true;if(!resource)bodyBox.union(new THREE.Box3().setFromObject(mesh));}const bodySize=bodyBox.getSize(new THREE.Vector3()).toArray();for(let axis=0;axis<3;axis++)assert.ok(Math.abs(bodySize[axis]-check.targetMm[axis])<=check.axisTolerancesMm[axis],id+' independent main-body source bound '+JSON.stringify({bodySize,target:check.targetMm,axis}));subassemblies.push({id:check.id,sizeMm:bodySize,targetMm:check.targetMm,axisTolerancesMm:check.axisTolerancesMm});}
   const moving=new Set(meta.presentation.inspectionGroups.flatMap(g=>g.parts)),original=new Map(Object.entries(model.parts).filter(([,p])=>p).map(([name,p])=>[name,p.position.toArray()])),fixed=[...meta.parts.map(p=>p.name),...meta.derivedParts.map(p=>p.id)].filter(n=>!moving.has(n));
   for(const progress of[1,.5,0]){model.group.userData.inspection?.setProgress(progress);for(const name of fixed)assert.deepEqual(model.parts[name].position.toArray(),original.get(name),name+' electrical assembly rigid');}for(const[name,pos]of original)assert.deepEqual(model.parts[name].position.toArray(),pos,'Exact reset');
   if(meta.completeness){assert.equal(meta.completeness.status,'partial');assert.equal(meta.completeness.fullIncludedProductModeled,false);assert.ok(meta.omittedComponents.some(p=>p.kind==='functional-component'&&!p.excludedAsConsumable));assert.match(meta.limitations[0],/有限预览/);}
   const knownIds=new Set(meta.provenance.sources.map(s=>s.id));function refs(node){if(Array.isArray(node)){for(const x of node)refs(x);}else if(node&&typeof node==='object'){for(const[k,v]of Object.entries(node)){if(k==='sourceIds')for(const id of v)assert.ok(knownIds.has(id),'Dangling nested model source '+id);else if(k==='sourceId'&&v!==null)assert.ok(knownIds.has(v),'Dangling model source '+v);else refs(v);}}}refs(meta);refs(plan);
   let knowledge=null;try{const bytes=await readFile(new URL(`knowledge/${id}.json`,platform));const k=JSON.parse(bytes);validateKnowledge(k);knowledge={sha256:hash(bytes),nodeValidatorSourceSha256:hash(Buffer.from(validatorText))};}catch(e){if(!process.argv.includes('--allow-no-knowledge'))throw e;}
   const record={schemaVersion:'1',id,checkedAt:new Date().toISOString().replace(/\.\d{3}Z$/,'Z'),modelSha256:hash(raw),geometrySha256:meta.artifacts['geometry.bin'],planSha256:hash(await readFile(new URL('model-plan.json',base))),completeBoundsMm:{min:box.min.toArray(),max:box.max.toArray(),size},targetMm:target,axisTolerancesMm:tolerances,markerSupport,cavityContactRays:{grove,other,total:grove+other},femaleDeepCavities:cavities,subassemblies,wrongTargetNegatives:negatives,knowledge,status:'actual-Three-geometry-contract-passed',method:'Actual createManufacturerModel + Three Object3D geometry; source per-port ancestry/exact first-hit identity, complete derived bounds, reset. Texture decoding stubbed. No browser/GPU/photo-fit/guest/hardware verification.'};
   if(process.argv.includes('--write')){const dir=new URL(`../docs/platform/evidence/${id}/`,import.meta.url);await mkdir(dir,{recursive:true});await writeFile(new URL('assembly-check.json',dir),JSON.stringify(record,null,2)+'\n');}
   console.log(JSON.stringify({id,sizeMm:size,pins:grove+other,markers:markerSupport.length,negatives:negatives.length,status:'passed'}));
  }finally{model.dispose();}
 }
}finally{globalThis.fetch=saved.fetch;globalThis.document=saved.document;THREE.TextureLoader.prototype.loadAsync=saved.texture;}
