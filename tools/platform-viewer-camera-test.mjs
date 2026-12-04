import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {frameAssembly,inferPortViewDirection,planPortCameraOrientation,planVisiblePortCamera,updateAssemblyClipNear,VIEWER_FRAMING_NEAR} from '../web/platform/viewer-camera.js';
import {createPinchGesture} from '../web/platform/viewer-gestures.js';
import {pickVisibleSurface,visibleRaycastMaterial} from '../web/platform/scene-interaction.js';

function projected(root,camera){
  const box=new THREE.Box2(),point=new THREE.Vector3();
  root.traverseVisible(mesh=>{if(!mesh.isMesh)return;const positions=mesh.geometry.getAttribute('position');for(let i=0;i<positions.count;i++){point.fromBufferAttribute(positions,i).applyMatrix4(mesh.matrixWorld).project(camera);box.expandByPoint(new THREE.Vector2(point.x,point.y));}});
  return box;
}
function visibleSamples(root,orientation,samples){
 const before=root.quaternion.clone();root.quaternion.copy(orientation);root.updateMatrixWorld(true);const camera=new THREE.PerspectiveCamera(32,1,2,3000);frameAssembly(camera,root);
 try{for(const sample of samples){const target=new THREE.Vector3(...sample).applyMatrix4(root.matrixWorld),delta=target.clone().sub(camera.position),distance=delta.length();assert.equal(new THREE.Raycaster(camera.position,delta.normalize(),0,distance-.001).intersectObjects(root.children,true).length,0);}}
 finally{root.quaternion.copy(before);root.updateMatrixWorld(true);}
}
test('a closed thin opaque cover must not disappear inside the mouth endpoint tolerance',()=>{
 const root=new THREE.Group(),body=new THREE.Mesh(new THREE.BoxGeometry(20,20,2),new THREE.MeshBasicMaterial({side:THREE.DoubleSide})),cover=new THREE.Mesh(new THREE.BoxGeometry(22,22,.1),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));body.position.z=-1;cover.position.z=.1;root.add(body,cover);
 assert.equal(planVisiblePortCamera(root,[0,0,0],[0,0,1]).clear,false,'a cover only0.05mm in front still hides the source mouth');
 cover.position.x=40;assert.equal(planVisiblePortCamera(root,[0,0,0],[0,0,1]).clear,true,'moving the actual cover exposes the mouth without changing its source position');
 for(const object of [body,cover]){object.geometry.dispose();object.material.dispose();}
});
test('camera and control rays respect an actual texture cutout but retain a separate opaque cover',()=>{
 const root=new THREE.Group(),pixels=new Uint8Array(3*3*4).fill(255);pixels[(1*3+1)*4+3]=0;
 const map=new THREE.DataTexture(pixels,3,3);map.flipY=true;
 const paper=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({map,alphaTest:.5,side:THREE.DoubleSide})),cover=new THREE.Mesh(new THREE.BoxGeometry(22,22,.1),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));paper.position.z=.1;cover.position.set(40,0,.3);root.add(paper,cover);root.updateMatrixWorld(true);
 const ray=new THREE.Raycaster(new THREE.Vector3(0,0,10),new THREE.Vector3(0,0,-1),0,9.999);
 assert.equal(ray.intersectObject(paper)[0].object,paper,'unfiltered triangle ray hits the paper carrier');assert.equal(pickVisibleSurface(ray,root),null,'the rendered centre texel is transparent');
 assert.equal(planVisiblePortCamera(root,[0,0,0],[0,0,1]).clear,true);
 cover.position.x=0;assert.equal(planVisiblePortCamera(root,[0,0,0],[0,0,1]).clear,false,'a real cover behind the cutout still blocks every candidate');
 assert.equal(pickVisibleSurface(ray,root).object,cover);
 const edgeHit={object:paper,uv:new THREE.Vector2(.05,.05)};assert.equal(visibleRaycastMaterial(edgeHit),true,'opaque printed texels still block');
 map.offset.set(.5,0);assert.equal(visibleRaycastMaterial({object:paper,uv:new THREE.Vector2(.5,.5)}),true,'texture UV transforms are retained');
 for(const mesh of [paper,cover]){mesh.geometry.dispose();mesh.material.dispose();}map.dispose();
});
test('seeing a connector tongue counts as seeing that port, while a separate thin cover still blocks it',()=>{
 const root=new THREE.Group(),socket=new THREE.Group();socket.userData.kind='connector-visual';const tongue=new THREE.Mesh(new THREE.BoxGeometry(2,2,.1),new THREE.MeshBasicMaterial({side:THREE.DoubleSide})),body=new THREE.Mesh(new THREE.BoxGeometry(20,20,2),new THREE.MeshBasicMaterial({side:THREE.DoubleSide})),cover=new THREE.Mesh(new THREE.BoxGeometry(22,22,.1),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));tongue.position.z=.1;body.position.z=-1;cover.position.set(40,0,.3);socket.add(tongue);root.add(socket,body,cover);
 assert.equal(planVisiblePortCamera(root,[0,0,0],[0,0,1],{target:socket}).clear,true,'the visible tongue belongs to the selected port');
 cover.position.x=0;assert.equal(planVisiblePortCamera(root,[0,0,0],[0,0,1],{target:socket}).clear,false,'the first surface is a distinct closed cover');
 for(const mesh of [tongue,body,cover]){mesh.geometry.dispose();mesh.material.dispose();}
});
test('port camera avoids an opaque base while preserving geometry, joints and the model horizontal plane',()=>{
 const root=new THREE.Group(),head=new THREE.Mesh(new THREE.BoxGeometry(20,10,10),new THREE.MeshBasicMaterial()),base=new THREE.Mesh(new THREE.BoxGeometry(30,5,15),new THREE.MeshBasicMaterial());base.position.y=-15;root.add(head,base);
 const before=root.children.map(o=>({position:o.position.toArray(),rotation:o.quaternion.toArray(),visible:o.visible,geometry:o.geometry,material:o.material})),point=new THREE.Vector3(0,-5,0),normal=new THREE.Vector3(0,-1,0),planned=planVisiblePortCamera(root,point,normal),direction=new THREE.Vector3(0,0,1).applyQuaternion(planned.orientation.clone().invert()),ray=new THREE.Raycaster(point,direction,.3);
 assert.equal(planned.clear,true);assert.ok(planned.tested>1,'ideal bottom view is blocked by the separate base');assert.equal(ray.intersectObjects(root.children,false).length,0);assert.ok(direction.dot(normal)>.15,'candidate remains on the outward side');assert.ok(new THREE.Vector3(0,1,0).applyQuaternion(planned.orientation).y>0);
 for(const [i,o]of root.children.entries()){assert.deepEqual(o.position.toArray(),before[i].position);assert.deepEqual(o.quaternion.toArray(),before[i].rotation);assert.equal(o.visible,before[i].visible);assert.equal(o.geometry,before[i].geometry);assert.equal(o.material,before[i].material);o.geometry.dispose();o.material.dispose();}
});
test('port camera checks the mouth edges instead of accepting a clear centre alone',()=>{
 const root=new THREE.Group(),head=new THREE.Mesh(new THREE.BoxGeometry(20,10,10),new THREE.MeshBasicMaterial()),blocker=new THREE.Mesh(new THREE.BoxGeometry(4,5,15),new THREE.MeshBasicMaterial());blocker.position.set(6,-15,0);root.add(head,blocker);
 const point=[0,-5,0],normal=[0,-1,0],samples=[];for(const x of [-4.8,0,4.8])for(const z of [-.4,0,.4])samples.push([x,-5,z]);
 const centre=planVisiblePortCamera(root,point,normal),whole=planVisiblePortCamera(root,point,normal,{samples});assert.equal(centre.tested,1);assert.equal(whole.clear,true);assert.equal(whole.samples,9);assert.ok(whole.tested>1);
 visibleSamples(root,whole.orientation,samples);
 for(const mesh of root.children){mesh.geometry.dispose();mesh.material.dispose();}
});
test('port camera uses the framed perspective eye for off-centre ports and leaves the live root untouched',()=>{
 const root=new THREE.Group(),body=new THREE.Mesh(new THREE.BoxGeometry(100,60,4),new THREE.MeshBasicMaterial({side:THREE.DoubleSide})),lip=new THREE.Mesh(new THREE.BoxGeometry(1,8,1),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));body.position.set(45,0,-3);lip.position.set(.65,0,4);root.add(body,lip);
 const point=new THREE.Vector3(0,0,0),normal=new THREE.Vector3(0,0,1),before=root.quaternion.clone();
 for(const aspect of [.46,1,2.2])for(const fill of [.86,.92]){
  const planned=planVisiblePortCamera(root,point,normal,{aspect,fill});assert.equal(planned.clear,true);assert.deepEqual(root.quaternion.toArray(),before.toArray());
  root.quaternion.copy(planned.orientation);root.updateMatrixWorld(true);const camera=new THREE.PerspectiveCamera(32,aspect,2,3000);frameAssembly(camera,root,{fill});const target=point.clone().applyMatrix4(root.matrixWorld),delta=target.clone().sub(camera.position),distance=delta.length(),ray=new THREE.Raycaster(camera.position,delta.normalize(),0,distance-.001);assert.equal(ray.intersectObjects([body,lip],false).length,0,'chosen finite camera sees the source mouth');root.quaternion.copy(before);
 }
 for(const object of [body,lip]){object.geometry.dispose();object.material.dispose();}
});
test('vertical ports can be viewed from the rear hemisphere when a broad base blocks the front',()=>{
 const root=new THREE.Group(),head=new THREE.Mesh(new THREE.BoxGeometry(20,10,10),new THREE.MeshBasicMaterial({side:THREE.DoubleSide})),base=new THREE.Mesh(new THREE.BoxGeometry(120,10,100),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));base.position.set(0,-15,45);root.add(head,base);
 const point=new THREE.Vector3(0,-5,0),normal=new THREE.Vector3(0,-1,0),result=planVisiblePortCamera(root,point,normal),direction=new THREE.Vector3(0,0,1).applyQuaternion(result.orientation.clone().invert());assert.equal(result.clear,true);assert.ok(direction.z<0,'the planner must search beyond the front azimuth sector');assert.ok(direction.dot(normal)>.15);assert.ok(new THREE.Vector3(0,1,0).applyQuaternion(result.orientation).y>0);
 root.quaternion.copy(result.orientation);root.updateMatrixWorld(true);const camera=new THREE.PerspectiveCamera(32,1,2,3000);frameAssembly(camera,root);const target=point.clone().applyMatrix4(root.matrixWorld),delta=target.clone().sub(camera.position),distance=delta.length();assert.equal(new THREE.Raycaster(camera.position,delta.normalize(),0,distance-.001).intersectObjects([head,base],false).length,0);
 for(const object of [head,base]){object.geometry.dispose();object.material.dispose();}
});
test('asymmetric CAD stays centred and fits portrait, landscape and immersive viewports after rotation',()=>{
  const assembly=new THREE.Group(),body=new THREE.Mesh(new THREE.BoxGeometry(68,121,7),new THREE.MeshBasicMaterial());body.position.set(72,-35,11);assembly.add(body);
  for(const aspect of [.46,1,2.2])for(const fill of [.86,.92])for(const angles of [[-.13,-.25,.025],[.3,1.3,.1],[-.4,3.4,.3]]){
    assembly.rotation.set(...angles);const camera=new THREE.PerspectiveCamera(32,aspect,2,3000);frameAssembly(camera,assembly,{fill});
    const box=projected(assembly,camera),center=box.getCenter(new THREE.Vector2()),size=box.getSize(new THREE.Vector2());
    assert.ok(center.length()<1e-6,`centred for aspect ${aspect}: ${center.toArray()}`);
    assert.ok(Math.max(size.x,size.y)<=fill*2+.03);
    assert.ok(Math.max(size.x,size.y)>fill*1.75,'model fills the limiting screen dimension');
    assert.ok(camera.position.z>2);
  }
});
test('hidden helpers do not shrink or offset the device; zoom preserves projected centring',()=>{
  const root=new THREE.Group(),mesh=new THREE.Mesh(new THREE.BoxGeometry(50,70,6),new THREE.MeshBasicMaterial());root.add(mesh);
  const camera=new THREE.PerspectiveCamera(32,1.5,2,3000);frameAssembly(camera,root);const initial=camera.position.clone();
  const hidden=new THREE.Group();hidden.visible=false;const helper=new THREE.Mesh(new THREE.BoxGeometry(1000,1000,1000),new THREE.MeshBasicMaterial());hidden.position.x=-900;hidden.add(helper);root.add(hidden);frameAssembly(camera,root);assert.deepEqual(camera.position.toArray(),initial.toArray());
  const before=projected(root,camera).getSize(new THREE.Vector2());frameAssembly(camera,root,{zoom:.75});const after=projected(root,camera);assert.ok(after.getSize(new THREE.Vector2()).y>before.y);assert.ok(after.getCenter(new THREE.Vector2()).length()<1e-6);
});

