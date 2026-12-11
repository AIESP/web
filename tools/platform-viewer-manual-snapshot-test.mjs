import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManualVisualSnapshot} from '../web/platform/viewer-manual-snapshot.js';

const PNG='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==';
const cover=()=>({domElement:{width:800,height:500,toDataURL:()=>PNG},render(){throw new Error('The snapshot must not render');}});
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,`${a} != ${b}`);
function fixture() {
  const outer=new THREE.Group(),root=new THREE.Group(),part=new THREE.Mesh(new THREE.BoxGeometry(100,70,40),new THREE.MeshStandardMaterial({color:0x26765c,roughness:.4,metalness:.2}));
  outer.position.set(300,-40,500);outer.rotation.y=.3;root.position.set(20,10,-30);part.position.set(12,30,-8);part.rotation.z=.2;outer.add(root);root.add(part);outer.updateMatrixWorld(true);
  return {outer,root,part,dispose(){outer.traverse(object=>{object.geometry?.dispose();for(const material of [].concat(object.material??[]))material.dispose();});}};
}
const parse=result=>new THREE.ObjectLoader().parse(result.scene);
function expandCompact(scene) {
  const copy=structuredClone(scene),types={Float32Array:{constructor:Float32Array,read:'getFloat32',bytes:4},Uint16Array:{constructor:Uint16Array,read:'getUint16',bytes:2},Uint32Array:{constructor:Uint32Array,read:'getUint32',bytes:4}};
  for(const geometry of copy.geometries??[])for(const attribute of [...Object.values(geometry.data.attributes),geometry.data.index]){
    const bytes=Uint8Array.from(Buffer.from(attribute.arrayBase64,'base64')),type=types[attribute.type],lanes=attribute.itemSize??1;
    assert.equal(bytes.length,attribute.count*lanes*type.bytes);const view=new DataView(bytes.buffer),array=new type.constructor(attribute.count*lanes);
    for(let index=0;index<array.length;index++)array[index]=view[type.read](index*type.bytes,true);
    delete attribute.arrayBase64;attribute.array=array;
  }
  return copy;
}

test('snapshot preserves actual hierarchy/world placement, emits canonical BufferGeometry and only explicit project labels',t=>{
  const {outer,root,part,dispose}=fixture();t.after(dispose);
  const result=createManualVisualSnapshot({root,renderer:cover(),getPartId:object=>object===part?'user-model/chassis-1':'',getLabel:object=>object===root?'StackChan 装配':''});
  assert.ok(result.scene);assert.equal(result.imageDataUrl,PNG);assert.equal(result.unit,'mm');assert.equal(result.scene.geometries[0].type,'BufferGeometry');
  const exported=parse(result);exported.updateMatrixWorld(true);const actual=exported.getObjectByName('user-model/chassis-1');assert.ok(actual);assert.equal(exported.name,'StackChan 装配');
  const expectedPoint=part.localToWorld(new THREE.Vector3(4,3,2)),actualPoint=actual.localToWorld(new THREE.Vector3(4,3,2));close(expectedPoint.distanceTo(actualPoint),0);
  assert.equal(outer.children[0],root);assert.equal(root.children[0],part);
});

test('userData, original UUIDs, vendor resource names, source URLs and runtime details never leak',t=>{
  const {root,part,dispose}=fixture();t.after(dispose);
  const privateText='PRIVATE_SESSION_TOKEN';root.userData={runtime:{key:privateText}};root.userData.circular=root.userData;
  part.userData={session:privateText};part.geometry.userData={source:privateText};part.material.userData={apiKey:privateText};
  for(const resource of [root,part,part.geometry,part.material])resource.name='https://private.invalid/vendor-resource.glb';
  const snapshot=createManualVisualSnapshot({root,renderer:cover()}),json=JSON.stringify(snapshot.scene);
  assert.ok(snapshot.scene);assert.doesNotMatch(json,/PRIVATE_SESSION_TOKEN|private\.invalid|vendor-resource|userData/);
  for(const resource of [root,part,part.geometry,part.material])assert.ok(!json.includes(resource.uuid));
});

test('hidden/helper subtrees, lights, cameras and camera-excluded layers do not enter the assembly',t=>{
  const {root,dispose}=fixture();t.after(dispose);
  for(const kind of ['hidden','framing','pick','layer']){
    const group=new THREE.Group(),mesh=new THREE.Mesh(new THREE.BoxGeometry(5000,5000,5000),new THREE.MeshBasicMaterial());group.add(mesh);root.add(group);
    if(kind==='hidden')group.visible=false;if(kind==='framing')group.userData.framingIgnore=true;if(kind==='pick')group.userData.pickIgnore=true;if(kind==='layer')mesh.layers.set(7);
  }
  root.add(new THREE.PerspectiveCamera(),new THREE.DirectionalLight());root.updateMatrixWorld(true);
  const result=createManualVisualSnapshot({root,camera:new THREE.PerspectiveCamera(),renderer:cover()}),exported=parse(result);let meshes=0;
  exported.traverse(object=>{if(object.isMesh)meshes++;assert.ok(!object.isCamera&&!object.isLight);});assert.equal(meshes,1);
});

