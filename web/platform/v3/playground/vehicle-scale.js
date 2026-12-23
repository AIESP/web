export const VEHICLE_SCALE_LIMITS = Object.freeze({min:1,max:30,step:.5});

export function normalizeVehicleScale(value=1) {
  if (!Number.isFinite(value) || value<VEHICLE_SCALE_LIMITS.min || value>VEHICLE_SCALE_LIMITS.max) {
    throw Object.assign(new TypeError('Vehicle scale must be between 1 and 30.'), {code:'INVALID_PLAYGROUND'});
  }
  return value;
}

// Native controller physics retains the device's metre-based dimensions.
// The playground renders that model in a uniformly enlarged world frame.
export function scalePosition(positionM,vehicleScale=1) {
  const factor=normalizeVehicleScale(vehicleScale);
  return positionM.map(value=>value*factor);
}

export function unscalePosition(positionM,vehicleScale=1) {
  const factor=normalizeVehicleScale(vehicleScale);
  return positionM.map(value=>value/factor);
}

export function scaleVehiclePose(pose,vehicleScale=1) {
  if (!pose) return null;
  return {...pose,positionM:scalePosition(pose.positionM,vehicleScale),
    ...(pose.linearVelocityMps ? {linearVelocityMps:scalePosition(pose.linearVelocityMps,vehicleScale)} : {})};
}

export function scaleVehicleSensor(sensor,vehicleScale=1) {
  if (sensor.mount.type!=='vehicle') return sensor;
  return {...sensor,positionM:scalePosition(sensor.positionM,vehicleScale)};
}

// Heading around +Y, independent of pitch and roll. Local forward is -Z.
export function vehicleYaw(pose){
  const [x,y,z,w]=pose?.rotation??[0,0,0,1];
  const a=2*(x*z+w*y),b=1-2*(x*x+y*y);
  return Math.hypot(a,b)>.001?Math.atan2(a,b):null;
}

export function vehicleObserverView(pose,vehicleScale=1,{spanM=.34,centerYM=.105,chase=false,tunnel=false,traffic=false}={}){
  if(!pose?.positionM?.every(Number.isFinite)||pose.positionM.length!==3)return null;
  const factor=normalizeVehicleScale(vehicleScale);
  const span=Math.max(.04,Math.min(40,spanM))*factor;
  const yaw=vehicleYaw(pose)??0;
  const targetM=[...pose.positionM];targetM[1]+=centerYM*factor;
  if(chase){
    // Keep the camera over the driving lane through the switchback, with
    // room to see the road ahead. A lower eye fits under the tunnel roof.
    const s=Math.sin(yaw),c=Math.cos(yaw);
    // Look over one shoulder at a crossing so the bonnet does not hide
    // the pedestrian, the stop line or the rear of a braking lead car.
    const overhead=traffic&&!tunnel;
    const lift=tunnel?Math.min(1.12*span,Math.max(.25,4.1-centerYM*factor)):(overhead?2.42:1.43)*span;
    const behind=(overhead?1.32:2.18)*span,side=overhead?.72*span:0,ahead=(overhead?.76:.45)*span;
    const eyeM=[targetM[0]+s*behind+c*side,targetM[1]+lift,targetM[2]+c*behind-s*side];
    targetM[0]-=s*ahead;
    targetM[2]-=c*ahead;
    return {targetM,eyeM};
  }
  const side=1.28*span,behind=1.92*span;
  return {targetM,eyeM:[targetM[0]+Math.cos(yaw)*side+Math.sin(yaw)*behind,targetM[1]+.67*span,
    targetM[2]+Math.cos(yaw)*behind-Math.sin(yaw)*side]};
}

// For the initial test, keep the start in frame even on a portrait screen.
// The authored zone overview can be centred many metres ahead of the vehicle.
// This is a one-off observer pose. It never changes an installed sensor.
export function vehicleStartView(spawn,vehicleScale,{spanM=.34,centerYM=.1,originM=[0,0,0],aspect=1}={}){
  const scale=normalizeVehicleScale(vehicleScale);
  const theta=spawn.headingDeg*Math.PI/180,c=Math.cos(theta),s=Math.sin(theta);
  const span=Math.max(.12,spanM*scale);
  const centre=spawn.positionM.map((value,i)=>value+[c*originM[0]+s*originM[2],
    originM[1]+centerYM,c*originM[2]-s*originM[0]][i]*scale);
  const point=(x,y,z)=>[centre[0]+span*(c*x+s*z),centre[1]+span*y,centre[2]+span*(c*z-s*x)];
  const distance=Math.max(1,Math.min(3,.95/Math.max(.1,aspect)));
  return {eyeM:point(1.05*distance,1.35*distance,2.9*distance),targetM:point(0,.08,-.65)};
}

export function translatedObserverView(view,from,to,turn=0){
  const shift=to.map((value,index)=>value-from[index]);
  const c=Math.cos(turn),s=Math.sin(turn);
  // Move the existing user-adjusted orbit as a unit around the vehicle.
  // Avoid copying chassis roll or pitch into the observer's horizon.
  const move=point=>{
    if(!turn)return point.map((value,index)=>value+shift[index]);
    const dx=point[0]-from[0],dz=point[2]-from[2];
    return [to[0]+dx*c+dz*s,point[1]+shift[1],to[2]+dz*c-dx*s];
  };
  return {eyeM:move(view.eyeM),targetM:move(view.targetM)};
}

export function unscaleWorldCollider(item,vehicleScale=1) {
  const factor=normalizeVehicleScale(vehicleScale);
  return {...item,positionM:unscalePosition(item.positionM,factor),
    ...(item.sizeM ? {sizeM:unscalePosition(item.sizeM,factor)} : {}),
    ...(item.radiusM===undefined ? {} : {radiusM:item.radiusM/factor}),
    ...(item.heightM===undefined ? {} : {heightM:item.heightM/factor})};
}

// Only authored overview poses opt into this adjustment. Orbit and zoom
// supply absolute eye/target pairs, so a resize never discards a manual view.
export function fitCourseView(view,aspect) {
  if(!Number.isFinite(view?.fitAspect)||!Number.isFinite(aspect)||aspect<=0||aspect>=view.fitAspect)return view;
  const {eyeM,targetM}=view,factor=view.fitAspect/Math.max(aspect,.1);
  return {eyeM:eyeM.map((v,i)=>targetM[i]+(v-targetM[i])*factor),targetM:[...targetM]};
}
