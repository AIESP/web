// Right-hand driving lanes on the original proving ground. Road stations
// measure 3-D arc length. The driver reports horizontal distance along the
// offset lane, so timing lines use its measured XZ chords, not road stations.
import {playgroundPreset} from './presets.js';
import {sampleRoadAlignment} from './road-geometry.js';
import {prepareRoadRoute} from './road-route.js';

const horizontal=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const lane=(road,at)=>sampleRoadAlignment(road,at,(road.laneWidthM+road.medianWidthM)/2).point;
const round=value=>Number.isFinite(value)?Number(value.toFixed(4)):null;
const yaw=([x,y,z,w])=>Math.atan2(2*(x*z+y*w),1-2*(x*x+y*y));

function survey(id,network){
  const road=name=>network.roads.find(item=>item.id===name);
  const pathM=[],gates=[];
  let lengthM=0;
  function add(point,gate){
    if(pathM.length)lengthM+=horizontal(point,pathM.at(-1));
    pathM.push(point);
    if(gate)gates.push({id:gate,stationM:lengthM});
  }
  if(id==='hairpin'){
    const approach=road('mountain-climb'),arc=road('mountain-hairpin'),exit=road('mountain-middle');
    add(lane(approach,approach.lengthM-8));
    // The straight decks define the common tangent at each end of the
    // circular road. Interior positions follow every original road vertex.
    add(lane(approach,approach.lengthM),'entry');
    let at=0;
    for(let i=1;i<arc.pointsM.length-1;i++){
      at+=Math.hypot(...arc.pointsM[i].map((v,j)=>v-arc.pointsM[i-1][j]));
      add(lane(arc,at),i*2===arc.pointsM.length-1?'apex':null);
    }
    add(lane(exit,0),'exit');
    add(lane(exit,8));
  }else{
    const uphill=road('surface-loop');
    for(const [s,gate] of [[203],[205,'launch'],[211.5,'climb'],[218,'upper'],[220]]){
      add(lane(uphill,s),gate);
    }
  }
  const riseM=pathM.at(-1)[1]-pathM[0][1];
  const deck=road(id==='hairpin'?'mountain-hairpin':'surface-loop');
  const centre=(deck.laneWidthM+deck.medianWidthM)/2;
  const paint=name=>network.objects.find(item=>item.roadId===deck.id&&item.marking===name);
  const left=paint('opposing-right'),right=paint('right-edge');
  return {pathM,gates,lengthM,riseM,gradePct:100*riseM/lengthM,
    leftM:left.offsetM+left.widthM/2-centre,rightM:right.offsetM-right.widthM/2-centre};
}

