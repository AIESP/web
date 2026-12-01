import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerDisplayGeometry,createManufacturerModel} from '../web/platform/manufacturer-model.js';
import {createPlateShape} from '../web/platform/plate-geometry.js';
const square=(x,y,half=.5)=>[[x-half,y-half],[x+half,y-half],[x+half,y+half],[x-half,y+half]];
const ring=(x,y,r,n)=>Array.from({length:n},(_,i)=>[x+r*Math.cos(i*2*Math.PI/n),y+r*Math.sin(i*2*Math.PI/n)]);
const hole=square(2,1),rectangle={sizeMm:[10,8],holesMm:[hole]};
function at(geometry,x,y){const material=new THREE.MeshBasicMaterial(),mesh=new THREE.Mesh(geometry,material),hits=new THREE.Raycaster(new THREE.Vector3(x,y,10),new THREE.Vector3(0,0,-1)).intersectObject(mesh);material.dispose();return hits[0]||null;}
function uvMatchesPanel(g,[w,h]){const p=g.getAttribute('position'),uv=g.getAttribute('uv');for(let i=0;i<p.count;i++){assert.ok(Math.abs(uv.getX(i)-THREE.MathUtils.clamp((p.getX(i)+w/2)/w,0,1))<1e-7);assert.ok(Math.abs(uv.getY(i)-THREE.MathUtils.clamp((p.getY(i)+h/2)/h,0,1))<1e-7);assert.equal(p.getZ(i),0);}}
function area(g){const p=g.getAttribute('position'),index=g.getIndex();let sum=0;for(let i=0;i<index.count;i+=3){const a=new THREE.Vector3().fromBufferAttribute(p,index.getX(i)),b=new THREE.Vector3().fromBufferAttribute(p,index.getX(i+1)),c=new THREE.Vector3().fromBufferAttribute(p,index.getX(i+2));sum+=b.sub(a).cross(c.sub(a)).length()/2;}return sum;}
function digest(g){const h=createHash('sha256');for(const key of Object.keys(g.attributes).sort()){const a=g.getAttribute(key);h.update(key);h.update(Buffer.from(a.array.buffer,a.array.byteOffset,a.array.byteLength));}const i=g.getIndex();if(i)h.update(Buffer.from(i.array.buffer,i.array.byteOffset,i.array.byteLength));return h.digest('hex');}

test('an off-centre display hole has no face; both sides of its boundary and outer frame raycast correctly',()=>{
 const g=createManufacturerDisplayGeometry(rectangle);
 assert.equal(at(g,2,1),null);assert.equal(at(g,1.501,1),null);assert.equal(at(g,2.499,1),null);assert.equal(at(g,2,.501),null);assert.equal(at(g,2,1.499),null);
 for(const [x,y]of [[1.499,1],[2.501,1],[2,.499],[2,1.501],[0,0],[4.999,0],[-4.999,0],[0,3.999],[0,-3.999]])assert.ok(at(g,x,y),`${x},${y} remains display`);
 for(const [x,y]of [[5.001,0],[-5.001,0],[0,4.001],[0,-4.001]])assert.equal(at(g,x,y),null);
 assert.ok(Math.abs(area(g)-79)<1e-7);uvMatchesPanel(g,[10,8]);g.dispose();
});

test('round, maximum-radius capsule and circle outlines keep their real curved edges around holes',()=>{
 for(const display of [{sizeMm:[10,8],cornerRadiusMm:1.2},{sizeMm:[10,8],cornerRadiusMm:4},{sizeMm:[8,8],cornerRadiusMm:4},{sizeMm:[10,10],shape:'circle'}]){
  const holesMm=[ring(1,0,.6,48)],g=createManufacturerDisplayGeometry({...display,holesMm});
  assert.equal(at(g,1,0),null);assert.ok(at(g,0,0));assert.ok(at(g,-3.5,0));assert.equal(at(g,display.sizeMm[0]/2-.001,display.sizeMm[1]/2-.001),null);
  uvMatchesPanel(g,display.sizeMm);g.dispose();
 }
});

