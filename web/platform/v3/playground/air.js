import {normalizePlayground,playgroundPreset,playgroundWind} from './presets.js';
import {sampleCourseObject} from './object-motion.js';

// StampFly integrates in native NED metres. The visible campus is Y-up and may
// magnify the vehicle. Contacts use a propeller-envelope sphere against the same
// rotated primitive proxies as the scene, rather than axis-aligned optical walls.
const ned=([x,y,z])=>[-z,x,-y];
const scene=([north,east,down])=>[east,-down,-north];
const propellerRadiusM=.058;
const add=(a,b)=>a.map((value,axis)=>value+b[axis]);
const sub=(a,b)=>a.map((value,axis)=>value-b[axis]);

function matrix([x=0,y=0,z=0]=[]) {
  const [a,b,c]=[x,y,z].map(Math.cos),[d,e,f]=[x,y,z].map(Math.sin);
  // Three.js XYZ Euler matrix, row major.
  return [b*c,-b*f,e,a*f+d*c*e,a*c-d*e*f,-b*d,d*f-a*c*e,d*c+a*e*f,a*b];
}
const local=(m,p)=>[m[0]*p[0]+m[3]*p[1]+m[6]*p[2],
  m[1]*p[0]+m[4]*p[1]+m[7]*p[2],m[2]*p[0]+m[5]*p[1]+m[8]*p[2]];
const world=(m,p)=>[m[0]*p[0]+m[1]*p[1]+m[2]*p[2],
  m[3]*p[0]+m[4]*p[1]+m[5]*p[2],m[6]*p[0]+m[7]*p[1]+m[8]*p[2]];

function compiled(item,scale) {
  const orientation=matrix(item.rotationRad),center=item.positionM.map(value=>value/scale);
  const half=item.shape==='box'?item.sizeM.map(value=>value/(scale*2))
    :[item.radiusM/scale,item.heightM/(2*scale),item.radiusM/scale];
  const extent=half.map((_,row)=>half.reduce((sum,value,column)=>sum+Math.abs(orientation[row*3+column])*value,0));
  return {id:item.id,center,half,orientation,extent,shape:item.shape,
    velocity:(item.velocityMps??[0,0,0]).map(value=>value/scale)};
}

function slab(origin,direction,half,maxDistance) {
  let near=0,far=maxDistance;
  for(let axis=0;axis<3;axis++) {
    if(Math.abs(direction[axis])<1e-10) {
      if(Math.abs(origin[axis])>half[axis])return null;
      continue;
    }
    const a=(-half[axis]-origin[axis])/direction[axis],b=(half[axis]-origin[axis])/direction[axis];
    near=Math.max(near,Math.min(a,b));far=Math.min(far,Math.max(a,b));
    if(near>far)return null;
  }
  return near;
}

function cylinderRange(origin,direction,half,maxDistance) {
  const radius=half[0],height=half[1],hits=[];
  const a=direction[0]**2+direction[2]**2,b=2*(origin[0]*direction[0]+origin[2]*direction[2]);
  const c=origin[0]**2+origin[2]**2-radius**2,discriminant=b*b-4*a*c;
  if(a>1e-12 && discriminant>=0)for(const sign of [-1,1]) {
    const distance=(-b+sign*Math.sqrt(discriminant))/(2*a),y=origin[1]+direction[1]*distance;
    if(distance>=0 && distance<=maxDistance && Math.abs(y)<=height)hits.push(distance);
  }
  if(Math.abs(direction[1])>1e-10)for(const sign of [-1,1]) {
    const distance=(sign*height-origin[1])/direction[1];
    if(distance>=0 && distance<=maxDistance &&
      (origin[0]+direction[0]*distance)**2+(origin[2]+direction[2]*distance)**2<=radius**2)hits.push(distance);
  }
  return hits.length?Math.min(...hits):null;
}

function separate(relative,velocity,normal,penetration) {
  const inward=velocity.reduce((value,component,axis)=>value+component*normal[axis],0);
  for(let axis=0;axis<3;axis++) {
    relative[axis]+=normal[axis]*(penetration+.00001);
    if(inward<0)velocity[axis]-=inward*normal[axis];
  }
}

