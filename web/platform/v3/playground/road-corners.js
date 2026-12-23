import {roadScales} from '../examples/stackoma-v6/road-run-ids.js';
import {playgroundPreset} from './presets.js';
import {footprint,footprintCorners,sweepFootprint} from './road-envelope.js';
import {sampleRoadAlignment} from './road-geometry.js';

const deg=180/Math.PI,maxOffsetM=.45,turnToleranceDeg=12;
const round=value=>Number.isFinite(value)?Number(value.toFixed(4)):null;
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);

// Coordinates in the existing, Y-up course. The driver follows the RIGHT
// lane, so gate distances must include the changes of radius in each turn.
function segments(pathM){
  const parts=[];
  let stationM=0;
  for(let i=1;i<pathM.length;i++){
    const a=pathM[i-1],b=pathM[i],lengthM=distance(a,b);
    const x=(b[0]-a[0])/lengthM,z=(b[2]-a[2])/lengthM;
    parts.push({a,x,z,lengthM,stationM,yaw:Math.atan2(-x,-z)});
    stationM+=lengthM;
  }
  return parts;
}

function nearest(parts,positionM){
  let best=Infinity,stationM,offsetM;
  for(const part of parts){
    const {a,x,z,lengthM}=part;
    const dx=positionM[0]-a[0],dz=positionM[2]-a[2];
    const along=dx*x+dz*z,side=dz*x-dx*z;
    const over=Math.max(0,part===parts[0]?0:-along,part===parts.at(-1)?0:along-lengthM);
    const d2=side*side+over*over;
    if(d2>=best)continue;
    best=d2;offsetM=Math.sign(side||1)*Math.sqrt(d2);
    stationM=part.stationM+Math.min(lengthM,Math.max(0,along));
  }
  return {stationM,offsetM};
}

function bends(network,spawn){
  const road=network.roads.find(item=>item.id==='s-bends-road');
  const centre=segments(road.pointsM),start=nearest(centre,spawn).stationM;
  // Stop before the shared junction, after the third bend has fully unwound.
  const end=road.lengthM-12;
  // The double yellow marking extends farther into the lane than the
  // outside stripe. Centre the moving target between the two inside edges.
  const paint=name=>network.objects.find(o=>o.roadId===road.id&&o.marking===name);
  const left=paint('opposing-right'),right=paint('right-edge');
  const lo=left.offsetM+left.widthM/2,hi=right.offsetM-right.widthM/2;
  const lane=at=>sampleRoadAlignment(road,at,(lo+hi)/2).positionM;
  const pathM=[spawn,...centre.filter(p=>p.stationM>start&&p.stationM<end).map(p=>lane(p.stationM)),lane(end)];
  const turns=[];
  for(let i=1;i<centre.length;i++){
    const turn=wrap(centre[i].yaw-centre[i-1].yaw);
    if(Math.abs(turn)<1e-6)continue;
    if(turns.at(-1)?.direction!==Math.sign(turn))turns.push({direction:Math.sign(turn)});
    // Last vertex of a continuous run of the same signed curvature.
    Object.assign(turns.at(-1),{at:centre[i].stationM,yaw:centre[i].yaw});
  }
  if(turns.map(t=>t.direction).join(',')!=='-1,1,-1')throw new TypeError('Expected three opposing S-bend turns.');
  const track=segments(pathM);
  const gates=turns.map(({at},i)=>({id:['right-bend','left-bend','final-right'][i],
    stationM:nearest(track,lane(at)).stationM}));
  return {pathM,gates,turns,centre,lo,hi};
}

function laneChange(network,spawn){
  const fixture=network.testFixtures.moose;
  const pathM=[spawn,...fixture.pathM.map(p=>p.slice())],centre=segments(pathM);
  const gates=['entry','avoid','hold','return'].map((id,i)=>({id,stationM:centre[[1,3,4,5][i]].stationM}));
  const cones=network.objects.filter(o=>o.solid&&o.cone&&o.testFixtureId==='double-lane-change');
  if(!cones.length)throw new TypeError('Missing lane-change cones.');
  const half=fixture.corridorWidthM/2;
  return {pathM,gates,centre,lo:-half,hi:half,cones,shiftM:fixture.lateralOffsetM};
}