test('repeated framing does not feed adaptive clipping back into eye distance or the projected outline',()=>{
 const root=new THREE.Group(),body=new THREE.Mesh(new THREE.BoxGeometry(68,121,27),new THREE.MeshBasicMaterial());body.position.set(72,-35,11);root.add(body);
 assert.equal(VIEWER_FRAMING_NEAR,2,'framing and port navigation retain their original 2mm guard');
 try{
  for(const aspect of [.46,1,2.2])for(const zoom of [.4,1,3])for(const angles of [[0,0,0],[.3,1.3,.1],[-.4,3.4,.3]]){
   root.rotation.set(...angles);const reference=new THREE.PerspectiveCamera(32,aspect,2,3000),camera=new THREE.PerspectiveCamera(32,aspect,600,3000);frameAssembly(reference,root,{zoom});
   const outline=projected(root,reference),position=reference.position.toArray(),quaternion=reference.quaternion.toArray(),far=reference.far,view={...reference.view};
   for(let i=0;i<10;i++){
    frameAssembly(camera,root,{zoom});
    assert.deepEqual(camera.position.toArray(),position,'neither a previous model near nor the adaptive near moves the eye');assert.deepEqual(camera.quaternion.toArray(),quaternion);assert.equal(camera.far,far);assert.deepEqual(camera.view,view);
    const actual=projected(root,camera);assert.ok(actual.min.distanceTo(outline.min)<1e-12&&actual.max.distanceTo(outline.max)<1e-12,'x/y coverage and view-offset centring stay fixed');
   }
  }
 }finally{body.geometry.dispose();body.material.dispose();}
});

