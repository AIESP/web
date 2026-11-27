// Actual Three loader check for source-reviewed U210/U211 bottom insertion.
// Image decode is replaced; CPU/source visual review is recorded separately.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
const ids=process.argv.slice(2);
assert.equal(ids.length,2,'Pass the two reviewed passive Chain model IDs');
const base=new URL('../web/platform/',import.meta.url),results=[];
const original={fetch:globalThis.fetch,document:globalThis.document,loadAsync:THREE.TextureLoader.prototype.loadAsync};
try{
  globalThis.fetch=async url=>new Response(await readFile(new URL(url)));
  globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},fillText(){},measureText:()=>({width:10})})})};
  THREE.TextureLoader.prototype.loadAsync=async()=>new THREE.Texture();
  for(const id of ids){
    const bytes=await readFile(new URL(`assets/${id}/model.json`,base));
    const meta=JSON.parse(bytes),model=createManufacturerModel({id,model:{url:`./assets/${id}/model.json`}});
    try{
      await model.ready;model.group.updateMatrixWorld(true);
      assert.equal(Object.keys(model.connectors).length,0);
      const board=model.group.getObjectByName('pcb-main'),boardPosition=board.getWorldPosition(new THREE.Vector3());
      const ports=[];
      for(const expected of meta.bottomSocketReview.ports){
        const socket=model.group.getObjectByName(expected.id);
        assert.ok(socket,expected.id);
        const normal=new THREE.Vector3(0,0,1).transformDirection(socket.matrixWorld);
        const long=new THREE.Vector3(1,0,0).transformDirection(socket.matrixWorld);
        const center=socket.getWorldPosition(new THREE.Vector3());
        assert.ok(normal.distanceTo(new THREE.Vector3(0,0,-1))<1e-10,'Socket must open through underside');
        assert.ok(Math.abs(long.y)>1-1e-10&&Math.abs(long.x)<1e-10&&Math.abs(long.z)<1e-10,'Long side must align with Y');
        assert.ok(center.distanceTo(new THREE.Vector3(...expected.centerMm))<1e-10);
        const bounds=new THREE.Box3().setFromObject(socket),size=bounds.getSize(new THREE.Vector3());
        for(const [actual,target]of [[size.x,5.2],[size.y,10.2],[size.z,5.1],[bounds.min.z,2.5],[bounds.max.z,7.6]])assert.ok(Math.abs(actual-target)<1e-5);
        const pins=[];socket.traverse(object=>{if(/^socket-pin-\d$/.test(object.name))pins.push(object);});
        assert.equal(pins.length,4,'Open socket must retain four independent contacts');
        const relative=center.clone().sub(boardPosition);
        model.group.userData.inspection.setProgress(1);model.group.updateMatrixWorld(true);
        const moved=socket.getWorldPosition(new THREE.Vector3()).sub(board.getWorldPosition(new THREE.Vector3()));
        assert.ok(moved.distanceTo(relative)<1e-10,'Socket must remain rigid with UNKNOWN board');
        model.group.userData.inspection.setProgress(0);model.group.updateMatrixWorld(true);
        ports.push({id:expected.id,centerMm:center.toArray(),mouthNormal:normal.toArray(),longAxis:long.toArray(),boundsMm:[bounds.min.toArray(),bounds.max.toArray()],visibleContactCount:pins.length,connectedAnchor:false,rigidCarrier:'passed'});
      }
      results.push({id,modelSha256:createHash('sha256').update(bytes).digest('hex'),ports});
    }finally{model.dispose();}
  }
}finally{globalThis.fetch=original.fetch;globalThis.document=original.document;THREE.TextureLoader.prototype.loadAsync=original.loadAsync;}
console.log(JSON.stringify({method:'Actual createManufacturerModel, Three world transforms/Box3, source-reviewed bottom insertion; image decode doubles; no guest/browser/physical-fit claim',results},null,2));
