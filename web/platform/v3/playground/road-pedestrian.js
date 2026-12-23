import {playgroundPreset} from './presets.js';
import {crosswalkProfile,pedestrianSite} from './road-pedestrian-meter.js';

const limits=Object.freeze({
  minTriggerSpeedMps:.65,minConflictS:.1,maxReactionTimeS:.75,maxBrakingDistanceM:1.15,
  minLineGapM:.15,maxLineGapM:1.4,minGapM:3,maxYieldSpeedMps:.06,
});
const round=n=>Number.isFinite(n)?Number(n.toFixed(4)):null;

export function pedestrianRoute(id,network=playgroundPreset('ground')){
  if(id!=='pedestrian-crosswalk')return null;
  const site=pedestrianSite(network);
  const start=network.zones.find(z=>z.id==='town').spawn.positionM;
  return {id,scale:10,pathM:[[...start],[site.laneX,start[1],site.lineZ]],limits,
    gates:[{id:'approach',stationM:5},{id:'crosswalk',stationM:10}],
    maxOffsetM:.45,finishToleranceM:null,headingToleranceDeg:12,maxTimeS:45,
    trafficProfile:crosswalkProfile,trafficStop:true,
    clearToFinish:result=>result.metrics.roadCleared===true,clearanceTimeoutS:13,
    createJudge:()=>createYieldJudge(site)};
}

function createYieldJudge(site){
  let requested=false,command=null,failure=null;
  function observe(point,{traffic}={},stage){
    const actor=traffic?.actors?.[0],m=traffic?.crosswalk;
    if(traffic?.scenarioId!=='pedestrian-crosswalk'||traffic.source!=='kinematic-targets'||
        actor?.id!=='traffic:pedestrian-crosswalk:crossing-pedestrian'||!actor.solid||
        m?.source!=='rapier-crosswalk'||typeof m.collision!=='boolean'||
        point.timeS!==traffic.timeS||point.timeS!==m.timeS||
        ![m.distanceM,m.minGapM,m.lineGapM,m.minLineGapM,m.minLaneClearanceM,m.maxYieldSpeedMps,m.pedestrianX,
          m.pedestrianSpeedMps,actor.positionM?.[0],actor.positionM?.[2]].every(Number.isFinite)||
        Math.abs(actor.positionM[2]-site.crossingZ)>.01||Math.abs(actor.positionM[0]-m.pedestrianX)>.01){
      return {failure:failure??='no-pedestrian'};
    }
    const {trigger,stop,responseS,enteredS,exitedS,clearedS}=m;
    if(m.collision)failure='collision';
    if(m.minLaneClearanceM<0)failure??='off-course';
    if(m.minLineGapM<limits.minLineGapM)failure??='stop-line';
    if(m.minGapM<limits.minGapM)failure??='unsafe-gap';
    if(trigger&&m.maxYieldSpeedMps>limits.maxYieldSpeedMps)failure??='yield-missed';
    if(trigger){
      if(!traffic.triggered||!Number.isFinite(traffic.triggerTimeS)||point.stationM<10||
          ![trigger.timeS,trigger.pedestrianSpeedMps,trigger.pedestrianX,trigger.speedMps,
            trigger.lineGapM,trigger.overlapS].every(Number.isFinite)||
          trigger.timeS<=traffic.triggerTimeS||trigger.timeS>point.timeS||
          trigger.pedestrianSpeedMps<=0||trigger.pedestrianX>=site.laneLeft||trigger.pedestrianX<=site.startX||
          trigger.overlapS<limits.minConflictS)failure??='no-conflict';
      if(trigger.speedMps<limits.minTriggerSpeedMps)failure??='slow-approach';
    }else if(requested||stage!=='sample'||enteredS!==null||m.lineGapM<=.6)failure??='no-conflict';
    const brake=!!trigger&&!requested&&!failure&&stage==='sample';
    if(brake)requested=true;
    if(stage==='braking'&&requested)command??={timeS:point.timeS,distanceM:m.distanceM};
    const reactionTimeS=trigger&&responseS!=null?responseS-trigger.timeS:null;
    const brakingDistanceM=command&&stop?stop.distanceM-command.distanceM:null;
    const roadCleared=traffic.state==='complete'&&[enteredS,exitedS,clearedS].every(Number.isFinite)&&
      enteredS<exitedS&&exitedS<clearedS&&clearedS<=point.timeS&&
      Math.abs(m.pedestrianX-site.endX)<.01&&Math.abs(m.pedestrianSpeedMps)<.01;
    if(stage==='finish'&&!failure){
      if(!requested||!command||!stop||!Number.isFinite(stop.timeS)||point.speedMps>.06||
        point.timeS-stop.timeS<.2||command.timeS<trigger.timeS)failure='stop-unconfirmed';
      else if(!roadCleared)failure='crossing-incomplete';
      else if(stop.timeS+.2>enteredS)failure='yield-missed';
      else if(m.lineGapM>limits.maxLineGapM)failure='stop-line';
      else if(!Number.isFinite(reactionTimeS)||responseS<command.timeS||responseS>stop.timeS||
        reactionTimeS>limits.maxReactionTimeS)failure='late-braking';
      else if(!(brakingDistanceM>0&&brakingDistanceM<=limits.maxBrakingDistanceM))failure='braking-distance';
    }
    return {brake,failure,metrics:{
      triggerSpeedMps:round(trigger?.speedMps),triggerLineGapM:round(trigger?.lineGapM),
      pedestrianSpeedMps:round(trigger?.pedestrianSpeedMps),conflictS:round(trigger?.overlapS),
      reactionTimeS:round(reactionTimeS),brakingDistanceM:round(brakingDistanceM),
      stopCommandDelayS:round(command&&trigger?command.timeS-trigger.timeS:null),
      stoppingTimeS:round(stop&&trigger?stop.timeS-trigger.timeS:null),
      lineGapM:round(m.lineGapM),minLineGapM:round(m.minLineGapM),minGapM:round(m.minGapM),
      pedestrianTravelM:round(m.pedestrianX-site.startX),minLaneClearanceM:round(m.minLaneClearanceM),
      roadCleared,collision:m.collision,
      yieldLeadS:round(stop&&enteredS!=null?enteredS-stop.timeS:null),
      crossingS:round(clearedS!=null?clearedS-traffic.triggerTimeS:null),
      maxYieldSpeedMps:round(m.maxYieldSpeedMps),
    }};
  }
  return {sample:(p,r)=>observe(p,r,'sample'),braking:(p,r)=>observe(p,r,'braking'),finish:(p,r)=>observe(p,r,'finish')};
}