function clearance(course,box){
  const {pos,yaw,halfWidth,front,rear}=box;
  const c=Math.cos(yaw),s=Math.sin(yaw);
  let lane=Infinity,cone=Infinity;
  for(const p of footprintCorners(box)){
    const {offsetM}=nearest(course.centre,p);
    lane=Math.min(lane,offsetM-course.lo,course.hi-offsetM);
  }
  for(const {positionM,radiusM} of course.cones??[]){
    const dx=positionM[0]-pos[0],dz=positionM[2]-pos[2];
    const side=c*dx-s*dz,along=-s*dx-c*dz;
    cone=Math.min(cone,Math.hypot(Math.max(0,Math.abs(side)-halfWidth),Math.max(0,along-front,-rear-along))-radiusM);
  }
  return {lane,cone};
}

function createJudge(course,scale){
  const {gates,turns,shiftM}=course;
  const metrics={minLaneClearanceM:Infinity,maxYawRateDegS:0,...(turns?
    {peakLeftDeg:0,peakRightDeg:0}:{minConeClearanceM:Infinity,maxShiftM:0,returnErrorM:null})};
  let prior,initialYaw,next=0,failure;
  function result(){
    const values=Object.fromEntries(Object.entries(metrics).map(([key,value])=>[key,round(value)]));
    if(prior)values.envelope='wheel-poses';
    return {failure,metrics:values};
  }
  function sample({positionM,rotation,stationM,timeS},raw){
    if(failure)return result();
    const [a,b,c,d]=rotation;
    const yaw=Math.atan2(2*(a*c+b*d),1-2*(a*a+b*b));
    const boxes=footprint(positionM,yaw,raw?.wheels,scale);
    if(!boxes){failure='no-pose';return result();}
    initialYaw??=yaw;
    const angle=wrap(yaw-initialYaw)*deg,shift=course.pathM[0][0]-positionM[0];
    if(turns){
      metrics.peakLeftDeg=Math.max(metrics.peakLeftDeg,angle);
      metrics.peakRightDeg=Math.max(metrics.peakRightDeg,-angle);
    }else{
      metrics.maxShiftM=Math.max(metrics.maxShiftM,shift);
      if(stationM>=gates.at(-1).stationM)metrics.returnErrorM=Math.abs(shift);
    }
    if(prior&&timeS>prior.timeS){
      const delta=wrap(yaw-prior.yaw);
      metrics.maxYawRateDegS=Math.max(metrics.maxYawRateDegS,Math.abs(delta)*deg/(timeS-prior.timeS));
    }
    const interrupted=sweepFootprint(prior?.boxes,boxes,pose=>{
      const {lane,cone}=clearance(course,pose);
      metrics.minLaneClearanceM=Math.min(metrics.minLaneClearanceM,lane);
      if(!turns)metrics.minConeClearanceM=Math.min(metrics.minConeClearanceM,cone);
      if(cone<=0)failure='cone-contact';
      if(lane<=0)failure??='lane-departure';
    });
    if(interrupted){failure=interrupted;return result();}
    if(!failure&&next<gates.length&&stationM>=gates[next].stationM){
      if(turns){
        if(Math.abs(wrap(yaw-turns[next].yaw))*deg>turnToleranceDeg)failure='missed-turn';
      }else if(Math.abs(shift-(next===1||next===2?shiftM:0))>maxOffsetM)failure='missed-lane-change';
      if(!failure)next++;
    }
    prior={boxes,timeS,yaw};
    return result();
  }
  function finish(){
    if(next!==gates.length)failure??=turns?'missed-turn':'missed-lane-change';
    return result();
  }
  return {sample,finish};
}

export function cornerRoute(id,network=playgroundPreset('ground')){
  const isBend=id==='s-bend';
  if(!isBend&&id!=='double-lane-change')throw new TypeError('Unknown cornering course.');
  // The 9× preset leaves space for turning tyre envelopes inside the
  // original painted lane and the 3.5 m cone corridor.
  const zoneId=isBend?'s-bends':'moose',scale=roadScales[id];
  const spawn=network.zones.find(zone=>zone.id===zoneId).spawn.positionM.slice();
  const course=isBend?bends(network,spawn):laneChange(network,spawn);
  const limits={minLaneClearanceM:0,...(isBend?{turnToleranceDeg}:
    {minConeClearanceM:0,minShiftM:course.shiftM-maxOffsetM,maxReturnErrorM:maxOffsetM})};
  // Feed the next bend through the shared bounded UART steering controller.
  const steering=isBend?{ahead:1.8,half:2.5,k:1900,ff:1.8,l:1.4}:{ahead:1.35,half:2.6,k:1650,ff:1.1,l:1.6};
  return {id,zoneId,scale,pathM:course.pathM,gates:course.gates,maxOffsetM,limits,steering,
    finishToleranceM:1,headingToleranceDeg:8,maxTimeS:isBend?350:210,createJudge:()=>createJudge(course,scale)};
}
