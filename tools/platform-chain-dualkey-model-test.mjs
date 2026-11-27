import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';

test('C147 has real key apertures, clickable print surfaces and supported exterior labels',async()=>{
  const original={fetch:globalThis.fetch,document:globalThis.document,texture:THREE.TextureLoader.prototype.loadAsync};
  let model;
  try {
    globalThis.fetch=async url=>new Response(await readFile(new URL(url)));
    globalThis.document={createElement:()=>({getContext:()=>({fillRect(){},fillText(){},measureText:()=>({width:10})})})};
    THREE.TextureLoader.prototype.loadAsync=async()=>new THREE.Texture();
    const product=JSON.parse(await readFile(new URL('../web/platform/catalog/products.json',import.meta.url))).items.find(p=>p.id==='m5stack-c147');
    model=createManufacturerModel(product,null);await model.ready;model.group.updateMatrixWorld(true);
    const ray=(x,y,objects,z=70,direction=[0,0,-1])=>new THREE.Raycaster(new THREE.Vector3(x,y,z),new THREE.Vector3(...direction)).intersectObjects(objects,true);
    for(const [id,x]of [['key2',-11.975],['key1',11.975]]){
      const cap=[model.parts[`${id}-printed-face`],model.parts[`${id}-clear-top`],model.parts[`${id}-clear-cap`]];
      for(const dx of [-3.15,3.15])for(const dy of [-3.25,3.25])
        assert.equal(ray(x+dx,dy,cap).length,0,'Apertures must be empty geometry, not painted dark spots');
      assert.ok(ray(x,0,cap).length,'The central printed face remains solid');
      assert.equal(ray(x,0,[model.group])[0].object.userData.control,id,'Nearest visible key face must retain its control');
      const print=model.group.getObjectByName(`${id}-printed-face-photo-surface`);
      assert.equal(print.userData.control,id,'A print must not become an inert input occluder');
      assert.ok(model.buttons.includes(print));
      const bounds=new THREE.Box3().setFromObject(model.parts[`${id}-red-cap`]);
      assert.ok(bounds.getSize(new THREE.Vector3()).x>18.5);
      const p=model.parts[`${id}-red-cap`].geometry.attributes.position;
      const top=[];for(let i=0;i<p.count;i++)if(p.getZ(i)>14.19)top.push(p.getX(i));
      assert.ok(Math.max(...top)-Math.min(...top)<17.1,'Key skirt must narrow toward its top');
    }
    const label=model.parts['rear-pin-label'];
    assert.ok(new THREE.Vector3(0,0,1).transformDirection(label.matrixWorld).z<-.99);
    assert.ok(Math.abs(label.position.z+17.175)<.02,'Rear paper must sit on the bottom shell');
    assert.ok(new THREE.Vector3(0,0,1).transformDirection(model.parts['switch-mode-label'].matrixWorld).y<-.99);
    const inspection=model.group.userData.inspection;assert.ok(inspection);
    inspection.setProgress(1);
    assert.ok(Math.abs(label.position.z+42.185)<1e-6,'Paper follows its actual shell during inspection');
    assert.ok(model.parts['key1-clear-top'].position.z>20);
    inspection.setProgress(0);
    assert.ok(Math.abs(label.position.z+17.185)<1e-6,'Inspection reset restores the exact assembled position');
  } finally {
    model?.dispose();globalThis.fetch=original.fetch;globalThis.document=original.document;THREE.TextureLoader.prototype.loadAsync=original.texture;
  }
});
