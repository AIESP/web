import {normalizePlayground,playgroundPreset,playgroundWind,waterSample} from './presets.js';
import {resolveCourseScenario} from './scenario-catalog.js';
import {createRoadContacts,SOLID_CONTACTS} from './road-contact.js';
import {createPedestrianMeter,crosswalkProfile,pedestrianSite} from './road-pedestrian-meter.js';
import {createBrakeMeter} from './road-brake-meter.js';
import {createGroundTraffic} from './ground-traffic.js';
import {sampleCourseObject} from './object-motion.js';
import {normalizeVehicleScale,scaleVehiclePose,unscalePosition,unscaleWorldCollider} from './vehicle-scale.js';
import {add,sub,rotate,multiplyRotation,inverseRotation,vector,rotation,vectorArray,rotationArray}
  from '../system/product-plant-math.js';

// XYZ Euler rotations are shared with the Three.js presentation.
export function playgroundRotation([x,y,z]=[0,0,0]) {
  const [a,b,c]=[x/2,y/2,z/2].map(Math.sin);
  const [d,e,f]=[x/2,y/2,z/2].map(Math.cos);
  return {x:a*e*f+d*b*c,y:d*b*f-a*e*c,z:d*e*c+a*b*f,w:d*e*f-a*b*c};
}

function dimensions(shape) {
  if (shape.shape==='box') return {volume:shape.sizeM.reduce((a,b)=>a*b),halfY:shape.sizeM[1]/2};
  const {radiusM,heightM} = shape;
  return shape.shape==='sphere' ? {volume:4*Math.PI*radiusM**3/3,halfY:radiusM}
    : {volume:Math.PI*radiusM**2*heightM,halfY:Math.max(radiusM,heightM/2)};
}