test('snapshot never updates matrices, renders, mutates resources or disposes caller-owned GPU assets',t=>{
  const {root,part,dispose}=fixture();t.after(dispose);let disposals=0;
  for(const resource of [part.geometry,part.material])resource.addEventListener('dispose',()=>disposals++);
  const before={root:root.matrixWorld.toArray(),part:part.matrix.toArray(),indices:Array.from(part.geometry.index.array),material:part.material.uuid};
  root.updateWorldMatrix=()=>{throw new Error('Unexpected matrix update');};root.updateMatrixWorld=()=>{throw new Error('Unexpected matrix update');};
  const renderer=cover(),state={target:'untouched'};renderer.getRenderTarget=()=>state;
  const result=createManualVisualSnapshot({root,renderer,scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera()});
  assert.ok(result.scene);assert.deepEqual(root.matrixWorld.toArray(),before.root);assert.deepEqual(part.matrix.toArray(),before.part);assert.deepEqual(Array.from(part.geometry.index.array),before.indices);assert.equal(part.material.uuid,before.material);assert.equal(disposals,0);assert.deepEqual(state,{target:'untouched'});
});

test('raster DataTextures round-trip inline without source image URLs or source ownership',t=>{
  const {root,part,dispose}=fixture();t.after(dispose);
  const pixels=new Uint8Array([1,20,30,255,40,50,60,120]),texture=new THREE.DataTexture(pixels,2,1,THREE.RGBAFormat,THREE.UnsignedByteType);t.after(()=>texture.dispose());
  texture.name='private-texture-path';texture.userData={key:'PRIVATE'};texture.colorSpace=THREE.SRGBColorSpace;texture.repeat.set(2,3);part.material.map=texture;
  const result=createManualVisualSnapshot({root,renderer:cover()}),json=JSON.stringify(result.scene),exported=parse(result);let map;
  exported.traverse(object=>{if(object.isMesh)map=object.material.map;});assert.ok(map?.isDataTexture);assert.deepEqual(Array.from(map.image.data),Array.from(pixels));assert.deepEqual(map.repeat.toArray(),[2,3]);assert.equal(map.colorSpace,THREE.SRGBColorSpace);
  assert.doesNotMatch(json,/private-texture-path|PRIVATE|https?:/);assert.equal(part.material.map,texture);assert.equal(texture.image.data,pixels);
});

test('decoded screen/bitmap rasters are copied into bounded inline pixels with the visible UV orientation',t=>{
  const {root,part,dispose}=fixture();t.after(dispose);
  const pixels=new Uint8ClampedArray([255,0,0,255,0,255,0,255,0,0,255,255,255,255,0,255]),image={width:2,height:2},texture=new THREE.CanvasTexture(image);t.after(()=>texture.dispose());part.material.map=texture;
  let draws=0;
  const doc={createElement:()=>({getContext:()=>({drawImage:source=>{assert.equal(source,image);draws++;},getImageData:()=>({data:pixels})})})};
  const renderer=cover();renderer.domElement.ownerDocument=doc;
  const result=createManualVisualSnapshot({root,renderer}),exported=parse(result);let map;exported.traverse(object=>{if(object.isMesh)map=object.material.map;});
  assert.equal(draws,1);assert.deepEqual(Array.from(map.image.data),[...pixels.slice(8),...pixels.slice(0,8)]);assert.equal(map.flipY,false);assert.equal(texture.image,image);assert.equal(texture.flipY,true);
  const limited=createManualVisualSnapshot({root,renderer,budget:{texturePixels:1}});assert.ok(limited.scene);assert.match(limited.note,/贴图.*底色/);
});

test('unreadable, closed, oversized and non-raster maps fall back explicitly to original material color',t=>{
  const {root,part,dispose}=fixture();t.after(dispose);const color=part.material.color.getHex();
  for(const image of [{width:0,height:0},{width:9000,height:9000},{width:4,height:4,src:'https://private.invalid/texture.png'},{width:2,height:2,data:new Float32Array(16)}]){
    const texture=new THREE.Texture(image);part.material.map=texture;
    const result=createManualVisualSnapshot({root,renderer:cover()}),exported=parse(result);let material;exported.traverse(object=>{if(object.isMesh)material=object.material;});
    assert.ok(result.scene);assert.equal(material.map,null);assert.equal(material.color.getHex(),color);assert.match(result.note,/贴图.*底色/);assert.doesNotMatch(JSON.stringify(result.scene),/private\.invalid/);texture.dispose();
  }
});

