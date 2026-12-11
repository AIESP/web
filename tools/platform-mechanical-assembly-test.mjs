import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
  createMechanicalBody, createMechanicalPlant, editMechanicalAssembly, inspectMechanicalAssembly,
  mechanicalJointAnchor,
} from '../web/platform/v3/models/mechanical-assembly.js';
import {createProductPlant} from '../web/platform/v3/system/product-plant.js';
import {validateProductPlantSpec} from '../web/platform/v3/system/product-plant-spec.js';
import {createProductPlantExampleSpec} from '../web/platform/v3/system/product-plant-example.js';
import {createBenchSystemSpec} from '../web/platform/v3/system/system-spec.js';
import {add,rotate} from '../web/platform/v3/system/product-plant-math.js';

const battery = () => ({capacityAh:1,nominalVoltageV:5,internalResistanceOhm:.1,
  cutoffVoltageV:3,openCircuitVoltageCurve:[[0,3],[1,5]],source:{kind:'estimate'}});
const bounds = (minM,maxM) => ({minM,maxM});
const body = (id,extra={}) => createMechanicalBody({id,massKg:.1,
  bounds:bounds([-.05,.2,-.05],[.05,.3,.05]),...extra});
const find = (list,id) => list.find(value => value.id === id);
const close = (actual,expected,tolerance=1e-9) => assert.ok(Math.abs(actual-expected) <= tolerance,`${actual} != ${expected}`);
function freeze(value) {
  if (value && typeof value === 'object') {
    Object.freeze(value);
    for (const child of Object.values(value)) freeze(child);
  }
  return value;
}

test('mechanical body edits preserve the separate controller routes, mounts, drive and source evidence',() => {
  const system = freeze(createBenchSystemSpec());
  const original = structuredClone(system);
  const next = editMechanicalAssembly(system,{type:'body.patch',id:'lever',
    patch:{massKg:.12,collision:{friction:1.2},contactEnabled:false}});
  assert.deepEqual(system,original);
  assert.deepEqual(next.electronics,system.electronics);
  assert.deepEqual(next.plant.actuators,validateProductPlantSpec(system.plant).actuators);
  assert.deepEqual(next.plant.mounts,[]);
  assert.equal(find(next.plant.bodies,'lever').massKg,.12);
  assert.equal(find(next.plant.bodies,'lever').collision.friction,1.2);
  assert.equal(find(next.plant.bodies,'lever').contactEnabled,false);
  assert.deepEqual(find(next.plant.bodies,'lever').collision.sizeM,find(system.plant.bodies,'lever').collision.sizeM);
});

test('bounds create enclosing estimated primitive proxies in an explicit metre frame',() => {
  const box = body('part');
  assert.deepEqual(box.positionM,[0,.25,0]);
  assert.deepEqual(box.collision.sizeM,[.1,.09999999999999998,.1]);
  assert.equal(box.source.kind,'estimate');
  assert.match(box.source.note,/not measured mesh contact/);
  const sphere = body('sphere',{shape:'sphere'});
  close(sphere.collision.radiusM,Math.sqrt(3)*.05);
  const cylinder = body('cylinder',{shape:'cylinder'});
  close(cylinder.collision.radiusM,Math.sqrt(2)*.05);
  const local = body('local',{positionM:[.5,0,0],rotation:[0,0,1,0]});
  assert.deepEqual(local.positionM,[.5,0,0]);
  assert.deepEqual(local.collision.positionM,[0,.25,0]);
  assert.throws(() => body('missing-mass',{massKg:undefined}),/massKg/);
  assert.throws(() => body('rotated',{rotation:[0,0,1,0]}),/body-local bounds/);
  assert.throws(() => body('backwards',{bounds:bounds([1,0,0],[0,1,1])}),/bounds.maxM/);
});