test('focused framing still keeps a real attachment in front of the near plane',()=>{
 const root=new THREE.Group(),focus=new THREE.Mesh(new THREE.BoxGeometry(100,80,6),new THREE.MeshBasicMaterial()),attachment=new THREE.Mesh(new THREE.BoxGeometry(2,6,2),new THREE.MeshBasicMaterial());root.add(focus);
 const reference=new THREE.PerspectiveCamera(32,1,2,3000);frameAssembly(reference,focus);attachment.position.z=reference.position.z-30;root.add(attachment);
 const camera=new THREE.PerspectiveCamera(32,1,2,3000),before={position:attachment.position.toArray(),geometry:attachment.geometry,material:attachment.material};
 try{
  frameAssembly(camera,focus,{clipRoot:root});assert.deepEqual(camera.position.toArray(),reference.position.toArray(),'focus still decides framing');assert.ok(camera.near>2&&camera.near<29,'precision improves while preserving the closer attachment');
  assert.ok(reference.near>31,'focus-only clipping would remove this attachment, so the fixture distinguishes the two roots');
  const vertices=attachment.geometry.getAttribute('position'),point=new THREE.Vector3();for(let i=0;i<vertices.count;i++){point.fromBufferAttribute(vertices,i).applyMatrix4(attachment.matrixWorld).project(camera);assert.ok(point.z>-1&&point.z<1,'every actual attachment vertex survives depth clipping');}
  assert.deepEqual(attachment.position.toArray(),before.position);assert.equal(attachment.geometry,before.geometry);assert.equal(attachment.material,before.material);
 }finally{for(const mesh of [focus,attachment]){mesh.geometry.dispose();mesh.material.dispose();}}
});

