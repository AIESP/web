// Deterministic, kinematic traffic targets. Coordinates and velocities are in
// full-scale ground-world metres, Y up and -Z forward before the zone heading.
// Target trajectories supply shared render, contact and sensor geometry. They
// do not steer the device under test or determine whether its driving passed.

const radians = degrees => degrees * Math.PI / 180;
const clamp = (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value));
const vector = value => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);

export const GROUND_TRAFFIC_KINDS = Object.freeze([
  'lead-brake', 'cut-in', 'cut-out', 'cross-traffic', 'door', 'emergency',
  'pedestrian', 'pedestrian-group', 'occluded-pedestrian', 'child', 'cyclist',
  'construction-vehicle',
]);

const kindsByScenario = Object.freeze({
  'lead-braking':'lead-brake', 'vehicle-cut-in':'cut-in', 'lane-change':'cut-in',
  'same-direction-merge':'cut-in', 'on-ramp':'cut-in', 'weaving-section':'cut-in',
  'revealed-obstacle':'cut-out', 'red-light-crossing':'cross-traffic',
  'unsignalised-junction':'cross-traffic', 'unprotected-left':'cross-traffic',
  'parked-door':'door', 'emergency-yield':'emergency',
  'pedestrian-crosswalk':'pedestrian', 'right-turn-crossing':'pedestrian',
  'successive-pedestrians':'pedestrian-group', 'worker-guidance':'pedestrian',
  'occluded-pedestrian':'occluded-pedestrian', 'running-child':'child',
  'cycle-crossing':'cyclist', 'cycle-lane-edge':'cyclist',
  'works-vehicle-entry':'construction-vehicle',
});

function invalid(message) {
  return Object.assign(new TypeError(message), {code:'INVALID_GROUND_TRAFFIC'});
}

function rotate([x,y,z], yaw) {
  const sine = Math.sin(yaw), cosine = Math.cos(yaw);
  return [x*cosine+z*sine, y, -x*sine+z*cosine];
}

function advanceCrossing(startX, timeS, speed, endX) {
  return Math.min(endX, startX+timeS*speed);
}

function smoothShift(timeS, startS, durationS, widthM) {
  const progress = clamp((timeS-startS)/durationS, 0, 1);
  return widthM*progress*progress*(3-2*progress);
}

function shiftSpeed(timeS, startS, durationS, widthM) {
  const progress = clamp((timeS-startS)/durationS, 0, 1);
  return widthM*6*progress*(1-progress)/durationS;
}

function actor(id, kind, sizeM, positionM, options={}) {
  return {id, kind, shape:'box', sizeM, positionM, rotationRad:[0,0,0],
    velocityMps:[0,0,0], solid:true, role:'traffic-actor', color:'#e3e7e8', ...options};
}

function car(id, positionM, options={}) {
  return actor(id, 'car', [1.85,1.5,4.4], positionM, {color:'#d3d9dc', ...options});
}

function crossingPerson(id, timeS, {startX=-5, endX=5, speed=1.35, delayS=0, child=false, z=0}={}) {
  const elapsed = Math.max(0, timeS-delayS);
  const x = advanceCrossing(startX, elapsed, speed, endX);
  const moving = timeS>=delayS && x<endX;
  const size = child ? [.38,1.05,.34] : [.58,1.72,.44];
  return actor(id, child ? 'child' : 'pedestrian', size, [x,size[1]/2,z], {
    color:child?'#e49b39':'#487c9c', rotationRad:[0,-Math.PI/2,0],
    velocityMps:moving?[speed,0,0]:[0,0,0],
  });
}

