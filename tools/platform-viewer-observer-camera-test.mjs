import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createViewerObserverCamera,visibleObserverBounds,OBSERVER_FOV_MIN,OBSERVER_FOV_MAX} from '../web/platform/viewer-observer-camera.js';
import {measureViewerScale} from '../web/platform/viewer-scale.js';

const close=(actual,expected,tolerance=1e-8)=>assert.ok(Math.abs(actual-expected)<=tolerance,`${actual} != ${expected}`);
const closeVector=(actual,expected)=>actual.forEach((value,axis)=>close(value,expected[axis]));
const boxCorners=box=>{
  const points=[];
  for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z])points.push(new THREE.Vector3(x,y,z));
  return points;
};
const distance=view=>new THREE.Vector3(...view.eyeMm).distanceTo(new THREE.Vector3(...view.targetMm));
function mesh(size=[100,70,40]) {return new THREE.Mesh(new THREE.BoxGeometry(...size),new THREE.MeshBasicMaterial());}
function fixture(size=[100,70,40]) {
  const root=new THREE.Group(),body=mesh(size),ground=mesh([10000,.1,10000]);
  ground.userData.framingIgnore=true;ground.userData.pickIgnore=true;ground.position.y=-size[1]/2;
  root.add(body,ground);
  const camera=new THREE.PerspectiveCamera(40,1.6,2,3000);
  camera.position.set(0,0,200);camera.lookAt(0,0,0);camera.updateMatrixWorld();
  const changes=[],observer=createViewerObserverCamera({camera,onChange:(view,reason)=>changes.push({view,reason})});
  observer.resize(800,500);
  observer.setContext('device',{root,up:'y'});
  const dispose=()=>{observer.dispose();root.traverse(object=>{object.geometry?.dispose();object.material?.dispose();});};
  return {root,body,ground,camera,observer,changes,dispose};
}
function assertFits(box,camera,fill=.86) {
  for(const point of boxCorners(box)){
    const projected=point.project(camera);
    assert.ok(Math.abs(projected.x)<=fill+1e-7,`x=${projected.x} fits`);
    assert.ok(Math.abs(projected.y)<=fill+1e-7,`y=${projected.y} fits`);
    assert.ok(projected.z>-1&&projected.z<1,`z=${projected.z} survives clipping`);
  }
}

test('observation changes actual camera matrices and never changes the body or its horizontal reference',t=>{
  const {root,body,ground,camera,observer,dispose}=fixture();t.after(dispose);
  root.rotation.set(.25,-.1,.05);root.updateWorldMatrix(true,true);
  observer.setContext('authored',{root,up:'y'});
  const before={root:root.matrixWorld.toArray(),body:body.matrixWorld.toArray(),ground:ground.matrixWorld.toArray()};
  const groundNormal=new THREE.Vector3(0,1,0).transformDirection(ground.matrixWorld);
  let cameraMatrix=camera.matrixWorld.toArray();
  for(const operate of [()=>observer.orbit({dx:112,dy:37}),()=>observer.pan({dx:35,dy:-18}),()=>observer.dolly(.55),()=>observer.look({dx:42,dy:-28}),()=>observer.move({forward:1,right:1,up:.5,distanceMm:20})]){
    assert.equal(operate(),true);root.updateWorldMatrix(true,true);
    assert.notDeepEqual(camera.matrixWorld.toArray(),cameraMatrix);cameraMatrix=camera.matrixWorld.toArray();
    assert.deepEqual(root.matrixWorld.toArray(),before.root);
    assert.deepEqual(body.matrixWorld.toArray(),before.body);
    assert.deepEqual(ground.matrixWorld.toArray(),before.ground);
    close(new THREE.Vector3(0,1,0).transformDirection(ground.matrixWorld).dot(groundNormal),1);
    assert.ok(camera.quaternion.toArray().every(Number.isFinite));
    assert.ok(camera.up.dot(groundNormal)>.999999,'the physical up remains the horizon reference');
  }
});

test('framing covers a 0.1m device and a many-metre assembly in portrait/landscape and Y/Z-up frames',t=>{
  const {root,body,camera,observer,dispose}=fixture();t.after(dispose);
  for(const size of [[100,70,40],[6500,2300,4500]]){
    body.geometry.dispose();body.geometry=new THREE.BoxGeometry(...size);body.position.set(size[0]*.4,-size[1]*.2,size[2]*.3);
    root.rotation.set(.3,-.2,.12);
    for(const aspect of [.45,1,2.4])for(const up of ['y','z'])for(const fov of [OBSERVER_FOV_MIN,40,OBSERVER_FOV_MAX]){
      observer.resize(aspect*500,500);observer.setFov(fov);
      observer.setContext(`${size[0]}:${aspect}:${up}:${fov}`,{root,up,restore:false});
      assertFits(visibleObserverBounds(root),camera);
      assert.ok(camera.near>0&&camera.far>camera.near);
      assert.ok(camera.far>distance(observer.getView()));
    }
  }
});

