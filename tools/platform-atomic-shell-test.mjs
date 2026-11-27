// Independent geometry checks for the source-visible Atom mating return.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';

const ids=['m5stack-atomic-portabc-a130','m5stack-atomic-rs485-a131','m5stack-atomic-rs232-a136','m5stack-atomic-tfcard-a135','m5stack-atomic-canbus-a103'];
function checkClosed(mesh){
  const p=mesh.geometry.attributes.position,edges=new Map();
  const vertex=i=>[p.getX(i),p.getY(i),p.getZ(i)].map(n=>Math.round(n*1e5)).join(',');
  for(let i=0;i<p.count;i+=3)for(const [a,b]of [[i,i+1],[i+1,i+2],[i+2,i]]){
    const x=vertex(a),y=vertex(b);assert.notEqual(x,y,'No collapsed edge');
    const key=x<y?`${x}/${y}`:`${y}/${x}`,entry=edges.get(key)||{count:0,direction:0};entry.count++;entry.direction+=x<y?1:-1;edges.set(key,entry);
  }
  assert.equal([...edges.values()].filter(e=>e.count!==2||e.direction!==0).length,0,'Hood must be a closed, consistently wound manifold');
}

test('five ATOMIC hoods retain concave Atom returns, real apertures and supported paper',async()=>{
  const original={fetch:globalThis.fetch,document:globalThis.document,texture:THREE.TextureLoader.prototype.loadAsync};
  try{
    globalThis.fetch=async url=>new Response(await readFile(new URL(url)));
    globalThis.document={createElement:()=>({getContext:()=>({fillRect(){},fillText(){}})})};
    THREE.TextureLoader.prototype.loadAsync=async()=>new THREE.Texture();
    for(const id of ids){
      const model=createManufacturerModel({id,model:{url:`./assets/${id}/model.json`}},null);
      try{
        await model.ready;model.group.updateMatrixWorld(true);const hood=model.parts['hood-top'];checkClosed(hood);
        const ray=(x,y,objects=[hood])=>new THREE.Raycaster(new THREE.Vector3(x,y,40),new THREE.Vector3(0,0,-1)).intersectObjects(objects,true);
        assert.ok(ray(11.5,-.5).length&&ray(-11.5,-.5).length,`${id}: curved shoulders must extend around Atom corners`);
        assert.equal(ray(0,-.5).length,0,'The center must remain open for the Atom');
        assert.equal(ray(11.5,-1.1).length,0,'Do not replace the concave return by a rectangular protrusion');
        assert.equal(ray(11.9,23.9).length,0,'Rear corner walls must follow the rounded cap');
        assert.equal(ray(0,12,[hood]).filter(h=>h.point.z<16).length,0,'No concealed solid fill beneath the roof');
        for(const[x,y]of[[-8,-4],[8,-4],[0,-11.9]]){
          assert.equal(ray(x,y,[model.parts['pcb-main']]).length,0,'The retained native template has a real bore');
          assert.equal(ray(x,y,[model.parts['pcb-photo-face']]).length,0,'Photo backing must not close a native through-hole');
        }
        const paper=model.parts['top-paper'];if(paper){
          assert.equal(ray(-10.7,1.3,[paper]).length,0,'No square white backing beneath transparent paper corners');
          assert.ok(ray(0,12,[paper]).length);assert.ok(!model.group.userData.shellMeshes.includes(paper));
        }
        if(id==='m5stack-atomic-portabc-a130')assert.equal(ray(-4.671,5.501).length,0,'Source-measured ventilation bore stays open');
        const originalPosition=hood.position.clone();model.group.userData.inspection.setProgress(1);assert.equal(hood.position.z,originalPosition.z+24);
        model.group.userData.inspection.setProgress(0);assert.deepEqual(hood.position,originalPosition,'Exact inspection reset');
        const size=new THREE.Box3().setFromObject(model.group).getSize(new THREE.Vector3()).toArray();[24,48,17.5].forEach((v,i)=>assert.ok(Math.abs(size[i]-v)<.03));
      }finally{model.dispose();}
    }
  }finally{globalThis.fetch=original.fetch;globalThis.document=original.document;THREE.TextureLoader.prototype.loadAsync=original.texture;}
});