const templates = {
  'lead-brake':{
    durationS:7,
    sample(timeS) {
      const beforeBrake = Math.min(timeS,.75);
      const braking = clamp(timeS-.75,0,2);
      const distance = 6*beforeBrake+6*braking-1.5*braking*braking;
      const speed = timeS<.75 ? 6 : Math.max(0,6-3*braking);
      return [car('leading-car',[0,.75,12-distance],{velocityMps:[0,0,-speed],braking:timeS>=.75})];
    },
  },
  'cut-in':{
    durationS:7,
    sample(timeS) {
      const distance = 5*Math.min(timeS,6);
      const shift = smoothShift(timeS,.5,2.2,3.5);
      const lateralSpeed = -shiftSpeed(timeS,.5,2.2,3.5);
      return [car('merging-car',[3.5-shift,.75,12-distance],{
        color:'#5c899b', rotationRad:[0,Math.atan2(-lateralSpeed,5),0],
        velocityMps:[lateralSpeed,0,timeS<6?-5:0],
      })];
    },
  },
  'cut-out':{
    durationS:7,
    sample(timeS) {
      const lateralSpeed = -shiftSpeed(timeS,.25,2,3.5);
      return [
        car('leaving-car',[-smoothShift(timeS,.25,2,3.5),.75,12-4*Math.min(timeS,6)],{
          color:'#c57a4b', rotationRad:[0,Math.atan2(-lateralSpeed,4),0],
          velocityMps:[lateralSpeed,0,timeS<6?-4:0],
        }),
        car('revealed-stopped-car',[0,.75,-5],{color:'#596574'}),
      ];
    },
  },
  'cross-traffic':{
    durationS:8,
    sample(timeS) {
      const x = advanceCrossing(-16,timeS,5,16);
      return [car('crossing-car',[x,.75,0],{
        color:'#8c667e', rotationRad:[0,-Math.PI/2,0],
        velocityMps:x<16?[5,0,0]:[0,0,0],
      })];
    },
  },
  door:{
    durationS:5,
    sample(timeS) {
      const angle = smoothShift(timeS,.5,1,70)*Math.PI/180;
      return [
        car('parked-car',[2.8,.75,0],{color:'#b2b9bc'}),
        actor('open-door','door',[.07,1,1.15],
          [1.875-Math.sin(angle)*.575,1,-.8+Math.cos(angle)*.575],{
            color:'#b2b9bc', rotationRad:[0,-angle,0], openingDeg:angle*180/Math.PI,
          }),
      ];
    },
  },
  emergency:{
    durationS:11,
    sample(timeS) {
      const travel = 9*Math.min(timeS,10);
      const x = -smoothShift(timeS,1.5,2,3.5);
      const lateralSpeed = -shiftSpeed(timeS,1.5,2,3.5);
      return [actor('emergency-vehicle','emergency',[1.95,2.25,5.2],[x,1.125,48-travel],{
        color:'#f4f1e7', velocityMps:[lateralSpeed,0,timeS<10?-9:0],
        rotationRad:[0,Math.atan2(-lateralSpeed,9),0],
        beaconOn:Math.floor(timeS*5)%2===0,
      })];
    },
  },
  pedestrian:{durationS:10, sample:timeS=>[crossingPerson('crossing-pedestrian',timeS)]},
  'pedestrian-group':{
    durationS:13,
    sample:timeS=>[
      crossingPerson('crossing-person-1',timeS),
      crossingPerson('crossing-person-2',timeS,{delayS:1.8,z:.8}),
      crossingPerson('crossing-person-3',timeS,{delayS:3.6,z:-.8}),
    ],
  },
  'occluded-pedestrian':{
    durationS:10,
    sample:timeS=>[
      actor('occluding-van','van',[2.1,2.5,5],[-3.2,1.25,2],{color:'#d6d9d3'}),
      crossingPerson('occluded-pedestrian',timeS,{delayS:.5,z:-1.5}),
    ],
  },
  child:{
    durationS:5,
    sample:timeS=>[crossingPerson('running-child',timeS,{speed:3.1,child:true})],
  },
  cyclist:{
    durationS:7,
    sample(timeS) {
      const x = advanceCrossing(-8,timeS,3,8);
      return [actor('crossing-cycle','cyclist',[.65,1.65,1.8],[x,.825,0],{
        color:'#698c4b', rotationRad:[0,-Math.PI/2,0],
        velocityMps:x<8?[3,0,0]:[0,0,0],
      })];
    },
  },
  'construction-vehicle':{
    durationS:12,
    sample(timeS) {
      const x = advanceCrossing(-12,timeS,2,9);
      return [actor('works-truck','construction-vehicle',[2.5,2.65,6],[x,1.325,0],{
        color:'#d39934', rotationRad:[0,-Math.PI/2,0],
        velocityMps:x<9?[2,0,0]:[0,0,0],
      })];
    },
  },
};

function roadHeading(network, zone) {
  if (Number.isFinite(zone.headingDeg)) return radians(zone.headingDeg);
  if (Number.isFinite(zone.spawn?.headingDeg)) return radians(zone.spawn.headingDeg);
  const road = network.roads?.find(value=>zone.roadIds?.includes(value.id));
  const points = road?.pointsM;
  if (!points || points.length<2) return 0;
  const [first,second] = points;
  return Math.atan2(first[0]-second[0],first[2]-second[2]);
}

function laneOrigin(zone, yaw) {
  const origin = [...zone.positionM];
  const spawn = zone.spawn?.positionM;
  if (!vector(spawn)) return origin;
  const forward = rotate([0,0,-1],yaw);
  const along = (origin[0]-spawn[0])*forward[0]+(origin[2]-spawn[2])*forward[2];
  return [spawn[0]+forward[0]*along, origin[1], spawn[2]+forward[2]*along];
}