test('draw-time clipping includes visible lines and follows object transforms without reframing the eye',()=>{
 const root=new THREE.Group();root.position.set(10,-3,0);
 const body=new THREE.Mesh(new THREE.BoxGeometry(8,8,4),new THREE.MeshBasicMaterial()),carrier=new THREE.Group(),line=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-2,0,0),new THREE.Vector3(2,0,0)]),new THREE.LineBasicMaterial());carrier.position.z=45;carrier.add(line);root.add(body,carrier);
 const hidden=new THREE.Group();hidden.visible=false;hidden.add(new THREE.Mesh(new THREE.BoxGeometry(100,100,1),new THREE.MeshBasicMaterial()));hidden.position.z=59;root.add(hidden);
 const zero=new THREE.Mesh(new THREE.BoxGeometry(100,100,.1),new THREE.MeshBasicMaterial({transparent:true,opacity:0}));zero.position.z=59;root.add(zero);
 const invisible=new THREE.Mesh(new THREE.BoxGeometry(100,100,.1),new THREE.MeshBasicMaterial({visible:false}));invisible.position.z=59;root.add(invisible);
 const camera=new THREE.PerspectiveCamera(47,1.8,2,9000);camera.position.set(10,-3,60);camera.lookAt(10,-3,0);camera.zoom=1.3;camera.setViewOffset(640,480,17,-9,640,480);camera.updateMatrixWorld();
 const before={position:camera.position.toArray(),quaternion:camera.quaternion.toArray(),fov:camera.fov,aspect:camera.aspect,zoom:camera.zoom,far:camera.far,view:{...camera.view}},xy=[0,4,8,12,1,5,9,13].map(i=>camera.projectionMatrix.elements[i]);
 try{
  updateAssemblyClipNear(camera,root);assert.ok(Math.abs(camera.near-7.5)<1e-10,'the visible line15mm from the eye, rather than the58mm-away body or hidden geometry, controls depth clearance');
  carrier.position.z=-20;updateAssemblyClipNear(camera,root);assert.ok(Math.abs(camera.near-29)<1e-10,'a line moved away before a draw no longer limits clipping');
  root.scale.z=2;root.position.z=2;updateAssemblyClipNear(camera,root);assert.ok(Math.abs(camera.near-27)<1e-10,'parent transforms are updated even without frameAssembly');
  assert.deepEqual({position:camera.position.toArray(),quaternion:camera.quaternion.toArray(),fov:camera.fov,aspect:camera.aspect,zoom:camera.zoom,far:camera.far,view:{...camera.view}},before);
  for(const [n,i]of [0,4,8,12,1,5,9,13].entries())assert.ok(Math.abs(camera.projectionMatrix.elements[i]-xy[n])<1e-12,'only depth projection coefficients may change');
 }finally{root.traverse(object=>{object.geometry?.dispose();for(const material of [].concat(object.material||[]))material.dispose();});}
});

