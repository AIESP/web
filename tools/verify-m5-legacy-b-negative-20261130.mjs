#!/usr/bin/env node
// Replay the retained strict negative from complete literal production arrays.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
const root=new URL('../docs/platform/evidence/m5stack-gps-u032-v11/legacy-b-20261130/',import.meta.url);
const source=await readFile(new URL('paper-boundary-negative-full-scene.json.gz',root)),scene=JSON.parse(gunzipSync(source)),negative=JSON.parse(await readFile(new URL('paper-boundary-negative.json',root)));
assert.equal(scene.modelSha256,negative.modelSha256);
const group=new THREE.Group();
for(const g of scene.geometry){const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(g.vertices,3));if(g.index)geo.setIndex(g.index);const m=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));m.name=g.name;const variant=scene.variants.original.find(x=>x.id===g.id);m.matrix.fromArray(variant.matrixWorld);m.matrixAutoUpdate=false;group.add(m);}
group.updateMatrixWorld(true);const result=[];
for(const sample of negative.misses){const p=new THREE.Vector3(...sample.point),direction=new THREE.Vector3(0,0,sample.face==='front-label'?-1:1),ray=new THREE.Raycaster(p,direction,0,.2),shell=group.getObjectByName(sample.carrier);assert(shell);const hits=ray.intersectObject(shell,false);assert.equal(hits.length,0,'Original negative must stay a strict ray non-hit');result.push({...sample,actualRayHit:false});}
assert.equal(result.length,6);
const report={preliminaryModelSha256:scene.modelSha256,currentGPU:false,fullSceneSha256:createHash('sha256').update(source).digest('hex'),verifierFile:'tools/verify-m5-legacy-b-negative-20261130.mjs',verifierSha256:createHash('sha256').update(await readFile(new URL(import.meta.url))).digest('hex'),strictRayNonHitsReproduced:6,samples:result};
await writeFile(new URL('paper-boundary-negative-replay.json',root),JSON.stringify(report,null,2)+'\n');console.log('ok retained complete-scene original-paper strict negatives6/6; no miss converted to a hit');
