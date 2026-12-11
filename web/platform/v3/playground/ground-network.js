// Full-size, right-hand-traffic proving campus. Geometry, route topology and
// contact proxies share metre-based, Y-up coordinates. A road point is the
// pavement datum, so adjacent decks meet at the same top surface.
const WHITE = '#ecece5';
const YELLOW = '#edc332';
const ASPHALT = '#454b4b';
const ROAD_THICKNESS_M = .3;
const LANE_WIDTH_M = 3.5;
const MOTORWAY_LANE_WIDTH_M = 3.75;
const MAX_SEGMENT_M = 24;
const add = (a,b) => a.map((value,index)=>value+b[index]);
const sub = (a,b) => a.map((value,index)=>value-b[index]);
const scale = (a,value) => a.map(entry=>entry*value);
const length = a => Math.hypot(...a);
const mix = (a,b,value) => a.map((entry,index)=>entry+(b[index]-entry)*value);
const distance = (a,b) => length(sub(a,b));
const box = (id,sizeM,positionM,color,extra={}) => ({
  id,shape:'box',sizeM,positionM,color,solid:true,...extra,
});
const cylinder = (id,radiusM,heightM,positionM,color,extra={}) => ({
  id,shape:'cylinder',radiusM,heightM,positionM,color,solid:true,...extra,
});

function sampledLine(a,b,maxLength=MAX_SEGMENT_M) {
  const count = Math.max(1,Math.ceil(distance(a,b)/maxLength));
  return Array.from({length:count},(_,index)=>mix(a,b,index/count));
}

function roundedPath(points,radius=22) {
  if (points.length===2) return [...sampledLine(...points),points[1]];
  const path = [points[0]];
  for (let index=1;index<points.length-1;index++) {
    const previous=points[index-1],corner=points[index],next=points[index+1];
    const offset=Math.min(radius,distance(previous,corner)/3,distance(corner,next)/3);
    const before=mix(corner,previous,offset/distance(corner,previous));
    const after=mix(corner,next,offset/distance(corner,next));
    path.push(...sampledLine(path.at(-1),before).slice(1),before);
    const count=Math.max(3,Math.ceil((distance(before,corner)+distance(corner,after))/8));
    for (let sample=1;sample<=count;sample++) {
      const t=sample/count;
      path.push(mix(mix(before,corner,t),mix(corner,after,t),t));
    }
  }
  const last=points.at(-1);
  path.push(...sampledLine(path.at(-1),last).slice(1),last);
  return path.filter((point,index)=>index===0 || distance(point,path[index-1])>1e-6);
}

function roadFrame(a,b) {
  const delta=sub(b,a),horizontal=Math.hypot(delta[0],delta[2]);
  const forward=scale(delta,1/length(delta));
  const left=[delta[2]/horizontal,0,-delta[0]/horizontal];
  const up=[forward[1]*left[2],forward[2]*left[0]-forward[0]*left[2],-forward[1]*left[0]];
  const y=Math.asin(Math.max(-1,Math.min(1,forward[0])));
  const rotationRad=Math.abs(forward[0])<.9999999
    ? [Math.atan2(-forward[1],forward[2]),y,Math.atan2(-up[0],left[0])]
    : [Math.atan2(up[2],up[1]),y,0];
  return {forward,up,right:scale(left,-1),rotationRad,lengthM:length(delta)};
}

function station(road,atM,offsetM=0) {
  const points=road.pointsM;
  let remaining=Math.max(0,Math.min(road.lengthM,atM));
  for (let index=1;index<points.length;index++) {
    const frame=roadFrame(points[index-1],points[index]);
    if (remaining<=frame.lengthM || index===points.length-1) {
      return {...frame,point:add(mix(points[index-1],points[index],remaining/frame.lengthM),scale(frame.right,offsetM))};
    }
    remaining-=frame.lengthM;
  }
}

function laneSpawn(road,atM) {
  const pose=station(road,atM,road.bidirectional?(road.laneWidthM+road.medianWidthM)/2:0);
  return {positionM:pose.point,headingDeg:Math.atan2(-pose.forward[0],-pose.forward[2])*180/Math.PI};
}