function slopeJudge(course){
  const {pathM,gates,limits}=course;
  const [origin,second]=pathM;
  const dx=(second[0]-origin[0])/horizontal(origin,second),dz=(second[2]-origin[2])/horizontal(origin,second);
  let peak=0,rollbackM=0,launchRollbackM=0,launched=false,firstY=null,previousYaw=null,turn=0;
  let holdSince=null,lastStart=null,holdS=0,minWheelCentreClearanceM=Infinity;
  let wheelFailure;
  function observe(station){
    // Measure a drop from the highest station attained, including approach
    // drift, the release-to-drive handoff and the roll after braking.
    peak=Math.max(peak,station);
    rollbackM=Math.max(rollbackM,peak-station);
    if(!launched)launchRollbackM=rollbackM;
    if(station>=gates[0].stationM)launched=true;
  }
  // All four measured hubs must stay strictly inside the paint, from the
  // initial hold through the final stop. This is not a tyre-width check.
  function inspectWheels(wheels){
    if(!Array.isArray(wheels)||wheels.length!==4)return 'no-pose';
    let margin=Infinity;
    for(const id of ['wheel-rf','wheel-lf','wheel-lr','wheel-rr']){
      const p=wheels.find(w=>w?.id===id)?.positionM;
      if(!Array.isArray(p)||p.length!==3||!Number.isFinite(p[0])||!Number.isFinite(p[1])||!Number.isFinite(p[2]))return 'no-pose';
      const {offsetM}=course.project(p);
      margin=Math.min(margin,offsetM-course.leftM,course.rightM-offsetM);
    }
    if(!Number.isFinite(margin))return 'no-pose';
    minWheelCentreClearanceM=Math.min(minWheelCentreClearanceM,margin);
    if(margin<=limits.minWheelCentreClearanceM)return 'lane-departure';
  }
  function receipt(point,raw=point){
    const issue=inspectWheels(raw?.wheels);
    wheelFailure??=issue;
    const climbM=point&&firstY!==null?point.positionM[1]-firstY:null;
    const metrics={rollbackM:round(rollbackM),launchRollbackM:round(launchRollbackM),holdS:round(holdS),
      climbM:round(climbM),gradePct:round(course.gradePct),roadRiseM:round(course.riseM),
      ...(Number.isFinite(minWheelCentreClearanceM)?{minWheelCentreClearanceM:round(minWheelCentreClearanceM)}:{}),
      ...(course.id==='hairpin'?{turnDeg:round(turn*180/Math.PI)}:{})};
    return {metrics,failure:wheelFailure??(rollbackM>limits.maxRollbackM?'rollback':undefined)};
  }
  function start(raw){
    const p=raw.positionM;
    if(p?.length!==3||!p.every(Number.isFinite)||!Number.isFinite(raw.timeS))return {failure:'no-pose'};
    observe((p[0]-origin[0])*dx+(p[2]-origin[2])*dz);
    if(lastStart!==null&&raw.timeS<lastStart)return {failure:'discontinuous'};
    if(lastStart!==null&&raw.timeS-lastStart>.18)holdSince=null;
    lastStart=raw.timeS;
    if(raw.phase==='running'&&Number.isFinite(raw.speedMps)&&raw.speedMps>=0&&raw.speedMps<.06){
      holdSince??=raw.timeS;
      holdS=raw.timeS-holdSince;
    }else{holdSince=null;holdS=0;}
    return receipt(null,raw);
  }
  function sample(point,raw){
    // Measure from the fully loaded chassis at launch, not from the
    // unloaded CAD height immediately after placement on the incline.
    if(firstY===null&&holdS<limits.holdS)return {...receipt(point,raw),failure:'no-hold'};
    firstY??=point.positionM[1];
    observe(point.stationM);
    const angle=yaw(point.rotation);
    if(previousYaw!==null)turn+=Math.atan2(Math.sin(previousYaw-angle),Math.cos(previousYaw-angle));
    previousYaw=angle;
    return receipt(point,raw);
  }
  function finish(point,raw){
    const result=receipt(point,raw);
    if(holdS<limits.holdS)result.failure??='no-hold';
    if(firstY===null||!(point.positionM[1]-firstY>=limits.minClimbM))result.failure??='insufficient-climb';
    if(course.id==='hairpin'&&Math.abs(turn*180/Math.PI-180)>course.headingToleranceDeg)result.failure??='exit-heading';
    return result;
  }
  return {start,sample,braking:receipt,finish};
}

export function mountainRoute(id,network=playgroundPreset('ground')){
  if(id!=='hairpin'&&id!=='grade-control')throw new TypeError('Unknown uphill course.');
  const geometry=survey(id,network),bend=id==='hairpin',holdS=1;
  const course={id,zoneId:bend?'hairpin':'surfaces',scale:10,...geometry,park:true,holdS,
    maxOffsetM:bend?.75:.5,finishToleranceM:1,headingToleranceDeg:bend?12:8,maxTimeS:bend?600:90,
    // On the climbing hairpin the wheel drives spend much of the bend
    // at their current limit. Use a longer curvature preview and stronger
    // heading feedback to reduce alternating corrections under load.
    ...(bend?{steering:{l:2.6,k:2000,half:2.5,ff:3.6,ahead:1.4}}:{}),
    limits:{holdS,maxRollbackM:.25,minClimbM:bend?4.3:.54,minWheelCentreClearanceM:0},
    createJudge:(prepared=prepareRoadRoute(course))=>slopeJudge(prepared)};
  return course;
}
