// Right-hand driving lanes on the original proving ground. Road stations
// measure 3-D arc length. The driver reports horizontal distance along the
// offset lane, so timing lines use its measured XZ chords, not road stations.
import {playgroundPreset} from './presets.js';
import {sampleRoadAlignment} from './road-geometry.js';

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
  return {pathM,gates,lengthM,riseM,gradePct:100*riseM/lengthM};
}

function slopeJudge(course){
  const {pathM,limits}=course;
  const [origin,second]=pathM;
  const dx=(second[0]-origin[0])/horizontal(origin,second),dz=(second[2]-origin[2])/horizontal(origin,second);
  let peak=0,rollbackM=0,first=null,previousYaw=null,turn=0,holdSince=null,holdS=0;
  function observe(station){
    peak=Math.max(peak,station);
    rollbackM=Math.max(rollbackM,peak-station);
  }
  function receipt(point){
    const climbM=point&&first?point.positionM[1]-first.positionM[1]:null;
    const metrics={rollbackM:round(rollbackM),holdS:round(holdS),climbM:round(climbM),
      gradePct:round(course.gradePct),roadRiseM:round(course.riseM),
      ...(course.id==='hairpin'?{turnDeg:round(turn*180/Math.PI)}:{})};
    return {metrics,...(rollbackM>limits.maxRollbackM?{failure:'rollback'}:{})};
  }
  function start(raw){
    const p=raw.positionM;
    observe((p[0]-origin[0])*dx+(p[2]-origin[2])*dz);
    if(raw.phase==='running'&&Number.isFinite(raw.speedMps)&&raw.speedMps<.06){
      holdSince??=raw.timeS;
      holdS=raw.timeS-holdSince;
    }else{holdSince=null;holdS=0;}
    return receipt();
  }
  function sample(point){
    first??=point;
    observe(point.stationM);
    const angle=yaw(point.rotation);
    if(previousYaw!==null)turn+=Math.atan2(Math.sin(previousYaw-angle),Math.cos(previousYaw-angle));
    previousYaw=angle;
    return receipt(point);
  }
  function finish(point){
    const result=sample(point);
    if(holdS<limits.holdS)result.failure??='no-hold';
    if(!(point.positionM[1]-first.positionM[1]>=limits.minClimbM))result.failure??='insufficient-climb';
    if(course.id==='hairpin'&&Math.abs(turn*180/Math.PI-180)>course.headingToleranceDeg)result.failure??='exit-heading';
    return result;
  }
  return {start,sample,finish};
}

export function mountainRoute(id,network=playgroundPreset('ground')){
  if(id!=='hairpin'&&id!=='grade-control')return null;
  const geometry=survey(id,network),bend=id==='hairpin',holdS=1;
  const course={id,scale:10,...geometry,park:true,holdS,
    maxOffsetM:bend?.75:.5,finishToleranceM:1,headingToleranceDeg:bend?12:8,maxTimeS:bend?600:90,
    limits:{holdS,maxRollbackM:.25,minClimbM:bend?4.3:.54},
    createJudge:()=>slopeJudge(course)};
  return course;
}
