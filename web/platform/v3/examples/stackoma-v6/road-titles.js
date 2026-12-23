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

// A manual catalog scenario can have a wider goal than the guided drive.
export const roadObjectives=Object.freeze({
  'straight-lane':['直道稳速，靠近路口前停车。','Hold speed on the straight and stop before the junction.'],
  'lead-braking':['观察前车急刹后的响应时间和停车净距。','Measure response and clearance after the lead vehicle brakes.'],
  'pedestrian-crosswalk':['在停止线前停稳，等到行人走到对面。','Stop before the line and wait for the pedestrian to finish crossing.'],
  'grade-control':['驻坡后起步，测量溜车距离和爬升。','Hold and launch on the slope, measuring rollback and climb.'],
  'bridge-deck':['走上层桥面，检查车道和护栏净距。','Stay on the upper deck and check lane and barrier clearance.'],
  'tunnel-entry':['驶入隧道直到车尾离开出口，检查侧墙和顶部净距。未测视觉识别。','Drive until the rear clears the exit. Checks wall and roof clearance. Vision is untested.'],
  's-bend':['连续右转、左转、右转，检查车轮与标线间距。','Follow the right, left and right bends while keeping tyres inside the lane.'],
  'double-lane-change':['沿锥桶通道变道避让，再回到原车道。','Change lanes through the cones and return to the original lane.'],
  hairpin:['沿盘山公路上坡回转，核对弯心、出弯方向和停车。','Climb the mountain switchback and check the apex, exit heading and stop.'],
});

export function roadStopLabel(stage,scenarioId,tr){
  if(stage==='stopping')return tr('正在中止','Stopping');
  if(scenarioId==='road-series')return tr('中止联测','Stop tests');
  return ['checking','loading','starting','positioning','preparing'].includes(stage)
    ?tr('取消','Cancel'):tr('停车','Stop');
}
