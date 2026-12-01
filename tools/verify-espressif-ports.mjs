import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import path from 'node:path';

import {pathToFileURL} from 'node:url';
const args=process.argv.slice(2),sourceRoot=args[0],evidence=args[1];
if(!sourceRoot||!evidence)throw Error('Usage: node tools/verify-espressif-ports.mjs <assembled-source-root> <evidence-dir>');
const THREE=await import(pathToFileURL(path.join(sourceRoot,'web/platform/vendor/three.module.min.js')));
const {createManufacturerModel}=await import(pathToFileURL(path.join(sourceRoot,'web/platform/manufacturer-model.js')));
const payload=path.resolve(evidence,'payload/assets/espressif-esp-mosaico/model.json');
const metadata=JSON.parse(await readFile(payload));
const product=JSON.parse(await readFile(path.join(sourceRoot,'web/platform/catalog/products.json'))).items.find(p=>p.id===metadata.id);
const originalFetch=globalThis.fetch,originalLoad=THREE.TextureLoader.prototype.loadAsync;
let model;const report={modelSha256:createHash('sha256').update(await readFile(payload)).digest('hex'),ports:[],screen:{},limitations:['Source depth/recess estimates are not manufacturing or mating acceptance.','Loaded the current integration renderer contract; each declared or connector-visual anchor is checked against its carrier.','No attached external module or USB plug was tested; electrical/protocol/runtime compatibility is unchanged.']};
try{
 globalThis.fetch=async url=>{const key=new URL(url,'http://localhost/platform/').pathname.split('/platform/')[1];return new Response(await readFile(key.startsWith('assets/espressif-esp-mosaico/')&&['model.json','geometry.bin'].includes(key.split('/').at(-1))?path.join(path.dirname(payload),key.split('/').at(-1)):path.join(sourceRoot,'web/platform',key)));};
 THREE.TextureLoader.prototype.loadAsync=async()=>new THREE.Texture();
 const texture=new THREE.Texture();model=createManufacturerModel(product,texture);await model.ready;
 assert.equal(model.group.userData.inspectionError,undefined);assert.equal(model.screen.material.map,texture);
 model.group.updateMatrixWorld(true);
 const partPositions=Object.fromEntries(Object.entries(model.parts).map(([id,p])=>[id,p.position.toArray()]));
 const sourceTargets={
  'usb-c':{world:[.001,-21.95,-1.6310275],normal:[0,-1,0],tangent:[1,0,0],carrier:'pcb-main'},
  'module-left':{world:[-21.95,.014,-2.0510275],normal:[-1,0,0],tangent:[0,1,0],carrier:'pcb-base'},
  'module-right':{world:[21.95,.014,-2.0510275],normal:[1,0,0],tangent:[0,1,0],carrier:'pcb-base'},
  'back-pads':{world:[0,-12,-5.48],normal:[0,0,-1],tangent:[-1,0,0],carrier:'pcb-base'}
 };
 const declarations=[...metadata.derivedParts.filter(p=>p.kind==='connector-visual').map(p=>({id:p.id,parentPart:p.id,positionMm:[0,0,0],normal:[0,0,1],tangent:[1,0,0],allowConnections:p.allowConnections})),...metadata.connectorAnchors];
 for(const a of declarations){
  const parent=model.parts[a.parentPart],t=sourceTargets[a.id];assert.ok(parent);assert.ok(model.group.getObjectByName(`connector:${a.id}:mouth`));
  const p=new THREE.Vector3(...a.positionMm),n=new THREE.Vector3(...a.normal),u=new THREE.Vector3(...a.tangent);
  assert.ok([...p.toArray(),...n.toArray(),...u.toArray()].every(Number.isFinite));assert.ok(Math.abs(n.length()-1)<1e-6&&Math.abs(u.length()-1)<1e-6&&Math.abs(n.dot(u))<1e-6);
  const world=parent.localToWorld(p.clone()),normal=n.clone().transformDirection(parent.matrixWorld),tangent=u.clone().transformDirection(parent.matrixWorld);
  assert.ok(world.distanceTo(new THREE.Vector3(...t.world))<1e-6);assert.ok(normal.distanceTo(new THREE.Vector3(...t.normal))<1e-6);assert.ok(tangent.distanceTo(new THREE.Vector3(...t.tangent))<1e-6);
  const carrier=model.parts[t.carrier],relative=carrier.worldToLocal(world.clone()),states=[];
  for(const progress of [0,.5,1,0]){
   model.group.userData.inspection.setProgress(progress);model.group.rotation.set(.37,-.61,.23);model.group.updateMatrixWorld(true);
   const worldPoint=parent.localToWorld(p.clone()),local=carrier.worldToLocal(worldPoint.clone());assert.ok(local.distanceTo(relative)<1e-6,`${a.id} carrier drift at ${progress}`);
   states.push({progress,positionMm:worldPoint.toArray(),normal:n.clone().transformDirection(parent.matrixWorld).toArray(),carrierRelativeMm:local.toArray()});
  }
  model.group.rotation.set(0,0,0);model.group.updateMatrixWorld(true);
  report.ports.push({id:a.id,parentPart:a.parentPart,carrier:t.carrier,worldMm:world.toArray(),normal:normal.toArray(),tangent:tangent.toArray(),orthogonalUnitFrame:true,rotationExpansionReset:states,allowConnections:a.allowConnections,mechanicalStatus:'draft; correct nominal CAD/photograph alignment, mating evidence incomplete'});
 }
 for(let i=0;i<20;i++){model.group.userData.inspection.setExpanded(true);model.group.userData.inspection.setExpanded(false);}
 for(const [id,p]of Object.entries(model.parts))assert.deepEqual(p.position.toArray(),partPositions[id]);
 model.group.updateMatrixWorld(true);
 const holeChecks=[];
 for(const [id,sign]of [['module-left',-1],['module-right',1]]){
  const socket=model.parts[id];assert.ok(socket.children.some(x=>x.name==='header-housing'));
  for(let row=0;row<2;row++)for(let col=0;col<10;col++){
   const local=new THREE.Vector3((col-4.5)*2.54,(row-.5)*2.54,0),mouth=socket.localToWorld(local.clone()),normal=new THREE.Vector3(0,0,1).transformDirection(socket.matrixWorld),ray=new THREE.Raycaster(mouth.clone().addScaledVector(normal,10),normal.clone().negate());
   const shellHits=ray.intersectObject(model.parts.shell),nearShell=shellHits.filter(x=>x.distance<10.5);assert.equal(nearShell.length,0,`${id} cell ${row},${col} shell obstruction`);
   const socketHit=ray.intersectObject(socket,true)[0];assert.equal(socketHit.object.name,'header-rear');assert.ok(socketHit.distance>13.9&&socketHit.distance<14.2);
   holeChecks.push({id,row,col,mouthMm:mouth.toArray(),nearestSocketHit:socketHit.object.name,insertionVisualDepthMm:socketHit.distance-10});
  }
 }
 report.sideHoleChecks=holeChecks;
 const usb=model.parts['usb-c'];assert.ok(usb.children.some(x=>x.name==='usb-c-sleeve'));assert.ok(usb.children.some(x=>x.name==='usb-c-tongue'));
 const shell=model.parts.shell,cover=model.parts['front-cover'],coverBounds=new THREE.Box3().setFromObject(cover),edgeSupport=[];
 for(const p of [[21.5,0],[-21.5,0],[0,21.5],[0,-21.5],[19.8,19.8],[-19.8,19.8],[19.8,-19.8],[-19.8,-19.8]]){
  const hits=new THREE.Raycaster(new THREE.Vector3(...p,40),new THREE.Vector3(0,0,-1)).intersectObject(shell);
  edgeSupport.push({xyMm:p,shellFrontZMm:hits[0]?.point.z??null,coverBottomZMm:coverBounds.min.z,gapMm:hits[0]?coverBounds.min.z-hits[0].point.z:null});
 }
 for(const p of [[0,0],[19.194,0],[-19.194,0],[0,19.194],[0,-19.194],[19.194,19.194],[-19.194,19.194],[19.194,-19.194],[-19.194,-19.194]]){
  const hit=new THREE.Raycaster(new THREE.Vector3(...p,40),new THREE.Vector3(0,0,-1)).intersectObjects(model.group.children,true)[0];assert.equal(hit.object,model.screen);
 }
 const coverBoundary=[];
 for(const p of metadata.parts.filter(x=>x.name==='front-cover')){
  const binary=await readFile(path.join(path.dirname(payload),'geometry.bin'));
  for(let i=0;i<p.vertexCount;i++){
   const at=p.byteOffset+i*24,x=binary.readFloatLE(at),y=binary.readFloatLE(at+4),z=binary.readFloatLE(at+8);
   if(z<5)continue;const hit=new THREE.Raycaster(new THREE.Vector3(x*.9999,y*.9999,40),new THREE.Vector3(0,0,-1)).intersectObject(shell)[0];
   if(hit)assert.ok(hit.point.z<=4.751,'Cover enters manufacturer rim at '+[x,y]);
   coverBoundary.push({xyMm:[x,y],shellFrontZMm:hit?.point.z??null});
  }
 }
 report.coverSampleCount=coverBoundary.length;
 report.screen={activeMm:metadata.presentation.screen.sizeMm,coverBoundsMm:[coverBounds.min.toArray(),coverBounds.max.toArray()],framebufferZMm:model.screen.position.z,renderOverlayAboveCoverMm:model.screen.position.z-coverBounds.max.z,activeEdgeBorderMm:(43.3-38.39)/2,edgeSupport,sourceDepthStatus:'Cover seated on CAD ledge; R5 corner and whole-product assembly remain unverified. Bottom-center has a source CAD opening; its function is unconfirmed and it is not a continuous support ledge.',framebufferVisibleAtNinePoints:true};
 assert.ok(report.screen.renderOverlayAboveCoverMm<=.02&&report.screen.renderOverlayAboveCoverMm>=0);
 for(const e of edgeSupport)if(e.gapMm!==null&&e.xyMm[1]!==-21.5)assert.ok(e.gapMm>=-.001&&e.gapMm<.002);
 const pos=model.parts.shell.geometry.getAttribute('position');for(let i=0;i<pos.array.length;i++)assert.ok(Number.isFinite(pos.array[i]));
 report.resetCycles=20;report.status='passed checks; calibration remains draft due to explicit source/mating gaps';
 await writeFile(path.resolve(evidence,'verification.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({status:report.status,ports:report.ports.length,sourceShellHoleRays:holeChecks.length,screen:report.screen}));
}finally{globalThis.fetch=originalFetch;THREE.TextureLoader.prototype.loadAsync=originalLoad;model?.dispose();model?.group.traverse(o=>{o.geometry?.dispose();for(const m of [].concat(o.material||[]))m.dispose();});}
