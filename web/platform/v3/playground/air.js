import {normalizePlayground,playgroundPreset,playgroundWind} from './presets.js';

// StampFly integrates in its native NED frame. The preset uses X-right,
// Y-up, -Z-forward. Axis-aligned obstacle volumes are a coarse contact model.
const ned = ([x,y,z])=>[-z,x,-y];
const scene = ([north,east,down])=>[east,-down,-north];
const propellerRadiusM = .058;
const obstacles = playgroundPreset('air').objects
  .filter(item=>item.solid && item.id!=='factory-yard')
  .map(item=>{
    const half = item.shape==='box' ? item.sizeM.map(size=>size/2) : [item.radiusM,item.heightM/2,item.radiusM];
    return {center:item.positionM,half};
  });

export function createAirPlayground(config) {
  const active=normalizePlayground(config);
  if (active?.id!=='air') return null;
  const windNed=ned(playgroundWind(active.parameters));
  const airDensityRatio=288.15/(273.15+active.parameters.temperatureC);
  function contact(position,velocity) {
    const point=scene(position),rate=scene(velocity);
    let collided=false;
    for (const {center,half} of obstacles) {
      const relative=point.map((n,i)=>n-center[i]);
      const overlap=relative.map((n,i)=>half[i]+propellerRadiusM-Math.abs(n));
      if (overlap.some(n=>n<=0)) continue;
      const axis=overlap.indexOf(Math.min(...overlap));
      const sign=Math.sign(relative[axis]) || -Math.sign(rate[axis]) || 1;
      point[axis]+=sign*(overlap[axis]+.00001);
      if (rate[axis]*sign<0) rate[axis]=0;
      collided=true;
    }
    if (collided) {
      ned(point).forEach((value,index)=>position[index]=value);
      ned(rate).forEach((value,index)=>velocity[index]=value);
    }
    return collided;
  }
  function range(origin,direction,maxDistance) {
    const start=scene(origin),ray=scene(direction);
    let closest=maxDistance+1;
    for (const {center,half} of obstacles) {
      let near=0,far=maxDistance;
      for (let i=0;i<3;i++) {
        const low=center[i]-half[i]-start[i],high=center[i]+half[i]-start[i];
        if (Math.abs(ray[i])<1e-8) {
          if (low>0 || high<0) {near=Infinity;break;}
          continue;
        }
        const a=low/ray[i],b=high/ray[i];
        near=Math.max(near,Math.min(a,b));
        far=Math.min(far,Math.max(a,b));
        if (far<near) break;
      }
      if (near<=far && near>0) closest=Math.min(closest,near);
    }
    return closest<=maxDistance?closest:null;
  }
  return {windNed,airDensityRatio,contact,range,
    reading:{...active,source:'stampfly-bounded-obstacles',solidObjects:obstacles.length}};
}
