import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createNaturalReefCave,naturalReefCaveContacts,naturalReefCaveSurface} from '../web/platform/v3/playground/natural-reef-cave.js';
import {waterBedHeight} from '../web/platform/v3/playground/water-course.js';
import {scanPlaygroundLidar} from '../web/platform/v3/playground/sensors.js';

const cave=createNaturalReefCave(waterBedHeight),contacts=naturalReefCaveContacts(cave);
let cached;
const skin=()=>cached??=naturalReefCaveSurface(cave);

test('natural reef has a closed continuous skin, including the inner bore and open side branch',()=>{
  const surface=skin(),vertices=surface.positions.length/3,edges=new Map();
  assert.ok(surface.positions.every(Number.isFinite)&&surface.normals.every(Number.isFinite));
  assert.ok(vertices<250_000,'bounded one-time surface generation');
  let maxFieldError=0;
  for(let i=0;i<vertices;i++) {
    const p=surface.positions.subarray(i*3,i*3+3),n=surface.normals.subarray(i*3,i*3+3);
    maxFieldError=Math.max(maxFieldError,Math.abs(cave.field(...p)));
    assert.ok(Math.abs(Math.hypot(...n)-1)<1e-5);
  }
  assert.ok(maxFieldError<cave.visualResolutionM,'skin stays within one extraction cell of its geology field');
  for(let i=0;i<surface.indices.length;i+=3)for(const [a,b] of [
    [surface.indices[i],surface.indices[i+1]],[surface.indices[i+1],surface.indices[i+2]],
    [surface.indices[i+2],surface.indices[i]],
  ]) {
    assert.ok(a<vertices&&b<vertices);
    const edge=Math.min(a,b)*vertices+Math.max(a,b);edges.set(edge,(edges.get(edge)??0)+1);
  }
  assert.ok([...edges.values()].every(count=>count===2),'each surface edge belongs to exactly two triangles');
  const sideY=waterBedHeight(-135)+3.5;
  for(let x=116;x<=136;x+=.2)assert.ok(cave.field(x,sideY,-135)>0,'side branch remains real empty space');
  for(let z=-108;z>=-161;z-=.2)assert.ok(cave.field(...cave.throughPoint(z))>0,'main bore remains real empty space');
  assert.ok(cave.field(115,waterBedHeight(-135)+10,-135)<0,'the top is actual solid reef');
});

test('visible reef skin stays within ten centimetres of the same sampled contact envelopes',()=>{
  const surface=skin(),{minM,maxM}=cave.bounds,h=cave.contactResolutionM;
  const count=minM.map((value,axis)=>Math.ceil((maxM[axis]-value)/h));
  const step=count.map((value,axis)=>(maxM[axis]-minM[axis])/value),rows=new Map();
  for(const box of contacts.filter(item=>item.role==='reef-cave-rock')) {
    const iy0=Math.round((box.positionM[1]-box.sizeM[1]/2+.003-minM[1])/step[1]);
    const iy1=Math.round((box.positionM[1]+box.sizeM[1]/2-.003-minM[1])/step[1])-1;
    const iz=Math.round((box.positionM[2]-minM[2])/step[2]-.5);
    for(let iy=iy0;iy<=iy1;iy++) {
      const key=iz*count[1]+iy;if(!rows.has(key))rows.set(key,[]);rows.get(key).push(box);
    }
  }
  let worstGap=0;
  for(let i=0;i<surface.positions.length;i+=3) {
    const px=surface.positions[i],py=surface.positions[i+1],pz=surface.positions[i+2];
    const iy=Math.floor((py-minM[1])/step[1]),iz=Math.floor((pz-minM[2])/step[2]);
    let nearest=Infinity;
    for(let z=iz-1;z<=iz+1;z++)for(let y=iy-1;y<=iy+1;y++)for(const box of rows.get(z*count[1]+y)??[]) {
      const dx=Math.max(0,Math.abs(px-box.positionM[0])-box.sizeM[0]/2);
      const dy=Math.max(0,Math.abs(py-box.positionM[1])-box.sizeM[1]/2);
      const dz=Math.max(0,Math.abs(pz-box.positionM[2])-box.sizeM[2]/2);
      nearest=Math.min(nearest,Math.hypot(dx,dy,dz));
    }
    worstGap=Math.max(worstGap,nearest);
  }
  assert.ok(worstGap<.10,'largest visible-skin gap is '+worstGap+' m');
  assert.ok(contacts.every(item=>item.solid&&item.naturalSurface&&item.resolutionM===.50));
});

test('geometric scans hit the sampled geology and preserve a clear side exit',()=>{
  const z=-126,at=cave.throughPoint(z),sensor={id:'reef-scan',type:'lidar',samples:1,channels:1,horizontalFovDeg:1,maxRangeM:20};
  function scan(eye,target) {
    const matrix=new THREE.Matrix4().lookAt(new THREE.Vector3(...eye),new THREE.Vector3(...target),new THREE.Vector3(0,1,0));
    return scanPlaygroundLidar({objects:contacts},sensor,{positionM:eye,rotation:new THREE.Quaternion().setFromRotationMatrix(matrix).toArray()});
  }
  const wall=scan(at,[at[0]+10,at[1],z]);assert.ok(wall.objectIds[0]?.startsWith('reef-cave-'));
  let visualWall=0;while(visualWall<10&&cave.field(at[0]+visualWall,at[1],z)>0)visualWall+=.01;
  assert.ok(wall.rangesM[0]<=visualWall+.1&&visualWall-wall.rangesM[0]<1.1,'contact range uses a bounded conservative envelope');
  const eye=[122,waterBedHeight(-135)+3.5,-135],exit=scan(eye,[140,eye[1],-135]);
  assert.equal(exit.objectIds[0],null,'a visible side opening must not have a hidden collision cap');
});