test('multiple holes and either winding are genuine cutouts; UVs stay in full-panel pixel coordinates',()=>{
 for(const reverse of [false,true]){
  const holesMm=[hole,ring(-2,-1,.4,48)].map(h=>reverse?[...h].reverse():h),input={sizeMm:[10,8],cornerRadiusMm:1,holesMm},before=JSON.stringify(input),g=createManufacturerDisplayGeometry(input);
  assert.equal(at(g,2,1),null);assert.equal(at(g,-2,-1),null);assert.equal(JSON.stringify(input),before,'Contour normalization never mutates source data');
  for(const [x,y]of [[0,0],[-3,2],[3,-2]]){const hit=at(g,x,y);assert.ok(hit);assert.ok(Math.abs(hit.uv.x-(x+5)/10)<1e-7);assert.ok(Math.abs(hit.uv.y-(y+4)/8)<1e-7);}
  uvMatchesPanel(g,[10,8]);g.dispose();
 }
});

test('a non-square circle with a hole retains the legacy circular UV and full texture height',()=>{
 const legacy=createManufacturerDisplayGeometry({sizeMm:[10,8],shape:'circle'}),cut=createManufacturerDisplayGeometry({sizeMm:[10,8],shape:'circle',holesMm:[square(1,0,.4)]});
 assert.equal(at(cut,1,0),null);
 for(const [x,y]of [[0,4.5],[0,-4.5],[3,2],[-3,-2]]){
  const reference=at(legacy,x,y),hit=at(cut,x,y);assert.ok(reference&&hit);
  assert.ok(Math.abs(hit.uv.x-reference.uv.x)<1e-7);assert.ok(Math.abs(hit.uv.y-reference.uv.y)<1e-7);
  assert.ok(Math.abs(hit.uv.y-(y+5)/10)<1e-7,'Circle UV follows its actual diameter, not the unrelated declared height');
 }
 assert.ok(Math.abs(at(cut,0,4.5).uv.y-.95)<1e-7);assert.ok(Math.abs(at(cut,0,-4.5).uv.y-.05)<1e-7);
 uvMatchesPanel(cut,[10,10]);legacy.dispose();cut.dispose();
});

test('strict plate shape contract rejects malformed, touching, crossing, nested and out-of-bounds display holes',()=>{
 const badRings=[null,[],[[0,0],[1,0]],[[0,0],[1,0],[0,0]],[[0,0],[1,0],[2,0]],[[0,0],[1,1],[0,1],[1,0]],[[0,0],[1,0],[NaN,1]],[[0,0],[1,0],[1,Infinity]],[[0,0],[1,0],[5001,1]],[[0,0],[1,0],[1,1,0]],[[0,0],[1,0],[1,1],[0,0]]];
 for(const h of badRings)assert.throws(()=>createManufacturerDisplayGeometry({sizeMm:[10,8],holesMm:[h]}),/Invalid plate (outline|holes)/);
 const badHoles=[null,{},'hole',[square(5,0)],[square(4.5,0)],[square(0,0,1),square(1,0,1)],[square(0,0,1),square(0,0,.5)],[square(0,0),square(1,0)]];
 for(const holesMm of badHoles)assert.throws(()=>createManufacturerDisplayGeometry({sizeMm:[10,8],holesMm}),/Invalid plate holes/);
 for(const display of [{sizeMm:[10,8],cornerRadiusMm:2,holesMm:[square(4.5,3.5,.2)]},{sizeMm:[10,10],shape:'circle',holesMm:[square(4,4,.2)]}])assert.throws(()=>createManufacturerDisplayGeometry(display),/Invalid plate holes/,'A hole inside bounding rectangle but outside curved contour is rejected');
 for(const sizeMm of [null,[],[10],[10,8,1],[-1,8],[10,0],[NaN,8],[10,Infinity],[5001,8]])assert.throws(()=>createManufacturerDisplayGeometry({sizeMm,holesMm:[hole]}),/Invalid perforated display dimensions/);
 for(const cornerRadiusMm of [-1,5,NaN,Infinity,'1',null])assert.throws(()=>createManufacturerDisplayGeometry({sizeMm:[10,8],cornerRadiusMm,holesMm:[hole]}),/Invalid rounded display dimensions/);
 // Reusing the exported plate validator means depth is not faked for a planar display.
 assert.ok(createPlateShape({outlineMm:square(0,0,3),holesMm:[square(0,0)]}).holes.length===1);
});

