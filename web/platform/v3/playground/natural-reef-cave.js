const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
function noise(x,y,z) {
  const ix=Math.floor(x),iy=Math.floor(y),iz=Math.floor(z),fade=t=>t*t*(3-2*t);
  const a=fade(x-ix),b=fade(y-iy),c=fade(z-iz);
  const hash=(u,v,w)=>{
    let n=Math.imul(u,73856093)^Math.imul(v,19349663)^Math.imul(w,83492791);
    n=Math.imul(n^(n>>>13),1274126177);return((n^(n>>>16))>>>0)/2147483647.5-1;
  };
  const mix=(u,v,t)=>u+(v-u)*t;
  return mix(mix(mix(hash(ix,iy,iz),hash(ix+1,iy,iz),a),mix(hash(ix,iy+1,iz),hash(ix+1,iy+1,iz),a),b),
    mix(mix(hash(ix,iy,iz+1),hash(ix+1,iy,iz+1),a),mix(hash(ix,iy+1,iz+1),hash(ix+1,iy+1,iz+1),a),b),c);
}
const ripple=(x,y,z)=>noise(x*.29,y*.43,z*.24)*1.55
  +noise(x*.83+7,y*1.27,z*.72-3)*.47+noise(x*2.17,y*2.91-9,z*1.97)*.12;

/** One continuous geology field supplies both the visible skin and contacts. */
export function createNaturalReefCave(bedHeight) {
  const sections=new Map();
  function section(z) {
    if(sections.has(z))return sections.get(z);
    const value={bed:bedHeight(z),x:115+1.4*Math.sin((z+112)/46*Math.PI),
      width:4.75+.31*Math.sin(z*.23)+.17*Math.sin(z*.61),height:4.60+.32*Math.sin(z*.17+.7)};
    if(sections.size<2048)sections.set(z,value);
    return value;
  }
  function field(x,y,z) {
    const s=section(z),dx=x-s.x,above=y-s.bed;
    let outer=(Math.hypot(dx/16.4,(above+.8)/12.2,(z+135)/31.5)-1)*9;
    for(const [cx,cz,rx,ry,rz] of [[104,-113,5.6,4.4,7.2],[127,-113,7.1,4.7,7.4],[129,-144,5.4,5.6,9.2]])
      outer=Math.min(outer,(Math.hypot((x-cx)/rx,(y-bedHeight(cz)-1.4)/ry,(z-cz)/rz)-1)*4);
    const hill=outer+(Math.abs(outer)<3?ripple(x,y,z)*.95:0);
    const inner=(Math.hypot(dx/s.width,(above-3.0)/s.height)-1)*4.6;
    const bore=inner+(Math.abs(inner)<2?ripple(x*.89+11,y*.94,z*.87)*.75:0);
    const branch=(Math.pow(Math.pow(Math.abs((z+135)/5.5),4)+Math.pow(Math.abs((above-2.65)/3.0),4),.25)-1)*3;
    const side=Math.max(branch,s.x-1-x);
    return Math.max(hill,-bore,-side,s.bed-1.4-y);
  }
  return {field,section,bounds:{minM:[95,bedHeight(-171)-2,-171],maxM:[136,8,-99]},
    contactResolutionM:.50,visualResolutionM:.42,
    throughPoint(z){const s=section(z);return[s.x,s.bed+3.5,z];}};
}

/** Greedy row merging bounds the number of conservative solid voxel proxies. */
export function naturalReefCaveContacts(cave) {
  const {minM,maxM}=cave.bounds,h=cave.contactResolutionM,objects=[];
  const counts=minM.map((value,axis)=>Math.ceil((maxM[axis]-value)/h));
  const step=counts.map((count,axis)=>(maxM[axis]-minM[axis])/count);
  for(let iz=0;iz<counts[2];iz++) {
    const active=new Map();
    for(let iy=0;iy<counts[1];iy++) {
      const y=minM[1]+(iy+.5)*step[1],z=minM[2]+(iz+.5)*step[2];
      let start=-1;
      for(let ix=0;ix<=counts[0];ix++) {
        const x=minM[0]+(ix+.5)*step[0];
        // A small outward band keeps the continuous visible skin inside its
        // sub-metre contact envelope. The authored navigation corridor is wider.
        const occupied=ix<counts[0]&&cave.field(x,y,z)<=.48;
        if(occupied&&start<0)start=ix;
        if(!occupied&&start>=0) {
          const key=start+':'+ix,previous=active.get(key);
          if(previous?.row===iy-1) {
            previous.object.sizeM[1]+=step[1];previous.object.positionM[1]+=step[1]/2;previous.row=iy;
          } else {
            const object={id:`reef-cave-rock-${iz}-${iy}-${start}`,shape:'box',
              sizeM:[(ix-start)*step[0],step[1]+.006,step[2]+.006],
              positionM:[minM[0]+(start+ix)*step[0]/2,y,z],solid:true,
              role:'reef-cave-rock',habitat:'reef-cavern',naturalSurface:true,color:'#747e67',
              collisionModel:'sampled-geology-envelope',resolutionM:h};
            objects.push(object);active.set(key,{object,row:iy});
          }
          start=-1;
        }
      }
    }
  }
  // Stable roof probe retained for consumers of the original fixture ID.
  const z=-135,s=cave.section(z);
  objects.push({id:'reef-cave-arch-4-5',shape:'box',sizeM:[.35,.35,.35],
    positionM:[s.x,s.bed+9.4,z],rotationRad:[0,0,.7],solid:true,role:'reef-cave-arch',
    habitat:'reef-cavern',naturalSurface:true,color:'#747e67',collisionModel:'sampled-geology-envelope',resolutionM:h});
  return objects;
}

