import {createHollowChimney,createAbandonedBuilding,createMallInterior} from './air-interiors.js';
// Metre-based Y-up geometry. Each flight opening is built from separate solid
// members: cameras, geometric ranging and collision see the same clear space.
const colors={concrete:'#969b90',steel:'#697773',brick:'#a48268',roof:'#677d7a',
  yellow:'#d4ac45',green:'#72885d',dark:'#424d49',glass:'#b9d9dd'};
const box=(id,sizeM,positionM,color=colors.concrete,extra={})=>
  ({id,shape:'box',sizeM,positionM,color,solid:true,...extra});
const cylinder=(id,radiusM,heightM,positionM,color=colors.steel,extra={})=>
  ({id,shape:'cylinder',radiusM,heightM,positionM,color,solid:true,...extra});
const add=(a,b)=>a.map((value,index)=>value+b[index]);

function member(id,a,b,thicknessM=.18,color=colors.steel,extra={}) {
  const delta=b.map((value,index)=>value-a[index]),length=Math.hypot(...delta);
  const forward=delta.map(value=>value/length),horizontal=Math.hypot(forward[0],forward[2]);
  const right=horizontal>1e-8?[forward[2]/horizontal,0,-forward[0]/horizontal]:[1,0,0];
  const up=[forward[1]*right[2]-forward[2]*right[1],forward[2]*right[0]-forward[0]*right[2],
    forward[0]*right[1]-forward[1]*right[0]];
  const yaw=Math.asin(Math.max(-1,Math.min(1,forward[0])));
  const rotationRad=Math.abs(forward[0])<.9999999
    ? [Math.atan2(-forward[1],forward[2]),yaw,Math.atan2(-up[0],right[0])]
    : [Math.atan2(up[2],up[1]),yaw,0];
  return box(id,[thicknessM,thicknessM,length],a.map((value,index)=>(value+b[index])/2),color,
    {rotationRad,role:'steel-member',...extra});
}