test('visible bounds omit hidden, transparent, helper subtrees and include displaced instances',t=>{
  const {root,body,observer,dispose}=fixture();t.after(dispose);
  const initial=visibleObserverBounds(root);
  const ignored=new THREE.Group(),hidden=new THREE.Group(),transparent=mesh([5000,5000,5000]);
  ignored.userData.framingIgnore=true;ignored.add(mesh([10000,10000,10000]));hidden.visible=false;hidden.add(mesh([9000,9000,9000]));
  transparent.material.transparent=true;transparent.material.opacity=0;root.add(ignored,hidden,transparent);
  assert.deepEqual(visibleObserverBounds(root),initial);
  const instanced=new THREE.InstancedMesh(new THREE.BoxGeometry(10,10,10),new THREE.MeshBasicMaterial(),2);
  instanced.setMatrixAt(0,new THREE.Matrix4().makeTranslation(300,0,0));instanced.setMatrixAt(1,new THREE.Matrix4().makeTranslation(-200,0,0));root.add(instanced);
  const bounds=visibleObserverBounds(root);assert.equal(bounds.min.x,-205);assert.equal(bounds.max.x,305);
  body.position.y=900;observer.updateBounds();assert.ok(observer.getBounds().max.y>=935);
});

test('pan follows screen pixels and dolly changes actual perspective distance without rebuilding geometry',t=>{
  const {root,body,camera,observer,dispose}=fixture();t.after(dispose);
  const center=visibleObserverBounds(root).getCenter(new THREE.Vector3()),before=center.clone().project(camera),geometry=body.geometry;
  const initial=observer.getView();observer.pan({dx:80,dy:35,height:500});
  const after=center.clone().project(camera);close(after.x-before.x,2*80/800);close(after.y-before.y,-2*35/500);
  close(distance(observer.getView()),distance(initial));
  const oldDistance=distance(observer.getView());observer.dolly(.25);close(distance(observer.getView()),oldDistance*.25);
  assert.equal(body.geometry,geometry);
  observer.dolly(1e-30);assert.ok(distance(observer.getView())>0);
  observer.dolly(1e30);assert.ok(distance(observer.getView())<1e8);
});

test('repeated zoom-out and old saved orbits keep a usable scale without a fixed millimetre cap',t=>{
  for(const size of [[320,150,80],[32000,15000,8000]]){
    const {camera,observer,dispose}=fixture(size);t.after(dispose);
    for(const [width,height,fov] of [[800,500,32],[400,900,15],[800,500,110]]){
      observer.resize(width,height);observer.setFov(fov);observer.fit();
      const scale=()=>measureViewerScale(camera,new THREE.Vector3(),{width,height});
      const initial=scale();
      // 60 ordinary 120-pixel wheel events once changed 5 cm to 50000 cm.
      for(let n=0;n<60;n++)observer.dolly(Math.exp(.0015*120));
      const far=scale(),view=observer.getView(),radius=distance(view);
      close(Math.hypot(...size)/far.mmPerPixel/Math.min(width,height),.05,1e-7);
      assert.equal(observer.dolly(1.25),false);
      if(size[0]===320&&fov===32){assert.equal(initial.label,'5 cm');assert.equal(far.label,'200 cm');}
      const legacy={...view,eyeMm:[12,-8,Math.hypot(...size)*10000],targetMm:[12,-8,0]};
      observer.suspend();assert.equal(observer.setSavedViews({device:legacy}),true);
      observer.setContext('device');
      close(distance(observer.getView()),radius);
      closeVector(observer.getView().targetMm,legacy.targetMm);
      closeVector(observer.getView().quaternion,view.quaternion);
      close(distance(observer.getSavedViews().device),radius);
      assert.equal(observer.fit(),true);close(scale().mmPerPixel,initial.mmPerPixel);
    }
  }
});