export function createPlaygroundPhysics(rapier,world,bodies,spec) {
  const ground = spec.bodies.some(body=>body.id==='ground' && body.kind==='fixed') ? bodies.get('ground') : null;
  const actors = spec.bodies.filter(body=>body.kind==='dynamic').map(body=>{
    const shape=dimensions(body.collision);
    return {...shape,body:bodies.get(body.id),id:body.id,massKg:body.massKg};
  });
  const vehicle=actors.find(actor=>actor.id==='chassis') ?? actors[0];
  const authoredAnchor=spec.bodies.find(body=>body.id===vehicle?.id)?.positionM;
  const deviceBodies=[...bodies].filter(([id])=>id!=='ground').map(([,body])=>body);
  let active = null;
  let colliders = [], rollers = [];
  let wind = [0,0,0];
  let vehicleScale = 1;
  let originalGroundEnabled = !!ground;
  let spawn = null;
  let traffic=null,timeS=0,brakeMeter=null,braking=false,crosswalk=null,pedestrianMeter=null;
  const trafficBodies=new Map(),surfaceFriction=new Map();
  const surfaceSources=new Map();
  let contacts=null;
  const movingBodies=new Map(),movingSources=new Map();

  function updateMoving(immediate=false) {
    for (const [id,body] of movingBodies) {
      const item=unscaleWorldCollider(sampleCourseObject(movingSources.get(id),timeS,active.parameters),vehicleScale);
      const pose=vector(item.positionM),orientation=playgroundRotation(item.rotationRad);
      if (immediate) {body.setTranslation(pose,true);body.setRotation(orientation,true);}
      body.setNextKinematicTranslation(pose);
      body.setNextKinematicRotation(orientation);
    }
  }

  function updateTraffic() {
    const position=vehicle?.body.translation();
    const leadTest=active?.scenarioId==='lead-braking' && vehicle;
    const velocity=leadTest?vehicle.body.linvel():null;
    const sample=traffic?.update({timeS,vehicleVelocityMps:velocity?
      [velocity.x*vehicleScale,velocity.y*vehicleScale,velocity.z*vehicleScale]:undefined,
      vehiclePositionM:position?
      [position.x*vehicleScale,position.y*vehicleScale,position.z*vehicleScale]:undefined});
    const ids=new Set();
    for (const actor of sample?.actors??[]) {
      ids.add(actor.id);
      const item=unscaleWorldCollider(actor,vehicleScale);
      const rotation=playgroundRotation(item.rotationRad);
      let body=trafficBodies.get(actor.id);
      if (!body) {
        body=world.createRigidBody(rapier.RigidBodyDesc.kinematicPositionBased()
          .setTranslation(...item.positionM).setRotation(rotation));
        world.createCollider(rapier.ColliderDesc.cuboid(...item.sizeM.map(value=>value/2)).setFriction(.7).setCollisionGroups(SOLID_CONTACTS),body);
        trafficBodies.set(actor.id,body);
        if(leadTest)brakeMeter=createBrakeMeter({rapier,world,deviceBodies,vehicle:vehicle.body,leader:body,scale:vehicleScale});
        if(crosswalk&&vehicle)pedestrianMeter=createPedestrianMeter({rapier,world,deviceBodies,
          vehicle:vehicle.body,pedestrian:body,site:crosswalk,scale:vehicleScale});
      }
      if(leadTest)braking=actor.braking;
      body.setNextKinematicTranslation(vector(item.positionM));
      body.setNextKinematicRotation(rotation);
    }
    for (const [id,body] of trafficBodies) {
      if (ids.has(id)) continue;
      world.removeRigidBody(body);trafficBodies.delete(id);
    }
  }

  function placeVehicle(scenario,scale) {
    if (!vehicle) return;
    const {positionM,headingDeg}=scenario.spawn;
    const angle=headingDeg*Math.PI/360;
    const targetRotation=[0,Math.sin(angle),0,Math.cos(angle)];
    const currentAnchor=vectorArray(vehicle.body.translation());
    const deltaRotation=multiplyRotation(targetRotation,inverseRotation(rotationArray(vehicle.body.rotation())));
    const targetAnchor=add(unscalePosition(positionM,scale),rotate(targetRotation,authoredAnchor));
    for (const body of deviceBodies) {
      const position=add(targetAnchor,rotate(deltaRotation,sub(vectorArray(body.translation()),currentAnchor)));
      const orientation=multiplyRotation(deltaRotation,rotationArray(body.rotation()));
      body.setTranslation(vector(position),true);
      body.setRotation(rotation(orientation),true);
      body.setLinvel({x:0,y:0,z:0},true);
      body.setAngvel({x:0,y:0,z:0},true);
      body.resetForces(false);
      body.resetTorques(false);
    }
    spawn={scenarioId:scenario.id,zoneId:scenario.zoneId,positionM:[...positionM],headingDeg,vehicleScale:scale,
      chassisPositionM:targetAnchor.map(value=>value*scale),rotation:targetRotation,bodyCount:deviceBodies.length};
  }

  function remove() {
    contacts?.dispose();contacts=null;
    for (const collider of colliders) world.removeCollider(collider,true);
    for (const roller of rollers) world.removeRigidBody(roller.body);
    colliders = [];rollers = [];
    surfaceFriction.clear();surfaceSources.clear();
    for (const body of trafficBodies.values()) world.removeRigidBody(body);
    trafficBodies.clear();brakeMeter=null;braking=false;pedestrianMeter=null;
    for (const body of movingBodies.values()) world.removeRigidBody(body);
    movingBodies.clear();movingSources.clear();
    ground?.setEnabled(true);
    originalGroundEnabled=!!ground;
    for (const {body} of actors) body.resetForces(false);
  }

  function configure(value,guestTimeS=timeS,{reposition=false,trafficProfile}={}) {
    const next = normalizePlayground(value);
    // Ephemeral guided traffic is selected only by a paused placement.
    // Reject mismatches before discarding a live world or resetting motion.
    if(trafficProfile!==undefined && (trafficProfile!==crosswalkProfile||reposition!==true||
        next?.id!=='ground'||next.scenarioId!=='pedestrian-crosswalk'||next.vehicleScale!==10||!vehicle)){
      throw Object.assign(new TypeError('Traffic profile does not match the vehicle start.'),{code:'INVALID_GROUND_TRAFFIC'});
    }
    timeS=guestTimeS;
    const nextScale = normalizeVehicleScale(next?.vehicleScale);
    const place=next?.scenarioId && (reposition || active?.id!==next.id || active.scenarioId!==next.scenarioId);
    const keepWorldAnchor=vehicle && next && active?.id===next.id && nextScale!==vehicleScale && !place;
    const anchorShift=keepWorldAnchor ? vectorArray(vehicle.body.translation()).map(value=>value*(vehicleScale/nextScale-1)) : null;
    const scenario=place ? resolveCourseScenario(next.scenarioId,playgroundPreset(next.id)) : null;
    if (place && (!scenario.spawn || !Array.isArray(scenario.spawn.positionM) ||
      scenario.spawn.positionM.length!==3 || !scenario.spawn.positionM.every(Number.isFinite) ||
      !Number.isFinite(scenario.spawn.headingDeg))) {
      throw Object.assign(new TypeError('This scenario needs a valid vehicle starting pose.'),{code:'INVALID_PLAYGROUND'});
    }
    if (next?.id!==active?.id || nextScale!==vehicleScale) {
      remove();
      if (next) {
        try {
          const preset=playgroundPreset(next.id);
          const connectedGround=next.id==='ground' && preset.topology==='connected-road-network';
          originalGroundEnabled=!!ground && next.id!=='water' && !connectedGround && nextScale===1;
          for (const worldItem of preset.objects) {
            if (!worldItem.solid) continue;
            const item=unscaleWorldCollider(sampleCourseObject(worldItem,timeS,next.parameters),nextScale);
            if (originalGroundEnabled && ['test-pad','factory-yard'].includes(item.id)) continue;
            const shape = item.shape==='box' ? rapier.ColliderDesc.cuboid(...item.sizeM.map(n=>n/2))
              : rapier.ColliderDesc.cylinder(item.heightM/2,item.radiusM);
            shape.setFriction(item.friction??.72);
            if (item.motion||item.floating) {
              const body=world.createRigidBody(rapier.RigidBodyDesc.kinematicPositionBased()
                .setTranslation(...item.positionM).setRotation(playgroundRotation(item.rotationRad)));
              world.createCollider(shape,body);
              movingBodies.set(item.id,body);movingSources.set(item.id,worldItem);
            } else if (item.roller) {
              shape.setRotation(playgroundRotation(item.rotationRad));
              const desc=rapier.RigidBodyDesc.dynamic().setTranslation(...item.positionM).lockTranslations()
                .enabledRotations(true,false,false).setAngularDamping(.12).setCanSleep(false);
              const body=world.createRigidBody(desc);
              rollers.push({id:item.id,body});
              world.createCollider(shape.setMass(.17),body);
            } else {
              shape.setRotation(playgroundRotation(item.rotationRad));
              const collider=world.createCollider(shape.setTranslation(...item.positionM));
              colliders.push(collider);
              if (item.role==='road-surface') {
                surfaceFriction.set(collider,item.friction??.72);
                surfaceSources.set(collider,item);
              }
            }
          }
          ground?.setEnabled(originalGroundEnabled);
          if(connectedGround)contacts=createRoadContacts(rapier,world,spec,bodies,surfaceFriction.keys(),surfaceSources);
        } catch (error) {
          remove();active=null;
          throw error;
        }
      }
    }
    if (reposition || next?.id!==active?.id || next?.scenarioId!==active?.scenarioId || crosswalk&&nextScale!==vehicleScale) {
      // Do not sweep old kinematic actors back across the track on the next step.
      for (const body of trafficBodies.values()) world.removeRigidBody(body);
      trafficBodies.clear();brakeMeter=null;braking=false;pedestrianMeter=null;
      crosswalk=trafficProfile===crosswalkProfile?pedestrianSite(playgroundPreset('ground')):null;
      traffic=next?.id==='ground' && next.scenarioId ? createGroundTraffic({
        network:playgroundPreset('ground'),scenario:resolveCourseScenario(next.scenarioId,playgroundPreset('ground')),timeS,crosswalk,
      }) : null;
    }
    active = next;
    vehicleScale = nextScale;
    if (place) placeVehicle(scenario,nextScale);
    else if (anchorShift) {
      for (const body of deviceBodies) body.setTranslation(vector(add(vectorArray(body.translation()),anchorShift)),true);
      if (spawn) spawn={...spawn,vehicleScale:nextScale,
        chassisPositionM:vectorArray(vehicle.body.translation()).map(value=>value*nextScale)};
    }
    else if (!next?.scenarioId) spawn=null;
    wind = next ? playgroundWind(next.parameters).map(value=>value/vehicleScale) : [0,0,0];
    const grip=(1-.65*(next?.parameters.roadWetness??0))*(1-.55*(next?.parameters.snowIntensity??0));
    for (const [collider,friction] of surfaceFriction) collider.setFriction(friction*grip);
    if (active) updateMoving(true);
    updateTraffic();
    for (const {body} of actors) body.resetForces(false);
    const result=snapshot();
    return place && vehicle ? {...result,repositioned:true} : result;
  }

  function step(guestTimeS=timeS+(spec.stepSeconds??.005)) {
    brakeMeter?.sample(timeS,braking);
    pedestrianMeter?.sample(timeS);
    timeS=guestTimeS;
    if (active) updateMoving();
    updateTraffic();
    contacts?.step();
    if (!active || active.id==='ground' && !active.parameters.windSpeedMps) return;
    const parameters = active.parameters;
    for (const {body,halfY,volume,massKg} of actors) {
      body.resetForces(false);
      const {x,y,z}=body.translation(),velocity=body.linvel();
      const depth = active.id==='water' ? waterSample(parameters,[x*vehicleScale,(y-halfY)*vehicleScale,z*vehicleScale]).depthM : 0;
      const immersion = Math.min(1,depth/(2*halfY*vehicleScale));
      const density = 1.225*288.15/(273.15+parameters.temperatureC);
      const drag = .5*(density*(1-immersion)+1000*immersion)*volume**(2/3);
      const current = immersion ? parameters.currentMps*immersion/vehicleScale : 0;
      const [wx,,wz]=wind;
      const drift = [wx*(1-immersion)-velocity.x,-velocity.y,wz*(1-immersion)-current-velocity.z];
      const limit = massKg*45;
      const f = drift.map(n=>Math.max(-limit,Math.min(limit,drag*n*Math.abs(n))));
      const buoyancy = Math.min(massKg*78.48,1000*9.81*volume*immersion);
      body.addForce({x:f[0],y:f[1]+buoyancy,z:f[2]},true);
    }
  }

  function snapshot() {
    if (!active) return null;
    const {id,parameters}=active;
    const targets=traffic?.snapshot();
    if(pedestrianMeter){
      pedestrianMeter.sample(timeS);
      targets.crosswalk=pedestrianMeter.read();
    }
    if(brakeMeter){
      brakeMeter.sample(timeS,braking);
      targets.brake=brakeMeter.read();
    }
    const position=vehicle?.body.translation();
    const water=id==='water' && position ? waterSample(parameters,[position.x*vehicleScale,position.y*vehicleScale,position.z*vehicleScale]) : null;
    const rotation=vehicle?.body.rotation(),velocity=vehicle?.body.linvel();
    const worldVehicle=position ? scaleVehiclePose({positionM:[position.x,position.y,position.z],
      rotation:[rotation.x,rotation.y,rotation.z,rotation.w],linearVelocityMps:[velocity.x,velocity.y,velocity.z]},vehicleScale) : null;
    return {id,parameters,vehicleScale,source:'rigid-body-course',solidObjects:colliders.length+rollers.length+movingBodies.size+(originalGroundEnabled?1:0),
      ...(targets?{traffic:targets}:{}),
      ...(contacts?{planarWheelContacts:contacts.active()}:{}),
      ...(movingSources.size?{movingTargets:[...movingSources.values()].map(item=>{
        const {positionM,rotationRad,velocityMps}=sampleCourseObject(item,timeS,parameters);
        return {id:item.id,positionM,rotationRad,velocityMps};
      })}:{}),
      ...(spawn ? {spawn} : {}),
      ...(worldVehicle ? {worldVehicle} : {}),
      rollers:rollers.map(({id,body})=>({id,speedRadS:body.angvel().x})),water};
  }

  return {configure,step,snapshot};
}
