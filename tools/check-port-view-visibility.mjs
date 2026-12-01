import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const [sourceArg,outputArg]=process.argv.slice(2);
if(!sourceArg||!outputArg)throw Error('Usage: node tools/check-port-view-visibility.mjs <source-repo> <output.json>');
const base=pathToFileURL(resolve(sourceArg,'web/platform')+'/'),out=resolve(outputArg);
const THREE=await import(new URL('vendor/three.module.min.js',base)),{createManufacturerModel}=await import(new URL('manufacturer-model.js',base)),{createAssemblyPreview,normalizeAssemblyPresentation}=await import(new URL('assembly-preview.js',base)),{planVisiblePortCamera,frameAssembly}=await import(new URL('viewer-camera.js',base));
globalThis.fetch=async u=>{const v=new URL(u);v.search='';return new Response(await readFile(v));};THREE.TextureLoader.prototype.loadAsync=async()=>new THREE.Texture();
const catalog=[...JSON.parse(await readFile(new URL('catalog/products.json',base))).items,...JSON.parse(await readFile(new URL('catalog/accessories.json',base))).items.filter(a=>a.visual?.modelUrl).map(a=>({...a,model:{url:a.visual.modelUrl}}))],rows=[];
for(const product of catalog.filter(p=>p.interfaces?.some(i=>i.modelAnchorId))){
 const sourceMetadataSha256=createHash('sha256').update(await readFile(new URL(product.model.url,base))).digest('hex');
 const model=createManufacturerModel(product,null),preview=createAssemblyPreview();
 try{
  await model.ready;const root=new THREE.Group(),overlay=new THREE.Group();root.add(model.group,overlay);root.updateMatrixWorld(true);const ports=product.interfaces.filter(p=>p.modelAnchorId),presentation=normalizeAssemblyPresentation({graph:{devices:[],links:[]},ports:[{id:'device:host',host:true,ports:ports.map(p=>({id:p.id,connector:p.type,direction:'unknown'}))}]});
  for(const port of ports){root.quaternion.identity();root.updateMatrixWorld(true);const state=preview.update({parent:overlay,relativeTo:root,presentation,models:new Map([['device:host',{root:model.group,ready:true,connectors:model.connectors,bounds:new THREE.Box3().setFromObject(model.group)}]]),selected:{nodeId:'device:host',portId:port.id}}),p=state.ports[0],samples=p.focusSamples.length?p.focusSamples:[p.focusPosition],checks=[];
   for(const aspect of [.46,1,2.2])for(const fill of [.86,.92]){
    root.quaternion.identity();root.updateMatrixWorld(true);const result=planVisiblePortCamera(root,p.focusPosition,p.normal||p.focusDirection,{up:p.focusUp,front:p.focusFront,samples:p.focusSamples,aspect,fill});root.quaternion.copy(result.orientation);root.updateMatrixWorld(true);const meshes=[];model.group.traverseVisible(o=>{if(o.isMesh&&!o.userData.pickIgnore&&!o.userData.framingIgnore&&[].concat(o.material||[]).some(m=>m.visible&&m.opacity>0))meshes.push(o);});
    const camera=new THREE.PerspectiveCamera(32,aspect,2,3000);frameAssembly(camera,root,{fill});let visible=0;const blockers=[];
    for(const sample of samples){const target=new THREE.Vector3(...sample).applyMatrix4(root.matrixWorld),delta=target.clone().sub(camera.position),distance=delta.length(),ray=new THREE.Raycaster(camera.position,delta.normalize(),0,distance-.3),hit=ray.intersectObjects(meshes,false)[0];if(!hit)visible++;else blockers.push({mesh:hit.object.name,remainingMm:distance-hit.distance});}
    checks.push({aspect,fill,plannerClear:result.clear,tested:result.tested,q:result.orientation.toArray(),visible,total:samples.length,blockers});
   }
   rows.push({id:product.id,port:port.id,sourceMetadataSha256,checks});
  }
 }finally{preview.dispose();model.dispose();}
}
await writeFile(out,JSON.stringify(rows,null,2)+'\n');const falseClear=rows.flatMap(r=>r.checks.filter(c=>c.plannerClear===true&&c.visible<c.total).map(c=>({id:r.id,port:r.port,...c}))),blocked=rows.filter(r=>r.checks.some(c=>c.plannerClear===false));console.log(JSON.stringify({models:new Set(rows.map(r=>r.id)).size,ports:rows.length,viewports:rows.length*6,falseClear,unresolvedPorts:blocked.map(r=>({id:r.id,port:r.port}))}));if(falseClear.length)process.exitCode=1;
