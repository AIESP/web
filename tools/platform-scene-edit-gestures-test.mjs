import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {normalizeAssemblyPoses,scenePointerIntent,createSceneEditGestures,dragOnCameraPlane} from '../web/platform/scene-edit-gestures.js';

test('modifier intent has priority over model controls while flat framebuffer keeps its input role',()=>{
  for(const role of ['orbit','button','touch','encoder','potentiometer','unsupported']){
    assert.equal(scenePointerIntent({hit:true,role,altKey:true}),'orbit');assert.equal(scenePointerIntent({hit:true,role,shiftKey:true}),'pan');assert.equal(scenePointerIntent({hit:true,role,shiftKey:true,altKey:true}),'orbit');
    assert.equal(scenePointerIntent({hit:true,role}),role==='orbit'?'object':'input');assert.equal(scenePointerIntent({hit:true,role,altKey:true,flat:true}),'input');
  }
  assert.equal(scenePointerIntent({}),'input');assert.equal(scenePointerIntent({altKey:true}),'orbit');
});

test('object grip starts beyond six CSS pixels and terminates exactly once for release/cancel/blur',()=>{
  const calls=[],controller=createSceneEditGestures({onBegin:g=>calls.push(['begin',g.kind]),onMove:(g,p)=>calls.push(['move',g.kind,p.dx,p.dy]),onEnd:(g,c)=>calls.push(['end',g.kind,c])});
  controller.down({pointerId:1,x:10,y:20,kind:'object'});controller.move({pointerId:1,x:16,y:20});assert.equal(calls.length,0);controller.up(1);assert.equal(calls.length,0,'stationary clicks have no pose callback');
  controller.down({pointerId:2,x:0,y:0,kind:'object'});assert.equal(controller.down({pointerId:3,x:1,y:1,kind:'pan'}),false);controller.move({pointerId:3,x:90,y:90});assert.equal(calls.length,0);controller.move({pointerId:2,x:8,y:3});assert.deepEqual(calls,[['begin','object'],['move','object',8,3]]);controller.move({pointerId:2,x:10,y:4});controller.up(2,false);controller.up(2,true);assert.deepEqual(calls.at(-1),['end','object',false]);assert.equal(controller.current,null);
  for(const kind of ['object','orbit','pan']){controller.down({pointerId:4,x:0,y:0,kind});controller.move({pointerId:4,x:9,y:0});controller.release();assert.deepEqual(calls.at(-1),['end',kind,true]);assert.equal(controller.current,null);}
});

test('absolute root poses are cloned, bounded and independent of 2D graph positions',()=>{
  const input={'device:host':[10,-20,5],copy:[90,50,0]},copy=normalizeAssemblyPoses(input);copy.copy[0]=100;assert.equal(input.copy[0],90);assert.deepEqual(normalizeAssemblyPoses(),{});
  for(const bad of [[],null,{a:[0,0]},{a:[Infinity,0,0]},{a:[0,0,10001]},Object.fromEntries(Array.from({length:34},(_,i)=>[i,[0,0,0]]))])assert.throws(()=>normalizeAssemblyPoses(bad));
});

test('camera-plane grip follows actual ray projection through a transformed parent without changing CAD orientation',()=>{
  const camera=new THREE.PerspectiveCamera(32,800/600,.1,5000);camera.position.set(50,20,500);camera.lookAt(50,20,0);camera.setViewOffset(800,600,40,-20,800,600);camera.updateMatrixWorld();
  const parent=new THREE.Group();parent.rotation.set(.2,-.3,.1);parent.position.set(20,10,5);parent.updateMatrixWorld();const inverse=parent.matrixWorld.clone().invert(),origin=new THREE.Vector3(10,20,30),world=origin.clone().applyMatrix4(parent.matrixWorld),rect={left:100,top:30,width:800,height:600},projected=world.clone().project(camera),x=rect.left+(projected.x+1)*400,y=rect.top+(1-projected.y)*300;
  const first=dragOnCameraPlane(camera,rect,world,x,y);assert.ok(first.distanceTo(world)<1e-7);const next=dragOnCameraPlane(camera,rect,world,x+60,y-40),newLocal=origin.clone().add(next.clone().applyMatrix4(inverse).sub(first.clone().applyMatrix4(inverse))),result=newLocal.clone().applyMatrix4(parent.matrixWorld).project(camera);assert.ok(Math.abs((result.x-projected.x)*400-60)<1e-7);assert.ok(Math.abs((result.y-projected.y)*300-40)<1e-7);assert.equal(dragOnCameraPlane(camera,{width:0,height:0},world,x,y),null);
});
