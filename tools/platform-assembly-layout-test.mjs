import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {HOST_NODE,initialAssembly,assemblyContext,addAssemblyDeviceAtPort,editAssembly,validateAssemblyShape,createAssemblyHistory} from '../web/platform/assembly.js';
import {layoutAssemblyDiagram,assemblyCardHeight,ASSEMBLY_CARD_WIDTH} from '../web/platform/assembly-picker.js';
import {assemblyWireRoute} from '../web/platform/assembly-wires.js';
import {createDefaultScene,validateScene,encodeScene,decodeScene} from '../web/platform/catalog.js';
const json=async name=>JSON.parse(await readFile(new URL('../web/platform/catalog/'+name+'.json',import.meta.url)));
const catalog={products:(await json('products')).items,accessories:(await json('accessories')).items,firmwares:(await json('firmwares')).items},connections=await json('accessory-connections');
const scene=createDefaultScene(catalog,'m5stack-k151'),context=g=>assemblyContext({...scene,assembly:g},catalog,connections),empty=()=>initialAssembly(scene,catalog,connections);
const add=(g,id,catalogId,nodeId,portId)=>addAssemblyDeviceAtPort(g,{id,catalogId,parameters:{}},{nodeId,portId},scene,catalog,connections).graph;
function reported(){let g=empty();g=add(g,'imu','m5stack-unit-dof10-u230',HOST_NODE,'grove-3');g=add(g,'encoder','m5stack-chain-encoder-u207',HOST_NODE,'grove-2');return add(g,'relay','m5stack-unit-4relay-u097',HOST_NODE,'grove-1');}
function assertSeparated(g,layout){const ctx=context(g),boxes=[...ctx.nodes.values()].map(n=>{const[x,y]=layout.points.get(n.id);return {x,y,right:x+ASSEMBLY_CARD_WIDTH,bottom:y+assemblyCardHeight(n)};});for(let i=0;i<boxes.length;i++)for(const b of boxes.slice(i+1)){const a=boxes[i];assert.ok(a.right<=b.x||b.right<=a.x||a.bottom<=b.y||b.bottom<=a.y);}}
test('reported three branches arrange horizontally in source port order, independent of link insertion',()=>{
 const g=reported(),before=structuredClone(g),layout=layoutAssemblyDiagram(g,context(g)),host=layout.points.get(HOST_NODE);
 for(const id of ['relay','encoder','imu'])assert.ok(layout.points.get(id)[0]>host[0]);assert.ok(layout.points.get('relay')[1]<layout.points.get('encoder')[1]);assert.ok(layout.points.get('encoder')[1]<layout.points.get('imu')[1]);
 assert.ok(layout.height<650);assertSeparated(g,layout);assert.deepEqual(layoutAssemblyDiagram({...g,links:[...g.links].reverse()},context(g)),layout);assert.deepEqual(g,before);
});
test('nested branches and32 bounded devices have one stable placement each without overlap',()=>{
 let g=empty();for(let i=0;i<32;i++)g=add(g,'hub:'+i,'m5stack-unit-hub-u006',i?'hub:'+Math.floor((i-1)/3):HOST_NODE,i?'port-'+((i-1)%3+1):'grove-1');
 const layout=layoutAssemblyDiagram(g,context(g));assert.equal(layout.points.size,33);assertSeparated(g,layout);assert.deepEqual(layoutAssemblyDiagram(g,context(g)),layout);assert.ok(layout.width<2500);assert.ok(layout.height<8000);
});
test('arrange is idempotent, retains3D poses and edges and undoes as a single action',()=>{
 let g=reported();g.positions={[HOST_NODE]:[420,20],relay:[12,700]};g.positions3d={[HOST_NODE]:[10,2,0],relay:[82,-30,6]};g.appliedRevision=g.revision;
 const history=createAssemblyHistory();history.push(g);const arranged=editAssembly(g,{type:'arrange'},context(g));assert.deepEqual(arranged.positions,{});assert.deepEqual(arranged.positions3d,g.positions3d);assert.deepEqual(arranged.links,g.links);assert.equal(arranged.appliedRevision,arranged.revision);assert.deepEqual(editAssembly(arranged,{type:'arrange'},context(arranged)),arranged);assert.deepEqual(history.undo(arranged),g);
 const manual=layoutAssemblyDiagram(g,context(g));assert.deepEqual(manual.points.get('relay'),[12,700]);assertSeparated(arranged,layoutAssemblyDiagram(arranged,context(arranged)));
});
test('3D object positions are portable, validated, and independent of wiring and2D layout',()=>{
 let g=reported();g.appliedRevision=g.revision;const moved=editAssembly(g,{type:'position3d',id:'encoder',position:[120,-45,4]},context(g));assert.equal(moved.revision,moved.appliedRevision);assert.deepEqual(moved.links,g.links);assert.deepEqual(moved.positions,g.positions);
 const shared=decodeScene(encodeScene({...scene,assembly:moved}));assert.deepEqual(shared.assembly.positions3d,{encoder:[120,-45,4]});assert.equal(validateScene(shared,catalog).valid,true);
 for(const point of [[1,2],[1,NaN,3],[1,Infinity,3],[10001,0,0],['1',2,3]])assert.throws(()=>editAssembly(g,{type:'position3d',id:'encoder',position:point},context(g)),{code:'ASSEMBLY_INVALID'});
 assert.ok(validateAssemblyShape({...moved,positions3d:{unknown:[1,2,3]}}).length);assert.throws(()=>editAssembly(g,{type:'position3d',id:'unknown',position:[1,2,3]},context(g)),{code:'ASSEMBLY_DEVICE'});
 const removed=editAssembly(moved,{type:'remove',id:'encoder'},context(moved));assert.equal(removed.positions3d.encoder,undefined);assert.deepEqual(g.positions3d,undefined);
});
test('diagram routes are smooth, directed, finite and keep loose ends distinct',()=>{
 const route=assemblyWireRoute([248,124],[344,248]);assert.match(route.d,/^M 248 124 C/);assert.ok(route.d.endsWith('344 248'));assert.deepEqual(route.start,[248,124]);assert.deepEqual(route.finish,[344,248]);assert.ok(!route.d.includes('NaN'));
 const back=assemblyWireRoute([344,124],[24,248],{sourceBox:{left:120,right:344,bottom:300},targetBox:{left:24,right:248,bottom:380}});assert.match(back.d,/ Q /);assert.ok(back.bounds.bottom>380);assert.ok(back.bounds.right>344);
 const loose=assemblyWireRoute([248,124],null);assert.notDeepEqual(loose.start,loose.finish);assert.ok(loose.d.includes('C'));
});
