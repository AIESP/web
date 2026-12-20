import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {motionTarget,createMotionMarkers} from '../web/platform/v3/system/motion-selection.js';
import {createProductSceneBinding} from '../web/platform/v3/system/product-plant-view.js';
import {createBenchSystemSpec} from '../web/platform/v3/system/system-spec.js';
import {jointPeripheral,tracePeripheral} from '../web/platform/v3/system/peripheral-context.js';

const body=id=>({kind:'body',id}),joint=id=>({kind:'joint',id});
test('bench selection keeps rigid bodies distinct from their pivots and explicitly wired channels',()=>{
  const system=createBenchSystemSpec(),{plant}=system,before=structuredClone(system);
  for(const [bodyId,jointId,channel] of [['lever','tilt',0],['wheel','axle',1]]){
    const target=motionTarget(plant,body(bodyId),jointId==='tilt'?'axle':'tilt');
    assert.deepEqual(target,{bodyId,jointId});
    assert.deepEqual(motionTarget(plant,joint(jointId)),{bodyId:null,jointId});
    const peripheral=jointPeripheral(system,target.jointId);
    const route=tracePeripheral(system,peripheral).links.find(item=>item.jointId===target.jointId);
    assert.equal(route.childId,bodyId);
    assert.deepEqual(route.channels,[channel]);
  }
  assert.deepEqual(motionTarget(plant,body('stand')),{bodyId:'stand',jointId:'tilt'});
  assert.deepEqual(motionTarget(plant,body('ground'),'axle'),{bodyId:'ground',jointId:null});
  assert.equal(motionTarget(plant,body('axle')),null);
  assert.equal(motionTarget(plant,joint('lever')),null);
  assert.equal(motionTarget(plant,{kind:'device',id:'pwm'}),null);
  assert.deepEqual(system,before);
});

test('primary hinge wins over an outgoing or closing joint and an ambiguous support cannot invent a channel',()=>{
  const plant={bodies:['base','arm','lever','other'].map(id=>({id})),joints:[
    {id:'loop',kind:'revolute',parentId:'other',childId:'arm',closure:true},
    {id:'elbow',kind:'revolute',parentId:'arm',childId:'lever'},
    {id:'upper',kind:'revolute',parentId:'base',childId:'arm'},
    {id:'aux',kind:'revolute',parentId:'base',childId:'other'},
  ]};
  assert.deepEqual(motionTarget(plant,body('arm'),'elbow'),{bodyId:'arm',jointId:'upper'});
  assert.deepEqual(motionTarget(plant,body('base'),'elbow'),{bodyId:'base',jointId:null});
  assert.deepEqual(motionTarget(plant,body('base'),'aux'),{bodyId:'base',jointId:'aux'});
  plant.joints.push({kind:'fixed',id:'bracket',parentId:'base',childId:'bracket-shell'});
  assert.deepEqual(motionTarget(plant,joint('bracket')),{bodyId:'bracket-shell',jointId:null});
});

test('the outline follows the offset shape, the ring follows its physics anchor, and neither steals picks',t=>{
  const {plant}=createBenchSystemSpec(),binding=createProductSceneBinding(THREE,plant);
  const markers=createMotionMarkers(THREE),{outline,pivot}=markers,{group}=binding;
  t.after(()=>{markers.dispose();binding.dispose();});
  const select=item=>{
    const {bodyId,jointId}=motionTarget(plant,item);
    markers.select(group,plant.joints.find(j=>j.id===jointId),bodyId);
    group.updateMatrixWorld(true);
  };
  const close=(object,expected)=>assert.ok(object.getWorldPosition(new THREE.Vector3()).distanceTo(new THREE.Vector3(...expected))<1e-8);
  select(body('lever'));
  close(outline,[.27,.13,-.18]);close(pivot,[.22,.13,-.18]);
  const ray=new THREE.Raycaster(new THREE.Vector3(.22,.13,1),new THREE.Vector3(0,0,-1));
  assert.deepEqual(ray.intersectObjects([outline,pivot],true),[]);
  assert.equal(ray.intersectObject(group,true)[0].object.parent.name,'lever');
  binding.update({bodies:[{id:'lever',positionM:[.22,.13,-.18],rotation:[0,0,Math.SQRT1_2,Math.SQRT1_2]}]});
  group.updateMatrixWorld(true);
  close(outline,[.22,.18,-.18]);close(pivot,[.22,.13,-.18]);
  select(body('wheel'));assert.equal(outline.parent.parent.name,'wheel');assert.equal(pivot.parent.name,'wheel');
  select(joint('tilt'));assert.equal(outline.parent,null);assert.equal(pivot.parent.name,'lever');
  select(body('ground'));assert.equal(pivot.parent,null);assert.equal(outline.parent.parent.name,'ground');
  markers.clear();assert.equal(outline.parent,null);assert.equal(pivot.parent,null);
});
