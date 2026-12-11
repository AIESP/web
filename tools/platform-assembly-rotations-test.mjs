import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {HOST_NODE,assemblyContext,initialAssembly,editAssembly,validateAssemblyShape,createAssemblyHistory} from '../web/platform/assembly.js';
import {projectAssemblyScene} from '../web/platform/assembly-runtime.js';
import {normalizeAssemblyRotation,isAssemblyRotation} from '../web/platform/assembly-transform.js';
import {normalizeAssemblyRotations} from '../web/platform/scene-edit-gestures.js';
import {createDefaultScene,validateScene,encodeScene,decodeScene} from '../web/platform/catalog.js';
import {createPageStateStore} from '../web/platform/page-state.js';

const json=async name=>JSON.parse(await readFile(new URL(`../web/platform/catalog/${name}.json`,import.meta.url)));
const catalog={products:(await json('products')).items,accessories:(await json('accessories')).items,firmwares:(await json('firmwares')).items};
const connections=await json('accessory-connections');
const scene=createDefaultScene(catalog,'m5stack-k151');
const context=graph=>assemblyContext({...scene,assembly:graph},catalog,connections);
function fixture(){
  let graph=initialAssembly(scene,catalog,connections);
  for(const id of ['left','right'])graph=editAssembly(graph,{type:'add',device:{id,catalogId:'m5stack-unit-button-u027',parameters:{}}},context(graph));
  graph.positions={[HOST_NODE]:[10,20],left:[300,20],right:[300,140]};
  graph.positions3d={[HOST_NODE]:[0,0,0],left:[80,0,0],right:[-80,0,0]};
  return graph;
}

test('rotating one node retains all other poses, links and source graph',()=>{
  const graph=fixture();graph.appliedRevision=graph.revision;
  graph.rotations3d={right:[0,0,0,1]};
  const before=structuredClone(graph),rotation=[0,0,4,4];
  const edited=editAssembly(graph,{type:'rotation3d',id:'left',rotation},context(graph));
  assert.deepEqual(graph,before);
  assert.deepEqual(rotation,[0,0,4,4]);
  assert.deepEqual(edited.rotations3d.right,[0,0,0,1]);
  assert.ok(Math.abs(edited.rotations3d.left[2]-Math.SQRT1_2)<1e-15);
  assert.ok(Math.abs(edited.rotations3d.left[3]-Math.SQRT1_2)<1e-15);
  assert.deepEqual(edited.positions3d,graph.positions3d);
  assert.deepEqual(edited.positions,graph.positions);
  assert.deepEqual(edited.links,graph.links);
  assert.deepEqual(edited.devices,graph.devices);
  assert.equal(edited.revision,before.revision+1);
  assert.equal(edited.appliedRevision,edited.revision,'a visual-only edit does not require reapplying guest routes');
  const dirty=editAssembly(before,{type:'rotation3d',id:HOST_NODE,rotation:[0,1,0,1]},context(before));
  delete dirty.appliedRevision;
  const stillDirty=editAssembly(dirty,{type:'rotation3d',id:'right',rotation:[0,0,1,1]},context(dirty));
  assert.equal(stillDirty.appliedRevision,undefined,'a rotation cannot mark other draft edits as applied');
});

test('object rotations survive scene share, runtime projection and page recovery independently of view orientation',()=>{
  let graph=fixture();
  graph=editAssembly(graph,{type:'rotation3d',id:HOST_NODE,rotation:[0,1,0,1]},context(graph));
  graph=editAssembly(graph,{type:'rotation3d',id:'left',rotation:[1,0,0,1]},context(graph));
  const configured={...scene,assembly:graph},shared=decodeScene(encodeScene(configured));
  assert.deepEqual(shared.assembly.rotations3d,graph.rotations3d);
  assert.equal(validateScene(shared,catalog).valid,true);
  const projected=projectAssemblyScene(shared,graph,catalog);
  assert.deepEqual(projected.assembly.rotations3d,graph.rotations3d);
  assert.equal(projected.productId,scene.productId);
  assert.deepEqual(projected.firmware,scene.firmware);
  const values=new Map(),storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
  const store=createPageStateStore({storage,validateScene:value=>validateScene(value,catalog).valid});
  const page={scene:configured,ui:{viewer:{orientation:[0,0,0,1],zoom:1}}};
  store.write(page);
  page.scene.assembly.rotations3d.left[0]=0;
  const saved=store.read();
  assert.deepEqual(saved.scene.assembly.rotations3d,shared.assembly.rotations3d);
  assert.deepEqual(saved.ui.viewer.orientation,[0,0,0,1]);
});

