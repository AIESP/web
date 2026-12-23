import {roadScales} from '../examples/stackoma-v6/road-run-ids.js';
import {rotate} from '../system/product-plant-math.js';
import {resolveGroundScenario} from './ground-scenarios.js';
import {playgroundPreset} from './presets.js';
import {footprint,footprintCorners,sweepFootprint} from './road-envelope.js';

const invalid=()=>{throw new TypeError('Expected the continuous east tunnel, both portals and the original lane.');};
const round=value=>Number.isFinite(value)?Number(value.toFixed(4)):null;
const close=(a,b)=>Math.abs(a-b)<1e-5;
const finishToleranceM=1;

// This test follows the straight +Z carriageway. Refuse gaps or a changed
// alignment instead of extending an imaginary tunnel along an arbitrary path.
function faces(box){
  if(box.shape!=='box'||box.rotationRad?.some(n=>!close(n,0))||
      !box.sizeM.every(n=>Number.isFinite(n)&&n>0)||!box.positionM.every(Number.isFinite))invalid();
  const [x,y,z]=box.positionM,[w,h,d]=box.sizeM.map(n=>n/2);
  return {left:x-w,right:x+w,bottom:y-h,top:y+h,begin:z-d,end:z+d};
}

function span(panels,from,to){
  panels.sort((a,b)=>a.begin-b.begin);
  if(!panels.length||panels[0].begin>from)invalid();
  let end=panels[0].end;
  for(const panel of panels){
    if(panel.begin>end)invalid();
    end=Math.max(end,panel.end);
  }
  if(end<to)invalid();
  return {begin:panels[0].begin,end};
}

function tunnelGeometry(network,spawn){
  const ids=['tunnel-approach','tunnel-road','tunnel-exit'];
  const [x,y,z]=spawn.positionM;
  const roads=ids.map(id=>network.roads.find(road=>road.id===id));
  if(!roads.every(Boolean)||spawn.headingDeg!==180)invalid();
  const [approach,bore,exit]=roads;
  const axis=bore.pointsM[0][0],begin=bore.pointsM[0][2],end=bore.pointsM.at(-1)[2];
  const finishZ=exit.pointsM.at(-1)[2]-15;
  if(!(z<begin&&begin<end&&end<finishZ&&close(approach.pointsM.at(-1)[2],begin)&&
      close(exit.pointsM[0][2],end)))invalid();
  const objects=network.objects.filter(o=>ids.includes(o.roadId));
  let laneLo=-Infinity,laneHi=Infinity;
  for(const road of roads){
    const items=objects.filter(o=>o.roadId===road.id);
    if(!road.pointsM.every(p=>close(p[0],axis)&&close(p[1],y)))invalid();
    const stripe=name=>items.filter(o=>o.role==='paint'&&o.marking===name).map(faces);
    const outer=stripe('lane-3'),inner=stripe('opposing-right');
    if(!outer.length||!inner.length)invalid();
    laneLo=Math.max(laneLo,...outer.map(f=>f.right));
    laneHi=Math.min(laneHi,...inner.map(f=>f.left));
    const deck=items.filter(o=>o.role==='road-surface'&&o.solid).map(faces);
    span(deck,road.pointsM[0][2],road.pointsM.at(-1)[2]);
    if(!deck.every(f=>close(f.top,y)&&f.left<=laneLo&&f.right>=laneHi))invalid();
  }
  if(!(laneLo<x&&x<laneHi))invalid();
  const panels=role=>objects.filter(o=>o.roadId===bore.id&&o.solid&&o.role===role).map(faces);
  const roof=panels('tunnel-roof'),walls=panels('tunnel-wall');
  const left=walls.filter(f=>f.right<axis),right=walls.filter(f=>f.left>axis);
  const {begin:entryZ,end:exitZ}=span(roof,begin,end);
  for(const side of [left,right])span(side,entryZ,exitZ);
  const wallLo=Math.max(...left.map(f=>f.right)),wallHi=Math.min(...right.map(f=>f.left));
  const ceiling=Math.min(...roof.map(f=>f.bottom));
  if(!(entryZ>z&&exitZ<finishZ&&ceiling>y&&left.length+right.length===walls.length&&
      roof.every(f=>f.left<=wallLo&&f.right>=wallHi)&&walls.every(f=>f.bottom<=y&&f.top>=ceiling)))invalid();
  return {laneLo,laneHi,left,right,roof,entryZ,exitZ,finishZ};
}

