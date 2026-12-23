import {resolveGroundScenario} from './ground-scenarios.js';
import {playgroundPreset} from './presets.js';
import {footprint,footprintCorners,sweepFootprint} from './road-envelope.js';
import {sampleRoadAlignment} from './road-geometry.js';

const round=value=>Number.isFinite(value)?Number(value.toFixed(4)):null;
const along=(p,origin,axis)=>(p[0]-origin[0])*axis[0]+(p[2]-origin[2])*axis[2];

function town(network,project){
  const line=network.objects.find(o=>o.id==='town-signal-urban-main-stop-line');
  if(!line)throw new TypeError('Missing urban stop line.');
  const stopLineM=project(line.positionM).stationM-line.sizeM[2]/2;
  // Leave room for the 2.04 m front arm and the roll after the STOP command.
  const lengthM=stopLineM-4;
  const gates=[{id:'cruise-entry',stationM:2},{id:'cruise-mid',stationM:lengthM/2},
    {id:'cruise-exit',stationM:lengthM-2}];
  // This is course speed under the 620 mA limit and normal damping. The
  // firmware's fixed 140 mm/s ARC command specifies unloaded wheel speed.
  return {stopLineM,lengthM,gates,maxTimeS:25,limits:{targetSpeedMps:.9,maxSpeedErrorMps:.2,
    minSteadySeconds:4,minStopLineGapM:.5}};
}

function bridge(network,road,project,startM){
  const lower=network.roads.find(r=>r.id==='urban-underpass');
  // The lower road runs perpendicular to the deck. Locate the two actual
  // slabs at the crossing, accounting for the thickness of the upper slab.
  const centre=project(lower.pointsM.at(-1)).stationM;
  const objects=network.objects.filter(o=>o.solid&&o.roadId===road.id);
  const upper=objects.find(o=>o.role==='road-surface'&&Math.abs(project(o.positionM).stationM-centre)<=o.sizeM[2]/2);
  const under=network.objects.find(o=>o.solid&&o.roadId===lower.id&&o.role==='road-surface'&&
    Math.abs(project(o.positionM).offsetM)<=o.sizeM[2]/2);
  const rails=objects.filter(o=>o.role==='guardrail').map(o=>{
    const {stationM,offsetM}=project(o.positionM);
    return {from:stationM-o.sizeM[2]/2,to:stationM+o.sizeM[2]/2,offsetM,halfWidth:o.sizeM[0]/2};
  });
  if(!upper||!under||!rails.length)throw new TypeError('Missing bridge crossing or guardrails.');
  const lowerY=under.positionM[1]+under.sizeM[1]/2;
  const deckClearanceM=upper.positionM[1]-upper.sizeM[1]/2-lowerY;
  const gates=[{id:'deck-entry',stationM:centre-under.sizeM[0]/2},{id:'over-underpass',stationM:centre},
    {id:'deck-exit',stationM:centre+under.sizeM[0]/2}];
  // Continue on the elevated lane past two 18 m guardrail sections.
  return {lengthM:54-startM,rails,gates,lowerY,deckClearanceM,maxTimeS:75,
    limits:{minDeckHeightM:7.44,minDeckClearanceM:7,minGuardrailClearanceM:.5,maxTiltDeg:8,minCrossingSamples:3}};
}

function observeCruise({gates,limits,stopLineM},metrics){
  let first,last,integral=0;
  Object.assign(metrics,{targetSpeedMps:limits.targetSpeedMps,steadySpeedMps:null,steadySeconds:0,
    maxSpeedErrorMps:0,stopLineGapM:Infinity});
  function corner({stationM}){
    metrics.stopLineGapM=Math.min(metrics.stopLineGapM,stopLineM-stationM);
    if(metrics.stopLineGapM<=limits.minStopLineGapM)return 'unsafe-gap';
  }
  function sample(point){
    if(point.stationM<gates[0].stationM||point.stationM>gates[2].stationM)return;
    first??=point;
    if(last)integral+=(point.speedMps+last.speedMps)*(point.timeS-last.timeS)/2;
    last=point;
    metrics.steadySeconds=last.timeS-first.timeS;
    metrics.steadySpeedMps=metrics.steadySeconds?integral/metrics.steadySeconds:point.speedMps;
    metrics.maxSpeedErrorMps=Math.max(metrics.maxSpeedErrorMps,Math.abs(point.speedMps-limits.targetSpeedMps));
    if(metrics.maxSpeedErrorMps>limits.maxSpeedErrorMps)return 'speed-error';
  }
  function finish(){
    if(metrics.steadySeconds<limits.minSteadySeconds)return 'speed-error';
    const progressMps=(last.stationM-first.stationM)/metrics.steadySeconds;
    if(Math.abs(progressMps-limits.targetSpeedMps)>limits.maxSpeedErrorMps)return 'speed-error';
  }
  return {corner,sample,finish};
}

