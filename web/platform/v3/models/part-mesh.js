import * as THREE from '../../vendor/three.module.min.js';

import {extrusionMesh} from './sketch-mesh.js';

// Each part owns a single geometry, with normals split only at sharp edges.
// Fixed angular budgets also apply to small parts and hostile import sizes.
function surface(){
  const positions=[],normals=[],indices=[];
  return {
    vertex(point,normal){
      const i=positions.length/3;
      positions.push(...point);normals.push(...normal);
      return i;
    },
    triangle(a,b,c){indices.push(a,b,c);},
    quad(a,b,c,d){indices.push(a,b,d,b,c,d);},
    geometry(){
      const geometry=new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
      geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
      geometry.setIndex(indices);
      return geometry;
    },
  };
}

function roundedBox(size,r){
  if(r<=Math.max(...size)*1e-6)return new THREE.BoxGeometry(...size);
  const half=size.map(n=>n/2),core=half.map(n=>Math.max(0,n-r));
  // Project the six gridded faces onto the box offset from its inner core.
  // Matching edge samples and analytic normals remove seams at the corners.
  const steps=5;
  const samples=core.map((c,i)=>{
    const row=[half[i]];
    for(let k=steps-1;k>0;k--)row.push(c+r*Math.tan(k*Math.PI/(4*steps)));
    return [...row.map(n=>-n),...(c>0?[-c,c]:[0]),...row.reverse()];
  });
  const {vertex,quad,geometry}=surface();
  for(let axis=0;axis<3;axis++)for(const sign of [-1,1]){
    const u=(axis+1)%3,v=(axis+2)%3,nx=samples[u].length;
    for(const [j,y] of samples[v].entries())for(const [i,x] of samples[u].entries()){
      const point=[];
      point[axis]=sign*half[axis];point[u]=x;point[v]=y;
      const center=point.map((n,k)=>Math.min(core[k],Math.max(-core[k],n)));
      const offset=point.map((n,k)=>n-center[k]);
      const norm=Math.hypot(...offset),normal=offset.map(n=>n/norm);
      const p=vertex(center.map((n,k)=>n+r*normal[k]),normal);
      if(i&&j){
        if(sign===1)quad(p-nx-1,p-nx,p,p-1);
        else quad(p-nx-1,p-1,p,p-nx);
      }
    }
  }
  return geometry();
}

// Sweep a filleted rectangular cross-section around Z. Only the long
// circular edges are rounded. Both ends of a partial arc stay planar.
function softRing(angles,full,R,r,z,edge){
  const profile=[];
  const add=(radius,depth,u,v)=>{
    const last=profile.at(-1);
    if(last&&Math.hypot(last.radius-radius,last.depth-depth)<1e-9)return;
    profile.push({radius,depth,u,v});
  };
  for(const [radius,depth,angle] of [[R-edge,z-edge,90],[R-edge,edge-z,0],[r+edge,edge-z,-90],[r+edge,z-edge,-180]]){
    for(let j=0;j<=3;j++){
      const a=(angle-j*30)*Math.PI/180,u=Math.cos(a),v=Math.sin(a);
      add(radius+edge*u,depth+edge*v,u,v);
    }
  }
  if(Math.hypot(profile[0].radius-profile.at(-1).radius,profile[0].depth-profile.at(-1).depth)<1e-9)profile.pop();
  const {vertex,quad,triangle,geometry}=surface();
  let prev;
  for(const [index,angle] of angles.entries()){
    const theta=(angle%360)*Math.PI/180,x=Math.cos(theta),y=Math.sin(theta);
    const next=profile.map(({radius,depth,u,v})=>vertex([radius*x,radius*y,depth],[u*x,u*y,v]));
    if(prev)for(let i=0;i<next.length;i++){
      const j=(i+1)%next.length;
      quad(prev[i],prev[j],next[j],next[i]);
    }
    if(!full&&(index===0||index===angles.length-1)){
      const normal=index===0?[y,-x,0]:[-y,x,0];
      const middle=vertex([(R+r)*x/2,(R+r)*y/2,0],normal);
      const ends=profile.map(({radius,depth})=>vertex([radius*x,radius*y,depth],normal));
      if(index===0)ends.reverse();
      ends.forEach((a,i)=>triangle(middle,a,ends[(i+1)%ends.length]));
    }
    prev=next;
  }
  return geometry();
}

