// Full-size, right-hand-traffic proving campus. Geometry, route topology and
// contact proxies share metre-based, Y-up coordinates. A road point is the
// pavement datum, so adjacent decks meet at the same top surface.
import {circularRoadPath,minimumRoadRadiusM,roadSegmentFrame,sampleRoadAlignment,smoothRoadPath} from './road-geometry.js';
import {hairpinCourse as bend,hairpinPoint,hairpinPath,hairpinMarkings} from './hairpin-course.js';
import {circleCourse,coursePoint,padMarkings} from './circle-course.js';
const WHITE = '#ecece5';
const YELLOW = '#edc332';
const ASPHALT = '#454b4b';
const ROAD_THICKNESS_M = .3;
const LANE_WIDTH_M = 3.5;
const MOTORWAY_LANE_WIDTH_M = 3.75;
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

const roadFrame=roadSegmentFrame;
const station=sampleRoadAlignment;

// Use the lane tangent, not the height of this deck. An elevated bridge
// may be level, and a reverse approach has the opposite signed grade.
function lanePose(pose,direction){
  const [x,y,z]=pose.forward;
  const gradePct=direction*y*100/Math.hypot(x,z);
  return {positionM:pose.point,headingDeg:Math.atan2(-direction*x,-direction*z)*180/Math.PI,
    ...(Math.abs(gradePct)>.001?{gradePct}:{})};
}

function laneSpawn(road,atM) {
  return lanePose(station(road,atM,road.bidirectional?(road.laneWidthM+road.medianWidthM)/2:0),1);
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
      {rotationRad:frame.rotationRad,solid:false,role:'paint',roadId:road.id,marking:id,
        startM:at,endM:next,offsetM,widthM:width}));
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

// Place each crossing on an actual approach, including narrower side roads.
// A dead or missing branch cannot contribute floating paint over the terrain.
function junctionCrossings(objects,id,centre,approaches,crosswalks) {
  for (const road of approaches) {
    const start=distance(road.pointsM[0],centre)<.01;
    if (!start && distance(road.pointsM.at(-1),centre)>.01) continue;
    const point=station(road,start?12:road.lengthM-12).point;
    const heading=Math.atan2(point[0]-centre[0],point[2]-centre[2]);
    crosswalks.push(point);
    crossing(objects,`${id}-${road.id}`,point,heading,road.lanes*road.laneWidthM);
  }
}

function zone(id,name,positionM,roadIds,spawn,eyeOffset=[34,27,38],fitAspect) {
  return {id,name,positionM,roadIds,spawn,headingDeg:spawn.headingDeg,
    view:{eyeM:add(positionM,eyeOffset),targetM:add(positionM,[0,1,0]),...(fitAspect?{fitAspect}:{})}};
}

function reverseLaneSpawn(road,atM) {
  return lanePose(station(road,atM,-(road.laneWidthM+road.medianWidthM)/2),-1);
}

function tunnelObjects(objects,road,{heightM=6,widthM=road.widthM,prefix=road.id}={}) {
  for(let at=0;at<road.lengthM;at+=8) {
    const a=station(road,at),b=station(road,Math.min(at+8,road.lengthM)),frame=roadFrame(a.point,b.point);
    for(const side of [-1,1]) objects.push(box(`${prefix}-wall-${side}-${at}`,[.5,heightM,frame.lengthM+.04],
      add(add(mix(a.point,b.point,.5),scale(frame.right,side*(widthM/2+.25))),scale(frame.up,heightM/2)),
      '#a0a6a2',{role:'tunnel-wall',roadId:road.id,rotationRad:frame.rotationRad}));
    objects.push(box(`${prefix}-roof-${at}`,[widthM+1,.65,frame.lengthM+.04],
      add(mix(a.point,b.point,.5),scale(frame.up,heightM+.325)),'#838b86',
      {role:'tunnel-roof',roadId:road.id,rotationRad:frame.rotationRad}));
  }
}

function bridgeSupportObjects(objects,bridge,road,{foundationY=-12}={}) {
  for(let at=25;at<road.lengthM;at+=55) {
    const pose=station(road,at),top=pose.point[1]-.3,height=top-foundationY;
    for(const side of [-1,1]) objects.push(box(`${bridge.id}-pier-${side}-${at}`,[1.2,height,1.5],
      add(add(pose.point,scale(pose.right,side*(road.widthM/2-.65))),[0,-.3-height/2,0]),'#a3aba6',
      {role:'bridge-pier',bridgeId:bridge.id,rotationRad:[0,pose.yaw,0]}));
  }
}

