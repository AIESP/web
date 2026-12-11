import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeSensors,resolveSensorPose,scanPlaygroundLidar} from '../web/platform/v3/playground/sensors.js';
import {rotate} from '../web/platform/v3/system/product-plant-math.js';

const close = (value,expected)=>assert.ok(Math.abs(value-expected)<1e-10,value+' != '+expected);
const closeVector = (actual,expected)=>expected.forEach((value,index)=>close(actual[index],value));
const invalid = {code:'INVALID_PLAYGROUND_SENSOR'};
const sensor = (type,fields={})=>normalizeSensors([{id:'test-sensor',type,...fields}])[0];
const box = (id,positionM,sizeM,options={})=>({id,shape:'box',solid:true,positionM,sizeM,...options});
const scan = (objects,options={},pose)=> {
  const lidar = sensor('lidar',{samples:1,...options});
  return scanPlaygroundLidar({objects},lidar,pose ?? resolveSensorPose(lidar));
};

test('camera and LiDAR share normalized placement with independent sensor settings',()=>{
  assert.deepEqual(normalizeSensors(undefined),[]);
  const inputs = [
    {id:'roadside',type:'camera'},
    {id:'onboard',type:'camera',name:'Rear axle',fovDeg:90,mount:{type:'vehicle',controllerId:'chassis',bodyId:'rear-axle'}},
    {id:'scan',type:'lidar'},
  ];
  const [roadside,onboard,lidar] = normalizeSensors(inputs);
  assert.deepEqual(roadside,{id:'roadside',name:'roadside',type:'camera',mount:{type:'world'},
    positionM:[0,0,0],rotationDeg:[0,0,0],fovDeg:60});
  assert.deepEqual(onboard.mount,inputs[1].mount);
  assert.deepEqual([lidar.samples,lidar.channels,lidar.horizontalFovDeg,lidar.verticalFovDeg,lidar.maxRangeM],
    [180,1,360,0,30]);
  assert.deepEqual(normalizeSensors([roadside,onboard,lidar]),[roadside,onboard,lidar]);
  assert.throws(()=>normalizeSensors([...inputs,inputs[0]]),invalid);
  assert.throws(()=>normalizeSensors(Array.from({length:13},(_,index)=>({...inputs[0],id:'camera-'+index}))),invalid);
  assert.throws(()=>sensor('lidar',{samples:720,channels:16}),invalid);
  assert.throws(()=>sensor('lidar',{samples:1.5}),invalid);
  assert.throws(()=>sensor('camera',{mount:{type:'world',bodyId:'base'}}),invalid);
  assert.throws(()=>sensor('camera',{positionM:[1,,3]}),invalid);
});

test('a vehicle sensor follows the current body transform and local yaw and pitch',()=>{
  const camera = sensor('camera',{mount:{type:'vehicle',bodyId:'chassis'},positionM:[0,.2,-.3],rotationDeg:[30,0,0]});
  assert.equal(resolveSensorPose(camera),null);
  assert.equal(resolveSensorPose(camera,{positionM:[2,1,4],rotation:[0,0,0,0]}),null);
  const pose=resolveSensorPose(camera,{positionM:[2,1,4],rotation:[0,-Math.SQRT1_2,0,Math.SQRT1_2]});
  closeVector(pose.positionM,[2.3,1.2,4]);
  closeVector(rotate(pose.rotation,[0,0,-1]),[Math.sqrt(3)/2,.5,0]);
  const fixed=resolveSensorPose(sensor('camera',{positionM:[1,2,3],rotationDeg:[30,90,0]}));
  closeVector(fixed.positionM,[1,2,3]);
  closeVector(rotate(fixed.rotation,[0,0,-1]),[-Math.sqrt(3)/2,.5,0]);
});

test('LiDAR selects the nearest solid hit on the actual oriented box surface',()=>{
  const rotation = Math.PI/4;
  const result = scan([
    box('far',[0,0,-5],[1,1,1]),
    box('near',[0,0,-3],[2,1,.4],{rotationRad:[0,rotation,0]}),
    box('paint',[0,0,-1],[1,1,1],{solid:false}),
  ]);
  assert.deepEqual(result.objectIds,['near']);
  close(result.rangesM[0],3-.2/Math.cos(rotation));
  closeVector(result.pointsM[0],[0,0,-result.rangesM[0]]);
  const inside = scan([box('inside',[0,0,0],[2,2,2])]);
  assert.deepEqual(inside.rangesM,[1]);
});

test('finite cylinder hits include the rotated end caps and the curved side',()=>{
  const cylinder = {id:'roller',shape:'cylinder',solid:true,positionM:[2,.2,0],
    radiusM:.5,heightM:1.5,rotationRad:[0,0,Math.PI/2]};
  const cap = scan([cylinder],{positionM:[0,.2,0],rotationDeg:[0,-90,0]});
  assert.deepEqual(cap.objectIds,['roller']);
  close(cap.rangesM[0],1.25);
  closeVector(cap.pointsM[0],[1.25,.2,0]);
  const side = scan([cylinder],{positionM:[2,.2,2]});
  close(side.rangesM[0],1.5);
  const beyondEdge = scan([cylinder],{positionM:[3,.2,2]});
  assert.deepEqual(beyondEdge.rangesM,[null]);
  const outsideEnd = scan([cylinder],{positionM:[0,.8,0],rotationDeg:[0,-90,0]});
  assert.deepEqual(outsideEnd.rangesM,[null]);
});

test('LiDAR spans vertical channels and reports explicit misses and in-range boundaries',()=>{
  const rectangle=box('panel',[0,0,-2],[.25,.25,.2]);
  const result=scan([rectangle],{samples:3,channels:3,horizontalFovDeg:90,verticalFovDeg:60,maxRangeM:1.9});
  assert.equal(result.samples,3);
  assert.equal(result.channels,3);
  assert.deepEqual(result.rangesM,[null,null,null,null,1.9,null,null,null,null]);
  assert.deepEqual(result.pointsM[4],[0,0,-1.9]);
  assert.deepEqual(result.objectIds,[null,null,null,null,'panel',null,null,null,null]);
  const short=scan([rectangle],{maxRangeM:1.8});
  assert.deepEqual(short.rangesM,[null]);
  assert.deepEqual(short.pointsM,[null]);
  assert.throws(()=>scanPlaygroundLidar({objects:[]},sensor('lidar'),null),invalid);
});

test('a full revolution samples both sides and the rear without a repeated endpoint',()=>{
  const objects=[
    box('rear',[0,0,2],[.2,.2,.2]),
    box('left',[-2,0,0],[.2,.2,.2]),
    box('front',[0,0,-2],[.2,.2,.2]),
    box('right',[2,0,0],[.2,.2,.2]),
  ];
  const result = scan(objects,{samples:4});
  assert.deepEqual(result.objectIds,['rear','left','front','right']);
  for (const distance of result.rangesM) close(distance,1.9);
});
