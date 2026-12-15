import * as THREE from '../../vendor/three.module.min.js';

const base=new URL('./assets/',import.meta.url);
function sceneAsset(value,relative=base) {
  const url=new URL(value,relative);
  if (url.origin!==base.origin || !url.pathname.startsWith(base.pathname) || url.search || url.hash) {
    throw new Error('Playground meshes and maps must come from their packaged local assets.');
  }
  return url;
}

function setMetricUV(geometry,tileM) {
  if (!Number.isFinite(tileM) || tileM<=0) return;
  if (geometry.userData.metricUVTileM===tileM) return;
  const positions=geometry.attributes.position, normals=geometry.attributes.normal, prior=geometry.attributes.uv;
  if (!positions || !normals || !prior) return;
  const uv=new Float32Array(positions.count*2);
  if (['CylinderGeometry','ConeGeometry'].includes(geometry.type)) {
    const {radiusTop=geometry.parameters.radius,radiusBottom=geometry.parameters.radius,height}=geometry.parameters;
    const width=2*Math.PI*Math.max(radiusTop,radiusBottom);
    for(let i=0;i<positions.count;i++) {
      uv[i*2]=prior.getX(i)*width/tileM;
      uv[i*2+1]=prior.getY(i)*height/tileM;
    }
  } else {
    for(let i=0;i<positions.count;i++) {
      const x=positions.getX(i),y=positions.getY(i),z=positions.getZ(i);
      const nx=Math.abs(normals.getX(i)),ny=Math.abs(normals.getY(i)),nz=Math.abs(normals.getZ(i));
      if (ny>=nx && ny>=nz) {uv[i*2]=x/tileM;uv[i*2+1]=-z/tileM;}
      else if (nx>=nz) {uv[i*2]=-z/tileM;uv[i*2+1]=y/tileM;}
      else {uv[i*2]=x/tileM;uv[i*2+1]=y/tileM;}
    }
  }
  geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));
  geometry.userData.metricUVTileM=tileM;
}

function resources(root,collector) {
  root.traverse(object=>{
    if (object.isInstancedMesh) collector.instances.add(object);
    if (object.geometry) collector.geometries.add(object.geometry);
    for (const material of [].concat(object.material??[])) {
      collector.materials.add(material);
      for (const map of Object.values(material)) if (map?.isTexture) collector.textures.add(map);
    }
  });
}

export function createPlaygroundAssets(root,signal) {
  const collector={instances:new Set(),geometries:new Set(),materials:new Set(),textures:new Set()},maps=new Map(),models=new Map();
  const collect=object=>resources(object,collector);
  async function downloaded(url) {
    const response=await fetch(url,{signal,credentials:'same-origin',redirect:'error'});
    if (!response.ok) throw new Error('Playground asset '+url.pathname.split('/').at(-1)+' returned HTTP '+response.status+'.');
    return response;
  }
  async function readTexture(url,srgb) {
    const response=await downloaded(url);
    let result;
    if (url.pathname.endsWith('.hdr')) {
      const {HDRLoader}=await import('./vendor/HDRLoader.js');
      const hdr=new HDRLoader().parse(await response.arrayBuffer());
      result=new THREE.DataTexture(hdr.data,hdr.width,hdr.height,THREE.RGBAFormat,hdr.type);
      result.colorSpace=THREE.LinearSRGBColorSpace;
      result.flipY=true;
      result.generateMipmaps=false;
      result.minFilter=result.magFilter=THREE.LinearFilter;
    } else {
      const bitmap=await createImageBitmap(await response.blob(),{imageOrientation:'flipY',colorSpaceConversion:'none',premultiplyAlpha:'none'});
      if (bitmap.width*bitmap.height>8_388_608) {bitmap.close();throw new Error('Playground map exceeds 8 megapixels.');}
      result=new THREE.Texture(bitmap);
      result.flipY=false;
      result.colorSpace=srgb?THREE.SRGBColorSpace:THREE.NoColorSpace;
      result.wrapS=result.wrapT=THREE.RepeatWrapping;
      result.anisotropy=8;
    }
    if (signal.aborted) {result.image?.close?.();result.dispose();signal.throwIfAborted();}
    result.needsUpdate=true;
    collector.textures.add(result);
    return result;
  }
  function texture(value,{srgb=true}={}) {
    const url=sceneAsset(value),key=url.href+' '+srgb;
    if (!maps.has(key)) maps.set(key,readTexture(url,srgb));
    return maps.get(key);
  }
  async function surface(mesh,{albedo,normal,arm,tileM,color='#ffffff',roughness=1,metalness=0,normalStrength=1}={}) {
    if (!mesh?.isMesh) return null;
    const [map,normalMap,channels]=await Promise.all([
      albedo&&texture(albedo),normal&&texture(normal,{srgb:false}),arm&&texture(arm,{srgb:false}),
    ]);
    signal.throwIfAborted();
    collect(mesh);
    if (mesh.geometry.userData.playgroundSharedGeometry &&
      mesh.geometry.userData.metricUVTileM!==undefined && mesh.geometry.userData.metricUVTileM!==tileM) {
      mesh.geometry=mesh.geometry.clone();
    }
    setMetricUV(mesh.geometry,tileM);
    mesh.material=new THREE.MeshStandardMaterial({
      color,roughness,metalness,map:map||null,normalMap:normalMap||null,
      roughnessMap:channels||null,aoMap:channels||null,metalnessMap:channels||null,
      normalScale:new THREE.Vector2(normalStrength,normalStrength),
    });
    mesh.receiveShadow=true;
    collector.materials.add(mesh.material);
    return mesh.material;
  }
  async function readModel(url) {
    const [{GLTFLoader},response]=await Promise.all([import('./vendor/GLTFLoader.js'),downloaded(url)]);
    const directory=new URL('./',url);
    const manager=new THREE.LoadingManager();
    manager.setURLModifier(name=>name.startsWith('blob:') || /^data:image\/(jpeg|png|webp);base64,/.test(name)
      ? name : sceneAsset(name,directory).href);
    const cancel=()=>manager.abort();
    signal.addEventListener('abort',cancel,{once:true});
    try {
      signal.throwIfAborted();
      const result=await new GLTFLoader(manager).parseAsync(await response.arrayBuffer(),directory.href);
      collect(result.scene);
      if (signal.aborted) {dispose();signal.throwIfAborted();}
      return result.scene;
    } finally {signal.removeEventListener('abort',cancel);}
  }
  async function model(value) {
    const url=sceneAsset(value);
    if (!models.has(url.href)) models.set(url.href,readModel(url));
    return (await models.get(url.href)).clone(true);
  }
  function dispose() {
    collect(root);
    // Instance matrices and colours belong to the batch, not its shared geometry.
    for (const mesh of collector.instances) mesh.dispose();
    for (const geometry of collector.geometries) geometry.dispose();
    for (const material of collector.materials) material.dispose();
    const images=new Set();
    for (const item of collector.textures) {
      item.dispose();
      if (item.image?.close) images.add(item.image);
    }
    for (const image of images) image.close();
    for (const values of Object.values(collector)) values.clear();
  }
  return {texture,surface,model,dispose};
}