function archObjects(objects,bridge,road) {
  for(const side of [-1,1]) {
    let previous=null;
    for(let index=0;index<=40;index++) {
      const t=index/40,pose=station(road,10+t*(road.lengthM-20),side*(road.widthM/2-.5));
      const point=[pose.point[0],4+38*4*t*(1-t),pose.point[2]];
      if(previous) objects.push(box(`${bridge.id}-arch-${side}-${index}`,[.85,.85,distance(previous,point)+.06],
        mix(previous,point,.5),'#899a98',{role:'bridge-arch',bridgeId:bridge.id,rotationRad:roadFrame(previous,point).rotationRad}));
      if(index%4===0) {
        const top=pose.point[1]-.3,height=Math.max(.2,top-point[1]);
        objects.push(box(`${bridge.id}-arch-strut-${side}-${index}`,[.4,height,.4],
          [point[0],top-height/2,point[2]],'#8d9d9a',{role:'bridge-pier',bridgeId:bridge.id}));
      }
      previous=point;
    }
  }
}

function trussObjects(objects,bridge,pointsM,widthM,deckY,clearHeightM=6) {
  const route={pointsM,widthM},run=pointsM.slice(1).reduce((total,point,index)=>total+distance(pointsM[index],point),0);
  for(let at=0,index=0;at<run;at+=22,index++) {
    const a=station(route,at),b=station(route,Math.min(at+22,run)),span=distance(a.point,b.point),centre=mix(a.point,b.point,.5);
    const topY=deckY+clearHeightM+.3;
    objects.push(box(`${bridge.id}-cross-brace-${index}`,[widthM+.8,.6,.6],[centre[0],topY,centre[2]],
      '#839294',{role:'bridge-truss',bridgeId:bridge.id,rotationRad:[0,a.yaw,0]}));
    for(const side of [-1,1]) {
      const first=add(a.point,scale(a.right,side*(widthM/2+.25))),last=add(b.point,scale(b.right,side*(widthM/2+.25)));
      objects.push(box(`${bridge.id}-upper-chord-${side}-${index}`,[.45,.6,span+.05],
        [centre[0]+a.right[0]*side*(widthM/2+.25),topY,centre[2]+a.right[2]*side*(widthM/2+.25)],
        '#839294',{role:'bridge-truss',bridgeId:bridge.id,rotationRad:roadFrame(a.point,b.point).rotationRad}));
      const bottom=[first[0],deckY+.15,first[2]],top=[last[0],topY,last[2]];
      objects.push(box(`${bridge.id}-diagonal-${side}-${index}`,[.25,.25,distance(bottom,top)],
        mix(bottom,top,.5),'#7f8f91',{role:'bridge-truss',bridgeId:bridge.id,rotationRad:roadFrame(bottom,top).rotationRad}));
    }
  }
}

