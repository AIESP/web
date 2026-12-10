const PRESETS = [
  {
    id: 'micro-position-servo',
    zh: ['微型位置舵机 · 5 V', '适合轻载连杆和小型转台，响应目标角度。'],
    en: ['Micro position servo · 5 V', 'Follows a target angle for light linkages and small turntables.'],
    physical: {sizeM: [0.023, 0.029, 0.012], massKg: 0.009},
    drive: {
      kind: 'pwm-position', referenceVoltageV: 5, maxSupplyVoltageV: 6,
      stallTorqueNm: 0.13, noLoadSpeedRadS: 8, idleCurrentA: 0.035, stallCurrentA: 0.65,
      angleRangeRad: [-Math.PI / 2, 0, Math.PI / 2], stiffnessNmPerRad: 0.18, dampingNmsPerRad: 0.012,
    },
  },
  {
    id: 'standard-position-servo',
    zh: ['标准位置舵机 · 6 V', '适合载荷较高的转轴和摆臂，响应目标角度。'],
    en: ['Standard position servo · 6 V', 'Follows a target angle for higher-load pivots and arms.'],
    physical: {sizeM: [0.041, 0.039, 0.020], massKg: 0.05},
    drive: {
      kind: 'pwm-position', referenceVoltageV: 6, maxSupplyVoltageV: 7.2,
      stallTorqueNm: 0.65, noLoadSpeedRadS: 5.5, idleCurrentA: 0.08, stallCurrentA: 1.9,
      angleRangeRad: [-Math.PI / 2, 0, Math.PI / 2], stiffnessNmPerRad: 0.62, dampingNmsPerRad: 0.035,
    },
  },
  {
    id: 'continuous-servo',
    zh: ['微型连续旋转舵机 · 5 V', '用中位脉宽停止，偏离中位控制旋转方向和转速。'],
    en: ['Micro continuous-rotation servo · 5 V', 'Uses the neutral pulse to stop and the pulse offset to set speed and direction.'],
    physical: {sizeM: [0.024, 0.029, 0.013], massKg: 0.011},
    drive: {
      kind: 'pwm-continuous', referenceVoltageV: 5, maxSupplyVoltageV: 6,
      stallTorqueNm: 0.10, noLoadSpeedRadS: 11, idleCurrentA: 0.045, stallCurrentA: 0.58,
      speedGainNmsPerRad: 0.008, deadbandUs: 25,
    },
  },
  {
    id: 'compact-geared-dc',
    zh: ['微型有刷减速电机 · 6 V', '适合小型轮组，通过虚拟双 PWM H 桥控制。'],
    en: ['Compact brushed gearmotor · 6 V', 'Drives small wheels through a virtual dual-PWM H-bridge.'],
    physical: {sizeM: [0.030, 0.012, 0.010], massKg: 0.014},
    drive: {
      kind: 'dual-pwm-dc', referenceVoltageV: 6, maxSupplyVoltageV: 7.2,
      stallTorqueNm: 0.11, noLoadSpeedRadS: 25, idleCurrentA: 0.05, stallCurrentA: 0.9,
    },
  },
  {
    id: 'standard-geared-dc',
    zh: ['标准有刷减速电机 · 12 V', '适合较重的轮组，通过虚拟双 PWM H 桥控制。'],
    en: ['Standard brushed gearmotor · 12 V', 'Drives heavier wheels through a virtual dual-PWM H-bridge.'],
    physical: {sizeM: [0.056, 0.025, 0.025], massKg: 0.085},
    drive: {
      kind: 'dual-pwm-dc', referenceVoltageV: 12, maxSupplyVoltageV: 12,
      stallTorqueNm: 0.35, noLoadSpeedRadS: 16, idleCurrentA: 0.10, stallCurrentA: 2.4,
    },
  },
];

export function listActuatorPresets({locale = 'zh-CN'} = {}) {
  const language = /^zh(?:-|$)/i.test(locale) ? 'zh' : 'en';
  return PRESETS.map(preset => {
    const [name, description] = preset[language];
    const {kind, referenceVoltageV, maxSupplyVoltageV, stallTorqueNm, noLoadSpeedRadS, idleCurrentA, stallCurrentA} = preset.drive;
    return {id: preset.id, name, description, kind, estimated: true,
      driver: kind === 'dual-pwm-dc' ? 'pca9685-dual-pwm-h-bridge' : 'pca9685-rc-pulse',
      physical: {...structuredClone(preset.physical),
        referenceVoltageV, maxSupplyVoltageV, stallTorqueNm, noLoadSpeedRadS, idleCurrentA, stallCurrentA},
    };
  });
}

const validChannel = value => Number.isInteger(value) && value >= 0 && value <= 15;
const validId = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(value);

export function instantiateActuatorPreset(presetId, {id, jointId, pwmInstanceId, channel,
  reverseChannel, direction = 1, limitsRad} = {}) {
  const preset = PRESETS.find(entry => entry.id === presetId);
  if (!preset) throw new RangeError(`Unknown actuator preset ${presetId}`);
  if (![id, jointId, pwmInstanceId].every(validId) || !validChannel(channel) || ![1, -1].includes(direction)) {
    throw new TypeError('Specify actuator, joint and PCA9685 instance IDs, a channel from 0 to 15 and a direction of 1 or -1.');
  }
  const dc = preset.drive.kind === 'dual-pwm-dc';
  if (dc ? !validChannel(reverseChannel) || reverseChannel === channel : reverseChannel !== undefined) {
    throw new RangeError(dc ? 'A DC motor requires distinct forward and reverse PWM channels.'
      : 'An RC servo uses a single PWM channel.');
  }
  const actuator = {id, jointId, direction, ...structuredClone(preset.drive),
    pwm: {instanceId: pwmInstanceId, channel, frequencyRangeHz: dc ? [40, 1600] : [45, 60]},
    source: {kind: 'estimate', reference: preset.id, note: 'Generic simulation parameters without hardware calibration.'},
  };
  if (dc) actuator.reversePwm = {instanceId: pwmInstanceId, channel: reverseChannel};
  else actuator.pwm.pulseWidthsUs = [950, 1500, 2050];
  if (limitsRad !== undefined) {
    if (actuator.kind !== 'pwm-position' || !Array.isArray(limitsRad) || limitsRad.length !== 2 ||
        !limitsRad.every(Number.isFinite) || limitsRad[0] > 0 || limitsRad[1] < 0 || limitsRad[0] >= limitsRad[1]) {
      throw new RangeError('Position servo limits must include the initial zero angle and allow travel.');
    }
    const low = Math.max(actuator.angleRangeRad[0], limitsRad[0]);
    const high = Math.min(actuator.angleRangeRad[2], limitsRad[1]);
    actuator.angleRangeRad = [low, low < 0 && high > 0 ? 0 : (low + high) / 2, high];
  }
  return actuator;
}
