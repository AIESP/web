import {isTrafficStop} from '../examples/stackoma-v6/road-run-ids.js';
// Geometry is in course metres. Station and travelled distance are horizontal,
// as in the guided trial's horizontalDistanceM. The plant drives the vehicle.
const finite=Number.isFinite;
const vector=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(finite);
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const yaw=(a,b)=>Math.atan2(a[0]-b[0],a[2]-b[2]);
const positive=value=>finite(value)&&value>0;
const invalid=()=>{throw new TypeError('Invalid road test path or acceptance criteria.');};

export function prepareRoadRoute(route){
  const {pathM,gates,scale,maxOffsetM,maxTimeS,headingToleranceDeg,finishToleranceM}=route;
  const trafficStop=isTrafficStop(route.id)||route.trafficStop===true;
  if(!Array.isArray(pathM)||pathM.length<2||!pathM.every(point=>vector(point,3))||
      ![scale,maxOffsetM,maxTimeS,headingToleranceDeg].every(positive)||
      !(trafficStop?typeof route.createJudge==='function':positive(finishToleranceM)))invalid();
  const segments=[];
  let lengthM=0,turnRad=0;
  for(let i=1;i<pathM.length;i++){
    const a=pathM[i-1],b=pathM[i],length=distance(a,b);
    if(!(length>1e-7))invalid();
    const forward=b.map((n,k)=>(n-a[k])/length),angle=yaw(a,b);
    if(segments.length)turnRad+=Math.abs(wrap(angle-segments.at(-1).angle));
    segments.push({a,length,forward,at:lengthM,angle});
    lengthM+=length;
  }
  if(!Array.isArray(gates)||!gates.length||new Set(gates.map(g=>g.id)).size!==gates.length||
    !gates.every((g,i)=>g.id&&finite(g.stationM)&&g.stationM>(gates[i-1]?.stationM??0)&&g.stationM<=lengthM))invalid();

  // Extrapolate along the first and last tangents to retain signed rollback
  // and overshoot. Never extrapolate an interior segment into another lane.
  function at(stationM){
    let lo=0,hi=segments.length;
    while(lo+1<hi){
      const mid=(lo+hi)>>1;
      if(segments[mid].at<=stationM)lo=mid;else hi=mid;
    }
    const segment=segments[lo];
    return segment.a.map((n,i)=>n+(stationM-segment.at)*segment.forward[i]);
  }
  const tangent=s=>yaw(at(s-.48),at(s+.48));
  function project(positionM){
    let best=Infinity,nearest,along;
    for(const segment of segments){
      const {a,length,forward}=segment;
      const dx=positionM[0]-a[0],dz=positionM[2]-a[2];
      const d=clamp(dx*forward[0]+dz*forward[2],0,length);
      const error=(dx-forward[0]*d)**2+(dz-forward[2]*d)**2;
      if(error<best){best=error;nearest=segment;along=d;}
    }
    const {a,forward}=nearest;
    const dx=positionM[0]-a[0],dz=positionM[2]-a[2];
    if(nearest===segments[0]&&along===0||nearest===segments.at(-1)&&along===nearest.length){
      along=dx*forward[0]+dz*forward[2];
    }
    const stationM=nearest.at+along;
    // Positive to the driver's right. At a vertex use the true horizontal
    // distance, including any component along the nearest finite segment.
    const side=dz*forward[0]-dx*forward[2];
    const offsetM=Math.sign(side||1)*Math.hypot(dx-forward[0]*along,dz-forward[2]*along);
    return {stationM,offsetM,tangent:tangent(stationM),roadY:a[1]+along*forward[1]};
  }
  return {...route,lengthM,turnRad,trafficStop,at,tangent,project};
}

// The head accepts only yaw rate (mrad/s), with forward speed fixed at
// 140 mm/s. Centre a short arc estimate ahead of the measured station to
// anticipate actuator lag, including changes of curvature on an S-bend.
export function roadSteering({stationM,headingError,offsetM},route){
  const {ahead=.28,half=.7,k=850,ff=1,l=1.9}=route.steering??{};
  const preview=stationM+ahead;
  const curvature=wrap(route.tangent(preview+half)-route.tangent(preview-half))/(2*half);
  const correction=wrap(headingError+Math.atan2(offsetM,l));
  return Math.round(clamp(ff*140*route.scale*curvature+k*correction,-600,600));
}

