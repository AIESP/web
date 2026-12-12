import {add, dot, inverseRotation, rotate, rotationArray, sub, vector, vectorArray} from '../system/product-plant-math.js';

// A rolling cylinder against a box can pick a different pressure centre
// depending on the size of the remote edges of the box. For a wheel fully
// inside a single road face we can solve the very same face analytically.
// Leave all other shapes, the tyre geometry, and the applied torque intact.
const SOLID=1, PAVEMENT=2, ROLLING=4, PLANE=8;
const groups=(membership,filter)=>(membership<<16)|filter;
export const SOLID_CONTACTS=groups(SOLID,0xffff);
const ROAD_CONTACTS=groups(PAVEMENT,0xffff^ROLLING);
const WHEEL_CONTACTS=groups(ROLLING,0xffff^PAVEMENT);
const PLANE_CONTACTS=groups(PLANE,ROLLING);
const ROAD_QUERY=groups(SOLID,PAVEMENT);
const up=[0,1,0];

function rollingBodies(rapier,spec,bodies) {
  const byId=new Map(spec.bodies.map(item=>[item.id,item]));
  const wheels=new Map();
  for(const joint of spec.joints??[]){
    if(joint.kind!=='revolute')continue;
    const child=byId.get(joint.childId),parent=byId.get(joint.parentId);
    const shape=child?.collision;
    if(!parent||child?.kind!=='dynamic'||child.contactEnabled===false||shape?.shape!=='cylinder')continue;
    const axis=rotate(parent.rotation,joint.axis);
    const local=rotate(shape.rotation,up),cylinderAxis=rotate(child.rotation,local);
    if(Math.abs(dot(axis,cylinderAxis))<.99999)continue;
    // Eccentric rollers and cranks must use their actual contacts.
    const offset=sub(joint.childAnchorM,shape.positionM),axial=dot(offset,local);
    if(Math.hypot(...sub(offset,local.map(v=>v*axial)))>1e-5)continue;
    const body=bodies.get(child.id),collider=body?.collider(0);
    if(!collider||collider.collisionGroups()!==0xffffffff)continue;
    const radius=Math.hypot(shape.radiusM,shape.heightM/2);
    wheels.set(child.id,{id:child.id,body,collider,radius,offset:shape.positionM,
      query:new rapier.Ball(radius),tile:null});
  }
  return [...wheels.values()];
}

function roadFace(collider) {
  const center=vectorArray(collider.translation()),rotation=rotationArray(collider.rotation());
  const normal=rotate(rotation,up);
  if(normal[1]<.5)return null;
  const half=vectorArray(collider.halfExtents());
  const top=add(center,normal.map(value=>value*half[1]));
  return {collider,center,half,top,normal,inverse:inverseRotation(rotation)};
}

export function createRoadContacts(rapier,world,spec,bodies,surfaces) {
  const wheels=rollingBodies(rapier,spec,bodies);
  if(!wheels.length)return null;
  const faces=new Map(),changed=[];
  for(const collider of surfaces){
    const face=roadFace(collider);
    if(face)faces.set(collider.handle,face);
  }
  if(!faces.size)return null;
  // This world is owned by the product plant. A disabled collision mask
  // (e.g. visual links) must remain disabled. Restore masks on course exit.
  world.forEachCollider(collider=>{
    if(collider.collisionGroups()!==0xffffffff)return;
    changed.push(collider);
    collider.setCollisionGroups(faces.has(collider.handle)?ROAD_CONTACTS:SOLID_CONTACTS);
  });
  let patch=null,face=null;
  function support(wheel){
    const {body,radius,offset,query}=wheel;
    const center=add(vectorArray(body.translation()),rotate(rotationArray(body.rotation()),offset));
    const travel=spec.stepSeconds*(Math.hypot(...vectorArray(body.linvel()))+
      Math.hypot(...offset)*Math.hypot(...vectorArray(body.angvel())));
    if(travel>radius*.5)return null;
    const margin=radius+travel+.002;
    query.radius=margin;
    let candidate=null,overlap=false;
    world.intersectionsWithShape(vector(center),{x:0,y:0,z:0,w:1},query,collider=>{
      const tile=faces.get(collider.handle);
      if(!tile)return true;
      if(candidate){overlap=true;return false;}
      candidate=tile;
      return true;
    },undefined,ROAD_QUERY);
    if(!candidate||overlap)return null;
    const {inverse,half}=candidate;
    const [x,y,z]=rotate(inverse,sub(center,candidate.center));
    // Preserve the finite box at curbs, seams, ends and the underside
    // of a bridge. Include the swept distance to the next physics step.
    if(y<=half[1]||Math.abs(x)+margin>=half[0]||Math.abs(z)+margin>=half[2])return null;
    return candidate;
  }
  function setFace(next){
    if(next!==face){
      if(patch)world.removeCollider(patch,true);
      face=next;
      patch=next?world.createCollider(new rapier.ColliderDesc(new rapier.HalfSpace(vector(next.normal)))
        .setTranslation(...next.top).setCollisionGroups(PLANE_CONTACTS)):null;
    }
    if(patch&&patch.friction()!==next.collider.friction())patch.setFriction(next.collider.friction());
  }
  return {
    step(){
      const tiles=wheels.map(support);
      // A single shared plane only contacts the tyres on that same tile.
      // Other wheels still meet finite road geometry, including ramps.
      setFace(tiles.includes(face)&&face?face:tiles.find(Boolean)??null);
      wheels.forEach((wheel,i)=>{
        const tile=tiles[i]===face?face:null;
        if(tile===wheel.tile)return;
        wheel.tile=tile;
        wheel.collider.setCollisionGroups(tile?WHEEL_CONTACTS:SOLID_CONTACTS);
      });
    },
    active:()=>wheels.filter(wheel=>wheel.tile).map(wheel=>wheel.id),
    dispose(){
      setFace(null);
      for(const collider of changed)if(collider.isValid())collider.setCollisionGroups(0xffffffff);
    }
  };
}
