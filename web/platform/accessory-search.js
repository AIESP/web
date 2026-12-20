// Search aliases describe what a part is. They never grant a route, a runtime
// capability, or an actuator binding. See knowledge/<catalog id>.json for the
// device-specific distinctions (notably SERVO HAT vs 8Servos, and Step16).
const roles = new Map();
function register(role, ids) {
  for (const id of ids) roles.set('m5stack-' + id, role);
}
register('servo-driver', [
  'unit-8servos-u165', 'chain-servo2-u223', 'hat-8servos-u076b', 'module-servo2-m014b',
  'unit-8servos2-i2c-u222', 'hat-cback-driver-a100',
]);
register('servo-io', ['unit-pbhub-u041b', 'unit-extio2-u011b']);
register('servo-motor-driver', ['goplus2-module-m025-b', 'atomic-motion-v12-a090-v12', 'base-x-k037']);
register('servo-assembly', ['hat-servo-u075', 'stackchan-body-a180']);
register('stepper-driver', ['atomic-stepmotor-base-a132', 'stepmotor-m012', 'module-grbl-m035', 'module-stepmotor-driver-v11-m039-v11']);
register('motor-driver', ['unit-encoder4-motor-u233', 'unit-encoder-motor-u232', 'module-4encodermotor-m138', 'module-4encodermotor-v11-m138']);
register('dc-driver', ['unit-hbridge-u160', 'unit-hbridge-v11-u160-v11', 'atomic-hdriver-base-a092']);
register('bldc-driver', ['module-bldc-driver-m036', 'unit-bldc-driver-u181']);
register('motor-assembly', ['hat-vibrator-u159', 'unit-vibration-motor-u059', 'unit-mini-fan-u063',
  'unit-roller485-u182', 'unit-roller485-lite-u182lite', 'unit-rollercan-u188', 'unit-rollercan-lite-u188']);

export function accessoryRole(item) {
  return roles.get(item.id);
}

const servo = '舵机 伺服 伺服器 伺服电机 servo';
const motor = '电机 马达 motor';
const controller = '驱动 驱动板 驱动器 控制 控制器 控制板 driver controller';
const servoDriver = servo + ' ' + controller + ' 舵机控制板 舵机控制器 舵机驱动 舵机驱动板 舵机驱动器 伺服驱动器';
const motorDriver = motor + ' ' + controller + ' 电机控制板 电机控制器 电机驱动 电机驱动板 电机驱动器 马达驱动';
const stepper = '步进 步进电机 步进马达 步进驱动器 步进电机驱动 步进电机驱动板 步进电机驱动器 stepper stepmotor';
const roleWords = {
  'servo-driver': servoDriver,
  'servo-io': servo + ' 扩展 舵机控制 扩展板 io',
  'servo-motor-driver': servoDriver + ' ' + motorDriver,
  'servo-assembly': servo + ' 含舵机 自带舵机',
  'stepper-driver': motorDriver + ' ' + stepper,
  'motor-driver': motorDriver,
  'dc-driver': motorDriver + ' 直流 直流电机 直流电机驱动 直流电机驱动器 h桥 dc hbridge',
  'bldc-driver': motorDriver + ' 无刷 无刷电机 无刷电机驱动 无刷电机驱动器 bldc',
  'motor-assembly': motor + ' 含电机 自带电机',
};

