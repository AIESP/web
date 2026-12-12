// Metres in the playground, +Y up. The start lies east of the centre.
// A vehicle looking down -Z drives counterclockwise as seen from above.
export const circleCourse=Object.freeze({
  id:'circle-lap',zoneId:'handling-pad',x:-57,z:50,radiusM:5.5,halfWidthM:2.5,
  maxOffsetM:1.15,finishToleranceM:.8,scale:10,
});
const tau=Math.PI*2;
const wrap=angle=>Math.atan2(Math.sin(angle),Math.cos(angle));
const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));

export function coursePoint(angle,radius=circleCourse.radiusM,height=0){
  return [circleCourse.x+radius*Math.cos(angle),height,circleCourse.z-radius*Math.sin(angle)];
}

export function padMarkings(){
  const parts=[];
  const paint=(sizeM,positionM,yaw,color='#eceee8')=>parts.push({
    id:'handling-pad-line-'+parts.length,shape:'box',role:'paint',sizeM,positionM,
    rotationRad:[0,yaw,0],color,solid:false,
  });
  const {radiusM,halfWidthM}=circleCourse;
  for(const radius of [radiusM-halfWidthM,radiusM+halfWidthM,radiusM]){
    const dashed=radius===radiusM,steps=192;
    for(let i=0;i<steps;i++){
      if(dashed&&i%8>=4)continue;
      const angle=tau*(i+.5)/steps;
      paint([dashed?.09:.13,.009,2*radius*Math.tan(Math.PI/steps)+.004],
        coursePoint(angle,radius,.007),angle,dashed?'#efc35c':'#eeeeea');
    }
  }
  // Four chevrons in the gaps between dashes point along the driving direction.
  for(let i=0;i<4;i++){
    const angle=tau*(i*48+22)/192;
    for(const side of [-1,1])
      paint([.13,.009,.65],coursePoint(angle,radiusM+side*.22,.014),angle+side*.77);
  }
  // A chequered timing line and three short transverse checkpoint markings.
  for(let row=0;row<2;row++)for(let col=0;col<16;col++){
    const p=coursePoint(0,radiusM+(col-7.5)*.3,.016);
    p[2]+=(row-.5)*.3;
    paint([.3,.008,.3],p,0,(col+row)%2?'#272c2e':'#fafaf5');
  }
  for(let i=1;i<4;i++)for(const side of [-1,1]){
    const angle=i*Math.PI/2;
    paint([.9,.009,.19],coursePoint(angle,radiusM+side*2,.014),angle);
  }
  // Gate numbers on the inside apron, legible from the overview camera.
  for(let gate=1;gate<=3;gate++){
    const [x,,z]=coursePoint(gate*Math.PI/2,1.91);
    const mark=(dx,dz,w,h)=>paint([w,.009,h],[x+dx,.014,z+dz],0);
    if(gate===1)mark(0,0,.19,1.05);
    else{
      for(const dz of [-.45,0,.45])mark(0,dz,.73,.15);
      mark(.285,-.225,.16,.3);
      mark(gate===2?-.285:.285,.225,.16,.3);
    }
  }
  return parts;
}

// Read positions, not wheel commands, elapsed time or camera motion. A reset,
// skipped quadrant, change of direction or off-course sample cannot count.
export function createLapMonitor(course=circleCourse){
  const {x,z,radiusM,maxOffsetM,finishToleranceM}=course;
  let first,last,angle=0,farthest=0,checkpoint=0,distanceM=0,maxErrorM=0,samples=0;
  let failure=null,crossed=false;
  const points=[];
  function read(){
    const point=last;
    return {
      samples,progress:crossed?1:clamp((angle-(first?.phase??0))/tau,0,.999),checkpoints:checkpoint,crossed,failure,
      elapsedS:first&&last?last.timeS-first.timeS:0,distanceM,maxErrorM,
      offsetM:point?.offsetM??null,headingError:point?.headingError??null,
      speedMps:point?.speedMps??null,positionM:point?.positionM??null,
      fromStartM:point?.fromStartM??null,
    };
  }
  function sample({timeS,positionM,rotation,speedMps}){
    if(failure)return read();
    if(!Number.isFinite(timeS)||positionM?.length!==3||!positionM.every(Number.isFinite)||
        rotation?.length!==4||!rotation.every(Number.isFinite)||Math.abs(Math.hypot(...rotation)-1)>.01){
      failure='no-pose';return read();
    }
    const [a,b,c,d]=rotation;
    const dx=positionM[0]-x,dz=z-positionM[2];
    const phase=Math.atan2(dz,dx);
    const offsetM=Math.hypot(dx,dz)-radiusM;
    const fromStartM=Math.hypot(dx-radiusM,dz);
    const heading=Math.atan2(2*(a*c+b*d),1-2*(a*a+b*b));
    const point={timeS,positionM:[...positionM],phase,offsetM,fromStartM,
      speedMps:Number.isFinite(speedMps)?Math.abs(speedMps):null,headingError:wrap(phase-heading)};
    if(!first){
      if(fromStartM>.45||Math.abs(heading)>.30)failure='wrong-start';
      first=point;
      angle=phase;
    }else{
      const dt=timeS-last.timeS;
      const step=Math.hypot(positionM[0]-last.positionM[0],positionM[2]-last.positionM[2]);
      if(dt===0&&step<.00001)return read();
      if(dt<=0||dt>1.8||step>3*dt+.08){failure='discontinuous';return read();}
      const delta=wrap(phase-last.phase);
      if(point.speedMps===null)point.speedMps=step/dt;
      angle+=delta;distanceM+=step;
      farthest=Math.max(farthest,angle);
      if(angle<-.12||angle<farthest-.15)failure='wrong-way';
    }
    samples++;
    last=point;
    maxErrorM=Math.max(maxErrorM,Math.abs(offsetM));
    if(maxErrorM>maxOffsetM)failure='off-course';
    if(!crossed&&timeS-first.timeS>70)failure='timeout';
    if(!failure&&checkpoint<3&&angle>=(checkpoint+1)*Math.PI/2)checkpoint++;
    if(!failure&&!crossed&&checkpoint===3&&angle>=tau+Math.max(0,first.phase)&&distanceM>=tau*(radiusM-maxOffsetM)&&fromStartM<=finishToleranceM){
      checkpoint=4;crossed=true;
    }
    if(!points.length||timeS-points.at(-1).timeS>=.15||crossed&&points.at(-1).timeS!==timeS)
      points.push({timeS,x:positionM[0],z:positionM[2],speedMps:point.speedMps});
    if(points.length>640)points.splice(1,1);
    return read();
  }
  return {sample,read,trace:()=>points.map(point=>({...point}))};
}

// Low-speed steering from the measured tangent and cross-track error.
// Only a signed yaw-rate command leaves this function, never a body pose.
export function circleSteering(sample,{speedMmS=140,scale=circleCourse.scale,maxYaw=600}={}){
  const feedForward=speedMmS*scale/circleCourse.radiusM;
  const correction=wrap(sample.headingError+Math.atan2(sample.offsetM,1.9));
  return Math.round(clamp(feedForward+850*correction,-maxYaw,maxYaw));
}
