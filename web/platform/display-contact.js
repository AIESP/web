import * as THREE from './vendor/three.module.min.js';
import {createPlateShape} from './plate-geometry.js';

const byPart=new WeakMap(),byToken=new WeakMap(),registeredScreens=new WeakSet();
const within=(object,root)=>{for(let o=object;o;o=o.parent)if(o===root)return true;return false;};
const finitePoint=value=>Array.isArray(value)&&value.length===3&&value.every(n=>Number.isFinite(n)&&Math.abs(n)<=5000);
const finiteVector=value=>value?.isVector3===true&&[value.x,value.y,value.z].every(Number.isFinite);
const label=value=>typeof value==='string'&&value.trim().length>0&&value.length<=128;
const visible=object=>{for(let o=object;o;o=o.parent)if(!o.visible)return false;return true;};
function regionRelation(point,ring){let result=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[j],b=ring[i],cross=(b[0]-a[0])*(point.y-a[1])-(b[1]-a[1])*(point.x-a[0]);if(cross===0&&point.x>=Math.min(a[0],b[0])&&point.x<=Math.max(a[0],b[0])&&point.y>=Math.min(a[1],b[1])&&point.y<=Math.max(a[1],b[1]))return 0;if((a[1]>point.y)!==(b[1]>point.y)&&point.x<(b[0]-a[0])*(point.y-a[1])/(b[1]-a[1])+a[0])result=!result;}return result?1:-1;}
function samePose(data,screen){
  if(data.screen!==screen||!within(data.part,data.group)||!within(screen,data.group)||!visible(data.part)||!visible(screen))return false;
  data.part.updateWorldMatrix(true,false);screen.updateWorldMatrix(true,false);
  const now=new THREE.Matrix4().copy(screen.matrixWorld).invert().multiply(data.part.matrixWorld);
  return now.elements.every((n,i)=>Number.isFinite(n)&&Math.abs(n-data.relative[i])<=1e-6);
}
function uv(data,world){const p=data.screen.worldToLocal(world.clone()),[w,h]=data.size;if(!p.toArray().every(Number.isFinite))return null;return {u:(p.x+w/2)/w,v:(h/2-p.y)/h};}

// Opt-in geometric registration only; never a touch-controller calibration or permission.
export function attachDisplayContact(group,metadata,screen){
  const d=metadata.presentation?.displayContact;if(d===undefined)return null;
  const keys=['id','parentPart','sourceIds','basis','contactFrame','activeRegion','notes'],known=new Set((metadata.provenance?.sources||[]).map(s=>s.id)),matches=[];
  group.traverse(o=>{if(o.name===d?.parentPart)matches.push(o);});const part=matches[0],frame=d?.contactFrame,region=d?.activeRegion,size=metadata.presentation?.screen?.sizeMm;
  if(!d||typeof d!=='object'||Array.isArray(d)||Object.keys(d).some(k=>!keys.includes(k))||!label(d.id)||!label(d.parentPart)||d.basis!=='source-planar-registration'||typeof d.notes!=='string'||!d.notes.trim()||d.notes.length>2000||!Array.isArray(d.sourceIds)||!d.sourceIds.length||d.sourceIds.length>32||new Set(d.sourceIds).size!==d.sourceIds.length||!d.sourceIds.every(id=>label(id)&&known.has(id))||matches.length!==1||!part?.isMesh||part===screen||part.userData.control||part.userData.encoder||!screen?.isMesh||!Array.isArray(size)||size.length!==2||!size.every(n=>Number.isFinite(n)&&n>0&&n<=5000)||!frame||Object.keys(frame).some(k=>!['originMm','normal','u'].includes(k))||!['originMm','normal','u'].every(k=>finitePoint(frame[k]))||!region||Object.keys(region).some(k=>!['outlineMm','holesMm'].includes(k)))throw Error('Invalid source-bound display contact');
  const origin=new THREE.Vector3(...frame.originMm),normal=new THREE.Vector3(...frame.normal),u=new THREE.Vector3(...frame.u);
  if(Math.abs(normal.length()-1)>1e-6||Math.abs(u.length()-1)>1e-6||Math.abs(normal.dot(u))>1e-6)throw Error('Invalid display contact frame');
  createPlateShape(region);const v=new THREE.Vector3().crossVectors(normal,u).normalize();group.updateWorldMatrix(true,true);
  const relative=new THREE.Matrix4().copy(screen.matrixWorld).invert().multiply(part.matrixWorld),screenNormal=normal.clone().transformDirection(relative),screenOrigin=origin.clone().applyMatrix4(relative),fullSize=metadata.presentation.screen.shape==='circle'?[size[0],size[0]]:[...size];
  if(!relative.elements.every(Number.isFinite)||Math.abs(screenNormal.x)>1e-6||Math.abs(screenNormal.y)>1e-6||screenNormal.z<1-1e-6||screenOrigin.z<=0)throw Error('Display contact needs a parallel front cover');
  for(const p of region.outlineMm){const local=origin.clone().addScaledVector(u,p[0]).addScaledVector(v,p[1]).applyMatrix4(relative);if(Math.abs(local.x)>fullSize[0]/2+1e-6||Math.abs(local.y)>fullSize[1]/2+1e-6)throw Error('Display contact region exceeds full display frame');}
  const token=Object.freeze({kind:'source-display-contact',id:d.id}),data={group,part,screen,origin,normal,u,v,size:fullSize,relative:[...relative.elements],region:structuredClone(region),token};
  byPart.set(part,data);byToken.set(token,data);registeredScreens.add(screen);part.userData.displayContactId=d.id;return token;
}

export function displayContactHit(hit,hostScreen){
  const data=hit&&byPart.get(hit.object);if(!data||!finiteVector(hit.face?.normal)||!finiteVector(hit.point)||Math.abs(hit.face.normal.length()-1)>1e-6||!samePose(data,hostScreen)||hit.face.normal.dot(data.normal)<1-1e-6)return null;
  const local=data.part.worldToLocal(hit.point.clone()).sub(data.origin);if(Math.abs(local.dot(data.normal))>1e-4)return null;
  const p=new THREE.Vector2(local.dot(data.u),local.dot(data.v));if(regionRelation(p,data.region.outlineMm)!==1||(data.region.holesMm||[]).some(hole=>regionRelation(p,hole)>=0))return null;
  const point=uv(data,hit.point);return point?{token:data.token,...point}:null;
}

// A captured gesture stays on this real contact plane until release/cancel.
export function displayContactDrag(ray,token,hostScreen){
  const data=byToken.get(token);if(!data||!samePose(data,hostScreen)||!finiteVector(ray?.origin)||!finiteVector(ray?.direction)||ray.direction.lengthSq()===0)return null;
  const normal=data.normal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(data.part.matrixWorld)),origin=data.origin.clone().applyMatrix4(data.part.matrixWorld),plane=new THREE.Plane().setFromNormalAndCoplanarPoint(normal,origin),point=ray.intersectPlane(plane,new THREE.Vector3());
  return point?uv(data,point):null;
}

export const hasDisplayContact=screen=>registeredScreens.has(screen);
