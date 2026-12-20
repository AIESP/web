// One local XY contour for drawing, mesh generation and picking. All points
// are millimetres, CCW. Null normals mean sharp, user-defined edges.
import {inside,intersects,validateRing} from '../../plate-contours.js';

export const clean=n=>Number(n.toFixed(9));
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function pointSegment([x,y],[u,v],[a,b]){
  const dx=a-u,dy=b-v,t=Math.min(1,Math.max(0,((x-u)*dx+(y-v)*dy)/(dx*dx+dy*dy)||0));
  return Math.hypot(x-u-t*dx,y-v-t*dy);
}
function separation(a,b,c,d){
  return intersects(a,b,c,d)?0:Math.min(pointSegment(a,c,d),pointSegment(b,c,d),pointSegment(c,a,b),pointSegment(d,a,b));
}

export function polygonError(points,en){
  const tr=(zh,english)=>en?english:zh;
  try{validateRing(points);}catch{return tr('轮廓需要至少三个不同的点，各边不能交叉或重叠。','Use three or more distinct points. Edges cannot cross or overlap.');}
  for(let i=0;i<points.length;i++){
    const a=points[(i+points.length-1)%points.length],b=points[i],c=points[(i+1)%points.length];
    if(distance(a,b)<.01||Math.abs(cross(a,b,c))<.001*distance(a,c))
      return tr('请移开重合点，去掉同一条直线上的多余顶点。','Separate nearby points and remove redundant vertices on a straight line.');
  }
  return '';
}

// Retain proportions when a dimension is changed in the inspector.
// The origin is the centre of the outline's bounding rectangle.
export function normalisePolygon(points){
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  const left=Math.min(...xs),low=Math.min(...ys),widthMm=Math.max(...xs)-left,heightMm=Math.max(...ys)-low;
  return {widthMm:clean(widthMm),heightMm:clean(heightMm),
    vertices:points.map(([x,y])=>[(x-left)/widthMm-.5,(y-low)/heightMm-.5])};
}

function contour(pts,normals=null){
  const points=pts.map(([x,y])=>[clean(x),clean(y)]);
  const area=points.reduce((sum,[x,y],i)=>{
    const [nx,ny]=points[(i+1)%points.length];
    return sum+x*ny-y*nx;
  },0)/2;
  if(area<0){points.reverse();normals?.reverse();}
  return {points,normals,area:Math.abs(area)};
}

// Include the four extrema. At the capsule limit two neighbouring arcs
// have a common endpoint. Never emit zero-length caps or side strips.
function outline(w,h,type,r=0,vertices=[],segments=12){
  const a=w/2,b=h/2,points=[],normals=[];
  if(type==='polygon')return contour(vertices.map(([x,y])=>[x*w,y*h]));
  if(type==='ellipse'){
    for(let i=0;i<4*segments;i++){
      const angle=i*Math.PI/(2*segments),u=Math.cos(angle),v=Math.sin(angle);
      const n=Math.hypot(u/a,v/b);
      points.push([a*u,b*v]);normals.push([u/a/n,v/b/n]);
    }
    return contour(points,normals);
  }
  if(type==='capsule')r=Math.min(a,b);
  if(r<.0001)return contour([[-a,-b],[a,-b],[a,b],[-a,b]]);
  for(const [index,[cx,cy]] of [[a-r,b-r],[-a+r,b-r],[-a+r,-b+r],[a-r,-b+r]].entries()){
    for(let i=0;i<=segments;i++){
      const angle=(index+i/segments)*Math.PI/2,x=Math.cos(angle),y=Math.sin(angle);
      const p=[cx+r*x,cy+r*y];
      if(points.length&&distance(points.at(-1),p)<.0001)continue;
      points.push(p);normals.push([x,y]);
    }
  }
  if(distance(points.at(-1),points[0])<.0001){points.pop();normals.pop();}
  return contour(points,normals);
}

export function holeInstances(holes){
  const cuts=[];
  for(const [index,hole] of (holes??[]).entries()){
    if(hole.suppressed)continue;
    const {diameterMm,xMm,yMm,lengthMm=diameterMm}=hole;
    const offset=(lengthMm-diameterMm)/2;
    const [dx,dy]=hole.vertical?[0,offset]:[offset,0];
    for(const sx of hole.mirrorX?[1,-1]:[1])for(const sy of hole.mirrorY?[1,-1]:[1]){
      const x=sx*xMm,y=sy*yMm;
      cuts.push({index,x,y,sx,sy,a:[x-dx,y-dy],b:[x+dx,y+dy],r:diameterMm/2,
        w:hole.vertical?diameterMm:lengthMm,h:hole.vertical?lengthMm:diameterMm});
    }
  }
  return cuts;
}

// Compare the entire capsule (axis swept by a disk) with the polygon
// actually rendered, including concave edges. Reject tangencies as well.
export function cutError(boundary,holes,en){
  const cuts=holeInstances(holes);
  for(const [i,{index,a,b,r}] of cuts.entries()){
    const label=(en?'Cut ':'孔组 ')+(index+1);
    if(!inside(a,boundary)||boundary.some((p,j)=>separation(a,b,p,boundary[(j+1)%boundary.length])<r+.01-1e-9))
      return label+(en?' crosses the edge. Leave at least 0.01 mm inside the floor.':'超出可开孔范围。孔边与板边或内壁至少留 0.01 mm。');
    for(let j=0;j<i;j++){
      const prev=cuts[j];
      if(separation(a,b,prev.a,prev.b)<r+prev.r+.01-1e-9)
        return label+(prev.index===index?(en?' overlaps its mirror. Move it off the centreline.':'与其镜像相交，请远离中心线。')
          :en?' overlaps another cut. Leave 0.01 mm between cuts.':'与其他孔相交，孔之间至少留 0.01 mm。');
    }
  }
  return '';
}

export function profileContours({sizeM,profile},step=3){
  const [w,h,depth]=sizeM.map(n=>n*1000),{mode,cornerMm=0,wallMm,outline:type,vertices}=profile;
  const outer=outline(w,h,type,cornerMm,vertices);
  const inner=step>=2&&mode!=='solid'?outline(w-2*wallMm,h-2*wallMm,type,Math.max(0,cornerMm-wallMm)):null;
  const floor=inner?(mode==='tray'?profile.floorMm:0):depth;
  const holes=step>=3?holeInstances(profile.holes).map(cut=>{
    const loop=outline(cut.w,cut.h,'capsule',0,[],10);
    const path=contour(loop.points.map(([u,v])=>[u+cut.x,v+cut.y]),loop.normals);
    return {...path,cut};
  }):[];
  const volumeMm3=outer.area*depth-(inner?.area??0)*(depth-floor)-holes.reduce((n,hole)=>n+hole.area*floor,0);
  return {outer,inner,holes,floor,depth,volumeMm3};
}

// All tray interiors are centred convex outlines. Checking the corners
// against the sampled path tests only the rectangular reference envelope.
export function outsideCorners(part){
  const {profile:p,sizeM}=part;
  if(p.clearanceMm===undefined)return [];
  const [w,h]=sizeM.map(n=>n*500-p.wallMm-p.clearanceMm);
  const path=profileContours(part,2).inner.points;
  return [[w,h],[w,-h],[-w,h],[-w,-h]].filter(corner=>!inside(corner,path));
}

export function bodyEnvelope(part){
  if(part.profile.clearanceMm===undefined)return null;
  return outsideCorners(part).length?'touches-or-crosses':'inside';
}
