import {playgroundPreset} from './presets.js';
import {sampleRoadAlignment} from './road-geometry.js';

const scale=10,deg=180/Math.PI;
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
    const d2=side*side+Math.max(0,-along,along-lengthM)**2;
    if(d2>=best)continue;
    best=d2;offsetM=side;
    stationM=part.stationM+Math.min(lengthM,Math.max(0,along));
  }
  return {stationM,offsetM};
}

function bends(network,spawn){
  const road=network.roads.find(item=>item.id==='s-bends-road');
  const centre=segments(road.pointsM),start=nearest(centre,spawn).stationM;
  // Stop before the shared junction, after the third bend has fully unwound.
  const end=road.lengthM-12;
  const lane=at=>sampleRoadAlignment(road,at,(road.medianWidthM+road.laneWidthM)/2).positionM;
  const pathM=[spawn,...centre.filter(p=>p.stationM>start&&p.stationM<end).map(p=>lane(p.stationM)),lane(end)];
  const turns=[];
  for(let i=1;i<centre.length;i++){
    const turn=wrap(centre[i].yaw-centre[i-1].yaw);
    if(Math.abs(turn)<1e-6)continue;
    if(turns.at(-1)?.direction!==Math.sign(turn))turns.push({direction:Math.sign(turn)});
    // Last vertex of a continuous run of the same signed curvature.
    Object.assign(turns.at(-1),{at:centre[i].stationM,yaw:centre[i].yaw});
  }
  const track=segments(pathM);
  const gates=turns.map(({at},i)=>({id:['right-bend','left-bend','final-right'][i],
    stationM:nearest(track,lane(at)).stationM}));
  const paint=name=>network.objects.find(o=>o.roadId===road.id&&o.marking===name);
  const left=paint('opposing-right'),right=paint('right-edge');
  return {pathM,gates,turns,centre,lo:left.offsetM+left.widthM/2,hi:right.offsetM-right.widthM/2};
}

function laneChange(network,spawn){
  const fixture=network.testFixtures.moose;
  const pathM=[spawn,...fixture.pathM.map(p=>p.slice())],centre=segments(pathM);
  const gates=['entry','avoid','hold','return'].map((id,i)=>({id,stationM:centre[[1,3,4,5][i]].stationM}));
  const cones=network.objects.filter(o=>o.solid&&o.cone&&o.testFixtureId==='double-lane-change');
  const half=fixture.corridorWidthM/2;
  return {pathM,gates,centre,lo:-half,hi:half,cones,shiftM:fixture.lateralOffsetM};
}

// Nominal outer tyre width (not the narrow contact band) and the furthest
// front gripper / rear chassis edges from the V6 plant, relative to chassis.
const halfWidth=(.101477+.05334/2)*scale,front=.204*scale,rear=.173*scale;
function clearance(course,pos,yaw){
  const c=Math.cos(yaw),s=Math.sin(yaw);
  let lane=Infinity,cone=Infinity;
  for(const side of [-halfWidth,halfWidth])for(const along of [-rear,front]){
    const p=[pos[0]+c*side-s*along,0,pos[2]-s*side-c*along];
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

function createJudge(course){
  const {gates,turns,shiftM}=course;
  const metrics={minLaneClearanceM:Infinity,maxYawRateDegS:0,...(turns?
    {peakLeftDeg:0,peakRightDeg:0}:{minConeClearanceM:Infinity,maxShiftM:0,returnErrorM:null})};
  let prior,initialYaw,next=0,failure;
  const result=()=>({failure,metrics:{...metrics}});
  function sample({positionM,rotation,stationM,timeS}){
    if(failure)return result();
    const [a,b,c,d]=rotation;
    const yaw=Math.atan2(2*(a*c+b*d),1-2*(a*a+b*b));
    initialYaw??=yaw;
    const angle=wrap(yaw-initialYaw)*deg,shift=course.pathM[0][0]-positionM[0];
    if(turns){
      metrics.peakLeftDeg=Math.max(metrics.peakLeftDeg,angle);
      metrics.peakRightDeg=Math.max(metrics.peakRightDeg,-angle);
    }else{
      metrics.maxShiftM=Math.max(metrics.maxShiftM,shift);
      if(stationM>=gates.at(-1).stationM)metrics.returnErrorM=Math.abs(shift);
    }
    // Check the swept box between observations, including during braking.
    // Only actual poses can satisfy a gate.
    const delta=prior?wrap(yaw-prior.yaw):0;
    const steps=prior?Math.max(1,Math.ceil((distance(positionM,prior.pos)+2.5*Math.abs(delta))/.1)):1;
    if(prior&&timeS>prior.timeS){
      metrics.maxYawRateDegS=Math.max(metrics.maxYawRateDegS,Math.abs(delta)*deg/(timeS-prior.timeS));
    }
    for(let i=1;i<=steps;i++){
      const t=i/steps;
      const p=i===steps?positionM:prior.pos.map((v,j)=>v+(positionM[j]-v)*t);
      const {lane,cone}=clearance(course,p,yaw-delta*(1-t));
      metrics.minLaneClearanceM=Math.min(metrics.minLaneClearanceM,lane);
      if(!turns)metrics.minConeClearanceM=Math.min(metrics.minConeClearanceM,cone);
      if(cone<=0)failure='cone-contact';
      if(lane<=0)failure??='lane-departure';
    }
    if(!failure&&next<gates.length&&stationM>=gates[next].stationM){
      if(turns){
        if(Math.abs(wrap(yaw-turns[next].yaw))*deg>12)failure='missed-turn';
      }else if(Math.abs(shift-(next===1||next===2?shiftM:0))>.45)failure='missed-lane-change';
      if(!failure)next++;
    }
    prior={pos:positionM.slice(),timeS,yaw};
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
  const zoneId=isBend?'s-bends':'moose';
  const spawn=network.zones.find(zone=>zone.id===zoneId).spawn.positionM.slice();
  const course=isBend?bends(network,spawn):laneChange(network,spawn);
  return {id,zoneId,scale,pathM:course.pathM,gates:course.gates,maxOffsetM:.45,
    finishToleranceM:1,headingToleranceDeg:8,maxTimeS:isBend?350:210,createJudge:()=>createJudge(course)};
}