test('drawRange and visible material groups export only the actually rendered triangles',t=>{
  const root=new THREE.Group(),geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute([0,0,0,10,0,0,0,10,0,1000,0,0,1010,0,0,1000,10,0,2000,0,0,2010,0,0,2000,10,0],3));
  geometry.addGroup(0,3,0);geometry.addGroup(3,3,1);geometry.addGroup(6,3,0);geometry.setDrawRange(0,6);
  const visible=new THREE.MeshBasicMaterial(),hidden=new THREE.MeshBasicMaterial({visible:false});root.add(new THREE.Mesh(geometry,[visible,hidden]));root.updateMatrixWorld(true);t.after(()=>{geometry.dispose();visible.dispose();hidden.dispose();});
  const result=createManualVisualSnapshot({root,renderer:cover()}),exported=parse(result);let mesh;exported.traverse(object=>{if(object.isMesh)mesh=object;});
  assert.equal(mesh.geometry.index.count,3);assert.equal(mesh.geometry.attributes.position.count,3);mesh.geometry.computeBoundingBox();assert.equal(mesh.geometry.boundingBox.max.x,10);
});

test('instances preserve transforms and per-instance colors as ordinary selectable Mesh objects',t=>{
  const geometry=new THREE.BoxGeometry(10,10,10),material=new THREE.MeshBasicMaterial({color:0xffffff}),instances=new THREE.InstancedMesh(geometry,material,2);
  instances.setMatrixAt(0,new THREE.Matrix4().makeTranslation(-20,0,0));instances.setMatrixAt(1,new THREE.Matrix4().makeTranslation(30,0,0));instances.setColorAt(0,new THREE.Color(0xff0000));instances.setColorAt(1,new THREE.Color(0x00ff00));instances.updateMatrixWorld(true);t.after(()=>{geometry.dispose();material.dispose();});
  const result=createManualVisualSnapshot({root:instances,renderer:cover()}),exported=parse(result),meshes=[];exported.traverse(object=>{if(object.isMesh)meshes.push(object);});
  assert.equal(meshes.length,2);assert.deepEqual(meshes.map(object=>object.getWorldPosition(new THREE.Vector3()).x),[-20,30]);assert.deepEqual(meshes.map(object=>object.material.color.getHex()),[0xff0000,0x00ff00]);assert.equal(result.scene.object.type,'Group');
});

test('morphs are baked at their current pose without mutating source vertex or influence data',t=>{
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute([0,0,0,10,0,0,0,10,0],3));geometry.morphAttributes.position=[new THREE.Float32BufferAttribute([0,0,5,10,0,5,0,10,5],3)];
  const material=new THREE.MeshBasicMaterial(),root=new THREE.Mesh(geometry,material);root.morphTargetInfluences[0]=.5;root.updateMatrixWorld(true);t.after(()=>{geometry.dispose();material.dispose();});
  const result=createManualVisualSnapshot({root,renderer:cover()}),exported=parse(result);assert.equal(exported.geometry.attributes.position.getZ(0),2.5);assert.equal(geometry.attributes.position.getZ(0),0);assert.equal(root.morphTargetInfluences[0],.5);assert.match(result.note,/烘焙/);
});

test('a current skeletal pose is baked into plain Mesh vertices without exporting bones or skin buffers',t=>{
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute([0,0,0,10,0,0,0,10,0],3));geometry.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(new Uint16Array(12),4));geometry.setAttribute('skinWeight',new THREE.Float32BufferAttribute([1,0,0,0,1,0,0,0,1,0,0,0],4));
  const material=new THREE.MeshBasicMaterial(),root=new THREE.SkinnedMesh(geometry,material),bone=new THREE.Bone();root.add(bone);const skeleton=new THREE.Skeleton([bone]);root.bind(skeleton);bone.position.y=8;root.updateMatrixWorld(true);skeleton.update();t.after(()=>{geometry.dispose();material.dispose();skeleton.dispose();});
  const result=createManualVisualSnapshot({root,renderer:cover()}),exported=parse(result);assert.equal(exported.isSkinnedMesh,undefined);assert.equal(exported.geometry.attributes.position.getY(0),8);assert.equal(exported.geometry.attributes.skinIndex,undefined);assert.equal(geometry.attributes.position.getY(0),0);assert.equal(bone.position.y,8);assert.doesNotMatch(JSON.stringify(result.scene),/skeletons|skinWeight|skinIndex/);
});