const tetrahedra=[[0,5,1,6],[0,1,2,6],[0,2,3,6],[0,3,7,6],[0,7,4,6],[0,4,5,6]];
const corners=[[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]];

/** Indexed marching tetrahedra produces a seam-free, rough inner/outer skin. */
export function naturalReefCaveSurface(cave) {
  const {minM,maxM}=cave.bounds,h=cave.visualResolutionM;
  const n=minM.map((value,axis)=>Math.ceil((maxM[axis]-value)/h));
  const step=n.map((count,axis)=>(maxM[axis]-minM[axis])/count),nx=n[0]+1,ny=n[1]+1;
  const length=nx*ny*(n[2]+1),values=new Float32Array(length),positions=[],normals=[],indices=[],edges=new Map();
  const id=(x,y,z)=>x+nx*(y+ny*z);
  for(let z=0;z<=n[2];z++)for(let y=0;y<=n[1];y++)for(let x=0;x<=n[0];x++)
    values[id(x,y,z)]=cave.field(minM[0]+x*step[0],minM[1]+y*step[1],minM[2]+z*step[2]);
  function point(index) {
    const x=index%nx,y=Math.floor(index/nx)%ny,z=Math.floor(index/(nx*ny));
    return[minM[0]+x*step[0],minM[1]+y*step[1],minM[2]+z*step[2]];
  }
  function vertex(a,b) {
    const key=Math.min(a,b)*length+Math.max(a,b);
    if(edges.has(key))return edges.get(key);
    const fraction=clamp(values[a]/(values[a]-values[b]),0,1),pa=point(a),pb=point(b);
    const p=pa.map((value,axis)=>value+(pb[axis]-value)*fraction),e=.055;
    const normal=[cave.field(p[0]+e,p[1],p[2])-cave.field(p[0]-e,p[1],p[2]),
      cave.field(p[0],p[1]+e,p[2])-cave.field(p[0],p[1]-e,p[2]),
      cave.field(p[0],p[1],p[2]+e)-cave.field(p[0],p[1],p[2]-e)];
    const size=Math.hypot(...normal)||1,index=positions.length/3;
    positions.push(...p);normals.push(...normal.map(value=>value/size));edges.set(key,index);return index;
  }
  function triangle(a,b,c) {
    const v=index=>positions.slice(index*3,index*3+3),pa=v(a),pb=v(b),pc=v(c);
    const u=pb.map((value,axis)=>value-pa[axis]),w=pc.map((value,axis)=>value-pa[axis]);
    const cross=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]];
    if(Math.hypot(...cross)<1e-15)return;
    const dot=cross.reduce((sum,value,axis)=>sum+value*(normals[a*3+axis]+normals[b*3+axis]+normals[c*3+axis]),0);
    indices.push(a,...(dot<0?[c,b]:[b,c]));
  }
  for(let z=0;z<n[2];z++)for(let y=0;y<n[1];y++)for(let x=0;x<n[0];x++) {
    const cube=corners.map(([dx,dy,dz])=>id(x+dx,y+dy,z+dz));
    const negative=cube.reduce((sum,index)=>sum+(values[index]<=0?1:0),0);
    if(!negative||negative===8)continue;
    for(const tetra of tetrahedra) {
      const inside=[],outside=[];
      for(const corner of tetra)(values[cube[corner]]<=0?inside:outside).push(cube[corner]);
      if(!inside.length||!outside.length)continue;
      if(inside.length===1||outside.length===1) {
        const single=inside.length===1?inside[0]:outside[0],other=inside.length===1?outside:inside;
        triangle(...other.map(index=>vertex(single,index)));
      } else {
        const a=vertex(inside[0],outside[0]),b=vertex(inside[0],outside[1]);
        const c=vertex(inside[1],outside[0]),d=vertex(inside[1],outside[1]);
        triangle(a,b,c);triangle(b,d,c);
      }
    }
  }
  return {positions:new Float32Array(positions),normals:new Float32Array(normals),indices:new Uint32Array(indices)};
}
