import {appendEnvironmentControls} from './environment-controls.js';
import {hasPowerEnvironment,powerParameters,POWER_BOUNDS_UV,powerSupport,powerVoltageForLevel} from './power-environment.js';

const MICROVOLTS_PER_VOLT = 1000000;
const POWER_FIELDS = [
  ['batteryLevelPercent', '电量 %', 0, 100, 1],
  ['batteryVoltageUv', '电池虚拟电压 V', 0, POWER_BOUNDS_UV.batteryVoltageUv[1] / MICROVOLTS_PER_VOLT, 0.000001, MICROVOLTS_PER_VOLT],
  ['batteryPresent', '虚拟电池已连接'],
  ['vbusVoltageUv', 'VBUS 虚拟电压 V', 0, POWER_BOUNDS_UV.vbusVoltageUv[1] / MICROVOLTS_PER_VOLT, 0.000001, MICROVOLTS_PER_VOLT],
  ['vbusPresent', '外接电源已连接（USB / VBUS）'],
  ['vbusValid', '虚拟 VBUS 有效'],
  ['charging', '虚拟充电状态'],
  ['batteryCurrentUa','电池电流 mA（正充电，负放电）',-10000,10000,0.001,1000],
];

export function appendPowerEnvironmentControls(container, {
  product, scene, state, status, onInitial, onInput, document = container.ownerDocument,
}) {
  if (!hasPowerEnvironment(product)) return null;
  const card = document.createElement('article');
  card.className = 'accessory-card';
  const heading = document.createElement('h3');
  const support=powerSupport(product);
  heading.textContent = '电池与外接电源';
  const note = document.createElement('p');
  note.className = 'helper';
  note.textContent = `${support.model} 虚拟输入。调电量会按线性参考映射电压，固件显示以自身算法为准。${support.soc?'Gauge SOC 与电压可独立调节。':'此板仅注入电压及状态，电流和 SOC 不直接进入寄存器。'}分享保留初始值，运行调整可录制。`;
  card.append(heading, note);
  const running = status === 'running';
  const form = appendEnvironmentControls(card, {
    fields: POWER_FIELDS,
    values: powerParameters(running ? state : scene.environment?.power),
    prefix: '电源 ',
    disabled: ['loading', 'disposed'].includes(status),
    label: running ? '设置运行中的虚拟环境' : '保存初始环境并重新配置',
    onApply: values => running ? onInput({type:'power-environment', ...values}) : onInitial(values),
    document,
  });
  form.inputs.batteryLevelPercent.addEventListener('input',()=>{const level=Number(form.inputs.batteryLevelPercent.value);if(Number.isInteger(level)&&level>=0&&level<=100)form.inputs.batteryVoltageUv.value=String(powerVoltageForLevel(level,product)/MICROVOLTS_PER_VOLT);});
  form.inputs.vbusPresent.addEventListener('change',()=>{const present=form.inputs.vbusPresent.checked;form.inputs.vbusValid.checked=present;form.inputs.vbusVoltageUv.value=present?'5':'0';});
  if(!support.current)form.inputs.batteryCurrentUa.disabled=true;
  const advanced=document.createElement('details'),summary=document.createElement('summary');summary.textContent='高级：电压与电流';advanced.append(summary);
  for(const key of ['batteryVoltageUv','vbusVoltageUv','vbusValid','batteryCurrentUa']) {const row=form.inputs[key].parentElement;if(row)advanced.append(row);}
  card.append(advanced);
  container.append(card);
  return {...form, card};
}
