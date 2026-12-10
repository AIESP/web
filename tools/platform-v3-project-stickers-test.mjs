import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createCommandRegistry} from '../web/platform/v3/commands.js';
import {createProject,createProjectController} from '../web/platform/v3/project.js';
import {createProjectStickerService} from '../web/platform/v3/project-stickers.js';

const scene={schemaVersion:'1',productId:'test-shell-product'};
const sha256='a'.repeat(64);

function fixture({meshes=[],resources=[]}={}) {
  const controller=createProjectController(createProject({scene,resources}));
  const surfaceContext=()=>({productId:scene.productId,generation:1,meshes});
  const service=createProjectStickerService({
    sceneView:{stickers:{surfaceContext,subscribeSurfaceContext:()=>()=>{}},refreshOverlayLayout:()=>{}},
    controller,store:{getAsset:async()=>null},
  });
  return {service,controller};
}

function shells(count) {
  const geometry=new THREE.BoxGeometry(20,14,2);
  const material=new THREE.MeshStandardMaterial();
  const meshes=Array.from({length:count},(_,index)=>{
    const mesh=new THREE.Mesh(geometry,material);
    mesh.name=`shell-${String(index).padStart(2,'0')}`;
    return mesh;
  });
  return {meshes,dispose(){geometry.dispose();material.dispose();}};
}

test('the shell list keeps its original shape and provides a searchable bounded view',()=>{
  const source=shells(30);
  const {service}=fixture(source);
  try {
    const original=service.listStickerSurfaces();
    assert.deepEqual(Object.keys(original),['productId','surfaces']);
    assert.equal(original.surfaces.length,30);
    const page=service.listStickerSurfaces({query:'SHELL-0',limit:3,offset:4});
    assert.equal(page.total,10);
    assert.equal(page.limit,3);
    assert.equal(page.nextOffset,7);
    assert.deepEqual(page.surfaces.map(({part})=>part),['shell-04','shell-05','shell-06']);
    assert.equal(page.suggested.part,'shell-04');
    assert.ok(page.suggested.face==='-z'||page.suggested.face==='+z');
    assert.equal(service.listStickerSurfaces({}).surfaces.length,4);
    assert.equal(service.listStickerSurfaces({offset:30}).suggested,null);
    assert.throws(()=>service.listStickerSurfaces({limit:50}),{code:'INVALID_STICKER_QUERY'});
  } finally {
    service.dispose();
    source.dispose();
  }
});

test('placement hints skip invisible meshes and have a bounded no-hit search',()=>{
  const source=shells(30);
  source.meshes[0].visible=false;
  const {service}=fixture(source);
  try {
    assert.equal(service.listStickerSurfaces({limit:4}).suggested.part,'shell-01');
    let probes=0;
    for (const mesh of source.meshes) mesh.raycast=()=>{probes++;};
    const noHit=service.listStickerSurfaces({limit:12});
    assert.equal(noHit.suggested,null);
    assert.ok(probes>0&&probes<=8,`performed ${probes} probes`);
  } finally {
    service.dispose();
    source.dispose();
  }
});

test('sticker removal uses the guarded project revision and preserves unrelated resources',async()=>{
  const resources=[
    {id:'decal',type:'svg-sticker',storage:'local',sha256,bytes:1,productId:scene.productId},
    {id:'firmware',type:'firmware-file',storage:'local',sha256,bytes:1},
  ];
  const {service,controller}=fixture({resources});
  const registry=createCommandRegistry({getContext:controller.getContext});
  registry.register({name:'remove_sticker',description:'Remove sticker',mutates:true,inputSchema:{
    type:'object',properties:{id:{type:'string'}},required:['id'],additionalProperties:false,
  }},({id},tx)=>service.removeSticker(id,tx));
  const old=controller.getContext();
  try {
    const rejected=await registry.execute('remove_sticker',{id:'firmware'});
    assert.equal(rejected.error.code,'STICKER_NOT_FOUND');
    assert.equal(controller.getContext().revision,old.revision);
    controller.apply([{type:'rename',name:'New name'}]);
    const stale=await registry.execute('remove_sticker',{id:'decal'},{context:old});
    assert.equal(stale.error.code,'STALE_CONTEXT');
    assert.equal(controller.get().resources.length,2);
    const result=await registry.execute('remove_sticker',{id:'decal'});
    assert.equal(result.ok,true);
    assert.deepEqual(result.value,{id:'decal',productId:scene.productId,removed:true});
    assert.deepEqual(controller.get().resources,[resources[1]]);
  } finally {
    service.dispose();
  }
});
