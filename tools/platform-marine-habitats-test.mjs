import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import rapier from '../web/platform/v3/system/vendor/rapier-3d-compat-0.21.0/rapier.mjs';
import {createWaterCourse,waterBedHeight} from '../web/platform/v3/playground/water-course.js';
import {sampleCourseObject} from '../web/platform/v3/playground/object-motion.js';
import {createPlaygroundPhysics} from '../web/platform/v3/playground/physics.js';
import {scanPlaygroundLidar} from '../web/platform/v3/playground/sensors.js';

const course=createWaterCourse();
const fixed=course.objects.filter(item=>item.solid&&!item.motion);
const orientation=item=>new THREE.Quaternion().setFromEuler(new THREE.Euler(...item.rotationRad??[0,0,0]));
function inside(item,point,margin=0) {
  const local=new THREE.Vector3(...point).sub(new THREE.Vector3(...item.positionM)).applyQuaternion(orientation(item).invert());
  return item.shape==='box'?local.toArray().every((value,axis)=>Math.abs(value)<item.sizeM[axis]/2+margin)
    :Math.hypot(local.x,local.z)<item.radiusM+margin&&Math.abs(local.y)<item.heightM/2+margin;
}
const close=(a,b,epsilon=1e-5)=>assert.ok(Math.abs(a-b)<epsilon,`${a} differs from ${b}`);

test('reef cavern and tower routes contain a continuous physical corridor for a 0.7 m vehicle',()=>{
  for(const route of course.routes)for(let index=1;index<route.pointsM.length;index++) {
    const a=route.pointsM[index-1],b=route.pointsM[index];
    const steps=Math.ceil(Math.hypot(...a.map((value,axis)=>value-b[axis]))/.15);
    for(let step=0;step<=steps;step++) {
      const point=a.map((value,axis)=>value+(b[axis]-value)*step/steps);
      assert.deepEqual(fixed.filter(item=>inside(item,point,.35)).map(item=>item.id),[],route.id+' at '+point);
    }
  }
  const cave=course.routes.find(item=>item.id==='reef-cavern-through');
  assert.ok(cave.pointsM[0][1]-cave.pointsM.at(-1)[1]>6,'cave follows the descending bed rather than being a flat box');
  assert.ok(course.objects.some(item=>item.habitat==='reef-cavern'&&item.naturalSurface&&item.collisionModel==='sampled-geology-envelope'),
    'continuous reef geology supplies the physical rock envelopes');
});

test('cave roof and tower walls are solid while their declared door and floor opening are empty',()=>{
  for(const opening of course.openings) {
    const axes=opening.axis==='y'?[0,2]:opening.axis==='x'?[2,1]:[0,1];
    for(const u of [-.45,0,.45])for(const v of [-.45,0,.45]) {
      const point=[...opening.centerM];point[axes[0]]+=u*opening.widthM;point[axes[1]]+=v*opening.heightM;
      assert.deepEqual(fixed.filter(item=>inside(item,point,.03)).map(item=>item.id),[],opening.id+' '+[u,v]);
    }
  }
  assert.ok(fixed.some(item=>inside(item,[-55+8.05,-1.4,-100])),'unbroken tank shell cannot be traversed');
  assert.ok(fixed.some(item=>inside(item,[-55+4,-4.65,-100])),'tank floor exists around its central opening');
  const rock=course.objects.find(item=>item.id==='reef-cave-arch-4-5');
  assert.ok(fixed.some(item=>inside(item,rock.positionM)),'cave roof rocks remain physical obstacles');
});

test('shoals meet the bed and contain both exposed and submerged rock crests',()=>{
  const shoulders=course.objects.filter(item=>item.terrain==='shoal'&&item.shape==='cylinder');
  for(const item of shoulders) {
    const bottom=item.positionM[1]-item.heightM/2;
    assert.ok(bottom<waterBedHeight(item.positionM[2]-item.radiusM),item.id+' does not float above the bed');
    assert.ok(item.positionM[1]+item.heightM/2<.35,item.id+' is a submerged shoulder');
  }
  for(const exposure of ['emergent','submerged'])assert.ok(course.objects.some(item=>item.terrain==='shoal'&&item.exposure===exposure));
  const grass=course.objects.filter(item=>item.vegetation==='eelgrass'&&item.role==='kelp-frond');
  assert.ok(grass.length>100);
  for(const item of grass)close(item.positionM[1]-item.sizeM[1]/2,waterBedHeight(item.positionM[2]));
});