function deck(objects,road) {
  for (let index=1;index<road.pointsM.length;index++) {
    const a=road.pointsM[index-1],b=road.pointsM[index],frame=roadFrame(a,b);
    const adjacent=road.pointsM[Math.min(index+1,road.pointsM.length-1)];
    const turn=index<road.pointsM.length-1
      ? Math.acos(Math.max(-1,Math.min(1,frame.forward.reduce((sum,value,i)=>sum+value*roadFrame(b,adjacent).forward[i],0)))) : 0;
    const overlap=.08+Math.min(road.widthM,road.widthM*Math.tan(turn/2));
    objects.push(box(`${road.id}-surface-${index}`,[road.widthM,ROAD_THICKNESS_M,frame.lengthM+overlap],
      add(mix(a,b,.5),scale(frame.up,-ROAD_THICKNESS_M/2)),ASPHALT,
      {rotationRad:frame.rotationRad,role:'road-surface',roadId:road.id,friction:road.friction ?? .9}));
  }
}

function marking(objects,road,id,startM,endM,offsetM,color,width=.15) {
  for (let at=startM;at<endM-.01;) {
    const a=station(road,at,offsetM),next=Math.min(at+6,endM),b=station(road,next,offsetM);
    const frame=roadFrame(a.point,b.point);
    objects.push(box(`${road.id}-${id}-${Math.round(at*100)}`,[width,.008,frame.lengthM+.015],
      add(mix(a.point,b.point,.5),scale(frame.up,.006)),color,
      {rotationRad:frame.rotationRad,solid:false,role:'paint',roadId:road.id,marking:id}));
    at=next;
  }
}

function roadMarkings(objects,road,junctions,crosswalks) {
  const protectedAt=at=>{
    const point=station(road,at).point;
    return junctions.some(junction=>distance(point,junction)<10) || crosswalks.some(crosswalk=>distance(point,crosswalk)<3);
  };
  const intervals=[];
  let begin=null;
  for (let at=0;at<=road.lengthM;at+=2) {
    if (!protectedAt(at) && begin===null) begin=at;
    if ((protectedAt(at) || at+2>road.lengthM) && begin!==null) {
      intervals.push([begin,Math.min(at,road.lengthM)]);begin=null;
    }
  }
  for (const [begin,end] of intervals) {
    const half=(road.lanes*road.laneWidthM+road.medianWidthM)/2;
    marking(objects,road,'left-edge',begin,end,-half,road.bidirectional?WHITE:YELLOW);
    marking(objects,road,'right-edge',begin,end,half,WHITE);
    if (road.bidirectional) {
      marking(objects,road,'opposing-left',begin,end,-road.medianWidthM/2-.13,YELLOW);
      marking(objects,road,'opposing-right',begin,end,road.medianWidthM/2+.13,YELLOW);
    }
    for (let lane=1;lane<road.lanes;lane++) {
      if (road.bidirectional && lane===road.lanes/2) continue;
      const offset=-half+lane*road.laneWidthM+(road.bidirectional&&lane>road.lanes/2?road.medianWidthM:0);
      if (road.solidLaneLines) marking(objects,road,`lane-${lane}`,begin,end,offset,WHITE);
      else for (let at=Math.ceil(begin/road.dashPeriodM)*road.dashPeriodM;at<end;at+=road.dashPeriodM) {
        marking(objects,road,`lane-${lane}`,at,Math.min(at+road.dashLengthM,end),offset,WHITE);
      }
    }
  }
}

function median(objects,road) {
  if (!road.medianWidthM) return;
  for (let index=1;index<road.pointsM.length;index++) {
    if (index===1 || index===road.pointsM.length-1) continue;
    const a=road.pointsM[index-1],b=road.pointsM[index],frame=roadFrame(a,b);
    objects.push(box(`${road.id}-median-${index}`,[road.medianWidthM,.65,Math.max(.1,frame.lengthM-.08)],
      add(mix(a,b,.5),scale(frame.up,.325)),'#8e9991',
      {role:'median',roadId:road.id,rotationRad:frame.rotationRad}));
  }
}

