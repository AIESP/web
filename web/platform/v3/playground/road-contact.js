import {add, dot, inverseRotation, rotate, rotationArray, scale, sub, vector, vectorArray} from '../system/product-plant-math.js';

// A rolling cylinder against a box can pick a different pressure centre
// depending on the size of the remote edges of the box. For a wheel fully
// on the deck we can solve the same face analytically. Keep the tyres,
// applied torques, obstacles and finite pavement edges in the solver.
const SOLID=1, PAVEMENT=2, ROLLING=4;
const groups=(membership,filter)=>(membership<<16)|filter;
export const SOLID_CONTACTS=groups(SOLID,0xffff);
const ROAD_CONTACTS=groups(PAVEMENT,0xffff^ROLLING);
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

function roadFace(collider,source) {
  const center=vectorArray(collider.translation()),rotation=rotationArray(collider.rotation());
  const normal=rotate(rotation,up);
  if(normal[1]<.5)return null;
  const half=vectorArray(collider.halfExtents());
  const top=add(center,normal.map(value=>value*half[1]));
  const deck=!!source?.roadId&&source.id?.startsWith(source.roadId+'-surface-');
  return {collider,center,half,top,normal,inverse:inverseRotation(rotation),deck,roadId:source?.roadId,
    across:rotate(rotation,[1,0,0]),along:rotate(rotation,[0,0,1])};
}

// The service and parking aprons extend under their own access roads.
// A tyre fully supported by one flat face must not also be pushed by a
// duplicate deck at the same height. Retain finite contacts for edges,
// different roads, slopes, steps and patches with different friction.
function sharedApron(face,tiles){
  return !!face.roadId && tiles.some(tile=>tile.deck!==face.deck) &&
    tiles.every(tile=>tile.roadId===face.roadId &&
      Math.abs(tile.normal[0])<1e-6 && Math.abs(tile.normal[2])<1e-6 &&
      Math.abs(tile.top[1]-face.top[1])<1e-6 &&
      tile.collider.friction()===face.collider.friction());
}

// Cover the entire swept square in the tangent plane. Each road tile gives
// a longitudinal interval where both sides of the square fit inside that
// tile. Merging these intervals proves support across internal tessellation
// seams without bridging holes or extending a slab past a side or end.
function continuousDeck(anchor,tiles,center,margin) {
  if(!anchor.deck)return false;
  const origin=sub(center,scale(anchor.normal,dot(sub(center,anchor.top),anchor.normal)));
  const spans=[];
  for(const tile of tiles){
    if(!tile.deck||tile.collider.friction()!==anchor.collider.friction()||
        dot(anchor.normal,tile.normal)<.9999||dot(anchor.along,tile.along)<.99)return false;
    const offset=sub(origin,tile.top);
    // Allow a gently changing grade, never a step between parallel decks.
    const slope=Math.hypot(...sub(anchor.normal,tile.normal));
    if(Math.abs(dot(offset,tile.normal))>1e-5+slope*Math.max(margin,tile.half[0]))return false;
    let lo=-margin,hi=margin;
    for(const [axis,half] of [[tile.across,tile.half[0]],[tile.along,tile.half[2]]]){
      const remaining=half-margin*Math.abs(dot(axis,anchor.across));
      const p=dot(offset,axis),d=dot(anchor.along,axis);
      if(remaining<=0)return false;
      if(Math.abs(d)<1e-7){
        if(Math.abs(p)>remaining)return false;
      }else{
        const a=(-remaining-p)/d,b=(remaining-p)/d;
        lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));
      }
    }
    if(lo<hi)spans.push([lo,hi]);
  }
  let edge=-margin;
  for(const [lo,hi] of spans.sort((a,b)=>a[0]-b[0])){
    if(lo>edge+1e-7)return false;
    edge=Math.max(edge,hi);
  }
  return edge>=margin;
}

