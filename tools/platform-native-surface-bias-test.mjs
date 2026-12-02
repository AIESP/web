import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
import {visibleRaycastMaterial} from '../web/platform/scene-interaction.js';

// Exercise the real native loader and Three materials. The only fixture boundary is asset I/O.
const raw=new Float32Array([-2,-2,0,0,0,1,2,-2,0,0,0,1,0,2,0,0,0,1]);
const base=()=>({unit:'mm',strideFloats:6,binary:'geometry.bin',parts:[{name:'native-copper',byteOffset:0,vertexCount:3,color:'#d6a433'}],connectorAnchors:[{id:'source-mouth',type:'visual-test',parentPart:'native-copper',positionMm:[0,0,.01],normal:[0,0,1],tangent:[1,0,0],sourceIds:['source-test'],allowConnections:false}]});
async function fixture(material,run,{omitted=false}={}){
 const saved=globalThis.fetch,metadata=base();if(!omitted)metadata.parts[0].material=material;
 globalThis.fetch=async url=>String(url).includes('model.json')?{ok:true,json:async()=>metadata}:new Response(raw.slice().buffer);
 const model=createManufacturerModel({id:'native-surface-fixture',model:{url:'assets/native-surface-fixture/model.json'}},null);
 try{await model.ready;return await run(model,metadata);}finally{model.dispose();globalThis.fetch=saved;}
}
const settings=m=>Object.fromEntries(['opacity','roughness','metalness','transparent','depthWrite','polygonOffset','polygonOffsetFactor','polygonOffsetUnits','side','alphaTest'].map(k=>[k,m[k]]));
test('omitted native material keeps established Three settings',async()=>fixture(undefined,m=>assert.deepEqual(settings(m.parts['native-copper'].material),{opacity:1,roughness:.7,metalness:0,transparent:false,depthWrite:true,polygonOffset:false,polygonOffsetFactor:0,polygonOffsetUnits:0,side:THREE.FrontSide,alphaTest:0}),{omitted:true}));
test('empty and existing scalar materials keep established defaults and transparency',async()=>{
 await fixture({},m=>assert.equal(m.parts['native-copper'].material.polygonOffset,false));
 await fixture({opacity:.25,roughness:0,metalness:1},m=>assert.deepEqual(settings(m.parts['native-copper'].material),{opacity:.25,roughness:0,metalness:1,transparent:true,depthWrite:false,polygonOffset:false,polygonOffsetFactor:0,polygonOffsetUnits:0,side:THREE.FrontSide,alphaTest:0}));
 await fixture({opacity:0},m=>assert.equal(m.parts['native-copper'].material.depthWrite,false));
});
test('explicit bounded bias reaches native Three raster settings',async()=>{
 for(const [factor,units]of [[-1,-2],[-8,8],[8,-8],[.25,-.125],[0,0],[-0,-0]])await fixture({polygonOffset:{factor,units}},m=>{const mat=m.parts['native-copper'].material;assert.equal(mat.polygonOffset,true);assert.ok(Object.is(mat.polygonOffsetFactor,factor));assert.ok(Object.is(mat.polygonOffsetUnits,units));});
});
const invalid=[null,[],true,0,'-1',{}, {factor:-1},{units:-2},{factor:-1,units:-2,unknown:0},{factor:'-1',units:-2},{factor:-1,units:null},{factor:NaN,units:0},{factor:0,units:Infinity},{factor:-Infinity,units:0},{factor:8.000001,units:0},{factor:0,units:-8.000001},JSON.parse('{"factor":-1,"units":-2,"__proto__":{}}')];
for(let i=0;i<invalid.length;i++)test(`invalid nested bias fixture${i+1} is rejected`,async()=>assert.rejects(()=>fixture({polygonOffset:invalid[i]},()=>{}),/^Error: Invalid model part material$/));
for(const material of [{polygonOffset:undefined},{polygonOffsetFactor:-1},{polygonOffset:{factor:-1,units:-2},depthTest:false},{opacity:NaN},{roughness:1.01},{metalness:-.01}])test(`native material boundary rejects${JSON.stringify(material)}`,async()=>assert.rejects(()=>fixture(material,()=>{}),/^Error: Invalid model part material$/));
test('bias changes neither decoded positions/normals nor mouth parent/interaction rays',async()=>{
 let before;
 const capture=m=>{m.group.updateMatrixWorld(true);const mesh=m.parts['native-copper'],anchor=m.group.getObjectByName('connector:source-mouth:mouth'),ray=new THREE.Raycaster(new THREE.Vector3(0,0,5),new THREE.Vector3(0,0,-1)),hits=ray.intersectObject(mesh).filter(visibleRaycastMaterial);return {positions:[...mesh.geometry.attributes.position.array],normals:[...mesh.geometry.attributes.normal.array],bounds:[new THREE.Box3().setFromObject(mesh).min.toArray(),new THREE.Box3().setFromObject(mesh).max.toArray()],anchorPosition:anchor.getWorldPosition(new THREE.Vector3()).toArray(),parent:anchor.parent.name,hits:hits.map(h=>({distance:h.distance,point:h.point.toArray(),faceIndex:h.faceIndex})),physicalSockets:Object.keys(m.connectors)};};
 await fixture({},m=>{before=capture(m);});await fixture({polygonOffset:{factor:-1,units:-2}},m=>assert.deepEqual(capture(m),before));assert.ok(before.hits.length);
});
