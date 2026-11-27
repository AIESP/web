import {isStickPlusBoard} from './board-compatibility.js';

export const POWER_PRODUCT_ID = 'm5stack-k016-p'; // legacy identifier
export const POWER_DEFAULT = Object.freeze({
  batteryVoltageUv: 4100000, batteryPresent: true,
  vbusVoltageUv: 0, vbusPresent: false, vbusValid: false, charging: false,
  batteryLevelPercent: 88, batteryCurrentUa: 0,
});
export const POWER_KEYS = Object.freeze(Object.keys(POWER_DEFAULT));
export const POWER_LEGACY_KEYS = Object.freeze(POWER_KEYS.slice(0,6));
export const POWER_BOUNDS_UV = Object.freeze({batteryVoltageUv:Object.freeze([0,5000000]),vbusVoltageUv:Object.freeze([0,7000000])});
export const POWER_BOUNDS = Object.freeze({...POWER_BOUNDS_UV,batteryLevelPercent:Object.freeze([0,100]),batteryCurrentUa:Object.freeze([-10000000,10000000])});
export const POWER_PRODUCT_IDS = Object.freeze(['m5stack-k016-p','m5stack-k016-c','m5stack-k126','m5stack-k146']);
export function powerSupport(product) {
  if (!POWER_PRODUCT_IDS.includes(product?.id)) return null;
  if (product.id==='m5stack-k146' && ['xiaozhi-card','m5stack-k146'].includes(product.runtime?.board)) return {model:'AW32001 / BQ27220',source:'guest-I2C-registers',soc:true,current:true,voltageEmptyUv:3400000,voltageFullUv:4200000};
  if (product.runtime?.board==='stickc'||isStickPlusBoard(product.runtime?.board)) return {model:'AXP192',source:'guest-time-AXP192-registers',soc:false,current:false,voltageEmptyUv:3200000,voltageFullUv:4200000};
  return null;
}
export const hasPowerEnvironment = product => !!powerSupport(product);
// UI convenience only. Firmware may estimate SOC differently; advanced voltage and
// gauge SOC remain independently injectable. No simulated discharge/coulomb integration.
export const powerVoltageForLevel = (level,product) => {const {voltageEmptyUv=3400000,voltageFullUv=4200000}=powerSupport(product)||{};return Math.round(voltageEmptyUv+(voltageFullUv-voltageEmptyUv)*level/100);};
export const powerParameters = input => Object.fromEntries(POWER_KEYS.map(key => [key, input?.[key] ?? POWER_DEFAULT[key]]));
export function validPowerEnvironment(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || ![6,8].includes(Object.keys(input).length)) return false;
  const keys=Object.keys(input).length===6?POWER_LEGACY_KEYS:POWER_KEYS;
  return keys.every(key => {
    if (!Object.hasOwn(input,key)) return false;
    const bounds=POWER_BOUNDS[key];
    return bounds?Number.isInteger(input[key])&&input[key]>=bounds[0]&&input[key]<=bounds[1]:typeof input[key]==='boolean';
  }) && Object.keys(input).every(key=>keys.includes(key));
}
export const validPowerScene = value => !!value && typeof value==='object' && !Array.isArray(value)
  && Object.keys(value).length===1 && Object.hasOwn(value,'power') && validPowerEnvironment(value.power);
export const powerMessage = input => ({t:'power-environment',...powerParameters(input)});
