import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {rotationQuaternion,rotationCirclePoint,projectRotationPoint,rotationPointerAngle,signedRotationDelta,snapRotationDegrees} from '../web/platform/viewer-rotation-math.js';

const identity=[0,0,0,1],rad=degrees=>degrees*Math.PI/180;
const near=(actual,expected,tolerance=1e-10)=>assert.ok(Math.abs(actual-expected)<=tolerance,`${actual} != ${expected}`);
const nearVector=(actual,expected)=>actual.forEach((value,index)=>near(value,expected[index]));
const rotate=(value,q)=>new THREE.Vector3(...value).applyQuaternion(new THREE.Quaternion(...q)).toArray();

test('all three axes use right-handed positive and negative quarter turns',()=>{
  for(const [axis,start,end]of [['x',[0,1,0],[0,0,1]],['y',[0,0,1],[1,0,0]],['z',[1,0,0],[0,1,0]]]){
    nearVector(rotate(start,rotationQuaternion(identity,axis,90)),end);
    nearVector(rotate(end,rotationQuaternion(identity,axis,-90)),start);
    nearVector(rotationCirclePoint(axis,0).toArray(),start);
    nearVector(rotationCirclePoint(axis,Math.PI/2).toArray(),end);
  }
});

test('composition rotates about the selected local axis after a prior orientation',()=>{
  const before=rotationQuaternion(identity,'z',90),after=rotationQuaternion(before,'x',90);
  nearVector(rotate([0,1,0],after),[0,0,1]);
  nearVector(rotate([1,0,0],after),[0,1,0]);
  nearVector(rotate([0,0,1],after),[1,0,0]);
});

test('rotations normalize scaled inputs, retain unit length and leave input untouched',()=>{
  const input=Object.freeze([0,0,0,2]),out=rotationQuaternion(input,'z',90);
  near(Math.hypot(...out),1);nearVector(rotate([1,0,0],out),[0,1,0]);assert.deepEqual(input,[0,0,0,2]);
  let q=identity;
  for(let i=0;i<1000;i++)q=rotationQuaternion(q,['x','y','z'][i%3],.1);
  near(Math.hypot(...q),1);nearVector(rotate([1,2,3],rotationQuaternion(q,'y',360)),rotate([1,2,3],q));
});

test('orthographic ring projection preserves radius, screen y direction and signed depth',()=>{
  const center={x:120,y:90},radius=30;
  nearVector(Object.values(projectRotationPoint('z',0,identity,identity,center,radius)),[150,90,0]);
  nearVector(Object.values(projectRotationPoint('z',Math.PI/2,identity,identity,center,radius)),[120,60,0]);
  near(projectRotationPoint('x',Math.PI/2,identity,identity,center,radius).z,1);
  near(projectRotationPoint('x',-Math.PI/2,identity,identity,center,radius).z,-1);
});

test('camera inverse cancels a matching object orientation without mutating either',()=>{
  const q=Object.freeze(new THREE.Quaternion().setFromEuler(new THREE.Euler(.3,.7,-.2)).toArray()),center=Object.freeze({x:80,y:50});
  for(const axis of ['x','y','z'])for(const angle of [.1,1,2.8]){
    const result=projectRotationPoint(axis,angle,q,q,center,40),expected=projectRotationPoint(axis,angle,identity,identity,center,40);
    nearVector(Object.values(result),Object.values(expected));
  }
});

test('projected ellipse inversion recovers ring angles on all oblique planes',()=>{
  const q=new THREE.Quaternion().setFromEuler(new THREE.Euler(.4,.7,.2)).toArray(),camera=new THREE.Quaternion().setFromEuler(new THREE.Euler(-.2,.1,.4)).toArray(),center={x:250,y:180};
  for(const axis of ['x','y','z'])for(const angle of [-Math.PI,-2.9,-.5,0,.3,1.7,Math.PI,7.4]){
    const p=projectRotationPoint(axis,angle,q,camera,center,90),actual=rotationPointerAngle(axis,q,camera,center,90,p);
    assert.notEqual(actual,null);near(signedRotationDelta(angle,actual),0);
    const inward={x:center.x+(p.x-center.x)*.6,y:center.y+(p.y-center.y)*.6};
    near(signedRotationDelta(angle,rotationPointerAngle(axis,q,camera,center,90,inward)),0);
  }
});