test('budgets fail early to an explicit cover-only result and do not silently invent simplified geometry',t=>{
  const {root,part,dispose}=fixture();t.after(dispose);
  part.geometry.toJSON=()=>{throw new Error('Original serializer must not run');};
  for(const budget of [{triangles:1},{nodes:1},{geometryBytes:10},{jsonBytes:100}]){
    const result=createManualVisualSnapshot({root,renderer:cover(),budget});assert.equal(result.scene,null);assert.equal(result.imageDataUrl,PNG);assert.match(result.note,/预算.*封面/);
  }
  const missing=createManualVisualSnapshot({renderer:cover()});assert.equal(missing.scene,null);assert.match(missing.note,/没有可导出/);
});

test('failed screenshots leave a usable honest 3D snapshot rather than a fabricated image',t=>{
  const {root,dispose}=fixture();t.after(dispose);
  const result=createManualVisualSnapshot({root,renderer:{domElement:{width:800,height:500,toDataURL(){throw new Error('Tainted');}}}});
  assert.ok(result.scene);assert.equal(result.imageDataUrl,null);assert.match(result.note,/封面无法读取/);
  assert.throws(()=>createManualVisualSnapshot({root,unit:'m'}),TypeError);
});

test('compact geometry preserves exact Float32 bytes, UVs, normals, indices and project part identity',t=>{
  const {root,part,dispose}=fixture();t.after(dispose);
  part.geometry.attributes.position.setXYZ(0,-0,1.23456789,1e-20);
  const result=createManualVisualSnapshot({root,renderer:cover(),compact:true,getPartId:object=>object===part?'stackoma-v6/chassis':''});
  assert.ok(result.scene);const encoded=result.scene.geometries[0].data;
  for(const attribute of Object.values(encoded.attributes)){
    assert.equal(attribute.type,'Float32Array');assert.equal(attribute.normalized,false);assert.equal(attribute.array,undefined);assert.ok(attribute.arrayBase64);
  }
  assert.equal(encoded.index.array,undefined);assert.equal(encoded.index.type,'Uint16Array');
  const loaded=new THREE.ObjectLoader().parse(expandCompact(result.scene)),mesh=loaded.getObjectByName('stackoma-v6/chassis');assert.ok(mesh);
  // Both ordinary and compact exports remap vertices identically; compare the
  // raw Float32 bit patterns, including signed zero and subnormal values.
  const ordinary=parse(createManualVisualSnapshot({root,renderer:cover(),getPartId:object=>object===part?'stackoma-v6/chassis':''})).getObjectByName('stackoma-v6/chassis');
  for(const name of ['position','normal','uv'])assert.deepEqual(new Uint8Array(mesh.geometry.attributes[name].array.buffer),new Uint8Array(ordinary.geometry.attributes[name].array.buffer));
  assert.deepEqual(mesh.geometry.index.array,ordinary.geometry.index.array);assert.deepEqual(mesh.matrix.elements,ordinary.matrix.elements);
});

test('compact payload succeeds within an actual byte budget that rejects inflated decimal-array estimates',t=>{
  const geometry=new THREE.PlaneGeometry(100,100,20,20),material=new THREE.MeshStandardMaterial(),root=new THREE.Mesh(geometry,material);root.updateMatrixWorld(true);t.after(()=>{geometry.dispose();material.dispose();});
  const budget={jsonBytes:70_000},ordinary=createManualVisualSnapshot({root,renderer:cover(),budget}),compact=createManualVisualSnapshot({root,renderer:cover(),budget,compact:true});
  assert.equal(ordinary.scene,null);assert.match(ordinary.note,/预算/);assert.ok(compact.scene);assert.ok(Buffer.byteLength(JSON.stringify(compact))<70_000);
  const loaded=new THREE.ObjectLoader().parse(expandCompact(compact.scene));assert.equal(loaded.geometry.index.count,geometry.index.count);assert.equal(loaded.geometry.attributes.position.count,geometry.attributes.position.count);
});

test('compact serialization skips decimal geometry arrays and retains early binary/triangle budget guards',t=>{
  const {root,dispose}=fixture();t.after(dispose);const original=THREE.BufferGeometry.prototype.toJSON;
  try{
    THREE.BufferGeometry.prototype.toJSON=()=>{throw new Error('Decimal arrays must not be allocated for compact export');};
    const result=createManualVisualSnapshot({root,renderer:cover(),compact:true});assert.ok(result.scene);assert.ok(result.scene.geometries[0].data.attributes.position.arrayBase64);
    for(const budget of [{geometryBytes:100},{triangles:1},{vertices:1},{jsonBytes:100}]){
      const limited=createManualVisualSnapshot({root,renderer:cover(),compact:true,budget});assert.equal(limited.scene,null);assert.match(limited.note,/预算/);assert.equal(limited.imageDataUrl,PNG);
    }
  }finally{THREE.BufferGeometry.prototype.toJSON=original;}
});