test('display holes share the plate contour and aggregate vertex limits',()=>{
 assert.throws(()=>createManufacturerDisplayGeometry({sizeMm:[10,8],holesMm:Array.from({length:65},()=>hole)}),/Invalid plate holes/);
 assert.throws(()=>createManufacturerDisplayGeometry({sizeMm:[10,8],holesMm:[ring(0,0,1,1025)]}),/Invalid plate outline/);
 assert.throws(()=>createManufacturerDisplayGeometry({sizeMm:[100,100],holesMm:Array.from({length:5},(_,i)=>ring(i*4,0,1,900))}),/Invalid plate holes/);
});

test('undeclared holes and explicit empty holes retain frozen legacy attributes, indices, UVs and geometry types',()=>{
 const fixtures=[
  [{sizeMm:[10,8]},'75d7423a5a7e300ff804624dbb2a93aadb75698d25b5516722065d21403662c6','PlaneGeometry'],
  [{sizeMm:[10,8],cornerRadiusMm:0},'75d7423a5a7e300ff804624dbb2a93aadb75698d25b5516722065d21403662c6','PlaneGeometry'],
  [{sizeMm:[10,8],cornerRadiusMm:1.2},'d76195a904cebeb649f55a23df3d3643c4af668866c0e779476aef025ddc83c5','ShapeGeometry'],
  [{sizeMm:[10,8],cornerRadiusMm:4},'be958d1789d08e29f73b6cc33bcb583aa9a720b9d4315f46255ce4e45cc6216b','ShapeGeometry'],
  [{sizeMm:[10,10],shape:'circle'},'fcd6a3803e6de330d32daea6d593bdd7f413a05564a4283d7f90d964a864d320','CircleGeometry'],
  [{sizeMm:[10,8],shape:'circle'},'fcd6a3803e6de330d32daea6d593bdd7f413a05564a4283d7f90d964a864d320','CircleGeometry'],
 ];
 // These digests were independently captured from the pre-change factory's
 // position/normal/UV/index raw typed-array bytes, not generated by this code.
 for(const [display,expected,type]of fixtures)for(const holesMm of [undefined,[]]){const g=createManufacturerDisplayGeometry({...display,...(holesMm===undefined?{}:{holesMm})});assert.equal(g.type,type);assert.equal(digest(g),expected);g.dispose();}
});

test('production manufacturer loader keeps the live texture and transforms while rays pass through a display hole',async()=>{
 const nativeFetch=globalThis.fetch,texture=new THREE.Texture(),data=new Float32Array([-30,-30,-1,0,0,1,-29,-30,-1,0,0,1,-30,-29,-1,0,0,1]);let model;
 const metadata={unit:'mm',strideFloats:6,binary:'geometry.bin',parts:[{name:'source-fixture',byteOffset:0,vertexCount:3}],presentation:{screen:{...rectangle,positionMm:[3,4,5],rotation:[0,.2,0]}}};
 try{
  globalThis.fetch=async url=>new Response(String(url).includes('model.json')?JSON.stringify(metadata):data.buffer);
  model=createManufacturerModel({id:'synthetic-hole-fixture',model:{url:'./assets/synthetic-hole-fixture/model.json'},display:{width:100,height:80}},texture);await model.ready;model.group.updateMatrixWorld(true);
  assert.equal(model.screen.material.map,texture);assert.deepEqual(model.screen.position.toArray(),[3,4,5]);
  const normal=new THREE.Vector3(0,0,1).transformDirection(model.screen.matrixWorld),shoot=(x,y)=>{const at=model.screen.localToWorld(new THREE.Vector3(x,y,0));return new THREE.Raycaster(at.clone().addScaledVector(normal,10),normal.clone().negate()).intersectObject(model.screen)[0];};
  assert.equal(shoot(2,1),undefined);const hit=shoot(0,0);assert.ok(hit);assert.ok(Math.abs(hit.uv.x-.5)<1e-7&&Math.abs(hit.uv.y-.5)<1e-7);
 }finally{globalThis.fetch=nativeFetch;model?.dispose();texture.dispose();}
});