test('edge-on and nearly edge-on rings require a tangent fallback',()=>{
  const center={x:0,y:0},point={x:12,y:17};
  for(const axis of ['x','y'])assert.equal(rotationPointerAngle(axis,identity,identity,center,80,point),null);
  assert.equal(rotationPointerAngle('z',rotationQuaternion(identity,'x',90),identity,center,80,point),null);
  const q=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),1e-7).toArray();
  assert.equal(rotationPointerAngle('x',q,identity,center,80,point),null);
});

test('the ring centre has no angle',()=>{
  assert.equal(rotationPointerAngle('z',identity,identity,{x:40,y:80},100,{x:40,y:80}),null);
});

test('signed increments cross the plus/minus pi boundary continuously',()=>{
  near(signedRotationDelta(rad(179),rad(-179)),rad(2));
  near(signedRotationDelta(rad(-179),rad(179)),rad(-2));
  near(signedRotationDelta(rad(359),rad(1)),rad(2));
  near(signedRotationDelta(rad(1),rad(359)),rad(-2));
  near(signedRotationDelta(rad(-350),rad(350)),rad(-20));
  near(signedRotationDelta(rad(350),rad(-350)),rad(20));
  near(signedRotationDelta(0,Math.PI),Math.PI);near(signedRotationDelta(0,-Math.PI),-Math.PI);
  near(signedRotationDelta(rad(179)+20*Math.PI,rad(-179)-14*Math.PI),rad(2));
  assert.equal(Object.is(signedRotationDelta(0,-0),-0),false);
});

test('accumulated signed increments preserve multiple turns',()=>{
  let total=0,previous=rad(175);
  for(let degrees=180;degrees<=900;degrees+=5){const current=Math.atan2(Math.sin(rad(degrees)),Math.cos(rad(degrees)));total+=signedRotationDelta(previous,current);previous=current;}
  near(total,rad(725));
});

test('15-degree snapping is symmetric at half steps and removes negative zero',()=>{
  for(const [input,expected]of [[0,0],[-0,0],[7.49,0],[-7.49,0],[7.5,15],[-7.5,-15],[22.5,30],[-22.5,-30],[359,360],[-359,-360],[721,720]])assert.equal(snapRotationDegrees(input),expected);
  assert.equal(Object.is(snapRotationDegrees(-.1),-0),false);
});

test('fine snapping uses one degree in either direction',()=>{
  for(const [input,expected]of [[.49,0],[-.49,0],[.5,1],[-.5,-1],[12.4,12],[-12.4,-12],[12.5,13],[-12.5,-13]])assert.equal(snapRotationDegrees(input,{fine:true}),expected);
});

test('invalid axes, nonfinite values and invalid quaternions fail explicitly',()=>{
  for(const axis of ['',null,'X','w','toString','__proto__',['x'],{toString:()=> 'x'}]){
    assert.throws(()=>rotationQuaternion(identity,axis,1));assert.throws(()=>rotationCirclePoint(axis,0));
    assert.throws(()=>projectRotationPoint(axis,0,identity,identity,{x:0,y:0},10));
  }
  for(const invalid of [NaN,Infinity,-Infinity,'15',null]){
    assert.throws(()=>rotationQuaternion(identity,'x',invalid));assert.throws(()=>rotationCirclePoint('x',invalid));
    assert.throws(()=>signedRotationDelta(0,invalid));assert.throws(()=>signedRotationDelta(invalid,0));assert.throws(()=>snapRotationDegrees(invalid));
  }
  for(const q of [null,[],[0,0,1],[0,0,0,0],[0,0,0,NaN],[0,0,0,Infinity],[0,0,0,'1']]){
    assert.throws(()=>rotationQuaternion(q,'z',90));assert.throws(()=>projectRotationPoint('z',0,identity,q,{x:0,y:0},10));
  }
});

test('invalid screen data and snap options cannot produce NaN',()=>{
  for(const radius of [0,-1,NaN,Infinity]){
    assert.throws(()=>projectRotationPoint('z',0,identity,identity,{x:0,y:0},radius));
    assert.throws(()=>rotationPointerAngle('z',identity,identity,{x:0,y:0},radius,{x:1,y:1}));
  }
  for(const p of [null,{},[1,2],{x:NaN,y:0},{x:1,y:Infinity}]){
    assert.throws(()=>projectRotationPoint('z',0,identity,identity,p,10));
    assert.throws(()=>rotationPointerAngle('z',identity,identity,{x:0,y:0},10,p));
  }
  for(const options of [null,[],{fine:1},{fine:'true'}])assert.throws(()=>snapRotationDegrees(1,options));
});
