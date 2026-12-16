export const ACCESSORIES = {
  'gpio-button-u027':'Unit Button U027',
  'gpio-dual-button-u025-v11':'Unit Dual Button U025',
  'gpio-relay-u023':'Unit Relay U023',
  'sk6812-u003':'Unit RGB U003',
  'potentiometer-u005-10k-curve':'Unit Angle U005',
  'sht40-bmp280-u001d':'Unit ENV-IV U001-D',
  'bh1750fvi-u136':'Unit DLight U136',
  'pir-u004-m5-2s':'Unit PIR U004',
  'passive-hub-u006':'Unit Hub U006',
};

// Keep the exact instance ID in the underlying receipt. A short label and
// pin help distinguish two buttons even after the user's selection changes.
export function accessorySubject(receipt,tr,controllerName){
  const id=receipt.controllerId;
  const controller=id==='primary'?tr('主控','Primary'):id;
  const label=Object.hasOwn(ACCESSORIES,receipt.model)?ACCESSORIES[receipt.model]:null;
  const target=receipt.target==='device'?tr('当前固件','Current firmware'):receipt.target;
  const pin=Number.isInteger(receipt.pin)?'G'+receipt.pin:null;
  return [controllerName||controller,label||target,label&&(pin||target)].filter(Boolean).join(' · ');
}

export const metrics = {
  connected:['接通（0 / 1）','Connected (0 / 1)'],supplyVoltageV:['供电电压','Supply voltage'],
  acceptedCommands:['已接收指令数','Accepted commands'],targetSpeedRadS:['目标角速度','Target angular speed'],
  frequencyHz:['频率', 'Frequency'], pulseWidthUs:['脉宽', 'Pulse width'], duty:['占空比', 'Duty'],
  signalEnabled:['波形存在（0 / 1）', 'Signal present (0 / 1)'], enabled:['输出有效（0 / 1）', 'Output enabled (0 / 1)'],
  positionDegrees:['轴角度', 'Axis position'], targetDegrees:['目标角度', 'Target position'],
  energized:['继电器吸合（0 / 1）', 'Relay energized (0 / 1)'], powered:['供电（0 / 1）', 'Powered (0 / 1)'],
  moving:['运动中（0 / 1）', 'Moving (0 / 1)'], red:['红', 'Red'], green:['绿', 'Green'], blue:['蓝', 'Blue'],
  angleRad:['关节角度', 'Joint angle'], speedRadS:['角速度', 'Angular speed'],
  appliedTorqueNm:['施加扭矩', 'Applied torque'], currentA:['电流', 'Current'], signedDuty:['带方向的占空比', 'Signed duty'],
};
const sources = {
  'drive-state':['RS485 驱动器状态','RS485 drive state'], 'drive-feedback':['RS485 驱动器反馈','RS485 drive feedback'],
  'guest-serial':['固件新串口输出', 'New firmware serial output'], 'serial-buffer':['现有串口日志', 'Existing serial log'],
  'guest-i2c-pwm':['PCA9685 模拟引脚', 'PCA9685 simulated pins'], 'guest-gpio':['客体 GPIO', 'Guest GPIO'],
  'guest-rmt':['客体 RMT', 'Guest RMT'], 'guest-motor-pwm':['客体电机 PWM', 'Guest motor PWM'],
  'guest-servo-pwm':['固件舵机 PWM', 'Guest servo PWM'],
  'servo-model-feedback':['舵机模型反馈', 'Servo model feedback'], 'product-physics':['物理模型', 'Physics model'],
};

// A completed tool invocation can still be a failed test. Use only the
// runtime's measured result. Never present the expected literal as received.
export function accessoryEvidence(receipt,tr){
  const {mode,expectation:e,observed:o}=receipt??{};
  if(!e||!o)return;
  const source=Object.hasOwn(sources,o.source)?tr(...sources[o.source]):tr('运行读数','Runtime reading');
  let note,valid;
  if(mode==='range'){
    const metric=Object.hasOwn(metrics,e.metric)?tr(...metrics[e.metric]):e.metric;
    const value=Number.isFinite(o.value)?o.value:null;
    valid=Object.hasOwn(metrics,e.metric)&&value!==null&&Number.isFinite(e.min)&&Number.isFinite(e.max)&&value>=e.min&&value<=e.max;
    note=[metric,value??'—',e.unit].filter(v=>v!==undefined&&v!=='').join(' ')+
      ' · '+tr('期望范围 ','Expected ')+e.min+' – '+e.max;
  }else if(mode==='buffer'||mode==='serial'){
    const fresh=mode==='serial';
    valid=typeof e.serialIncludes==='string'&&!!e.serialIncludes.trim()&&['uart0','uart1','usb'].includes(e.port)&&
      o.matched===true&&o.port===e.port&&o.source===(fresh?'guest-serial':'serial-buffer')&&e.fromNow===fresh;
    const label=valid?tr('已匹配','Matched'):o.matched===false?tr('未匹配','No match'):tr('未验证','Unverified');
    note=String(e.port).toUpperCase()+' · '+label+' “'+String(e.serialIncludes)+'”';
  }else return;
  const outcome=receipt.outcome==='failed'?'failed':valid&&receipt.outcome==='passed'?'passed':'unverified';
  const state=outcome==='passed'?tr('通过','Passed'):outcome==='failed'?tr('未通过','Failed'):tr('未验证','Unverified');
  const status=outcome==='passed'?'complete':outcome==='failed'?'error':'interrupted';
  const time=Number.isFinite(o.guestTime)?' · '+o.guestTime.toFixed(3)+' s':'';
  return {outcome,status,state,source,time,note};
}
