import {instantiateActuatorPreset, listActuatorPresets} from './actuator-presets.js';

const messages = {
  zh: {
    catalog: '通用舵机与电机', estimated: '参数为仿真估算。', configure: '配置',
    details: '驱动和规格', rcDriver: 'PCA9685 单路 RC 脉宽', dcDriver: 'PCA9685 双路 PWM，经虚拟 H 桥驱动',
    size: '尺寸', mass: '质量', voltage: '参考 / 最大电压', speed: '空载角速度', torque: '堵转力矩', current: '空载 / 堵转电流',
    joint: '转动关节', pca: 'PCA9685 实例', channel: 'PWM 通道', forward: '正向 PWM 通道', reverse: '反向 PWM 通道',
    direction: '关节方向', normal: '同向', inverted: '反向', unavailable: '无可用通道', occupied: '已有驱动',
    noPositionJoint: '请先在机电草稿中添加一个带角度限位的转动关节。',
    noRotationJoint: '请先在机电草稿中添加一个可连续旋转的关节。',
    noDriver: '请先在机电草稿中添加 PCA9685 实例。',
    channelsNeeded: '该驱动器没有足够的空闲 PWM 通道。请选择另一实例或调整草稿接线。',
    replace: '替换当前关节已有的驱动',
    cancel: '取消', save: '校验并写入草稿', saving: '正在校验…',
  },
  en: {
    catalog: 'Generic servos and motors', estimated: 'Specifications are simulation estimates.', configure: 'Configure',
    details: 'Driver and specifications', rcDriver: 'One PCA9685 channel with RC pulses',
    dcDriver: 'Two PCA9685 PWM channels through a virtual H-bridge',
    size: 'Size', mass: 'Mass', voltage: 'Reference / maximum voltage', speed: 'No-load angular speed',
    torque: 'Stall torque', current: 'Idle / stall current',
    joint: 'Revolute joint', pca: 'PCA9685 instance', channel: 'PWM channel', forward: 'Forward PWM channel', reverse: 'Reverse PWM channel',
    direction: 'Joint direction', normal: 'Normal', inverted: 'Inverted', unavailable: 'No channels available', occupied: 'Already driven',
    noPositionJoint: 'Add a revolute joint with angle limits to the mechanics draft first.',
    noRotationJoint: 'Add a continuously rotating joint to the mechanics draft first.',
    noDriver: 'Add a PCA9685 instance to the mechanics draft first.',
    channelsNeeded: 'This driver has too few free PWM channels. Select a different instance or edit the draft connections.',
    replace: 'Replace the current drive on this joint',
    cancel: 'Cancel', save: 'Validate and write to draft', saving: 'Validating…',
  },
};

const language = locale => /^zh(?:-|$)/i.test(locale) ? messages.zh : messages.en;
const records = value => Array.isArray(value) ? value.filter(item => item && typeof item === 'object') : [];
let fieldSequence = 0;

