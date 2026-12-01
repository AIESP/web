import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createSceneProductModel,sceneModelFactoryFor} from '../web/platform/scene-model-factory.js';
import {createSceneView} from '../web/platform/scene-view.js';
import {createGpsUnitModel} from '../web/platform/gps-model.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
import {createStopwatchModel} from '../web/platform/stopwatch-model.js';
import {createPapermonoModel} from '../web/platform/papermono-model.js';

const id='m5stack-gps-u032-v11',assetRoot=new URL(`../web/platform/assets/${id}/`,import.meta.url),sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const product={id,model:{url:`./assets/${id}/model.json`},controls:[]};
const element=()=>({style:{},dataset:{},classList:{toggle(){}},setAttribute(){},removeAttribute(){},addEventListener(){},removeEventListener(){},append(){},replaceChildren(){},getContext(){return {fillRect(){},fillText(){},measureText(){return {width:10};}};},clientWidth:500,clientHeight:450});
async function withAssets(operation){
  const keys=['document','window','ResizeObserver','requestAnimationFrame','fetch'],saved=Object.fromEntries(keys.map(key=>[key,globalThis[key]])),load=THREE.TextureLoader.prototype.loadAsync;
  const metadata=JSON.parse(await readFile(new URL('model.json',assetRoot))),diskTextures=[],reads=[];
  async function bytes(value){const url=new URL(value),expected=url.searchParams.get('sha256');url.search='';const data=await readFile(url),name=url.pathname.split('/').at(-1);if(expected)assert.equal(sha(data),expected);if(metadata.artifacts[name])assert.equal(sha(data),metadata.artifacts[name]);reads.push({name,sha256:sha(data)});return data;}
  try{
    globalThis.document={createElement:element,createElementNS(){throw Error('No GPU in this consumer regression');}};
    globalThis.window={devicePixelRatio:1,addEventListener(){},removeEventListener(){}};globalThis.ResizeObserver=class{observe(){}disconnect(){}};globalThis.requestAnimationFrame=()=>1;
    globalThis.fetch=async value=>new Response(await bytes(value));THREE.TextureLoader.prototype.loadAsync=async value=>{const data=await bytes(value),url=new URL(value);url.search='';const texture=new THREE.Texture();texture.userData={file:url.pathname.split('/').at(-1),sha256:sha(data)};diskTextures.push(texture.userData);return texture;};
    await operation({metadata,diskTextures,reads});
  }finally{THREE.TextureLoader.prototype.loadAsync=load;for(const key of keys)if(saved[key]===undefined)delete globalThis[key];else globalThis[key]=saved[key];}
}
function signature(group){
  group.updateWorldMatrix(true,true);const inverse=group.matrixWorld.clone().invert(),meshes=[];
  group.traverse(object=>{if(!object.isMesh)return;const attributes={};for(const[name,attribute]of Object.entries(object.geometry.attributes)){const getters=['getX','getY','getZ','getW'];attributes[name]=Array.from({length:attribute.count},(_,i)=>getters.slice(0,attribute.itemSize).map(getter=>attribute[getter](i)));}
    meshes.push({name:object.name,attributes,index:object.geometry.index?Array.from(object.geometry.index.array):null,matrix:inverse.clone().multiply(object.matrixWorld).toArray(),visible:object.visible,materials:[].concat(object.material).map(material=>({type:material.type,color:material.color?.getHex(),opacity:material.opacity,transparent:material.transparent,roughness:material.roughness,metalness:material.metalness,side:material.side,depthWrite:material.depthWrite,map:material.map?material.map.isCanvasTexture?{kind:'canvas',width:material.map.image.width,height:material.map.image.height}:material.map.userData:null}))});
  });return meshes;
}
function textureKinds(group){const maps=new Set();group.traverse(object=>{for(const material of[].concat(object.material||[]))if(material.map)maps.add(material.map);});return {disk:[...maps].filter(map=>!map.isCanvasTexture).map(map=>map.userData.file).sort(),canvas:[...maps].filter(map=>map.isCanvasTexture).length};}