test('fixed and revolute connections compute coincident local anchors for rotated bodies',() => {
  let plant = createMechanicalPlant({name:'Assembly',battery:battery(),bodies:[
    body('base',{kind:'fixed',positionM:[.2,.3,0],rotation:[0,0,Math.SQRT1_2,Math.SQRT1_2]}),
    body('child',{positionM:[.4,.4,0],rotation:[0,Math.SQRT1_2,0,Math.SQRT1_2]}),
  ]});
  plant = editMechanicalAssembly(plant,{type:'joint.upsert',worldAnchorM:[.3,.4,0],
    joint:{id:'hinge',kind:'revolute',parentId:'base',childId:'child',axis:[0,0,1],limitsRad:[-1,1]}});
  const joint = plant.joints[0];
  const parent = find(plant.bodies,'base'), child = find(plant.bodies,'child');
  const parentWorld = add(parent.positionM,rotate(parent.rotation,joint.parentAnchorM));
  const childWorld = add(child.positionM,rotate(child.rotation,joint.childAnchorM));
  for (let i=0;i<3;i++) { close(parentWorld[i],[.3,.4,0][i]); close(childWorld[i],parentWorld[i]); }
  assert.deepEqual(mechanicalJointAnchor(plant,'hinge'),parentWorld);
  assert.throws(() => editMechanicalAssembly(plant,{type:'joint.upsert',worldAnchorM:[0,0,0],
    joint:{...joint}}),/explicit local anchors/);
  const fixed = editMechanicalAssembly(plant,{type:'joint.upsert',worldAnchorM:[.3,.4,0],
    joint:{id:'hinge',kind:'fixed',parentId:'base',childId:'child'}});
  assert.equal(fixed.joints[0].kind,'fixed');
});

test('deletion reports actual dependencies, never silently removes wiring, models or driven joints',() => {
  const system = freeze(createBenchSystemSpec());
  const original = structuredClone(system);
  assert.throws(() => editMechanicalAssembly(system,{type:'body.remove',id:'lever'}),error =>
    error.code === 'MECHANICAL_DEPENDENCY' && error.detail.joints[0] === 'tilt');
  assert.throws(() => editMechanicalAssembly(system,{type:'joint.remove',id:'tilt'}),error =>
    error.code === 'MECHANICAL_DEPENDENCY' && error.detail.actuators[0] === 'tilt-servo' && error.detail.sensors[0] === 'angle');
  const carried = structuredClone(system);
  carried.plant.mounts = [{id:'electronics',bodyId:'lever',target:{kind:'accessory',id:'pwm'},
    appearance:{shape:'box',sizeM:[.02,.01,.03]}}];
  const carriedInfo = inspectMechanicalAssembly(carried,{bodyId:'lever'});
  assert.deepEqual(carriedInfo.bodies[0].dependencies.mounts,['electronics']);
  assert.throws(() => editMechanicalAssembly(carried,{type:'body.remove',id:'lever'}),error =>
    error.code === 'MECHANICAL_DEPENDENCY' && error.detail.mounts[0] === 'electronics');
  let plant = createMechanicalPlant({name:'Two parts',battery:battery(),bodies:[body('part'),body('spare')]});
  const modelBindings = [{modelId:'assembly',nodeId:'cover',bodyId:'spare'}];
  assert.throws(() => editMechanicalAssembly(plant,{type:'body.remove',id:'spare'},{modelBindings}),error =>
    error.code === 'MECHANICAL_DEPENDENCY' && error.detail.models[0].nodeId === 'cover');
  plant = editMechanicalAssembly(plant,{type:'body.remove',id:'spare'});
  assert.equal(plant.bodies.length,1);
  assert.throws(() => editMechanicalAssembly(plant,{type:'body.remove',id:'part'}),error => error.code === 'MECHANICAL_BODY_REQUIRED');
  assert.deepEqual(system,original);
});

