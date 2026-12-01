import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {accessoryChoicesForProduct} from '../web/platform/accessory-selection.js';
import {buildConnectionGraph} from '../web/platform/accessory-planner.js';
import {analyzeConnectionTopology} from '../web/platform/connection-topology.js';

test('current U020 catalog metadata preserves unknown voltage and cannot authorize a route',()=>{
 const json=name=>JSON.parse(readFileSync(new URL('../web/platform/'+name,import.meta.url)));
 const entry=json('catalog/accessories.json').items.find(x=>x.sku==='U020');assert.ok(entry);assert.equal(entry.connector.voltage,null);assert.equal(entry.model.status,'visual-only');
 const choice=accessoryChoicesForProduct({manufacturer:'M5Stack',interfaces:[{type:entry.connector.type,external:true}]},[entry],{id:entry.id});assert.equal(choice.id,entry.id);assert.equal(choice.choices[0].connector.voltage,null);assert.match(choice.notice,/电压资料待核实/);
 const data=json('catalog/accessory-connections.json'),definition=data.definitions.find(x=>x.id===entry.id),host=data.hosts.find(x=>x.id==='m5stack-stopwatch-i2c');assert.ok(definition&&host);const input=definition.ports.find(x=>x.direction==='in');assert.ok(input);assert.equal(input.interfaceAudit.voltage,null);assert.equal(input.supplyRangeV,undefined);assert.deepEqual(input.pins,[]);
 const graph=buildConnectionGraph({hostId:host.id,nodes:[{id:'u020',definitionId:entry.id,parentId:host.id,fromPortId:'grove',toPortId:input.id}]},data),result=analyzeConnectionTopology(graph);assert.equal(result.canConnect,false);assert.equal(result.simulationSupport,'unavailable');assert.notEqual(result.electricalCompatibility,'compatible');
 const model=json('assets/'+entry.id+'/model.json');assert.ok(model.connectorAnchors.length);assert.ok(model.connectorAnchors.every(x=>x.allowConnections===false));
});
