import {readFile,writeFile} from 'node:fs/promises';
import * as T from '../../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../../web/platform/manufacturer-model.js';
const platform=new URL('../../web/platform/',import.meta.url),originalFetch=globalThis.fetch,originalLoad=T.TextureLoader.prototype.loadAsync;let model;
try{
 globalThis.fetch=async u=>new Response(await readFile(new URL(new URL(u).pathname.split('/platform/')[1],platform)));
 T.TextureLoader.prototype.loadAsync=async()=>new T.Texture();
 model=createManufacturerModel({id:'m5stack-chain-env-u234',model:{url:'./assets/m5stack-chain-env-u234/model.json'}},null);await model.ready;model.group.updateMatrixWorld(true);
 const direction=new T.Vector3(35,45,-92).normalize(),rows=[];
 for(const x of[-2.5,0,2.5])for(const y of[7.8,8.3,8.8]){
  const origin=new T.Vector3(x,y,15.8).addScaledVector(direction,-200),ray=new T.Raycaster(origin,direction),hits=ray.intersectObject(model.group,true),a=hits.find(h=>h.object.name==='shell-upper-photo-surface'),physical=hits.filter(h=>h.object.name!=='shell-upper-photo-surface');
  rows.push({labelMm:[x,y,15.8],photoDistanceMm:a?.distance,nearestPhysical:physical.slice(0,4).map(h=>({name:h.object.name,distanceMm:h.distance,relativeToPhotoMm:a?h.distance-a.distance:null,pointMm:h.point.toArray()}))});
 }
 await writeFile(new URL('../../target/native-label-depth-bias/actual-view-ray-occlusion.json',import.meta.url),JSON.stringify({scope:'Actual original orthographic view direction; all native/derived geometry visible and unmodified; CPU rays do not model GPU depth quantization.',rows},null,2)+'\n');
}finally{model?.dispose();globalThis.fetch=originalFetch;T.TextureLoader.prototype.loadAsync=originalLoad;}
