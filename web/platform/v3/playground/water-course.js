// Metre-based Y-up course. These are the same obstacle volumes used by the
// renderer, contact adapters and geometric range sensors. A hollow structure
// is assembled from its walls and ribs, never one closed collision box.
const sea='#65877b',concrete='#8c9a91',rust='#796d5a',steel='#567071';
const box=(id,sizeM,positionM,role,extra={})=>({id,shape:'box',sizeM,positionM,color:concrete,solid:true,role,...extra});
const cylinder=(id,radiusM,heightM,positionM,role,extra={})=>({id,shape:'cylinder',radiusM,heightM,positionM,color:steel,solid:true,role,...extra});
const floorProfile=[[-350,-62],[-300,-50],[-260,-38],[-220,-28],[-180,-20],[-140,-13],[-100,-9],[-60,-6],[0,-4],[70,-3]];

// Feed these ordinary light definitions into the editable project light list.
// Keeping them out of the decorator lets humans and agents move, dim or turn
// off inspection illumination through the same public lighting controls.
export const WATER_INSPECTION_LIGHTS=Object.freeze([
  {id:'wreck-inspection',name:'Wreck inspection',type:'point',color:'#f3f5e7',intensity:70,
    positionM:[95,-16,-185],rangeM:18},
  {id:'tunnel-inspection',name:'Tunnel inspection',type:'point',color:'#eef4df',intensity:70,
    positionM:[-20,-22.5,-204],rangeM:20},
  {id:'pipe-inspection',name:'Pipe inspection',type:'point',color:'#f3f4df',intensity:130,
    positionM:[-90,-32,-258],rangeM:18},
  {id:'trench-inspection',name:'Trench inspection',type:'point',color:'#eef2e9',intensity:140,
    positionM:[71,-44,-304],rangeM:24},
]);

export function waterBedHeight(z) {
  const at=Math.max(-350,Math.min(70,z));
  const index=Math.min(floorProfile.length-2,Math.max(0,floorProfile.findIndex((point,i)=>i<floorProfile.length-1&&at<=floorProfile[i+1][0])));
  const [a,b]=[floorProfile[index],floorProfile[index+1]],fraction=(at-a[0])/(b[0]-a[0]);
  return a[1]+(b[1]-a[1])*fraction;
}

function span(id,a,b,width,height,role,extra={}) {
  const delta=a.map((value,axis)=>b[axis]-value),length=Math.hypot(...delta);
  return box(id,[width,height,length],a.map((value,axis)=>(value+b[axis])/2),role,
    {rotationRad:[Math.atan2(-delta[1],delta[2]),Math.asin(delta[0]/length),0],...extra});
}

const zone=(id,name,positionM,spawn,offset=[22,14,26],extra={})=>({id,name,positionM,spawn,
  view:{eyeM:positionM.map((value,axis)=>value+offset[axis]),targetM:[...positionM]},...extra});

function addBoat(objects,id,[x,y,z],size,motion,color='#d9d8c3') {
  const [width,height,length]=size;
  const centreY=height*1.3;
  const shifted={...motion,fromM:motion.fromM.map((v,i)=>v+(i===1?centreY:0)),
    toM:motion.toM.map((v,i)=>v+(i===1?centreY:0))};
  // One conservative moving envelope keeps the hull, cabin and mast rigidly
  // aligned through turns. The decorator puts their detail under this mesh.
  objects.push(box(id+'-hull',[width,height*3.6,length],[x,y+centreY,z],'vessel-hull',
    {floating:true,motion:shifted,color,vessel:{sizeM:size,centreY},collisionModel:'vessel-envelope'}));
}

