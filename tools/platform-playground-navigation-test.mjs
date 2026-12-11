import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createPlaygroundOrbit} from '../web/platform/v3/playground/orbit.js';
import {setPlaygroundCamera} from '../web/platform/v3/playground/scene.js';
import {createPlaygroundNavigator} from '../web/platform/v3/playground/navigator.js';

function fixture(aspect) {
  const root=new THREE.Group();
  root.rotation.set(.2,-.3,0);
  const group=new THREE.Group();
  root.add(group);
  const layer={group,preset:{camera:{eyeM:[8,9,10],targetM:[0,0,-4]}},vehicleScale:1};
  const camera=new THREE.PerspectiveCamera(46,aspect,5,180_000);
  let view;
  setPlaygroundCamera(camera,layer,'overview');
  const canvas=new EventTarget(),document=new EventTarget();
  canvas.style={};
  canvas.getRootNode=()=>document;
  const orbit=createPlaygroundOrbit({camera,canvas,root,onChange:next=>{view=next;}});
  orbit.update({view:layer.preset.camera,enabled:true});
  return {camera,layer,orbit,getView:()=>view};
}

const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,`${actual} != ${expected}`);
const distance=view=>Math.hypot(...view.eyeM.map((value,axis)=>value-view.targetM[axis]));

test('zoom changes scene camera distance and survives a subsequent render or resize frame',t=>{
  const {camera,layer,orbit,getView}=fixture(1.6);
  t.after(()=>orbit.dispose());
  const before=orbit.getView();
  assert.equal(orbit.zoom(.5),true);
  const zoomed=getView();
  zoomed.targetM.forEach((value,axis)=>close(value,before.targetM[axis]));
  close(distance(zoomed),distance(before)/2);
  setPlaygroundCamera(camera,layer,'overview',null,{view:zoomed});
  orbit.update({view:zoomed,enabled:true});
  orbit.getView().eyeM.forEach((value,axis)=>close(value,zoomed.eyeM[axis]));
});

test('portrait frames fit an initial overview once and retain the user’s chosen camera',t=>{
  const {camera,layer,orbit,getView}=fixture(.6);
  t.after(()=>orbit.dispose());
  orbit.zoom(.8);
  const selected=getView();
  for(let frame=0;frame<8;frame++) {
    setPlaygroundCamera(camera,layer,'overview',null,{view:selected});
    orbit.update({view:selected,enabled:true});
    orbit.getView().eyeM.forEach((value,axis)=>close(value,selected.eyeM[axis]));
  }
  orbit.deactivate();
  assert.equal(orbit.zoom(.5),false);
});

test('free flight consumes vertical scroll as movement and ignores horizontal-only scroll',t=>{
  const win=new EventTarget(),doc=new EventTarget(),canvas=new EventTarget();
  win.AbortController=AbortController;
  doc.defaultView=win;
  canvas.ownerDocument=doc;
  canvas.style={};
  canvas.focus=()=>{};
  const navigator=createPlaygroundNavigator({canvas});
  t.after(()=>navigator.dispose());
  const scroll=(deltaY,deltaMode=0)=>{
    const event=new Event('wheel',{cancelable:true});
    Object.assign(event,{deltaY,deltaMode});
    canvas.dispatchEvent(event);
    return event;
  };
  navigator.activate({positionM:[0,1,0],rotationDeg:[0,0,0]});
  assert.equal(scroll(-100).defaultPrevented,true);
  const forward=navigator.getPose();
  assert.ok(forward.positionM[2]<0);
  assert.deepEqual(forward.positionM.slice(0,2),[0,1]);
  scroll(0);
  assert.deepEqual(navigator.getPose(),forward);
  scroll(10,1);
  assert.ok(navigator.getPose().positionM[2]>forward.positionM[2]);
  navigator.deactivate();
  const stopped=navigator.getPose();
  scroll(-100);
  assert.deepEqual(navigator.getPose(),stopped);
});

test('a distant look target does not clip nearby tunnel walls from an interior observer',()=>{
  const camera=new THREE.PerspectiveCamera(46,2.4,5,180_000);
  const layer={group:new THREE.Group(),preset:{camera:{eyeM:[0,1.5,0],targetM:[0,1.5,-190]}}};
  setPlaygroundCamera(camera,layer,'overview',null,{view:layer.preset.camera});
  const frustum=new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  assert.equal(frustum.containsPoint(new THREE.Vector3(2250,1500,-3000)),true);
  assert.equal(camera.near,5);
});