test('orbit zoom limits preserve free flight, explicit ranges and the scroll direction after a FOV change',t=>{
  const {observer,dispose}=fixture();t.after(dispose);
  observer.dolly(1e6);
  const far=distance(observer.getView());
  observer.setFov(110);assert.equal(observer.dolly(1.25),false);close(distance(observer.getView()),far);
  observer.dolly(.8);close(distance(observer.getView()),far*.8);
  const flight={...observer.getView(),mode:'free',eyeMm:[0,0,500000]};
  assert.equal(observer.setView(flight),true);closeVector(observer.getView().eyeMm,flight.eyeMm);
  observer.setContext('explicit',{maxDistanceMm:50000});observer.dolly(1e6);
  close(distance(observer.getView()),50000);
  observer.setContext('device');assert.equal(observer.getView().mode,'free');closeVector(observer.getView().eyeMm,flight.eyeMm);
});

test('free look preserves eye, free movement preserves view direction and strafe uses the root horizon',t=>{
  const {camera,observer,dispose}=fixture();t.after(dispose);
  observer.setContext('z-up',{up:'z',forward:[0,-1,0],restore:false});
  const eye=observer.getView().eyeMm;observer.look({dx:80,dy:-30});closeVector(observer.getView().eyeMm,eye);
  assert.equal(observer.getView().mode,'free');
  const direction=camera.getWorldDirection(new THREE.Vector3()),before=observer.getView();
  observer.move({right:1,distanceMm:12});
  closeVector(camera.getWorldDirection(new THREE.Vector3()).toArray(),direction.toArray());
  close(observer.getView().eyeMm[2],before.eyeMm[2]);
  observer.move({up:1,distanceMm:9});close(observer.getView().eyeMm[2],before.eyeMm[2]+9);
  for(let step=0;step<20;step++)observer.look({dx:20,dy:-500});
  assert.ok(camera.getWorldDirection(new THREE.Vector3()).dot(new THREE.Vector3(0,0,1))<1);
  assert.ok(camera.quaternion.toArray().every(Number.isFinite));
});

test('each product/model context retains independent orbit, pan, field of view and free-flight state',t=>{
  const {root,observer,dispose}=fixture();t.after(dispose);
  observer.orbit({dx:86,dy:-20});observer.pan({dx:17,dy:23});observer.setFov(63);const device=observer.getView();
  observer.setContext('model',{root,up:'z'});observer.look({dx:25,dy:17});observer.move({forward:1,distanceMm:450});observer.setFov(81);const model=observer.getView();
  observer.setContext('device',{root,up:'y'});closeVector(observer.getView().eyeMm,device.eyeMm);closeVector(observer.getView().targetMm,device.targetMm);assert.equal(observer.getView().fov,63);assert.equal(observer.getView().context,'device');
  observer.setContext('model',{root,up:'z'});closeVector(observer.getView().eyeMm,model.eyeMm);assert.equal(observer.getView().mode,'free');assert.equal(observer.getView().fov,81);
  const saved=JSON.parse(JSON.stringify(observer.getSavedViews())),otherCamera=new THREE.PerspectiveCamera(40,1.6,2,3000),other=createViewerObserverCamera({camera:otherCamera});t.after(()=>other.dispose());
  assert.equal(other.setSavedViews(saved),true);other.setContext('model',{root});closeVector(other.getView().eyeMm,model.eyeMm);
  saved.model.eyeMm[0]=123456;assert.notEqual(other.getView().eyeMm[0],123456,'saved view results have no shared mutable arrays');
});

test('FOV/resize update projection while preserving chosen eye, target and all model transforms',t=>{
  const {root,camera,observer,dispose}=fixture();t.after(dispose);
  observer.orbit({dx:51,dy:-25});const view=observer.getView(),matrix=root.matrixWorld.toArray(),projection=camera.projectionMatrix.toArray();
  observer.setFov(999);assert.equal(camera.fov,OBSERVER_FOV_MAX);assert.notDeepEqual(camera.projectionMatrix.toArray(),projection);
  observer.setFov(-10);assert.equal(camera.fov,OBSERVER_FOV_MIN);observer.resize(350,900);
  closeVector(observer.getView().eyeMm,view.eyeMm);closeVector(observer.getView().targetMm,view.targetMm);assert.deepEqual(root.matrixWorld.toArray(),matrix);close(camera.aspect,350/900);
});

test('suspending ownership preserves device FOV and orbit while another scene borrows the same camera',t=>{
  const f=fixture();t.after(f.dispose);f.observer.orbit({dx:55,dy:22});f.observer.setFov(43);
  const before=f.observer.getView(),matrix=f.body.matrixWorld.toArray();
  f.observer.suspend();f.camera.fov=72;f.camera.position.set(5000,2000,-3000);f.camera.lookAt(0,0,0);
  assert.deepEqual(f.observer.getSavedViews().device,before);
  f.observer.setContext('models',{root:f.root,fit:false});f.observer.suspend();
  f.camera.fov=32;f.camera.position.set(0,0,200);f.camera.lookAt(0,0,0);
  f.observer.setContext('device',{root:f.root});
  assert.equal(f.observer.getView().fov,43);closeVector(f.observer.getView().eyeMm,before.eyeMm);
  closeVector(f.observer.getView().quaternion,before.quaternion);assert.deepEqual(f.body.matrixWorld.toArray(),matrix);
});

