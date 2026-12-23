// The same driving test has one name in the map, launcher and report.
export const roadTitles=Object.freeze({
  'road-series':['道路联测','Road tests'],
  'straight-lane':['直道保持','Straight lane keeping'],
  'pedestrian-crosswalk':['斑马线让行','Pedestrian crossing'],
  'bridge-deck':['高架桥面','Bridge deck'],
  'tunnel-entry':['穿越隧道','Tunnel crossing'],
  'hairpin':['山地发卡弯','Mountain hairpin'],
  's-bend':['连续 S 弯','S-bends'],
  'double-lane-change':['麋鹿双移线','Double lane change'],
  'grade-control':['坡道起步','Hill start'],
  'lead-braking':['前车急刹','Lead vehicle braking'],
  'circle-lap':['定圆','Circle'],
  'hairpin-turn':['平地发卡弯','Flat hairpin'],
});

export function roadStopLabel(stage,scenarioId,tr){
  if(stage==='stopping')return tr('正在中止','Stopping');
  if(scenarioId==='road-series')return tr('中止联测','Stop tests');
  return ['checking','loading','starting','positioning','preparing'].includes(stage)
    ?tr('取消','Cancel'):tr('停车','Stop');
}
