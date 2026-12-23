import {GROUND_SCENARIO_GROUPS,GROUND_SCENARIOS,groundSearchTerms,resolveGroundScenario} from './ground-scenarios.js';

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

// Cards and agent searches share the same lightweight records. A resolved
// scenario may contain a long list of collision objects, so resolve only
// the current page and never clone a scene while filtering.
const indexes=new WeakMap();
const searchKey=value=>value.normalize('NFKC').toLowerCase().replace(/[\s_-]+/g,'')
  .replace(/signalized/g,'signalised').replace(/intersection/g,'junction')
  .replace(/交叉口/g,'路口').replace(/红绿灯/g,'信号灯').replace(/无信号灯/g,'无信号');
function courseIndex(preset){
  if(indexes.has(preset))return indexes.get(preset);
  const zones=new Map(preset.zones?.map(zone=>[zone.id,zone.name]));
  const groups=new Map(courseScenarioGroups(preset).map(group=>[group.id,group.name]));
  const entries=courseScenarios(preset).map(item=>{
    const name=searchKey([item.id,...item.name,...groundSearchTerms(item)].join(' '));
    const details=searchKey([item.zoneId,...(zones.get(item.zoneId)??[]),...(groups.get(item.category)??[]),
      ...item.goal,...(item.trigger??[]),...(item.metrics??[])].join(' '));
    return {item,name,details};
  });
  indexes.set(preset,entries);
  return entries;
}

export function matchingCourseTests(preset,{category,zoneId,query=''}={}){
  const terms=query.trim().split(/\s+/).map(searchKey).filter(Boolean);
  const direct=[],related=[];
  for(const {item,name,details} of courseIndex(preset)){
    if(category&&item.category!==category||zoneId&&item.zoneId!==zoneId)continue;
    if(terms.every(term=>name.includes(term)))direct.push(item);
    else if(terms.every(term=>name.includes(term)||details.includes(term)))related.push(item);
  }
  return direct.concat(related);
}

export function listCourseScenarios({preset,category,zoneId,query='',offset=0,limit=12}={}) {
  const groups=courseScenarioGroups(preset);
  if (!preset || category!==undefined&&!groups.some(group=>group.id===category) ||
      zoneId!==undefined&&!preset.zones?.some(zone=>zone.id===zoneId)) {
    throw invalid('Choose a listed playground, test area and category.');
  }
  if (typeof query!=='string'||query.length>240||!Number.isSafeInteger(offset)||offset<0||
      !Number.isSafeInteger(limit)||limit<1||limit>(preset.id==='ground'?GROUND_SCENARIOS.length:128))
    throw invalid('Use a short search and a bounded catalogue page.');
  const matching=matchingCourseTests(preset,{category,zoneId,query});
  return {total:matching.length,offset,limit,scenarios:matching.slice(offset,offset+limit)
    .map(item=>resolveCourseScenario(item.id,preset))};
}