function viewTools(doc) {
  const styleUrl = new URL('./actuator-catalog-ui.css', import.meta.url).href;
  if (![...doc.head.querySelectorAll('link[rel="stylesheet"]')].some(link => link.href === styleUrl)) {
    const style = doc.createElement('link');
    style.rel = 'stylesheet';
    style.href = styleUrl;
    doc.head.append(style);
  }
  const element = (name, className, text) => {
    const node = doc.createElement(name);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const button = (text, primary = false) => {
    const node = element('button', primary ? 'ac-button ac-primary' : 'ac-button', text);
    node.type = 'button';
    return node;
  };
  const field = (name, input) => {
    const label = element('label', 'ac-field');
    const caption = element('span', '', name);
    caption.id = 'ac-field-' + ++fieldSequence;
    input.setAttribute('aria-labelledby', caption.id);
    label.append(caption, input);
    return label;
  };
  return {element, button, field};
}

export function mountActuatorCatalog({container, locale = 'zh-CN', configure}) {
  if (!container?.ownerDocument || typeof configure !== 'function') {
    throw new TypeError('The actuator catalog needs a container and a configure callback.');
  }
  const {element, button} = viewTools(container.ownerDocument);
  const t = language(locale);
  const catalog = element('section', 'actuator-catalog');
  catalog.setAttribute('aria-label', t.catalog);
  const status = element('p', 'ac-status');
  status.setAttribute('role', 'status');
  catalog.append(element('h3', '', t.catalog), element('p', 'ac-hint', t.estimated), status);
  const fmt = new Intl.NumberFormat(locale || undefined, {maximumFractionDigits: 3});
  let pending = false;
  const presets = listActuatorPresets({locale});
  const cards = new Map();
  for (const preset of presets) {
    const card = element('article', 'ac-card');
    const heading = element('div', 'ac-card-heading');
    const open = button(t.configure, true);
    open.setAttribute('aria-label', t.configure + ' ' + preset.name);
    open.addEventListener('click', async () => {
      if (pending) return;
      pending = true;
      open.disabled = true;
      status.textContent = '';
      try { await configure(preset.id); }
      catch (error) { status.textContent = error?.message ?? String(error); }
      finally { open.disabled = false; pending = false; }
    });
    heading.append(element('h4', '', preset.name), open);
    const detail = element('details');
    detail.append(element('summary', '', t.details), element('p', 'ac-hint', preset.description));
    const {sizeM, massKg, referenceVoltageV, maxSupplyVoltageV, noLoadSpeedRadS, stallTorqueNm,
      idleCurrentA, stallCurrentA} = preset.physical;
    const data = [
      [t.size, sizeM.map(value => fmt.format(value * 1000)).join(' × ') + ' mm'],
      [t.mass, fmt.format(massKg * 1000) + ' g'],
      [t.voltage, fmt.format(referenceVoltageV) + ' / ' + fmt.format(maxSupplyVoltageV) + ' V'],
      [t.speed, fmt.format(noLoadSpeedRadS) + ' rad/s'], [t.torque, fmt.format(stallTorqueNm) + ' N·m'],
      [t.current, fmt.format(idleCurrentA) + ' / ' + fmt.format(stallCurrentA) + ' A'],
    ];
    const values = element('dl', 'ac-specs');
    for (const [name, value] of data) values.append(element('dt', '', name), element('dd', '', value));
    detail.append(element('p', 'ac-driver', preset.kind === 'dual-pwm-dc' ? t.dcDriver : t.rcDriver), values);
    card.append(heading, detail);
    catalog.append(card);
    cards.set(preset.id, {card, detail, open});
  }
  container.append(catalog);
  return {element: catalog, presets, dispose: () => catalog.remove(),
    reveal(id) {
      const row = cards.get(id);
      if (!row || !catalog.isConnected) return;
      row.detail.open = true;
      row.open.focus({preventScroll:true});
      // scrollIntoView can scroll an overflow:hidden workbench above the
      // resource list on short screens, hiding its heading and close button.
      container.scrollTop += row.card.getBoundingClientRect().top - container.getBoundingClientRect().top - 8;
    },
  };
}

export function openActuatorBindingDialog({doc, locale, spec, preset, starter = false, validate, onClose}) {
  const t = language(locale);
  const dc = preset.kind === 'dual-pwm-dc';
  const position = preset.kind === 'pwm-position';
  const drives = records(spec.plant.actuators);
  const joints = records(spec.plant.joints).filter(joint =>
    joint.kind === 'revolute' && (position ? Array.isArray(joint.limitsRad) : joint.limitsRad === undefined));
  const drivers = records(spec.electronics?.devices).filter(device => device.kind === 'pca9685');
  if (!joints.length) throw new Error(position ? t.noPositionJoint : t.noRotationJoint);
  if (!drivers.length) throw new Error(t.noDriver);

  const {element, button, field} = viewTools(doc);
  const dialog = element('dialog', 'actuator-binding');
  dialog.setAttribute('aria-label', preset.name);
  const form = element('form', 'ac-form');
  const fields = element('div', 'ac-fields');
  const joint = element('select');
  const driver = element('select');
  const forward = element('select');
  const reverse = element('select');
  const direction = element('select');
  const confirm = element('input');
  confirm.type = 'checkbox';
  const replace = element('label', 'ac-replace');
  const replaceText = element('span');
  replace.append(confirm, replaceText);
  fields.append(field(t.joint, joint), field(t.pca, driver),
    field(dc ? t.forward : t.channel, forward));
  if (dc) fields.append(field(t.reverse, reverse));
  fields.append(field(t.direction, direction));
  const status = element('p', 'ac-status');
  status.setAttribute('role', 'status');
  const cancel = button(t.cancel);
  const save = button(t.save, true);
  save.type = 'submit';
  const actions = element('div', 'ac-actions');
  actions.append(cancel, save);
  form.append(element('h3', '', preset.name));
  if (starter) {
    const {board,port} = spec.electronics;
    const route = `${board === 'core2-v11' ? 'Core2 v1.1' : 'StopWatch'} · ${port.toUpperCase()} → PCA9685 0x${drivers[0].address.toString(16)} · ${drivers[0].servoVoltageV} V`;
    form.append(element('strong', 'ac-route', route), element('p','ac-hint', /^zh/i.test(locale)
      ? `将创建${position ? '支架和摆臂' : '滑台和车轮'}，用 AS5600 读取角度。保存草稿后，点击「应用系统」生效。`
      : `Adds ${position ? 'a stand and lever' : 'a sled and wheel'} with AS5600 angle feedback. Save the draft, then select Apply system.`));
  }
  form.append(element('p', 'ac-hint', dc ? t.dcDriver : t.rcDriver), fields, replace, status, actions);
  dialog.append(form);

  const driveAtJoint = id => drives.find(drive => drive.jointId === id);
  function setOptions(select, options) {
    const previous = select.value;
    select.replaceChildren(...(options.length ? options : [['', t.unavailable]]).map(([value, caption]) => {
      const option = element('option', '', caption);
      option.value = value;
      return option;
    }));
    if (options.some(([value]) => value === previous)) select.value = previous;
    select.disabled = !options.length;
  }
  setOptions(joint, joints.map(item => [item.id, driveAtJoint(item.id) ? item.id + ' · ' + t.occupied : item.id]));
  joint.value = joints.find(item => !driveAtJoint(item.id))?.id ?? joints[0].id;
  setOptions(driver, drivers.map(item => [item.instanceId, item.instanceId]));
  setOptions(direction, [['1', t.normal], ['-1', t.inverted]]);

  let pending = false;
  const abort = new AbortController();
  function sync() {
    const existing = driveAtJoint(joint.value);
    replace.hidden = !existing;
    replaceText.textContent = existing ? t.replace + ' (' + existing.id + ')' : '';
    const used = new Set();
    for (const drive of drives) {
      if (drive === existing) continue;
      for (const route of [drive.pwm, drive.reversePwm]) {
        if (route?.instanceId === driver.value) used.add(route.channel);
      }
    }
    const channels = Array.from({length: 16}, (_, channel) => channel).filter(channel => !used.has(channel));
    const options = channels.map(channel => [String(channel), 'CH' + channel]);
    setOptions(forward, options);
    if (dc) setOptions(reverse, options.filter(([channel]) => channel !== forward.value));
    const enough = options.length >= (dc ? 2 : 1);
    for (const control of [joint, driver, direction, confirm]) control.disabled = pending;
    forward.disabled ||= pending;
    reverse.disabled ||= pending;
    save.disabled = pending || !enough || !!existing && !confirm.checked;
    status.textContent = pending ? t.saving : enough ? '' : t.channelsNeeded;
    status.dataset.pending = String(pending);
  }
  joint.addEventListener('change', () => { confirm.checked = false; sync(); });
  for (const input of [driver, forward, confirm]) input.addEventListener('change', sync);

  function close() {
    if (abort.signal.aborted) return;
    abort.abort();
    if (dialog.open) dialog.close();
    dialog.remove();
    onClose?.();
  }
  cancel.addEventListener('click', close);
  dialog.addEventListener('close', close);
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (save.disabled || pending) return;
    const selected = joints.find(item => item.id === joint.value);
    const existing = driveAtJoint(selected.id);
    const ids = new Set(drives.map(drive => drive.id));
    const key = 'drive-' + selected.id.slice(0, 50);
    let id = key;
    for (let suffix = 2; ids.has(id); suffix++) id = key + '-' + suffix;
    try {
      pending = true;
      sync();
      const actuator = instantiateActuatorPreset(preset.id, {
        id: existing?.id ?? id, jointId: selected.id, pwmInstanceId: driver.value, channel: Number(forward.value),
        ...(dc ? {reverseChannel: Number(reverse.value)} : {}),
        ...(position ? {limitsRad: selected.limitsRad} : {}),
        direction: Number(direction.value),
      });
      const plant = {...spec.plant, actuators: existing ? drives.map(drive => drive === existing ? actuator : drive) : [...drives, actuator]};
      await validate({...spec, plant}, abort.signal);
      close();
    } catch (error) {
      if (abort.signal.aborted) return;
      pending = false;
      sync();
      status.textContent = error?.message ?? String(error);
    }
  });
  sync();
  doc.body.append(dialog);
  try { dialog.showModal(); }
  catch (error) { close(); throw error; }
  return {close};
}