// Match bounded identity fields only. Descriptions/limitations can mention
// unsupported devices, and substring matching LED in OLED is misleading.
const vocabulary = [
  [/servo|舵机|伺服/, servo],
  [/motor\b|马达|(?<!伺服)电机/, motor],
  [/\bstepper|\bstepmotor|步进电机/, stepper + ' ' + motor],
  [/button|mechanical key|按键|按钮/, '按键 按钮 开关 button'],
  [/switch|开关/, '开关 switch'],
  [/relay|\bssr\b|继电器/, '继电器 继电 relay'],
  [/joystick|摇杆/, '摇杆 手柄 joystick'],
  [/encoder|编码器/, '编码器 encoder'],
  [/\b\d*angle\b|potentiometer|电位器/, '旋钮 角度 电位器 角度传感器 传感器 sensor potentiometer knob'],
  [/step16|rotary-input|旋钮/, '旋钮 knob'],
  [/\benv(?:ironment|\d|\b)|\bsht\d|温湿度/, '环境 环境传感器 温湿度 温湿度传感器 温度 温度传感器 湿度 湿度传感器 传感器 sensor temperature humidity'],
  [/\bd?light\b|光照/, '光照 亮度 光照传感器 光线 环境光 传感器 sensor light illuminance'],
  [/\bpir\b|人体感应/, '人体感应 人体红外 红外感应 人体感应传感器 传感器 sensor pir'],
  [/\btof(?:\d|\b)|ultrasonic|测距/, '测距 距离 距离传感器 测距传感器 传感器 sensor distance range'],
  [/ultrasonic|超声波/, '超声波 超声波传感器 超声波测距 ultrasonic'],
  [/\bimu\b|陀螺仪/, '惯性 惯性传感器 陀螺仪 加速度 传感器 sensor imu gyro'],
  [/\bgps\b|\bgnss\b|定位/, '定位 卫星定位 导航 gps gnss'],
  [/\brgb\b|\bled\b|彩灯/, '彩灯 灯 灯珠 rgb led'],
  [/led[- ]strip|灯带/, '灯带 strip'],
  [/oled|\blcd\b|显示屏/, '屏 显示屏 屏幕 显示 display'],
  [/battery|电池/, '电池 battery'],
  [/buzzer|蜂鸣器/, '蜂鸣器 蜂鸣 buzzer'],
  [/speaker|扬声器|喇叭/, '喇叭 扬声器 speaker'],
  [/\bmic\b|microphone|麦克风/, '麦克风 话筒 mic microphone'],
  [/thermal camera|摄像头/, '相机 摄像头 camera'],
  [/vibration|vibrator|振动/, '振动 震动 振动电机 震动马达 vibration'],
  [/\bfan\b|风扇/, '风扇 fan'],
];

const normalize = text => String(text).normalize('NFKC').toLowerCase().trim();
const words = text => normalize(text).split(/\s+/).filter(Boolean);
export function accessoryTerms(item) {
  const identity = normalize([item.id, item.name, item.type, item.controller, item.connector?.type,
    ...(Array.isArray(item.aliases) ? item.aliases : [])].filter(Boolean).join(' '));
  const terms = [roleWords[accessoryRole(item)]];
  for (const [pattern, aliases] of vocabulary) if (pattern.test(identity)) terms.push(aliases);
  return new Set(terms.filter(Boolean).join(' ').split(' '));
}

// Preserve literal substring search and AND semantics. Match aliases as
// individual words so that searching for a motor does not pull in every servo
// through the synonym 伺服电机. Each index belongs to one dialog snapshot.
export function buildAccessoryQuery(items, textFor, termsFor = accessoryTerms) {
  const index = items.map(item => ({item, text:normalize(textFor(item)), terms:termsFor(item)}));
  return query => {
    const tokens = words(query);
    return index.filter(({text,terms}) => tokens.every(word => text.includes(word) || terms.has(word))).map(row => row.item);
  };
}

const presetWords = {
  'pwm-position': servo + ' 位置 位置舵机 角度 角度舵机 定位舵机 限位 舵机本体 position positional',
  'pwm-continuous': servo + ' 连续 连续舵机 旋转 连续旋转 连续旋转舵机 旋转舵机 舵机本体 continuous rotation',
  'dual-pwm-dc': motor + ' 直流 减速 有刷 直流电机 减速电机 有刷电机 直流减速电机 有刷减速电机 电机本体 减速马达 dc brushed gear geared gearmotor',
};

export function actuatorQuery(presets) {
  return buildAccessoryQuery(presets, item => [item.name, item.id, item.driver,
    item.physical.referenceVoltageV + 'v'].join(' '), item => new Set([
      '通用', '仿真', '本体', 'generic', 'simulation', 'pwm',
      ...(item.id.startsWith('standard-') ? ['标准','standard'] : ['微型','小型','micro','compact']),
      ...words(presetWords[item.kind] || ''),
    ]));
}
