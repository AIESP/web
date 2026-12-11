// Shared metre-based road alignment. Rendered ribbons, marking strips and
// small contact slabs sample the same centreline and arc-length stations.
const add=(a,b)=>a.map((value,index)=>value+b[index]);
const sub=(a,b)=>a.map((value,index)=>value-b[index]);
const scale=(a,value)=>a.map(entry=>entry*value);
const mix=(a,b,t)=>a.map((value,index)=>value+(b[index]-value)*t);
const norm=a=>Math.hypot(...a);
const unit=a=>scale(a,1/norm(a));
const distance=(a,b)=>norm(sub(a,b));
const dot=(a,b)=>a.reduce((sum,value,index)=>sum+value*b[index],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const angle=(a,b)=>Math.acos(Math.max(-1,Math.min(1,dot(unit(a),unit(b)))));
const cache=new WeakMap();

function appendLine(output,a,b,maxSegmentM) {
  const count=Math.max(1,Math.ceil(distance(a,b)/maxSegmentM));
  for(let index=1;index<=count;index++) output.push(mix(a,b,index/count));
}

function appendCurve(output,a,corner,b,{maxTurnRad,maxChordErrorM,maxSegmentM},depth=0) {
  const centre=mix(mix(a,corner,.5),mix(corner,b,.5),.5);
  const chordCentre=mix(a,b,.5);
  const bend=angle(sub(corner,a),sub(b,corner));
  if(depth<14 && (bend>maxTurnRad || distance(centre,chordCentre)>maxChordErrorM || distance(a,b)>maxSegmentM)) {
    const left=mix(a,corner,.5),right=mix(corner,b,.5);
    const options={maxTurnRad,maxChordErrorM,maxSegmentM};
    appendCurve(output,a,left,centre,options,depth+1);
    appendCurve(output,centre,right,b,options,depth+1);
  } else output.push(b);
}

export function smoothRoadPath(points,{cornerRadiusM=22,maxSegmentM=20,maxTurnDeg=1.5,maxChordErrorM=.025}={}) {
  const input=points.filter((point,index)=>index===0||distance(point,points[index-1])>1e-8);
  if(input.length<2) throw new TypeError('A road alignment needs two distinct points.');
  const output=[input[0]];
  const options={maxSegmentM,maxTurnRad:maxTurnDeg*Math.PI/180,maxChordErrorM};
  for(let index=1;index<input.length-1;index++) {
    const previous=input[index-1],corner=input[index],next=input[index+1];
    const beforeDistance=distance(previous,corner),afterDistance=distance(corner,next);
    if(!cornerRadiusM || angle(sub(corner,previous),sub(next,corner))<1e-6) {
      appendLine(output,output.at(-1),corner,maxSegmentM);
      continue;
    }
    const offset=Math.min(cornerRadiusM,beforeDistance/3,afterDistance/3);
    const before=mix(corner,previous,offset/beforeDistance),after=mix(corner,next,offset/afterDistance);
    appendLine(output,output.at(-1),before,maxSegmentM);
    appendCurve(output,before,corner,after,options);
  }
  appendLine(output,output.at(-1),input.at(-1),maxSegmentM);
  return output.filter((point,index)=>index===0||distance(point,output[index-1])>1e-8);
}

export function circularRoadPath({centreM,radiusM,startRad,sweepRad,startY=centreM[1],endY=startY,maxTurnDeg=1.5}) {
  const count=Math.max(2,Math.ceil(Math.abs(sweepRad)/(maxTurnDeg*Math.PI/180)));
  return Array.from({length:count+1},(_,index)=>{
    const t=index/count,heading=startRad+sweepRad*t;
    return [centreM[0]+radiusM*Math.cos(heading),startY+(endY-startY)*t,centreM[2]+radiusM*Math.sin(heading)];
  });
}

export function roadSegmentFrame(a,b) {
  const forward=unit(sub(b,a));
  const horizontal=Math.hypot(forward[0],forward[2]);
  const right=[-forward[2]/horizontal,0,forward[0]/horizontal],up=cross(right,forward),left=scale(right,-1);
  const y=Math.asin(Math.max(-1,Math.min(1,forward[0])));
  const rotationRad=Math.abs(forward[0])<.9999999
    ? [Math.atan2(-forward[1],forward[2]),y,Math.atan2(-up[0],left[0])]
    : [Math.atan2(up[2],up[1]),y,0];
  return {forward,right,up,rotationRad,lengthM:distance(a,b)};
}

function alignment(road) {
  if(cache.has(road)) return cache.get(road);
  const points=road.pointsM,stations=[0],frames=[];
  for(let index=1;index<points.length;index++) stations.push(stations.at(-1)+distance(points[index-1],points[index]));
  const closed=distance(points[0],points.at(-1))<1e-6;
  for(let index=0;index<points.length;index++) {
    const previous=index?points[index-1]:closed?points.at(-2):null;
    const next=index<points.length-1?points[index+1]:closed?points[1]:null;
    const incoming=previous?unit(sub(points[index],previous)):null;
    const outgoing=next?unit(sub(next,points[index])):null;
    const forward=incoming&&outgoing?unit(add(incoming,outgoing)):incoming??outgoing;
    const horizontal=Math.hypot(forward[0],forward[2]),right=[-forward[2]/horizontal,0,forward[0]/horizontal];
    frames.push({forward,right,up:cross(right,forward)});
  }
  const result={points,stations,frames,lengthM:stations.at(-1)};
  cache.set(road,result);
  return result;
}

export function sampleRoadAlignment(road,atM,offsetM=0) {
  const {points,stations,frames,lengthM}=alignment(road);
  const at=Math.max(0,Math.min(lengthM,atM));
  let low=0,high=stations.length-1;
  while(high-low>1) {
    const middle=Math.floor((low+high)/2);
    if(stations[middle]<=at) low=middle;else high=middle;
  }
  const t=(at-stations[low])/(stations[high]-stations[low]);
  const forward=unit(mix(frames[low].forward,frames[high].forward,t));
  const horizontal=Math.hypot(forward[0],forward[2]),right=[-forward[2]/horizontal,0,forward[0]/horizontal];
  const up=cross(right,forward),positionM=add(mix(points[low],points[high],t),scale(right,offsetM));
  return {positionM,point:positionM,forward,right,up,yaw:Math.atan2(-forward[0],-forward[2]),stationM:at,
    rotationRad:roadSegmentFrame([0,0,0],forward).rotationRad};
}

export function roadLengthM(road) {
  return alignment(road).lengthM;
}

export function createRoadRibbon(road,{widthM=road.widthM,offsetM=0,heightM=0,tileM=2,startM=0,endM=roadLengthM(road)}={}) {
  const {stations,lengthM}=alignment(road);
  const begin=Math.max(0,Math.min(lengthM,startM)),end=Math.max(begin,Math.min(lengthM,endM));
  const samples=[begin,...stations.filter(value=>value>begin+1e-8&&value<end-1e-8),end];
  const positions=[],normals=[],uvs=[],indices=[];
  for(const [index,at] of samples.entries()) {
    const frame=sampleRoadAlignment(road,at,offsetM);
    for(const side of [-1,1]) {
      positions.push(...add(add(frame.positionM,scale(frame.right,side*widthM/2)),scale(frame.up,heightM)));
      normals.push(...frame.up);
      uvs.push((offsetM+side*widthM/2)/tileM,at/tileM);
    }
    if(index) {
      const a=(index-1)*2,b=index*2;
      indices.push(a,a+1,b,a+1,b+1,b);
    }
  }
  return {positions,normals,uvs,indices};
}

export function minimumRoadRadiusM(road) {
  let minimum=Infinity;
  for(let index=1;index<road.pointsM.length-1;index++) {
    const a=road.pointsM[index-1],b=road.pointsM[index],c=road.pointsM[index+1];
    const ab=[b[0]-a[0],b[2]-a[2]],bc=[c[0]-b[0],c[2]-b[2]];
    const twiceArea=Math.abs(ab[0]*bc[1]-ab[1]*bc[0]);
    if(twiceArea<1e-8) continue;
    const radius=Math.hypot(...ab)*Math.hypot(...bc)*Math.hypot(c[0]-a[0],c[2]-a[2])/(2*twiceArea);
    minimum=Math.min(minimum,radius);
  }
  return Number.isFinite(minimum)?minimum:null;
}
