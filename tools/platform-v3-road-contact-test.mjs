import test from 'node:test';
import assert from 'node:assert/strict';
import rapier from '../web/platform/v3/system/vendor/rapier-3d-compat-0.21.0/rapier.mjs';
import {createRoadContacts} from '../web/platform/v3/playground/road-contact.js';
import {createProductPlant,validateProductPlantSpec} from '../web/platform/v3/system/product-plant.js';
import {createStackomaV6PlantSpec} from '../web/platform/v3/examples/stackoma-v6/plant.js';

await rapier.init();
const flat={x:0,y:0,z:0,w:1};
const position=(x,y,z=0)=>({x,y,z});
const identity=[0,0,0,1];
const tireRotation=[0,0,Math.SQRT1_2,Math.SQRT1_2];

function fixture(t,{tilt=0,eccentric=0,axis=[1,0,0],mask=0xffffffff}={}){
  const world=new rapier.World(position(0,0));
  t.after(()=>world.free());
  const orientation={...flat,x:Math.sin(tilt/2),w:Math.cos(tilt/2)};
  const road=world.createCollider(rapier.ColliderDesc.cuboid(1,.1,2).setTranslation(0,-.1,0)
    .setRotation(orientation).setFriction(.8));
  const wheel=world.createRigidBody(rapier.RigidBodyDesc.dynamic().setTranslation(0,.05,0));
  const collider=world.createCollider(rapier.ColliderDesc.cylinder(.025,.05)
    .setRotation({x:0,y:0,z:tireRotation[2],w:tireRotation[3]}).setCollisionGroups(mask),wheel);
  const other=world.createRigidBody(rapier.RigidBodyDesc.dynamic().setTranslation(3,-1,0));
  const unrelated=world.createCollider(rapier.ColliderDesc.ball(.15),other);
  const frame={id:'cart',rotation:identity};
  const child={id:'disc',kind:'dynamic',rotation:identity,collision:{shape:'cylinder',
    radiusM:.05,heightM:.05,positionM:[0,0,0],rotation:tireRotation}};
  const spec={bodies:[frame,child],stepSeconds:.005,joints:[
    {kind:'revolute',axis,parentId:'cart',childId:'disc',childAnchorM:[0,eccentric,0]}]};
  world.step();
  const contacts=createRoadContacts(rapier,world,spec,new Map([['disc',wheel]]),[road]);
  return {contacts,world,wheel,collider,road,other,unrelated,spec};
}

test('only an aligned, concentric revolute cylinder with collisions can use a road face',t=>{
  assert.equal(fixture(t,{eccentric:.001}).contacts,null);
  assert.equal(fixture(t,{axis:[0,1,0]}).contacts,null);
  assert.equal(fixture(t,{mask:0}).contacts,null);
});

test('a local rolling contact leaves the rest of the world finite, including when the wheel leaves the edge',t=>{
  const {contacts,world,wheel,collider,road,other,unrelated}=fixture(t);
  contacts.step();world.step();
  assert.deepEqual(contacts.active(),['disc']);
  const contactsWith=[];
  world.contactPairsWith(collider,value=>contactsWith.push(value));
  const patch=contactsWith.find(c=>c.shapeType()===rapier.ShapeType.HalfSpace);
  assert.ok(patch,'The analytical plane must actually meet the wheel');
  assert.equal(patch.friction(),road.friction());
  road.setFriction(.21);contacts.step();
  assert.equal(patch.friction(),road.friction(),'Weather changes propagate without respawning the vehicle');
  assert.equal(other.translation().y,-1,'No extra contact for neighbouring objects below the deck');
  wheel.setTranslation(position(.98,.05),true);contacts.step();world.step();
  assert.deepEqual(contacts.active(),[]);
  assert.ok(!patch.isValid());
  let finite=false;
  world.contactPairsWith(collider,c=>{if(c.handle===road.handle)finite=true;});
  assert.ok(finite,'The physical edge remains available to the solver');
  wheel.setTranslation(position(0,.05),true);contacts.step();
  assert.deepEqual(contacts.active(),['disc']);
  wheel.setTranslation(position(0,-.24),true);contacts.step();
  assert.deepEqual(contacts.active(),[],'A wheel below a bridge must not be pushed onto the deck');
  wheel.setTranslation(position(.92,.05),true);wheel.setLinvel(position(9,0),true);contacts.step();
  assert.deepEqual(contacts.active(),[],'Use finite contacts when the swept envelope reaches an edge');
  contacts.dispose();
  for(const shape of [road,collider,unrelated])assert.equal(shape.collisionGroups(),0xffffffff);
});

test('ramp normal is preserved and both surfaces remain finite at a junction',t=>{
  const tilt=.18;
  const {world,road,wheel,contacts}=fixture(t,{tilt});
  contacts.step();assert.deepEqual(contacts.active(),['disc']);
  let patch;
  world.forEachCollider(c=>{if(c.shapeType()===rapier.ShapeType.HalfSpace)patch=c;});
  assert.ok(Math.abs(patch.shape.normal.z-Math.sin(tilt))<1e-6);
  contacts.dispose();
  const seam=world.createCollider(rapier.ColliderDesc.cuboid(1,.1,2).setTranslation(0,-.1,1.9));
  world.step();
  const spec=validateProductPlantSpec(createStackomaV6PlantSpec());
  const overlap=createRoadContacts(rapier,world,spec,new Map([['wheel-rf',wheel]]),[road,seam]);
  overlap.step();
  assert.deepEqual(overlap.active(),[]);
  overlap.dispose();
});

