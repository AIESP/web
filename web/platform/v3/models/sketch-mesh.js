import * as THREE from '../../vendor/three.module.min.js';
import {profileContours} from './sketch-outline.js';

// Triangulation can collapse a collinear vertex at a hole bridge (e.g.
// corner radius equals wall thickness). A cap with V boundary vertices
// and H holes needs V + 2H - 2 triangles to share all wall edges.
function conform(triangles,points,holeCount){
  const area=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
  const pending=triangles.filter(([a,b,c])=>area(points[a],points[b],points[c])!==0);
  if(pending.length===points.length+2*holeCount-2)return pending;
  const done=[];
  split:while(pending.length){
    const t=pending.pop();
    for(let j=0;j<3;j++){
      const u=t[j],v=t[(j+1)%3],w=t[(j+2)%3],a=points[u],b=points[v];
      const mid=points.findIndex(p=>(p.x-a.x)*(p.x-b.x)+(p.y-a.y)*(p.y-b.y)<0&&area(a,b,p)===0);
      if(mid!==-1){pending.push([u,mid,w],[mid,v,w]);continue split;}
    }
    done.push(t);
  }
  return done;
}

// Edge loops are sampled only once for rim, skin and floor. A floor is
// bounded by the inner contour; it is not a second plate inside a tube.
export function extrusionMesh(part,surface,step=3){
  const {outer,inner,holes,floor,depth}=profileContours(part,step);
  const bottom=-depth/2,top=depth/2,base=bottom+floor;
  const {vertex,quad,triangle,geometry}=surface();
  function cap(boundary,voids,z,sign){
    const asPoints=loop=>loop.points.map(([x,y])=>new THREE.Vector2(Math.fround(x),Math.fround(y)));
    const path=asPoints(boundary),rings=voids.map(asPoints);
    const points=[path,...rings].flat();
    const triangles=conform(THREE.ShapeUtils.triangulateShape(path,rings),points,rings.length);
    const indices=points.map(({x,y})=>vertex([x,y,z],[0,0,sign]));
    for(const [a,b,c] of triangles){
      if(sign>0)triangle(indices[a],indices[b],indices[c]);
      else triangle(indices[c],indices[b],indices[a]);
    }
  }
  function wall({points,normals},z1,z2,sign){
    for(let i=0;i<points.length;i++){
      const j=(i+1)%points.length,[x,y]=points[i],[u,v]=points[j];
      const len=Math.hypot(u-x,v-y);
      const add=(k,z)=>{
        const [nx,ny]=normals?.[k]??[(v-y)/len,(x-u)/len];
        return vertex([...points[k],z],[sign*nx,sign*ny,0]);
      };
      if(sign>0)quad(add(i,z1),add(j,z1),add(j,z2),add(i,z2));
      else quad(add(i,z1),add(i,z2),add(j,z2),add(j,z1));
    }
  }
  wall(outer,bottom,top,1);
  if(inner){
    wall(inner,base,top,-1);
    cap(outer,[inner],top,1);
  }
  if(floor>0){
    cap(inner??outer,holes,base,1);
    for(const cut of holes)wall(cut,bottom,base,-1);
  }
  cap(outer,floor?holes:[inner],bottom,-1);
  return geometry();
}
