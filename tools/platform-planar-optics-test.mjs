import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createAirOpticalCourse} from '../web/platform/v3/playground/air-optical-course.js';
import {createPlanarOptics,reflectedCamera} from '../web/platform/v3/playground/planar-optics.js';
import {createAirPlayground} from '../web/platform/v3/playground/air.js';
import {AIR_OPTICAL_SCENARIO_GROUPS} from '../web/platform/v3/playground/air-optical-scenarios.js';

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
const ned=([x,y,z])=>[-z,x,-y];

test('optical observations refer to built rooms and leave the measured result unset',()=>{
  const zones=new Set(createAirOpticalCourse().zones.map(zone=>zone.id));
  assert.equal(AIR_OPTICAL_SCENARIO_GROUPS.length,2);
  const tasks=AIR_OPTICAL_SCENARIO_GROUPS.flatMap(group=>group.scenarios);
  assert.equal(tasks.length,8);assert.equal(new Set(tasks.map(task=>task.id)).size,8);
  for(const task of tasks){assert.ok(zones.has(task.zoneId));assert.equal(task.passed,undefined);
    assert.deepEqual(task.requirements,['controller','sensor']);assert.ok(task.metrics.every(Boolean));}
});

test('optical rooms contain real panes, empty doors and a traversable flight route',()=>{
  const course=createAirOpticalCourse(),flight=createAirPlayground({id:'air'},{preset:course});
  assert.equal(course.zones.length,3);
  assert.equal(new Set(course.objects.map(item=>item.id)).size,course.objects.length);
  for(const zone of course.zones) {
    assert.equal(flight.contact(ned(zone.spawn.positionM),[0,0,0]),false,zone.id);
    for(const pane of course.objects.filter(item=>item.optics?.roomId===zone.id)) {
      assert.equal(pane.solid,true);assert.ok(pane.optics.thicknessM>0);
      assert.deepEqual(pane.optics.normalLocal,[0,0,1]);
    }
  }
  for(const route of course.routes)for(let index=1;index<route.pointsM.length;index++) {
    const a=route.pointsM[index-1],b=route.pointsM[index],steps=Math.ceil(a.reduce((sum,v,i)=>sum+(v-b[i])**2,0)**.5/.25);
    for(let i=0;i<=steps;i++)assert.equal(flight.contact(ned(a.map((v,axis)=>v+(b[axis]-v)*i/steps)),[0,0,0]),false,route.id);
  }
  const glass=course.objects.find(item=>item.id==='air-transparent-room-sidewall--1');
  const point=ned(glass.positionM);
  assert.equal(flight.contact(point,[0,0,0]),true,'a transparent pane is still solid');
});

test('a reflected camera mirrors eye and direction and preserves the original lens between bounces',()=>{
  const pane=new THREE.Mesh(new THREE.PlaneGeometry(10,10));pane.position.z=-2;
  const camera=new THREE.PerspectiveCamera(55,1.8,.01,1000);camera.position.set(3,4,5);camera.lookAt(1,2,-4);
  const reflection=reflectedCamera(camera,pane);
  assert.ok(reflection);close(reflection.camera.position.x,3);close(reflection.camera.position.y,4);
  close(reflection.camera.position.z,-9);
  const direction=camera.getWorldDirection(new THREE.Vector3()),other=reflection.camera.getWorldDirection(new THREE.Vector3());
  close(direction.x,other.x);close(direction.y,other.y);close(direction.z,-other.z);
  assert.deepEqual(reflection.camera.userData.planarBaseProjection.elements,camera.projectionMatrix.elements);
  assert.notDeepEqual(reflection.camera.projectionMatrix.elements,camera.projectionMatrix.elements,'oblique near clip is active');
  const rear=pane.clone();rear.position.z=10;rear.rotation.y=Math.PI;rear.updateMatrixWorld();
  const second=reflectedCamera(reflection.camera,rear);
  assert.ok(second);assert.deepEqual(second.camera.userData.planarBaseProjection.elements,camera.projectionMatrix.elements);
  const behind=camera.clone();behind.position.z=-3;behind.updateMatrixWorld();assert.equal(reflectedCamera(behind,pane),null);
});

