import test from 'node:test';
import assert from 'node:assert/strict';
import {stackomaDemoId, sharedStartup, setSharedPlayback, shareFirmwareSource, workbenchDemo, workbenchEntry} from '../web/platform/shared-startup.js';
import {installAutomation} from '../web/platform/automation.js';

test('only an explicit lap link drives, the XIAO robot link opens an isolated assembly', () => {
  const base = 'https://example.org/web/platform/';
  const entry = workbenchEntry(base + 'index.html?lang=zh-CN&example=custom#scene=other', {demo:'seeed-xiao-robot-kit'});
  assert.equal(entry, base + '?workbench=3&lang=zh-CN&demo=seeed-xiao-robot-kit');
  assert.deepEqual(workbenchDemo(entry), {
    id:'seeed-xiao-robot-kit',starter:'seeed-xiao-robot-kit',productId:'seeed-xiao-esp32s3-plus',runLap:false,
  });
  assert.equal(workbenchDemo(workbenchEntry(entry,{demo:'stackoma-lap'})).runLap, true);
  const hairpin=workbenchEntry(entry,{demo:'stackoma-hairpin'});
  assert.equal(hairpin,base+'?workbench=3&lang=zh-CN&demo=stackoma-hairpin');
  assert.deepEqual(workbenchDemo(hairpin.replace('workbench=3','workbench=pro')),{
    id:'stackoma-hairpin',starter:'stackoma-v6',productId:'m5stack-k151',runLap:true,scenarioId:'hairpin-turn',
  });
  assert.equal(workbenchDemo(hairpin.replace('workbench=3','workbench=basic')),null);
  assert.equal(workbenchEntry(entry), base + '?workbench=3&lang=zh-CN');
  assert.throws(() => workbenchEntry(entry,{demo:'random-project'}), /Unknown demo/);
  for (const extra of ['&workbench=3','&demo=stackoma-lap','&autostart=1','&example=none','#scene=other','&firmware=url']) {
    assert.equal(workbenchDemo(entry + extra), null, extra);
    assert.equal(workbenchDemo(hairpin + extra), null, extra);
  }
  assert.equal(workbenchDemo(entry.replace('workbench=3&','')), null);
});

const source = {url: 'https://example.org/factory.bin'};
const restored = {productId: 'device', firmware: source};
const product = {runtime: {board: 'stopwatch'}};
const plan = (query = '', overrides = {}) => sharedStartup(new URLSearchParams(query), {restored, product, ...overrides});

test('shared scenes run by default; plain visits, invalid scenes and explicit opt-out do not', () => {
  assert.equal(plan(), 'run'); // Includes existing scene links made before autostart was added.
  assert.equal(plan('', {restored: null}), 'manual');
  assert.equal(plan('autostart=1', {restored: null}), 'manual');
  assert.equal(plan('autostart=0'), 'manual');
  assert.equal(plan('autostart=0&autoplay=1', {recording: {events: []}}), 'manual');
  assert.equal(plan('', {restored: {...restored, firmware: null}}), 'missing-firmware');
  assert.equal(plan('', {product: {runtime: {status: 'unavailable'}}}), 'unavailable');
});

test('recordings replay by default but invalid recordings stop automatic execution', () => {
  assert.equal(plan('', {recording: {events: []}}), 'replay');
  assert.equal(plan('autoplay=0', {recording: {events: []}}), 'run');
  assert.equal(plan('', {invalidRecording: true}), 'invalid-recording');
  assert.equal(plan('autoplay=0', {invalidRecording: true}), 'run');
  assert.equal(plan('', {restored: {...restored, firmware: null}, recording: {events: []}}), 'missing-firmware');
});

