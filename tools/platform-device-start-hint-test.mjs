import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {deviceStartHint,isServoBenchFirmware} from '../web/platform/device-start-hint.js';
import {readProjectZip} from '../web/platform/v3/project-zip.js';
import {restoreFirmwareSource} from '../web/platform/v3/firmware/build-service.js';
import {assembleLocalFirmware} from '../web/platform/local-firmware.js';
import {t} from '../web/platform/i18n.js';
import en from '../web/platform/locales/en.js';

const device = {runtime:{board:'stopwatch'}, display:{}, model:{}};
const hint = options => deviceStartHint({product:device,status:'configured',...options});

test('startup guidance preserves the existing transport gates in every runtime state', () => {
  const flags = [false,true];
  for (const status of ['idle','configured','loading','ready','running','paused','error','disposed'])
  for (const executable of flags) for (const canLoad of flags)
  for (const busy of flags) for (const sessionBusy of flags) for (const lapLocked of flags) {
    const input = {status,product:executable?device:{runtime:{},model:{}},canLoad,busy,sessionBusy,lapLocked};
    const response = hint(input);
    const disabled = lapLocked || busy || sessionBusy || !executable || status === 'running' || status === 'loading'
      || !(['ready','paused'].includes(status) || canLoad);
    assert.equal(Boolean(response.disabled),disabled,JSON.stringify(input));
    assert.ok(response.title);
    if (response.chooseFirmware) assert.ok(disabled && executable && !canLoad && !busy && !sessionBusy && !lapLocked);
  }
});

test('an empty selection is distinct from a reference and from an unavailable board', () => {
  for (const display of [{},null]) {
    const empty = hint({product:{...device,display}});
    assert.equal(empty.chooseFirmware,true);
    assert.match(empty.title,/尚未选择固件/);
    assert.doesNotMatch(empty.description,/已编译|已加载|按下启动|亮屏/);
  }
  const reference = hint({referenceOnly:true});
  assert.equal(reference.chooseFirmware,true);
  assert.match(reference.title,/暂不可加载/);
  const preview = hint({product:{runtime:{status:'unavailable'},model:{}},canLoad:true});
  assert.equal(preview.chooseFirmware,false);
  assert.match(preview.description,/不能运行固件/);
  assert.match(hint({product:{runtime:{}}}).title,/资料与配置/);
});

test('the selected source, loaded guest, and running guest have distinct instructions', () => {
  const selected = hint({canLoad:true});
  assert.equal(selected.title,'已选择固件');
  assert.doesNotMatch(selected.description,/已编译|已加载|已运行|A\+B/);
  assert.match(hint({canLoad:true,officialStopwatch:true}).description,/A\+B/);
  assert.match(hint({status:'ready'}).description,/已加载/);
  assert.match(hint({status:'paused'}).description,/继续/);
  assert.equal(hint({status:'running'}).title,'固件运行中');
  assert.match(hint({status:'running'}).description,/等待屏幕/);
  assert.match(hint({status:'running',product:{...device,display:null}}).description,/串口/);
  assert.match(hint({status:'loading',runAfterLoad:true}).description,/自动启动/);
  assert.doesNotMatch(hint({status:'loading'}).description,/自动启动/);
  assert.match(hint({status:'error',canLoad:true}).title,/失败/);
});

test('all guidance has an English translation', () => {
  for (const options of [{},{canLoad:true},{canLoad:true,officialStopwatch:true},{referenceOnly:true},
    {product:{runtime:{}}},{product:{runtime:{},model:{}}},{busy:true},{sessionBusy:true},{lapLocked:true},
    {status:'loading'},{status:'loading',runAfterLoad:true},{status:'ready'},{status:'paused'},
    {status:'running'},{status:'running',product:{...device,display:null}},{status:'error',canLoad:true}]) {
    const {title,description} = hint(options);
    for (const phrase of [title,description]) assert.doesNotMatch(t(phrase,en),/\p{Script=Han}/u,phrase);
  }
});

test('only the bundled servo image gets UART guidance, before and after loading', async () => {
  const folder = new URL('../web/platform/v3/examples/servo-bench/',import.meta.url);
  const {project,assets} = await readProjectZip(await readFile(new URL('servo-bench.aiesp.zip',folder)));
  assert.equal(project.files['main/main.c'],await readFile(new URL('main.c',folder),'utf8'));
  assert.match(project.files['main/main.c'],/BENCH angle=/);
  const store = {getAsset:hash=>assets.find(file=>file.sha256===hash).data};
  const source = await restoreFirmwareSource(store,project,project.build.lastBuild);
  const layout = await assembleLocalFirmware(source,{board:'stopwatch',flashBytes:4*1024*1024});
  const segments = layout.segments.map(({offset,data})=>({offset,bytes:data.length,
    sha256:createHash('sha256').update(data).digest('hex')}));
  const firmware = {source:'local',localLayout:{format:source.format,segments}};
  const selected = {project,status:'configured',restoredBuild:true};
  const loaded = {project,status:'running',firmware};
  for(const status of ['configured','ready','running','paused']){
    const servoBench = isServoBenchFirmware(status==='configured'?selected:{...loaded,status});
    assert.equal(servoBench,true,status);
    const guidance = hint({servoBench,status,canLoad:true});
    assert.equal(guidance.benchOutput,true);
    assert.equal(Boolean(guidance.disabled),status==='running');
    assert.match(guidance.description,/不显示画面.*UART0/);
    assert.match(guidance.description,status==='running'?/BENCH angle/:status==='paused'?/继续/:/启动/);
    assert.doesNotMatch(t(guidance.description,en),/\p{Script=Han}/u);
  }
  assert.equal(isServoBenchFirmware({...selected,restoredBuild:false}),false);
  assert.equal(isServoBenchFirmware({...selected,firmware}),false);
  for(const change of [
    value=>value.project.scene.productId='m5stack-k010-v11',
    value=>value.project.scene.firmware={url:'other.bin'},
    value=>value.project.build.selection.type='import',
    value=>value.project.build.lastBuild.receipt.artifacts[0].sha256='0'.repeat(64),
    value=>value.project.build.lastBuild.receipt.artifacts[3].sha256='0'.repeat(64),
    value=>value.firmware.localLayout.segments[2].sha256='0'.repeat(64),
    value=>value.firmware.localLayout.segments[0].offset=4096,
    value=>value.firmware.source='remote',
    value=>delete value.firmware,
    value=>value.status='error',
  ]){
    const copy=structuredClone(loaded);
    change(copy);
    assert.equal(isServoBenchFirmware(copy),false,String(change));
  }
});