export function createRoadMonitor(route){
  const {pathM,lengthM,scale,maxOffsetM,maxTimeS,headingToleranceDeg,trafficStop}=route;
  const judge=route.createJudge?.(route),points=[],gates=[];
  let first,last,distanceM=0,farthest=0,maxErrorM=0,crossed=false,failure=null;
  const metrics={};
  function assess(verdict){
    if(verdict?.failure)failure??=verdict.failure;
    if(verdict?.metrics)Object.assign(metrics,verdict.metrics);
    return verdict?.brake===true;
  }
  function read(){
    return {samples:points.length,checkpoints:gates.length,gates:gates.map(g=>({...g})),crossed,failure,
      progress:crossed?1:clamp((last?.stationM??0)/lengthM,0,.999),elapsedS:last?.elapsedS??0,
      distanceM,maxErrorM,stationM:last?.stationM??0,offsetM:last?.offsetM??null,
      headingError:last?.headingError??null,speedMps:last?.speedMps??null,
      fromStartM:last?.fromStartM??null,fromFinishM:last?.fromFinishM??null,metrics:{...metrics}};
  }
  function sample(raw){
    const {timeS,positionM,rotation,speedMps}=raw;
    if(!finite(timeS)||!vector(positionM,3)||!vector(rotation,4)||Math.abs(Math.hypot(...rotation)-1)>.01||
        !finite(speedMps)||speedMps<0){
      failure??='no-pose';return read();
    }
    const [x,y,z,w]=rotation;
    const heading=Math.atan2(2*(x*z+y*w),1-2*(x*x+y*y));
    const {stationM,offsetM,tangent,roadY}=route.project(positionM);
    const headingError=wrap(tangent-heading),heightM=positionM[1]-roadY;
    const fromStartM=distance(positionM,pathM[0]),fromFinishM=distance(positionM,pathM.at(-1));
    // Check the chassis height above this part of the road, including raised
    // and sloped decks. Its authored anchor is 34.11 mm above level ground.
    if(heightM<0||heightM>.075*scale||1-2*(x*x+z*z)<.85)failure??='off-road';
    if(!first){
      if(fromStartM>.45||Math.abs(headingError)>.3)failure??='wrong-start';
    }else{
      const dt=timeS-last.timeS,step=distance(positionM,last.positionM);
      if(dt===0&&step<1e-5&&Math.abs(positionM[1]-last.positionM[1])<1e-5&&
          Math.abs(wrap(heading-last.heading))<1e-5)return read();
      if(dt<=0||dt>1.8||step>.30*scale*dt+.08||Math.abs(stationM-last.stationM)>step*1.21+.08){
        failure??='discontinuous';return read();
      }
      distanceM+=step;
      if(Math.abs(heightM-first.heightM)>.045*scale)failure??='off-road';
      if(stationM<farthest-.5)failure??='wrong-way';
    }
    const elapsedS=first?timeS-first.timeS:0;
    last={timeS,elapsedS,stationM,offsetM,heading,headingError,heightM,speedMps,
      positionM:[...positionM],rotation:[...rotation],distanceM,fromStartM,fromFinishM};
    first??=last;
    points.push({timeS,x:positionM[0],y:positionM[1],z:positionM[2],stationM,offsetM,headingError,speedMps});
    maxErrorM=Math.max(maxErrorM,Math.abs(offsetM));
    farthest=Math.max(farthest,stationM);
    if(Math.abs(headingError)>Math.PI/2)failure??='wrong-way';
    if(maxErrorM>maxOffsetM)failure??='off-course';
    if(!crossed&&elapsedS>maxTimeS)failure??='timeout';
    const brake=assess(judge?.sample?.(last,raw));
    const gate=route.gates[gates.length];
    if(!failure&&gate&&stationM>=gate.stationM){
      // A sample cannot stand in for two separate observed passages.
      if(stationM>=route.gates[gates.length+1]?.stationM)failure='discontinuous';
      else gates.push({id:gate.id,elapsedS,stationM,offsetM,speedMps});
    }
    if(!failure&&!crossed){
      if(trafficStop&&stationM>=lengthM)failure='brake-missed';
      else if(trafficStop?brake:stationM>=lengthM){
        // Allow the shortest path on the inside of each curve. The measured
        // distance excludes the initial start tolerance and any teleport.
        const minimum=(trafficStop?stationM:lengthM)-route.turnRad*maxOffsetM-.45;
        if(gates.length!==route.gates.length||distanceM<minimum)failure='finish-missed';
        else crossed=true;
      }
    }
    if(crossed&&Math.abs(headingError)*180/Math.PI>headingToleranceDeg)failure??='exit-heading';
    return read();
  }
  function start(raw){assess(judge?.start?.(raw));return read();}
  function braking(raw){sample(raw);if(last)assess(judge?.braking?.(last,raw));return read();}
  function finish(raw){sample(raw);if(last)assess(judge?.finish?.(last,raw));return read();}
  return {sample,read,start,braking,finish,trace:()=>points.map(point=>({...point}))};
}

// A PARK acknowledgement holds each axle at an angle. After STOP has been
// confirmed on the next level start, measure all four steering angles in the
// chassis frame. Wheel spin about the local X axis does not change this axis.
export function maxSteeringAngleDeg({rotation,wheels}){
  const valid=q=>vector(q,4)&&Math.abs(Math.hypot(...q)-1)<=.01;
  if(!valid(rotation)||!Array.isArray(wheels)||wheels.length!==4)return null;
  const [x,y,z,w]=rotation;
  const heading=Math.atan2(2*(x*z+y*w),1-2*(x*x+y*y));
  let max=0;
  for(const id of ['wheel-rf','wheel-lf','wheel-lr','wheel-rr']){
    const q=wheels.find(wheel=>wheel?.id===id)?.rotation;
    if(!valid(q))return null;
    const [a,b,c,d]=q;
    const axleYaw=Math.atan2(2*(b*d-a*c),1-2*(b*b+c*c));
    max=Math.max(max,Math.abs(wrap(axleYaw-heading)));
  }
  return max*180/Math.PI;
}
