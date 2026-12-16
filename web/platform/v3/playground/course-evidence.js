import {PLAYGROUND_IDS,playgroundPreset} from './presets.js';
import {courseScenarioGroups} from './scenario-catalog.js';
import {TRIAL_METRICS} from './trial.js';

// Resolve labels from the built-in catalogue, never from the current selection.
// The user may already be looking at a different test when the tool returns.
function title(id,tr){
  if(!id)return tr('未指定','Not set');
  for(const venue of PLAYGROUND_IDS){
    for(const group of courseScenarioGroups(playgroundPreset(venue))){
      const item=group.scenarios.find(item=>item.id===id);
      if(item)return tr(...item.name);
    }
  }
  return id;
}

export function courseEvidence(result,tr){
  if(!result?.ok||!result.value)return;
  const {name,value:v}=result;
  const start=id=>id?tr('起点「'+title(id,tr)+'」','Start · '+title(id,tr)):tr('未设置起点','No start set');
  if(name==='playground_view'&&v.scenarioId&&v.selection){
    if(v.selection.previewId!==v.scenarioId)return {note:tr('旁观视角已变化，请重新查看。','Observer view changed. Check again.')};
    const shown=title(v.scenarioId,tr);
    return {note:tr('仅预览「'+shown+'」','Preview only · '+shown)+' · '+start(v.selection.activeId)};
  }
  if(name==='playground_configure'&&result.stage==='applied'){
    const config=v.playground;
    if(config===null)return {note:tr('已移除场地','Playground cleared')};
    if(!config)return;
    const parts=[start(config.scenarioId)],p=config.parameters;
    if(Number.isFinite(p?.rainIntensity))parts.push(tr('雨强 ','Rain ')+p.rainIntensity);
    if(Number.isFinite(p?.lightingLux))parts.push(tr('天空光照 ','Skylight ')+p.lightingLux+' lx');
    return {state:tr('已应用','Applied'),note:parts.join(' · ')};
  }
  if(name==='playground_status'&&v.active===null)return {note:tr('尚未选择场地','No active playground')};
  if(name==='playground_status'&&v.active){
    const m=v.measurement,data=m?.ready&&m.readings;
    const parts=[start(v.active.scenarioId)];
    if(!m?.controllerId)parts.push(tr('未接入载具','No vehicle'));
    else if(!data)parts.push(tr('等待读数','Awaiting readings'));
    else {
      if(Number.isFinite(data.courseHorizontalOffsetM))
        parts.push(tr('距起点（场地水平）','Course XZ offset ')+data.courseHorizontalOffsetM.toFixed(3)+' m');
      if(Number.isFinite(data.speedMps))parts.push(tr('设备速度 ','Device speed ')+data.speedMps.toFixed(3)+' m/s');
    }
    return {note:parts.join(' · ')};
  }
  if(name==='playground_trial_finish'){
    const outcomes={interrupted:['已中止','Interrupted'],insufficient:['样本不足','Insufficient samples'],
      recorded:['仅记录','Recorded only'],failed:['未通过','Failed'],passed:['指标通过','Metric passed']};
    if(!Object.hasOwn(outcomes,v.outcome))return;
    const metric=Object.hasOwn(TRIAL_METRICS,v.rule?.metric)?TRIAL_METRICS[v.rule.metric]:null;
    const note=metric&&Number.isFinite(v.value)?tr(metric[0],metric[1])+' '+Number(v.value.toFixed(4))+' '+metric[2]:null;
    return {state:tr(...outcomes[v.outcome]),note,
      status:v.outcome==='failed'?'error':['interrupted','insufficient'].includes(v.outcome)?'interrupted':'complete'};
  }
}
