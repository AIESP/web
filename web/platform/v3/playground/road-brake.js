// The vehicle interactions zone is on the straight +Z carriageway of
// ring-east-city. The path ends at the zone centre. Only the moving leader
// can trigger a stop, never crossing a station on this line.
const limits=Object.freeze({
  minTriggerSpeedMps:.65,maxReactionTimeS:.75,maxBrakingDistanceM:1.25,minGapM:.25,maxStoppingGapM:2,
});

export function brakeRoute(id){
  if(id!=='lead-braking')return null;
  return {id,scale:10,pathM:[[338.25,0,-175],[338.25,0,-140]],limits,
    gates:[{id:'approach',stationM:10},{id:'following',stationM:17}],
    maxOffsetM:.45,finishToleranceM:null,headingToleranceDeg:12,maxTimeS:55,createJudge};
}

const round=value=>Number.isFinite(value)?Number(value.toFixed(4)):null;
function createJudge(){
  let command=null,requested=false,failure=null;
  function observe(point,{traffic}={},stage){
    const meter=traffic?.brake,lead=traffic?.actors?.[0];
    if(traffic?.scenarioId!=='lead-braking'||traffic.source!=='kinematic-targets'||
      lead?.id!=='traffic:lead-braking:leading-car'||!lead.solid||meter?.source!=='rapier-longitudinal'||
      !Array.isArray(lead.velocityMps)||lead.velocityMps.length!==3||!lead.velocityMps.every(Number.isFinite)||
      meter.timeS!==point.timeS||traffic.timeS!==point.timeS||typeof meter.collision!=='boolean'||
      ![meter.gapM,meter.minGapM,meter.distanceM,meter.leadTravelM,meter.leadSpeedMps].every(Number.isFinite)){
      return {failure:failure??='no-leader'};
    }
    const {trigger,stop,responseS}=meter;
    if(meter.collision)failure='collision';
    if(meter.minGapM<limits.minGapM)failure??='unsafe-gap';
    if(trigger){
      if(!traffic.triggered||!lead.braking||point.stationM<17||
        ![trigger.leadTravelM,trigger.leadSpeedMps,trigger.speedMps,trigger.gapM,trigger.timeS,
          trigger.distanceM,traffic.triggerTimeS,lead.brakeElapsedS].every(Number.isFinite)||
        Math.abs(trigger.timeS-traffic.triggerTimeS-lead.brakeElapsedS)>.0001||
        trigger.distanceM<17||trigger.leadTravelM<.5||trigger.leadSpeedMps<.25||
        trigger.gapM<limits.minGapM||trigger.gapM>2.1||trigger.timeS>point.timeS)failure??='no-brake-event';
      if(trigger.speedMps<limits.minTriggerSpeedMps)failure??='slow-approach';
    }else if(requested||stage!=='sample')failure??='no-brake-event';
    const brake=!!trigger&&!requested&&!failure&&stage==='sample';
    if(brake)requested=true;
    if(stage==='braking'&&requested&&!command){
      command={timeS:point.timeS,distanceM:meter.distanceM,speedMps:point.speedMps};
    }
    const reactionTimeS=trigger&&responseS!=null?responseS-trigger.timeS:null;
    const brakingDistanceM=command&&stop?stop.distanceM-command.distanceM:null;
    const leadStopped=lead.braking&&Math.hypot(...lead.velocityMps)<.01&&Math.abs(meter.leadSpeedMps)<.01;
    if(stage==='finish'&&!failure){
      if(!requested||!command||!stop||!Number.isFinite(stop.timeS)||point.speedMps>.06||
        point.timeS-stop.timeS<.2-1e-7||command.timeS<trigger.timeS)failure='stop-unconfirmed';
      else if(!leadStopped)failure='leader-moving';
      else if(meter.gapM>limits.maxStoppingGapM)failure='unsafe-gap';
      else if(!Number.isFinite(reactionTimeS)||responseS<command.timeS||responseS>stop.timeS||
        reactionTimeS>limits.maxReactionTimeS)failure='late-braking';
      else if(!(brakingDistanceM>0&&brakingDistanceM<=limits.maxBrakingDistanceM))failure='braking-distance';
    }
    return {failure,brake,metrics:{
      triggerSpeedMps:round(trigger?.speedMps),triggerGapM:round(trigger?.gapM),
      leadSpeedMps:round(trigger?.leadSpeedMps),leadTravelM:round(meter.leadTravelM),leadStopped,
      speedAtBrakeMps:round(command?.speedMps),stopCommandDelayS:round(command&&trigger?command.timeS-trigger.timeS:null),
      reactionTimeS:round(reactionTimeS),brakingDistanceM:round(brakingDistanceM),
      stoppingTimeS:round(stop&&trigger?stop.timeS-trigger.timeS:null),
      stoppingGapM:round(stop?meter.gapM:null),minGapM:round(meter.minGapM),collision:meter.collision,
    }};
  }
  return {sample:(p,r)=>observe(p,r,'sample'),braking:(p,r)=>observe(p,r,'braking'),finish:(p,r)=>observe(p,r,'finish')};
}
