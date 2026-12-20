import {accessoryEvidence,accessorySubject,metrics,ACCESSORIES,serialDisplayText} from './accessory-evidence.js';
import {ENVIRONMENT_FIELDS} from '../environment-input.js';
import {buttonControls} from '../accessory-routing.js';
import {accessoryTestStimuli, accessoryTestTargets, runAccessoryTest, sameTestSession} from './accessory-tests.js';

export function mountAccessoryTests({container, api, project, controllerId, controllerName, openSerial, serialRun, onError = console.error}) {
  const doc = container.ownerDocument;
  const en = doc.documentElement.lang.startsWith('en');
  const t = (zh, english) => en ? english : zh;
  const make = (tag, text, className) => {
    const node = doc.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const select = () => make('select');
  const field = (label, input) => {
    const node = make('label', null, 'v3-field');
    node.append(make('span', label), input);
    return node;
  };
  const options = (node, choices, value = node.value) => {
    node.replaceChildren(...choices.map(([value, title]) => {
      const item = make('option', title);
      item.value = value;
      return item;
    }));
    if (choices.some(([id]) => id === value)) node.value = value;
  };
  const number = (value, min, max) => {
    const node = make('input');
    node.type = 'number';
    node.step = 'any';
    node.required = true;
    if (value !== undefined) node.value = value;
    if (min !== undefined) node.min = min;
    if (max !== undefined) node.max = max;
    return node;
  };

  const form = make('form');
  form.dataset.accessoryTests = '';
  if(controllerId)form.dataset.controllerId=controllerId;
  const owner=make('div',null,'v3-test-owner');
  if(controllerName)owner.append(make('strong',controllerName));
  const choice = select(), mode = select();
  const details = make('p', null, 'helper');
  const serial = make('input'), port = select(), stimulus = select();
  serial.type = 'text';
  serial.required = true;
  serial.maxLength = 256;
  serial.autocomplete = 'off';
  const timeout = number(10, 0.1, 120);
  const metric = select(), channel = select(), min = number(), max = number();
  const stimulusField = field(t('输入动作', 'Stimulus'), stimulus);
  const stimulusFields = make('div',null,'v3-test-params'), modeFields = make('div',null,'v3-test-params');
  const channelField = field(t('输出通道', 'Output channel'), channel);
  const portField = field(t('串口', 'Serial port'), port);
  const serialField = field(t('期望出现的文字', 'Expected text'), serial);
  const timeoutField = field(t('等待上限（秒）', 'Timeout (seconds)'), timeout);
  const metricField = field(t('测量项', 'Measurement'), metric);
  const minField = field(t('最小值（含）', 'Minimum (inclusive)'), min);
  const maxField = field(t('最大值（含）', 'Maximum (inclusive)'), max);
  const action = make('button', t('执行测试', 'Run test'), 'v3-button v3-primary');
  action.type = 'submit';
  const stop = make('button', t('取消', 'Cancel'), 'v3-button');
  stop.type = 'button';
  stop.hidden = true;
  const status = make('p', t('启动固件后可以执行测试。', 'Start firmware to run a test.'), 'helper');
  status.setAttribute('role', 'status');
  const result = make('pre', null, 'v3-test-result');
  result.hidden = true;
  const inspect = make('button', null, 'v3-button');
  inspect.type = 'button';
  inspect.hidden = true;
  const copy = make('button', t('复制回执', 'Copy receipt'), 'v3-button');
  copy.type = 'button';
  copy.hidden = true;
  const header=make('div',null,'v3-test-subject'), controls=make('div',null,'v3-test-actions');
  header.append(field(t('测试对象','Test target'),choice),field(t('测试方式','Test method'),mode));
  owner.append(details);
  controls.append(action,stop,inspect,copy,status,result);
  result.setAttribute('role','status');
  serialField.classList.add('v3-test-expectation');
  serial.placeholder=t('填写固件实际会打印的文字','Text the firmware should print');
  form.append(owner,header,modeFields,controls);
  const previous = [...container.childNodes];
  container.replaceChildren(form);

  let state, targets = [], signature, systemSignature, active, receipt, receiptRun, notice = false, generation = 0, disposed = false;
  const seenRgb = new Set();
  let readStimulus = () => ({kind:'none'});
  const selected = () => targets.find(item => item.id === choice.value);

  function name(target) {
    const {kind, instanceId, label, route} = target;
    if (kind === 'device') return t('当前固件', 'Current firmware');
    const deviceName = {'roller485-lite':'Roller485 Lite',pca9685:'PCA9685', as5600:'AS5600', servo:'StackChan',
      motor:'StampFly', actuator:t('物理执行器', 'Actuator')}[kind];
    return (ACCESSORIES[route?.model] || deviceName || label) + ' · ' + instanceId +
      (kind === 'visual' ? t('（无可执行连接）', ' (No executable connection)') : '');
  }

  function routeText(target) {
    switch (target.kind) {
      case 'device': return '';
      case 'visual': return t('当前没有生效的电气或逻辑路由。', 'This accessory has no active electrical or logical route.');
      case 'gps': return t('逻辑 UART1 · 注入当前 NMEA 定位数据', 'Logical UART1 · Inject current NMEA fix');
      case 'roller485-lite': return ['RS485',target.port,target.address].join(' · ')+t(' · 驱动指令与反馈分开测量',' · Commands and feedback are measured separately');
      case 'pca9685': case 'as5600':
        return 'I²C · 0x' + target.address.toString(16) + (target.kind === 'as5600'
          ? t(' · 用固件新串口输出验证编码器读取', ' · Use new serial output to verify the firmware read')
          : t(' · 查看客体配置后的实际 PWM', ' · Inspect PWM configured by the guest'));
      case 'actuator': return t('物理模型 · 测量仿真的实际运动和负载', 'Physics model · Inspect simulated motion and load');
      case 'physical': {
        const route = target.route;
        const pins = route.pins || (Number.isInteger(route.pin) ? [route.pin] : []);
        const path = [route.port, route.viaAccessoryId, route.portId, ...pins.map(pin => 'G' + pin)].filter(Boolean);
        if (route.connected === false || route.effectiveConnected === false) path.push(t('已断开', 'Disconnected'));
        return path.join(' · ');
      }
      default: return '';
    }
  }

  function pickStimulus() {
    const {route} = selected();
    const kind = stimulus.value;
    const inputValues = [];
    const add = (key, title, input, read = () => input.valueAsNumber) => {
      stimulusFields.append(field(title, input));
      inputValues.push([key, read]);
    };
    stimulusFields.replaceChildren();
    if (kind === 'press') {
      const control = select();
      options(control, buttonControls(route).map(id => [id,
        {button:t('按钮', 'Button'), red:t('红色', 'Red'), blue:t('蓝色', 'Blue')}[id] || id]));
      if(control.options.length===1)inputValues.push(['id',()=>control.value]);
      else add('id',t('按钮','Button'),control,()=>control.value);
    } else if (['connection','system-connection','motion'].includes(kind)) {
      const toggle = select();
      const motion = kind === 'motion';
      options(toggle, [['false', motion ? t('无移动', 'No motion') : t('断开', 'Disconnect')],
        ['true', motion ? t('模拟移动', 'Motion') : t('接入', 'Connect')]]);
      add(motion ? 'motion' : 'connected', t('设置状态', 'Set state'), toggle, () => toggle.value === 'true');
    } else if (kind === 'angle') {
      add('value', t('旋钮位置（0–1）', 'Knob position (0–1)'), number(route.value, 0, 1));
    } else if (kind === 'illuminance') {
      add('lux', t('照度（lx）', 'Illuminance (lx)'), number(route.lux, 0, 100_000));
    } else if (kind === 'environment') {
      for (const [key, zh, lo, hi] of ENVIRONMENT_FIELDS) {
        const name = {temperatureC:'Temperature (°C)', humidityPercent:'Relative humidity (%)', pressureHpa:'Pressure (hPa)'}[key];
        add(key, t(zh, name), number(route[key], lo, hi));
      }
    }
    readStimulus = () => ({kind, ...Object.fromEntries(inputValues.map(([key, read]) => [key, read()]))});
  }

  function allowRun() {
    const booted = state?.status === 'running' || state?.status === 'paused';
    const available = selected() && selected().kind !== 'visual';
    action.disabled = !!active || !available || !booted || (mode.value === 'serial' && state.status !== 'running');
    if (!receipt && !active && !notice) status.textContent = !available ? '' : !booted ? t('启动固件后可以执行测试。', 'Start firmware to run a test.')
      : action.disabled ? t('继续运行固件后可等待新输出。', 'Resume the firmware to wait for new output.') : '';
  }

  function renderMode() {
    const target = selected();
    modeFields.replaceChildren();
    if (!target || target.kind === 'visual') { allowRun(); return; }
    if (mode.value === 'range') {
      options(metric, target.metrics.map(({id, unit}) => [id, t(...metrics[id]) + (unit ? ' · ' + unit : '')]));
      modeFields.append(metricField);
      const channelCount = target.kind === 'pca9685' ? 16 : target.route?.output === 'grove-u003' ? 3 : 0;
      if (channelCount) {
        options(channel, Array.from({length:channelCount}, (_, i) => [String(i),
          target.kind === 'pca9685' ? 'CH ' + i : 'LED ' + (i + 1)]));
        modeFields.append(channelField);
      }
      modeFields.append(minField, maxField);
    } else {
      modeFields.append(portField, serialField);
      if (mode.value === 'serial') {
        const actions = {
          press:t('按下后自动释放', 'Press then release'),
          angle:t('设置旋钮位置', 'Set knob position'), motion:t('设置移动状态', 'Set motion'),
          environment:t('设置温湿度和气压', 'Set temperature, humidity and pressure'),
          illuminance:t('设置照度', 'Set illuminance'), connection:t('设置配件连接', 'Set accessory connection'),
          'system-connection':t('设置 I²C 连接', 'Set I²C connection'), gps:t('注入当前 GPS 数据', 'Inject current GPS fix'),
        };
        const available = accessoryTestStimuli(target);
        options(stimulus, [['none', t('仅等待固件输出', 'Wait for firmware output')], ...available.map(id => [id, actions[id]])], 'none');
        pickStimulus();
        if (available.length) modeFields.append(stimulusField, stimulusFields);
        modeFields.append(timeoutField);
      }
    }
    allowRun();
  }

  function renderTarget(preferredMode) {
    const target = selected();
    if (!target) { allowRun(); return; }
    details.textContent = routeText(target);
    details.hidden = !details.textContent;
    options(mode, target.kind === 'visual' ? [] : [
      ['serial', t('等待固件新输出', 'Wait for new firmware output')],
      ['buffer', t('检查已有串口日志', 'Check existing serial log')],
      ...(target.metrics?.length ? [['range', t('检查运行输出范围', 'Check output range')]] : []),
    ], preferredMode ?? (target.metrics?.length ? 'range' : 'serial'));
    mode.disabled = target.kind === 'visual';
    renderMode();
  }

  async function refresh() {
    const turn = ++generation;
    const [next, capabilities] = await Promise.all([api.observe(), api.capabilities()]);
    if (turn !== generation || disposed) return;
    state = next;
    targets = accessoryTestTargets(state, capabilities);
    const nextSignature = JSON.stringify(targets.map(({id, kind, address, route, metrics}) =>
      [id, kind, address, route?.model, route?.pin, route?.pins, route?.port, route?.connected, route?.effectiveConnected, metrics?.map(({id}) => id)]));
    if (!active && signature !== nextSignature) {
      const applied=receipt?.input;
      // The test itself may disconnect a route. Retain that measured
      // result while it still agrees with the selected accessory.
      if(receipt&&!(applied?.type==='accessory-connection'&&receipt.target===choice.value&&
          selected()?.route?.connected===applied.connected))clearReceipt();
      signature = nextSignature;
      const targetId = choice.value;
      options(choice, targets.map(target => [target.id, name(target)]));
      renderTarget(targetId === choice.value ? mode.value : undefined);
    }
    const ports = capabilities.input?.serialPorts || [];
    if (JSON.stringify([...port.options].map(item => item.value)) !== JSON.stringify(ports)) {
      if (receipt && !ports.includes(port.value)) clearReceipt();
      options(port, ports.map(id => [id, id.toUpperCase()]), port.value || 'uart0');
    }
    allowRun();
  }
  const update = () => void refresh().catch(onError);
  const clearReceipt = () => {
    receipt = null;receiptRun = null;
    notice = false;
    copy.hidden = inspect.hidden = result.hidden = true;
    result.textContent = '';
    delete result.dataset.outcome;
    status.textContent = '';
  };
  const receiptCurrent = () => receipt && !active && !disposed && (!project || sameTestSession(receipt,project.getContext()));
  const unsubscribeProject = project?.subscribe(() => {
    if (receipt && !sameTestSession(receipt,project.getContext())) {
      clearReceipt();
      update();
    }
  });
  // Never leave a previous green check next to a changed stimulus or bound.
  const edited=()=>{
    if(!active&&(receipt||notice)){clearReceipt();allowRun();}
  };
  form.addEventListener('input',edited);
  form.addEventListener('change',edited);
  choice.addEventListener('change', () => { clearReceipt(); renderTarget(); });
  mode.addEventListener('change', () => { clearReceipt(); renderMode(); });
  stimulus.addEventListener('change', pickStimulus);
  stop.addEventListener('click', () => active?.abort());
  inspect.addEventListener('click', () => {
    if(receiptCurrent()&&receipt.observed.port)openSerial?.(receipt.observed.port,receiptRun);
  });
  copy.addEventListener('click', async () => {
    if (!receiptCurrent()) return;
    const original = receipt;
    try {
      await doc.defaultView.navigator.clipboard.writeText(JSON.stringify(original, null, 2));
      if (original === receipt && receiptCurrent()) status.textContent = t('已复制回执。', 'Receipt copied.');
    } catch (error) { onError(error); }
  });
  const unsub = api.subscribe(event => {
    if (event.type === 'state') {
      if (!['running','paused'].includes(event.state.status)) {
        seenRgb.clear();
        if (receipt) clearReceipt();
      }
      update();
    } else if (event.type === 'accessories') {
      update();
    } else if (event.type === 'accessory-outputs') {
      for (const output of event.accessoryOutputs) if (output.leds) seenRgb.add(output.accessoryId);
    } else if (event.type === 'product-system') {
      const ids = JSON.stringify([event.system?.devices?.map(({instanceId}) => instanceId),event.system?.drive?.map(({instanceId}) => instanceId),
        event.system?.plant?.actuators.map(({id}) => id)]);
      if (ids !== systemSignature) { systemSignature = ids; update(); }
    }
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (active || action.disabled) return;
    clearReceipt();
    const method = mode.value;
    const run=serialRun?.();
    const request = method === 'range'
      ? {mode:method, metric:metric.value, min:min.valueAsNumber, max:max.valueAsNumber,
        ...(channelField.isConnected ? {channel:Number(channel.value)} : {})}
      : {mode:method, port:port.value, serialIncludes:serial.value, timeoutMs:timeout.valueAsNumber * 1000,
        stimulus:method === 'serial' && stimulusField.isConnected ? readStimulus() : null};
    const controller = new AbortController();
    active = controller;
    const fields = [...form.querySelectorAll('select,input')].filter(node => !node.disabled);
    for (const input of fields) input.disabled = true;
    action.disabled = true;
    stop.hidden = false;
    status.textContent = t('测试进行中…', 'Running test…');
    try {
      let excerpt;
      const value = await runAccessoryTest({api, project, targetId:choice.value, request, signal:controller.signal, seenRgb,
        onSerialMatch: text => { excerpt = text; }});
      if (disposed) return;
      if (project && !sameTestSession(value,project.getContext())) throw Object.assign(new Error(), {code:'TEST_SESSION_CHANGED'});
      receipt = value;
      receiptRun=receipt.observed.port?run:null;
      const info=accessoryEvidence(receipt,t);
      result.dataset.outcome = info.outcome;
      const scope=receiptRun?t(' · 第 '+receiptRun+' 批',' · Run '+receiptRun):'';
      result.textContent = info.state+' · '+info.source+info.time+scope+'\n'+info.note+'\n'+
        (info.outcome==='passed'&&excerpt ? t('匹配片段','Matched excerpt')+' · '+serialDisplayText(excerpt)+'\n' : '')+
        (receipt.model?accessorySubject(receipt,t,controllerName):[controllerName,name(selected())].filter(Boolean).join(' · '));
      result.hidden = copy.hidden = false;
      if(openSerial&&receipt.observed.port){
        const address=receipt.observed.port.toUpperCase();
        inspect.textContent=t('查看 ','View ')+address;
        inspect.title=[t('查看串口日志','View serial log')+scope,controllerName,address].filter(Boolean).join(' · ');
        inspect.setAttribute('aria-description',inspect.title);
        inspect.hidden=false;
      }
      status.textContent = '';
      // Keep the response in view without moving a background dock or outer page.
      if(result.getClientRects().length){
        const dy=result.getBoundingClientRect().bottom-container.getBoundingClientRect().bottom;
        if(dy>0)container.scrollTop+=dy+10;
      }
    } catch (error) {
      notice = true;
      if (!disposed) status.textContent = {
        ABORTED:t('测试已取消，未得出结论。', 'Test cancelled. No verdict.'),
        TEST_PAUSED:t('固件已暂停，等待中断。继续运行后请重新测试。', 'Firmware paused. Resume it and run the test again.'),
        WAIT_INTERRUPTED:t('仿真已停止，测试中断。请检查运行状态后重试。', 'The simulation stopped. Check its status and retry.'),
        TEST_SESSION_CHANGED:t('运行会话已更换，请重新测试。', 'Session changed. Run the test again.'),
        TEST_NOT_RUNNING:t('请先启动或继续运行固件。', 'Start or resume the firmware first.'),
        TEST_UNSUPPORTED:t('请选择已连接且可运行的测试对象。', 'Select a connected, executable test target.'),
        INVALID_STIMULUS:t('请检查输入动作和配件连接。', 'Check the stimulus and accessory connection.'),
        INVALID_EXPECTATION:t('请检查端口、期望文字或数值范围。', 'Check the port, expected text or range.'),
        BUTTON_BUSY:t('请先释放正在按住的按钮。', 'Release the button before testing.'),
      }[error.code] || t('测试中断，请检查设备状态后重试。', 'Test interrupted. Check the device status and retry.');
    } finally {
      active = null;
      if (!disposed) {
        for (const input of fields) input.disabled = false;
        stop.hidden = true;
        update();
      }
    }
  });
  update();
  const dispose=() => {
    disposed = true;
    active?.abort();
    unsub();
    unsubscribeProject?.();
    container.replaceChildren(...previous);
  };
  dispose.busy=()=>!!active;
  dispose.selectTarget=async id=>{
    if(active||disposed)return false;
    await refresh();
    if(active||disposed||!targets.some(item=>item.id===id))return false;
    choice.value=id;
    clearReceipt();renderTarget();choice.focus();
    return true;
  };
  return dispose;
}
