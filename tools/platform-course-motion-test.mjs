import test from 'node:test';
import assert from 'node:assert/strict';
import {courseMotionPose,sampleCourseObject} from '../web/platform/v3/playground/object-motion.js';
import {scanPlaygroundLidar} from '../web/platform/v3/playground/sensors.js';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} != ${b}`);
const obstacle={id:'crossing-target',shape:'box',solid:true,sizeM:[1,1,1],positionM:[0,1,-5],
  motion:{kind:'oscillate',axis:[4,0,0],amplitudeM:3,periodS:8,phaseS:0}};

test('moving obstacles are deterministic, bounded and preserve their authoring data',()=>{
  const original=structuredClone(obstacle);
  near(courseMotionPose(obstacle,2).positionM[0],3);
  near(courseMotionPose(obstacle,6).positionM[0],-3);
  assert.deepEqual(courseMotionPose(obstacle,18),courseMotionPose(obstacle,18));
  assert.deepEqual(obstacle,original);
  const moving={...obstacle,motion:{kind:'linear',fromM:[-10,1,-4],toM:[10,1,-4],speedMps:2,loop:'pingpong',faceMotion:true}};
  near(courseMotionPose(moving,5).positionM[0],0);
  assert.ok(courseMotionPose(moving,5).velocityMps[0]>0);
  assert.ok(courseMotionPose(moving,15).velocityMps[0]<0);
  near(courseMotionPose(moving,15).rotationRad[1],Math.PI/2);
  assert.deepEqual(courseMotionPose(moving,-5),courseMotionPose(moving,15));
});

test('waterline changes retain the obstacle motion and its authored draft',()=>{
  const buoy={...obstacle,floating:true,positionM:[0,.6,-5]};
  near(sampleCourseObject(buoy,2,{waterLevelM:.85}).positionM[1],1.1);
  near(sampleCourseObject(buoy,2,{waterLevelM:.85}).positionM[0],3);
  const orbit={...obstacle,motion:{kind:'orbit',centerM:[1,2,3],radiusM:4,periodS:16,plane:'yz'}};
  const pose=courseMotionPose(orbit,4);
  near(pose.positionM[0],1);
  near(pose.positionM[1],2);
  near(pose.positionM[2],7);
});

test('LiDAR sees a target enter and leave the beam at the same sampled geometric pose',()=>{
  const sensor={id:'front',type:'lidar',samples:1,channels:1,horizontalFovDeg:1,maxRangeM:10};
  const scan=timeS=>scanPlaygroundLidar({objects:[sampleCourseObject(obstacle,timeS)]},sensor,
    {positionM:[0,1,0],rotation:[0,0,0,1]});
  near(scan(0).rangesM[0],4.5);
  assert.equal(scan(2).rangesM[0],null);
  assert.equal(scan(4).objectIds[0],obstacle.id);
});

test('actual kinematic collision bodies follow the sampled world pose, scale and changed waterline',async t=>{
  const {default:rapier}=await import('../web/platform/v3/system/vendor/rapier-3d-compat-0.21.0/rapier.mjs');
  const {createPlaygroundPhysics}=await import('../web/platform/v3/playground/physics.js');
  const {playgroundPreset}=await import('../web/platform/v3/playground/presets.js');
  await rapier.init();
  const world=new rapier.World({x:0,y:0,z:0});t.after(()=>world.free());
  const chassis=world.createRigidBody(rapier.RigidBodyDesc.dynamic().setTranslation(0,2,0));
  world.createCollider(rapier.ColliderDesc.ball(.05).setMass(.1),chassis);
  const physics=createPlaygroundPhysics(rapier,world,new Map([['chassis',chassis]]),{
    stepSeconds:.005,bodies:[{id:'chassis',kind:'dynamic',massKg:.1,positionM:[0,2,0],collision:{shape:'sphere',radiusM:.05}}],
  });
  const source=playgroundPreset('water').objects.find(item=>item.solid&&item.motion&&item.floating);
  assert.ok(source,'a real moving floating collider is required');
  const initial=physics.configure({id:'water',vehicleScale:5});
  const first=sampleCourseObject(source,0,initial.parameters).positionM.map(value=>value/5);
  let target;
  world.forEachRigidBody(body=>{
    const p=body.translation();
    if(body.isKinematic()&&Math.hypot(p.x-first[0],p.y-first[1],p.z-first[2])<1e-5)target=body;
  });
  assert.ok(target,'the actual collision body must exist');
  physics.step(2);world.step();
  const expected=sampleCourseObject(source,2,initial.parameters).positionM.map(value=>value/5);
  const position=target.translation();
  assert.ok(Math.hypot(position.x-expected[0],position.y-expected[1],position.z-expected[2])<1e-5);
  physics.configure({id:'water',vehicleScale:5,parameters:{waterLevelM:.85}});
  assert.ok(Math.abs(target.translation().y-expected[1]-.1)<1e-5);
});
