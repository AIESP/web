import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const [sourceArg,outputArg,contextArg]=process.argv.slice(2);
if(!sourceArg||!outputArg||!contextArg)throw Error('Usage: node tools/check-k151-inspection-shell-occlusion.mjs <source-repo> <output.json> <context.json>');
const base=pathToFileURL(resolve(sourceArg,'web/platform')+'/'),out=resolve(outputArg);
const THREE=await import(new URL('vendor/three.module.min.js',base)),{createManufacturerModel}=await import(new URL('manufacturer-model.js',base)),{createAssemblyPreview,normalizeAssemblyPresentation}=await import(new URL('assembly-preview.js',base)),{planVisiblePortCamera,frameAssembly,portViewSamples}=await import(new URL('viewer-camera.js',base)),{visibleRaycastMaterial}=await import(new URL('scene-interaction.js',base));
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

const product=JSON.parse(await readFile(new URL('catalog/products.json',base))).items.find(p=>p.id==='m5stack-k151');
const model=createManufacturerModel(product,null);await model.ready;

const contextPath=resolve(contextArg),context=JSON.parse(await readFile(contextPath));
const frameSnapshot=context.framingSnapshot,detail={viewer:{orientation:context.initialOrientation}};
const orbit=new THREE.Group(),root=new THREE.Group();orbit.add(root);root.add(model.group);
const proxyData=frameSnapshot.meshes.find(m=>m.framingProxy),proxyGeometry=new THREE.BoxGeometry(1,1,1);proxyGeometry.boundingBox=new THREE.Box3(new THREE.Vector3(...proxyData.localBBox.min),new THREE.Vector3(...proxyData.localBBox.max));proxyGeometry.computeBoundingBox=()=>{};
const proxy=new THREE.Mesh(proxyGeometry,new THREE.MeshBasicMaterial({transparent:true,opacity:0}));proxy.name='assembly-preview-framing';proxy.matrixAutoUpdate=false;proxy.matrix.fromArray(proxyData.matrixRoot);
const initialQ=new THREE.Quaternion(...detail.viewer.orientation),anchor=model.group.getObjectByName('connector:grove-b:mouth'),target=anchor.parent;
const aspect=1048/669,fill=.86,cam=new THREE.PerspectiveCamera(32,aspect,2,3000),up=new THREE.Vector3(0,1,0);
const meshes=[];function refreshMeshes(){meshes.length=0;model.group.traverseVisible(o=>{if(o.isMesh&&o.geometry&&!o.userData.pickIgnore&&!o.userData.framingIgnore&&[].concat(o.material||[]).some(m=>m.visible&&m.opacity>0))meshes.push(o);});}
function own(o){for(let n=o;n;n=n.parent)if(n===target)return true;return false;}
function evaluate(q,samples){orbit.quaternion.copy(q);orbit.updateMatrixWorld(true);frameAssembly(cam,root,{fill,zoom:1});const rows=samples.map((p,index)=>{const wp=new THREE.Vector3(...p).applyMatrix4(root.matrixWorld),ndc=wp.clone().project(cam),delta=wp.clone().sub(cam.position),distance=delta.length(),ray=new THREE.Raycaster(cam.position,delta.normalize(),0,distance-.001),hit=ray.intersectObjects(meshes,false).find(visibleRaycastMaterial);return{index,rootMm:p,ndc:ndc.toArray(),inViewport:Math.abs(ndc.x)<=1+1e-7&&Math.abs(ndc.y)<=1+1e-7&&ndc.z>=-1&&ndc.z<=1,clear:!hit||own(hit.object),hit:hit&&!own(hit.object)?{name:hit.object.name,remainingMm:distance-hit.distance,pointWorld:hit.point.toArray(),targetNative:wp.clone().applyMatrix4(hit.object.matrixWorld.clone().invert()).toArray()}:null};});return{orientation:q.toArray(),eye:cam.position.toArray(),projection:cam.projectionMatrix.toArray(),visible:rows.filter(r=>r.clear).length,inViewport:rows.filter(r=>r.inViewport).length,total:rows.length,rows};}
function orientation(direction){const right=new THREE.Vector3().crossVectors(up,direction).normalize(),cameraUp=new THREE.Vector3().crossVectors(direction,right).normalize();return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right,cameraUp,direction).transpose()).normalize();}
const results=[];
for(const progress of [0,.5,1]){
 model.group.userData.inspection.setProgress(progress);refreshMeshes();
 for(const withProxy of [false,true]){
  if(withProxy)root.add(proxy);else proxy.removeFromParent();orbit.quaternion.copy(initialQ);orbit.updateMatrixWorld(true);
  const samples=portViewSamples(anchor,root),pos=anchor.getWorldPosition(new THREE.Vector3()).applyMatrix4(root.matrixWorld.clone().invert()).toArray(),normal=[0,1,0];
  const planner=planVisiblePortCamera(root,pos,normal,{up:[0,1,0],front:[0,0,1],samples,target,aspect,fov:32,near:2,zoom:1,fill,frameRoot:root});
  const evaluated=evaluate(planner.orientation,samples),initial=evaluate(initialQ,samples),item={progress,framing:withProxy?'model+captured-B50-loose-link-proxy':'model-only',proxyValidForActualOrdinaryState:progress===.5&&withProxy,samples,position:pos,planner:{clear:planner.clear,tested:planner.tested,orientation:planner.orientation.toArray()},evaluated,initial};
  item.inspectionBodies=['shell-main','pcb-power','grove-b','connector:grove-b:mouth'].map(name=>{const object=model.group.getObjectByName(name);return{name,parent:object?.parent?.name,matrixRoot:object?root.matrixWorld.clone().invert().multiply(object.matrixWorld).toArray():null};});
  console.log(JSON.stringify({progress,withProxy,planner:item.planner,visible:evaluated.visible,eye:evaluated.eye}));
  if(progress===.5&&withProxy){
   const shell=model.group.getObjectByName('shell-main'),probe=new THREE.Mesh(shell.geometry,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));probe.matrixAutoUpdate=false;probe.matrix.copy(shell.matrixWorld);probe.updateMatrixWorld(true);
   item.shellContainmentDiagnostic={method:'Independent scratch DoubleSide raycast of unchanged native shell geometry; count deduplicated forward crossings, not renderer visibility or altered source material.',samples:samples.map((p,index)=>{const world=new THREE.Vector3(...p).applyMatrix4(root.matrixWorld),native=world.clone().applyMatrix4(shell.matrixWorld.clone().invert()),rays=[];for(const dir of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1],[1,1,1],[-1,1,1],[1,-1,1],[1,1,-1]]){const direction=new THREE.Vector3(...dir).normalize().transformDirection(shell.matrixWorld),hits=new THREE.Raycaster(world,direction,.000001,10000).intersectObject(probe,false),unique=hits.filter((h,i)=>i===0||Math.abs(h.distance-hits[i-1].distance)>1e-5);rays.push({directionNative:dir,crossings:unique.length,odd:unique.length%2===1,nearestMm:unique[0]?.distance??null});}const attr=shell.geometry.getAttribute('position'),idx=shell.geometry.index,count=idx?idx.count:attr.count,triangle=new THREE.Triangle(),closest=new THREE.Vector3();let minSq=Infinity;for(let i=0;i<count;i+=3){triangle.a.fromBufferAttribute(attr,idx?idx.getX(i):i);triangle.b.fromBufferAttribute(attr,idx?idx.getX(i+1):i+1);triangle.c.fromBufferAttribute(attr,idx?idx.getX(i+2):i+2);triangle.closestPointToPoint(native,closest);minSq=Math.min(minSq,native.distanceToSquared(closest));}return{index,nativeMm:native.toArray(),nearestTriangleSurfaceMm:Math.sqrt(minSq),oddDirections:rays.filter(r=>r.odd).length,totalDirections:rays.length,rays};})};probe.material.dispose();
   const candidates=[];let found=null,best=null;
   // Full outward hemisphere except <=.15 dot and the singular exact pole; fixed up gives positive horizon.
   for(const elevationDeg of [89.5,88,85,80,75,70,65,60,55,50,45,40,35,30,25,20,15,10]){
    for(let azimuthDeg=0;azimuthDeg<360;azimuthDeg+=10){
     const e=THREE.MathUtils.degToRad(elevationDeg),a=THREE.MathUtils.degToRad(azimuthDeg),direction=new THREE.Vector3(Math.cos(e)*Math.sin(a),Math.sin(e),Math.cos(e)*Math.cos(a));
     if(direction.dot(up)<=.15)continue;const q=orientation(direction),v=evaluate(q,samples),summary={elevationDeg,azimuthDeg,direction:direction.toArray(),visible:v.visible,inViewport:v.inViewport,blockedIndexes:v.rows.filter(r=>!r.clear).map(r=>r.index)};candidates.push(summary);
     if(!best||v.visible>best.visible)best={...summary,...v};
     if(v.visible===samples.length&&v.inViewport===samples.length&&!found)found={...summary,...v};
    }
    if(found)break;
   }
   item.enumeration={bounds:{elevationDeg:[10,89.5],azimuthStepDeg:10,requireDotNormalGreaterThan:.15,earlyStopAfterFirstSuccessfulElevationRing:true},tested:candidates.length,candidates,firstVisible:found,best};console.log('enumeration',candidates.length,found?JSON.stringify({elevation:found.elevationDeg,azimuth:found.azimuthDeg,q:found.orientation}):'none');
  }
  results.push(item);
 }
}
const codeNames=['viewer-camera.js','scene-view.js','model-inspection.js','manufacturer-model.js','assembly-preview.js','scene-interaction.js','model-port-anchors.js','geometry-transport.js','model-binary.js','vendor/three.module.min.js','catalog/products.json','assets/m5stack-k151/model.json','assets/m5stack-k151/model-plan.json','assets/m5stack-k151/geometry.bin'];
const sources={};for(const name of codeNames){const b=await readFile(new URL(name,base));sources[name]={sha256:createHash('sha256').update(b).digest('hex'),bytes:b.length};}
const inputs={};for(const p of [contextPath]){const b=await readFile(p);inputs['caller-supplied-framing-context']={sha256:createHash('sha256').update(b).digest('hex'),bytes:b.length};}
await writeFile(out,JSON.stringify({createdAt:new Date().toISOString(),method:'actual production loader, inspection, planner and finite frameAssembly; unchanged opaque model; Node-only diagnostic, no GPU or guest execution',viewport:[1048,669],sources,inputs,textureSources,limitations:['Captured loose-link framing proxy is exact only for B50; 0/1 proxy runs are context controls, not ordinary UI replays.','SVG and unavailable generated canvas alpha conservatively opaque.','Finite grid finds a witness or bounds failure; no continuous impossibility claim.'],results},null,2)+'\n');model.dispose();
