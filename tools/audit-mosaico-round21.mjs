// CPU-only observation of the supplied production loader. No renderer copy,
// firmware, sockets, DOM, GPU, image synthesis or MMIO is involved.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
const [rootArg,outArg]=process.argv.slice(2);
if(!rootArg||!outArg)throw Error('Usage: node tools/audit-mosaico-round21.mjs <read-only assembled source> <new result.json>');
const root=path.resolve(rootArg),platform=path.join(root,'web/platform'),out=path.resolve(outArg);
const sha=b=>createHash('sha256').update(b).digest('hex'),load=async p=>readFile(path.join(root,p));
const bindings={};
for(const p of ['web/platform/assets/espressif-esp-mosaico/model.json','web/platform/assets/espressif-esp-mosaico/geometry.bin','web/platform/knowledge/espressif-esp-mosaico.json','web/platform/catalog/products.json'])bindings[p]=sha(await load(p));
const seen=new Set();
async function bindImports(p){
 if(seen.has(p))return;seen.add(p);const bytes=await load(p);bindings[p]=sha(bytes);
 for(const m of bytes.toString().matchAll(/(?:from\s*|import\s*)['"]([^'"]+)['"]/g))if(m[1].startsWith('.'))await bindImports(path.posix.normalize(path.posix.join(path.posix.dirname(p),m[1])));
}
for(const p of ['manufacturer-model.js','display-contact.js','scene-interaction.js'])await bindImports('web/platform/'+p);
assert.equal(bindings['web/platform/assets/espressif-esp-mosaico/model.json'],'79318548614e8127c73f49632375a35df157e00f690e32ffd3af38a2d317b054');
assert.equal(bindings['web/platform/assets/espressif-esp-mosaico/geometry.bin'],'6e82682e18042a26051a9bef10ffa8f65fc4072fb91b3f27d1bda96aa4534338');
const THREE=await import(pathToFileURL(path.join(platform,'vendor/three.module.min.js')));
const {createManufacturerModel}=await import(pathToFileURL(path.join(platform,'manufacturer-model.js')));
const {displayContactHit}=await import(pathToFileURL(path.join(platform,'display-contact.js')));
const {pickVisibleSurface}=await import(pathToFileURL(path.join(platform,'scene-interaction.js')));
const metadata=JSON.parse(await load('web/platform/assets/espressif-esp-mosaico/model.json'));
const product=JSON.parse(await load('web/platform/catalog/products.json')).items.find(p=>p.id===metadata.id);
const oldFetch=globalThis.fetch,oldTextureLoad=THREE.TextureLoader.prototype.loadAsync;
const report={scope:'doc-consistency-repair; current-model observations, not new physical calibration',bindings,ports:[],headerCells:[],screen:{},states:[],limitations:['CPU-only: no new visual/browser, insertion, hardware or guest acceptance.','Source-dimension targets are independent; installed board Z and hidden mating remain UNKNOWN.','TextureLoader returns blank CPU Texture; no pixels/photo appearance are assessed.']};
let model;
const vec=a=>new THREE.Vector3(...a),near=(a,b,e=1e-6)=>assert.ok(a.distanceTo(b)<e,`${a.toArray()} differs from ${b.toArray()}`);
const bounds=p=>{const b=new THREE.Box3().setFromObject(p);return {min:b.min.toArray(),max:b.max.toArray(),size:b.getSize(new THREE.Vector3()).toArray()};};
try{
 globalThis.fetch=async url=>{
  const p=decodeURIComponent(new URL(url).pathname),mark='/web/platform/',at=p.lastIndexOf(mark);
  assert.ok(at>=0,'local platform fetch only');const rel=p.slice(at+mark.length),file=path.resolve(platform,rel);assert.ok(file.startsWith(platform+path.sep));
  const b=await readFile(file);bindings['web/platform/'+rel]=sha(b);return new Response(b);
 };
 THREE.TextureLoader.prototype.loadAsync=async()=>new THREE.Texture();
 const texture=new THREE.Texture();model=createManufacturerModel(product,texture);await model.ready;
 assert.equal(model.group.userData.inspectionError,undefined);assert.equal(model.screen.material.map,texture);model.group.updateMatrixWorld(true);
 const initial=Object.fromEntries(Object.entries(model.parts).map(([id,p])=>[id,p.position.toArray()]));
 // Targets below are nominal existing frames, not independent installed measurements.
 const targets={
  'usb-c':{p:[.001,-21.95,-1.6310275],n:[0,-1,0],u:[1,0,0],carrier:'pcb-main',source:'guide-v12 CoreBoard USB + original CAD USB aperture; recess estimated'},
  'module-left':{p:[-21.95,.014,-2.0510275],n:[-1,0,0],u:[0,1,0],carrier:'pcb-base',source:'guide-v12 H2 front-view left + original CAD 2x10 aperture grid'},
  'module-right':{p:[21.95,.014,-2.0510275],n:[1,0,0],u:[0,1,0],carrier:'pcb-base',source:'guide-v12 H1 front-view right + original CAD 2x10 aperture grid'},
  'back-pads':{p:[-.07048952842768053,-15.226617614210918,-5.48],n:[0,0,-1],u:[-1,0,0],carrier:'pcb-base',source:'base-back photo-registered seven-pad group; nominal board thickness/Z'}
 };
 const rows=[];
 for(const [id,t]of Object.entries(targets)){
  const a=model.group.getObjectByName(`connector:${id}:mouth`),c=model.parts[t.carrier];assert.ok(a&&c);
  const n=vec(a.userData.normal||[0,0,1]),u=vec(a.userData.tangent||[1,0,0]),w=a.getWorldPosition(new THREE.Vector3());
  near(w,vec(t.p));near(n.clone().transformDirection(a.matrixWorld),vec(t.n));near(u.clone().transformDirection(a.matrixWorld),vec(t.u));
  const v=new THREE.Vector3().crossVectors(n,u);assert.ok(Math.abs(n.dot(u))<1e-6&&Math.abs(v.length()-1)<1e-6);
  const relative=c.worldToLocal(w.clone()),localN=n.clone().transformDirection(a.matrixWorld).transformDirection(c.matrixWorld.clone().invert());
  const r={id,parentPart:a.parent.name,carrier:t.carrier,mouthMm:w.toArray(),normal:vec(t.n).toArray(),tangent:vec(t.u).toArray(),v:v.transformDirection(a.matrixWorld).toArray(),carrierLocalMm:relative.toArray(),sourceRelation:t.source,mechanicalStatus:'draft; unchanged installed datum/mating/pin1 unknown',allowConnections:model.connectors[id]?.allowConnections??false,maxCarrierDriftMm:0,maxNormalDrift:0};
  assert.equal(r.allowConnections,false);rows.push({a,c,n,u,relative,localN,r});report.ports.push(r);
 }
 for(const id of ['module-left','module-right'])for(let row=0;row<2;row++)for(let col=0;col<10;col++)report.headerCells.push({id,visualRow:row,visualCol:col,mouthMm:model.parts[id].localToWorld(vec([(col-4.5)*2.54,(row-.5)*2.54,0])).toArray(),notPhysicalPinNumber:true});
 const cg=bounds(model.parts['front-cover']),lcm=bounds(model.parts['display-lcm-body']);
 report.screen={cg,lcm,aaZMm:model.screen.position.z,aaSizeMm:metadata.presentation.screen.sizeMm,aaToCgFrontMm:cg.max[2]-model.screen.position.z,ocaNominalGapMm:cg.min[2]-lcm.max[2],straightBorderMm:(43.3-38.39)/2,rimRecessMm:metadata.parts.find(p=>p.name==='shell').boundsMm[1][2]-cg.max[2],support:[],contact:[]};
 for(let i=0;i<3;i++)assert.ok(Math.abs(cg.size[i]-[43.3,43.3,.7][i])<1e-6);
 assert.deepEqual(report.screen.aaSizeMm,[38.39,38.39]);assert.ok(Math.abs(lcm.size[0]-40.29)<.001&&Math.abs(lcm.size[1]-41.09)<.001&&Math.abs(lcm.size[2]-.8)<1e-6);
 assert.ok(Math.abs(report.screen.ocaNominalGapMm-.18)<1e-6);assert.equal(model.screen.position.z,4.59);
 for(const xy of [[21.5,0],[-21.5,0],[0,21.5],[0,-21.5],[19.8,19.8],[-19.8,19.8],[19.8,-19.8],[-19.8,-19.8]]){
  const hit=new THREE.Raycaster(vec([...xy,40]),vec([0,0,-1])).intersectObject(model.parts.shell)[0];
  const gap=hit?cg.min[2]-hit.point.z:null;report.screen.support.push({xyMm:xy,firstShellZMm:hit?.point.z??null,cgBottomGapMm:gap});
  if(xy[1]!==-21.5)assert.ok(gap!==null&&gap>=-.001&&gap<.002);else assert.ok(gap>3.5,'retain the real bottom-center CAD opening');
 }
 for(const [x,y,expectU,expectV]of [[0,0,.5,.5],[-14.39625,14.39625,.125,.125],[14.39625,-14.39625,.875,.875]]){
  const ray=new THREE.Raycaster(vec([x,y,40]),vec([0,0,-1])),hit=pickVisibleSurface(ray,model.group),contact=displayContactHit(hit,model.screen);
  assert.equal(hit.object,model.parts['front-cover']);assert.ok(contact&&Math.abs(contact.u-expectU)<1e-6&&Math.abs(contact.v-expectV)<1e-6);
  report.screen.contact.push({xyMm:[x,y],firstHit:hit.object.name,zMm:hit.point.z,hostUV:[contact.u,contact.v]});
 }
 const frontPoint=vec([0,0,cg.max[2]]),displayRelative=model.parts['front-cover'].localToWorld(frontPoint.clone()).sub(model.screen.getWorldPosition(new THREE.Vector3()));
 for(const progress of [0,.5,1,0]){
  model.group.userData.inspection.setProgress(progress);model.group.rotation.set(.37,-.61,.23);model.group.updateMatrixWorld(true);
  for(const {a,c,n,relative,localN,r}of rows){const p=c.worldToLocal(a.getWorldPosition(new THREE.Vector3())),nn=n.clone().transformDirection(a.matrixWorld).transformDirection(c.matrixWorld.clone().invert());r.maxCarrierDriftMm=Math.max(r.maxCarrierDriftMm,p.distanceTo(relative));r.maxNormalDrift=Math.max(r.maxNormalDrift,nn.distanceTo(localN));near(p,relative);near(nn,localN);}
  const inv=model.group.matrixWorld.clone().invert(),delta=model.parts['front-cover'].localToWorld(frontPoint.clone()).applyMatrix4(inv).sub(model.screen.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv));near(delta,displayRelative);
  report.states.push({progress,cgFrontPointMinusAAModelMm:delta.toArray()});
 }
 model.group.rotation.set(0,0,0);for(let i=0;i<20;i++){model.group.userData.inspection.setExpanded(true);model.group.userData.inspection.setExpanded(false);}
 for(const [id,p]of Object.entries(model.parts))assert.deepEqual(p.position.toArray(),initial[id]);
 report.exactResetCycles=20;report.declaredParts={nativeRecords:metadata.parts.length,derivedRecords:metadata.derivedParts.length,notBOMDenominator:true};
 report.status='CPU observations passed; documentation consistency only; product/ports remain partial';
 await writeFile(out,JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:report.status,ports:report.ports.length,resetCycles:report.exactResetCycles}));
}finally{
 globalThis.fetch=oldFetch;THREE.TextureLoader.prototype.loadAsync=oldTextureLoad;model?.dispose();model?.group.traverse(o=>{o.geometry?.dispose();for(const m of [].concat(o.material||[]))m.dispose();});
}
