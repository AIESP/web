import {localDimensions} from './models/part-shapes.js';
import {validateProject,projectError} from './project.js';
import {listProjectTargets,resolveProjectTarget} from './project-targets.js';
import {projectManualStyle} from './project-manual-style.js';
import {projectManualRuntime} from './project-manual-runtime.js';

export const PROJECT_MANUAL_LIMITS=Object.freeze({htmlBytes:96*1024*1024,visualBytes:72*1024*1024,geometryBytes:48*1024*1024,vertices:2_000_000,triangles:2_000_000,meshes:4096,images:64,imageBytes:8*1024*1024,sourceBytes:5*1024*1024});
const encoder=new TextEncoder();
const threeLicense=`The MIT License

Copyright © 2010-2025 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.`;
const list=value=>Array.isArray(value)?value:[];
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const text=value=>value===undefined||value===null?'':String(value);
const bounded=(value,max=2000)=>text(value).slice(0,max);
export const escapeManualHtml=value=>text(value).replace(/[&<>"']/gu,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
const h=escapeManualHtml;
const serialized=value=>JSON.stringify(value).replace(/[<>&\u2028\u2029]/gu,character=>'\\u'+character.charCodeAt(0).toString(16).padStart(4,'0'));
const niceNumber=value=>Number.isFinite(value)?Number(value.toFixed(5)).toString():'—';
const vector=value=>Array.isArray(value)?value.map(niceNumber).join(', '):'—';
const bytes=value=>Number.isFinite(value)?(value>=1024*1024?niceNumber(value/(1024*1024))+' MiB':value>=1024?niceNumber(value/1024)+' KiB':value+' B'):'—';
const empty=(message)=>'<p class="empty">'+h(message)+'</p>';
const table=(heads,rows)=>rows.length?'<div class="table-scroll"><table><thead><tr>'+heads.map(label=>'<th scope="col">'+h(label)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(value=>'<td>'+value+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'';
const badge=(label,tone='')=>'<span class="badge '+tone+'">'+h(label)+'</span>';
const code=value=>'<code>'+h(value)+'</code>';
const safeUrl=value=>{
  try{const url=new URL(value);if(url.protocol==='https:'&&!url.username&&!url.password&&![...url.searchParams.keys()].some(key=>/key|token|secret|auth|password/iu.test(key)))return url.href;}catch{}
  return null;
};
function referenceLinks(value){return list(value).slice(0,8).map(source=>{const url=safeUrl(source.url);return url?'<a href="'+h(url)+'" rel="noreferrer noopener" target="_blank">'+h(bounded(source.title||source.name||url,160))+' ↗</a>':'';}).filter(Boolean).join(' · ');}
function base64(source){
  const data=typeof source==='string'?encoder.encode(source):source;
  let result='';const size=32768;
  for(let i=0;i<data.length;i+=size)result+=String.fromCharCode(...data.subarray(i,i+size));
  return btoa(result);
}
function filename(name){return (text(name).normalize('NFKC').replace(/[<>:"/\\|?*\x00-\x1f\x7f]/gu,'-').replace(/[. ]+$/gu,'').slice(0,100)||'AIESP-project')+'-说明书.html';}
function sourceLanguage(path){const ext=path.split('.').at(-1).toLowerCase();return ({c:'C',h:'C',cpp:'C++',hpp:'C++',cc:'C++',ino:'Arduino',js:'JavaScript',ts:'TypeScript',json:'JSON',md:'Markdown',py:'Python'})[ext]||'Text';}
export function bundleManualThree(threeModuleSource,threeCoreSource=''){
  if(typeof threeModuleSource!=='string'||typeof threeCoreSource!=='string'||encoder.encode(threeModuleSource).byteLength+encoder.encode(threeCoreSource).byteLength>PROJECT_MANUAL_LIMITS.sourceBytes)throw projectError('MANUAL_RUNTIME_LIMIT','The viewer runtime is too large.');
  if(!threeModuleSource)return null;
  let source=threeModuleSource;
  if(/(['"])\.\/three\.core\.min\.js\1/u.test(source)){
    if(!threeCoreSource)return null;
    const core='data:application/javascript;base64,'+base64(threeCoreSource);
    source=source.replace(/(['"])\.\/three\.core\.min\.js\1/gu,JSON.stringify(core));
  }
  if(/\bfrom\s*['"](?:\.{1,2}\/|\/|https?:)/u.test(source))throw projectError('MANUAL_RUNTIME_INVALID','The manual viewer requires locally bundled runtime dependencies.');
  return 'data:application/javascript;base64,'+base64(source);
}

// Also embedded by Function#toString. Decode exact little-endian typed values,
// without creating a large intermediate array of JavaScript numbers.
export function decodeManualGeometryArray(entry,{index=false,maxBytes=48*1024*1024}={}){
  const fail=(message,code='MANUAL_VISUAL_INVALID')=>{const error=new TypeError(message);error.code=code;throw error;};
  if(!entry||typeof entry!=='object'||Array.isArray(entry)||Object.hasOwn(entry,'array')||typeof entry.arrayBase64!=='string')fail('A compact model array requires one base64 payload.');
  const itemSize=index?1:entry.itemSize;
  if(!Number.isSafeInteger(itemSize)||itemSize<1||itemSize>4||index&&entry.itemSize!==undefined&&entry.itemSize!==1||!Number.isSafeInteger(entry.count)||entry.count<0)fail('A compact model array has an invalid count or item size.');
  const Type=index?(entry.type==='Uint16Array'?Uint16Array:entry.type==='Uint32Array'?Uint32Array:null):entry.type==='Float32Array'?Float32Array:null;
  if(!Type||!index&&entry.normalized!==undefined&&entry.normalized!==false)fail('A compact model array uses an unsupported component type.');
  const length=entry.count*itemSize,byteLength=length*Type.BYTES_PER_ELEMENT;
  if(!Number.isSafeInteger(byteLength)||byteLength>maxBytes)fail('Compact model geometry exceeds its decoded byte budget.','MANUAL_VISUAL_LIMIT');
  const encoded=entry.arrayBase64;
  if(encoded.length!==Math.ceil(byteLength/3)*4||encoded.length%4||!/^[A-Za-z0-9+/]*={0,2}$/u.test(encoded))fail('A compact model array has malformed base64 or an incorrect byte count.');
  let raw;try{raw=atob(encoded);}catch{fail('A compact model array has malformed base64.');}
  if(raw.length!==byteLength)fail('A compact model array does not match its declared count.');
  const bytes=new Uint8Array(byteLength);for(let i=0;i<byteLength;i++)bytes[i]=raw.charCodeAt(i);
  let values;
  const littleEndian=new Uint16Array(new Uint8Array([1,0]).buffer)[0]===1;
  if(littleEndian)values=new Type(bytes.buffer);
  else{
    values=new Type(length);const view=new DataView(bytes.buffer),step=Type.BYTES_PER_ELEMENT;
    for(let i=0;i<length;i++)values[i]=!index?view.getFloat32(i*step,true):step===2?view.getUint16(i*step,true):view.getUint32(i*step,true);
  }
  if(!index)for(const value of values)if(!Number.isFinite(value))fail('Compact model geometry contains a nonfinite value.');
  return values;
}

/** Whitelist an actual THREE snapshot. All network images, userData and runtime objects are excluded. */
export function sanitizeManualVisual(visual){
  if(!visual)return {scene:null,imageDataUrl:null,unit:'mm',note:'',omittedImages:0};
  const unit=visual.unit==='m'?'m':'mm';
  const note=bounded(visual.note,1000);
  const raster=value=>typeof value==='string'&&/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=\r\n]+$/u.test(value)&&value.length<=PROJECT_MANUAL_LIMITS.imageBytes*1.4;
  const imageDataUrl=raster(visual.imageDataUrl)?visual.imageDataUrl:null;
  if(!visual.scene)return {scene:null,imageDataUrl,unit,note,omittedImages:0};
  let encoded;
  try{encoded=JSON.stringify(visual.scene);}catch{throw projectError('MANUAL_VISUAL_INVALID','The model snapshot must contain JSON data only.');}
  if(encoder.encode(encoded).byteLength>PROJECT_MANUAL_LIMITS.visualBytes)throw projectError('MANUAL_VISUAL_LIMIT','The model snapshot exceeds the manual size budget.');
  const source=JSON.parse(encoded);encoded=null;
  if(!record(source.object))throw projectError('MANUAL_VISUAL_INVALID','The model snapshot needs an Object3D root.');
  let objects=0,meshCount=0;
  const geometryIds=new Set(),materialIds=new Set();
  const supportedObjects=new Set(['Group','Object3D','Scene','Mesh','Line','LineSegments','LineLoop','Points']);
  function object(node,depth=0){
    if(!record(node)||depth>64||++objects>8192||node.visible===false||!supportedObjects.has(node.type))return null;
    const result={uuid:bounded(node.uuid,80),type:node.type,name:bounded(node.name,160)};
    if(node.matrix!==undefined){if(!Array.isArray(node.matrix)||node.matrix.length!==16||!node.matrix.every(Number.isFinite))throw projectError('MANUAL_VISUAL_INVALID','A model transform is invalid.');result.matrix=node.matrix;}
    if(node.layers!==undefined)result.layers=1;
    if(node.geometry){if(++meshCount>PROJECT_MANUAL_LIMITS.meshes)throw projectError('MANUAL_VISUAL_LIMIT','The manual has too many renderable objects.');result.geometry=bounded(node.geometry,80);geometryIds.add(result.geometry);}
    if(node.material){result.material=Array.isArray(node.material)?node.material.slice(0,64).map(value=>bounded(value,80)):bounded(node.material,80);for(const id of [].concat(result.material))materialIds.add(id);}
    if(node.castShadow===true)result.castShadow=true;
    if(node.receiveShadow===true)result.receiveShadow=true;
    result.children=list(node.children).map(child=>object(child,depth+1)).filter(Boolean);
    return result;
  }
  const root=object(source.object);
  if(!root)return {scene:null,imageDataUrl,unit,note,omittedImages:0};
  const geometries=[];let vertexCount=0,triangleCount=0,geometryBytes=0;
  for(const item of list(source.geometries)){
    if(!geometryIds.has(item.uuid))continue;
    if(!record(item)||item.type!=='BufferGeometry'||!record(item.data?.attributes?.position))throw projectError('MANUAL_VISUAL_INVALID','Export the actual mesh as a BufferGeometry snapshot.');
    const geometry={uuid:bounded(item.uuid,80),type:'BufferGeometry',data:{attributes:{}}};
    let positions=0;
    const attributeCounts=[];
    for(const [name,attribute]of Object.entries(item.data.attributes)){
      if(!['position','normal','uv','uv1','color'].includes(name))continue;
      if(!record(attribute)||!Number.isInteger(attribute.itemSize)||attribute.itemSize<1||attribute.itemSize>4)throw projectError('MANUAL_VISUAL_INVALID','A model attribute is malformed.');
      let count;
      if(Object.hasOwn(attribute,'arrayBase64')){
        const values=decodeManualGeometryArray(attribute,{maxBytes:PROJECT_MANUAL_LIMITS.geometryBytes-geometryBytes});
        count=attribute.count;geometryBytes+=values.byteLength;
        geometry.data.attributes[name]={itemSize:attribute.itemSize,type:'Float32Array',count,normalized:false,arrayBase64:attribute.arrayBase64};
      }else{
        if(!Array.isArray(attribute.array)||attribute.array.length%attribute.itemSize||!attribute.array.every(Number.isFinite))throw projectError('MANUAL_VISUAL_INVALID','A model attribute is malformed.');
        count=attribute.array.length/attribute.itemSize;geometryBytes+=attribute.array.length*4;
        geometry.data.attributes[name]={itemSize:attribute.itemSize,type:'Float32Array',array:attribute.array,normalized:attribute.normalized===true};
      }
      attributeCounts.push(count);
      if(name==='position'){if(attribute.itemSize!==3)throw projectError('MANUAL_VISUAL_INVALID','Positions require three axes.');positions=count;vertexCount+=count;}
      if(vertexCount>PROJECT_MANUAL_LIMITS.vertices)throw projectError('MANUAL_VISUAL_LIMIT','Simplify the visual snapshot before exporting this manual.');
      if(geometryBytes>PROJECT_MANUAL_LIMITS.geometryBytes)throw projectError('MANUAL_VISUAL_LIMIT','The model exceeds its decoded geometry budget.');
    }
    if(attributeCounts.some(count=>count!==positions))throw projectError('MANUAL_VISUAL_INVALID','Model attributes must share the same vertex count.');
    const index=item.data.index;
    let elements=positions;
    if(index){
      if(Object.hasOwn(index,'arrayBase64')){
        const values=decodeManualGeometryArray(index,{index:true,maxBytes:PROJECT_MANUAL_LIMITS.geometryBytes-geometryBytes});
        if(!values.every(value=>value<positions))throw projectError('MANUAL_VISUAL_INVALID','A model index is invalid.');
        geometryBytes+=values.byteLength;elements=index.count;
        geometry.data.index={type:index.type,count:index.count,arrayBase64:index.arrayBase64};
      }else{
        if(!Array.isArray(index.array)||!index.array.every(value=>Number.isInteger(value)&&value>=0&&value<positions))throw projectError('MANUAL_VISUAL_INVALID','A model index is invalid.');
        const type=positions>65535?'Uint32Array':'Uint16Array';geometryBytes+=index.array.length*(type==='Uint16Array'?2:4);elements=index.array.length;geometry.data.index={type,array:index.array};
      }
    }
    triangleCount+=Math.floor(elements/3);
    if(geometryBytes>PROJECT_MANUAL_LIMITS.geometryBytes||triangleCount>PROJECT_MANUAL_LIMITS.triangles)throw projectError('MANUAL_VISUAL_LIMIT','The model exceeds its decoded geometry or triangle budget.');
    if(Array.isArray(item.data.groups))geometry.data.groups=item.data.groups.filter(group=>Number.isSafeInteger(group.start)&&group.start>=0&&Number.isSafeInteger(group.count)&&group.count>=0&&Number.isSafeInteger(group.materialIndex)&&group.materialIndex>=0).slice(0,768);
    geometries.push(geometry);
  }
  if(geometries.length!==geometryIds.size)throw projectError('MANUAL_VISUAL_INVALID','A model geometry is missing.');
  const textureIds=new Set();
  const numericMaterial=['color','emissive','roughness','metalness','opacity','alphaTest','side','linewidth','size','transmission','ior','thickness','clearcoat','clearcoatRoughness','emissiveIntensity'];
  const textureFields=['map','normalMap','roughnessMap','metalnessMap','emissiveMap','alphaMap'];
  const materials=[];
  for(const item of list(source.materials))if(materialIds.has(item.uuid)){
    if(!/^(?:Mesh(?:Standard|Physical|Basic|Phong|Lambert|Normal|Depth)|LineBasic|LineDashed|Points)Material$/u.test(item.type))throw projectError('MANUAL_VISUAL_INVALID','Custom shader materials are not part of the standalone manual.');
    const material={uuid:bounded(item.uuid,80),type:item.type,name:bounded(item.name,160)};
    for(const key of numericMaterial)if(Number.isFinite(item[key]))material[key]=item[key];
    for(const key of ['transparent','depthTest','depthWrite','vertexColors','wireframe','flatShading','sizeAttenuation'])if(typeof item[key]==='boolean')material[key]=item[key];
    for(const key of textureFields)if(typeof item[key]==='string'){material[key]=item[key];textureIds.add(item[key]);}
    materials.push(material);
  }
  if(materials.length!==materialIds.size)throw projectError('MANUAL_VISUAL_INVALID','A model material is missing.');
  const images=[],imageIds=new Set(),textures=[];let omittedImages=0;
  const originalImages=new Map(list(source.images).map(item=>[item.uuid,item]));
  for(const item of list(source.textures))if(textureIds.has(item.uuid)){
    const image=originalImages.get(item.image);
    // DataTexture pixels may be serialized by THREE without an image URL.
    const raw=image?.url;
    const dataTexture=record(raw)&&Array.isArray(raw.data)&&Number.isInteger(raw.width)&&Number.isInteger(raw.height)&&raw.width>0&&raw.height>0&&raw.width*raw.height<=2_000_000&&['Uint8Array','Uint8ClampedArray'].includes(raw.type)&&raw.data.length===raw.width*raw.height*4&&raw.data.every(value=>Number.isInteger(value)&&value>=0&&value<=255);
    if((!raster(raw)&&!dataTexture)||images.length>=PROJECT_MANUAL_LIMITS.images){omittedImages++;continue;}
    if(!imageIds.has(item.image)){imageIds.add(item.image);images.push({uuid:item.image,url:raw});}
    const texture={uuid:bounded(item.uuid,80),image:item.image};
    for(const key of ['mapping','format','type','minFilter','magFilter','anisotropy','rotation','unpackAlignment'])if(Number.isFinite(item[key]))texture[key]=item[key];
    if(typeof item.flipY==='boolean')texture.flipY=item.flipY;
    if(typeof item.colorSpace==='string')texture.colorSpace=bounded(item.colorSpace,40);
    for(const key of ['repeat','offset','center','wrap'])if(Array.isArray(item[key])&&item[key].length===2&&item[key].every(Number.isFinite))texture[key]=item[key];
    textures.push(texture);
  }
  const keptTextures=new Set(textures.map(item=>item.uuid));for(const material of materials)for(const key of textureFields)if(material[key]&&!keptTextures.has(material[key]))delete material[key];
  return {scene:{metadata:{version:4.6,type:'Object',generator:'AIESP project manual'},geometries,materials,textures,images,object:root},imageDataUrl,unit,note,omittedImages,meshCount,vertexCount,triangleCount,geometryBytes};
}

function collectManual(project,catalog,tr){
  validateProject(project);
  const products=new Map(list(catalog?.products).map(item=>[item.id,item]));
  const accessories=new Map(list(catalog?.accessories).map(item=>[item.id,item]));
  const controllers=listProjectTargets(project).filter(target=>target.productId).map(target=>{
    const value=resolveProjectTarget(project,target.id),product=products.get(value.scene?.productId);
    return {...value,product:product||{id:value.scene?.productId,name:value.scene?.productId||tr('未选择主控','No controller selected')}};
  });
  const bom=[],connections=[],plants=[],models=[];
  for(const controller of controllers){
    const {product,scene,system}=controller;
    bom.push({id:controller.id,type:tr('主控','Controller'),name:product.name||product.id,model:product.sku||product.id,owner:controller.name,quantity:1,sources:product.sources});
    const items=new Map([...accessories,...list(scene?.localAccessories).map(item=>[item.id,item])]);
    const instances=scene?.assembly?.devices??scene?.accessories??[];
    for(const instance of instances){const definition=items.get(instance.catalogId);bom.push({id:instance.id,type:tr('电子配件','Accessory'),name:definition?.name||instance.catalogId,model:definition?.sku||instance.catalogId,owner:controller.name,quantity:1,sources:definition?.sources});}
    for(const device of list(system.electronics?.devices)){if(!instances.some(item=>item.id===device.instanceId))bom.push({id:device.instanceId,type:tr('电子外设','Peripheral'),name:device.kind,model:device.kind,owner:controller.name,quantity:1});}
    for(const device of list(system.electronics?.rs485)){if(!instances.some(item=>item.id===device.instanceId))bom.push({id:device.instanceId,type:tr('总线电机','Bus motor'),name:device.kind||'RS485',model:device.kind||'RS485',owner:controller.name,quantity:1});}
    for(const link of list(scene?.assembly?.links))connections.push({owner:controller.name,id:link.id,kind:link.kind,a:link.a,b:link.b,applied:scene.assembly.appliedRevision===scene.assembly.revision});
    if(system.plant)plants.push({owner:controller.name,id:controller.id,plant:system.plant});
  }
  for(const model of list(project.models)){
    const imported=model.kind==='imported-mesh';
    const placements=new Map(list(model.placements).map(value=>[value.nodeId,value]));
    const nodes=imported?list(model.nodes):list(model.parts);
    models.push({id:model.id,name:model.name,kind:imported?'mesh':'parametric',source:imported?model.source:null,mount:model.mount,parts:nodes.map(part=>({id:part.id,name:placements.get(part.id)?.name||part.name||part.id,parentId:placements.has(part.id)&&Object.hasOwn(placements.get(part.id),'parentId')?placements.get(part.id).parentId:part.parentId,visible:placements.get(part.id)?.visible!==false,shape:part.shape,...(imported?{}:{dimensions:localDimensions(part,tr)}),mount:placements.get(part.id)?.mount||model.mount}))});
    bom.push({id:model.id,type:tr('机械模型','Mechanical model'),name:model.name,model:imported?(model.source?.original?.format||'GLB'):tr('参数化','Parametric'),owner:project.name,quantity:1});
  }
  const routes=controllers.flatMap(controller=>[...list(controller.system.electronics?.devices),...list(controller.system.electronics?.rs485)]
    .map(device=>({...device,owner:controller.name,port:device.port||controller.system.electronics?.port})));
  const links=list(project.controllers?.links);
  const docs=Object.entries(project.files).filter(([path])=>/\.md$/iu.test(path));
  return {name:project.name,revision:project.revision,createdAt:project.createdAt,updatedAt:project.updatedAt,controllers,bom,connections,routes,plants,models,links,docs,files:project.files};
}

/** Build a portable read-only manual. It never fetches assets or changes a guest/project. */
export function createProjectManual({project,catalog={},visual=null,threeModuleSource='',threeCoreSource='',generatedAt=new Date().toISOString(),locale='zh-CN'}={}){
  const english=locale.toLowerCase().startsWith('en'),tr=(zh,en)=>english?en:zh;
  if(!Number.isFinite(Date.parse(generatedAt)))throw projectError('MANUAL_DATE_INVALID','Use an explicit valid export date.');
  const value=collectManual(project,catalog,tr);
  let snapshot;
  try{snapshot=sanitizeManualVisual(visual);}
  catch(error){
    if(!String(error.code).startsWith('MANUAL_VISUAL_'))throw error;
    snapshot={...sanitizeManualVisual({imageDataUrl:visual?.imageDataUrl,unit:visual?.unit,note:tr('模型过大或包含不支持的几何，已保留项目资料和导出时的模型图。','The model is too large or contains unsupported geometry. Project information and the export image are retained.')}),fallbackCode:error.code};
  }
  const threeModule=snapshot.scene?bundleManualThree(threeModuleSource,threeCoreSource):null;
  const has3d=!!snapshot.scene&&!!threeModule;
  const countParts=value.models.reduce((sum,model)=>sum+model.parts.filter(part=>part.visible).length,0);
  const section=(id,title,kicker,content)=>'<section id="'+id+'" class="manual-section"><div class="section-heading"><span class="eyebrow">'+h(kicker)+'</span><h2>'+h(title)+'</h2></div>'+content+'</section>';
  const nav=[['overview',tr('概览','Overview')],['model',tr('模型与装配','Model & assembly')],['components',tr('部件清单','Components')],['wiring',tr('接线与供电','Wiring & power')],['firmware',tr('固件与源码','Firmware & source')],['guide',tr('使用说明','Instructions')]];
  const modelRows=value.models.flatMap(model=>model.parts.map(part=>'<li class="part-row" data-search="'+h(model.name+' '+part.name+' '+part.id)+'"><button type="button" class="part-select" data-select-part="'+h(model.id+'/'+part.id)+'"><span>'+h(part.name)+'</span><small>'+h(model.name)+' · '+h(part.id)+'</small>'+(part.dimensions?'<small>'+h(part.dimensions)+'</small>':'')+'</button><span>'+badge(part.visible?tr('可见','Visible'):tr('已隐藏','Hidden'))+(part.mount?badge(tr('绑定刚体','Body bound'),'good'):badge(tr('几何','Geometry')) )+'</span></li>')).join('');
  const bodyRows=value.plants.flatMap(({owner,plant})=>list(plant.bodies).map(body=>[h(body.id)+'<small>'+h(owner)+'</small>',h(body.kind),h(body.collision?.shape||'—'),h(Number.isFinite(body.massKg)?niceNumber(body.massKg)+' kg':'—'),badge(body.contactEnabled===false?tr('关闭接触','Contact off'):tr('参与碰撞','Collision enabled'),body.contactEnabled===false?'':'good'),h(body.source?.kind||tr('未注明来源','Source unspecified'))]));
  const jointRows=value.plants.flatMap(({owner,plant})=>list(plant.joints).map(joint=>[h(joint.id)+'<small>'+h(owner)+'</small>',h(joint.kind),code(joint.parentId)+' → '+code(joint.childId),h(joint.limitsRad?joint.limitsRad.map(angle=>niceNumber(angle*180/Math.PI)+'°').join(' … '):'—')]));
  const mountRows=value.plants.flatMap(({owner,plant})=>list(plant.mounts).map(mount=>[h(mount.id)+'<small>'+h(owner)+'</small>',code(mount.bodyId),h(mount.target?.kind)+' · '+code(mount.target?.id),h(vector(mount.positionM))+' m',badge(mount.collision?tr('有碰撞代理','Collision proxy'):tr('外观挂载','Visual mount'))]));
  const modelSources=value.models.filter(model=>model.source).map(model=>'<li>'+h(model.name)+' · '+h(model.source.name)+' · '+h(model.source.original?.format||'glb2')+'<small>'+h(model.source.preparation||'')+'</small></li>').join('');
  const dimensionsNote=value.models.some(model=>model.parts.some(p=>p.dimensions))
    ?tr('部件尺寸取自缩放前的局部几何。外观模型未验证装配间隙、强度与可打印性。','Dimensions are local, before assembly scaling. Fit, strength and printability are unverified. '):'';
  const modelContent='<div class="section-intro"><p>'+h(dimensionsNote)+h(tr('选择部件可在三维图中定位。展开仅帮助查看结构，不代表已验证的拆装顺序。','Select a part to locate it in the 3D model. Exploding the view is for inspection, not a verified assembly order.'))+'</p><a href="#overview">'+h(tr('返回三维图 ↑','Back to model ↑'))+'</a></div>'+(modelRows?'<ul class="part-list">'+modelRows+'</ul>':empty(tr('项目尚未添加机械模型。','No mechanical models have been added.')))+(bodyRows.length?'<h3>'+h(tr('刚体与碰撞','Bodies & collision'))+'</h3>'+table([tr('刚体','Body'),tr('类型','Kind'),tr('碰撞代理','Proxy'),tr('质量','Mass'),tr('接触','Contact'),tr('参数来源','Parameter source')],bodyRows):empty(tr('未配置物理刚体；几何模型本身不表示具有碰撞。','No physical bodies are configured. A visual mesh does not establish collision behavior.')))+(jointRows.length?'<h3>'+h(tr('结构关联','Structural relationships'))+'</h3>'+table([tr('关节','Joint'),tr('类型','Kind'),tr('父体 → 子体','Parent → child'),tr('角度范围','Limits')],jointRows):'')+(mountRows.length?'<h3>'+h(tr('主控与配件安装','Controller & accessory mounts'))+'</h3>'+table([tr('安装点','Mount'),tr('刚体','Body'),tr('对象','Target'),tr('局部位置','Local position'),tr('接触','Contact')],mountRows):'')+(modelSources?'<details><summary>'+h(tr('模型来源与导入记录','Model sources & import records'))+'</summary><ul>'+modelSources+'</ul></details>':'');
  const componentRows=value.bom.map(item=>[h(item.name)+'<small>'+code(item.id)+'</small>',h(item.type),h(item.model),h(item.owner),h(item.quantity),referenceLinks(item.sources)||'—']);
  const endpoint=end=>end?code(end.nodeId)+'<span class="port">'+h(end.portId)+'</span>':h(tr('未连接','Open'));
  const connectionRows=value.connections.map(item=>[h(item.owner),endpoint(item.a)+'<span class="wire-arrow">→</span>'+endpoint(item.b),h(item.kind),badge(item.applied?tr('配置已应用','Configuration applied'):tr('连接草稿','Connection draft'),item.applied?'good':'')]);
  const logicalRows=value.links.map(link=>[code(link.a)+' → '+code(link.b),h(link.kind),h(tr('逻辑链路；不等同于真实无线传播。','Logical link; does not model physical RF propagation.'))]);
  const electronicRows=value.routes.map(device=>[h(device.owner),code(device.instanceId),h(device.kind)+'<small>'+h(device.port||'—')+(Number.isFinite(device.address)?' · 0x'+device.address.toString(16):'')+'</small>',h(Number.isFinite(device.logicVoltageV)?niceNumber(device.logicVoltageV)+' V':'—'),h(Number.isFinite(device.servoVoltageV)?niceNumber(device.servoVoltageV)+' V':Number.isFinite(device.supplyVoltageV)?niceNumber(device.supplyVoltageV)+' V':'—'),h(device.connected===false?tr('断开','Disconnected'):tr('接通','Connected'))]);
  const railRows=value.plants.flatMap(({owner,plant})=>list(plant.powerNetwork?.rails).map(rail=>[h(owner),code(rail.id),h(rail.inputRailId||tr('电池组','Battery packs')),h(niceNumber(rail.voltageV)+' V'),h(Number.isFinite(rail.currentLimitA)?niceNumber(rail.currentLimitA)+' A':'—')]));
  const packRows=value.plants.flatMap(({owner,plant})=>list(plant.powerNetwork?.packs??(plant.battery?[{id:'battery',battery:plant.battery}]:[])).map(pack=>[h(owner),code(pack.id),h(Number.isFinite(pack.battery?.nominalVoltageV)?niceNumber(pack.battery.nominalVoltageV)+' V':'—'),h(Number.isFinite(pack.battery?.capacityAh)?niceNumber(pack.battery.capacityAh)+' Ah':'—'),h(pack.battery?.source?.kind||tr('未注明来源','Source unspecified'))]));
  const wiringContent='<p>'+h(tr('以下仅展示项目明确保存的连接、端口和电压，不推测缺失的针序、线长或额定电流。','Only saved connections, ports and voltages are shown. Missing pin mappings, cable lengths and current ratings are not inferred.'))+'</p><h3>'+h(tr('手动绘制连接','Manually drawn connections'))+'</h3>'+(connectionRows.length?table([tr('主控','Controller'),tr('连接','Connection'),tr('方式','Kind'),tr('状态','Status')],connectionRows):empty(tr('尚未手动绘制电子连线。','No electronic connections have been manually drawn.')))+(logicalRows.length?'<h3>'+h(tr('主控间逻辑链路','Controller logical links'))+'</h3>'+table([tr('端点','Endpoints'),tr('类型','Kind'),tr('范围','Scope')],logicalRows):'')+(electronicRows.length?'<h3>'+h(tr('外设路由与供电','Peripheral routes & supply'))+'</h3>'+table([tr('主控','Controller'),tr('实例','Instance'),tr('外设','Peripheral'),'VCC','V+',tr('状态','Status')],electronicRows):'')+(packRows.length?'<h3>'+h(tr('电池','Batteries'))+'</h3>'+table([tr('主控','Controller'),tr('电池组','Pack'),tr('标称电压','Nominal voltage'),tr('容量','Capacity'),tr('来源','Source')],packRows):'')+(railRows.length?'<h3>'+h(tr('电源轨','Power rails'))+'</h3>'+table([tr('主控','Controller'),tr('电源轨','Rail'),tr('来源','Input'),tr('输出电压','Output'),tr('限流','Current limit')],railRows):'');
  const firmwareCards=value.controllers.map(controller=>{
    const local=controller.resources.filter(resource=>resource.type==='firmware-file'),source=controller.scene?.firmware;
    const hashes=local.map(resource=>'<li><span>'+h(resource.path||resource.id)+'</span><span>'+h(bytes(resource.bytes))+'</span><code>'+h(resource.sha256)+'</code></li>').join('');
    const sourceUrl=safeUrl(source?.manifestUrl||source?.url);
    return '<article class="controller-card"><div class="controller-title"><h3>'+h(controller.product.name)+'</h3>'+badge(controller.primary?tr('主要实例','Primary'):tr('附加主控','Additional'))+'</div><p>'+code(controller.id)+' · '+h(controller.product.runtime?.board||'—')+' · '+h(controller.product.chip||'—')+'</p><dl><dt>'+h(tr('固件源码目录','Firmware source root'))+'</dt><dd>'+code(controller.firmware.root||'/')+'</dd><dt>'+h(tr('源码范围','Source scope'))+'</dt><dd>'+code(controller.firmware.scopeId)+' · '+Object.keys(controller.files).length+' '+h(tr('个文件','files'))+'</dd><dt>'+h(tr('运行支持','Runtime support'))+'</dt><dd>'+h(controller.product.runtime?.status||tr('未核实','Unverified'))+'</dd></dl>'+(sourceUrl?'<p><a href="'+h(sourceUrl)+'" target="_blank" rel="noreferrer noopener">'+h(tr('固件来源 ↗','Firmware source ↗'))+'</a></p>':'')+(hashes?'<details><summary>'+h(tr('固件产物与 SHA-256','Firmware artifacts & SHA-256'))+'</summary><ul class="artifact-list">'+hashes+'</ul></details>':empty(tr('项目未保存本地固件产物。','No local firmware artifacts are saved.')))+'</article>';
  }).join('');
  const sourceFiles=Object.entries(value.files).sort(([a],[b])=>a.localeCompare(b)).map(([path,content],index)=>'<details class="source-file" data-search="'+h(path)+'"><summary><span>'+h(path)+'</span><small>'+h(sourceLanguage(path))+' · '+content.split('\n').length+' '+h(tr('行','lines'))+'</small></summary><div class="source-tools"><button type="button" data-copy-source="source-'+index+'">'+h(tr('复制源码','Copy source'))+'</button><span role="status"></span></div><pre><code id="source-'+index+'">'+h(content)+'</code></pre></details>').join('');
  const controls=value.controllers.flatMap(controller=>list(controller.product.controls).map(control=>[h(controller.product.name),h(control.name||control.label||control.id),code(control.id),h(control.type||'button')]));
  const docBlocks=value.docs.map(([path,content])=>'<details class="project-doc"><summary>'+h(path)+'</summary><pre class="readme">'+h(content)+'</pre></details>').join('');
  const guideContent='<ol class="guide-list"><li><h3>'+h(tr('核对设备与连接','Check devices & connections'))+'</h3><p>'+h(tr('确认部件型号、主控固件目标、端口和独立的逻辑/执行器供电与本说明一致。','Check component identities, firmware targets, ports, and separate logic/actuator supplies against this manual.'))+'</p></li><li><h3>'+h(tr('在 AIESP 中加载项目和固件','Load the project & firmware in AIESP'))+'</h3><p>'+h(tr('本 HTML 是只读说明书。可执行固件和完整项目资源请使用项目 ZIP；在工作台明确加载每块主控的固件后再启动。','This HTML is a read-only manual. Use the project ZIP for executable firmware and full project resources; explicitly load each controller’s firmware before starting.'))+'</p></li><li><h3>'+h(tr('检查真实运行反馈','Check actual execution feedback'))+'</h3><p>'+h(tr('通过串口输出、实际屏幕与传感器回读验证操作结果。模型可见、连接已配置或三维动画不构成固件功能已通过测试的证明。','Verify behavior through serial output, actual framebuffer pixels and sensor readback. Visible geometry, configured connections and 3D animation do not prove firmware acceptance.'))+'</p></li></ol>'+(controls.length?'<h3>'+h(tr('已声明的设备输入','Declared device inputs'))+'</h3>'+table([tr('设备','Device'),tr('控件','Control'),tr('输入 ID','Input ID'),tr('类型','Kind')],controls):'')+(docBlocks?'<h3>'+h(tr('项目自带文档','Project documents'))+'</h3>'+docBlocks:empty(tr('项目未提供额外装配步骤。请按已确认的项目文档装配，勿将模型展开顺序当作安装步骤。','No additional assembly steps are authored. Follow confirmed project instructions rather than the visual explosion order.')));
  const title=value.name+' · '+tr('项目说明书','Project manual');
  const runtimeData={visual:snapshot,threeModule:has3d?threeModule:null,english};
  const stats=[['controllers',value.controllers.length,tr('主控','controllers')],['accessories',value.bom.filter(item=>item.type!==tr('主控','Controller')&&item.type!==tr('机械模型','Mechanical model')).length,tr('电子配件','accessories')],['modelNodes',countParts,tr('模型节点','model nodes')],['manualConnections',value.connections.length,tr('手动绘制连接','drawn connections')],['peripheralRoutes',value.routes.length,tr('外设路由','peripheral routes')],['logicalLinks',value.links.length,tr('主控逻辑链路','controller links')]]
    .map(([kind,count,label])=>'<div data-stat="'+kind+'"><strong>'+count+'</strong><span>'+h(label)+'</span></div>').join('');
  const html='<!doctype html><html lang="'+(english?'en':'zh-CN')+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' data:; style-src \'unsafe-inline\'; img-src data: blob:; connect-src \'none\'; font-src \'none\'; base-uri \'none\'; form-action \'none\'; object-src \'none\'"><title>'+h(title)+'</title><style>'+projectManualStyle+'</style></head><body><header class="manual-header"><a class="brand" href="#overview" aria-label="AIESP"><svg viewBox="0 0 36 36" aria-hidden="true"><path class="mark-frame" d="M6 12V8a3 3 0 0 1 3-3h18a3 3 0 0 1 3 3v4M6 24v4a3 3 0 0 0 3 3h18a3 3 0 0 0 3-3v-4"/><path class="mark-wave" d="M3 20h10l5-9 6 14 4-7h5"/></svg><strong>AIESP</strong><span>'+h(tr('项目说明书','Project manual'))+'</span></a><div class="header-tools"><button type="button" id="theme-button" aria-label="'+h(tr('切换明暗主题','Toggle color theme'))+'">'+h(tr('明暗','Theme'))+'</button><button type="button" id="print-button">'+h(tr('打印 / PDF','Print / PDF'))+'</button></div></header><div class="manual-layout"><aside class="manual-nav"><p class="nav-project">'+h(value.name)+'</p><nav aria-label="'+h(tr('说明书目录','Manual contents'))+'">'+nav.map(([id,label],index)=>'<a href="#'+id+'"><span>'+String(index+1).padStart(2,'0')+'</span>'+h(label)+'</a>').join('')+'</nav><label class="search-label">'+h(tr('查找部件或文件','Find a part or file'))+'<input id="manual-search" type="search" placeholder="'+h(tr('型号、名称、文件…','Model, name, file…'))+'"></label><p id="search-status" role="status"></p><small>'+h(tr('离线单文件 · 只读快照','Offline single file · Read-only snapshot'))+'</small></aside><main><section class="manual-hero" id="overview"><div class="hero-copy"><p class="eyebrow">'+h(tr('从整机到每个部件','FROM ASSEMBLY TO EVERY PART'))+'</p><h1>'+h(value.name)+'</h1><p class="hero-subtitle">'+h(tr('模型、连接、供电与固件，整理在同一份项目说明中。','Models, connections, power and firmware in one project reference.'))+'</p><p class="revision">r'+h(value.revision)+' · '+h(new Date(generatedAt).toISOString())+'</p></div><div class="model-cover"><div id="model-viewport" role="img" aria-label="'+h(tr('当前项目三维模型，可拖动观察','Current project model; drag to inspect'))+'">'+(snapshot.imageDataUrl?'<img id="model-fallback" src="'+snapshot.imageDataUrl+'" alt="'+h(tr('导出时的项目模型画面','Project model at export'))+'">':'<div id="model-fallback" class="visual-empty">'+h(has3d?tr('正在准备三维模型…','Preparing 3D model…'):tr('此项目未提供可嵌入的三维快照。','No embeddable 3D snapshot was supplied.'))+'</div>')+'</div><div class="model-toolbar" '+(has3d?'':'hidden')+'><button type="button" id="model-reset">'+h(tr('正面','Front'))+'</button><button type="button" id="model-fit">'+h(tr('适应','Fit'))+'</button><button type="button" id="model-zoom-in" aria-label="'+h(tr('放大模型','Zoom in model'))+'">+</button><button type="button" id="model-zoom-out" aria-label="'+h(tr('缩小模型','Zoom out model'))+'">−</button><label>'+h(tr('展开','Explode'))+'<input id="model-explode" type="range" min="0" max="100" value="0"><output id="explode-value">0%</output></label><label>'+h(tr('透视','See through'))+'<input id="model-transparent" type="checkbox"></label></div><p id="model-status" class="model-status" role="status">'+h(has3d?tr('拖动环绕 · 右键/Shift 平移 · 滚轮缩放 · 点击选择部件','Drag to orbit · Right/Shift drag to pan · Scroll to zoom · Click to select'):tr('模型图为导出时的只读快照。','Read-only model image captured at export.'))+'</p></div><div class="project-stats" style="grid-template-columns:repeat(auto-fit,minmax(132px,1fr));gap:18px 10px">'+stats+'</div><p class="visual-note">'+h(snapshot.note)+(snapshot.omittedImages?' '+h(tr('部分不支持的贴图未嵌入，颜色与几何保留。','Some unsupported textures were omitted; colors and geometry are retained.')):'')+'</p></section>'+section('model',tr('看清装配结构','Understand the assembly'),'01 / MODEL',modelContent)+section('components',tr('项目部件清单','Project components'),'02 / COMPONENTS',table([tr('部件','Component'),tr('类型','Kind'),tr('型号','Model'),tr('归属','Owner'),tr('数量','Qty'),tr('资料','References')],componentRows))+section('wiring',tr('接线与电源','Connections & power'),'03 / WIRING',wiringContent)+section('firmware',tr('每块主控的固件','Firmware for each controller'),'04 / FIRMWARE','<div class="controller-grid">'+firmwareCards+'</div><h3>'+h(tr('项目源码','Project source'))+'</h3>'+sourceFiles)+section('guide',tr('装配与使用说明','Assembly & operation'),'05 / GUIDE',guideContent)+'<footer class="manual-footer"><strong>AIESP</strong><p>'+h(tr('本说明书记录导出时的项目配置和模型，不包含模型服务连接信息、运行中的 CPU、Flash 或存储卡内容。','This manual records the exported project configuration and model, without model-service connections, running CPU state, Flash or storage-card contents.'))+'</p><p>'+h(tr('项目最后更新：','Project last updated: '))+h(value.updatedAt)+'</p>'+(has3d?'<details><summary>Three.js · MIT</summary><pre>'+h(threeLicense)+'</pre></details>':'')+'</footer></main></div><script id="manual-data" type="application/json">'+serialized(runtimeData)+'</script><script>('+projectManualRuntime.toString()+')('+decodeManualGeometryArray.toString()+');</script></body></html>';
  if(encoder.encode(html).byteLength>PROJECT_MANUAL_LIMITS.htmlBytes)throw projectError('MANUAL_SIZE_LIMIT','The standalone manual exceeds 96 MiB. Reduce visual geometry or texture size.');
  const summary={controllers:value.controllers.length,components:value.bom.length,mechanicalParts:countParts,connections:value.connections.length,manualConnections:value.connections.length,peripheralRoutes:value.routes.length,logicalLinks:value.links.length,sourceFiles:Object.keys(value.files).length,interactive3d:has3d,omittedImages:snapshot.omittedImages,visualFallback:snapshot.fallbackCode??null};
  return {html,blob:new Blob([html],{type:'text/html;charset=utf-8'}),filename:filename(value.name),summary};
}