test('adopting an authored presentation preserves the actual camera quaternion and asymmetric projection offset',t=>{
  const {root,camera,observer,dispose}=fixture();t.after(dispose);
  camera.position.set(110,85,210);camera.up.set(0,1,0);camera.lookAt(5,8,0);camera.setViewOffset(800,500,7,-4,800,500);camera.updateMatrixWorld();
  const before={eye:camera.position.toArray(),quaternion:camera.quaternion.toArray(),view:{...camera.view}};
  observer.setContext('authored',{root,fit:false});
  assert.deepEqual(camera.position.toArray(),before.eye);assert.deepEqual(camera.quaternion.toArray(),before.quaternion);assert.deepEqual(camera.view,before.view);
  observer.setContext('temporary',{root,up:'z'});observer.resize(350,900);observer.setContext('authored',{root});
  closeVector(camera.position.toArray(),before.eye);closeVector(camera.quaternion.toArray(),before.quaternion);assert.deepEqual(camera.view,before.view);close(camera.aspect,350/900);
  observer.pan({dx:17,dy:-9});closeVector(camera.quaternion.toArray(),before.quaternion);assert.deepEqual(camera.view,before.view);
  observer.dolly(.8);closeVector(camera.quaternion.toArray(),before.quaternion);assert.deepEqual(camera.view,before.view);
  observer.orbit({dx:10,dy:4});assert.equal(camera.view.enabled,false);
});

test('strict finite restore rejects malformed/singular views atomically and preserves valid context metadata',t=>{
  const {camera,observer,dispose}=fixture();t.after(dispose);
  const good=observer.getView();
  for(const mutate of [
    view=>{view.eyeMm[0]=Infinity;},view=>{view.eyeMm[1]=NaN;},view=>{view.targetMm[2]=1e308;},
    view=>{view.targetMm=[...view.eyeMm];},view=>{view.up=[0,0,0];},view=>{view.up='y';},
    view=>{view.fov=Infinity;},view=>{view.fov=0;},view=>{view.fov=180;},view=>{view.mode='editing';},view=>{view.context={};},
    view=>{view.quaternion=[0,0,0,0];},view=>{view.quaternion=[0,0,Infinity,1];},
    view=>{view.viewOffset={enabled:true,fullWidth:800,fullHeight:500,width:800,height:500,offsetX:Infinity,offsetY:0};},
  ]){
    const invalid=structuredClone(good);mutate(invalid);const matrix=camera.matrixWorld.toArray(),projection=camera.projectionMatrix.toArray();
    assert.equal(observer.setView(invalid),false);assert.deepEqual(observer.getView(),good);assert.deepEqual(camera.matrixWorld.toArray(),matrix);assert.deepEqual(camera.projectionMatrix.toArray(),projection);
  }
  assert.equal(observer.setView(JSON.parse(JSON.stringify(good))),true);assert.equal(observer.getView().context,'device');
  assert.equal(observer.setSavedViews({valid:good,invalid:{...good,eyeMm:[NaN,0,0]}}),false);
  assert.equal(observer.orbit({dx:NaN}),false);assert.equal(observer.pan({dy:Infinity}),false);assert.equal(observer.look({dx:NaN}),false);assert.equal(observer.move({forward:Infinity,distanceMm:1}),false);
});

test('observation supports a camera parent transform without rotating that parent or the model',t=>{
  const {root,camera,observer,dispose}=fixture();t.after(dispose);
  const parent=new THREE.Group();parent.rotation.set(.2,.4,-.15);parent.position.set(450,-110,200);parent.add(camera);parent.updateWorldMatrix(true,true);
  observer.setContext('parent-camera',{root,up:'y',restore:false});const matrix=parent.matrixWorld.toArray();
  assertFits(visibleObserverBounds(root),camera);observer.orbit({dx:38,dy:16});observer.pan({dx:12,dy:-9});
  assert.deepEqual(parent.matrixWorld.toArray(),matrix);closeVector(camera.getWorldDirection(new THREE.Vector3()).toArray(),new THREE.Vector3(...observer.getView().targetMm).sub(camera.getWorldPosition(new THREE.Vector3())).normalize().toArray());
});