test('scene factory keeps both existing special hosts and selects GPS only for the exact revision',()=>{
  assert.equal(sceneModelFactoryFor('m5stack-papermono'),createPapermonoModel);assert.equal(sceneModelFactoryFor('m5stack-stopwatch'),createStopwatchModel);assert.equal(sceneModelFactoryFor(id),createGpsUnitModel);
  for(const other of ['m5stack-gps-u032','m5stack-gps-u032-v11-copy','M5STACK-GPS-U032-V11','m5stack-unit-dlight-u136'])assert.equal(sceneModelFactoryFor(other),createManufacturerModel);
});
test('public GPS factory retains the complete custom scene, three disk textures and one UNKNOWN canvas',async()=>withAssets(async({metadata,diskTextures})=>{
  const before=JSON.stringify(product),model=createSceneProductModel(product),direct=createGpsUnitModel();
  try{
    await Promise.all([model.ready,direct.ready]);assert.equal(model.group.userData.inspectionError,undefined);assert.ok(model.group.userData.inspection);assert.deepEqual(model.buttons,[]);assert.deepEqual(model.connectors,{});assert.equal(model.screen,null);assert.equal(JSON.stringify(product),before);
    const expectedFiles=[...metadata.textures.map(texture=>texture.file),metadata.presentation.rearFastenerVisibleFloor.file].sort();assert.equal(expectedFiles.length,3);
    const assembled=signature(model.group);assert.equal(assembled.length,21);assert.deepEqual(textureKinds(model.group),{disk:expectedFiles,canvas:1});assert.ok(model.group.getObjectByName('grove-insert'));assert.equal(model.group.getObjectByName('rear-fastener-visible-floor').material.map.userData.file,metadata.presentation.rearFastenerVisibleFloor.file);
    for(const progress of [0,.5,1,0]){model.group.userData.inspection.setProgress(progress);direct.group.userData.inspection.setProgress(progress);assert.deepEqual(signature(model.group),signature(direct.group));}
    assert.deepEqual(signature(model.group),assembled);assert.deepEqual([...new Set(diskTextures.map(texture=>texture.file))].sort(),expectedFiles);
  }finally{model.dispose();direct.dispose();}
}));
test('the actual scene view loads the detailed GPS model and its required floor texture without sending input',async()=>withAssets(async({metadata,diskTextures})=>{
  const add=THREE.Group.prototype.add,mount=element();let group,view,inputs=0;
  THREE.Group.prototype.add=function(...objects){for(const object of objects)if(object.name===id)group=object;return add.apply(this,objects);};
  try{
    const statusChanged=new Promise(resolve=>{mount.dataset=new Proxy(mount.dataset,{set(target,key,value){target[key]=value;if(key==='modelStatus'&&['ready','error'].includes(value))resolve();return true;}});});
    view=createSceneView(mount,{onInput(){inputs++;}});view.setProduct(product,{previewOnly:true});let deadline;
    try{await Promise.race([statusChanged,new Promise((_,reject)=>{deadline=setTimeout(()=>reject(Error('GPS scene did not finish actual asset loading within5seconds')),5000);})]);}finally{clearTimeout(deadline);}
    assert.equal(mount.dataset.modelStatus,'ready');assert.ok(group);assert.equal(signature(group).length,21);assert.ok(group.getObjectByName('grove-insert'));assert.equal(group.userData.inspectionError,undefined);assert.equal(view.getInspection().available,true);assert.equal(inputs,0);
    assert.deepEqual(textureKinds(group),{disk:[...metadata.textures.map(texture=>texture.file),metadata.presentation.rearFastenerVisibleFloor.file].sort(),canvas:1});assert.equal(new Set(diskTextures.map(texture=>texture.file)).size,3);
  }finally{view?.dispose();THREE.Group.prototype.add=add;}
}));
test('a missing required GPS floor texture rejects the public factory instead of passing a partial scene',async()=>withAssets(async({metadata})=>{
  const load=THREE.TextureLoader.prototype.loadAsync;THREE.TextureLoader.prototype.loadAsync=async value=>{if(new URL(value).pathname.endsWith('/'+metadata.presentation.rearFastenerVisibleFloor.file))throw Error('Missing required GPS floor fixture');return load(value);};const model=createSceneProductModel(product);try{await assert.rejects(model.ready,/Missing required GPS floor fixture/);}finally{model.dispose();THREE.TextureLoader.prototype.loadAsync=load;}
}));