function guardrails(objects,road) {
  const sides=road.guardrailSides ?? [-1,1];
  const clearance=road.role==='ramp'?30:18;
  for (const side of sides) {
    for (let at=clearance;at<road.lengthM-clearance;at+=18) {
      const a=station(road,at,side*(road.widthM/2+.15));
      const b=station(road,Math.min(at+18,road.lengthM),side*(road.widthM/2+.15));
      const frame=roadFrame(a.point,b.point);
      objects.push(box(`${road.id}-guardrail-${side}-${at}`,[.16,.72,frame.lengthM+.08],
        add(mix(a.point,b.point,.5),[0,.64,0]),'#9babad',
        {rotationRad:frame.rotationRad,role:'guardrail',roadId:road.id}));
    }
  }
}

function crossing(objects,id,centre,headingRad,widthM=14) {
  const right=[Math.cos(headingRad),0,-Math.sin(headingRad)];
  const forward=[-Math.sin(headingRad),0,-Math.cos(headingRad)];
  const spacing=1.05;
  const count=Math.floor(widthM/spacing);
  for (let index=0;index<count;index++) {
    const offset=(index-(count-1)/2)*spacing;
    objects.push(box(`${id}-zebra-${index}`,[.45,.008,4],add(add(centre,scale(right,offset)),[0,.006,0]),WHITE,
      {solid:false,rotationRad:[0,headingRad,0],role:'paint',marking:'zebra'}));
  }
  objects.push(box(`${id}-stop-line`,[widthM/2-.5,.008,.4],
    add(add(centre,scale(forward,-3.2)),scale(right,widthM/4)),WHITE,
    {solid:false,rotationRad:[0,headingRad,0],role:'paint',marking:'stop-line'}));
}

function junctionCrossings(objects,id,centre,widthM=14) {
  for (let side=0;side<4;side++) {
    const heading=side*Math.PI/2;
    const offset=[Math.sin(heading)*12,0,Math.cos(heading)*12];
    crossing(objects,`${id}-${side}`,add(centre,offset),heading,widthM);
  }
}

function zone(id,name,positionM,roadIds,spawn,eyeOffset=[34,27,38]) {
  return {id,name,positionM,roadIds,spawn,headingDeg:spawn.headingDeg,
    view:{eyeM:add(positionM,eyeOffset),targetM:add(positionM,[0,1,0])}};
}

export const CHINA_ROAD_STANDARDS = Object.freeze({
  trafficSide:'right',units:'metres',urbanLaneWidthM:LANE_WIDTH_M,motorwayLaneWidthM:MOTORWAY_LANE_WIDTH_M,
  markingLineWidthM:.15,stopLineWidthM:.4,zebraStripeWidthM:.45,zebraGapM:.6,
  urbanDashM:[2,4],motorwayDashM:[6,9],maximumRampGrade:.05,
  references:[
    {id:'GB 5768.3-2025',name:'道路交通标志和标线 第3部分 道路交通标线',
      url:'https://openstd.samr.gov.cn/bzgk/std/newGbInfo?hcno=A9BE85F3DDD0EC531B98C84B3312E240',effective:'2026-05-01'},
    {id:'GB 5768.2-2022',name:'道路交通标志和标线 第2部分 道路交通标志',
      url:'https://openstd.samr.gov.cn/bzgk/std/newGbInfo?hcno=15B1FC09EE1AE92F1A9EC97BA3C9E451'},
    {id:'CJJ 37-2012 (2016)',name:'城市道路工程设计规范 5.3.2',
      url:'https://ebook.chinabuilding.com.cn/zbooklib/book/detail/show?SiteID=1&bookID=77881'},
    {id:'JTG B01-2014',name:'公路工程技术标准 4.0.2',
      url:'https://xxgk.mot.gov.cn/2020/jigou/glj/202006/P020230628577830212881.pdf'},
    {id:'GB 5768.3-2025 update',name:'左侧边缘线采用黄色等标线修订说明',
      url:'https://www.samr.gov.cn/xw/sj/art/2025/art_4d9cbb4359e547d59122b95352d5fd47.html'},
  ],
  scope:'Measured lane widths, right-hand route layout and referenced marking conventions for a simulation campus.',
});