test('eye-crossing bounds and an empty assembly restore the original safe clip defaults',()=>{
 const root=new THREE.Group(),body=new THREE.Mesh(new THREE.BoxGeometry(10,10,10),new THREE.MeshBasicMaterial());root.add(body);
 const camera=new THREE.PerspectiveCamera(39,1.2,.01,9000);camera.position.set(0,0,2);camera.lookAt(0,0,0);camera.setViewOffset(640,480,17,-9,640,480);
 try{
  updateAssemblyClipNear(camera,root);assert.equal(camera.near,2,'a box crossing the eye cannot provide a positive gap');assert.equal(camera.far,9000);
  body.position.z=-100;updateAssemblyClipNear(camera,root);assert.ok(camera.near>2,'the preceding model really changes clip state');
  root.remove(body);updateAssemblyClipNear(camera,root);assert.equal(camera.near,2);assert.equal(camera.far,9000,'a draw-only update leaves the far contract alone');
  assert.equal(frameAssembly(camera,root),null);assert.deepEqual(camera.position.toArray(),[0,0,158]);assert.equal(camera.near,2);assert.equal(camera.far,3000);assert.ok(!camera.view?.enabled);
  assert.ok(new THREE.Vector3().applyMatrix4(camera.matrixWorldInverse).distanceTo(new THREE.Vector3(0,0,-158))<1e-10,'the restored eye also updates its inverse matrix');
 }finally{body.geometry.dispose();body.material.dispose();}
});

