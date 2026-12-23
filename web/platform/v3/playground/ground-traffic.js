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
  'construction-vehicle', 'ghost-pedestrian', 'occluded-cyclist', 'moose-intrusion',
  'double-lane-change', 'train-crossing', 'corner-pedestrian', 'oncoming-vehicle',
]);

const kindsByScenario = Object.freeze({
  'lead-braking':'lead-brake', 'vehicle-cut-in':'cut-in', 'lane-change':'cut-in',
  'same-direction-merge':'cut-in', 'on-ramp':'cut-in', 'weaving-section':'cut-in',
  'revealed-obstacle':'cut-out', 'red-light-crossing':'cross-traffic',
  'unsignalised-junction':'cross-traffic', 'unprotected-left':'oncoming-vehicle',
  'parked-door':'door', 'emergency-yield':'emergency',
  'pedestrian-crosswalk':'pedestrian', 'right-turn-crossing':'pedestrian',
  'successive-pedestrians':'pedestrian-group', 'worker-guidance':'pedestrian',
  'occluded-pedestrian':'occluded-pedestrian', 'running-child':'child',
  'cycle-crossing':'cyclist', 'cycle-lane-edge':'cyclist',
  'works-vehicle-entry':'construction-vehicle',
  'ghost-pedestrian-hedge':'ghost-pedestrian', 'occluded-cyclist':'occluded-cyclist',
  'corner-pedestrian':'corner-pedestrian', 'moose-intrusion':'moose-intrusion',
  'double-lane-change':'double-lane-change',
  'double-deck-rail-bridge':'train-crossing', 'rail-connection-ramp':'train-crossing',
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

function crossingCycle(timeS,{startX=-8,endX=8,speed=3,delayS=0,z=0}={}) {
  const elapsedS = Math.max(0,timeS-delayS);
  const x = advanceCrossing(startX,elapsedS,speed,endX);
  return actor('crossing-cycle','cyclist',[.65,1.65,1.8],[x,.825,z],{
    color:'#698c4b',rotationRad:[0,-Math.PI/2,0],
    velocityMps:timeS>=delayS&&x<endX?[speed,0,0]:[0,0,0],
  });
}

function occludedTargets(timeS,{vegetation=false,cyclist=false,corner=false}={}) {
  let occluder = vegetation
    ? actor('occluding-hedge','hedge',[2.1,2.6,8],[-3.6,1.3,4],{color:'#416c37'})
    : actor('occluding-van','van',[2.5,3.3,7],[-3.6,1.65,4],{color:'#d6d9d3'});
  if (corner) occluder = actor('occluding-corner','wall',[5.5,3.4,8],[-5.25,1.7,4],{color:'#99988f'});
  const target = cyclist ? crossingCycle(timeS,{startX:-5.5,speed:4.5,delayS:.65,z:-1.2})
    : crossingPerson('emerging-pedestrian',timeS,{startX:-5.5,endX:5.5,speed:3.4,delayS:.65,z:-1.2});
  return [{...occluder,visibilityRole:'occluder'}, {...target,visibilityRole:'emerging-target'}];
}

function segmentIntersectsBox(eyeM,pointM,box) {
  const yaw = box.rotationRad?.[1] ?? 0;
  const origin = rotate(eyeM.map((value,axis)=>value-box.positionM[axis]),-yaw);
  const destination = rotate(pointM.map((value,axis)=>value-box.positionM[axis]),-yaw);
  let entry = 0, exit = 1;
  for (let axis=0;axis<3;axis++) {
    const half = box.sizeM[axis]/2, direction = destination[axis]-origin[axis];
    if (Math.abs(direction)<1e-12) {
      if (Math.abs(origin[axis])>half) return false;
      continue;
    }
    const first = (-half-origin[axis])/direction, second = (half-origin[axis])/direction;
    entry = Math.max(entry,Math.min(first,second));
    exit = Math.min(exit,Math.max(first,second));
    if (entry>exit) return false;
  }
  return entry<1 && exit>0;
}

export function measureGroundOcclusion({eyeM,target,occluders}) {
  if (!vector(eyeM) || !vector(target?.positionM) || !vector(target?.sizeM) || !Array.isArray(occluders)) {
    throw invalid('Occlusion measurement needs a camera position, target box and occluder boxes.');
  }
  const samples = [[0,0,0]];
  for (const x of [-1,1]) for (const y of [-1,1]) for (const z of [-1,1]) {
    samples.push(target.sizeM.map((size,axis)=>size*[x,y,z][axis]*.47));
  }
  const points = samples.map(local=>rotate(local,target.rotationRad?.[1] ?? 0)
    .map((value,axis)=>value+target.positionM[axis]));
  const blockers = occluders.filter(value=>value.solid && vector(value.positionM) && vector(value.sizeM));
  const blockedCount = points.filter(point=>blockers.some(box=>segmentIntersectsBox(eyeM,point,box))).length;
  return {source:'box-proxy-reference-rays',eyeM:[...eyeM],targetId:target.id,
    occluderIds:blockers.map(value=>value.id),sampleCount:points.length,blockedCount,
    visibleFraction:(points.length-blockedCount)/points.length,fullyOccluded:blockedCount===points.length};
}

// A fixed, collidable trajectory. Clear the works at 4 m/s, move one lane
// to the left before drawing alongside, then accelerate and slow to a stop.
function emergencyPass(x0,z0){
  return {durationS:11,sample(timeS){
    const ramp=clamp(timeS-4,0,2),brake=clamp(timeS-9,0,2);
    const travel=4*Math.min(timeS,6)+ramp*ramp+8*clamp(timeS-6,0,5)-2*brake*brake;
    const speed=4+2*ramp-4*brake;
    const x=x0-smoothShift(timeS,.5,2.5,3.5);
    const lateralSpeed=-shiftSpeed(timeS,.5,2.5,3.5);
    return [actor('emergency-vehicle','emergency',[1.95,2.25,5.2],[x,1.125,z0-travel],{
      color:'#f4f1e7',velocityMps:[lateralSpeed,0,-speed],
      rotationRad:[0,Math.atan2(-lateralSpeed,speed),0],
      beaconOn:Math.floor(timeS*5)%2===0,
    })];
  }};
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
  emergency:emergencyPass(0,48),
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
    durationS:5,
    sample:timeS=>occludedTargets(timeS),
  },
  'ghost-pedestrian':{
    durationS:5,
    sample:timeS=>occludedTargets(timeS,{vegetation:true}),
  },
  'occluded-cyclist':{
    durationS:4,
    sample:timeS=>occludedTargets(timeS,{vegetation:true,cyclist:true}),
  },
  'corner-pedestrian':{
    durationS:5,
    sample:timeS=>occludedTargets(timeS,{corner:true}),
  },
  child:{
    durationS:5,
    sample:timeS=>[crossingPerson('running-child',timeS,{speed:3.1,child:true})],
  },
  cyclist:{
    durationS:7,
    sample:timeS=>[crossingCycle(timeS)],
  },
  'construction-vehicle':{
    durationS:12,
    sample(timeS) {
      // Pull out of the coned work area and straighten in the adjacent
      // through lane. Position, heading and velocity share the same curve.
      const u=smoothShift(timeS,0,10,1),rate=shiftSpeed(timeS,0,10,1);
      const run=13.5,offset=3.92,side=shiftSpeed(u,0,1,offset);
      const x=offset-smoothShift(u,0,1,offset),z=11.5-run*u;
      return [actor('works-truck','construction-vehicle',[2.5,2.65,6],[x,1.325,z],{
        color:'#d39934',rotationRad:[0,Math.atan2(side,run),0],
        velocityMps:[-side*rate,0,-run*rate],
      })];
    },
  },
  'moose-intrusion':{
    durationS:5,
    sample(timeS) {
      const elapsedS = Math.max(0,timeS-.25);
      const x = advanceCrossing(-6.5,elapsedS,4,6.5);
      return [actor('crossing-moose','moose',[.9,2.25,2.6],[x,1.125,0],{
        color:'#75634e',rotationRad:[0,-Math.PI/2,0],
        velocityMps:timeS>=.25&&x<6.5?[4,0,0]:[0,0,0],
      })];
    },
  },
  'double-lane-change':{
    // Continue down the same road beyond the exit cones. Stopping at 7 s
    // leaves a solid parked car in the returning driver's lane.
    durationS:12,
    sample(timeS) {
      const boundedS = Math.min(timeS,11);
      const out = smoothShift(boundedS,.6,1.15,3.5);
      const back = smoothShift(boundedS,2.7,1.15,3.5);
      const lateralSpeed = -shiftSpeed(boundedS,.6,1.15,3.5)+shiftSpeed(boundedS,2.7,1.15,3.5);
      return [car('double-lane-change-car',[-out+back,.75,26-10*boundedS],{
        color:'#537e9b',rotationRad:[0,Math.atan2(-lateralSpeed,10),0],
        velocityMps:[lateralSpeed,0,timeS<11?-10:0],trajectory:'scripted-double-lane-change',
      })];
    },
  },
};

// A fixed 6 m/s demonstration leaves a slow follower far behind. On the
// dynamics straight set the leader's cruising speed once, from the measured
// approach. It then moves independently until the follower closes the gap.
function createClosingLeader() {
  const rampS=.4,brakeS=.3,separationM=5.5;
  let cruise=0,brakeAt=null;
  const travel=t=>cruise*(t<rampS?t*t/(2*rampS):t-rampS/2);
  // A driver who stops following should see the leader park down the
  // straight. That end-of-path deceleration does not count as an incident.
  const exitS=()=>cruise?50/cruise:Infinity;
  return {
    get durationS(){return (brakeAt??exitS())+brakeS;},
    reset(){cruise=0;brakeAt=null;},
    approach(t,local,speed) {
      if(!cruise)cruise=clamp(speed*.75,.25,6);
      const gap=local[2]-12+travel(t);
      if(brakeAt===null && t<exitS() && gap>0 && gap<=separationM &&
          Math.abs(local[0])<1.75 && Math.abs(local[1])<=3)brakeAt=t;
    },
    sample(t) {
      const at=brakeAt??exitS();
      const braking=t>=at,dt=clamp(t-at,0,brakeS);
      const initial=cruise*Math.min(1,at/rampS);
      const distance=travel(Math.min(t,at))+initial*dt*(1-dt/(2*brakeS));
      const speed=braking?initial*(1-dt/brakeS):cruise*Math.min(1,t/rampS);
      return [car('leading-car',[0,.75,12-distance],{velocityMps:[0,0,-speed],
        braking:brakeAt!==null,brakeElapsedS:brakeAt===null?null:brakeAt})];
    },
  };
}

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
    if (!(zone.junction?.through??zone.roadIds)?.includes(road.id)) continue;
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

function railwayRotation([x,y,z]) {
  const horizontal = Math.hypot(x,z);
  const right = [-z/horizontal,0,x/horizontal];
  const up = [-right[2]*y,right[2]*x-right[0]*z,right[0]*y];
  const yaw = Math.asin(clamp(-x,-1,1));
  if (Math.abs(x)>.9999999) return [Math.atan2(up[2],up[1]),yaw,0];
  return [Math.atan2(y,-z),yaw,Math.atan2(-up[0],right[0])];
}

function prepareTrafficPath(pointsM,referenceM) {
  if (!Array.isArray(pointsM) || pointsM.length<2 || !pointsM.every(vector)) {
    throw invalid('Traffic motion needs a three-dimensional path.');
  }
  const segments = [];
  let lengthM = 0, nearestM = 0, nearestDistance = Infinity;
  for (let index=1;index<pointsM.length;index++) {
    const first = pointsM[index-1], second = pointsM[index];
    const delta = second.map((value,axis)=>value-first[axis]);
    const length = Math.hypot(...delta);
    if (length<.001 || Math.hypot(delta[0],delta[2])<.001) throw invalid('Traffic paths need nonvertical, nonzero segments.');
    const direction = delta.map(value=>value/length);
    const along = clamp(direction.reduce((sum,value,axis)=>sum+value*(referenceM[axis]-first[axis]),0),0,length);
    const nearest = first.map((value,axis)=>value+direction[axis]*along);
    const distance = Math.hypot(...nearest.map((value,axis)=>value-referenceM[axis]));
    if (distance<nearestDistance) {nearestDistance=distance;nearestM=lengthM+along;}
    segments.push({startM:lengthM,first,direction,lengthM:length});
    lengthM+=length;
  }
  function pointAt(distanceM) {
    const segment = segments.find(value=>distanceM<=value.startM+value.lengthM) ?? segments.at(-1);
    const localM = clamp(distanceM-segment.startM,0,segment.lengthM);
    return {positionM:segment.first.map((value,axis)=>value+segment.direction[axis]*localM),direction:segment.direction};
  }
  return {lengthM,nearestM,nearestDistance,pointAt};
}

function createRailwayTrain(railway,zone) {
  const {lengthM,nearestM,pointAt} = prepareTrafficPath(railway.pointsM,zone.positionM);
  if (lengthM<50) throw invalid('A moving train needs at least 50 m of continuous track.');
  const speed = railway.speedMps ?? 14;
  if (!Number.isFinite(speed) || speed<=0 || speed>80) throw invalid('Train speed must be greater than 0 and at most 80 m/s.');
  const sizes = [[3.05,4.5,17],[3.05,4.15,19.5],[3.05,4.15,19.5],[3.05,4.15,19.5]];
  const units = [];
  let offsetM = 0;
  for (const [index,sizeM] of sizes.entries()) {
    if (index) offsetM+=(sizes[index-1][2]+sizeM[2])/2+1.2;
    if (offsetM+sizeM[2]/2+10>lengthM) break;
    units.push({sizeM,offsetM,index});
  }
  const trainLengthM = units.at(-1).offsetM+units.at(-1).sizeM[2]/2;
  const initialM = clamp(nearestM-40,trainLengthM+1,lengthM-10);
  const durationS = (lengthM-initialM)/speed;
  return {
    durationS,
    sample(timeS) {
      const frontM = Math.min(lengthM,initialM+timeS*speed);
      const velocity = timeS<durationS ? speed : 0;
      return units.map(({index,sizeM,offsetM})=>{
        const point = pointAt(frontM-offsetM);
        return actor(railway.id+':'+(index?'train-carriage-'+index:'train-locomotive'),index?'train-carriage':'train',sizeM,
          [point.positionM[0],point.positionM[1]+sizeM[1]/2+.12,point.positionM[2]],{
            color:index?'#cbd5d7':'#356f7a',rotationRad:railwayRotation(point.direction),
            velocityMps:point.direction.map(value=>value*velocity),worldSpace:true,
            railwayId:railway.id,railDistanceM:frontM-offsetM,
          });
      });
    },
  };
}

function createTrainTemplate(network,zone) {
  const routes = (network.railways ?? []).filter(value=>value.zoneIds?.includes(zone.id));
  if (!routes.length && zone.railPathM) routes.push({id:zone.id,pointsM:zone.railPathM,speedMps:14});
  if (!routes.length) throw invalid('A moving train needs the zone’s three-dimensional railway path.');
  const trains = routes.map(route=>createRailwayTrain(route,zone));
  return {durationS:Math.max(...trains.map(train=>train.durationS)),
    sample:timeS=>trains.flatMap(train=>train.sample(timeS))};
}

function createOncomingTemplate(network,zone) {
  const roads = (network.roads ?? []).filter(value=>value.bidirectional && zone.roadIds?.includes(value.id))
    .map(road=>({road,path:prepareTrafficPath(road.pointsM,zone.positionM)}))
    .sort((first,second)=>first.path.nearestDistance-second.path.nearestDistance);
  if (!roads.length) throw invalid('Opposing traffic needs a linked two-way road.');
  let {road,path}=roads[0];
  // Split urban streets meet exactly at the conflict point. The opposing car
  // needs the incoming AND outgoing segments, in reverse travel order.
  const [near,far]=(zone.junction?.through??[]).map(id=>roads.find(item=>item.road.id===id)?.road);
  const connected=near && far && near.links.includes(far.id);
  if(connected){
    road=near;
    path=prepareTrafficPath([...far.pointsM].reverse().concat([...near.pointsM].reverse().slice(1)),zone.positionM);
  }
  const direction = path.pointAt(path.nearestM).direction;
  const egoForward = rotate([0,0,-1],roadHeading(network,zone));
  if (!connected && direction[0]*egoForward[0]+direction[2]*egoForward[2]>=0) {
    path = prepareTrafficPath([...road.pointsM].reverse(),zone.positionM);
  }
  const initialM = Math.max(0,path.nearestM-28);
  const speed = Math.min(5,(road.speedKph ?? 20)/3.6);
  const durationS = (path.lengthM-initialM)/speed;
  return {
    durationS,
    sample(timeS) {
      const distanceM = Math.min(path.lengthM,initialM+timeS*speed);
      const point = path.pointAt(distanceM);
      const horizontal = Math.hypot(point.direction[0],point.direction[2]);
      const section=connected && distanceM<path.nearestM ? far : road;
      const localM=connected && section===near ? distanceM-path.nearestM : distanceM;
      const offset = section.laneWidthM/2;
      const positionM = [point.positionM[0]-point.direction[2]/horizontal*offset,
        point.positionM[1]+.75,point.positionM[2]+point.direction[0]/horizontal*offset];
      return [car('opposing-car',positionM,{worldSpace:true,color:'#9e725d',
        rotationRad:railwayRotation(point.direction),roadId:section.id,roadDistanceM:localM,
        velocityMps:point.direction.map(value=>value*(timeS<durationS?speed:0)),
      })];
    },
  };
}

function resolveScenario(network, scenarioId, scenario) {
  const definition = scenario ?? network.scenarios?.find(value=>value.id===scenarioId);
  if (!definition) return {id:scenarioId ?? null, kind:null, zone:null};
  const kind = definition.trafficKind ?? kindsByScenario[definition.id ?? scenarioId];
  const zoneId = definition.zoneId ?? definition.zoneIds?.[0];
  const zone = network.zones?.find(value=>value.id===zoneId);
  if (kind && !GROUND_TRAFFIC_KINDS.includes(kind)) throw invalid('Unknown traffic target type.');
  if (kind && (!zone || !vector(zone.positionM))) throw invalid('Traffic targets need an existing ground zone.');
  return {id:definition.id ?? scenarioId,kind,zone,definition};
}

export function createGroundTraffic({network,scenarioId=null,scenario,timeS=0,crosswalk=null}={}) {
  if (!network || !Number.isFinite(timeS) || timeS<0) throw invalid('Traffic targets need a network and nonnegative time.');
  const selected = resolveScenario(network,scenarioId,scenario);
  const {zone,kind,definition} = selected;
  const leader = selected.id==='lead-braking' && kind==='lead-brake' ? createClosingLeader() : null;
  let template = leader ?? templates[kind];
  if(crosswalk){
    if(selected.id!=='pedestrian-crosswalk'||kind!=='pedestrian')throw invalid('A crossing needs the pedestrian exercise.');
    const startX=crosswalk.startX-crosswalk.laneX,endX=crosswalk.endX-crosswalk.laneX,speed=1.35;
    template={durationS:(endX-startX)/speed,
      sample:t=>[crossingPerson('crossing-pedestrian',t,{startX,endX,speed})]};
  }
  if (kind==='train-crossing') template = createTrainTemplate(network,zone);
  if (kind==='oncoming-vehicle') template = createOncomingTemplate(network,zone);
  const {yaw,origin} = zone && template ? trafficFrame(network,zone,definition) : {yaw:0,origin:[0,0,0]};
  if(crosswalk)origin[2]=crosswalk.crossingZ;
  const emergencyStart=kind==='emergency' && network.scenarioSpawns?.[selected.id]?.positionM;
  if(vector(emergencyStart)){
    const [x,,z]=rotate(emergencyStart.map((v,i)=>v-origin[i]),-yaw);
    // Anchor once to the configured approach, never to the live ego pose.
    template=emergencyPass(x,z+17);
  }
  if(kind==='cross-traffic' && zone.junction){
    const cross=network.roads.find(item=>item.id===zone.junction.cross[0]);
    // Eastbound crossing traffic follows the right-hand lane, off the centre line.
    if(cross?.bidirectional)origin[2]+=cross.laneWidthM/2;
  }
  const triggerDistanceM = crosswalk?8.3:clamp(definition?.triggerDistanceM ?? (leader?19:32),5,100);
  let currentTimeS = timeS, triggerTimeS = null;

  function snapshot() {
    const elapsedS = triggerTimeS===null ? 0 : Math.max(0,currentTimeS-triggerTimeS);
    const transform = target=>{
      const id = 'traffic:'+selected.id+':'+target.id;
      if (target.worldSpace) {
        const {worldSpace,...value} = target;
        return {...value,id,velocityMps:triggerTimeS===null?[0,0,0]:value.velocityMps};
      }
      const local = rotate(target.positionM,yaw);
      const velocity = rotate(target.velocityMps,yaw);
      return {...target,id,
        positionM:local.map((value,index)=>value+origin[index]),
        rotationRad:[target.rotationRad[0],target.rotationRad[1]+yaw,target.rotationRad[2]],
        velocityMps:triggerTimeS===null?[0,0,0]:velocity,
      };
    };
    const actors = template?template.sample(elapsedS).map(transform):[];
    const occluders = actors.filter(value=>value.visibilityRole==='occluder');
    const targets = actors.filter(value=>value.visibilityRole==='emerging-target');
    const eye = rotate([0,1.4,24],yaw).map((value,axis)=>value+origin[axis]);
    const state = triggerTimeS===null ? 'waiting' : elapsedS>=template.durationS ? 'complete' : 'running';
    return {
      scenarioId:selected.id,zoneId:zone?.id ?? null,source:'kinematic-targets',
      trafficKind:kind ?? null,state:template?state:'inactive',triggered:triggerTimeS!==null,
      trigger:template?{positionM:[...origin],headingDeg:yaw*180/Math.PI,radiusM:triggerDistanceM}:null,
      triggerTimeS,timeS:currentTimeS,elapsedS,
      actors,signals:[],
      visibility:targets.map(target=>measureGroundOcclusion({eyeM:eye,target,occluders})),
    };
  }

  function reset({timeS=0}={}) {
    if (!Number.isFinite(timeS) || timeS<0) throw invalid('Traffic time must be nonnegative.');
    currentTimeS = timeS;
    triggerTimeS = null;
    leader?.reset();
    return snapshot();
  }

  function update({timeS=currentTimeS,vehiclePositionM,vehicleVelocityMps}={}) {
    if (!Number.isFinite(timeS) || timeS<0 || vehiclePositionM!==undefined && !vector(vehiclePositionM) ||
        vehicleVelocityMps!==undefined && !vector(vehicleVelocityMps)) {
      throw invalid('Traffic update needs valid time and vehicle position.');
    }
    if (timeS<currentTimeS) {triggerTimeS = null;leader?.reset();}
    currentTimeS = timeS;
    if (template && (triggerTimeS===null || leader) && vehiclePositionM) {
      const relative = vehiclePositionM.map((value,index)=>value-origin[index]);
      const local = rotate(relative,-yaw);
      const approaching=crosswalk?local[2]>0 && Math.abs(local[0])<crosswalk.laneRight-crosswalk.laneX:
        leader?Math.abs(local[0])<1.75 && local[2]>12:local[2]>=-8;
      if (triggerTimeS===null && approaching && Math.hypot(local[0],local[2])<=triggerDistanceM && Math.abs(local[1])<=3) {
        triggerTimeS = currentTimeS;
      }
      if (leader && triggerTimeS!==null) {
        const speed=vehicleVelocityMps?-rotate(vehicleVelocityMps,-yaw)[2]:0;
        leader.approach(timeS-triggerTimeS,local,speed);
      }
    }
    return snapshot();
  }

  return {update,snapshot,reset};
}