test('invalid edits reject atomically: misplaced anchors, nonphysical mass, unknown fields, cycles and missing supply',() => {
  const original = freeze(createProductPlantExampleSpec());
  assert.throws(() => editMechanicalAssembly(original,{type:'body.patch',id:'lever',patch:{positionM:[2,0,0]}}),/initial anchors/);
  assert.throws(() => editMechanicalAssembly(original,{type:'body.patch',id:'wheel',patch:{massKg:-1}}),/massKg/);
  assert.throws(() => editMechanicalAssembly(original,{type:'body.patch',id:'wheel',patch:{fakeCollision:true}}),/not supported/);
  assert.throws(() => editMechanicalAssembly(original,{type:'body.patch',id:'wheel',patch:{},worldAnchorM:[0,0,0]}),/not supported/);
  assert.throws(() => editMechanicalAssembly(original,{type:'constructor'}),error => error.code === 'INVALID_MECHANICAL_EDIT');
  assert.throws(() => editMechanicalAssembly(original,{type:'joint.upsert',worldAnchorM:[0,0,0],
    joint:{id:'loop',kind:'fixed',parentId:'wheel',childId:'sled'}}),/cyclic joint chain/);
  assert.throws(() => createMechanicalPlant({name:'No supply',bodies:[body('part')]}),error => error.code === 'MECHANICAL_SUPPLY_REQUIRED');
  assert.throws(() => editMechanicalAssembly({...createBenchSystemSpec(),plant:null},{type:'body.upsert',body:body('part')}),
    error => error.code === 'MECHANICAL_PLANT_REQUIRED');
  assert.equal(original.bodies[2].positionM[0],.22);
});

test('shape replacement retains its local frame and friction while removing incompatible old dimensions',() => {
  const plant = createMechanicalPlant({name:'Shape edit',battery:battery(),bodies:[body('part')]});
  const changed = editMechanicalAssembly(plant,{type:'body.patch',id:'part',patch:{collision:{shape:'sphere',radiusM:.04}}});
  const collision = changed.bodies[0].collision;
  assert.equal(collision.shape,'sphere');
  assert.equal(collision.sizeM,undefined);
  assert.equal(collision.friction,.7);
  assert.deepEqual(collision.positionM,[0,0,0]);
});

test('created proxy contacts the floor in the real rigid body engine; disabling its contact actually falls through',async t => {
  const floor = body('floor',{kind:'fixed',bounds:bounds([-.5,-.04,-.5],[.5,0,.5])});
  const part = body('part',{bounds:bounds([-.05,.3,-.05],[.05,.4,.05])});
  const spec = createMechanicalPlant({name:'Drop check',bodies:[floor,part],battery:battery()});
  const contact = await createProductPlant(spec);
  const disabled = await createProductPlant(editMechanicalAssembly(spec,{type:'body.patch',id:'part',patch:{contactEnabled:false}}));
  t.after(() => { contact.dispose(); disabled.dispose(); });
  for (let i=0;i<160;i++) { contact.step(); disabled.step(); }
  const solidY = find(contact.snapshot().bodies,'part').positionM[1];
  const ghostY = find(disabled.snapshot().bodies,'part').positionM[1];
  close(solidY,.05,.004);
  assert.ok(ghostY < -2,`contact-disabled body should fall through, got ${ghostY}`);
});

test('a fixed assembly connection constrains a real dynamic child rather than changing only its visual hierarchy',async t => {
  const base = body('base',{kind:'fixed',bounds:bounds([-.05,.2,-.05],[.05,.3,.05])});
  const child = body('child',{bounds:bounds([.1,.2,-.05],[.2,.3,.05])});
  const initial = createMechanicalPlant({name:'Fixed connection',battery:battery(),bodies:[base,child]});
  const connected = editMechanicalAssembly(initial,{type:'joint.upsert',worldAnchorM:[.1,.25,0],
    joint:{id:'connection',kind:'fixed',parentId:'base',childId:'child'}});
  const plant = await createProductPlant(connected);
  t.after(() => plant.dispose());
  for (let i=0;i<160;i++) plant.step();
  const observed = find(plant.snapshot().bodies,'child');
  close(observed.positionM[0],.15,.002);
  close(observed.positionM[1],.25,.002);
  const inspected = inspectMechanicalAssembly(connected,{bodyId:'child'});
  assert.equal(inspected.bodies.length,1);
  assert.deepEqual(inspected.bodies[0].dependencies.joints,['connection']);
  assert.equal(inspected.joints[0].kind,'fixed');
  assert.match(inspected.collisionModel,/primitive/i);
});