function ring(diameter,depth,wall,start,sweep,edge){
  const {vertex,quad,geometry}=surface();
  const R=diameter/2,r=R-wall,z=depth/2,full=sweep===360;
  // A single lattice aligns adjacent rings and wall segments. Always
  // include the true ends, and exact extrema at each crossed quadrant.
  if(full)start=0;
  const angles=[start],end=start+sweep,step=3.75;
  for(let k=1;k<=96;k++){
    const theta=(Math.floor(start/step)+k)*step;
    if(theta>=end-1e-6)break;
    if(theta>start+1e-6)angles.push(theta);
  }
  angles.push(end);
  if(edge>Math.max(diameter,depth)*1e-6)return softRing(angles,full,R,r,z,edge);
  const front=[0,0,1],back=[0,0,-1];
  let prev;
  for(const [index,angle] of angles.entries()){
    const theta=(angle%360)*Math.PI/180;
    const x=Math.cos(theta),y=Math.sin(theta),outer=[x,y,0],inner=[-x,-y,0];
    const of=[R*x,R*y,z],ob=[R*x,R*y,-z],inf=[r*x,r*y,z],ib=[r*x,r*y,-z];
    const next=[vertex(inf,front),vertex(of,front),vertex(ob,back),vertex(ib,back),
      vertex(of,outer),vertex(ob,outer),vertex(ib,inner),vertex(inf,inner)];
    if(prev)for(let i=0;i<8;i+=2)quad(prev[i],prev[i+1],next[i+1],next[i]);
    if(!full&&(index===0||index===angles.length-1)){
      const normal=index===0?[y,-x,0]:[-y,x,0];
      const face=index===0?[ib,ob,of,inf]:[ib,inf,of,ob];
      quad(...face.map(p=>vertex(p,normal)));
    }
    prev=next;
  }
  return geometry();
}

export function partGeometry(part,step=3){
  const size=part.sizeM.map(n=>n*1000),[width,height,depth]=size;
  switch(part.shape){
    case 'extrusion':return extrusionMesh(part,surface,step);
    case 'box':return new THREE.BoxGeometry(...size);
    case 'roundedBox':return roundedBox(size,part.radiusM*1000);
    case 'ring':return ring(width,depth,part.wallM*1000,part.startDeg,part.sweepDeg,(part.edgeRadiusM??0)*1000);
    case 'sphere':return new THREE.SphereGeometry(.5,24,16).scale(width,height,depth);
    case 'cylinder':return new THREE.CylinderGeometry(.5,.5,1,36).scale(width,height,depth);
    default:throw new Error('Unknown part shape.');
  }
}

export function partMaterial(part){
  const opacity=part.opacity??1;
  const [roughness,metalness]=part.finish==='satin'?[.35,.08]:part.finish==='metal'?[.3,.6]:[.74,0];
  return new THREE.MeshStandardMaterial({
    color:part.color,roughness,metalness,opacity,transparent:opacity<1,depthWrite:opacity===1,
  });
}

// Only the Models viewport sees unsaved values. Keep the mesh identity for
// picking. Outside synchronous drawing, tools, simulation and exports see
// the saved geometry and transforms, even if drawing failed.
export function createPartPreview(redraw){
  let draft=null,rendering=false;
  function clear(){
    if(!draft)return;
    draft.material.dispose();draft.geometry.dispose();draft=null;redraw();
  }
  function set(mesh,part,pose){
    if(!mesh?.isMesh||!part){clear();return false;}
    const key=JSON.stringify([part.shape,part.sizeM,part.radiusM,part.edgeRadiusM,part.wallM,part.startDeg,part.sweepDeg,part.profile]);
    const materialKey=JSON.stringify([part.color,part.opacity,part.finish]);
    const geometry=draft?.key===key?draft.geometry:partGeometry(part);
    const material=draft?.materialKey===materialKey?draft.material:partMaterial(part);
    if(draft?.geometry!==geometry)draft?.geometry.dispose();
    if(draft?.material!==material)draft?.material.dispose();
    draft={mesh,key,materialKey,geometry,material,pose};
    redraw();
    return true;
  }
  function draw(action){
    if(!draft||rendering)return action();
    const {mesh,pose}=draft,{geometry,material}=mesh;
    const position=pose&&mesh.position.clone(),rotation=pose&&mesh.quaternion.clone();
    rendering=true;
    try{
      mesh.geometry=draft.geometry;mesh.material=draft.material;
      if(pose){
        mesh.position.fromArray(pose.positionM).multiplyScalar(1000);
        mesh.rotation.set(...pose.rotationRad,'XYZ');mesh.updateWorldMatrix(true,true);
      }
      return action();
    }finally{
      mesh.geometry=geometry;mesh.material=material;
      if(pose){mesh.position.copy(position);mesh.quaternion.copy(rotation);mesh.updateWorldMatrix(true,true);}
      rendering=false;
    }
  }
  return {clear,set,draw};
}
