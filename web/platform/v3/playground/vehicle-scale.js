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

export function unscaleWorldCollider(item,vehicleScale=1) {
  const factor=normalizeVehicleScale(vehicleScale);
  return {...item,positionM:unscalePosition(item.positionM,factor),
    ...(item.sizeM ? {sizeM:unscalePosition(item.sizeM,factor)} : {}),
    ...(item.radiusM===undefined ? {} : {radiusM:item.radiusM/factor}),
    ...(item.heightM===undefined ? {} : {heightM:item.heightM/factor})};
}