function samePlane(a,b){
  return a===b||a.collider.friction()===b.collider.friction()&&
    Math.hypot(...sub(a.normal,b.normal))<1e-6&&Math.abs(dot(sub(a.top,b.top),a.normal))<1e-6;
}

export function createRoadContacts(rapier,world,spec,bodies,surfaces,sources) {
  const wheels=rollingBodies(rapier,spec,bodies);
  if(!wheels.length)return null;
  const faces=new Map(),changed=[];
  for(const collider of surfaces){
    const face=roadFace(collider,sources?.get(collider));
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
  function support(wheel){
    const {body,radius,offset,query}=wheel;
    const center=add(vectorArray(body.translation()),rotate(rotationArray(body.rotation()),offset));
    const travel=spec.stepSeconds*(Math.hypot(...vectorArray(body.linvel()))+
      Math.hypot(...offset)*Math.hypot(...vectorArray(body.angvel())));
    if(travel>radius*.5)return null;
    const margin=radius+travel+.002;
    query.radius=margin;
    let candidate=null,depth=-Infinity;
    const collect=size=>{
      query.radius=size;
      const tiles=[];
      world.intersectionsWithShape(vector(center),{x:0,y:0,z:0,w:1},query,collider=>{
        const tile=faces.get(collider.handle);
        if(tile)tiles.push(tile);
        return true;
      },undefined,ROAD_QUERY);
      return tiles;
    };
    const touching=collect(margin);
    for(const tile of touching){
      const [x,y,z]=rotate(tile.inverse,sub(center,tile.center));
      const clearance=Math.min(tile.half[0]-Math.abs(x),tile.half[2]-Math.abs(z));
      if(y<=tile.half[1]||clearance<0||clearance<=depth)continue;
      candidate=tile;depth=clearance;
    }
    if(!candidate)return null;
    if(depth>margin && (touching.length===1||sharedApron(candidate,touching)))return candidate;
    if(!candidate.deck)return null;
    return continuousDeck(candidate,collect(Math.sqrt(3)*margin),center,margin)?candidate:null;
  }
  // Rapier has 16 collision layers. Reserve three for ordinary geometry,
  // pavement and tyres. A wheel only sees the half-space supporting it.
  // Wheels on one plane can share it. Excess planes use the finite deck.
  const patches=new Map();
  function setPatches(tiles){
    const selected=tiles.map(tile=>tile&&[...patches.keys()].find(face=>samePlane(face,tile))||tile);
    for(const [face,{patch}] of patches){
      if(!selected.includes(face)){world.removeCollider(patch,true);patches.delete(face);}
    }
    const slots=new Set([...patches.values()].map(({mask})=>mask));
    wheels.forEach((wheel,i)=>{
      const tile=selected[i];
      let entry=patches.get(tile);
      if(tile&&!entry){
        let mask=8;
        while(slots.has(mask))mask*=2;
        if(mask<0x10000){
          const patch=world.createCollider(new rapier.ColliderDesc(new rapier.HalfSpace(vector(tile.normal)))
            .setTranslation(...tile.top).setCollisionGroups(groups(mask,ROLLING)));
          entry={mask,patch};patches.set(tile,entry);slots.add(mask);
        }
      }
      if(entry&&entry.patch.friction()!==tile.collider.friction())entry.patch.setFriction(tile.collider.friction());
      if(entry===wheel.tile)return;
      wheel.tile=entry;
      wheel.collider.setCollisionGroups(entry?groups(ROLLING,SOLID|ROLLING|entry.mask):SOLID_CONTACTS);
    });
  }
  return {
    step(){setPatches(wheels.map(support));},
    active:()=>wheels.filter(wheel=>wheel.tile).map(wheel=>wheel.id),
    dispose(){
      for(const {patch} of patches.values())world.removeCollider(patch,true);
      for(const collider of changed)if(collider.isValid())collider.setCollisionGroups(0xffffffff);
    }
  };
}