test('two fingers zoom after releasing guest input and do not resume a stale single-finger gesture',()=>{
  const calls=[],pinch=createPinchGesture({onStart:()=>calls.push('release'),onScale:value=>calls.push(value)});
  assert.equal(pinch.down(1,0,0),false);assert.equal(pinch.move(1,5,0),false);
  assert.equal(pinch.down(2,105,0),true);assert.deepEqual(calls,['release']);
  assert.equal(pinch.move(2,205,0),true);assert.deepEqual(calls,['release',2]);
  assert.equal(pinch.up(2),true);assert.equal(pinch.move(1,20,0),true);assert.equal(calls.length,2);
  assert.equal(pinch.up(1),true);assert.equal(pinch.active,false);assert.equal(pinch.down(3,0,0),false);
  pinch.down(4,0,0);pinch.move(4,0,0);assert.ok(calls.every(value=>value==='release'||Number.isFinite(value)));
  pinch.reset();assert.equal(pinch.active,false);assert.equal(pinch.move(4,40,0),false);
});

test('planPortCameraOrientation turns any port normal toward the camera without gimbal singularities',()=>{
  const z=new THREE.Vector3(0,0,1),y=new THREE.Vector3(0,1,0),x=new THREE.Vector3(1,0,0);
  const cases=[
    ['front',[0,0,1]],['back',[0,0,-1]],['right',[1,0,0]],['left',[-1,0,0]],
    ['bottom',[0,-1,0]],['top',[0,1,0]],['oblique-45',[Math.SQRT1_2,-Math.SQRT1_2,0]],
    ['oblique-3d',[.5,-.5,Math.SQRT1_2]],
  ];
  for(const [label,raw]of cases){
    const q=planPortCameraOrientation(raw);
    assert.ok(q&&[q.x,q.y,q.z,q.w].every(Number.isFinite),`${label}: finite quaternion`);
    assert.ok(Math.abs(q.length()-1)<1e-6,`${label}: unit quaternion`);
    const n=new THREE.Vector3(...raw).normalize(),turned=n.clone().applyQuaternion(q);
    assert.ok(turned.dot(z)>0.85,`${label}: port normal faces +Z camera (dot=${turned.dot(z).toFixed(3)})`);
    if(Math.abs(n.y)<=0.82){
      const up=y.clone().applyQuaternion(q);
      assert.ok(up.y>Math.sqrt(1-n.y*n.y)*0.82&&Math.abs(up.x)<0.3,`${label}: device stays upright without sideways roll (up=${up.toArray().map(v=>v.toFixed(3))})`);
    }else{
      assert.ok(x.clone().applyQuaternion(q).x>0.85,`${label}: top/bottom tilt preserves horizontal +X orientation`);
    }
  }
  for(let phi=-80;phi<=80;phi+=20)for(let theta=0;theta<360;theta+=30){
    const rPhi=phi*Math.PI/180,rTheta=theta*Math.PI/180;
    const n=new THREE.Vector3(Math.cos(rPhi)*Math.sin(rTheta),Math.sin(rPhi),Math.cos(rPhi)*Math.cos(rTheta));
    const q=planPortCameraOrientation(n);
    assert.ok(Math.abs(q.length()-1)<1e-6);
    assert.ok(n.clone().applyQuaternion(q).dot(z)>0.85);
  }
  const schematic=planPortCameraOrientation(null,{schematic:true});
  assert.ok(Math.abs(schematic.length()-1)<1e-6);
  assert.ok(z.clone().applyQuaternion(schematic).dot(z)>0.85);
});

