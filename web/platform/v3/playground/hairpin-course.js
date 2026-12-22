// Flat handling pad west of the circular course. Coordinates in metres,
// +Y up. The first straight points west, the return straight points east.
const x=-94,z=45,radiusM=5.25,laneWidthM=4.5;
const approachM=16,exitM=16,arcM=Math.PI*radiusM,lengthM=approachM+arcM+exitM;
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(n,hi));
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));

export const hairpinCourse=Object.freeze({
  id:'hairpin-turn',zoneId:'hairpin-pad',scale:10,x,z,laneWidthM,radiusM,
  approachM,arcM,exitM,lengthM,maxOffsetM:.75,finishToleranceM:1,headingToleranceDeg:12,maxTimeS:110,
  gatesM:Object.freeze([approachM,approachM+arcM/2,approachM+arcM]),
});

// Used for the road paint, observer map and comparison, never to position
// the moving vehicle. Positive side is to the right of the driver.
export function hairpinPoint(stationM,side=0,height=0){
  const d=stationM-approachM,r=radiusM-side;
  if(d<0)return [x-d,height,z+r];
  if(d>arcM)return [x+d-arcM,height,z-r];
  const a=d/radiusM;
  return [x-r*Math.sin(a),height,z+r*Math.cos(a)];
}
export function hairpinPath(steps=64){
  return [hairpinPoint(0),...Array.from({length:steps+1},(_,i)=>hairpinPoint(approachM+arcM*i/steps)),
    hairpinPoint(lengthM)];
}
// A continuous 180-degree ribbon and independent timing lines. Side
// stripes are clipped to the same angular stations as the centre stripe.
export function hairpinMarkings(){
  const parts=[];
  const paint=(w,h,point,yaw,color='#f1f1ed')=>parts.push({
    id:'hairpin-mark-'+parts.length,shape:'box',role:'paint',sizeM:[w,.009,h],
    positionM:point,rotationRad:[0,yaw,0],color,solid:false,
  });
  const half=laneWidthM/2,segments=96;
  for(const side of [-half,0,half]){
    const stripe=(s,len,yaw)=>paint(side ? .13 : .085,len,hairpinPoint(s,side,.006),yaw,side?'#eeeeea':'#f5c454');
    for(const [at,length] of [[0,approachM],[approachM+arcM,exitM]]){
      if(side)stripe(at+length/2,length,Math.PI/2);
      else for(let i=0;i<length;i+=2)stripe(at+i+.5,1,Math.PI/2);
    }
    for(let i=0;i<segments;i++){
      if(!side&&i%12>=6)continue;
      const a=Math.PI*(i+.5)/segments;
      stripe(approachM+radiusM*a,2*(radiusM-side)*Math.tan(Math.PI/(2*segments))+.004,Math.PI/2-a);
    }
  }
  // A green launch bar, directional arrows, three paired gate marks and a
  // chequered finish. Training paint is not collidable road geometry.
  paint(.32,laneWidthM,hairpinPoint(0,0,.014),0,'#6bd0a7');
  for(const s of [6,12,lengthM-12,lengthM-6]){
    const yaw=s<approachM?Math.PI/2:-Math.PI/2;
    for(const side of [-1,1])paint(.13,.9,hairpinPoint(s,side*.26,.014),yaw+side*.67);
  }
  for(const [i,s] of hairpinCourse.gatesM.entries()){
    for(const side of [-1,1]){
      paint(.85,.21,hairpinPoint(s,side*(half-.43),.016),Math.PI/2-i*Math.PI/2,'#f9edb4');
    }
  }
  for(let row=0;row<2;row++)for(let col=0;col<14;col++){
    const step=laneWidthM/14;
    paint(step,step,hairpinPoint(lengthM+(row-.5)*step,(col-6.5)*step,.016),0,(row+col)%2?'#20282a':'#f7faf9');
  }
  return parts;
}

export function hairpinProjection(positionM){
  const dx=positionM[0]-x,dz=positionM[2]-z;
  // The entry and exit are parallel. Select by side of the arc, not by
  // distance from the start (which decreases again after the apex).
  const a=dx>0?(dz>=0?0:Math.PI):Math.atan2(Math.max(0,-dx),dz);
  const stationM=approachM+(dx>0?(dz>=0?-dx:arcM+dx):a*radiusM);
  const offsetM=radiusM-(dx>0?Math.abs(dz):Math.hypot(dx,dz)); // positive to the right
  return {stationM,offsetM,tangent:Math.PI/2-a};
}

