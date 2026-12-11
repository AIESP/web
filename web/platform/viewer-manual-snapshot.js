import * as THREE from './vendor/three.module.min.js';

export const MANUAL_VISUAL_LIMITS=Object.freeze({triangles:2_000_000,nodes:20_000,jsonBytes:96*1024*1024,geometryBytes:48*1024*1024,texturePixels:2_000_000,textureEdge:2048,coverEdge:1920,coverBytes:12*1024*1024});
export const MANUAL_COMPACT_VISUAL_LIMITS=Object.freeze({...MANUAL_VISUAL_LIMITS,nodes:4096,vertices:2_000_000,jsonBytes:72*1024*1024});
const LITTLE_ENDIAN=new Uint8Array(new Uint16Array([1]).buffer)[0]===1;
const ATTRIBUTES=['position','normal','uv','uv1','uv2','color','tangent'];
const MAPS=['map','alphaMap','aoMap','bumpMap','normalMap','roughnessMap','metalnessMap','emissiveMap','lightMap','clearcoatMap','clearcoatNormalMap','clearcoatRoughnessMap','transmissionMap','thicknessMap','specularIntensityMap','specularColorMap','sheenColorMap','sheenRoughnessMap','iridescenceMap','iridescenceThicknessMap'];
const MATERIALS={MeshStandardMaterial:THREE.MeshStandardMaterial,MeshPhysicalMaterial:THREE.MeshPhysicalMaterial,MeshBasicMaterial:THREE.MeshBasicMaterial,MeshPhongMaterial:THREE.MeshPhongMaterial,MeshLambertMaterial:THREE.MeshLambertMaterial};
const NUMBERS=['opacity','alphaTest','roughness','metalness','emissiveIntensity','reflectivity','refractionRatio','shininess','bumpScale','aoMapIntensity','lightMapIntensity','normalMapType','clearcoat','clearcoatRoughness','ior','transmission','thickness','attenuationDistance','specularIntensity','sheen','sheenRoughness','iridescence','iridescenceIOR','anisotropy','anisotropyRotation','dispersion','side','shadowSide','polygonOffsetFactor','polygonOffsetUnits'];
const FLAGS=['transparent','vertexColors','flatShading','wireframe','depthTest','depthWrite','colorWrite','toneMapped','premultipliedAlpha','alphaToCoverage','alphaHash','polygonOffset'];
const bounded=value=>Number.isFinite(value)&&Math.abs(value)<=1e12;
const renderable=material=>material&&material.visible!==false&&(material.opacity===undefined||material.opacity>0);
const text=value=>typeof value==='string'?value.replace(/[\u0000-\u001f\u007f]/g,'').slice(0,160):'';
const arrayValue=(attribute,index,component)=>attribute.getComponent?attribute.getComponent(index,component):attribute[['getX','getY','getZ','getW'][component]](index);

class SnapshotLimit extends Error {}

// Wire format: attributes {itemSize,type,count,normalized:false,arrayBase64},
// index {type,count,arrayBase64}. Bytes are always little-endian. Only the
// temporary export geometry is read; no decimal arrays are allocated first.
function encodedAttribute(attribute,index=false) {
  const array=attribute.array;
  let bytes=new Uint8Array(array.buffer,array.byteOffset,array.byteLength);
  if(!LITTLE_ENDIAN&&array.BYTES_PER_ELEMENT>1){
    bytes=bytes.slice();
    for(let offset=0;offset<bytes.length;offset+=array.BYTES_PER_ELEMENT)bytes.subarray(offset,offset+array.BYTES_PER_ELEMENT).reverse();
  }
  let arrayBase64;
  if(typeof bytes.toBase64==='function')arrayBase64=bytes.toBase64();
  else{
    const chunks=[];
    // A multiple of three keeps padding confined to the last base64 chunk.
    for(let offset=0;offset<bytes.length;offset+=24576)chunks.push(btoa(String.fromCharCode(...bytes.subarray(offset,offset+24576))));
    arrayBase64=chunks.join('');
  }
  return index?{type:array.constructor.name,count:attribute.count,arrayBase64}:
    {itemSize:attribute.itemSize,type:array.constructor.name,count:attribute.count,normalized:false,arrayBase64};
}

/**
 * A read-only, renderer-independent assembly export for a standalone manual.
 * The caller renders the cover synchronously beforehand, with datum/helpers
 * hidden, and supplies the exact assembly root. No render/update/dispose calls
 * touch the original scene, matrices or GPU resources. Coordinates stay in mm.
 * Only caller-projected getLabel/getPartId text may identify exported objects.
 * compact:true encodes geometry attributes as lossless base64 little-endian
 * typed data. The standalone manual expands it immediately before ObjectLoader.
 */
