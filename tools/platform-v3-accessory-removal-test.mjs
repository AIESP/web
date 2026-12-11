import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createDefaultScene,validateScene} from '../web/platform/catalog.js';
import {initialAssembly,addAssemblyDevice} from '../web/platform/assembly.js';
import {projectAssemblyScene} from '../web/platform/assembly-runtime.js';
import {planAccessoryRemoval} from '../web/platform/v3/accessory-removal.js';
import {createBenchSystemSpec} from '../web/platform/v3/system/system-spec.js';

const json=async name=>JSON.parse(await readFile(new URL(`../web/platform/catalog/${name}.json`,import.meta.url)));
const catalog={products:(await json('products')).items,accessories:(await json('accessories')).items,firmwares:(await json('firmwares')).items};
const connections=await json('accessory-connections');
function fixture(){
  const source=createDefaultScene(catalog,'m5stack-stopwatch');
  let graph=addAssemblyDevice(initialAssembly(source,catalog,connections),{id:'button',catalogId:'m5stack-unit-button-u027',parameters:{}},source,catalog,connections).graph;
  graph=addAssemblyDevice(graph,{id:'angle',catalogId:'m5stack-unit-angle-u005',parameters:{}},source,catalog,connections).graph;
  return projectAssemblyScene(source,graph,catalog);
}
test('removal disconnects only the catalog item and its payload mount, preserving physical bodies and unrelated configuration',()=>{
  const scene=fixture(),system=createBenchSystemSpec();
  system.plant.mounts=[{id:'button-mount',bodyId:'lever',target:{kind:'accessory',id:'button'},appearance:{shape:'box',sizeM:[.01,.02,.03]},collision:{shape:'box',sizeM:[.01,.02,.03]},massKg:.01}];
  const before=structuredClone({scene,system});
  const plan=planAccessoryRemoval({scene,system,catalog,accessoryId:'button'});
  assert.deepEqual({scene,system},before);assert.deepEqual(plan.scene.accessories.map(item=>item.id),['angle']);
  assert.equal(plan.removed.mounts[0].id,'button-mount');assert.equal(plan.system.plant.mounts.length,0);
  assert.deepEqual(plan.system.electronics.devices.map(item=>item.instanceId),['pwm','angle']);
  assert.deepEqual(plan.system.plant.bodies.map(item=>item.id),system.plant.bodies.map(item=>item.id));
  assert.deepEqual(plan.system.plant.joints.map(item=>item.id),system.plant.joints.map(item=>item.id));
  assert.ok(plan.removed.links.length);assert.ok(plan.scene.assembly.links.every(link=>link.a?.nodeId!=='button'&&link.b?.nodeId!=='button'));
  assert.equal(validateScene(plan.scene,catalog).valid,true);assert.equal(plan.requiresReload,true);
});
test('unknown accessory removal does not discard the current assembly',()=>{
  const scene=fixture(),before=structuredClone(scene);
  assert.throws(()=>planAccessoryRemoval({scene,catalog,accessoryId:'absent'}),{code:'ACCESSORY_NOT_FOUND'});
  assert.deepEqual(scene,before);
});
