import {activeVehicleParts,horizontalExtent,vehicleContact} from './road-brake-meter.js';

export const crosswalkProfile='crosswalk-yield';

// Read the actual approach stripe, stop paint and curbs. The town zone's
// origin is the middle of the junction, twelve metres past the zebra.
export function pedestrianSite(network){
  const zone=network.zones.find(item=>item.id==='town');
  const road=network.roads.find(item=>item.id==='urban-main');
  const paint=id=>network.objects.find(item=>item.id==='town-signal-urban-main-'+id);
  const stripe=paint('zebra-6'),line=paint('stop-line');
  const [laneX]=zone.spawn.positionM;
  const centre=road.pointsM[0][0],roadLeft=centre-road.widthM/2,roadRight=centre+road.widthM/2;
  return {laneX,laneLeft:laneX-road.laneWidthM/2,laneRight:laneX+road.laneWidthM/2,
    roadLeft,roadRight,startX:roadLeft-.35,endX:roadRight+.35,
    crossingZ:stripe.positionM[2],lineZ:line.positionM[2]+line.sizeM[2]/2};
}

// The pedestrian walks along +X. The vehicle approaches along -Z. The
// overlap is the forward-looking interval during which both moving boxes
// would occupy the same XZ area if the car continued at its current speed.
function projectedOverlap(bounds,pedestrian,forwardMps){
  if(forwardMps<=0||pedestrian.speedMps<=0)return 0;
  const enterX=(bounds.left-pedestrian.right)/pedestrian.speedMps;
  const leaveX=(bounds.right-pedestrian.left)/pedestrian.speedMps;
  const enterZ=(bounds.front-pedestrian.near)/forwardMps;
  const leaveZ=(bounds.rear-pedestrian.far)/forwardMps;
  return Math.max(0,Math.min(leaveX,leaveZ)-Math.max(0,enterX,enterZ));
}

export function createPedestrianMeter({rapier,world,vehicle,deviceBodies,pedestrian,site,scale}){
  const parts=activeVehicleParts(world,deviceBodies);
  if(!parts.size)return null;
  const walker=pedestrian.collider(0);
  const halfX=horizontalExtent(rapier,walker,'x')*scale,halfZ=horizontalExtent(rapier,walker,'z')*scale;
  let last=null,trigger=null,responseS=null,stop=null,collision=false;
  let enteredS=null,exitedS=null,clearedS=null,maxYieldSpeedMps=0;
  let minGapM=Infinity,minLineGapM=Infinity,minLaneClearanceM=Infinity;
  function sample(timeS){
    if(last?.timeS===timeS)return;
    const p=vehicle.translation(),v=vehicle.linvel();
    const speedMps=Math.hypot(v.x,v.z)*scale;
    const distanceM=last?last.distanceM+scale*Math.hypot(p.x-last.x,p.z-last.z):0;
    const q=walker.translation(),pedestrianX=q.x*scale;
    const pedestrianSpeedMps=pedestrian.linvel().x*scale;
    const target={left:pedestrianX-halfX,right:pedestrianX+halfX,near:q.z*scale+halfZ,
      far:q.z*scale-halfZ,speedMps:pedestrianSpeedMps};
    const bounds={front:Infinity,rear:-Infinity,left:Infinity,right:-Infinity};
    for(const part of parts.values()){
      const centre=part.translation(),x=horizontalExtent(rapier,part,'x'),z=horizontalExtent(rapier,part,'z');
      bounds.front=Math.min(bounds.front,(centre.z-z)*scale);
      bounds.rear=Math.max(bounds.rear,(centre.z+z)*scale);
      bounds.left=Math.min(bounds.left,(centre.x-x)*scale);
      bounds.right=Math.max(bounds.right,(centre.x+x)*scale);
    }
    const lineGapM=bounds.front-site.lineZ;
    minLineGapM=Math.min(minLineGapM,lineGapM);
    minLaneClearanceM=Math.min(minLaneClearanceM,bounds.left-site.laneLeft,site.laneRight-bounds.right);
    // A conservative clearance between projected physical envelopes.
    // Narrow-phase Rapier contacts are checked independently every step.
    const gapM=Math.hypot(Math.max(0,target.left-bounds.right,bounds.left-target.right),
      Math.max(0,bounds.front-target.near,target.far-bounds.rear));
    minGapM=Math.min(minGapM,gapM);
    collision||=vehicleContact(world,parts,walker);
    if(target.right>=site.laneLeft)enteredS??=timeS;
    if(target.left>=site.laneRight)exitedS??=timeS;
    if(target.left>=site.roadRight)clearedS??=timeS;
    if(enteredS!==null)maxYieldSpeedMps=Math.max(maxYieldSpeedMps,speedMps);
    const overlapS=projectedOverlap(bounds,target,-v.z*scale);
    if(!trigger && lineGapM>0 && lineGapM<=1.25 && overlapS>=.1 && enteredS===null){
      trigger={timeS,lineGapM,speedMps,pedestrianX,pedestrianSpeedMps,overlapS};
    }
    if(trigger){
      if(speedMps<=trigger.speedMps*.9)responseS??=timeS;else responseS=null;
      if(speedMps<=.06)stop??={timeS,distanceM};else stop=null;
    }
    last={timeS,distanceM,lineGapM,pedestrianX,pedestrianSpeedMps,x:p.x,z:p.z};
  }
  function read(){
    const {timeS,distanceM,lineGapM,pedestrianX,pedestrianSpeedMps}=last;
    return {source:'rapier-crosswalk',timeS,distanceM,lineGapM,pedestrianX,pedestrianSpeedMps,
      trigger:trigger&&{...trigger},responseS,stop:stop&&{...stop},enteredS,exitedS,clearedS,
      maxYieldSpeedMps,minLineGapM,minLaneClearanceM,minGapM,collision};
  }
  return {sample,read};
}