function railwayObjects(objects,railway) {
  for(let index=1;index<railway.pointsM.length;index++) {
    const a=railway.pointsM[index-1],b=railway.pointsM[index],frame=roadFrame(a,b),centre=mix(a,b,.5);
    objects.push(box(`${railway.id}-bed-${index}`,[4.3,.42,frame.lengthM+.05],add(centre,scale(frame.up,-.37)),
      '#6e756b',{role:'rail-ballast',railwayId:railway.id,rotationRad:frame.rotationRad}));
    for(const side of [-1,1]) objects.push(box(`${railway.id}-rail-${side}-${index}`,[.075,.16,frame.lengthM+.035],
      add(add(centre,scale(frame.right,side*railway.gaugeM/2)),scale(frame.up,-.08)),'#6a7576',
      {role:'rail',railwayId:railway.id,rotationRad:frame.rotationRad}));
  }
  for(let at=0;at<railway.lengthM;at+=2.4) {
    const pose=station(railway,at);
    objects.push(box(`${railway.id}-sleeper-${Math.round(at*10)}`,[2.6,.14,.24],add(pose.point,scale(pose.up,-.18)),
      '#a1a49a',{role:'rail-sleeper',railwayId:railway.id,rotationRad:pose.rotationRad,solid:false}));
  }
  for(let at=40;at<railway.lengthM;at+=65) {
    const pose=station(railway,at),height=pose.point[1]-.6;
    if(height<3) continue;
    objects.push(box(`${railway.id}-support-${at}`,[1.4,height,1.4],add(pose.point,[0,-.6-height/2,0]),
      '#99a5a1',{role:'rail-support',railwayId:railway.id}));
  }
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
  const objects=[],roads=[],railways=[],bridges=[],restrictions=[];
  const A=[-1.75,0,45],B=[-1.75,0,-80],C=[-1.75,0,-190],D=[-1.75,0,-300],E=[-1.75,0,-410],F=[-1.75,0,-560];
  const G=[340,0,-560],H=[340,0,-400],T1=[340,0,-350],T2=[340,0,-220],I=[340,0,-190],Q=[340,0,-80],J=[340,0,45];
  const R=[145,0,-80],RW=[125,0,-80],RN=[145,0,-100],RE=[165,0,-80],RS=[145,0,-60];
  const X=[145,0,-190],Y=[145,0,-300],S=[145,0,45],P=[230,0,45],L=[-25,7.5,-410],M=[140,7.5,-410];
  const W1=[-150,0,-80],W2=[-150,0,-300],K=[-280,0,-410],LoopEnd=[160,0,-410];
  const makeRoad=(id,name,points,options={})=>{
    const {elevated=false,guarded=elevated,rounding=22,pathPointsM,...settings}=options;
    const laneWidthM=settings.laneWidthM ?? LANE_WIDTH_M,lanes=settings.lanes ?? 2,medianWidthM=settings.medianWidthM ?? 0;
    const pointsM=pathPointsM ?? smoothRoadPath(points,{cornerRadiusM:rounding});
    const road={id,name,pointsM,laneWidthM,lanes,medianWidthM,widthM:lanes*laneWidthM+medianWidthM+1,bidirectional:true,speedKph:30,
      role:'urban',dashLengthM:2,dashPeriodM:6,...settings,
      lengthM:pointsM.slice(1).reduce((total,point,index)=>total+distance(pointsM[index],point),0),links:[]};
    road.minimumRadiusM=minimumRoadRadiusM(road);
    road.superelevationRad=0;
    if(road.minimumRadiusM && road.minimumRadiusM<50) road.speedKph=Math.min(road.speedKph,road.minimumRadiusM<20?15:25);
    roads.push(road);deck(objects,road);
    if (guarded) guardrails(objects,road);
    median(objects,road);
    return road;
  };
  const four={lanes:4};
  const motorway={lanes:4,laneWidthM:MOTORWAY_LANE_WIDTH_M,medianWidthM:2,speedKph:60,dashLengthM:6,dashPeriodM:15,role:'arterial',guarded:false};
  makeRoad('urban-start',['城市起步道路','Urban starting avenue'],[A,B],four);
  const urbanMain=makeRoad('urban-main',['施工与交通测试大道','Construction and traffic avenue'],[B,C],four);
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
  const circlePoints=circularRoadPath({centreM:R,radiusM:20,startRad:0,sweepRad:-Math.PI*2});
  // Keep all four connection stations as exact vertices of the roundabout.
  const roundabout=makeRoad('roundabout-road',['单向环岛','One-way roundabout'],circlePoints,
    {lanes:1,laneWidthM:5,bidirectional:false,speedKph:20,pathPointsM:circlePoints});
  objects.push(cylinder('roundabout-island',16.5,.25,[145,.125,-80],'#6b8064',{role:'landscape'}));
  makeRoad('west-approach',['西侧城市道路','West urban approach'],[B,W1]);
  const sBends=makeRoad('s-bends-road',['连续 S 弯','Continuous S-bend road'],[W1,[-150,0,-110],[-110,0,-155],[-190,0,-225],W2],{rounding:28});
  const W3=[-85,0,-300];
  makeRoad('west-return',['西侧返回道路','West return road'],[W2,W3]);
  makeRoad('west-return-east',['西侧返回道路东段','West return east section'],[W3,D]);
  makeRoad('city-west',['信号灯路口西出口','West junction exit'],[C,[-85,0,-190],W3],{rounding:24});
  makeRoad('city-middle-east',['无信号路口东出口','East junction exit'],[X,I]);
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

  const mountainBase=[-480,0,-410],hairpinStart=[-1120,22,-410],hairpinEnd=[-1120,26,-500];
  const upperHairpinStart=[-560,46,-500],upperHairpinEnd=[-560,50,-590],summit=[-1240,66,-590],tunnelFar=[-1460,66,-590];
  const archWest=[-1460,44,-1180],archEast=[-1160,44,-1180],mountainExit=[-560,0,-1180];
  const mountainOptions={laneWidthM:3.5,speedKph:20,role:'mountain',guarded:true,rounding:60};
  makeRoad('mountain-access',['山地连接道路','Mountain access road'],[K,mountainBase],{speedKph:30});
  const mountainClimb=makeRoad('mountain-climb',['盘山西向爬坡','Mountain west climb'],[mountainBase,hairpinStart],mountainOptions);
  const hairpin=makeRoad('mountain-hairpin',['西侧发夹弯','Western hairpin'],[hairpinStart,hairpinEnd],
    {...mountainOptions,pathPointsM:circularRoadPath({centreM:[-1120,22,-455],radiusM:45,startRad:Math.PI/2,
      sweepRad:Math.PI,startY:22,endY:26})});
  makeRoad('mountain-middle',['盘山东向爬坡','Mountain east climb'],[hairpinEnd,upperHairpinStart],mountainOptions);
  makeRoad('mountain-upper-hairpin',['东侧发夹弯','Eastern hairpin'],[upperHairpinStart,upperHairpinEnd],
    {...mountainOptions,pathPointsM:circularRoadPath({centreM:[-560,46,-545],radiusM:45,startRad:Math.PI/2,
      sweepRad:-Math.PI,startY:46,endY:50})});
  const summitRoad=makeRoad('mountain-summit',['山顶观景道路','Summit road'],[upperHairpinEnd,summit],mountainOptions);
  const mountainTunnel=makeRoad('mountain-tunnel-road',['穿山隧道','Mountain tunnel'],[summit,tunnelFar],
    {...mountainOptions,guarded:false,solidLaneLines:true});
  tunnelObjects(objects,mountainTunnel,{heightM:6});
  makeRoad('mountain-descent',['山脊下坡道路','Ridge descending road'],[tunnelFar,[-1530,66,-590],[-1530,44,-1180],archWest],mountainOptions);
  const archRoad=makeRoad('mountain-arch-bridge',['山谷拱桥','Valley arch bridge'],[archWest,archEast],
    {...mountainOptions,elevated:true,guarded:true});
  makeRoad('mountain-exit',['山地返回下坡','Mountain return descent'],
    [archEast,[-1160,30,-1600],[-650,13,-1600],mountainExit],mountainOptions);
  makeRoad('mountain-return',['山地北环连接道','Mountain north ring connector'],[mountainExit,[-480,0,-900],F],
    {...mountainOptions,rounding:80});

  const coastSouth=[540,0,45],coastNorth=[540,0,-560],seaSouthWest=[780,10,45],seaSouthEast=[1330,10,45];
  const islandSouth=[1570,0,45],islandNorth=[1570,0,-560],trussWest=[900,14,-560],trussEast=[1270,14,-560];
  const sharedWest=[900,14,-900],sharedEast=[1270,14,-900],coastFar=[540,0,-900],islandFar=[1570,0,-900];
  makeRoad('coast-south-access',['海湾南连接道','South coast access'],[J,coastSouth],four);
  makeRoad('coast-west-road',['滨海大道','Coastal avenue'],[coastSouth,[540,0,-80],coastNorth],four);
  makeRoad('coast-city-access',['城市滨海连接道','City coast connector'],[Q,[540,0,-80]],four);
  makeRoad('coast-north-access',['海湾北连接道','North coast access'],[G,coastNorth],four);
  makeRoad('sea-west-approach',['跨海桥西侧接坡','Sea bridge west approach'],[coastSouth,seaSouthWest],{...four,guarded:true});
  const seaRoad=makeRoad('sea-cable-bridge',['跨海斜拉桥','Sea cable-stayed bridge'],[seaSouthWest,seaSouthEast],
    {...four,guarded:true,elevated:true,speedKph:40});
  makeRoad('sea-east-approach',['跨海桥东侧接坡','Sea bridge east approach'],[seaSouthEast,islandSouth],{...four,guarded:true});
  makeRoad('island-road',['海岛纵向道路','Island north-south road'],[islandSouth,islandNorth],four);
  makeRoad('truss-west-approach',['桁架桥西侧接坡','Truss bridge west approach'],[coastNorth,trussWest],{guarded:true});
  const trussRoad=makeRoad('sea-truss-bridge',['滨海钢桁架桥','Coastal steel truss bridge'],[trussWest,trussEast],
    {guarded:true,elevated:true,speedKph:25});
  makeRoad('truss-east-approach',['桁架桥东侧接坡','Truss bridge east approach'],[trussEast,islandNorth],{guarded:true});
  makeRoad('coast-far-road',['北岸桥群连接道','North shore bridge connector'],[coastNorth,coastFar],four);
  makeRoad('shared-west-approach',['公铁桥西侧接坡','Road-rail bridge west approach'],[coastFar,sharedWest],{guarded:true});
  const sharedRoad=makeRoad('road-rail-lower-road',['公铁两用桥公路层','Road-rail bridge road deck'],[sharedWest,sharedEast],
    {guarded:true,elevated:true,speedKph:30});
  makeRoad('shared-east-approach',['公铁桥东侧接坡','Road-rail bridge east approach'],[sharedEast,islandFar],{guarded:true});
  makeRoad('island-far-road',['海岛北段连接道','North island connector'],[islandFar,islandNorth],four);
  const railObserver=makeRoad('rail-observation-road',['铁路坡道观察道路','Rail approach observation road'],
    [coastFar,[540,0,-1180],[700,0,-1180]],{speedKph:20,rounding:35});
  const doubleRailObserver=makeRoad('double-rail-observation-road',['双层铁路桥观察道路','Double rail bridge observation road'],
    [[700,0,-1180],[1300,0,-1180],islandFar],{speedKph:25,rounding:55});

  const makeRailway=(id,name,points,zoneIds)=>{
    const pointsM=smoothRoadPath(points,{cornerRadiusM:100,maxSegmentM:20,maxTurnDeg:1.2});
    const railway={id,name,pointsM,gaugeM:1.435,widthM:4.3,speedMps:14,zoneIds,
      lengthM:pointsM.slice(1).reduce((total,point,index)=>total+distance(pointsM[index],point),0),links:[]};
    railways.push(railway);railwayObjects(objects,railway);return railway;
  };
  const mainRail=makeRailway('coastal-main-rail',['公铁桥铁路','Road-rail bridge railway'],
    [[-500,0,-1040],[0,10,-1040],[540,20.5,-1040],[800,24,-900],[900,24,-900],[1270,24,-900],
      [1370,24,-900],[1540,20,-1100],[1660,20,-1220],[1660,20,-1000],[1660,0,450]],
    ['rail-ramp','road-rail-bridge']);
  const lowerRailFork=station(mainRail,1050).point;
  const lowerRail=makeRailway('double-rail-lower',['双层铁路桥下层','Double railway lower deck'],
    [lowerRailFork,[800,20,-1120],[900,20,-1120],[1270,20,-1120],[1370,20,-1120],
      [1520,16,-1350],[1600,16,-1480],[1600,16,-1400],[1600,12,-1150],[1600,0,500]],['double-deck-rail']);
  const upperRailStart=station(mainRail,500).point,upperRailFork=station(mainRail,600).point;
  const upperRail=makeRailway('double-rail-upper',['双层铁路桥上层','Double railway upper deck'],
    [upperRailStart,upperRailFork,[upperRailFork[0],upperRailFork[1],-1700],[980,29,-1700],[980,29,-1290],[760,30,-1290],
      [760,30,-1120],[900,30,-1120],[1270,30,-1120],[1370,30,-1120],[1600,24,-1450],
      [1700,24,-1600],[1700,24,-1300],[1700,0,500]],['double-deck-rail']);
  mainRail.links=[lowerRail.id,upperRail.id];lowerRail.links=[mainRail.id];upperRail.links=[mainRail.id];
  // This short test spur crosses the existing East Ring gate at its actual
  // ground-level station. Its rail heads are flush with the road pavement.
  const crossingRail=makeRailway('campus-level-crossing-rail',['东环平交道口铁路','East Ring level-crossing railway'],
    [[220,0,5],[500,0,5]],['rail-crossing']);
  crossingRail.crossings=[{roadId:'ring-east-south',positionM:[340,0,5],kind:'level-crossing'}];

  const archBridge={id:'valley-arch',roadId:archRoad.id,type:'arch',startM:archWest,endM:archEast,deckHeightsM:[44],clearanceM:35};
  const seaBridge={id:'sea-cable',roadId:seaRoad.id,type:'cable',startM:seaSouthWest,endM:seaSouthEast,deckHeightsM:[10],clearanceM:17.7};
  const trussBridge={id:'coastal-truss',roadId:trussRoad.id,type:'truss',startM:trussWest,endM:trussEast,deckHeightsM:[14],clearanceM:6};
  const sharedBridge={id:'road-rail-shared',roadId:sharedRoad.id,railwayIds:[mainRail.id],type:'road-rail',
    startM:sharedWest,endM:sharedEast,deckHeightsM:[14,24],clearanceM:9.42};
  const doubleRailBridge={id:'double-rail',railwayIds:[lowerRail.id,upperRail.id],type:'double-rail',
    startM:[900,20,-1120],endM:[1270,20,-1120],deckHeightsM:[20,30],clearanceM:9.42};
  bridges.push(archBridge,seaBridge,trussBridge,sharedBridge,doubleRailBridge);
  archObjects(objects,archBridge,archRoad);
  bridgeSupportObjects(objects,seaBridge,seaRoad);
  bridgeSupportObjects(objects,trussBridge,trussRoad);
  bridgeSupportObjects(objects,sharedBridge,sharedRoad);
  trussObjects(objects,trussBridge,trussRoad.pointsM,trussRoad.widthM,14);
  trussObjects(objects,sharedBridge,[sharedWest,sharedEast],sharedRoad.widthM,24);
  trussObjects(objects,doubleRailBridge,[[900,30,-1120],[1270,30,-1120]],4.3,30);

  const testA=[45,0,150],testB=[45,0,400],testC=[45,0,300],mooseStart=[145,0,400],mooseEnd=[145,0,200];
  makeRoad('test-campus-access',['综合操纵区连接道','Handling campus access'],[S,testA],{speedKph:15});
  makeRoad('test-campus-north',['操纵区北段','Handling campus north road'],[testA,testC],{speedKph:15});
  makeRoad('test-campus-south',['操纵区南段','Handling campus south road'],[testC,testB],{speedKph:15});
  makeRoad('moose-start-access',['双移线练习区入口','Double lane-change access'],[testB,mooseStart],{speedKph:15});
  const mooseRoad=makeRoad('moose-road',['双移线操纵练习道','Double lane-change practice road'],[mooseStart,mooseEnd],
    {lanes:3,bidirectional:false,speedKph:20,role:'test'});
  makeRoad('moose-return',['操纵区返回道路','Handling campus return'],[mooseEnd,[145,0,95]],{speedKph:15});
  const greenRoad=makeRoad('green-occlusion-road',['绿化遮挡测试道路','Vegetation occlusion road'],
    [testA,[-150,0,150],[-150,0,300],testC],{speedKph:20,rounding:35});
  const clearanceStart=[-150,0,400],clearanceEnd=[-150,0,500];
  makeRoad('clearance-access',['净空测试区连接道','Clearance area access'],[testB,clearanceStart],{speedKph:10});
  const clearanceRoad=makeRoad('clearance-test-road',['限高限宽专用测试道','Height and width test lane'],[clearanceStart,clearanceEnd],
    {lanes:1,bidirectional:false,speedKph:5,role:'test'});
  makeRoad('clearance-bypass',['限高限宽绕行道路','Clearance bypass'],
    [clearanceStart,[-195,0,415],[-195,0,485],clearanceEnd],{speedKph:10,rounding:20});
  makeRoad('clearance-return',['净空测试区返回道路','Clearance area return'],[clearanceEnd,[45,0,500],testB],{speedKph:10,rounding:30});
  for(const side of [-1,1]) objects.push(box(`clearance-gate-post-${side}`,[.3,3.2,.5],[-150+side*1.55,1.6,450],
    YELLOW,{role:'clearance-post',restrictionId:'clearance-gate'}));
  objects.push(box('clearance-gate-beam',[3.4,.35,.5],[-150,3.375,450],YELLOW,{role:'clearance-bar',restrictionId:'clearance-gate'}));
  restrictions.push({id:'clearance-gate',roadId:clearanceRoad.id,positionM:[-150,0,450],clearHeightM:3.2,clearWidthM:2.8,
    bypassRoadIds:['clearance-bypass'],source:'purpose-built-test-fixture'});
  const moosePathM=[[145,0,365],[145,0,345],[141.5,0,320],[141.5,0,300],[145,0,275],[145,0,250]];
  for(let index=1;index<moosePathM.length;index++) {
    const a=moosePathM[index-1],b=moosePathM[index],frame=roadFrame(a,b),count=Math.max(1,Math.ceil(frame.lengthM/5));
    for(let step=0;step<count;step++) for(const side of [-1,1]) objects.push(cylinder(`moose-cone-${index}-${step}-${side}`,.16,.5,
      add(add(mix(a,b,step/count),scale(frame.right,side*1.75)),[0,.25,0]),'#e77b31',
      {role:'practice-cone',cone:true,testFixtureId:'double-lane-change'}));
  }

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
  for(const road of roads) junctions.push(road.pointsM[0],road.pointsM.at(-1));
  const crosswalks=[[-1.75,0,-48],[340,0,-132]];
  const signalRoads=['urban-main','urban-north','city-middle','city-west'];
  const localRoads=['town-north','town-avenue','city-middle-east','city-middle'];
  const byId=id=>roads.find(road=>road.id===id);
  junctionCrossings(objects,'town-signal',C,signalRoads.map(byId),crosswalks);
  junctionCrossings(objects,'town-unsignal',X,localRoads.map(byId),crosswalks);
  for (const road of roads) roadMarkings(objects,road,junctions,crosswalks);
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
  // A separate flat handling apron shares the west edge of the original pad.
  objects.push(box('hairpin-apron',[40,.3,35],[-88,-.15,45],ASPHALT,{role:'road-surface',roadId:'dynamics-access'}));
  objects.push(...padMarkings(),...hairpinMarkings());
  const bendMarkers=[0,6,12,...bend.gatesM,bend.approachM+bend.arcM*.25,bend.approachM+bend.arcM*.75,
    bend.lengthM-12,bend.lengthM-6,bend.lengthM];
  for(const [i,at] of bendMarkers.entries())for(const side of [-1,1]){
    objects.push(cylinder('hairpin-cone-'+i+'-'+(side>0?'r':'l'),.24,.78,
      hairpinPoint(at,side*(bend.laneWidthM/2+.55),.39),'#de6320',
      {role:'practice-cone',cone:true,testFixtureId:bend.id}));
  }
  // Leave the entry from the connecting road clear. The cones sit beyond
  // the white edge, so the entire marked width remains usable.
  for(let i=0;i<16;i++){
    if(i===1||i===2)continue;
    objects.push(cylinder('handling-cone-'+i,.24,.72,coursePoint(i*Math.PI/8,9.15,.36),
      '#de6320',{role:'practice-cone',cone:true,testFixtureId:circleCourse.id}));
  }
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
    {...zone('town',['城市路口与路权','Urban junctions'],C,signalRoads,{positionM:[0,0,-160],headingDeg:0}),
      junction:{signals:true,through:signalRoads.slice(0,2),cross:signalRoads.slice(2)}},
    {...zone('local-junction',['无信号交叉口','Unsignalised crossing'],X,localRoads,{positionM:[146.75,0,-160],headingDeg:0}),
      junction:{signals:false,through:localRoads.slice(0,2),cross:localRoads.slice(2)}},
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
    zone('mountain',['盘山公路与山地坡道','Mountain roads and grades'],station(mountainClimb,350).point,
      ['mountain-climb','mountain-middle','mountain-summit'],laneSpawn(mountainClimb,35),[150,95,130]),
    zone('hairpin',['山地发夹弯','Mountain hairpin'],station(hairpin,hairpin.lengthM/2).point,
      ['mountain-hairpin','mountain-climb','mountain-middle'],laneSpawn(hairpin,8),[80,55,70]),
    zone('mountain-tunnel',['穿山隧道与洞口','Mountain tunnel and portals'],station(mountainTunnel,mountainTunnel.lengthM/2).point,
      ['mountain-summit','mountain-tunnel-road','mountain-descent'],laneSpawn(summitRoad,summitRoad.lengthM-25),[110,85,125]),
    zone('sea-bridge',['跨海斜拉桥','Sea cable-stayed bridge'],station(seaRoad,seaRoad.lengthM/2).point,
      ['sea-west-approach','sea-cable-bridge','sea-east-approach'],laneSpawn(seaRoad,35),[230,145,200]),
    zone('arch-bridge',['山谷拱桥与桥下净空','Valley arch bridge'],station(archRoad,archRoad.lengthM/2).point,
      ['mountain-arch-bridge','mountain-descent','mountain-exit'],laneSpawn(archRoad,25),[130,70,110]),
    zone('truss-bridge',['钢桁架桥通行','Steel truss bridge'],station(trussRoad,trussRoad.lengthM/2).point,
      ['truss-west-approach','sea-truss-bridge','truss-east-approach'],laneSpawn(trussRoad,25),[135,70,110]),
    zone('road-rail-bridge',['公铁两用分层桥','Shared road and rail bridge'],station(sharedRoad,sharedRoad.lengthM/2).point,
      ['road-rail-lower-road','shared-west-approach','shared-east-approach'],laneSpawn(sharedRoad,25),[140,75,125]),
    zone('rail-ramp',['铁路高架连接坡道','Railway approach viaduct'],station(mainRail,1050).point,
      ['rail-observation-road'],laneSpawn(railObserver,65),[100,45,90]),
    zone('double-deck-rail',['上下双层铁路桥','Two railway decks'],[1080,20,-1120],
      ['double-rail-observation-road'],laneSpawn(doubleRailObserver,350),[140,80,135]),
    zone('clearance',['专用限高限宽测试','Height and width restrictions'],[-150,0,450],
      ['clearance-test-road','clearance-bypass','clearance-access','clearance-return'],laneSpawn(clearanceRoad,20),[36,25,40]),
    zone('moose',['双移线操纵练习','Double lane-change practice'],[145,0,310],
      ['moose-road','moose-start-access','moose-return'],laneSpawn(mooseRoad,10),[50,48,75]),
    zone('green-occlusion',['绿化遮挡与目标出现','Vegetation occlusion'],[-150,0,225],
      ['green-occlusion-road'],laneSpawn(greenRoad,220),[38,28,45]),
    zone(bend.zoneId,['发卡弯试验区','Hairpin test pad'],[-88,0,bend.z],['dynamics-access'],
      {positionM:hairpinPoint(0),headingDeg:90},[0,27,9],1.6),
    zone(circleCourse.zoneId,['定圆试验区','Circular test pad'],[circleCourse.x,0,circleCourse.z],['dynamics-access'],
      {positionM:coursePoint(0),headingDeg:0},[0,20,13]),
  ];
  for(const [id,road] of [['mountain',mountainClimb],['hairpin',hairpin],['mountain-tunnel',mountainTunnel]]) {
    const item=zones.find(value=>value.id===id),at=id==='mountain-tunnel'?25:road.lengthM-25;
    item.reverseSpawn=reverseLaneSpawn(road,at);
    item.reverseView={eyeM:add(item.reverseSpawn.positionM,[80,65,80]),targetM:add(item.reverseSpawn.positionM,[0,1,0])};
  }
  zones.find(item=>item.id==='clearance').restrictions={heightM:3.2,widthM:2.8,bypassRoadIds:['clearance-bypass']};
  zones.find(item=>item.id==='mountain-tunnel').restrictions={heightM:6,widthM:mountainTunnel.widthM};
  zones.find(item=>item.id==='truss-bridge').restrictions={heightM:6,widthM:trussRoad.widthM};
  const landscapes={
    mountain:{boundsM:{minM:[-1600,0,-1660],maxM:[-430,110,-330]},
      peaks:[{positionM:[-1350,0,-610],heightM:105,radiusM:240},{positionM:[-800,0,-630],heightM:82,radiusM:340},
        {positionM:[-1320,0,-950],heightM:92,radiusM:235}],
      roadIds:roads.filter(road=>road.role==='mountain').map(road=>road.id),tunnelRoadId:mountainTunnel.id,
      valleys:[{positionM:[-1310,2,-1180],radiusM:180,bottomY:2}]},
    sea:{boundsM:{minM:[620,-30,-1320],maxM:[1510,-8,130]},surfaceY:-8,
      shorelinePointsM:[[620,0,160],[620,0,-1320],[1510,0,-1320],[1510,0,160]],
      bridgeRoadIds:[seaRoad.id,trussRoad.id,sharedRoad.id]},
    greenOcclusion:{zoneId:'green-occlusion',roadId:greenRoad.id,hedgeCentreM:[-156,1.5,225],
      hedgeSizeM:[1.8,3,55],openingCentreM:[-156,0,225],openingWidthM:4},
  };
  // An approach before the bend, and a dry section of the grade. Keep other
  // tasks in the same zones at their original (including reverse) starts.
  const scenarioSpawns={
    // Outer lane beyond the roadworks. Keep the adjacent through lane clear.
    'emergency-yield':lanePose(station(urbanMain,urbanMain.lengthM-22,urbanMain.laneWidthM*1.5),1),
    hairpin:laneSpawn(mountainClimb,mountainClimb.lengthM-8),
    'grade-control':laneSpawn(surfaceLoop,203),
    'bridge-deck':laneSpawn(bridge,12),
  };
  return {objects,roads,zones,connections,railways,bridges,restrictions,landscapes,scenarioSpawns,
    testFixtures:{[bend.zoneId]:{routeId:bend.id,roadId:'dynamics-access',pathM:hairpinPath(),corridorWidthM:bend.laneWidthM,source:'hairpin-practice-course'},
      moose:{roadId:mooseRoad.id,pathM:moosePathM,corridorWidthM:3.5,lateralOffsetM:3.5,source:'adjustable-practice-course'}},
    camera:{eyeM:[1550,1450,1450],targetM:[0,0,-500]},
    bounds:{minM:[-1600,-35,-1760],maxM:[1760,140,560]},standards:CHINA_ROAD_STANDARDS,
    start:{positionM:[0,0,0],headingDeg:0},defaultVehicleScale:10};
}
