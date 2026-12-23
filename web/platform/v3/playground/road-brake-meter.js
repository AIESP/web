// Horizontal support of an articulated collision primitive. Wheel crowns
// can extend beyond the chassis box. Disabled visual links are excluded.
export function horizontalExtent(rapier,collider,axis){
  const kind=collider.shapeType();
  if(kind===rapier.ShapeType.Ball)return collider.radius();
  const {x,y,z,w}=collider.rotation();
  // +X or +Z in the collider's own coordinates.
  const [a,b,c]=axis==='x'?[1-2*(y*y+z*z),2*(x*y-w*z),2*(x*z+w*y)]:
    [2*(x*z-w*y),2*(y*z+w*x),1-2*(x*x+y*y)];
  if(kind===rapier.ShapeType.Cylinder)return collider.halfHeight()*Math.abs(b)+collider.radius()*Math.hypot(a,c);
  const half=collider.halfExtents();
  return half.x*Math.abs(a)+half.y*Math.abs(b)+half.z*Math.abs(c);
}

export function activeVehicleParts(world,deviceBodies){
  // A paused placement updates the bodies first. Sync their existing
  // colliders for the initial sample without advancing the physics clock.
  world.propagateModifiedBodyPositionsToColliders();
  const parts=new Map();
  for(const body of deviceBodies){
    for(let i=0;i<body.numColliders();i++){
      const part=body.collider(i);
      if(part.collisionGroups())parts.set(part.handle,part);
    }
  }
  return parts;
}

export function vehicleContact(world,parts,target){
  let hit=false;
  world.contactPairsWith(target,other=>{
    if(!parts.has(other.handle))return;
    world.contactPair(target,other,manifold=>{
      for(let i=0;i<manifold.numContacts();i++){
        if(manifold.contactDist(i)<=0||manifold.contactImpulse(i)>0)hit=true;
      }
    });
  });
  return hit;
}

// Sample the completed physics tick, including contacts that disappear before
// the next browser update. Observations never apply forces or set poses.
export function createBrakeMeter({rapier,world,vehicle,deviceBodies,leader,scale}){
  const parts=activeVehicleParts(world,deviceBodies);
  if(!parts.size)return null;
  const rear=leader.collider(0),originZ=leader.translation().z;
  let collision=false,last=null,minGapM=Infinity,trigger=null,responseS=null,stop=null;
  function sample(timeS,braking){
    if(last?.timeS===timeS)return;
    const p=vehicle.translation(),v=vehicle.linvel();
    const speedMps=Math.hypot(v.x,v.z)*scale;
    const leadZ=leader.translation().z;
    const leadTravelM=(leadZ-originZ)*scale,leadSpeedMps=leader.linvel().z*scale;
    let front=-Infinity;
    for(const part of parts.values())front=Math.max(front,part.translation().z+horizontalExtent(rapier,part,'z'));
    const gapM=(leadZ-rear.halfExtents().z-front)*scale;
    minGapM=Math.min(gapM,minGapM);
    collision||=vehicleContact(world,parts,rear);
    const distanceM=last?last.distanceM+scale*Math.hypot(p.x-last.x,p.z-last.z):0;
    last={timeS,x:p.x,z:p.z,distanceM,gapM,leadTravelM,leadSpeedMps};
    if(!braking)return;
    trigger??={timeS,distanceM,gapM,speedMps,leadTravelM,leadSpeedMps};
    // Discard transient dips. Only the sustained reduction leading to the
    // final stop counts as a response.
    if(speedMps<=.9*trigger.speedMps)responseS??=timeS;
    else responseS=null;
    if(speedMps<=.06)stop??={timeS,distanceM};
    else stop=null;
  }
  function read(){
    const {timeS,distanceM,gapM,leadTravelM,leadSpeedMps}=last;
    return {source:'rapier-longitudinal',timeS,distanceM,gapM,minGapM,leadTravelM,leadSpeedMps,collision,
      trigger:trigger&&{...trigger},responseS,stop:stop&&{...stop}};
  }
  return {sample,read};
}
