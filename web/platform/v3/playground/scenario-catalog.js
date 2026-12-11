import {GROUND_SCENARIO_GROUPS,GROUND_SCENARIOS,listGroundScenarios,resolveGroundScenario} from './ground-scenarios.js';

const requirements={
  controller:['配置载具控制程序','Configure the vehicle controller'],
  sensor:['配置传感器与数据接入','Configure sensors and their data connection'],
  weather:['配置环境与能见度','Configure environment and visibility'],
  traffic:['配置动态目标与触发条件','Configure moving targets and triggers'],
  fault:['配置传感器故障注入','Configure sensor fault injection'],
  surface:['配置接触与介质参数','Configure contact and medium parameters'],
};
const invalid=message=>Object.assign(new TypeError(message),{code:'INVALID_PLAYGROUND_SCENARIO'});
export const courseScenarioGroups=preset=>preset?.id==='ground'?GROUND_SCENARIO_GROUPS:preset?.scenarioGroups??[];
export const courseScenarios=preset=>preset?.id==='ground'?GROUND_SCENARIOS:
  courseScenarioGroups(preset).flatMap(group=>group.scenarios.map(item=>({category:group.id,...item})));

export function resolveCourseScenario(id,preset) {
  if (preset?.id==='ground') return resolveGroundScenario(id,preset);
  const item=courseScenarios(preset).find(item=>item.id===id);
  if (!item) throw invalid('Choose a test from this playground’s catalogue.');
  const zone=preset.zones?.find(zone=>zone.id===item.zoneId)??null;
  const group=courseScenarioGroups(preset).find(group=>group.id===item.category);
  return structuredClone({...item,categoryName:group.name,zone,
    view:item.view??zone?.view??null,spawn:item.spawn??zone?.spawn??null,
    preparation:(item.requirements??['controller']).map(id=>({id,name:requirements[id]??[id,id]})),
    support:{scene:!!zone,assessment:'not-run',automaticAssessment:false}});
}

export function listCourseScenarios({preset,category,query='',offset=0,limit=12}={}) {
  if (preset?.id==='ground') return listGroundScenarios({network:preset,category,query,offset,limit});
  const groups=courseScenarioGroups(preset);
  if (!preset || category!==undefined&&!groups.some(group=>group.id===category)) {
    throw invalid('Choose a listed playground and category.');
  }
  if (typeof query!=='string'||query.length>240||!Number.isSafeInteger(offset)||offset<0||
    !Number.isSafeInteger(limit)||limit<1||limit>128) throw invalid('Use a short search and a bounded catalogue page.');
  const needle=query.trim().toLocaleLowerCase();
  const matching=courseScenarios(preset).filter(item=>(!category||item.category===category)&&
    (!needle||[item.id,...item.name,...item.goal].join(' ').toLocaleLowerCase().includes(needle)));
  return {total:matching.length,offset,limit,scenarios:matching.slice(offset,offset+limit)
    .map(item=>resolveCourseScenario(item.id,preset))};
}