export function createWaterCourse() {
  const objects=[];
  const add=(...items)=>objects.push(...items);
  // Continuous graded shelf from the sheltered harbour to a 62 m trench.
  for(let z=-350,index=0;z<70;z+=10,index++) {
    const end=z+10,a=waterBedHeight(z),b=waterBedHeight(end),pitch=-Math.atan2(b-a,10),thickness=1.2;
    add(box('water-bed-'+index,[340,thickness,Math.hypot(10,b-a)+.04],
      [0,(a+b)/2-Math.cos(pitch)*thickness/2,(z+end)/2-Math.sin(pitch)*thickness/2],
      'seabed',{rotationRad:[pitch,0,0],color:sea}));
  }
  // The small original calibration cove remains at the project origin.
  add(box('harbor-floor',[7,.18,3.7],[0,-.31,.35],'calibration-floor',{color:'#6e9d90'}),
    box('basin-floor',[7,.18,7.1],[0,-2.14,-4.95],'calibration-floor',{color:'#33565e'}),
    box('pier',[.38,.19,1.75],[1.38,.40,.57],'timber-deck',{color:'#887d6c'}),
    box('pier-support-1',[.14,.64,.14],[1.38,.07,.01],'timber-pile'),
    box('pier-support-2',[.14,.64,.14],[1.38,.07,1.18],'timber-pile'));
  for(const [id,sizeM,positionM] of [
    ['reef-crest',[.61,.42,.40],[-.89,-.1,-.44]],['shallow-reef',[.55,.33,.51],[-1.17,-.13,.26]],
    ['submerged-reef',[.98,.98,1.08],[.85,-1.18,-3.31]],['trench-wall',[1.3,1.21,2.66],[-2.22,-1.45,-5.24]],
  ])add(box(id,sizeM,positionM,'reef',{rock:true,color:sea}));
  // Quay, mooring slips and an elevated cargo apron have actual retaining
  // walls/piles. The harbour and bridge openings remain navigable.
  add(box('harbor-quay',[130,5,10],[-42,-1.65,52],'quay'),
    box('shore-cargo-apron',[140,.8,22],[-40,1.25,66],'quay'));
  for(let i=0;i<6;i++) {
    const x=-96+i*18;
    add(box('harbor-finger-'+i,[3,.7,26],[x,1.15,34],'timber-deck'));
    for(const z of [24,39])add(cylinder('harbor-pile-'+i+'-'+z,.32,7,[x,-1.6,z],'timber-pile'));
    add(cylinder('quay-bollard-'+i,.29,.7,[x,1.78,48],'mooring-bollard',{color:'#3d5350'}));
    for(let j=0;j<2;j++)add(box('cargo-container-'+i+'-'+j,[5.8,2.6,2.5],[x,2.95+j*2.62,62],'cargo-container',
      {color:['#886246','#546b61','#7e8d87'][i%3]}));
  }
  for(const [i,x] of [-91,-41,13].entries()) {
    add(box('cargo-crane-leg-'+i,[1,13,1],[x,7.25,58],'crane'),
      box('cargo-crane-boom-'+i,[1,.8,28],[x,13.2,46],'crane',{color:'#d0aa56'}));
  }
  for(const [side,x] of [[-1,-102],[1,-64]]) {
    add(box('port-breakwater-'+side,[16,7,73],[x,-2.05,-37],'breakwater',{color:'#7b8c80'}));
    for(let i=0;i<10;i++)add(box('breakwater-rock-'+side+'-'+i,[4.2,3.1,4.6],[x+side*8,-.45,-68+i*7],
      'reef',{rock:true,color:'#788478',rotationRad:[.08,i*.77,side*.12]}));
    add(cylinder('port-light-'+side,.65,5.5,[x,4.15,-73],'navigation-light',{color:side<0?'#a53c31':'#34794e'}));
  }
  for(const side of [-1,1]) {
    add(box('channel-wall-'+side,[1.2,8.5,45],[-25+side*6,-1.45,-65],'channel-wall'));
    for(let i=0;i<6;i++)add(cylinder('channel-fender-'+side+'-'+i,.42,2,[-25+side*5.35,.1,-84+i*8],
      'fender',{color:'#354642'}));
  }
  // Road bridge: 33 m central opening and 6.95 m minimum headroom at the
  // authored water level. A boat can pass below, between real pier proxies.
  add(box('harbor-bridge-deck',[88,1.4,10],[90,8.0,-30],'bridge-deck'));
  for(const x of [53,72,108,127])for(const side of [-1,1]) {
    add(cylinder('bridge-pile-'+x+'-'+side,.7,13.8,[x,.4,-30+side*3.5],'bridge-pile'));
    add(box('bridge-pile-cap-'+x+'-'+side,[3,.7,2.8],[x,6.8,-30+side*3.5],'bridge-pile-cap'));
  }
  for(const side of [-1,1])add(box('bridge-rail-'+side,[88,1.1,.2],[90,9.25,-30+side*4.75],'bridge-rail'));
  // Buoy slalom, net barrier with a 6 m opening, drifting logs and barrels.
  for(let i=0;i<12;i++) {
    const x=(i%2?1:-1)*(4+i%3),z=-106-i*6.7;
    add(cylinder('course-buoy-'+i,.55,1.45,[x,.80,z],'navigation-buoy',
      {floating:true,color:i%2?'#ce3433':'#35816c',motion:{kind:'oscillate',axis:[0,1,0],amplitudeM:.08,periodS:4.8,phaseS:i*.3}}));
  }
  for(const side of [-1,1]) {
    add(cylinder('net-anchor-'+side,.3,10,[-60+side*11,-3.5,-155],'net-anchor'));
    for(let i=0;i<8;i++)add(cylinder('fishing-net-strand-'+side+'-'+i,.028,6,[-60+side*(3.2+i),-2.6,-155],
      'fishing-net',{color:'#668877'}));
    for(let i=0;i<5;i++)add(span('fishing-net-cross-'+side+'-'+i,[-60+side*3.2,-5.6+i*1.4,-155],
      [-60+side*10.2,-5.6+i*1.4,-155],.032,.032,'fishing-net',{color:'#668877'}));
  }
  for(let i=0;i<9;i++) {
    const x=-70+i*2.7,z=-130-(i%3)*5;
    add(cylinder('drifting-log-'+i,.28,3.8,[x,.37,z],'driftwood',{floating:true,color:'#766b50',
      rotationRad:[0,0,Math.PI/2],motion:{kind:'oscillate',axis:[1,0,.35],amplitudeM:3.2,periodS:24+i,phaseS:i*1.7}}));
  }
  addBoat(objects,'crossing-workboat',[40,.45,-80],[3.4,1.6,10.5],
    {kind:'linear',fromM:[20,.45,-80],toM:[68,.45,-80],speedMps:2.2,loop:'pingpong',faceMotion:true},'#d9d2b7');
  addBoat(objects,'oncoming-ferry',[53,.55,-115],[4.2,1.9,15],
    {kind:'linear',fromM:[53,.55,-130],toM:[53,.55,-48],speedMps:3,loop:'pingpong',phaseS:8,faceMotion:true},'#58766e');
  addBoat(objects,'overtaking-tender',[31,.40,-104],[2.4,1.2,7],
    {kind:'linear',fromM:[31,.40,-120],toM:[31,.40,-42],speedMps:4,loop:'pingpong',phaseS:3,faceMotion:true},'#bcb593');
  addBoat(objects,'channel-serviceboat',[-25,.38,-82],[2.3,1.0,6.2],
    {kind:'linear',fromM:[-25,.38,-88],toM:[-25,.38,-45],speedMps:1.6,loop:'pingpong',phaseS:4,faceMotion:true},'#658378');
  // Broad shallow shelf: submerged reef crests are intentionally hard to see
  // from a low surface camera, while their collision and range volumes exist.
  add(box('shallow-reef-shelf',[42,3.2,43],[-127,-2.45,-67],'reef-shelf',{color:'#87987a'}));
  for(let i=0;i<22;i++) {
    const x=-146+(i%6)*7.1,z=-85+Math.floor(i/6)*10;
    const height=1.6+(i%5)*.42;
    add(box('offshore-reef-'+i,[4.0+(i%3),height,4.8],[x,i%7===0?-.3:-1.10-height*.20,z],'reef',
      {rock:true,color:sea,rotationRad:[.1,i*.8,-.08],exposure:i%7===0?'emergent':'submerged'}));
  }
  // Kelp stems and fronds have separate proxies. A clear centre corridor lets
  // a submersible traverse without a decorative-only collision wall.
  for(let i=0;i<84;i++) {
    const side=i%2?1:-1,row=Math.floor(i/14),col=Math.floor(i/2)%7;
    const x=-110+side*(3.7+col*1.5),z=-170+row*5.3,base=waterBedHeight(z),height=3.7+(i%6)*.55;
    add(cylinder('kelp-stem-'+i,.055,height,[x,base+height/2,z],'kelp-stem',{color:'#506b49'}));
    add(box('kelp-frond-'+i,[.70,height*.70,.06],[x,base+height*.61,z],'kelp-frond',
      {color:'#4e7353',rotationRad:[.03,i*.71,.14],
        motion:{kind:'oscillate',axis:[1,0,0],amplitudeM:.22,periodS:6+i%5,phaseS:i*.23}}));
  }
  // Canyon walls rise from the sloping seabed; no lid closes the ravine.
  for(let i=0;i<9;i++)for(const side of [-1,1]) {
    const z=-196-i*6.5,base=waterBedHeight(z),height=10+(i%3)*2;
    add(box('canyon-buttress-'+side+'-'+i,[7.5,height,8.5],[60+side*(8+i%2),base+height/2,z],
      'reef-cliff',{rock:true,color:'#536a64',rotationRad:[0,.13*side,side*.05]}));
  }
  // An open 7 m × 6.4 m inspection tunnel with a side escape opening. Its
  // perimeter is piecewise geometry; the bore and side doorway are empty.
  const tunnelX=-20,tunnelY=-23.5,tunnelZ=-220,tunnelLength=34;
  add(box('submarine-tunnel-floor',[8.2,.6,tunnelLength],[tunnelX,-27.0,tunnelZ],'tunnel-floor'),
    box('submarine-tunnel-roof',[8.2,.6,tunnelLength],[tunnelX,-20.0,tunnelZ],'tunnel-roof'));
  for(const side of [-1,1])for(let i=0;i<4;i++) {
    if(side===1&&i===1)continue;
    add(box('submarine-tunnel-wall-'+side+'-'+i,[.6,6.4,8.5],
      [tunnelX+side*3.8,tunnelY,tunnelZ-12.75+i*8.5],'tunnel-wall'));
  }
  for(let i=0;i<6;i++)for(const side of [-1,1])add(box('tunnel-rib-'+i+'-'+side,[.35,5.9,.35],
    [tunnelX+side*3.34,tunnelY,tunnelZ-15+i*6],'tunnel-rib',{color:'#637771'}));
  // Wreck compartments retain real doorways and broken deck openings.
  const wreck=[110,-17.4,-185];
  add(box('wreck-keel',[42,.6,8],[wreck[0],-20.7,wreck[2]],'wreck-hull',{color:rust}));
  for(const side of [-1,1]) {
    add(box('wreck-side-'+side,[42,5.8,.24],[wreck[0],-17.5,wreck[2]+side*4],'wreck-hull',{color:rust}));
    for(let i=0;i<5;i++)add(box('wreck-rib-'+side+'-'+i,[.22,5.8,.36],[91+i*9.5,-17.5,-185+side*3.85],'wreck-rib',{color:'#685d4e'}));
  }
  for(let i=0;i<3;i++) {
    const x=99+i*11;
    for(const side of [-1,1])add(box('wreck-bulkhead-'+i+'-'+side,[.22,5.8,2.0],
      [x,-17.5,-185+side*3],'wreck-bulkhead',{color:rust}));
    add(box('wreck-door-header-'+i,[.22,1.7,4.0],[x,-15.45,-185],'wreck-bulkhead',{color:rust}));
    add(box('wreck-deck-fragment-'+i,[4.8,.28,8],[94+i*13,-14.48,-185],'wreck-deck',{color:rust}));
  }
  // Pipeline is assembled from cylindrical runs, inspection rings and valves;
  // the five target normals are real plates at different orientations.
  for(let i=0;i<10;i++) {
    const x=-126+i*8;
    add(cylinder('pipeline-run-'+i,.64,8.08,[x,-35.8,-260],'pipeline',
      {rotationRad:[0,0,Math.PI/2],color:'#57766c'}));
    add(box('pipeline-cradle-'+i,[1.2,1.7,2.6],[x,-37.15,-260],'pipeline-cradle'));
    add(cylinder('pipeline-flange-'+i,.82,.16,[x+3.8,-35.8,-260],'pipeline-flange',
      {rotationRad:[0,0,Math.PI/2],color:'#8e8b72'}));
  }
  for(const [i,angle] of [-90,-45,0,45,90].entries()) {
    add(box('inspection-target-'+i,[1.2,1.2,.06],[-115+i*13,-33.6,-263],'inspection-target',
      {rotationRad:[0,angle*Math.PI/180,0],color:'#d3d6be',targetAngleDeg:angle}));
  }
  add(cylinder('pipeline-valve-stem',.16,2.0,[-87,-34.2,-260],'pipeline-valve',{color:'#8b8d76'}));
  add(cylinder('pipeline-valve-wheel',1.05,.18,[-87,-33.3,-260],'pipeline-valve',{color:'#a85f46'}));
  // Deep-water descent corridor, a stepped canyon shoulder and inspection
  // hoops make depth/attitude errors visible without inventing sonar output.
  for(let i=0;i<7;i++)for(const side of [-1,1]) {
    const z=-283-i*8.5,base=waterBedHeight(z),height=8+i%3;
    add(box('deep-trench-wall-'+side+'-'+i,[6,height,10],[65+side*11,base+height/2,z],'reef-cliff',
      {rock:true,color:'#4b6260'}));
  }
  for(let i=0;i<4;i++) {
    const z=-288-i*12,y=waterBedHeight(z)+4;
    for(const side of [-1,1])add(box('depth-gate-post-'+i+'-'+side,[.18,6,.18],[65+side*3,y,z],'depth-gate',{color:'#b7b49b'}));
    for(const side of [-1,1])add(box('depth-gate-cross-'+i+'-'+side,[6.2,.18,.18],[65,y+side*3,z],'depth-gate',{color:'#b7b49b'}));
  }
  // Optical challenge dock uses rigid framed glass/mirror panels and a clear
  // detour. Range returns follow the existing geometric optical model.
  for(let i=0;i<6;i++) {
    const x=91+(i%3)*7,z=-82-Math.floor(i/3)*14;
    add(box('underwater-optical-panel-'+i,[4,4,.05],[x,-5,z],'optical-panel',
      {color:'#98c7c0',optical:i%2?'mirror':'glass'}));
    for(const side of [-1,1])add(box('underwater-panel-frame-'+i+'-'+side,[.14,4.3,.14],
      [x+side*2.05,-5,z],'optical-frame',{color:'#5f7771'}));
  }
  for(const side of [-1,1])add(box('current-strait-wall-'+side,[1.2,10,30],[side*4.8,-6,-122],
    'current-channel-wall',{color:'#6e8a7b'}));
  add(box('current-hold-target',[1.5,1.5,.08],[0,-7.8,-138],'inspection-target',{color:'#dadbcc'}));
  const zones=[
    zone('harbor',['港池、泊位与靠泊','Harbour and berths'],[-15,.35,20],{positionM:[0,.35,12],headingDeg:-60},[35,24,35]),
    zone('port-entrance',['防波堤与港口出入','Breakwaters and port entrance'],[-83,.35,-48],{positionM:[-83,.35,-12],headingDeg:0}),
    zone('narrow-channel',['窄航道与护舷','Narrow channel and fenders'],[-25,.35,-65],{positionM:[-25,.35,-35],headingDeg:0}),
    zone('traffic-crossing',['对遇、交叉与追越','Encounter, crossing and overtaking'],[42,.35,-83],{positionM:[42,.35,-35],headingDeg:0},[31,20,33]),
    zone('bridge-waterway',['桥下净空与桥墩','Bridge headroom and piers'],[90,.35,-30],{positionM:[90,.35,-7],headingDeg:0},[27,15,30],{clearanceM:{width:33,height:6.95}}),
    zone('buoy-slalom',['航道浮标与蛇形航行','Buoy channel and slalom'],[0,.35,-141],{positionM:[0,.35,-96],headingDeg:0},[24,18,35]),
    zone('floating-debris',['漂浮物、渔网与缺口','Driftwood, fishing net and gap'],[-60,.35,-140],{positionM:[-60,.35,-110],headingDeg:0}),
    zone('shallow-reef',['明礁、暗礁与浅滩','Visible reef, submerged reef and shoal'],[-127,-.4,-67],{positionM:[-126,.35,-24],headingDeg:0},[27,12,30]),
    zone('kelp-forest',['水草林与遮挡穿行','Kelp forest and occlusion'],[-110,-11.5,-155],{positionM:[-110,-9,-133],headingDeg:0},[12,8,20]),
    zone('underwater-canyon',['水下峡谷与沿坡定深','Underwater canyon and slope following'],[60,-24,-220],{positionM:[60,-17,-192],headingDeg:0},[15,13,24]),
    zone('submarine-tunnel',['水下涵洞与侧向出口','Submerged tunnel and side exit'],[-20,-23.5,-220],{positionM:[-20,-21.5,-195],headingDeg:0},[15,12,24],{clearanceM:{width:6.33,height:6.4,portalWidth:7}}),
    zone('wreck-yard',['沉船舱室与甲板缺口','Wreck compartments and broken decks'],[110,-17.2,-185],{positionM:[85,-17.2,-185],headingDeg:-90},[26,13,22],{clearanceM:{doorWidth:4,doorHeight:4.1}}),
    zone('pipeline-inspection',['管线、阀门与多角度巡检','Pipeline, valve and angled inspection'],[-90,-34.4,-260],{positionM:[-130,-32.5,-252],headingDeg:-90},[24,14,25]),
    zone('deep-trench',['深潜、深沟与姿态门','Deep dive, trench and attitude gates'],[65,-49,-315],{positionM:[65,-39,-279],headingDeg:0},[18,17,25]),
    zone('optical-dock',['透明、反光与框架边缘','Glass, reflections and frame edges'],[100,-5,-90],{positionM:[98,-4,-67],headingDeg:0},[20,12,23]),
    zone('current-strait',['水流狭道与定点观测','Current channel and station keeping'],[0,-8,-125],{positionM:[0,-5,-102],headingDeg:0},[16,12,24]),
  ];
  // Underwater inspection starts near the first useful opening or target.
  // A distant whole-region view loses contrast through tens of metres of
  // water. These 7–13 m views preserve the medium and leave free navigation
  // available for wider surveys and closer examination.
  const inspectionViews={
    'kelp-forest':{eyeM:[-110,-10.5,-136],targetM:[-110,-11.5,-149]},
    'underwater-canyon':{eyeM:[60,-19.5,-199],targetM:[60,-22,-211]},
    'submarine-tunnel':{eyeM:[-20,-22.2,-197],targetM:[-20,-23.5,-209]},
    'wreck-yard':{eyeM:[86,-17.2,-185],targetM:[99,-17.5,-185]},
    'pipeline-inspection':{eyeM:[-90,-31.2,-254],targetM:[-87,-33.3,-260]},
    'deep-trench':{eyeM:[65,-42,-290],targetM:[65,-46,-302]},
    'optical-dock':{eyeM:[98,-4,-72],targetM:[98,-5,-83]},
    'current-strait':{eyeM:[0,-7.8,-126],targetM:[0,-7.8,-138]},
  };
  for(const item of zones)if(inspectionViews[item.id])item.view=inspectionViews[item.id];
  // Each region explicitly names its nearby physical observations for API/UI
  // consumers. No score or control result is inferred from being in a region.
  for(const item of zones)item.objectIds=objects.filter(object=>Math.hypot(
    object.positionM[0]-item.positionM[0],object.positionM[2]-item.positionM[2])<38&&!['seabed'].includes(object.role)).map(object=>object.id);
  return {objects,zones,camera:{eyeM:[245,220,240],targetM:[0,-10,-125]},
    courseCamera:zones[0].view,bounds:{minM:[-178,-66,-356],maxM:[178,20,80]},
    waterBounds:{minM:[-170,-70,-350],maxM:[170,2,70]},
    seabed:{profile:floorProfile.map(point=>[...point]),widthM:340},inspectionLights:WATER_INSPECTION_LIGHTS,
    start:{positionM:[0,.35,12],headingDeg:0},navigationScale:5,
    features:[['港湾与窄航道 · 动态船舶 · 桥墩渔网 · 浅礁水草 · 沉船巡检 · 深沟涵洞',
      'Harbour and channels, moving vessels, piers and nets, reefs and kelp, wreck inspection, deep trench and tunnels']],
    limitations:['Deterministic obstacle trajectories and geometric range returns; no COLREG certification, sonar, CFD or pressure-rated equipment model.']};
}
