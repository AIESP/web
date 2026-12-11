const TAU=2*Math.PI;
const add=(a,b)=>a.map((value,axis)=>value+b[axis]);
const scale=(a,factor)=>a.map(value=>value*factor);
const unit=value=>scale(value,1/(Math.hypot(...value)||1));
const modulo=(value,period)=>((value%period)+period)%period;

// Authored obstacles use the same deterministic metre-based pose in rendering,
// contacts and range scans. Time comes from the simulation, never wall time.
export function courseMotionPose(item,timeS=0) {
  const motion=item.motion;
  let positionM=[...item.positionM],velocityMps=[0,0,0];
  const rotationRad=[...(item.rotationRad??[0,0,0])];
  const time=(Number.isFinite(timeS)?timeS:0)+(motion?.phaseS??0);
  if (motion?.kind==='oscillate') {
    const axis=unit(motion.axis??[1,0,0]),rate=TAU/motion.periodS;
    positionM=add(positionM,scale(axis,motion.amplitudeM*Math.sin(time*rate)));
    velocityMps=scale(axis,motion.amplitudeM*rate*Math.cos(time*rate));
  } else if (motion?.kind==='linear') {
    const delta=motion.toM.map((value,axis)=>value-motion.fromM[axis]);
    const length=Math.hypot(...delta),duration=length/motion.speedMps;
    if (duration>0) {
      const phase=modulo(time,duration*(motion.loop==='repeat'?1:2))/duration;
      const forward=phase<=1,amount=forward?phase:2-phase;
      positionM=add(motion.fromM,scale(delta,amount));
      velocityMps=scale(delta,motion.speedMps/length*(forward?1:-1));
    }
  } else if (motion?.kind==='orbit') {
    const axes=motion.plane==='xy'?[0,1]:motion.plane==='yz'?[1,2]:[0,2];
    const rate=TAU/motion.periodS,angle=time*rate;
    positionM=[...(motion.centerM??item.positionM)];
    positionM[axes[0]]+=motion.radiusM*Math.cos(angle);
    positionM[axes[1]]+=motion.radiusM*Math.sin(angle);
    velocityMps[axes[0]]=-motion.radiusM*rate*Math.sin(angle);
    velocityMps[axes[1]]=motion.radiusM*rate*Math.cos(angle);
  }
  if (motion?.faceMotion && Math.hypot(velocityMps[0],velocityMps[2])>1e-9) {
    rotationRad[1]=Math.atan2(-velocityMps[0],-velocityMps[2]);
  }
  return {positionM,rotationRad,velocityMps};
}

export function sampleCourseObject(item,timeS=0,parameters={}) {
  if (!item.motion && !item.floating) return item;
  const pose=courseMotionPose(item,timeS);
  if (item.floating && Number.isFinite(parameters.waterLevelM)) {
    pose.positionM[1]+=parameters.waterLevelM-(item.waterDatumM??.35);
  }
  return {...item,positionM:pose.positionM,rotationRad:pose.rotationRad,velocityMps:pose.velocityMps};
}

export const sampleCourseObjects=(objects,timeS,parameters)=>
  objects.map(item=>sampleCourseObject(item,timeS,parameters));
