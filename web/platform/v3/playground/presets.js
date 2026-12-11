// A playground has its own metre-based, Y-up coordinate system. Course
// geometry is shared by the renderer and the supported physics adapters.
import {normalizeLights} from './lighting.js';
import {normalizeSensors} from './sensors.js';
import {normalizeVehicleScale} from './vehicle-scale.js';
import {courseScenarios} from './scenario-catalog.js';
import {createGroundNetwork} from './ground-network.js';
import {createGroundFurniture} from './ground-furniture.js';
import {createAirCourse} from './air-course.js';
import {AIR_SCENARIO_GROUPS} from './air-scenarios.js';
import {createWaterCourse} from './water-course.js';
import {WATER_SCENARIO_GROUPS} from './water-scenarios.js';
const deg = Math.PI / 180;
const common = {temperatureC:22,lightingLux:12_000,windSpeedMps:0,windDirectionDeg:0};
const groundNetwork=createGroundNetwork();
const groundFurniture=createGroundFurniture(groundNetwork);
const airNetwork=createAirCourse();
const waterNetwork=createWaterCourse();
const presets = {
  ground:{...groundNetwork,id:'ground',name:['中国道路综合试验场','Chinese-road proving ground'],
    topology:'connected-road-network',navigationScale:10,
    features:[['城市路口 · 绿化遮挡 · 双移线 · 盘山发夹弯 · 穿山隧道 · 跨海桥梁 · 双层铁路 · 限高限宽',
      'Urban junctions, planted occlusion, double lane changes, mountain hairpins, tunnels, sea bridges, double-deck rail and clearance gates']],
    objects:[...groundNetwork.objects,...groundFurniture.objects],
    defaults:{...common,visibilityM:1200,rainIntensity:0,snowIntensity:0,roadWetness:0},
    sky:'#dce5e2',courseCamera:{eyeM:[4,3.5,9],targetM:[0,1.3,-35]}},
  air:{...airNetwork,id:'air',name:['空中综合试飞场','Drone flight campus'],scenarioGroups:AIR_SCENARIO_GROUPS,
    defaults:{...common,windSpeedMps:.5,visibilityM:600},sky:'#c7d3cf'},
  water:{...waterNetwork,id:'water',name:['水面与水下综合试验场','Surface and underwater campus'],scenarioGroups:WATER_SCENARIO_GROUPS,
    defaults:{...common,temperatureC:19,lightingLux:6500,waterLevelM:.35,waterPressureKpa:101.325,
      currentMps:.12,visibilityM:30},sky:'#b1d6d6'},
};

export const PLAYGROUND_IDS = Object.freeze(Object.keys(presets));
export const PLAYGROUND_FIELDS = Object.freeze({
  temperatureC:{title:['温度 (°C)','Temperature (°C)'],min:-40,max:85},
  lightingLux:{title:['天空光照 (lx)','Sky illuminance (lx)'],min:0,max:120_000},
  windSpeedMps:{title:['风速 (m/s)','Wind speed (m/s)'],min:0,max:25},
  windDirectionDeg:{title:['风向 (°)','Wind direction (°)'],min:0,max:360},
  visibilityM:{title:['能见度 (m)','Visibility (m)'],min:.3,max:2000},
  rainIntensity:{title:['雨强','Rain intensity'],min:0,max:1},
  snowIntensity:{title:['降雪强度','Snow intensity'],min:0,max:1},
  roadWetness:{title:['路面湿滑程度','Road wetness'],min:0,max:1},
  waterLevelM:{title:['水面高度 (m)','Water level (m)'],min:.05,max:1.25},
  waterPressureKpa:{title:['水面基准压力 (kPa)','Surface pressure (kPa)'],min:80,max:135},
  currentMps:{title:['水流速度 (m/s)','Current (m/s)'],min:0,max:3},
});
export const PLAYGROUND_CAMERAS = Object.freeze(['overview','vehicle','course']);
export const playgroundPreset = id=>Object.hasOwn(presets,id) ? presets[id] : null;

const invalid = message=>Object.assign(new TypeError(message),{code:'INVALID_PLAYGROUND'});
const record = item=>item && typeof item==='object' && !Array.isArray(item);

export function normalizePlayground(value) {
  if (value === undefined || value === null) return null;
  if (!record(value) || Object.keys(value).some(key=>!['id','parameters','lights','sensors','vehicleScale','scenarioId'].includes(key))) throw invalid('Invalid playground configuration.');
  const preset = playgroundPreset(value.id);
  if (!preset || (value.parameters !== undefined && !record(value.parameters))) throw invalid('Choose a built-in playground and valid parameters.');
  const parameters = {...preset.defaults};
  for (const [key,entry] of Object.entries(value.parameters ?? {})) {
    if (key==='backlight' && Number.isFinite(entry) && entry>=0 && entry<=1) continue;
    if (!Object.hasOwn(parameters,key)) throw invalid('This playground does not expose '+key+'.');
    const {min,max} = PLAYGROUND_FIELDS[key];
    if (!Number.isFinite(entry) || entry < min || entry > max) throw invalid(key+' must be between '+min+' and '+max+'.');
    parameters[key] = entry;
  }
  const sensors=normalizeSensors(value.sensors);
  if (sensors.some(sensor=>[...PLAYGROUND_CAMERAS,'free'].includes(sensor.id))) throw invalid('Use a unique name for a custom sensor ID.');
  const scenarioId=value.scenarioId ?? null;
  if (scenarioId!==null && (typeof scenarioId!=='string' ||
      !courseScenarios(preset).some(item=>item.id===scenarioId))) throw invalid('Choose a test from this playground’s catalogue.');
  return {id:preset.id,parameters,lights:normalizeLights(preset.id,value.lights),sensors,
    vehicleScale:normalizeVehicleScale(value.vehicleScale),scenarioId};
}

export function playgroundWind({windSpeedMps,windDirectionDeg}) {
  const heading = windDirectionDeg*deg;
  // 0° flows along the course's -Z axis.
  return [Math.sin(heading)*windSpeedMps,0,-Math.cos(heading)*windSpeedMps];
}

export function waterSample(parameters,positionM) {
  const [x,y,z] = positionM;
  const bounds=presets.water.waterBounds??{minM:[-3.5,-1000,-8.5],maxM:[3.5,2,1.7]};
  const inside = x>=bounds.minM[0]&&x<=bounds.maxM[0]&&z>=bounds.minM[2]&&z<=bounds.maxM[2]&&y>=bounds.minM[1];
  const depthM = inside ? Math.max(0,parameters.waterLevelM-y) : 0;
  // Fresh water at nominal 1000 kg/m³. Surface pressure stays user-adjustable.
  return {depthM,pressureKpa:parameters.waterPressureKpa+9.81*depthM};
}