test('invalid or unknown rotation commands reject atomically; serialized rotations must be unit quaternions',()=>{
  const graph=fixture(),before=structuredClone(graph);
  for(const rotation of [undefined,null,{},[],[0,0,0],[0,0,0,0],[0,0,NaN,1],[0,Infinity,0,1],['0',0,0,1],new Array(4)]){
    assert.throws(()=>editAssembly(graph,{type:'rotation3d',id:'left',rotation},context(graph)),{code:'ASSEMBLY_INVALID'});
    assert.deepEqual(graph,before);
  }
  assert.throws(()=>editAssembly(graph,{type:'rotation3d',id:'unknown',rotation:[0,0,0,1]},context(graph)),{code:'ASSEMBLY_DEVICE'});
  for(const rotations3d of [[],null,{unknown:[0,0,0,1]},{left:[0,0,0,0]},{left:[0,0,1,1]},{left:[0,0,0,2]},Object.fromEntries(Array.from({length:34},(_,i)=>[String(i),[0,0,0,1]]))]){
    assert.ok(validateAssemblyShape({...graph,rotations3d}).length);
  }
  assert.deepEqual(validateAssemblyShape({...graph,rotations3d:{left:[0,0,0,-1]}}),[]);
});

test('remove and clear discard obsolete rotations; arrange and undo retain all remaining object transforms',()=>{
  let graph=fixture();
  graph=editAssembly(graph,{type:'rotation3d',id:HOST_NODE,rotation:[0,1,0,1]},context(graph));
  graph=editAssembly(graph,{type:'rotation3d',id:'left',rotation:[1,0,0,1]},context(graph));
  const history=createAssemblyHistory();history.push(graph);
  const arranged=editAssembly(graph,{type:'arrange'},context(graph));
  assert.deepEqual(arranged.rotations3d,graph.rotations3d);
  assert.deepEqual(history.undo(arranged),graph);
  assert.deepEqual(history.redo(graph),arranged);
  const removed=editAssembly(graph,{type:'remove',id:'left'},context(graph));
  assert.equal(removed.rotations3d.left,undefined);
  assert.deepEqual(removed.rotations3d[HOST_NODE],graph.rotations3d[HOST_NODE]);
  assert.equal(graph.rotations3d.left.length,4);
  assert.equal(editAssembly(graph,{type:'clear'},context(graph)).rotations3d,undefined);
});

test('viewer quaternion normalization is copied, bounded and stable for tiny and large finite inputs',()=>{
  for(const value of [[1e308,1e308,1e308,1e308],[Number.MIN_VALUE,0,0,Number.MIN_VALUE],[0,0,0,-1]]){
    const rotation=normalizeAssemblyRotation(value);
    assert.ok(isAssemblyRotation(rotation));
    assert.ok(rotation.every(Number.isFinite));
  }
  const input={left:[0,0,2,2]},copy=normalizeAssemblyRotations(input);
  copy.left[2]=0;
  assert.deepEqual(input,{left:[0,0,2,2]});
  assert.deepEqual(normalizeAssemblyRotations(),{});
  for(const bad of [[],null,{a:[0,0,0,0]},{a:[0,0,Infinity,1]},{a:new Array(4)},{'':[0,0,0,1]},Object.fromEntries(Array.from({length:34},(_,i)=>[i,[0,0,0,1]]))])assert.throws(()=>normalizeAssemblyRotations(bad));
});