export function createAirCourse() {
  const objects=[],zones=[],routes=[],openings=[],interiors=[];
  const push=(...items)=>objects.push(...items);
  const gate=(id,center,widthM,heightM,{thicknessM=.22,color=colors.yellow,...extra}={})=>{
    for(const side of [-1,1]) {
      push(box(id+'-post-'+side,[thicknessM,heightM+thicknessM*2,thicknessM],
        add(center,[side*(widthM+thicknessM)/2,0,0]),color,{role:'race-gate',...extra}));
      push(box(id+'-beam-'+side,[widthM,thicknessM,thicknessM],
        add(center,[0,side*(heightM+thicknessM)/2,0]),color,{role:'race-gate',...extra}));
    }
    openings.push({id,centerM:center,widthM,heightM,axis:'z'});
  };
  const aperture=(id,center,outer,opening,depthM=.45,extra={})=>{
    const [width,height]=outer,[clearWidth,clearHeight]=opening;
    for(const side of [-1,1]) {
      push(box(id+'-side-'+side,[(width-clearWidth)/2,height,depthM],
        add(center,[side*(width+clearWidth)/4,0,0]),colors.concrete,{role:'wall',...extra}));
      push(box(id+'-lintel-'+side,[clearWidth,(height-clearHeight)/2,depthM],
        add(center,[0,side*(height+clearHeight)/4,0]),colors.concrete,{role:'wall',...extra}));
    }
    openings.push({id,centerM:center,widthM:clearWidth,heightM:clearHeight,axis:'z'});
  };
  const zone=(id,name,positionM,spawn,build,eyeOffset=[26,21,30])=>{
    const begin=objects.length;
    build();
    const targetId=id+'-inspection-target',targetPosition=add(positionM,[9,0,-4]);
    push(box(targetId,[1.2,1.2,.045],targetPosition,'#ece9da',
      {role:'inspection-target',inspectionLabel:id.replace('air-','').toUpperCase()}));
    if(targetPosition[1]>.6)push(cylinder(targetId+'-support',.065,targetPosition[1]-.6,
      [targetPosition[0],(targetPosition[1]-.6)/2,targetPosition[2]],colors.steel,{role:'steel-member'}));
    for(const item of objects.slice(begin))item.zoneId=id;
    zones.push({id,name,positionM,spawn,objectIds:objects.slice(begin).map(item=>item.id),
      inspectionTargets:[{id:targetId,positionM:targetPosition,label:id.replace('air-','').toUpperCase()}],
      view:{eyeM:add(positionM,eyeOffset),targetM:positionM}});
  };
  const route=(id,zoneId,pointsM,closed=false)=>routes.push({id,zoneId,pointsM,closed});
  push(box('air-campus-ground',[360,.45,360],[0,-.245,-80],colors.concrete,
    {role:'yard-surface',friction:.78}));

  // Keep the original micro-drone gate and calibration obstacles at their
  // exact metric poses; older firmware/ranging fixtures remain reproducible.
  zone('air-calibration',['微型无人机校准区','Micro-drone calibration yard'],[0,1,-3.7],
    {positionM:[0,.12,.8],headingDeg:0},()=>{
      push(box('factory-yard',[8,.16,11],[0,-.08,-3.7],'#6e7774',{role:'yard-surface'}));
      for(const [i,[x,y,z]] of [[0,.58,-1.2],[.53,.92,-2.73],[-.7,1.28,-4.25],[.26,1.48,-6.4]].entries()) {
        const width=.9,height=.74,color=i%2?'#f2b554':'#21bca9';
        for(const side of [-1,1]) {
          push(box('race-gate-'+i+'-post-'+side,[.06,height,.065],[x+side*width/2,y,z],color,{role:'race-gate'}));
          push(box('race-gate-'+i+'-beam-'+side,[width+.06,.055,.065],[x,y+side*height/2,z],color,{role:'race-gate'}));
        }
        push(box('gate-mark-'+i,[.92,.002,.04],[x,.003,z],color,{solid:false,role:'paint'}));
        openings.push({id:'race-gate-'+i,centerM:[x,y,z],widthM:width-.06,heightM:height-.055,axis:'z'});
      }
      for(const [i,x] of [-2.9,2.65].entries()) {
        const h=2.60+i*.63;
        push(box('factory-wing-'+i,[1.18,1.7,3.9],[x,.85,-4.28],'#83877b',{role:'brick-wall'}),
          box('factory-roof-'+i,[1.30,.11,4.0],[x,1.72,-4.28],'#676d64',{role:'roof'}),
          cylinder('brick-chimney-'+i,.22,h,[x,h/2,-5.55+i*.58],'#8e6959',{role:'brick-stack'}),
          cylinder('chimney-cap-'+i,.26,.11,[x,h,-5.55+i*.58],'#b3aa96',{role:'concrete'}));
        for(let k=0;k<4;k++)push(box('factory-window-'+i+'-'+k,[.012,.51,.40],
          [x+(i?-.596:.596),1.09,-2.71-k*.9],'#3d4c4d',{solid:false,role:'window'}));
      }
      for(let i=0;i<4;i++) {
        const x=-.91+(i%2)*1.50,z=-5.05-Math.floor(i/2)*.75;
        push(box('optical-panel-'+i,[.46,.85,.018],[x,1.25,z],i%2?'#b6c9d9':'#a6dded',
          {optical:i%2?'mirror':'glass',role:'optical-panel'}));
        for(const side of [-1,1])push(box('pane-frame-'+i+'-'+side,[.03,.90,.035],
          [x+side*.23,1.25,z],colors.steel,{role:'steel-member'}));
      }
      for(let i=0;i<36;i++) {
        const h=.22+(i%7)*.043;
        push(cylinder('reed-'+i,.009,h,[-1.61+(i%9)*.067,h/2,-.50-Math.floor(i/9)*.14],
          '#afa15f',{solid:false,rotationRad:[.07,0,-.12],role:'reeds'}));
      }
      route('micro-slalom','air-calibration',[[0,.58,.5],[0,.58,-1.2],[.53,.92,-2.73],[-.7,1.28,-4.25],[.26,1.48,-6.4]]);
    },[6,4,7]);

  zone('air-race-loop',['立体竞速回环','Three-dimensional race loop'],[47,9,32],
    {positionM:[21,3,65],headingDeg:0},()=>{
      const points=[[22,4,50],[30,8,30],[46,14,14],[66,18,24],[78,12,45],[57,6,65],[32,10,67]];
      points.forEach((point,index)=>gate('air-racing-'+index,point,index===3?4:6,index===3?4:5,
        {color:index%2?colors.yellow:'#4ba99a'}));
      for(let i=0;i<9;i++)push(box('air-race-apron-'+i,[7,.02,2.5],[23+i*6,.012,78],
        i%2?colors.yellow:colors.dark,{solid:false,role:'paint'}));
      route('racing-loop','air-race-loop',points,true);
    });

  zone('air-warehouse',['废旧厂房内外穿越','Abandoned warehouse'],[-57,8,-62],
    {positionM:[-57,4,-26],headingDeg:0},()=>{
      push(box('air-warehouse-floor',[48,.25,50],[-57,.125,-66],colors.concrete,{role:'yard-surface'}));
      for(const side of [-1,1])push(box('air-warehouse-side-'+side,[.5,20,50],[-57+side*24,10,-66],
        colors.brick,{role:'brick-wall'}));
      for(const z of [-41,-91])aperture('air-warehouse-portal-'+z,[-57,5,z],[48,10],[8,9],.5,{role:'brick-wall'});
      for(let i=0;i<9;i++) {
        const z=-44-i*5.5;
        for(const side of [-1,1])push(cylinder('air-warehouse-column-'+i+'-'+side,.26,20,[-57+side*14,10,z],
          colors.steel,{role:'steel-member'}));
        push(box('air-warehouse-roof-rib-'+i,[48,.32,.35],[-57,20,z],colors.steel,{role:'steel-member'}));
        if(i%3!==1)push(box('air-warehouse-roof-sheet-'+i,[47,.13,4.7],[-57,20.3,z],colors.roof,{role:'roof'}));
      }
      for(let i=0;i<8;i++)for(const side of [-1,1])push(box('air-warehouse-rack-'+i+'-'+side,
        [7,3.5+(i%3)*1.5,2.7],[-57+side*17,1.75+(i%3)*.75,-45-i*5.8],colors.steel,{role:'cargo-rack'}));
      // Open-frame shelving and a service mezzanine give the camera interior
      // structure at human scales while retaining the 8 m central flight aisle.
      for(let bay=0;bay<6;bay++)for(const side of [-1,1]) {
        const cx=-57+side*8.5,cz=-47-bay*7;
        for(const dx of [-2.4,2.4])for(const dz of [-1.2,1.2])push(box(
          'air-warehouse-shelf-post-'+bay+'-'+side+'-'+dx+'-'+dz,[.10,5,.10],[cx+dx,2.5,cz+dz],
          colors.steel,{role:'steel-member',interior:true}));
        for(const y of [1.4,3.0,4.6])push(box('air-warehouse-shelf-'+bay+'-'+side+'-'+y,
          [4.9,.10,2.5],[cx,y,cz],colors.steel,{role:'steel-member',interior:true}));
      }
      push(box('air-warehouse-service-mezzanine',[8,.22,15],[-76,6.5,-76],colors.concrete,
        {role:'concrete',interior:true}));
      for(const z of [-83,-76,-69])push(box('air-warehouse-mezzanine-leg-'+z,[.20,6.4,.20],[-72.5,3.2,z],
        colors.steel,{role:'steel-member',interior:true}));
      route('warehouse-aisle','air-warehouse',[[-57,4,-27],[-57,4,-50],[-57,7,-72],[-57,4,-103]]);
      route('warehouse-roof-exit','air-warehouse',[[-57,4,-27],[-57,5,-50.8],[-57,24,-50.8]]);
      openings.push({id:'air-warehouse-broken-roof',centerM:[-57,20.3,-50.8],widthM:47,heightM:4.7,axis:'y'});
      interiors.push({id:'air-warehouse',kind:'warehouse',boundsM:{minM:[-81,0,-91],maxM:[-33,20.4,-41]},
        view:{eyeM:[-57,5,-48],targetM:[-57,8,-81]}});
    });
  zones.find(item=>item.id==='air-warehouse').view={eyeM:[-57,5,-48],targetM:[-57,8,-81]};

  zone('air-window-corridor',['窗洞与折线走廊','Windows and offset corridor'],[-52,9,-139],
    {positionM:[-52,9,-103],headingDeg:0},()=>{
      for(let i=0;i<5;i++) {
        const x=-52+(i%2?2.4:-1.6),z=-114-i*12;
        aperture('air-window-wall-'+i,[x,9,z],[26,18],[i===2?2.1:3.8,i===2?2.4:4.2]);
      }
      push(box('air-window-east-wall',[.45,18,66],[-37,9,-139],colors.brick,{role:'brick-wall'}),
        box('air-window-west-wall',[.45,18,66],[-67,9,-139],colors.brick,{role:'brick-wall'}));
      route('offset-windows','air-window-corridor',[[-52,9,-103],[-53.6,9,-114],[-49.6,9,-126],[-53.6,9,-138],[-49.6,9,-150],[-53.6,9,-162],[-52,9,-176]]);
    });

  zone('air-steel-yard',['钢架与悬吊构件','Steelwork and suspended members'],[67,12,-62],
    {positionM:[67,8,-22],headingDeg:0},()=>{
      for(let i=0;i<8;i++) {
        const z=-32-i*9;
        for(const side of [-1,1]) {
          push(cylinder('air-steel-column-'+i+'-'+side,.32,25,[67+side*11,12.5,z],colors.steel,{role:'steel-member'}));
          push(member('air-steel-brace-'+i+'-'+side,[67+side*11,1,z],[67+side*11,24,z-7],.2));
        }
        push(box('air-steel-rafter-'+i,[23,.42,.38],[67,25,z],colors.steel,{role:'steel-member'}));
        if(i%2===0)push(box('air-steel-hanging-load-'+i,[5,2.5,1.8],[67+(i%4?3:-3),14,z],
          colors.yellow,{role:'suspended-obstacle',motion:{kind:'oscillate',axis:[1,0,0],amplitudeM:3,periodS:11+i,phaseS:i}}));
      }
      route('steel-aisle','air-steel-yard',[[67,8,-22],[67,10,-42],[67,18,-68],[67,8,-109]]);
    });

  zone('air-chimneys',['贯通烟囱与筒腔穿越','Open chimney bores and inspection'],[-118,23,-56],
    {positionM:[-128,2.9,-44],headingDeg:0},()=>{
      for(let i=0;i<3;i++) {
        const x=-128+i*13,z=-55-(i%2)*18,height=30+i*9;
        const structure=createHollowChimney({id:'air-industrial-stack-'+i,positionM:[x,0,z],heightM:height});
        push(...structure.objects);openings.push(...structure.openings);interiors.push(structure.interior);
        route(structure.route.id,'air-chimneys',structure.route.pointsM);
        gate('air-chimney-inspection-'+i,[x+6,Math.min(height-3,19+i*6),z+5],3,3,{color:'#63a7b8'});
      }
      route('chimney-orbit','air-chimneys',Array.from({length:25},(_,index)=>{
        const angle=index*Math.PI/12;return[-118+29*Math.cos(angle),20+index*.55,-58+30*Math.sin(angle)];
      }),true);
    },[-10,-12,5]);
  zones.find(item=>item.id==='air-chimneys').view={eyeM:[-128,8,-54.1],targetM:[-128,31,-55.2]};

  zone('air-glass-gallery',['透明玻璃与镜面廊道','Glass and mirror gallery'],[10,9,-142],
    {positionM:[10,8,-106],headingDeg:0},()=>{
      for(let i=0;i<6;i++) {
        const x=10+(i%2?5:-5),z=-118-i*10;
        push(box('air-glass-panel-'+i,[7,12,.035],[x,8,z],colors.glass,
          {optical:i%3===2?'mirror':'glass',role:'optical-panel'}));
        for(const side of [-1,1])push(box('air-glass-frame-'+i+'-'+side,[.12,12.2,.13],[x+side*3.55,8,z],
          colors.steel,{role:'steel-member'}));
        push(box('air-glass-sill-'+i,[7.2,.14,.18],[x,1.95,z],colors.steel,{role:'steel-member'}));
      }
      gate('air-glass-safe-exit',[10,8,-180],5,5);
      route('glass-slalom','air-glass-gallery',[[10,8,-106],[17,8,-118],[3,8,-128],[17,8,-138],[3,8,-148],[17,8,-158],[3,8,-168],[10,8,-180]]);
    });

  zone('air-mesh-corridor',['网格与小目标识别','Mesh and thin obstacles'],[100,9,-148],
    {positionM:[100,8,-112],headingDeg:0},()=>{
      for(let wall=0;wall<4;wall++) {
        const z=-123-wall*15;
        for(let row=0;row<13;row++)for(const side of [-1,1])push(box('air-mesh-row-'+wall+'-'+row+'-'+side,
          [7,.045,.045],[100+side*6,2+row,z],colors.steel,{role:'mesh-wire'}));
        for(let col=0;col<18;col++) {
          const x=87+col*1.5;
          if(Math.abs(x-100)<2.4)continue;
          push(box('air-mesh-col-'+wall+'-'+col,[.045,12,.045],[x,8,z],colors.steel,{role:'mesh-wire'}));
        }
        gate('air-mesh-clear-opening-'+wall,[100,8,z],4.5,4.5,{thicknessM:.10,color:'#7e8984'});
      }
      route('mesh-clear-lane','air-mesh-corridor',[[100,8,-112],[100,8,-185]]);
    });

  zone('air-forest',['林间飞行与植被遮挡','Forest and vegetation occlusion'],[-105,6,36],
    {positionM:[-105,4,78],headingDeg:0},()=>{
      for(let row=0;row<7;row++)for(let col=0;col<7;col++) {
        const x=-143+col*12+(row%2)*3,z=3+row*10,h=9+(row*3+col*7)%8;
        if(Math.abs(x+105)<5)continue;
        push(cylinder('air-forest-trunk-'+row+'-'+col,.30,h,[x,h/2,z],'#746b52',{role:'tree-trunk'}),
          box('air-forest-crown-'+row+'-'+col,[6.5,5.5,6.5],[x,h-1,z],colors.green,
            {role:'vegetation-crown',vegetation:true}));
      }
      for(let i=0;i<8;i++)push(box('air-forest-hedge-'+i,[8,2.3,2],[-125+i*6,1.15,74],colors.green,
        {role:'hedge',vegetation:true}));
      route('forest-aisle','air-forest',[[-105,4,78],[-105,4,54],[-103,6,30],[-105,4,-5]]);
    });

  zone('air-canyon',['山谷与狭窄岩壁','Canyon and rock-face clearance'],[-112,18,-205],
    {positionM:[-114,8,-159],headingDeg:0},()=>{
      for(let i=0;i<15;i++) {
        const z=-169-i*5.3,x=-112+Math.sin(i*.46)*8,height=20+Math.sin(i*.62)*9;
        for(const side of [-1,1])push(box('air-canyon-face-'+i+'-'+side,[10,height,6.5],
          [x+side*11,height/2,z],'#8b8a76',{role:'rock-face',rock:true}));
      }
      for(let i=0;i<6;i++)push(box('air-canyon-boulder-'+i,[3+i*.1,3.5,3],
        [-117+(i%2)*10,1.75,-178-i*11],'#817e6b',{role:'rock-face',rock:true}));
      route('canyon-contour','air-canyon',Array.from({length:16},(_,i)=>[-112+Math.sin(i*.46)*8,8+i*.55,-164-i*5.3]));
    },[38,45,49]);

  zone('air-bridge',['桥下与涵洞穿越','Bridge underpass and culvert'],[42,9,-218],
    {positionM:[42,5,-181],headingDeg:0},()=>{
      push(box('air-bridge-deck',[72,1.2,15],[42,14,-215],colors.concrete,{role:'bridge-deck'}));
      for(const x of [13,31,53,71])push(box('air-bridge-pier-'+x,[2.2,13.4,3],[x,6.7,-215],colors.concrete,{role:'concrete'}));
      for(const side of [-1,1])push(box('air-bridge-barrier-'+side,[72,1.1,.3],[42,15.15,-215+side*7.2],
        colors.concrete,{role:'concrete'}));
      for(let i=0;i<6;i++)aperture('air-culvert-'+i,[43,4.2,-234-i*3.8],[12,8.4],[4.8,5.4],3.85);
      route('bridge-and-culvert','air-bridge',[[42,5,-181],[42,5,-215],[43,4.2,-234],[43,4.2,-258]]);
    });

  zone('air-rooftops',['破旧楼房内部与屋顶','Abandoned buildings and rooftops'],[138,25,-63],
    {positionM:[122,2.5,-14],headingDeg:0},()=>{
      for(let i=0;i<5;i++) {
        const x=122+(i%2)*29,z=-26-i*18,h=10+i*7;
        const structure=createAbandonedBuilding({id:'air-rooftop-building-'+i,positionM:[x,0,z],heightM:h});
        push(...structure.objects);openings.push(...structure.openings);interiors.push(structure.interior);
        route(structure.route.id,'air-rooftops',structure.route.pointsM);
        for(const side of [-1,1])push(box('air-rooftop-ac-'+i+'-'+side,[3,1.6,1.8],[x+side*5,h+1.3,z],
          colors.steel,{role:'ventilation'}));
        gate('air-rooftop-gate-'+i,[x,h+4,z],3.5,3.5,{color:'#7dabb3'});
      }
      route('staircase-rooftops','air-rooftops',Array.from({length:5},(_,i)=>[122+(i%2)*29,14+i*7,-26-i*18]));
    },[-16,-17,2]);
  zones.find(item=>item.id==='air-rooftops').view={eyeM:[122,7.5,-59.6],targetM:[122,9,-68]};

  zone('air-mall',['废弃商场与多层中庭','Abandoned mall and multilevel atrium'],[3,9,-58],
    {positionM:[3,3,-23],headingDeg:0},()=>{
      const structure=createMallInterior({id:'air-mall',positionM:[3,0,-58]});
      push(...structure.objects);openings.push(...structure.openings);interiors.push(structure.interior);
      for(const item of structure.routes)route(item.id,'air-mall',item.pointsM);
    },[3,-4.5,11]);
  zones.find(item=>item.id==='air-mall').view={eyeM:[6,4.5,-47],targetM:[0,9,-68]};

  zone('air-landing',['精准着陆与移动平台','Precision landing and moving platform'],[120,4,43],
    {positionM:[120,8,76],headingDeg:0},()=>{
      for(const [index,[x,y,z,r]] of [[112,0,28,3],[142,3,36,2],[128,8,57,1.4]].entries()) {
        push(cylinder('air-landing-platform-'+index,r,.28,[x,y+.14,z],colors.dark,{role:'landing-pad'}));
        for(const dx of [-.65,.65])push(box('air-pad-h-'+index+'-'+dx,[.14,.015,1.6],
          [x+dx,y+.288,z],colors.yellow,{solid:false,role:'paint'}));
        push(box('air-pad-h-cross-'+index,[1.4,.015,.14],[x,y+.288,z],colors.yellow,{solid:false,role:'paint'}));
        if(y>0)for(const sx of [-1,1])for(const sz of [-1,1])push(cylinder('air-pad-leg-'+index+'-'+sx+'-'+sz,.13,y,
          [x+sx*r*.6,y/2,z+sz*r*.6],colors.steel,{role:'steel-member'}));
      }
      push(box('air-moving-landing-pad',[4,.4,4],[104,3.8,58],colors.yellow,
        {role:'moving-platform',motion:{kind:'oscillate',axis:[1,0,0],amplitudeM:9,periodS:24,phaseS:0}}));
      route('landing-approach','air-landing',[[120,8,76],[128,12,57],[142,7,36],[112,3,28]]);
    });

  zone('air-moving-obstacles',['动态横穿与摆动避障','Moving and swinging obstacles'],[14,8,36],
    {positionM:[14,5,78],headingDeg:0},()=>{
      for(let i=0;i<5;i++) {
        const z=62-i*13;
        gate('air-dynamic-frame-'+i,[14,7+i, z],10,10,{color:colors.steel});
        push(box('air-dynamic-crossing-'+i,[i%2?4:2,2,1.2],[14,7+i,z],colors.yellow,
          {role:'moving-obstacle',motion:{kind:'oscillate',axis:i%2?[0,1,0]:[1,0,0],amplitudeM:3.7,
            periodS:7+i*2,phaseS:i*.7}}));
      }
      route('dynamic-aisle','air-moving-obstacles',[[14,5,78],[14,7,62],[14,9,36],[14,11,10],[14,6,-2]]);
    });

  zone('air-cables',['线缆与斜拉索穿越','Cables and tension members'],[137,16,-157],
    {positionM:[137,10,-116],headingDeg:0},()=>{
      for(const x of [121,155])push(cylinder('air-cable-mast-'+x,.5,34,[x,17,-157],colors.steel,{role:'steel-member'}));
      for(let row=0;row<6;row++) {
        const z=-131-row*11;
        for(let section=0;section<12;section++) {
          const point=t=>[119+t*38,19+row*1.2-4*Math.sin(t*Math.PI),z];
          push(member('air-wire-'+row+'-'+section,point(section/12),point((section+1)/12),.065,
            colors.dark,{role:'cable'}));
        }
        gate('air-cable-lower-gate-'+row,[137,9,z],4,4,{thicknessM:.12,color:'#6e9095'});
      }
      route('under-wire-run','air-cables',[[137,10,-116],[137,9,-186],[137,13,-202]]);
    });

  zone('air-smoke-valley',['烟雾、逆光与通风廊道','Smoke, glare and wind corridor'],[-7,11,-218],
    {positionM:[-7,7,-183],headingDeg:0},()=>{
      for(const side of [-1,1])push(box('air-smoke-corridor-wall-'+side,[2,23,65],[-7+side*11,11.5,-221],
        colors.brick,{role:'brick-wall'}));
      for(let i=0;i<4;i++) {
        gate('air-smoke-gate-'+i,[-7+(i%2?2:-2),8+i*2,-198-i*15],5.5,5.5,{color:colors.yellow});
        push(cylinder('air-exhaust-duct-'+i,1.2,17,[-18.5,8.5,-196-i*15],colors.steel,{role:'exhaust-stack'}));
      }
      for(let i=0;i<3;i++)push(box('air-smoke-fan-'+i,[.6,3.4,3.4],[4,8+i*4,-210-i*10],colors.steel,
        {role:'ventilation'}));
      route('smoke-corridor','air-smoke-valley',[[-7,7,-183],[-9,8,-198],[-5,10,-213],[-9,12,-228],[-5,14,-243],[-7,10,-256]]);
    });

  return {objects,zones,routes,openings,interiors,
    camera:{eyeM:[268,243,252],targetM:[0,10,-81]},
    courseCamera:{eyeM:[-16,14,12],targetM:[-57,8,-61]},
    bounds:{minM:[-180,-1,-260],maxM:[180,85,100]},
    start:{positionM:[0,.12,.8],headingDeg:0},navigationScale:5,
    features:[['贯通烟囱 · 多层废楼 · 厂房内部 · 商场中庭 · 立体竞速 · 玻璃线缆 · 林间与峡谷',
      'Open chimney bores, multilevel abandoned buildings, factory interiors, mall atrium, racing, optics, forest and canyon']],
  };
}