test('only the same flat apron and road with identical grip can share tyre support',t=>{
  const {world,road,wheel,contacts,spec}=fixture(t);
  contacts.dispose();
  const pad=world.createCollider(rapier.ColliderDesc.cuboid(4,.1,3).setTranslation(0,-.1,0).setFriction(.8));
  const check=(roadId='lot')=>{
    world.step();
    const sources=new Map([[road,{id:'lot-surface-1',roadId:'lot'}],[pad,{id:'apron',roadId}]]);
    const pair=createRoadContacts(rapier,world,spec,new Map([['disc',wheel]]),[road,pad],sources);
    try{pair.step();return pair.active();}
    finally{pair.dispose();}
  };
  assert.deepEqual(check(),['disc']);
  assert.deepEqual(check('other-road'),[]);
  pad.setFriction(.15);assert.deepEqual(check(),[]);
  pad.setFriction(.8);
  road.setTranslation(position(0,-.096));assert.deepEqual(check(),[]);
  road.setTranslation(position(0,-.1));road.setRotation({...flat,x:Math.sin(.003),w:Math.cos(.003)});
  assert.deepEqual(check(),[]);
});

test('an unpowered Stackoma on the service apron settles below the 1 RPM rolling speed',async()=>{
  for(const scenarioId of ['toll-barrier','charging-bay']){
    const spec=createStackomaV6PlantSpec(),vehicleScale=10;
    // Free wheels still move a little after suspension settling. Check the
    // firmware arming speed in world metres with no drive or parking brake.
    const radius=spec.bodies.find(b=>b.id==='wheel-rf').collision.radiusM;
    const oneRpm=2*Math.PI*radius*vehicleScale/60;
    const plant=await createProductPlant(spec);
    try{
      plant.setPlayground({id:'ground',scenarioId,vehicleScale});
      const drive=['rf','lf','lr','rr'].map(id=>({instanceId:'wheel-'+id,enabled:false,
        targetSpeedRadS:0,currentLimitA:.2,supplyVoltageV:12}));
      const pwm=Array.from({length:14},(_,channel)=>({instanceId:'servo2',channel,frequencyHz:50,
        pulseWidthUs:1500,enabled:false,signalEnabled:true,servoVoltageV:0}));
      const read=()=>plant.snapshot().playground;
      for(let i=0;i<200;i++)plant.step({pwm,drive});
      const [x,,z]=read().worldVehicle.positionM;
      for(let i=0;i<800;i++)plant.step({pwm,drive});
      const {worldVehicle,planarWheelContacts}=read();
      const [x1,,z1]=worldVehicle.positionM;
      const [vx,,vz]=worldVehicle.linearVelocityMps;
      assert(Math.hypot(x1-x,z1-z)<oneRpm*800*spec.stepSeconds,scenarioId+' average speed');
      assert(Math.hypot(vx,vz)<oneRpm,scenarioId+' terminal speed');
      assert.equal(planarWheelContacts.length,4);
    }finally{plant.dispose();}
  }
});

test('same low-current drive command on the straight road rolls both ways without a large scale bias',async()=>{
  const forward=[],reverse=[];
  for(const scale of [1,10,30])for(const sign of [1,-1]){
    const spec=createStackomaV6PlantSpec(),plant=await createProductPlant(spec);
    try{
      plant.setPlayground({id:'ground',scenarioId:'straight-lane',vehicleScale:scale});
      const drive=enabled=>['rf','lf','lr','rr'].map(id=>({instanceId:'wheel-'+id,enabled,
        targetSpeedRadS:enabled?sign*1.831:0,currentLimitA:enabled ? .2 : 0,supplyVoltageV:12}));
      const pwm=Array.from({length:14},(_,channel)=>({instanceId:'servo2',channel,frequencyHz:50,
        pulseWidthUs:1500,enabled:false,signalEnabled:true,servoVoltageV:0}));
      const position=()=>plant.snapshot().bodies.find(b=>b.id==='chassis').positionM[2];
      for(let i=0;i<200;i++)plant.step({pwm,drive:drive(false)});
      assert.equal(plant.snapshot().playground.planarWheelContacts.length,4);
      const origin=position();
      for(let i=0;i<600;i++)plant.step({drive:drive(true)});
      const moved=(origin-position())*sign;
      assert.ok(moved>.018&&moved<.17,JSON.stringify({scale,sign,moved}));
      (sign>0?forward:reverse).push(moved);
      assert.equal(plant.setPlayground(null).playground,undefined);
    }finally{plant.dispose();}
  }
  for(const series of [forward,reverse])assert.ok(Math.max(...series)/Math.min(...series)<1.5,JSON.stringify(series));
  forward.forEach((value,i)=>assert.ok(Math.abs(value-reverse[i])<.016,JSON.stringify({forward,reverse})));
});