// Conservative local bounds of the V6 hood, rear shell and neutral arms
// from the bundled model, in device metres. Include pitch and roll. The
// shared tyre envelopes additionally follow each measured steering axle.
function vehicleBounds({positionM,rotation},boxes,scale){
  let lo=Infinity,hi=-Infinity,back=Infinity,front=-Infinity,top=-Infinity;
  for(const x of [-.153,.153])for(const y of [0,.326])for(const z of [-.227,.199]){
    const p=rotate(rotation,[x,y,z]).map((n,i)=>positionM[i]+n*scale);
    lo=Math.min(lo,p[0]);hi=Math.max(hi,p[0]);top=Math.max(top,p[1]);
    back=Math.min(back,p[2]);front=Math.max(front,p[2]);
  }
  for(const box of boxes.slice(2)){
    top=Math.max(top,box.pos[1]+Math.hypot(.02667,.05461)*scale);
    for(const [x,,z] of footprintCorners(box)){
      lo=Math.min(lo,x);hi=Math.max(hi,x);back=Math.min(back,z);front=Math.max(front,z);
    }
  }
  return {lo,hi,back,front,top};
}

function createJudge(geometry,scale){
  const {laneLo,laneHi,left,right,roof:panels,entryZ,exitZ,finishZ}=geometry;
  let prior,failure,entered=false,midpoint=false,exited=false,insideSamples=0;
  let lane=Infinity,wall=Infinity,roof=Infinity,covered=0,rear;
  function result(){
    return {failure,metrics:{...(prior?{envelope:'wheel-poses'}:{}),
      opticsMeasured:false,entryZ:round(entryZ),exitZ:round(exitZ),insideSamples,
      coveredDistanceM:round(covered),exitClearanceM:round(rear),minLaneClearanceM:round(lane),
      minWallClearanceM:round(wall),minRoofClearanceM:round(roof)}};
  }
  function sample(pose,raw){
    if(failure)return result();
    const {positionM,heading}=pose,z=positionM[2];
    const boxes=footprint(positionM,heading,raw?.wheels,scale);
    if(!boxes||boxes.slice(2).some(b=>Math.abs(b.pos[1]-positionM[1])>.08*scale)){
      failure='no-pose';return result();
    }
    const bounds=vehicleBounds(pose,boxes,scale);
    lane=Math.min(lane,bounds.lo-laneLo,laneHi-bounds.hi);
    // Sweep tyre corners between observations for rejection only. Gate
    // credit and the signed rear clearance always use actual observations.
    failure=sweepFootprint(prior?.boxes,boxes,box=>{
      for(const [x] of footprintCorners(box))lane=Math.min(lane,x-laneLo,laneHi-x);
    });
    const overlaps=f=>bounds.front>=f.begin&&bounds.back<=f.end;
    for(const f of left)if(overlaps(f))wall=Math.min(wall,bounds.lo-f.right);
    for(const f of right)if(overlaps(f))wall=Math.min(wall,f.left-bounds.hi);
    for(const f of panels)if(overlaps(f))roof=Math.min(roof,f.bottom-bounds.top);
    if(wall<=0||roof<=0)failure??='collision';
    if(lane<=0)failure??='lane-departure';
    if(failure)return result();
    rear=bounds.back-exitZ;
    if(prior?.z<entryZ&&z>=entryZ)entered=true;
    if(entered&&bounds.back>=entryZ&&bounds.front<=exitZ){
      insideSamples++;
      if(z>=(entryZ+exitZ)/2)midpoint=true;
    }
    if(midpoint&&prior?.z<exitZ&&z>=exitZ)exited=true;
    // Count a covered station only once, including partial portal crossings.
    if(entered)covered=Math.max(covered,Math.min(exitZ,z)-entryZ);
    prior={boxes,z};
    return result();
  }
  function finish(pose){
    if(!exited||!(rear>0)||pose.positionM[2]<finishZ||pose.fromFinishM>finishToleranceM||
        !close(covered,exitZ-entryZ))failure??='finish-missed';
    if(pose.speedMps>.06)failure??='stop-unconfirmed';
    return result();
  }
  return {sample,finish};
}

export function tunnelRoute(id,network=playgroundPreset('ground')){
  if(id!=='tunnel-entry')throw new TypeError('Unknown tunnel course.');
  const {zoneId,spawn}=resolveGroundScenario(id,network);
  const scale=roadScales[id],geometry=tunnelGeometry(network,spawn);
  const [x,y,z]=spawn.positionM,{entryZ,exitZ,finishZ}=geometry;
  const gates=[entryZ,(entryZ+exitZ)/2,exitZ].map((at,i)=>({id:['entry','interior','exit'][i],stationM:at-z}));
  const limits={minLaneClearanceM:0,minRoofClearanceM:0,minWallClearanceM:0,
    minExitClearanceM:0,coveredDistanceM:round(exitZ-entryZ)};
  return {id,zoneId,scale,pathM:[spawn.positionM,[x,y,finishZ]],gates,limits,
    maxOffsetM:.45,finishToleranceM,headingToleranceDeg:8,maxTimeS:240,createJudge:()=>createJudge(geometry,scale)};
}
