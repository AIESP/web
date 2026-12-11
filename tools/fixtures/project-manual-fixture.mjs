import {readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import * as THREE from '../../web/platform/vendor/three.module.min.js';
import {createProject} from '../../web/platform/v3/project.js';
import {applyProjectTargetChanges} from '../../web/platform/v3/project-targets.js';
import {createProjectManual} from '../../web/platform/v3/project-manual.js';

// Synthetic geometry tests the manual UI; it is not firmware or a product adaptation claim.
export async function createManualFixture(){
  const now='2026-12-12T00:00:00.000Z';
  const root=new THREE.Group();root.name='Device assembly';
  const front=new THREE.Mesh(new THREE.BufferGeometry().copy(new THREE.BoxGeometry(80,40,25)),new THREE.MeshStandardMaterial({color:0x16b887}));front.name='frame/front-part';front.position.set(-50,20,0);
  const wheel=new THREE.Mesh(new THREE.BufferGeometry().copy(new THREE.CylinderGeometry(15,15,10,32)),new THREE.MeshStandardMaterial({color:0x354d41}));wheel.name='frame/wheel-part';wheel.position.set(40,15,0);wheel.rotation.z=Math.PI/2;
  root.add(front,wheel);root.updateMatrixWorld(true);
  const scene=productId=>({schemaVersion:'1',productId,firmware:null,accessories:[],keyMapping:{},view:{mode:'studio',deviceView:'3d'}});
  let project=createProject({projectId:'manual-fixture',name:'巡检设备 · Assembly manual',scene:scene('main-board'),files:{'main/main.c':'#include <stdio.h>\nvoid app_main(void) { puts("HEAD"); }','README.md':'# User guide\n\nAuthored assembly instructions.\n\n<script>window.untrusted=1</script>'},models:[{id:'frame',name:'Mechanical frame',productId:'main-board',anchor:'origin',positionM:[0,0,0],parts:[{id:'front-part',shape:'box',sizeM:[.08,.04,.025],positionM:[-.05,.02,0]},{id:'wheel-part',shape:'cylinder',sizeM:[.03,.01,.03],positionM:[.04,.015,0]}]}],now});
  project=applyProjectTargetChanges(project,[{type:'add',target:{id:'wheel-controller',name:'Wheel controller',scene:scene('wheel-board')},firmware:{files:{'main/main.c':'void app_main(void) { puts("WHEEL"); }'}}}],{now}).project;
  const catalog={products:[{id:'main-board',name:'Inspection controller',sku:'TEST',chip:'ESP32-S3',runtime:{board:'stackchan',status:'partial'},controls:[{id:'touch-a',name:'Front touch',type:'button'}]},{id:'wheel-board',name:'Wheel controller',sku:'WHEEL',chip:'ESP32',runtime:{board:'core2',status:'partial'}}]};
  return createProjectManual({project,catalog,visual:{scene:root.toJSON(),unit:'mm',note:'Actual fixture geometry.'},threeModuleSource:await readFile(new URL('../../web/platform/vendor/three.module.min.js',import.meta.url),'utf8'),threeCoreSource:await readFile(new URL('../../web/platform/vendor/three.core.min.js',import.meta.url),'utf8'),generatedAt:now});
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  if(!process.argv[2])throw Error('Usage: node tools/fixtures/project-manual-fixture.mjs <output.html>');
  const manual=await createManualFixture();await writeFile(process.argv[2],manual.html);process.stdout.write(JSON.stringify({bytes:manual.blob.size,summary:manual.summary})+'\n');
}