function trafficFrame(network,zone,definition) {
  const heading = Number.isFinite(definition?.headingDeg) ? radians(definition.headingDeg) : roadHeading(network,zone);
  const forward = rotate([0,0,-1],heading);
  let nearest = null;
  for (const road of network.roads ?? []) {
    if (!zone.roadIds?.includes(road.id)) continue;
    for (let index=1;index<road.pointsM.length;index++) {
      const first = road.pointsM[index-1], second = road.pointsM[index];
      const delta = second.map((value,axis)=>value-first[axis]);
      const lengthSquared = delta.reduce((total,value)=>total+value*value,0);
      if (!lengthSquared) continue;
      const along = clamp(delta.reduce((total,value,axis)=>total+value*(zone.positionM[axis]-first[axis]),0)/lengthSquared,0,1);
      const centre = first.map((value,axis)=>value+delta[axis]*along);
      const distance = Math.hypot(...centre.map((value,axis)=>value-zone.positionM[axis]));
      if (nearest && distance>=nearest.distance) continue;
      const direction = [...delta];
      if (road.bidirectional && direction[0]*forward[0]+direction[2]*forward[2]<0) {
        direction[0]*=-1;
        direction[2]*=-1;
      }
      const yaw = Math.atan2(-direction[0],-direction[2]);
      const offset = road.bidirectional ? road.laneWidthM/2 : 0;
      const right = rotate([offset,0,0],yaw);
      nearest = {distance,yaw,origin:centre.map((value,axis)=>value+right[axis])};
    }
  }
  return nearest ?? {yaw:heading,origin:laneOrigin(zone,heading)};
}

function resolveScenario(network, scenarioId, scenario) {
  const definition = scenario ?? network.scenarios?.find(value=>value.id===scenarioId);
  if (!definition) return {id:scenarioId ?? null, kind:null, zone:null};
  const kind = definition.trafficKind ?? kindsByScenario[definition.id ?? scenarioId];
  const zoneId = definition.zoneId ?? definition.zoneIds?.[0];
  const zone = network.zones?.find(value=>value.id===zoneId);
  if (kind && !templates[kind]) throw invalid('Unknown traffic target type.');
  if (kind && (!zone || !vector(zone.positionM))) throw invalid('Traffic targets need an existing ground zone.');
  return {id:definition.id ?? scenarioId,kind,zone,definition};
}

export function createGroundTraffic({network,scenarioId=null,scenario,timeS=0}={}) {
  if (!network || !Number.isFinite(timeS) || timeS<0) throw invalid('Traffic targets need a network and nonnegative time.');
  const selected = resolveScenario(network,scenarioId,scenario);
  const {zone,kind,definition} = selected;
  const template = templates[kind];
  const {yaw,origin} = zone && template ? trafficFrame(network,zone,definition) : {yaw:0,origin:[0,0,0]};
  const triggerDistanceM = clamp(definition?.triggerDistanceM ?? 32,5,100);
  let currentTimeS = timeS, triggerTimeS = null;

  function snapshot() {
    const elapsedS = triggerTimeS===null ? 0 : Math.max(0,currentTimeS-triggerTimeS);
    const transform = target=>{
      const local = rotate(target.positionM,yaw);
      const velocity = rotate(target.velocityMps,yaw);
      return {...target,id:'traffic:'+selected.id+':'+target.id,
        positionM:local.map((value,index)=>value+origin[index]),
        rotationRad:[target.rotationRad[0],target.rotationRad[1]+yaw,target.rotationRad[2]],
        velocityMps:triggerTimeS===null?[0,0,0]:velocity,
      };
    };
    const state = triggerTimeS===null ? 'waiting' : elapsedS>=template.durationS ? 'complete' : 'running';
    return {
      scenarioId:selected.id,zoneId:zone?.id ?? null,source:'kinematic-targets',
      trafficKind:kind ?? null,state:template?state:'inactive',triggered:triggerTimeS!==null,
      trigger:template?{positionM:[...origin],headingDeg:yaw*180/Math.PI,radiusM:triggerDistanceM}:null,
      triggerTimeS,timeS:currentTimeS,elapsedS,
      actors:template?template.sample(elapsedS).map(transform):[],signals:[],
    };
  }

  function reset({timeS=0}={}) {
    if (!Number.isFinite(timeS) || timeS<0) throw invalid('Traffic time must be nonnegative.');
    currentTimeS = timeS;
    triggerTimeS = null;
    return snapshot();
  }

  function update({timeS=currentTimeS,vehiclePositionM}={}) {
    if (!Number.isFinite(timeS) || timeS<0 || vehiclePositionM!==undefined && !vector(vehiclePositionM)) {
      throw invalid('Traffic update needs valid time and vehicle position.');
    }
    if (timeS<currentTimeS) triggerTimeS = null;
    currentTimeS = timeS;
    if (template && triggerTimeS===null && vehiclePositionM) {
      const relative = vehiclePositionM.map((value,index)=>value-origin[index]);
      const local = rotate(relative,-yaw);
      if (Math.hypot(local[0],local[2])<=triggerDistanceM && Math.abs(local[1])<=3 && local[2]>=-8) {
        triggerTimeS = currentTimeS;
      }
    }
    return snapshot();
  }

  return {update,snapshot,reset};
}