export function createManualVisualSnapshot({root,renderer,scene,camera,unit='mm',getLabel=()=>'',getPartId=()=>'',budget={},compact=false}={}) {
  if(unit!=='mm')throw new TypeError('Manual visual snapshots use millimetres.');
  const defaults=compact?MANUAL_COMPACT_VISUAL_LIMITS:MANUAL_VISUAL_LIMITS;
  const limits=Object.fromEntries(Object.entries(defaults).map(([key,value])=>[key,Number.isFinite(budget[key])&&budget[key]>0?Math.min(value,budget[key]):value]));
  const notes=new Set(),doc=renderer?.domElement?.ownerDocument??globalThis.document;
  let imageDataUrl=null,exportedScene=null,nodeNumber=0,meshCount=0,triangles=0,nodeCount=0,vertices=0,geometryBytes=0,encodedGeometryBytes=0,jsonEstimate=4096,texturePixels=0;
  const materials=new WeakMap(),textures=new WeakMap(),geometryPlans=new WeakMap(),geometryCache=new WeakMap();
  const plans=new WeakMap();
  const note=message=>notes.add(message);
  const fallback=message=>{throw new SnapshotLimit(message);};

  // Read the already-rendered frame. Rendering here would mutate caller-owned
  // render targets, visibility, camera clipping and scene matrix caches.
  try{
    const canvas=renderer?.domElement;
    if(canvas&&canvas.width>0&&canvas.height>0){
      let cover=canvas;
      const largest=Math.max(canvas.width,canvas.height);
      if(largest>limits.coverEdge&&doc?.createElement){
        cover=doc.createElement('canvas');const ratio=limits.coverEdge/largest;
        cover.width=Math.max(1,Math.round(canvas.width*ratio));cover.height=Math.max(1,Math.round(canvas.height*ratio));
        const context=cover.getContext('2d');if(!context)throw new Error('No cover context');context.drawImage(canvas,0,0,cover.width,cover.height);
      }
      const result=cover.toDataURL('image/png');
      if(/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z\d+/=]+$/.test(result)&&result.length<=limits.coverBytes)imageDataUrl=result;
    }
    if(!imageDataUrl)note('当前视角封面不可用。');
  }catch{note('当前视角封面无法读取，可能是画布安全限制。');}
  if(compact)jsonEstimate+=imageDataUrl?.length??0;

  function visible(object) {return object.visible!==false&&!object.userData?.framingIgnore&&!object.userData?.pickIgnore&&!object.isCamera&&!object.isLight;}
  function meshPlan(object) {
    if(!object.isMesh||!object.geometry?.isBufferGeometry||!object.geometry.attributes.position)return null;
    if(camera?.layers&&!object.layers.test(camera.layers))return null;
    const geometry=object.geometry,position=geometry.attributes.position,index=geometry.index,total=index?.count??position.count;
    if(position.itemSize!==3||!Number.isSafeInteger(position.count)||!Number.isSafeInteger(total)||position.count<1||total<3)return null;
    const range=geometry.drawRange??{start:0,count:Infinity},start=clampIndex(range.start,total),end=range.count===Infinity?total:clampIndex(start+range.count,total);
    const segments=[];
    if(Array.isArray(object.material)){
      for(const group of geometry.groups){
        if(!renderable(object.material[group.materialIndex]))continue;
        const from=Math.max(start,clampIndex(group.start,total)),to=Math.min(end,clampIndex(group.start+group.count,total)),count=Math.floor((to-from)/3)*3;
        if(count>0)segments.push({start:from,count,materialIndex:group.materialIndex});
      }
    }else if(renderable(object.material)&&end-start>=3)segments.push({start,count:Math.floor((end-start)/3)*3,materialIndex:0});
    if(!segments.length)return null;
    const count=segments.reduce((sum,segment)=>sum+segment.count,0),instances=object.isInstancedMesh?object.count:1;
    if(!Number.isSafeInteger(instances)||instances<1)return null;
    const baked=object.isSkinnedMesh||object.morphTargetInfluences?.some(value=>value!==0);
    return {geometry,position,index,segments,count,instances,baked,key:JSON.stringify(segments)};
  }
  function clampIndex(value,total) {if(!bounded(value))fallback('网格范围无效，已仅保留封面。');return Math.max(0,Math.min(total,Math.floor(value)));}
  function preflight(object,depth=0) {
    if(!visible(object))return;
    if(depth>256)fallback('装配层级过深，已仅保留封面。');
    if(++nodeCount>limits.nodes)fallback('装配节点超出导出预算，已仅保留封面。');
    if(object.isMesh){
      const plan=meshPlan(object);
      if(plan){
        plans.set(object,plan);meshCount++;triangles+=plan.count/3*plan.instances;
        if(sourceHasInstanceMorph(object))fallback('逐实例变形无法安全烘焙，已仅保留封面。');
        if(object.isInstancedMesh)nodeCount+=plan.instances;
        if(triangles>limits.triangles||nodeCount>limits.nodes)fallback('网格数量超出导出预算，已仅保留封面。');
        let known=geometryPlans.get(plan.geometry);if(!known){known=new Set();geometryPlans.set(plan.geometry,known);}
        const key=plan.baked?object:plan.key;
        if(!known.has(key)){
          known.add(key);
          vertices+=plan.position.count;
          if(compact&&vertices>limits.vertices)fallback('网格顶点超出导出预算，已仅保留封面。');
          for(const name of ATTRIBUTES){
            const attribute=plan.geometry.attributes[name];if(!attribute)continue;
            if(!Number.isSafeInteger(attribute.count)||attribute.count!==plan.position.count||!Number.isSafeInteger(attribute.itemSize)||attribute.itemSize<1||attribute.itemSize>4)fallback('网格属性无效，已仅保留封面。');
            const bytes=attribute.count*attribute.itemSize*4;
            geometryBytes+=bytes;jsonEstimate+=compact?Math.ceil(bytes/3)*4+256:attribute.count*attribute.itemSize*25;
          }
          const indexBytes=plan.count*(compact&&Math.min(plan.position.count,plan.count)<=65535?2:4);
          geometryBytes+=indexBytes;jsonEstimate+=compact?Math.ceil(indexBytes/3)*4+1024:plan.count*12;
          if(geometryBytes>limits.geometryBytes||jsonEstimate>limits.jsonBytes)fallback('三维数据超出导出预算，已仅保留封面。');
        }
        if(object.material?.clippingPlanes?.length)note('特殊材质裁切未包含在交互快照中，请以封面为准。');
      }else if(object.geometry&&(!object.geometry.isBufferGeometry||!object.geometry.attributes.position))note('部分不支持的网格未包含在交互快照中。');
    }
    if((object.isLine||object.isPoints)&&object.geometry)note('交互快照仅包含实体网格；线条与点云请参见封面。');
    for(const child of object.children??[])preflight(child,depth+1);
  }
  function sourceHasInstanceMorph(object) {return object.isInstancedMesh&&object.morphTexture;}

  function copyTexture(source) {
    if(!source?.isTexture)return null;
    if(textures.has(source))return textures.get(source);
    textures.set(source,null);
    try{
      const image=source.image??source.source?.data,width=image?.width,height=image?.height;
      if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width>limits.textureEdge||height>limits.textureEdge||texturePixels+width*height>limits.texturePixels)throw new Error('Texture budget');
      let pixels,flipY=false;
      if(image.data instanceof Uint8Array||image.data instanceof Uint8ClampedArray){
        if(source.type!==THREE.UnsignedByteType)throw new Error('Unsupported texture type');
        const channels=source.format===THREE.RGBAFormat?4:source.format===THREE.RGBFormat?3:source.format===THREE.RGFormat?2:source.format===THREE.RedFormat?1:0;
        if(!channels||image.data.length!==width*height*channels)throw new Error('Unsupported raster');
        pixels=new Uint8Array(width*height*4);
        for(let index=0;index<width*height;index++){
          pixels[index*4]=image.data[index*channels];pixels[index*4+1]=channels>1?image.data[index*channels+1]:0;
          pixels[index*4+2]=channels>2?image.data[index*channels+2]:0;pixels[index*4+3]=channels>3?image.data[index*channels+3]:255;
        }
        flipY=source.flipY;
      }else{
        if(!doc?.createElement||image?.readyState!==undefined&&image.readyState<2)throw new Error('Raster unavailable');
        const canvas=doc.createElement('canvas');canvas.width=width;canvas.height=height;
        const context=canvas.getContext('2d',{willReadFrequently:true});if(!context)throw new Error('Raster unavailable');
        context.drawImage(image,0,0,width,height);const raster=context.getImageData(0,0,width,height);
        if(!(raster.data instanceof Uint8ClampedArray)||raster.data.length!==width*height*4)throw new Error('Invalid raster');
        pixels=new Uint8Array(raster.data.length);
        for(let row=0;row<height;row++)pixels.set(raster.data.subarray(row*width*4,(row+1)*width*4),(source.flipY?height-1-row:row)*width*4);
      }
      if(jsonEstimate+pixels.length*4+2048>limits.jsonBytes)throw new Error('Texture budget');
      texturePixels+=width*height;jsonEstimate+=pixels.length*4+2048;
      const texture=new THREE.DataTexture(pixels,width,height,THREE.RGBAFormat,THREE.UnsignedByteType);
      for(const property of ['mapping','channel','wrapS','wrapT','magFilter','minFilter','anisotropy','rotation','generateMipmaps','premultiplyAlpha','unpackAlignment']){
        const value=source[property];if(typeof value==='boolean'||bounded(value))texture[property]=value;
      }
      for(const property of ['repeat','offset','center'])if(source[property]?.isVector2&&source[property].toArray().every(bounded))texture[property].copy(source[property]);
      texture.colorSpace=[THREE.SRGBColorSpace,THREE.LinearSRGBColorSpace,THREE.NoColorSpace].includes(source.colorSpace)?source.colorSpace:THREE.NoColorSpace;
      texture.flipY=flipY;textures.set(source,texture);return texture;
    }catch{note('部分贴图不可读取或超出预算，已改用原材质底色。');return null;}
  }
  function copyMaterial(source) {
    if(materials.has(source))return materials.get(source);
    const Constructor=MATERIALS[source?.type]??THREE.MeshStandardMaterial,material=new Constructor();
    if(!MATERIALS[source?.type])note('部分特殊着色材质已改用原材质底色。');
    for(const property of ['color','emissive','specular','specularColor','sheenColor','attenuationColor'])if(material[property]?.isColor&&source?.[property]?.isColor&&source[property].toArray().every(bounded))material[property].copy(source[property]);
    for(const property of NUMBERS)if(property in material&&bounded(source?.[property]))material[property]=source[property];
    for(const property of FLAGS)if(property in material&&typeof source?.[property]==='boolean')material[property]=source[property];
    for(const property of ['normalScale','clearcoatNormalScale'])if(material[property]?.isVector2&&source?.[property]?.isVector2&&source[property].toArray().every(bounded))material[property].copy(source[property]);
    if(Array.isArray(material.iridescenceThicknessRange)&&Array.isArray(source?.iridescenceThicknessRange)&&source.iridescenceThicknessRange.length===2&&source.iridescenceThicknessRange.every(bounded))material.iridescenceThicknessRange=[...source.iridescenceThicknessRange];
    for(const property of MAPS)if(property in material&&source?.[property])material[property]=copyTexture(source[property]);
    if(source?.envMap)note('环境反射贴图未包含在交互快照中。');
    material.visible=source?.visible!==false;if(source&&typeof source==='object')materials.set(source,material);return material;
  }
  function copyGeometry(object,plan) {
    let cache=geometryCache.get(plan.geometry);if(!cache){cache=new Map();geometryCache.set(plan.geometry,cache);}
    const key=plan.baked?object:plan.key;if(cache.has(key))return cache.get(key);
    const geometry=new THREE.BufferGeometry(),indices=new Uint32Array(plan.count),vertices=[],remap=new Map();let offset=0;
    for(const segment of plan.segments){
      geometry.addGroup(offset,segment.count,segment.materialIndex);
      for(let index=segment.start;index<segment.start+segment.count;index++){
        const source=plan.index?plan.index.getX(index):index;
        if(!Number.isSafeInteger(source)||source<0||source>=plan.position.count)fallback('网格索引无效，已仅保留封面。');
        if(!remap.has(source)){remap.set(source,vertices.length);vertices.push(source);}
        indices[offset++]=remap.get(source);
      }
    }
    geometry.setIndex(new THREE.BufferAttribute(vertices.length<=65535?new Uint16Array(indices):indices,1));
    const point=new THREE.Vector3();
    for(const name of ATTRIBUTES){
      const attribute=plan.geometry.attributes[name];if(!attribute||(plan.baked&&name==='normal'))continue;
      const data=new Float32Array(vertices.length*attribute.itemSize);
      for(let index=0;index<vertices.length;index++){
        if(plan.baked&&name==='position'){
          object.getVertexPosition(vertices[index],point);if(!point.toArray().every(bounded))fallback('变形网格无效，已仅保留封面。');data.set(point.toArray(),index*3);
        }else for(let component=0;component<attribute.itemSize;component++){
          const value=arrayValue(attribute,vertices[index],component);if(!bounded(value))fallback('网格数据无效，已仅保留封面。');data[index*attribute.itemSize+component]=value;
        }
      }
      geometry.setAttribute(name,new THREE.BufferAttribute(data,attribute.itemSize));
    }
    if(plan.baked){geometry.computeVertexNormals();note('变形部件已烘焙为当前姿态。');}
    if(compact){
      let json=null;
      geometry.toJSON=()=>{
        if(json)return json;
        const attributes={};
        for(const [name,attribute]of Object.entries(geometry.attributes)){
          encodedGeometryBytes+=attribute.array.byteLength;
          if(encodedGeometryBytes>limits.geometryBytes)fallback('三维二进制数据超出导出预算，已仅保留封面。');
          attributes[name]=encodedAttribute(attribute);
        }
        encodedGeometryBytes+=geometry.index.array.byteLength;
        if(encodedGeometryBytes>limits.geometryBytes)fallback('三维二进制数据超出导出预算，已仅保留封面。');
        json={metadata:{version:4.7,type:'BufferGeometry',generator:'BufferGeometry.toJSON'},uuid:geometry.uuid,type:'BufferGeometry',
          data:{attributes,index:encodedAttribute(geometry.index,true),groups:geometry.groups.map(group=>({...group}))}};
        return json;
      };
    }
    cache.set(key,geometry);return geometry;
  }
  function label(source,isMesh) {
    try{const id=text(getPartId(source));if(/^[A-Za-z\d][A-Za-z\d._:\/-]{0,159}$/.test(id))return id;}catch{}
    try{const projected=text(getLabel(source));if(projected)return projected;}catch{}
    return `${isMesh?'Part':'Assembly'} ${++nodeNumber}`;
  }
  function copyObject(source,isRoot=false) {
    if(!visible(source))return null;
    const plan=plans.get(source);let object;
    if(plan){
      const geometry=copyGeometry(source,plan),material=Array.isArray(source.material)?source.material.map(copyMaterial):copyMaterial(source.material);
      if(source.isInstancedMesh){
        object=new THREE.Group();const matrix=new THREE.Matrix4(),color=new THREE.Color();
        for(let index=0;index<plan.instances;index++){
          source.getMatrixAt(index,matrix);if(!matrix.elements.every(bounded))fallback('实例姿态无效，已仅保留封面。');
          let instanceMaterial=material;
          if(source.instanceColor){
            source.getColorAt(index,color);
            if(!color.toArray().every(bounded))fallback('实例颜色无效，已仅保留封面。');
            instanceMaterial=[].concat(material).map(value=>{const clone=value.clone();if(clone.color)clone.color.multiply(color);return clone;});
            if(!Array.isArray(material))instanceMaterial=instanceMaterial[0];
          }
          const mesh=new THREE.Mesh(geometry,instanceMaterial);mesh.name=`Part ${++nodeNumber}`;mesh.matrixAutoUpdate=false;mesh.matrix.copy(matrix);object.add(mesh);
        }
      }else object=new THREE.Mesh(geometry,material);
    }else object=new THREE.Group();
    object.name=label(source,!!plan);object.matrixAutoUpdate=false;object.matrix.copy(isRoot?source.matrixWorld:source.matrix);
    if(!object.matrix.elements.every(bounded))fallback('装配姿态无效，已仅保留封面。');
    for(const child of source.children??[]){const copy=copyObject(child);if(copy)object.add(copy);}
    return object;
  }

  try{
    if(!root?.isObject3D)fallback('没有可导出的设备装配，已仅保留封面。');
    preflight(root);
    if(!meshCount)fallback('当前装配没有可导出的可见网格，已仅保留封面。');
    const copy=copyObject(root,true);exportedScene=copy.toJSON();
    // Preflight bounds allocations; verify the final encoded JSON as well.
    const jsonBytes=new TextEncoder().encode(JSON.stringify(exportedScene)).byteLength;
    if(jsonBytes+(compact?(imageDataUrl?.length??0):0)>limits.jsonBytes)fallback('三维快照超出文件预算，已仅保留封面。');
  }catch(error){exportedScene=null;note(error instanceof SnapshotLimit?error.message:'当前三维材质或网格无法安全导出，已仅保留封面。');}
  return {scene:exportedScene,imageDataUrl,unit,note:[...notes].join(' ')};
}