test('position-only port views account for thin models, corners, scale and missing directions',()=>{
  const size=[80,128,12],cases=[
    [[0,.6,-5.85],[0,0,-1]],[[39.65,-15.25,-1.7],[1,0,0]],
    [[-15,-64,-2.15],[0,-1,0]],[[0,62,0],[0,1,0]],
    [[-39.9,1,-1.2],[-1,0,0]],[[0,0,5.9],[0,0,1]],
  ];
  for(const [offset,expected]of cases)for(const scale of [.001,1,1000]){
    const p=offset.map(n=>n*scale),s=size.map(n=>n*scale),normal=new THREE.Vector3(...expected),direction=inferPortViewDirection(p,s);
    assert.ok(direction.dot(normal)>.99,'nearest model face, independent of absolute millimetres');
    const q=planPortCameraOrientation(null,{offset:p,size:s});
    assert.ok(normal.applyQuaternion(q).z>.9,'a position alone is sufficient to turn the port side toward the camera');
  }
  const corner=inferPortViewDirection([40,0,6],size);assert.ok(Math.abs(corner.x-corner.z)<1e-8,'corners show both faces');
  assert.equal(inferPortViewDirection([0,0,0],size),null);
  assert.equal(inferPortViewDirection([NaN,0,0],size),null);
  for(const options of [{offset:[0,0,0],size},{offset:[Infinity,0,0],size},{offset:[-40,0,0],size,schematic:true}]){
    const q=planPortCameraOrientation(null,options);assert.ok(Math.abs(q.length()-1)<1e-8);assert.ok(new THREE.Vector3(0,0,1).applyQuaternion(q).z>.9,'unknown and schematic locations retain a front view');
  }
});

test('port views use the model horizontal plane after arbitrary root rotations',()=>{
  for(const angles of [[0,0,0],[.7,-1.1,.4],[Math.PI/2,0,0],[0,0,Math.PI]]){
    const rotation=new THREE.Quaternion().setFromEuler(new THREE.Euler(...angles)),up=new THREE.Vector3(0,1,0).applyQuaternion(rotation),front=new THREE.Vector3(0,0,1).applyQuaternion(rotation);
    for(const raw of [[1,0,0],[0,0,-1],[0,1,0],[0,-1,0],[.3,.5,.8]]){
      const n=new THREE.Vector3(...raw).normalize(),expected=planPortCameraOrientation(n),actual=planPortCameraOrientation(n.clone().applyQuaternion(rotation),{up,front});
      assert.ok(actual.clone().multiply(rotation).angleTo(expected)<1e-6,'turning is invariant under the model root transform');
      assert.ok(up.clone().applyQuaternion(actual).y>0,'model up never flips below the horizon');
    }
  }
});
