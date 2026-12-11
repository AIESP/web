import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {workbenchBand,defaultPanelOrder,sanitizeDockLayout} from '../web/platform/v3/panels.js';
import {formatSimulationTime,telemetryValues} from '../web/platform/v3/workbench.js';

test('responsive boundaries choose independent layout bands',()=>{
  for(const [width,expected]of [[390,'mobile'],[767,'mobile'],[768,'tablet'],[1023,'tablet'],[1024,'compact'],[1280,'compact'],[1439,'compact'],[1440,'desktop']])assert.equal(workbenchBand(width),expected);
  for(const width of [-1,NaN,Infinity])assert.throws(()=>workbenchBand(width));
});
test('workspace presets identify actual panel types and keep programming in a primary editor',()=>{
  assert.equal(defaultPanelOrder('program','desktop')[0],'code');
  assert.deepEqual(defaultPanelOrder('build','mobile'),['device','models','connections','sensors','properties']);
  for(const space of ['program','build','simulate'])for(const band of ['desktop','compact','tablet','mobile']){const ids=defaultPanelOrder(space,band);assert.equal(new Set(ids).size,ids.length);assert.ok(ids.includes('device'));}
  assert.throws(()=>defaultPanelOrder('unknown','desktop'));
});
test('saved dock layouts cannot request unknown modules, credentials or separate windows',()=>{
  const layout={grid:{root:{type:'leaf',data:{id:'group',views:['device']}}},panels:{device:{id:'device',contentComponent:'untrusted',params:{url:'https://example.invalid/'}}}};
  const safe=sanitizeDockLayout(layout);assert.equal(safe.panels.device.contentComponent,'aiesp-panel');assert.deepEqual(safe.panels.device.params,{panelId:'device'});assert.equal(layout.panels.device.contentComponent,'untrusted');
  assert.throws(()=>sanitizeDockLayout({...layout,panels:{other:{id:'other'}}}));
  assert.throws(()=>sanitizeDockLayout({...layout,floatingGroups:[{}]}));
  assert.throws(()=>sanitizeDockLayout({...layout,grid:{authorization:'private-value'}}));
  assert.throws(()=>sanitizeDockLayout({...layout,grid:{text:'x'.repeat(132000)}}));
  assert.throws(()=>sanitizeDockLayout(JSON.parse('{"grid":{},"panels":{},"__proto__":{}}')));
});
test('simulation time is derived from a supplied guest clock, not wall time',()=>{
  assert.equal(formatSimulationTime(5.2),'00:05.200');assert.equal(formatSimulationTime(3600.005),'60:00.005');
  for(const value of [undefined,-1,NaN])assert.equal(formatSimulationTime(value),'00:00.000');
});
test('telemetry preserves source meaning and does not manufacture unimplemented signals',()=>{
  assert.deepEqual(telemetryValues({}),[]);
  assert.deepEqual(telemetryValues({servos:[{id:'pan',targetDegrees:90}]}),[]);
  const rows=telemetryValues({servos:[{id:'tilt',positionDegrees:12,targetDegrees:90}],imu:{source:'flight',accelG:[0,1,0]},motors:[{id:'motor-0',duty:.25}],powerEnvironment:{batteryVoltageUv:4100000}});
  assert.equal(rows[0].value,12);assert.equal(rows.find(row=>row.id==='motor:motor-0').value,25);assert.equal(rows.find(row=>row.id==='voltage').value,4.1);assert.equal(rows.find(row=>row.id==='imu:0').source,'环境模型输入');
});
test('the locally shipped dockview distribution matches its recorded release digest',()=>{
  const base=new URL('../web/platform/v3/vendor/',import.meta.url),receipt=JSON.parse(readFileSync(new URL('dockview-core.json',base))),script=readFileSync(new URL(receipt.entry,base));
  assert.equal(receipt.version,'8.11.1');assert.equal(receipt.license,'MIT');assert.equal(createHash('sha256').update(script).digest('hex'),receipt.sha256);
  assert.ok(readFileSync(new URL('LICENSE.dockview-core.txt',base),'utf8').includes('MIT'));
});
