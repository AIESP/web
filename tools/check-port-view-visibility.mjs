import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const [sourceArg,outputArg]=process.argv.slice(2);
if(!sourceArg||!outputArg)throw Error('Usage: node tools/check-port-view-visibility.mjs <source-repo> <output.json>');
const base=pathToFileURL(resolve(sourceArg,'web/platform')+'/'),out=resolve(outputArg);
const THREE=await import(new URL('vendor/three.module.min.js',base)),{createManufacturerModel}=await import(new URL('manufacturer-model.js',base)),{createAssemblyPreview,normalizeAssemblyPresentation}=await import(new URL('assembly-preview.js',base)),{planVisiblePortCamera,frameAssembly}=await import(new URL('viewer-camera.js',base)),{visibleRaycastMaterial}=await import(new URL('scene-interaction.js',base));
globalThis.fetch=async u=>{const v=new URL(u);v.search='';return new Response(await readFile(v));};
const masks=new Map();let textureSources={};
THREE.TextureLoader.prototype.loadAsync=async u=>{
 const url=new URL(u);url.search='';const path=fileURLToPath(url),bytes=await readFile(path),hash=createHash('sha256').update(bytes).digest('hex');textureSources[url.pathname.split('/assets/').at(-1)]=hash;
 if(!masks.has(hash)){
  if(url.pathname.endsWith('.svg'))masks.set(hash,null); // Browser-only SVG rasterization; conservatively opaque in this check.
  else{
  const decoded=spawnSync(process.env.PYTHON||'python3',['-c','import sys,struct;from PIL import Image;im=Image.open(sys.argv[1]);sys.stdout.buffer.write(struct.pack("<II",*im.size)+im.convert("RGBA").tobytes() if "A" in im.getbands() or "transparency" in im.info else b"")',path],{maxBuffer:64*1024*1024});
  if(decoded.status!==0)throw Error(`Texture alpha decode failed: ${decoded.stderr}`);
  const b=decoded.stdout;masks.set(hash,b.length?{width:b.readUInt32LE(0),height:b.readUInt32LE(4),data:new Uint8Array(b.subarray(8))}:null);
  }
 }
 const texture=new THREE.Texture();texture.image=masks.get(hash);return texture;
};
const catalog=[...JSON.parse(await readFile(new URL('catalog/products.json',base))).items,...JSON.parse(await readFile(new URL('catalog/accessories.json',base))).items.filter(a=>a.visual?.modelUrl).map(a=>({...a,model:{url:a.visual.modelUrl}}))],rows=[];
for(const product of catalog.filter(p=>p.interfaces?.some(i=>i.modelAnchorId))){
 textureSources={};const sourceMetadataSha256=createHash('sha256').update(await readFile(new URL(product.model.url,base))).digest('hex');
 const model=createManufacturerModel(product,null),preview=createAssemblyPreview();
 try{
  await model.ready;const root=new THREE.Group(),overlay=new THREE.Group();root.add(model.group,overlay);root.updateMatrixWorld(true);const ports=product.interfaces.filter(p=>p.modelAnchorId),presentation=normalizeAssemblyPresentation({graph:{devices:[],links:[]},ports:[{id:'device:host',host:true,ports:ports.map(p=>({id:p.id,connector:p.type,direction:'unknown'}))}]});
  for(const port of ports){root.quaternion.identity();root.updateMatrixWorld(true);const state=preview.update({parent:overlay,relativeTo:root,presentation,models:new Map([['device:host',{root:model.group,ready:true,connectors:model.connectors,bounds:new THREE.Box3().setFromObject(model.group)}]]),selected:{nodeId:'device:host',portId:port.id}}),p=state.ports[0],samples=p.focusSamples.length?p.focusSamples:[p.focusPosition],checks=[];
   for(const aspect of [.46,1,2.2])for(const fill of [.86,.92]){
    root.quaternion.identity();root.updateMatrixWorld(true);const result=planVisiblePortCamera(root,p.focusPosition,p.normal||p.focusDirection,{up:p.focusUp,front:p.focusFront,samples:p.focusSamples,target:p.focusTargetUuid?model.group.getObjectByProperty('uuid',p.focusTargetUuid):null,aspect,fill});root.quaternion.copy(result.orientation);root.updateMatrixWorld(true);const meshes=[];model.group.traverseVisible(o=>{if(o.isMesh&&!o.userData.pickIgnore&&!o.userData.framingIgnore&&[].concat(o.material||[]).some(m=>m.visible&&m.opacity>0))meshes.push(o);});
    const camera=new THREE.PerspectiveCamera(32,aspect,2,3000);frameAssembly(camera,root,{fill});let visible=0,inViewport=0;const blockers=[],outsideViewport=[];
    for(const sample of samples){const target=new THREE.Vector3(...sample).applyMatrix4(root.matrixWorld),ndc=target.clone().project(camera);if(Math.abs(ndc.x)<=1+1e-7&&Math.abs(ndc.y)<=1+1e-7&&ndc.z>=-1&&ndc.z<=1)inViewport++;else outsideViewport.push(ndc.toArray());const delta=target.clone().sub(camera.position),distance=delta.length(),ray=new THREE.Raycaster(camera.position,delta.normalize(),0,distance-.001),hit=ray.intersectObjects(meshes,false).find(visibleRaycastMaterial);let own=false;for(let node=hit?.object;node;node=node.parent)if(node.uuid===p.focusTargetUuid)own=true;if(!hit||own)visible++;else blockers.push({mesh:hit.object.name,remainingMm:distance-hit.distance});}
    checks.push({aspect,fill,framingZoom:1,plannerClear:result.clear,tested:result.tested,q:result.orientation.toArray(),visible,inViewport,total:samples.length,blockers,outsideViewport});
   }
   rows.push({id:product.id,port:port.id,sourceMetadataSha256,textureSources:{...textureSources},conservativeOpaqueTextures:Object.keys(textureSources).filter(p=>p.endsWith('.svg')),checks});
  }
 }finally{preview.dispose();model.dispose();}
}
await writeFile(out,JSON.stringify(rows,null,2)+'\n');const falseClear=rows.flatMap(r=>r.checks.filter(c=>c.plannerClear===true&&c.visible<c.total).map(c=>({id:r.id,port:r.port,...c}))),offscreen=rows.flatMap(r=>r.checks.filter(c=>c.inViewport<c.total).map(c=>({id:r.id,port:r.port,...c}))),blocked=rows.filter(r=>r.checks.some(c=>c.plannerClear===false));console.log(JSON.stringify({models:new Set(rows.map(r=>r.id)).size,ports:rows.length,viewports:rows.length*6,falseClear,offscreen,unresolvedPorts:blocked.map(r=>({id:r.id,port:r.port}))}));if(falseClear.length||offscreen.length)process.exitCode=1;