test('automation share carries playback choices and preserves repository subpaths', async () => {
  const scene = {schemaVersion: '1', productId: 'device', firmware: source, accessories: [], localAccessories: [], keyMapping: {}, view: {mode: 'studio'}};
  const runtime = {observe: async () => ({scene}), subscribe: () => () => {}};
  const api = installAutomation(runtime, {target: {location: {href: 'https://example.org/repo/platform/index.html'}}});
  const shared = new URL(await api.share({mode: 'embed'}));
  assert.equal(shared.pathname, '/repo/platform/embed.html');
  const params = new URLSearchParams(shared.hash.slice(1));
  assert.equal(params.get('autostart'), '1'); assert.equal(params.get('autoplay'), '1');
  const manual = new URLSearchParams(new URL(await api.share({autostart: false})).hash.slice(1));
  assert.equal(manual.get('autostart'), '0'); assert.equal(manual.get('autoplay'), '0');
  const withoutReplay = new URLSearchParams(new URL(await api.share({autoplay: false})).hash.slice(1));
  assert.equal(withoutReplay.get('autostart'), '1'); assert.equal(withoutReplay.get('autoplay'), '0');
  await assert.rejects(api.share({autostart: '0'}), {code: 'INVALID_INPUT'});
  assert.throws(() => setSharedPlayback(new URLSearchParams(), {autoplay: 1}), {code: 'INVALID_INPUT'});
});

test('sharing keeps the loaded firmware while browsing another Spark entry',()=>{
 const scene={firmware:{...source,sha256:'a'.repeat(64),bootMode:'rom'}};
 for(const status of ['running','paused','ready'])for(const selectedSource of [null,{url:'https://example.org/other.bin'}])assert.deepEqual(shareFirmwareSource({scene,status,firmware:{source:'remote'},selectedSource}),scene.firmware);
 assert.equal(shareFirmwareSource({scene,status:'running',firmware:{source:'local'},selectedSource:source}),null);
 assert.deepEqual(shareFirmwareSource({scene,status:'configured',firmware:null,selectedSource:source}),source);
});
test('a source-less API share is explicitly a preview, never an autostart promise',async()=>{
 const scene={schemaVersion:'1',productId:'device',firmware:null,accessories:[],keyMapping:{},view:{mode:'studio'}};
 const api=installAutomation({observe:async()=>({scene}),subscribe:()=>()=>{}},{target:{location:{href:'https://example.org/repo/platform/'}}});
 const params=new URLSearchParams(new URL(await api.share({mode:'embed'})).hash.slice(1));assert.equal(params.get('autostart'),'0');assert.equal(params.get('autoplay'),'0');
});

test('road test demo URLs are explicit and isolated from old practice routes, saved projects and commands',()=>{
  const base='https://example.org/web/platform/?workbench=pro&lang=zh-CN';
  for(const [route,id] of Object.entries({
    'straight-lane':'stackoma-straight','pedestrian-crosswalk':'stackoma-crosswalk',
    'bridge-deck':'stackoma-bridge','tunnel-entry':'stackoma-tunnel',
    'road-series':'stackoma-road-series',hairpin:'stackoma-mountain','s-bend':'stackoma-s-bend',
    'double-lane-change':'stackoma-moose','grade-control':'stackoma-hill-start','lead-braking':'stackoma-braking',
    'hairpin-turn':'stackoma-hairpin','circle-lap':'stackoma-lap',
  })){
    assert.equal(stackomaDemoId(route),id);
    const url=base+'&demo='+id;
    for(const u of [url,workbenchEntry(base,{demo:id})]){
      const demo=workbenchDemo(u);
      assert.equal(demo.starter,'stackoma-v6');
      assert.equal(demo.runLap,true);
      assert.equal(demo.scenarioId??'circle-lap',route);
      for(const suffix of ['&command=run_start','#projectId=saved','&demo=stackoma-lap','&firmware=other',
        '&workbench=basic','&autostart=1','&scenarioId=other','#space=code&panel=editor']){
        assert.equal(workbenchDemo(u+suffix),null);
      }
    }
  }
  assert.equal(stackomaDemoId('constructor'),null);
  assert.equal(workbenchDemo(base+'&demo=stackoma-unknown'),null);
});