export function createHairpinMonitor(){
  const {maxOffsetM,gatesM,maxTimeS,headingToleranceDeg}=hairpinCourse;
  const start=hairpinPoint(0),finish=hairpinPoint(lengthM),points=[],gates=[];
  let first,last,farthest=0,distanceM=0,maxErrorM=0,samples=0,crossed=false,failure=null;
  function read(){
    return {samples,checkpoints:gates.length,gates:gates.map(item=>({...item})),crossed,failure,progress:crossed?1:clamp((last?.stationM??0)/lengthM,0,.999),
      elapsedS:last?last.timeS-first.timeS:0,distanceM,maxErrorM,stationM:last?.stationM??0,
      offsetM:last?.offsetM??null,headingError:last?.headingError??null,
      speedMps:last?.speedMps??null,positionM:last?.positionM??null,
      fromStartM:last?.fromStartM??null,fromFinishM:last?.fromFinishM??null};
  }
  function sample({timeS,positionM,rotation,speedMps}){
    if(failure)return read();
    if(!Number.isFinite(timeS)||positionM?.length!==3||!positionM.every(Number.isFinite)||
      rotation?.length!==4||!rotation.every(Number.isFinite)||Math.abs(Math.hypot(...rotation)-1)>.01){
      failure='no-pose';return read();
    }
    const [a,b,c,d]=rotation;
    const heading=Math.atan2(2*(a*c+b*d),1-2*(a*a+b*b));
    const {stationM,offsetM,tangent}=hairpinProjection(positionM);
    const headingError=wrap(tangent-heading);
    const away=p=>Math.hypot(positionM[0]-p[0],positionM[2]-p[2]);
    const point={timeS,positionM:[...positionM],stationM,offsetM,headingError,heightM:positionM[1],
      fromStartM:away(start),fromFinishM:away(finish),speedMps:Number.isFinite(speedMps)?Math.abs(speedMps):null};
    // This pad is level. Reject implausible chassis height and roll even
    // when the simulator repeats a timestamp (e.g. a paused view).
    if(point.heightM<0||point.heightM>.75||first&&Math.abs(point.heightM-first.heightM)>.45||1-2*(a*a+c*c)<.85){
      failure='off-road';return read();
    }
    if(!first){
      if(point.fromStartM>.45||Math.abs(headingError)>.3)failure='wrong-start';
      first=point;
    }else{
      const dt=timeS-last.timeS,step=away(last.positionM);
      if(dt===0&&step<.00001&&Math.abs(point.heightM-last.heightM)<.00001&&
          Math.abs(wrap(headingError-last.headingError))<.00001)return read();
      if(dt<=0||dt>1.8||step>3*dt+.08||Math.abs(stationM-last.stationM)>step*1.21+.02){
        failure='discontinuous';return read();
      }
      if(point.speedMps===null)point.speedMps=step/dt;
      distanceM+=step;
      if(stationM<farthest-.5)failure='wrong-way';
    }
    samples++;
    last=point;
    farthest=Math.max(farthest,stationM);
    maxErrorM=Math.max(maxErrorM,Math.abs(offsetM));
    if(Math.abs(headingError)>Math.PI/2)failure??='wrong-way';
    if(maxErrorM>maxOffsetM)failure??='off-course';
    if(!crossed&&timeS-first.timeS>maxTimeS)failure??='timeout';
    // The receipt records the first real sample after each line, including
    // its timestamp. No synthetic crossing or wheel-command inference.
    if(!failure&&gates.length<gatesM.length&&stationM>=gatesM[gates.length]){
      gates.push({id:['entry','apex','exit'][gates.length],elapsedS:timeS-first.timeS,offsetM,speedMps:point.speedMps});
    }
    if(!failure&&stationM>=lengthM&&gates.length===gatesM.length&&
        distanceM>=lengthM-Math.PI*maxOffsetM-.45)crossed=true;
    if(crossed&&Math.abs(headingError)*180/Math.PI>headingToleranceDeg)failure??='exit-heading';
    points.push({timeS,x:positionM[0],y:positionM[1],z:positionM[2],stationM,offsetM,headingError,speedMps:point.speedMps});
    return read();
  }
  return {sample,read,trace:()=>points.map(p=>({...p}))};
}

// Only steer by UART. The observer supplies feedback, never a kinematic
// target. Enter and unwind the turn slightly ahead of the actuator delay.
export function hairpinSteering({stationM,headingError,offsetM},{speedMmS=140,scale=hairpinCourse.scale,maxYaw=600}={}){
  const ahead=stationM+.28;
  const feedForward=ahead>=approachM&&ahead<approachM+arcM?-speedMmS*scale/radiusM:0;
  const correction=wrap(headingError+Math.atan2(offsetM,1.9));
  return Math.round(clamp(feedForward+850*correction,-maxYaw,maxYaw));
}