function observeBridge({gates,rails,limits,pathM,lowerY,deckClearanceM},metrics){
  Object.assign(metrics,{minGuardrailClearanceM:Infinity,maxTiltDeg:0,minDeckHeightM:Infinity,
    crossingSamples:0,deckClearanceM:null});
  function corner({stationM,offsetM}){
    for(const rail of rails){
      if(stationM<rail.from||stationM>rail.to)continue;
      metrics.minGuardrailClearanceM=Math.min(metrics.minGuardrailClearanceM,Math.abs(offsetM-rail.offsetM)-rail.halfWidth);
    }
    if(metrics.minGuardrailClearanceM<=limits.minGuardrailClearanceM)return 'unsafe-gap';
  }
  function sample({rotation:[x,,z],stationM},boxes){
    const tilt=Math.acos(Math.max(-1,1-2*(x*x+z*z)))*180/Math.PI;
    metrics.maxTiltDeg=Math.max(metrics.maxTiltDeg,tilt);
    if(tilt>limits.maxTiltDeg)return 'off-road';
    // Infer the support level from each measured wheel centre and radius.
    for(const tyre of boxes.slice(2)){
      const level=tyre.pos[1]-tyre.front;
      metrics.minDeckHeightM=Math.min(metrics.minDeckHeightM,level-lowerY);
      if(Math.abs(level-pathM[0][1])>.06||metrics.minDeckHeightM<limits.minDeckHeightM)return 'off-road';
    }
    if(stationM>=gates[0].stationM&&stationM<=gates[2].stationM){
      metrics.crossingSamples++;
      metrics.deckClearanceM=deckClearanceM;
      if(deckClearanceM<limits.minDeckClearanceM)return 'unsafe-gap';
    }
  }
  function finish(){
    if(metrics.crossingSamples<limits.minCrossingSamples||!Number.isFinite(metrics.minGuardrailClearanceM))return 'finish-missed';
  }
  return {corner,sample,finish};
}

function createJudge(course){
  const {pathM,scale,project,leftM,rightM,limits}=course;
  const metrics={minLaneClearanceM:Infinity};
  const check=course.id==='bridge-deck'?observeBridge(course,metrics):observeCruise(course,metrics);
  let previous,failure;
  function receipt(){
    const values=Object.fromEntries(Object.entries(metrics).map(([k,v])=>[k,round(v)]));
    if(previous)values.envelope='wheel-poses';
    return {failure,metrics:values};
  }
  function start({positionM}){
    if(!Array.isArray(positionM)||positionM.length!==3||!positionM.every(Number.isFinite))failure='no-pose';
    else if(Math.abs(positionM[1]-pathM[0][1])>.075*scale)failure='off-road';
    return receipt();
  }
  function sample(point,raw){
    if(failure)return receipt();
    const boxes=footprint(point.positionM,point.heading,raw.wheels,scale);
    if(!boxes){failure='no-pose';return receipt();}
    const interrupted=sweepFootprint(previous,boxes,pose=>{
      for(const corner of footprintCorners(pose)){
        const p=project(corner);
        metrics.minLaneClearanceM=Math.min(metrics.minLaneClearanceM,p.offsetM-leftM,rightM-p.offsetM);
        if(metrics.minLaneClearanceM<=limits.minLaneClearanceM)failure??='lane-departure';
        failure??=check.corner(p);
      }
    });
    previous=boxes;
    failure??=interrupted??check.sample(point,boxes);
    return receipt();
  }
  function finish(point){
    if(!previous||point.stationM<course.lengthM||point.fromFinishM>course.finishToleranceM)failure??='finish-missed';
    if(point.speedMps>.06)failure??='stop-unconfirmed';
    failure??=check.finish();
    return receipt();
  }
  return {start,sample,finish};
}

export function straightRoute(id,network=playgroundPreset('ground')){
  const elevated=id==='bridge-deck';
  if(!elevated&&id!=='straight-lane')throw new TypeError('Unknown straight road course.');
  const road=network.roads.find(r=>r.id===(elevated?'interchange-deck':'urban-main'));
  const origin=resolveGroundScenario(id,network).spawn.positionM.slice();
  const lane=(road.laneWidthM+road.medianWidthM)/2;
  const {point,forward,right}=sampleRoadAlignment(road,0,lane);
  const startM=along(origin,point,forward);
  const project=p=>({stationM:along(p,origin,forward),offsetM:along(p,origin,right)});
  if(Math.abs(along(origin,point,right))>.001||Math.abs(point[1]-origin[1])>.001)throw new TypeError('Wrong road level or lane.');
  const paint=name=>network.objects.find(o=>o.roadId===road.id&&o.marking===name);
  const left=paint('opposing-right'),outer=paint('lane-3');
  const details=elevated?bridge(network,road,project,startM):town(network,project);
  const end=sampleRoadAlignment(road,startM+details.lengthM,lane).point;
  const course={...details,id,zoneId:elevated?'bridge':'town',scale:10,pathM:[origin,end],project,
    leftM:left.offsetM+left.widthM/2-lane,rightM:outer.offsetM-outer.widthM/2-lane,
    steering:{k:1900,l:1.4},maxOffsetM:.35,finishToleranceM:1,headingToleranceDeg:8,
    limits:{minLaneClearanceM:0,...details.limits}};
  return {...course,createJudge:()=>createJudge(course)};
}