export function createGroundNetwork() {
  const objects=[],roads=[];
  const A=[-1.75,0,45],B=[-1.75,0,-80],C=[-1.75,0,-190],D=[-1.75,0,-300],E=[-1.75,0,-410],F=[-1.75,0,-560];
  const G=[340,0,-560],H=[340,0,-400],T1=[340,0,-350],T2=[340,0,-220],I=[340,0,-190],Q=[340,0,-80],J=[340,0,45];
  const R=[145,0,-80],RW=[125,0,-80],RN=[145,0,-100],RE=[165,0,-80],RS=[145,0,-60];
  const X=[145,0,-190],Y=[145,0,-300],S=[145,0,45],P=[230,0,45],L=[-25,7.5,-410],M=[140,7.5,-410];
  const W1=[-150,0,-80],W2=[-150,0,-300],K=[-280,0,-410],LoopEnd=[160,0,-410];
  const makeRoad=(id,name,points,options={})=>{
    const {elevated=false,guarded=elevated,rounding=22,...settings}=options;
    const laneWidthM=settings.laneWidthM ?? LANE_WIDTH_M,lanes=settings.lanes ?? 2,medianWidthM=settings.medianWidthM ?? 0;
    const pointsM=roundedPath(points,rounding);
    const road={id,name,pointsM,laneWidthM,lanes,medianWidthM,widthM:lanes*laneWidthM+medianWidthM+1,bidirectional:true,speedKph:30,
      role:'urban',dashLengthM:2,dashPeriodM:6,...settings,
      lengthM:pointsM.slice(1).reduce((total,point,index)=>total+distance(pointsM[index],point),0),links:[]};
    roads.push(road);deck(objects,road);
    if (guarded) guardrails(objects,road);
    median(objects,road);
    return road;
  };
  const four={lanes:4};
  const motorway={lanes:4,laneWidthM:MOTORWAY_LANE_WIDTH_M,medianWidthM:2,speedKph:60,dashLengthM:6,dashPeriodM:15,role:'arterial',guarded:false};
  makeRoad('urban-start',['城市起步道路','Urban starting avenue'],[A,B],four);
  makeRoad('urban-main',['施工与交通测试大道','Construction and traffic avenue'],[B,C],four);
  makeRoad('urban-north',['城市北段','North urban avenue'],[C,D],four);
  makeRoad('urban-underpass',['立交下穿道路','Interchange underpass'],[D,E],four);
  makeRoad('north-approach',['北部连接道','Northern connector'],[E,F],four);
  makeRoad('ring-north',['北侧快速环线','North ring road'],[F,[65,0,-625],[260,0,-625],G],motorway);
  makeRoad('ring-east-north',['东侧快速环线','East ring approach'],[G,H],motorway);
  makeRoad('tunnel-approach',['隧道入口连接道','Tunnel approach'],[H,T1],motorway);
  const tunnel=makeRoad('tunnel-road',['双向四车道隧道','Four-lane tunnel'],[T1,T2],{...motorway,guarded:false,solidLaneLines:true});
  makeRoad('tunnel-exit',['隧道出口连接道','Tunnel exit connector'],[T2,I],motorway);
  makeRoad('ring-east-city',['东侧城市连接道','East urban connector'],[I,Q],four);
  makeRoad('ring-east-south',['道口与收费连接道','Rail and toll approach'],[Q,J],four);
  makeRoad('ring-south-east',['南环东段','Southeast ring road'],[J,P],four);
  makeRoad('ring-south-middle',['南环中段','South ring central road'],[P,S],four);
  makeRoad('ring-south-west',['南环西段','Southwest ring road'],[S,A],four);
  makeRoad('city-east',['城市横向道路','Urban cross street'],[B,RW]);
  makeRoad('city-middle',['信号灯十字路口横向道路','Signal-junction cross street'],[C,X]);
  makeRoad('city-north',['北部横向连接道','North city connector'],[D,Y]);
  makeRoad('town-south',['环岛南进口','Roundabout south approach'],[S,RS]);
  makeRoad('town-north',['环岛北进口','Roundabout north approach'],[RN,X]);
  makeRoad('town-avenue',['城市纵向道路','Town avenue'],[X,Y]);
  makeRoad('town-east',['环岛东侧道路','Roundabout east approach'],[RE,Q]);
  const circlePoints=Array.from({length:33},(_,index)=>{
    const angle=-index*Math.PI/16;
    return [R[0]+20*Math.cos(angle),0,R[2]+20*Math.sin(angle)];
  });
  // Keep all four connection stations as exact vertices of the roundabout.
  const roundabout=makeRoad('roundabout-road',['单向环岛','One-way roundabout'],circlePoints,
    {lanes:1,laneWidthM:5,bidirectional:false,speedKph:20,rounding:0});
  roundabout.pointsM[0]=RE;
  roundabout.pointsM[8]=RN;
  roundabout.pointsM[16]=RW;
  roundabout.pointsM[24]=RS;
  roundabout.pointsM[32]=RE;
  objects.push(cylinder('roundabout-island',16.5,.25,[145,.125,-80],'#6b8064',{role:'landscape'}));
  makeRoad('west-approach',['西侧城市道路','West urban approach'],[B,W1]);
  const sBends=makeRoad('s-bends-road',['连续 S 弯','Continuous S-bend road'],[W1,[-150,0,-110],[-110,0,-155],[-190,0,-225],W2],{rounding:28});
  makeRoad('west-return',['西侧返回道路','West return road'],[W2,D]);
  makeRoad('west-interchange',['西侧立交连接道','West interchange connector'],[W2,[-280,0,-300],K],{rounding:35});
  makeRoad('west-north',['西北环路','Northwest loop'],[K,[-280,0,-560],F],{...four,rounding:40});
  const surfaceLoop=makeRoad('surface-loop',['坡道与低附着测试道','Grade and low-friction loop'],
    [W1,[-250,0,-80],[-285,0,-135],[-285,3,-220],[-250,0,-300],W2],{laneWidthM:3.25,rounding:22,role:'test'});
  makeRoad('interchange-west-ramp',['立交西上坡','West interchange rising ramp'],[K,L],
    {...motorway,elevated:true,guarded:true,guardrailSides:[-1]});
  const bridge=makeRoad('interchange-deck',['立交上层桥面','Upper interchange deck'],[L,M],{...motorway,elevated:true,guarded:true,solidLaneLines:true});
  makeRoad('interchange-east-ramp',['立交东下坡','East interchange descending ramp'],[M,[170,7.5,-410],H],
    {...motorway,elevated:true,guarded:true,rounding:14});
  const entryRamp=makeRoad('entry-ramp',['城市汇入匝道','Urban motorway entry ramp'],
    [K,[-240,40*7.5/255,-380],[-150,130*7.5/255,-395],[-25,7.5,-403.375]],
    {lanes:1,laneWidthM:3.75,bidirectional:false,speedKph:30,role:'ramp',guarded:true,rounding:20});
  makeRoad('loop-ramp',['立交环形匝道','Loop interchange ramp'],
    [[140,7.5,-403.375],[185,9.5,-375],[275,9.5,-375],[305,9.5,-445],
      [305,6.3,-510],[260,4.5,-555],[195,3,-555],[150,1.5,-510],[150,.3,-450],LoopEnd],
    {lanes:1,laneWidthM:3.75,bidirectional:false,speedKph:25,role:'ramp',guarded:true,rounding:22});
  makeRoad('exit-ramp',['环形匝道出口与交织道','Loop ramp exit and weaving lane'],[LoopEnd,E],
    {lanes:1,laneWidthM:3.75,bidirectional:false,speedKph:30,role:'ramp'});
  makeRoad('parking-access',['停车区进场道路','Parking access'],[S,[145,0,95]],{speedKph:15});
  makeRoad('service-access',['服务区连接道','Service area access'],[[145,0,95],[230,0,95],P],{speedKph:15,rounding:12});
  objects.push(box('parking-pavement',[100,.3,55],[140,-.15,110],ASPHALT,{role:'road-surface',roadId:'parking-access',friction:.9}));
  objects.push(box('service-pavement',[80,.3,65],[235,-.15,110],ASPHALT,{role:'road-surface',roadId:'service-access',friction:.9}));
  makeRoad('dynamics-access',['机电台架连接道','Mechanical test apron access'],[A,[-45,0,45]],{speedKph:10,role:'test'});

  // Topology only links roads meeting at an equal-height station. A planar
  // crossing under the bridge never creates a route to its upper carriageway.
  const key=point=>point.map(value=>Math.round(value*1e4)).join(',');
  const stations=new Map();
  for (const road of roads) for (const point of road.pointsM) {
    const position=key(point);
    if (!stations.has(position)) stations.set(position,new Set());
    stations.get(position).add(road.id);
  }
  for (const road of roads) {
    road.links=[...new Set(road.pointsM.flatMap(point=>[...stations.get(key(point))]))].filter(id=>id!==road.id);
  }
  // Ramp noses meet the appropriate running lane, away from the opposing
  // centreline. These lane-offset joins are explicit to retain direction.
  const connections=[
    {from:'entry-ramp',to:'interchange-deck',positionM:[-25,7.5,-403.375],toDirection:'forward',kind:'merge'},
    {from:'interchange-deck',to:'loop-ramp',positionM:[140,7.5,-403.375],toDirection:'forward',kind:'exit'},
  ];
  for (const {from,to} of connections) {
    const a=roads.find(road=>road.id===from),b=roads.find(road=>road.id===to);
    if (!a.links.includes(to)) a.links.push(to);
    if (!b.links.includes(from)) b.links.push(from);
  }
  const junctions=[A,B,C,D,E,F,G,H,I,Q,J,S,P,X,Y,RE,RN,RW,RS];
  const crosswalks=[[-1.75,0,-48],[340,0,-132]];
  for (const point of [C,X]) for (let side=0;side<4;side++) {
    const heading=side*Math.PI/2;
    crosswalks.push(add(point,[Math.sin(heading)*12,0,Math.cos(heading)*12]));
  }
  for (const road of roads) roadMarkings(objects,road,junctions,crosswalks);
  junctionCrossings(objects,'town-signal',C);
  junctionCrossings(objects,'town-unsignal',X,7);
  crossing(objects,'town-pedestrian',[-1.75,0,-48],0);
  crossing(objects,'east-pedestrian',[340,0,-132],Math.PI);
  for (let index=0;index<10;index++) {
    const x=100+index*3;
    objects.push(box(`parking-bay-divider-${index}`,[.1,.008,5.3],[x,.006,111.5],WHITE,{solid:false,role:'paint',marking:'parking-bay'}));
  }
  objects.push(box('parking-bay-backline',[27,.008,.1],[113.5,.006,114.15],WHITE,{solid:false,role:'paint',marking:'parking-bay'}));
  for (let index=0;index<5;index++) {
    objects.push(box(`parallel-bay-${index}`,[6,.008,.1],[101+index*7,.006,127],WHITE,{solid:false,role:'paint',marking:'parking-bay'}));
    objects.push(box(`parallel-bay-end-${index}`,[.1,.008,2.5],[98+index*7,.006,125.75],WHITE,{solid:false,role:'paint',marking:'parking-bay'}));
  }
  // Tunnel openings retain the complete paved width and 6.4 m clearance.
  for (let index=0;index<10;index++) {
    const z=-343.5+index*13;
    for (const side of [-1,1]) objects.push(box(`tunnel-wall-${side}-${index}`,[.5,6.4,13.08],
      [340+side*(tunnel.widthM/2+.25),3.2,z],'#a6aaa7',{role:'tunnel-wall',roadId:tunnel.id}));
    objects.push(box(`tunnel-roof-${index}`,[tunnel.widthM+1,.65,13.08],[340,6.725,z],'#858c87',
      {role:'tunnel-roof',roadId:tunnel.id}));
  }
  for (const [index,x] of [-70,65,120].entries()) {
    for (const side of [-1,1]) objects.push(box(`bridge-pier-${index}-${side}`,[1.2,7.2,1.2],[x,3.6,-410+side*6.3],
      '#a1aaa7',{role:'bridge-pier',roadId:bridge.id}));
  }
  // Separate mechanical testing apron joins the urban start without occupying
  // its active lane. Rollers turn in the same contact world as the vehicle.
  objects.push(box('mechanical-apron',[40,.3,35],[-48,-.15,45],ASPHALT,{role:'road-surface',roadId:'dynamics-access'}));
  for (let index=0;index<4;index++) objects.push(cylinder(`roller-${index}`,.12,2.7,[-51,.12,38+index*.32],
    '#9ba8ab',{role:'roller',roller:true,rotationRad:[0,0,Math.PI/2],friction:.52}));
  for (let index=0;index<4;index++) {
    const pose=station(surfaceLoop,155+index*.5,1.625);
    objects.push(box(`speed-bump-${index}`,[3.1,.06,.35],add(pose.point,scale(pose.up,.03)),
      index%2?YELLOW:'#262b2b',{role:'speed-bump',friction:.85,rotationRad:pose.rotationRad}));
  }
  for (const [id,at,width,run,friction,color] of [
    ['wet-surface-pad',180,3.1,24,.18,'#4c6468'],['split-friction-pad',212,1.5,22,.23,'#bac1b7'],
  ]) {
    const pose=station(surfaceLoop,at,1.625);
    objects.push(box(id,[width,.02,run],add(pose.point,scale(pose.up,.011)),color,
      {role:id==='wet-surface-pad'?'low-friction':'split-friction',friction,rotationRad:pose.rotationRad}));
  }

  const zones=[
    zone('town',['城市路口与路权','Urban junctions'],C,['urban-main','urban-north','city-middle'],{positionM:[0,0,-160],headingDeg:0}),
    zone('s-bends',['连续 S 弯与盲弯','S-bends and blind curves'],station(sBends,sBends.lengthM*.5).point,['s-bends-road'],laneSpawn(sBends,12)),
    zone('construction',['临时施工与改道','Temporary roadworks'],[0,0,-130],['urban-main'],{positionM:[0,0,-100],headingDeg:0}),
    zone('ramps',['上下匝道与交织','Ramps and weaving'],[-150,130*7.5/255,-395],['entry-ramp','loop-ramp','exit-ramp'],laneSpawn(entryRamp,10),[100,65,90]),
    zone('interchange',['多层立交选路','Multi-level interchange'],[70,7.5,-410],['interchange-deck','interchange-west-ramp','interchange-east-ramp'],
      laneSpawn(bridge,12),[95,70,105]),
    zone('tunnel',['隧道明暗与定位','Tunnel sensing'],[340,0,-285],['tunnel-approach','tunnel-road','tunnel-exit'],
      {positionM:[337.125,0,-365],headingDeg:180},[39,28,-65]),
    zone('bridge',['桥面与下穿通道','Bridge and underpass'],[-1.75,7.5,-410],['interchange-deck','urban-underpass','north-approach'],
      {positionM:[0,0,-380],headingDeg:0}),
    zone('parking',['停车与车库进出','Parking and garage access'],[140,0,110],['parking-access','service-access'],
      {positionM:[143.25,0,65],headingDeg:180}),
    zone('service',['收费、充电与服务区','Toll, charging and service'],[235,0,100],['service-access'],
      {positionM:[200,0,96.75],headingDeg:-90}),
    zone('surfaces',['坡道与低附着路面','Grades and surface grip'],station(surfaceLoop,190).point,['surface-loop'],laneSpawn(surfaceLoop,165)),
    zone('sensors',['遮挡、眩光与传感器挑战','Occlusion and sensing'],[-250,0,-95],['surface-loop'],
      laneSpawn(surfaceLoop,60)),
    zone('dynamics',['跟车、加塞与紧急停车','Vehicle interactions'],[338.25,0,-140],['ring-east-city'],
      {positionM:[338.25,0,-175],headingDeg:180}),
    zone('roundabout',['环岛与车道选择','Roundabout'],R,['roundabout-road','city-east','town-north','town-south','town-east'],
      {positionM:[105,0,-78.25],headingDeg:-90},[45,36,45]),
    zone('narrow-road',['窄道与会车','Narrow road negotiation'],station(surfaceLoop,222).point,['surface-loop'],laneSpawn(surfaceLoop,200)),
    zone('rail-crossing',['铁路道口与道闸','Rail crossing'],[340,0,5],['ring-east-south'],
      {positionM:[338.25,0,-25],headingDeg:180}),
  ];
  return {objects,roads,zones,connections,camera:{eyeM:[570,610,530],targetM:[55,0,-245]},
    bounds:{minM:[-330,-.5,-665],maxM:[395,24,160]},standards:CHINA_ROAD_STANDARDS,
    start:{positionM:[0,0,0],headingDeg:0},defaultVehicleScale:10};
}