function fixture(scale=1) {
  const scene=new THREE.Scene(),root=new THREE.Group();scene.add(root);
  root.scale.setScalar(scale);
  const objects=[
    {id:'a',shape:'box',sizeM:[12,10,.04],positionM:[0,5,-5],rotationRad:[0,0,0],optical:'mirror',optics:{normalLocal:[0,0,1]}},
    {id:'b',shape:'box',sizeM:[12,10,.04],positionM:[0,5,5],rotationRad:[0,Math.PI,0],optical:'mirror',optics:{normalLocal:[0,0,1]}},
    {id:'glass',shape:'box',sizeM:[4,5,.024],positionM:[-5,3,0],rotationRad:[0,0,0],optical:'glass'},
  ];
  const meshes=new Map();for(const item of objects){const mesh=new THREE.Mesh(new THREE.BoxGeometry(...item.sizeM),new THREE.MeshStandardMaterial());
    mesh.position.fromArray(item.positionM);mesh.rotation.fromArray(item.rotationRad);root.add(mesh);meshes.set(item.id,mesh);}
  root.updateMatrixWorld(true);
  const camera=new THREE.PerspectiveCamera(85,1,.01*scale,100*scale);camera.position.set(1*scale,4*scale,1*scale);camera.lookAt(0,4*scale,-5*scale);
  camera.updateMatrixWorld();
  const optics=createPlanarOptics({root,meshes,objects,maxPasses:4,maxBounces:2,minProjectedPixels:0});
  let target={name:'original'},viewport=new THREE.Vector4(2,3,400,300),scissor=new THREE.Vector4(4,5,200,250),scissorTest=true;
  const renderer={xr:{enabled:true},shadowMap:{autoUpdate:true,needsUpdate:true},autoClear:false,state:{buffers:{depth:{setMask(){}}}},
    getRenderTarget:()=>target,setRenderTarget:value=>{target=value;},getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
    getViewport:out=>out.copy(viewport),setViewport:(...args)=>{viewport=args.length===1?args[0].clone():new THREE.Vector4(...args);},
    getScissor:out=>out.copy(scissor),setScissor:value=>{scissor=value.clone();},getScissorTest:()=>scissorTest,setScissorTest:value=>{scissorTest=value;},
    clear(){},render(){
      scene.traverse(node=>{if(node.material?.uniforms?.reflectionMap){
        assert.notEqual(node.material.uniforms.reflectionMap.value,target?.texture,'no bound mirror samples its active framebuffer');
      }});
    }};
  return {scene,root,camera,meshes,optics,renderer,read:()=>({target,viewport,scissor,scissorTest})};
}

test('bounded reflections never sample the active target and restore capture state after a failure',()=>{
  const f=fixture(),before=f.read(),originalMaterial=f.meshes.get('a').material;
  assert.throws(()=>f.optics.render({...f,draw(){throw Error('capture failed');}}),/capture failed/);
  assert.deepEqual(f.read(),before);assert.equal(f.renderer.xr.enabled,true);
  assert.equal(f.renderer.shadowMap.autoUpdate,true);assert.equal(f.renderer.shadowMap.needsUpdate,true);
  assert.equal(f.renderer.autoClear,false);assert.ok(f.optics.status.passes>0);assert.ok(f.optics.status.passes<=4);
  assert.equal(f.optics.status.bounces,2);
  assert.equal(f.meshes.get('glass').material.transmission,.96);assert.equal(f.meshes.get('glass').material.opacity,1);
  assert.equal(f.meshes.get('glass').material.transparent,false);
  for(const mesh of f.meshes.values())assert.equal(mesh.visible,true);
  f.optics.dispose();assert.notEqual(f.meshes.get('a').material,originalMaterial,'the original pre-optical backing is restored');
  f.optics.dispose();assert.equal(f.optics.status.targets,0);
});

test('millimetre scene conversion scales attenuation but does not double-scale local glass thickness',()=>{
  const f=fixture(1000),material=f.meshes.get('glass').material;
  close(material.thickness,.024);close(material.attenuationDistance,24000);
  f.optics.render({...f,draw:()=>f.renderer.render(f.scene,f.camera)});
  assert.equal(f.optics.status.bounces,2);assert.ok(f.optics.status.passes<=4);
  f.optics.dispose();
});
