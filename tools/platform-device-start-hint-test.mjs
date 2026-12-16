import assert from 'node:assert/strict';
import test from 'node:test';
import {deviceStartHint} from '../web/platform/device-start-hint.js';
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
