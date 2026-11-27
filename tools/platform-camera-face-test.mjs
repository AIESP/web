// Independent front/back ray checks; source photos remain the visual reference.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';

test('Camera-X and TimerCamera-F optics occupy native apertures; Thermal2 paper faces outward',async()=>{
  const original={fetch:globalThis.fetch,document:globalThis.document,texture:THREE.TextureLoader.prototype.loadAsync};
  const products=JSON.parse(await readFile(new URL('../web/platform/catalog/products.json',import.meta.url))).items;
  try {
    globalThis.fetch=async url=>new Response(await readFile(new URL(url)));
    globalThis.document={createElement:()=>({getContext:()=>({fillRect(){},fillText(){},measureText:()=>({width:10})})})};
    THREE.TextureLoader.prototype.loadAsync=async()=>new THREE.Texture();
    for(const id of ['m5stack-u038','m5stack-u082-f','m5stack-u149']) {
      const model=createManufacturerModel(products.find(item=>item.id===id),null);
      try {
        await model.ready;model.group.updateMatrixWorld(true);
        const ray=(x,y,z,object=model.group)=>new THREE.Raycaster(new THREE.Vector3(x,y,z),new THREE.Vector3(0,0,z>0?-1:1)).intersectObject(object,true).filter(hit=>!(hit.object.material?.transparent&&hit.object.material.opacity===0));
        if(id!=='m5stack-u149') {
          assert.equal(ray(0,10,80)[0]?.object.name,'lens-glass','Front view must see the lens');
          assert.equal(ray(0,10,80,model.parts['shell-front']).length,0,'Native cover must have an aperture behind the optics');
          assert.ok(ray(10,10,80,model.parts['shell-front']).length,'A nearby point must still hit the native cover');
          assert.notEqual(ray(0,10,-80)[0]?.object.name,'lens-glass','Back cover must hide the front optic');
        } else {
          for(const [name,z,sign]of [['front-brand',80,1],['rear-paper',-80,-1]]) {
            const part=model.parts[name],center=new THREE.Box3().setFromObject(part).getCenter(new THREE.Vector3());
            assert.equal(ray(center.x,center.y,z)[0]?.object.name,name,`${name} must be visible from its intended exterior`);
            const normal=new THREE.Vector3(0,0,1).transformDirection(part.matrixWorld);
            assert.ok(normal.z*sign>.99,`${name} must face outward`);
          }
        }
      } finally {model.dispose();}
    }
  } finally {globalThis.fetch=original.fetch;globalThis.document=original.document;THREE.TextureLoader.prototype.loadAsync=original.texture;}
});