test('fish retain separate solid moving envelopes and geometric range returns at their sampled pose',()=>{
  const fish=course.objects.filter(item=>item.fish);
  assert.equal(new Set(fish.map(item=>item.fish.schoolId)).size,2);
  for(const item of fish) {
    assert.equal(item.solid,true,item.id);
    assert.equal(item.shape,'box',item.id);
    assert.deepEqual(item.sizeM,[item.fish.widthM,item.fish.heightM,item.fish.lengthM]);
    const a=sampleCourseObject(item,0),b=sampleCourseObject(item,2);
    assert.ok(Math.hypot(...a.positionM.map((value,axis)=>value-b.positionM[axis]))>.5,item.id);
    assert.deepEqual(sampleCourseObject(item,2),b,'fish motion must be reproducible');
  }
  const target=sampleCourseObject(fish[0],3),eye=target.positionM.map((value,axis)=>value+(axis===2?3:0));
  const matrix=new THREE.Matrix4().lookAt(new THREE.Vector3(...eye),new THREE.Vector3(...target.positionM),new THREE.Vector3(0,1,0));
  const rotation=new THREE.Quaternion().setFromRotationMatrix(matrix).toArray();
  const scan=scanPlaygroundLidar({objects:[target]},
    {id:'fish-range',type:'lidar',samples:1,channels:1,horizontalFovDeg:1,maxRangeM:10},
    {positionM:eye,rotation});
  assert.equal(scan.objectIds[0],target.id);
  assert.ok(scan.rangesM[0]>2&&scan.rangesM[0]<3,'range terminates at the actual fish envelope');
});

test('an actual moving fish collider contacts and displaces a neutral-buoyancy vehicle',async t=>{
  await rapier.init();
  const world=new rapier.World({x:0,y:-9.81,z:0});world.timestep=.005;t.after(()=>world.free());
  const radius=.12,mass=1000*4*Math.PI*radius**3/3;
  const chassis=world.createRigidBody(rapier.RigidBodyDesc.dynamic().setTranslation(0,1,0).setCanSleep(false));
  const collider=world.createCollider(rapier.ColliderDesc.ball(radius).setMass(mass)
    .setActiveEvents(rapier.ActiveEvents.COLLISION_EVENTS),chassis);
  const physics=createPlaygroundPhysics(rapier,world,new Map([['chassis',chassis]]),{
    stepSeconds:.005,bodies:[{id:'chassis',kind:'dynamic',massKg:mass,positionM:[0,1,0],collision:{shape:'sphere',radiusM:radius}}],
  });
  const selected=physics.configure({id:'water',parameters:{currentMps:0,windSpeedMps:0}});
  const fish=course.objects.find(item=>item.id==='reef-school-fish-0'),initial=sampleCourseObject(fish,0,selected.parameters);
  let targetBody;
  world.forEachRigidBody(body=>{
    const p=body.translation();
    if(body.isKinematic()&&Math.hypot(p.x-initial.positionM[0],p.y-initial.positionM[1],p.z-initial.positionM[2])<1e-5)targetBody=body;
  });
  assert.ok(targetBody,'the authored fish must produce a real kinematic body');
  const point=sampleCourseObject(fish,.7,selected.parameters).positionM;
  chassis.setTranslation({x:point[0],y:point[1],z:point[2]},true);
  const events=new rapier.EventQueue(true);t.after(()=>events.free());
  let contacts=0;
  for(let step=1;step<=220;step++) {
    physics.step(step*.005);world.step(events);
    events.drainCollisionEvents((a,b,started)=>{
      if(started&&((a===collider.handle&&b===targetBody.collider(0).handle)||
        (b===collider.handle&&a===targetBody.collider(0).handle)))contacts++;
    });
  }
  assert.ok(contacts>0,'the moving fish must produce an actual Rapier contact with the vehicle');
  const moved=chassis.translation();
  assert.ok(Math.hypot(moved.x-point[0],moved.z-point[2])>.03,'contact must change the dynamic vehicle position');
  const expected=sampleCourseObject(fish,1.1,selected.parameters),actual=targetBody.translation();
  expected.positionM.forEach((value,axis)=>close(value,[actual.x,actual.y,actual.z][axis]));
  assert.ok(physics.snapshot().movingTargets.some(item=>item.id===fish.id),'contacts and agent observations share the moving target');
});
