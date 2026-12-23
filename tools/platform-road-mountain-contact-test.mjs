import assert from 'node:assert/strict';
import test from 'node:test';
import rapier from '../web/platform/v3/system/vendor/rapier-3d-compat-0.21.0/rapier.mjs';
import {createRoadContacts} from '../web/platform/v3/playground/road-contact.js';
import {playgroundPreset} from '../web/platform/v3/playground/presets.js';
import {playgroundRotation} from '../web/platform/v3/playground/physics.js';
import {sampleRoadAlignment} from '../web/platform/v3/playground/road-geometry.js';
import {unscaleWorldCollider} from '../web/platform/v3/playground/vehicle-scale.js';

await rapier.init();

const identity=[0,0,0,1];
const tireRotation=[0,0,Math.SQRT1_2,Math.SQRT1_2];
const xyz=(x,y,z)=>({x,y,z});
function bench(t){
  const world=new rapier.World(xyz(0,0,0));
  const tiles=new Map(),bodies=new Map();
  const spec={stepSeconds:.005,bodies:[{id:'cart',rotation:identity}],joints:[]};
  t.after(()=>world.free());
  function tire(id,x=0,y=.05,z=0){
    const body=world.createRigidBody(rapier.RigidBodyDesc.dynamic().setTranslation(x,y,z));
    const wheel=world.createCollider(rapier.ColliderDesc.cylinder(.006,.05)
      .setRotation({x:0,y:0,z:tireRotation[2],w:tireRotation[3]}),body);
    spec.bodies.push({id,kind:'dynamic',rotation:identity,collision:{shape:'cylinder',radiusM:.05,
      heightM:.012,positionM:[0,0,0],rotation:tireRotation}});
    spec.joints.push({kind:'revolute',axis:[1,0,0],parentId:'cart',childId:id,childAnchorM:[0,0,0]});
    bodies.set(id,body);
    return wheel;
  }
  function slab(z,{x=0,y=0,length=.064,width=.6,friction=.8,pitch=0,roadId='test'}={}){
    const half=.015;
    const tile=world.createCollider(rapier.ColliderDesc.cuboid(width/2,half,length/2)
      .setTranslation(x,y-half*Math.cos(pitch),z-half*Math.sin(pitch))
      .setRotation({x:Math.sin(pitch/2),y:0,z:0,w:Math.cos(pitch/2)}).setFriction(friction));
    tiles.set(tile,{roadId,id:roadId+'-surface-'+tiles.size});
    return tile;
  }
  function solve(){
    world.step();
    const contacts=createRoadContacts(rapier,world,spec,bodies,tiles.keys(),tiles);
    contacts.step();
    world.step();
    return contacts;
  }
  function pairs(collider){
    const found=[];
    world.contactPairsWith(collider,other=>found.push(other));
    return found;
  }
  return {world,slab,tire,solve,pairs,tiles};
}

test('a complete strip of short tiles supports rolling, with physical sides, ends and obstacles',t=>{
  const {world,slab,tire,solve,pairs}=bench(t);
  const wheel=tire('disc');
  for(const z of [-.09,-.03,.03,.09])slab(z);
  const obstruction=world.createCollider(rapier.ColliderDesc.cuboid(.2,.012,.01).setTranslation(0,.01,-.045));
  const contacts=solve();
  assert.deepEqual(contacts.active(),['disc']);
  assert.ok(pairs(wheel).some(c=>c.shapeType()===rapier.ShapeType.HalfSpace));
  assert.ok(pairs(wheel).some(c=>c.handle===obstruction.handle));
  for(const [x,z] of [[0,.103],[.26,0]]){
    wheel.parent().setTranslation(xyz(x,.049,z),true);contacts.step();world.step();
    assert.deepEqual(contacts.active(),[]);
    assert.ok(pairs(wheel).some(c=>c.shapeType()===rapier.ShapeType.Cuboid));
  }
  contacts.dispose();
  assert.equal(wheel.collisionGroups(),0xffffffff);
});

test('a real gap, ledge, grip change or independent pad stays finite at the joint',t=>{
  for(const change of [{gap:.003},{y:.001},{friction:.2},{roadId:null},{pitch:.06}]){
    const {slab,tire,solve}=bench(t);
    tire('disc');
    slab(-.03,{length:.06});
    slab(.03+(change.gap??0),{length:.06,...change});
    const contacts=solve();
    assert.deepEqual(contacts.active(),[],JSON.stringify(change));
    contacts.dispose();
  }
});

test('each wheel collides only with its own grade, retaining each pavement friction',t=>{
  const {world,slab,tire,solve,pairs}=bench(t);
  const low=tire('low',-1),high=tire('high',1,.25);
  const a=slab(0,{x:-1,length:.3,pitch:.032,friction:.9});
  const b=slab(0,{x:1,y:.2,length:.3,pitch:-.025,friction:.3});
  const contacts=solve();
  assert.deepEqual(contacts.active(),['low','high']);
  for(const [wheel,tile] of [[low,a],[high,b]]){
    const halves=pairs(wheel).filter(c=>c.shapeType()===rapier.ShapeType.HalfSpace);
    assert.equal(halves.length,1);
    assert.equal(halves[0].friction(),tile.friction());
    assert.ok(Math.abs(halves[0].shape.normal.z-2*tile.rotation().x*tile.rotation().w)<1e-6);
  }
  contacts.dispose();
  world.forEachCollider(c=>assert.notEqual(c.shapeType(),rapier.ShapeType.HalfSpace));
});

test('the original incline and mountain seams keep their actual heights, normals and friction',t=>{
  const {world,tire,solve,pairs,tiles}=bench(t),ground=playgroundPreset('ground');
  const bend=ground.roads.find(road=>road.id==='mountain-hairpin');
  const grade=ground.roads.find(road=>road.id==='surface-loop');
  const section=new Set(['mountain-climb',bend.id,'mountain-middle',grade.id]);
  for(const source of ground.objects){
    if(source.role!=='road-surface'||!section.has(source.roadId))continue;
    const item=unscaleWorldCollider(source,10);
    const tile=world.createCollider(rapier.ColliderDesc.cuboid(...item.sizeM.map(n=>n/2))
      .setTranslation(...item.positionM).setRotation(playgroundRotation(item.rotationRad)).setFriction(item.friction));
    tiles.set(tile,item);
  }
  const probes=[];
  for(const [road,station] of [[bend,0],[bend,bend.lengthM/2],[bend,bend.lengthM],[grade,209.7874]]){
    const {point,up}=sampleRoadAlignment(road,station,road.laneWidthM/2);
    const center=point.map((v,i)=>v/10+.0499*up[i]);
    probes.push({wheel:tire('probe-'+probes.length,...center),up,point});
  }
  const contacts=solve();
  assert.equal(contacts.active().length,probes.length);
  for(const {wheel,up,point} of probes){
    const patches=pairs(wheel).filter(c=>c.shapeType()===rapier.ShapeType.HalfSpace);
    assert.equal(patches.length,1);
    const [patch]=patches,{x,y,z}=patch.shape.normal,top=patch.translation();
    assert.ok(Math.abs(patch.friction()-.9)<1e-6);
    assert.ok(Math.hypot(x-up[0],y-up[1],z-up[2])<.008);
    assert.ok(Math.abs(x*(top.x-point[0]/10)+y*(top.y-point[1]/10)+z*(top.z-point[2]/10))<.0002);
  }
  contacts.dispose();
});
