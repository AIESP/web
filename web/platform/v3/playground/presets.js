// A playground has its own metre-based, Y-up coordinate system. Course
// geometry is shared by the renderer and the supported physics adapters.
import {normalizeLights} from './lighting.js';
import {normalizeSensors} from './sensors.js';
import {normalizeVehicleScale} from './vehicle-scale.js';
import {courseScenarios,resolveCourseScenario} from './scenario-catalog.js';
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

const choices={
  ground:[
    ['clear',['晴天干路','Dry daylight'],{lightingLux:30000,visibilityM:1200,temperatureC:22,windSpeedMps:0,windDirectionDeg:0,
      rainIntensity:0,snowIntensity:0,roadWetness:0}],
    ['rain',['雨夜湿路','Rainy night'],{lightingLux:50,visibilityM:45,temperatureC:12,windSpeedMps:4,windDirectionDeg:90,
      rainIntensity:.8,snowIntensity:0,roadWetness:.9}],
    ['snow',['雾中降雪','Snow and fog'],{lightingLux:2400,visibilityM:30,temperatureC:-4,windSpeedMps:2,windDirectionDeg:45,
      rainIntensity:0,snowIntensity:.85,roadWetness:.5}],
  ],
  air:[
    ['clear',['晴天微风','Light breeze'],{lightingLux:30000,visibilityM:600,windSpeedMps:.5,windDirectionDeg:0}],
    ['fog',['雾中侧风','Fog and wind'],{lightingLux:1800,visibilityM:12,windSpeedMps:5,windDirectionDeg:90}],
    ['night',['夜间无风','Still night'],{lightingLux:50,visibilityM:120,windSpeedMps:0,windDirectionDeg:0}],
  ],
  water:[
    ['clear',['晴天清水','Clear water'],{lightingLux:18000,visibilityM:30,currentMps:.1,windSpeedMps:0,windDirectionDeg:0}],
    ['turbid',['浑水急流','Turbid flow'],{lightingLux:2000,visibilityM:1.5,currentMps:1.1,windSpeedMps:5,windDirectionDeg:90}],
    ['night',['夜间缓流','Night drift'],{lightingLux:50,visibilityM:12,currentMps:.3,windSpeedMps:1,windDirectionDeg:0}],
  ],
};
export const conditionSetNames=id=>(choices[id]??[]).map(([id,name,changes])=>({id,name:[...name],parameters:{...changes}}));
export const conditionSetIds=Object.freeze([...new Set(Object.values(choices).flat().map(([id])=>id))]);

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

// Preview and application must agree on what happens to custom lighting,
// weather, sensor mounts and scale when the test area changes.
export function plannedPlayground(current,{id,parameters,lights,sensors,vehicleScale,scenarioId,conditionSet,keepConditions=false}) {
  const prior=normalizePlayground(current);
  const same=prior?.id===id;
  if(keepConditions||conditionSet!==undefined){
    if(!playgroundPreset(id)||parameters!==undefined||lights!==undefined||keepConditions&&(!same||conditionSet!==undefined))
      throw invalid('Use one condition set, keep the current venue conditions, or specify parameters and lights.');
    if(keepConditions){parameters=prior.parameters;lights=prior.lights;}
    else{
      const choice=choices[id].find(([key])=>key===conditionSet);
      if(!choice)throw invalid('Choose a condition set listed for this playground.');
      parameters=choice[2];
    }
  }
  const selected=scenarioId&&(scenarioId!==prior?.scenarioId||!same)
    ?resolveCourseScenario(scenarioId,playgroundPreset(id)):null;
  const environment={...(selected?playgroundPreset(id).defaults:same?prior.parameters:{}),...selected?.environment,...parameters};
  const selectedLights=(selected||conditionSet!==undefined)&&lights===undefined ? normalizeLights(id,same?prior.lights:undefined)
    .map(light=>light.type==='sun'?{...light,enabled:environment.lightingLux>=100}:light) : lights??(same?prior.lights:undefined);
  return normalizePlayground(id==='none'?null:{id,parameters:environment,
    lights:selectedLights,
    vehicleScale:vehicleScale ?? (same?prior.vehicleScale:id==='ground'?10:1),
    scenarioId:scenarioId===undefined ? (same?prior.scenarioId:null) : scenarioId,
    sensors:sensors ?? (same?prior.sensors:prior?.sensors.filter(sensor=>sensor.mount.type==='vehicle'))});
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
