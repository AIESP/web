import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createCourseShadowMaterials} from '../web/platform/v3/playground/shadow-materials.js';

test('course shadow state is local to the layer and alpha foliage has an independent variant',t=>{
  const water=createCourseShadowMaterials(),ground=createCourseShadowMaterials();
  t.after(()=>{water.dispose();ground.dispose();});
  const pier=new THREE.Mesh(),wall=new THREE.Mesh(),tree=new THREE.Mesh();
  tree.material=new THREE.MeshStandardMaterial({alphaTest:.4});
  water.apply(pier);ground.apply(wall);ground.apply(tree);
  assert.notEqual(pier.customDepthMaterial,wall.customDepthMaterial);
  assert.notEqual(pier.customDistanceMaterial,wall.customDistanceMaterial);
  assert.notEqual(tree.customDepthMaterial,wall.customDepthMaterial);
  const sibling=new THREE.Mesh();ground.apply(sibling);
  assert.equal(sibling.customDepthMaterial,wall.customDepthMaterial);
  let disposed=0;
  pier.customDepthMaterial.addEventListener('dispose',()=>disposed++);
  water.dispose();
  assert.equal(disposed,1);
  assert.ok(wall.customDepthMaterial.isMeshDepthMaterial);
});