function boxContact(relative,velocity,half) {
  const delta=relative.map((value,axis)=>value-Math.max(-half[axis],Math.min(half[axis],value)));
  const distance=Math.hypot(...delta);
  if(distance>=propellerRadiusM)return false;
  if(distance>1e-10)separate(relative,velocity,delta.map(value=>value/distance),propellerRadiusM-distance);
  else {
    const depth=relative.map((value,axis)=>half[axis]+propellerRadiusM-Math.abs(value));
    const axis=depth.indexOf(Math.min(...depth)),normal=[0,0,0];
    normal[axis]=Math.sign(relative[axis])||-Math.sign(velocity[axis])||1;
    separate(relative,velocity,normal,depth[axis]);
  }
  return true;
}

function cylinderContact(relative,velocity,half) {
  const radial=Math.hypot(relative[0],relative[2]),ratio=radial>half[0]?half[0]/radial:1;
  const delta=[relative[0]*(1-ratio),relative[1]-Math.max(-half[1],Math.min(half[1],relative[1])),relative[2]*(1-ratio)];
  const distance=Math.hypot(...delta);
  if(distance>=propellerRadiusM)return false;
  if(distance>1e-10)separate(relative,velocity,delta.map(value=>value/distance),propellerRadiusM-distance);
  else {
    const cap=half[1]+propellerRadiusM-Math.abs(relative[1]),side=half[0]+propellerRadiusM-radial;
    const normal=cap<side?[0,Math.sign(relative[1])||-Math.sign(velocity[1])||1,0]
      :radial>1e-10?[relative[0]/radial,0,relative[2]/radial]:[1,0,0];
    separate(relative,velocity,normal,Math.min(cap,side));
  }
  return true;
}

export function createAirPlayground(config,{preset=playgroundPreset('air')}={}) {
  const active=normalizePlayground(config);
  if(active?.id!=='air')return null;
  const scale=active.vehicleScale??1;
  const selected=preset.objects.filter(item=>item.solid && !['factory-yard','air-campus-ground'].includes(item.id) &&
    (!item.scenarioIds || item.scenarioIds.includes(active.scenarioId)));
  const moving=selected.filter(item=>item.motion || item.floating),fixed=selected.filter(item=>!item.motion && !item.floating)
    .map(item=>compiled(item,scale));
  let sampledTimeS=null,sampled=fixed;
  function obstacles(timeS=0) {
    if(sampledTimeS!==timeS) {
      sampledTimeS=timeS;
      sampled=moving.length?[...fixed,...moving.map(item=>compiled(sampleCourseObject(item,timeS,active.parameters),scale))]:fixed;
    }
    return sampled;
  }
  const windNed=ned(playgroundWind(active.parameters)).map(value=>value/scale);
  const airDensityRatio=288.15/(273.15+active.parameters.temperatureC);
  function contact(position,velocity,timeS=0) {
    let point=scene(position),rate=scene(velocity),collided=false;
    for(const item of obstacles(timeS)) {
      const delta=sub(point,item.center);
      if(delta.some((value,axis)=>Math.abs(value)>item.extent[axis]+propellerRadiusM))continue;
      const relative=local(item.orientation,delta),localRate=local(item.orientation,sub(rate,item.velocity));
      const touching=item.shape==='box'?boxContact(relative,localRate,item.half):cylinderContact(relative,localRate,item.half);
      if(!touching)continue;
      point=add(item.center,world(item.orientation,relative));
      rate=add(item.velocity,world(item.orientation,localRate));collided=true;
    }
    if(collided) {
      ned(point).forEach((value,index)=>position[index]=value);
      ned(rate).forEach((value,index)=>velocity[index]=value);
    }
    return collided;
  }
  function range(origin,direction,maxDistance,timeS=0) {
    const start=scene(origin),ray=scene(direction);
    let closest=maxDistance+1;
    for(const item of obstacles(timeS)) {
      const delta=sub(start,item.center);
      if(slab(delta,ray,item.extent,Math.min(closest,maxDistance))===null)continue;
      const localStart=local(item.orientation,delta),localRay=local(item.orientation,ray);
      const hit=item.shape==='box'?slab(localStart,localRay,item.half,maxDistance)
        :cylinderRange(localStart,localRay,item.half,maxDistance);
      if(hit!==null && hit>0)closest=Math.min(closest,hit);
    }
    return closest<=maxDistance?closest:null;
  }
  return {windNed,airDensityRatio,contact,range,
    reading:{...active,source:'stampfly-bounded-obstacles',solidObjects:selected.length,
      movingObjects:moving.length,rangeFrame:'native-device-metres',worldDistanceScale:active.vehicleScale,
      collisionApproximation:'propeller-envelope sphere against rotated primitive proxies'}};
}
