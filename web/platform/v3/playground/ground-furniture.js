// Dimensions are in metres. These fixtures are included in the course's
// geometry list so cameras, collision and geometric LiDAR share their poses.
import {createGroundLandscapeObjects,createGroundFoliageMaterial} from './ground-landscape.js';
import {mergeGeometries} from './vendor/BufferGeometryUtils.js';
import {roadSegmentFrame,sampleRoadAlignment} from './road-geometry.js';
const box = (id,sizeM,positionM,role,extra={}) =>
  ({id,shape:'box',sizeM,positionM,color:'#878d86',solid:true,role,...extra});
const cylinder = (id,radiusM,heightM,positionM,role,extra={}) =>
  ({id,shape:'cylinder',radiusM,heightM,positionM,color:'#858d8e',solid:true,role,...extra});

export function groundRoadFrame(road,distanceM) {
  const points=road.pointsM;
  let remaining=Math.max(0,distanceM);
  for(let index=1;index<points.length;index++) {
    const a=points[index-1],b=points[index];
    const length=Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
    if(remaining<=length || index===points.length-1) {
      const t=Math.min(1,remaining/length),dx=(b[0]-a[0])/length,dz=(b[2]-a[2])/length;
      const horizontal=Math.hypot(dx,dz);
      return {positionM:a.map((value,axis)=>value+(b[axis]-value)*t),
        right:[-dz/horizontal,0,dx/horizontal],yaw:Math.atan2(-dx,-dz)};
    }
    remaining-=length;
  }
  return null;
}

function roadLength(road) {
  return road.pointsM.slice(1).reduce((length,point,index)=>
    length+Math.hypot(...point.map((value,axis)=>value-road.pointsM[index][axis])),0);
}

export function groundRoadDistance(roads,[x,,z]) {
  let distance=Infinity;
  for(const road of roads) {
    for(let index=1;index<road.pointsM.length;index++) {
      const a=road.pointsM[index-1],b=road.pointsM[index];
      const dx=b[0]-a[0],dz=b[2]-a[2],lengthSquared=dx*dx+dz*dz;
      const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[2])*dz)/lengthSquared));
      distance=Math.min(distance,Math.hypot(x-a[0]-t*dx,z-a[2]-t*dz)-road.widthM/2);
    }
  }
  return distance;
}

function beside(frame,offset,y=0) {
  return frame.positionM.map((value,axis)=>value+frame.right[axis]*offset+(axis===1?y:0));
}

function nearestRoad(roads,positionM) {
  return roads.reduce((closest,road)=>groundRoadDistance([road],positionM)<groundRoadDistance([closest],positionM)?road:closest,roads[0]);
}

function cableBridgeObjects(network) {
  const objects=[];
  for(const bridge of network.bridges??[]) {
    if(bridge.type!=='cable') continue;
    const road=network.roads.find(road=>road.id===bridge.roadId),height=55;
    const towerStations=[road.lengthM/3,road.lengthM*2/3],middle=road.lengthM/2;
    for(const [index,at] of towerStations.entries()) {
      const frame=groundRoadFrame(road,at),bottom=-12,top=frame.positionM[1]+height;
      for(const side of [-1,1]) {
        const point=beside(frame,side*(road.widthM/2+1.8));
        objects.push(box('furniture-'+bridge.id+'-tower-'+index+'-'+side,[2.4,top-bottom,3.0],
          [point[0],(top+bottom)/2,point[2]],'bridge-pier',
          {rotationRad:[0,frame.yaw,0],bridgeId:bridge.id,structure:'tower'}));
        const cableTop=[point[0],top-.6,point[2]];
        for(const direction of [-1,1]) {
          const limit=direction<0?(index===0?at-10:at-middle):(index===0?middle-at:road.lengthM-at-10);
          for(let run=24;run<limit;run+=24) {
            const anchor=groundRoadFrame(road,at+direction*run);
            const end=beside(anchor,side*(road.widthM/2+.70),.2);
            const positionM=cableTop.map((value,axis)=>(value+end[axis])/2);
            const length=Math.hypot(...cableTop.map((value,axis)=>value-end[axis]));
            objects.push(box('furniture-'+bridge.id+'-stay-'+index+'-'+side+'-'+direction+'-'+run,[.15,.15,length],
              positionM,'bridge-cable',{color:'#c3cecc',bridgeId:bridge.id,structure:'stay',
                rotationRad:roadSegmentFrame(cableTop,end).rotationRad}));
          }
        }
      }
      objects.push(box('furniture-'+bridge.id+'-tower-crossbeam-'+index,[road.widthM+6,1.7,2.8],
        [frame.positionM[0],frame.positionM[1]+height-11,frame.positionM[2]],'bridge-pier',
        {rotationRad:[0,frame.yaw,0],bridgeId:bridge.id,structure:'tower-crossbeam'}));
    }
  }
  return objects;
}

// Fit the contact boxes to the same offset curves as the rendered sidewalks.
// Split curved spans at their midpoint until each edge misses the guide curve
// by at most 4 cm. A long straight does not need extra collision bodies.
function roadsideContacts(road,objects,length) {
  const half=road.widthM/2;
  let index=0;
  for (const side of [-1,1]) {
    const point=(at,offset)=>sampleRoadAlignment(road,at,side*(half+offset)).positionM;
    const addSegment=(start,end)=>{
      const middle=(start+end)/2;
      const a=point(start,.14),b=point(end,.14),c=point(middle,.14);
      if(end-start>.5 && Math.hypot(c[0]-(a[0]+b[0])/2,c[2]-(a[2]+b[2])/2)>.04){
        addSegment(start,middle);
        addSegment(middle,end);
        return;
      }
      if(c[1]>.1)return;
      const piece=(role,width,height,first,last)=>{
        const centre=first.map((value,i)=>(value+last[i])/2);
        const frame=roadSegmentFrame(first,last);
        centre[1]+=height/2;
        objects.push(box('furniture-'+role+'-'+road.id+'-'+index+'-'+side,
          [width,height,frame.lengthM+.03],centre,role,{rotationRad:frame.rotationRad}));
      };
      piece('curb',.18,.18,a,b);
      piece('sidewalk',2.1,.16,point(start,1.28),point(end,1.28));
      index++;
    };
    for(let at=16;at<length-16-.001;at+=12)addSegment(at,Math.min(at+12,length-16));
  }
}

export function createGroundFurniture(network) {
  const objects=[];
  const roads=network.roads.filter(road=>road.pointsM.length>1);
  for(const road of roads) {
    const length=roadLength(road),width=road.widthM;
    if(length<20) continue;
    const frame=groundRoadFrame(road,Math.min(18,length*.18));
    const edge=width/2+1.05;
    objects.push(cylinder('furniture-speed-post-'+road.id,.055,2.75,beside(frame,edge,1.375),'sign-post'));
    objects.push(box('furniture-speed-face-'+road.id,[.76,.76,.055],beside(frame,edge,2.42),'traffic-sign',
      {rotationRad:[0,frame.yaw,0],sign:{kind:'speed',value:road.speedKph??40}}));
    if(road.role==='arterial'||road.role==='ramp') {
      const next=groundRoadFrame(road,Math.min(42,length*.28));
      objects.push(cylinder('furniture-route-post-'+road.id,.065,4.0,beside(next,width/2+1.8,2),'sign-post'));
      objects.push(box('furniture-route-face-'+road.id,[3.6,1.45,.10],beside(next,width/2+1.8,3.2),'traffic-sign',
        {rotationRad:[0,next.yaw,0],sign:{kind:road.role==='arterial'?'highway':'urban',
          lines:road.role==='arterial'?['综合测试环线','匝道　隧道　立交']:['匝道汇入','注意主路来车']}}));
    }
    if(road.role==='ramp') continue;
    const spacing=road.role==='arterial'?70:48;
    for(let distance=24,index=0;distance<length-8;distance+=spacing,index++) {
      const lamp=groundRoadFrame(road,distance),side=index%2?1:-1;
      objects.push(cylinder('furniture-lamp-'+road.id+'-'+index,.075,7.2,
        beside(lamp,side*(width/2+1.4),3.6),'street-lamp',
        {rotationRad:[0,lamp.yaw+(side<0?Math.PI:0),0],fixtureHeightM:7.2}));
    }
    if(road.role==='urban' && length>34)roadsideContacts(road,objects,length);
  }
  const zone = id=>network.zones.find(item=>item.id===id);
  const fixture = (id,offset,size,role,extra={})=>{
    const target=zone(id);
    if(!target) return;
    const positionM=target.positionM.map((value,axis)=>value+offset[axis]);
    objects.push(box('furniture-'+role+'-'+id+'-'+objects.length,size,positionM,role,extra));
  };
  // Street furniture belongs beside the lane. The road's right vector keeps
  // the poles and signal mast clear of the actual drivable cross-section.
  const town=zone('town');
  if(town) {
    const road=nearestRoad(roads,town.positionM);
    const offset=road.widthM/2+1.1,[x,y,z]=town.positionM;
    for(const [index,[dx,dz,yaw,signalGroup]] of [[offset,12,0,0],[-offset,-12,Math.PI,0],
      [-12,offset,-Math.PI/2,1],[12,-offset,Math.PI/2,1]].entries()) {
      objects.push(cylinder('furniture-signal-'+index,.10,6.3,[x+dx,y+3.15,z+dz],'traffic-signal',
        {rotationRad:[0,yaw,0],signalGroup}));
    }
    for(const [index,offset] of [[8.4,0,-11],[9.0,0,-10.3],[8.5,0,11]].entries()) {
      fixture('town',[offset[0],.88,offset[2]],[.48,1.76,.44],'pedestrian',
        {color:['#b9a682','#425f76','#735f75'][index],fixtureIndex:index});
    }
    fixture('town',[8.9,.75,13],[.62,1.5,1.8],'cyclist',{color:'#364b47'});
    for(const [index,[x,z,height]] of [[-32,-28,12],[32,-28,15],[-32,28,9],[32,28,12]].entries()) {
      fixture('town',[x,height/2,z],[20,height,18],'building',
        {color:['#b3afa1','#b3bbb3','#b8b5a3','#b0b3a9'][index]});
    }
  }
  const construction=zone('construction');
  if(construction) {
    const [x,y,z]=construction.positionM;
    // Preserve the approach taper, but leave a gate for the full swept
    // rectangle of the six-metre truck, including the tail swing.
    const cones=[
      [3.1,19],[2.68,16.5],[2.17,14],[1.9,11.5],[1.6,9],
      [5.03,2.9],[4.16,.4],[4.16,-2],[4.16,-4.4],[3.4,-6],
      [.35,-6],[.075,-8.5],[-.2,-11],
    ];
    cones.forEach(([dx,dz],index)=>{
      objects.push({...cylinder('furniture-work-cone-'+index,.24,.72,[x+dx,y+.36,z+dz],
        'construction-cone',{color:'#de6320'}),cone:true});
    });
    objects.push(box('furniture-work-barrier',[3.0,1.1,.38],[x+1.75,y+.55,z-17],
      'construction-barrier',{color:'#dd6a25'}));
    objects.push(box('furniture-work-excavator',[2.4,2.6,4.3],[x+1.5,y+1.3,z-10],
      'construction-machine',{color:'#d3a42f'}));
    objects.push(box('furniture-work-person',[.50,1.78,.48],[x+4.4,y+.89,z-5],
      'road-worker',{color:'#eb7a20'}));
    objects.push(cylinder('furniture-work-warning-post',.065,2.4,[x+5.1,y+1.2,z+29],'sign-post'));
    objects.push(box('furniture-work-warning-face',[1.05,.94,.07],[x+5.1,y+2.17,z+29],
      'traffic-sign',{sign:{kind:'warning',symbol:'work'}}));
    objects.push(box('furniture-work-direction',[1.75,1.0,.08],[x+5.1,y+1.20,z+29],
      'traffic-sign',{sign:{kind:'temporary',lines:['前方施工','减速慢行']}}));
    for(let index=0;index<3;index++) objects.push(box('furniture-scanned-barrier-'+index,[.60,.82,2.6],
      [x+4.9,y+.41,z-index*2.8],'scanned-concrete-barrier'));
  }
  const tunnel=zone('tunnel');
  if(tunnel) {
    const halfWidth=roads.find(road=>road.id==='tunnel-road').widthM/2;
    for(let z=-337,index=0;z<-230;z+=14,index++) {
      for(const side of [-1,1]) objects.push(box('furniture-tunnel-light-'+index+'-'+side,
        [.20,.16,1.7],[340+side*(halfWidth-.15),4.55,z],'tunnel-lamp',{solid:false}));
    }
    objects.push(box('furniture-tunnel-entry-sign',[3.7,1.1,.09],[340-halfWidth-3,3,-360],
      'traffic-sign',{sign:{kind:'highway',lines:['东环隧道','保持车距　开启车灯']},rotationRad:[0,Math.PI,0]}));
  }
  const mountainTunnel=network.roads.find(road=>road.id===network.landscapes?.mountain?.tunnelRoadId);
  if(mountainTunnel) {
    for(let at=8,index=0;at<mountainTunnel.lengthM-6;at+=14,index++) {
      const frame=groundRoadFrame(mountainTunnel,at);
      for(const side of [-1,1]) objects.push(box('mountain-tunnel-lamp-'+index+'-'+side,[.20,.16,1.7],
        beside(frame,side*(mountainTunnel.widthM/2-.15),4.55),'tunnel-lamp',
        {solid:false,rotationRad:[0,frame.yaw,0]}));
    }
    const frame=groundRoadFrame(mountainTunnel,0),edge=mountainTunnel.widthM/2+2.5;
    objects.push(box('mountain-tunnel-name',[3.8,1.1,.08],beside(frame,edge,3),
      'traffic-sign',{rotationRad:[0,frame.yaw,0],sign:{kind:'highway',lines:['西岭隧道','保持车距　开启车灯']}}));
  }
  const clearance=zone('clearance');
  if(clearance) {
    const road=network.roads.find(road=>road.id===clearance.roadIds[0]);
    const frame=groundRoadFrame(road,road.lengthM*.37),edge=road.widthM/2+1.0;
    objects.push(cylinder('clearance-sign-post',.065,3.4,beside(frame,edge,1.7),'sign-post'));
    objects.push(box('clearance-height-sign',[.9,.9,.055],beside(frame,edge,2.9),'traffic-sign',
      {rotationRad:[0,frame.yaw,0],sign:{kind:'height',value:clearance.restrictions.heightM}}));
    objects.push(box('clearance-width-sign',[.9,.9,.055],beside(frame,edge,1.9),'traffic-sign',
      {rotationRad:[0,frame.yaw,0],sign:{kind:'width',value:clearance.restrictions.widthM}}));
  }
  const rail=zone('rail-crossing');
  if(rail) {
    for(const side of [-1,1]) {
      const position=[rail.positionM[0]+side*9,2.0,rail.positionM[2]+side*11];
      objects.push(cylinder('furniture-rail-post-'+side,.065,2.8,[position[0],1.4,position[2]],'sign-post'));
      objects.push(box('furniture-rail-warning-'+side,[1.0,.9,.08],position,'traffic-sign',
        {rotationRad:[0,side<0?0:Math.PI,0],sign:{kind:'warning',symbol:'rail'}}));
      objects.push(box('furniture-rail-barrier-'+side,[.48,1.05,.52],
        [position[0]-side*.5,.525,position[2]],'rail-barrier',{rotationRad:[0,side<0?0:Math.PI,0]}));
    }
  }
  fixture('parking',[0,.76,0],[1.84,1.52,4.5],'parked-car',{color:'#b6c2c1',rotationRad:[0,Math.PI/2,0]});
  fixture('parking',[0,.76,5.4],[1.84,1.52,4.5],'parked-car',{color:'#3c596b',rotationRad:[0,Math.PI/2,0]});
  fixture('service',[0,.76,8.5],[1.84,1.52,4.5],'parked-car',{color:'#f1f1e8'});
  fixture('service',[5,1.1,8.5],[.65,2.2,.5],'charging-pedestal',{color:'#e2e9e3'});
  fixture('service',[-6,1.55,4.0],[2.0,3.1,2.5],'toll-booth',{color:'#d4d9d2'});
  objects.push(...cableBridgeObjects(network),...createGroundLandscapeObjects(network).objects);
  return {objects};
}

function signMap(THREE,specification) {
  const canvas=document.createElement('canvas');
  canvas.width=['speed','height','width','warning'].includes(specification.kind)?512:1024;
  canvas.height=512;
  const context=canvas.getContext('2d');
  const {width,height}=canvas;
  context.clearRect(0,0,width,height);
  context.textAlign='center';context.textBaseline='middle';
  if(['speed','height','width'].includes(specification.kind)) {
    context.fillStyle='#f6f5ed';context.beginPath();context.arc(256,256,248,0,2*Math.PI);context.fill();
    context.strokeStyle='#b61f23';context.lineWidth=45;context.beginPath();context.arc(256,256,218,0,2*Math.PI);context.stroke();
    context.fillStyle='#17191a';context.font='bold '+(specification.kind==='speed'?218:130)+'px Arial, sans-serif';
    context.fillText(String(specification.value)+(specification.kind==='speed'?'':' m'),256,272);
    if(specification.kind==='height') for(const side of [-1,1]) {
      context.beginPath();context.moveTo(256,256+side*95);context.lineTo(224,256+side*155);
      context.lineTo(288,256+side*155);context.closePath();context.fill();
    }
    if(specification.kind==='width') for(const side of [-1,1]) {
      context.beginPath();context.moveTo(256+side*163,256);context.lineTo(256+side*210,224);
      context.lineTo(256+side*210,288);context.closePath();context.fill();
    }
  } else if(specification.kind==='warning') {
    context.beginPath();context.moveTo(256,14);context.lineTo(501,451);context.lineTo(11,451);context.closePath();
    context.fillStyle='#edc738';context.fill();context.strokeStyle='#181b1a';context.lineWidth=23;context.lineJoin='round';context.stroke();
    context.fillStyle='#171b1a';context.strokeStyle='#171b1a';context.lineWidth=18;context.lineCap='round';
    if(specification.symbol==='rail') {
      context.fillRect(175,240,165,111);context.fillRect(211,195,61,60);context.fillRect(286,158,25,100);
      context.beginPath();context.arc(210,371,27,0,2*Math.PI);context.arc(318,371,27,0,2*Math.PI);context.fill();
    } else {
      context.beginPath();context.arc(255,173,25,0,2*Math.PI);context.fill();
      context.beginPath();context.moveTo(247,213);context.lineTo(223,286);context.lineTo(181,359);
      context.moveTo(223,286);context.lineTo(275,348);context.moveTo(243,232);context.lineTo(318,282);
      context.moveTo(315,238);context.lineTo(331,352);context.stroke();
      context.beginPath();context.moveTo(289,375);context.lineTo(386,375);context.lineTo(364,336);context.closePath();context.fill();
    }
  } else {
    context.fillStyle=specification.kind==='highway'?'#087144':specification.kind==='temporary'?'#edb735':'#176398';
    context.fillRect(0,0,width,height);
    context.strokeStyle=specification.kind==='temporary'?'#171c19':'#f4f4ec';
    context.lineWidth=12;context.strokeRect(18,18,width-36,height-36);
    context.fillStyle=specification.kind==='temporary'?'#171c19':'#f4f4ec';
    const lines=specification.lines??[];
    context.font='500 120px "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif';
    context.fillText(lines[0]??'',width/2,171,width-90);
    context.font='500 74px "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif';
    context.fillText(lines[1]??'',width/2,332,width-100);
  }
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=8;
  return map;
}

function builder(THREE,root) {
  const geometries=new Map(),materials=new Map();
  const geometry=(kind,values)=>{
    const key=kind+':'+values.join(',');
    if(!geometries.has(key)) geometries.set(key,kind==='box'?new THREE.BoxGeometry(...values):
      kind==='cylinder'?new THREE.CylinderGeometry(...values):new THREE.SphereGeometry(...values));
    return geometries.get(key);
  };
  const material=(color,metalness=0,roughness=.72)=>{
    const key=[color,metalness,roughness].join(':');
    if(!materials.has(key)) materials.set(key,new THREE.MeshStandardMaterial({color,metalness,roughness}));
    return materials.get(key);
  };
  const part=(parent,name,kind,size,position,color,extra={})=>{
    const mesh=new THREE.Mesh(geometry(kind,size),material(color,extra.metalness,extra.roughness));
    mesh.name=name;mesh.position.fromArray(position);
    mesh.castShadow=true;mesh.receiveShadow=true;
    mesh.userData.pickIgnore=true;mesh.userData.framingIgnore=true;
    if(extra.rotation) mesh.rotation.fromArray(extra.rotation);
    parent.add(mesh);
    return mesh;
  };
  const assembly=item=>{
    const group=new THREE.Group();group.name=item.id+':detail';
    group.position.fromArray(item.positionM);group.rotation.fromArray(item.rotationRad??[0,0,0]);
    root.add(group);return group;
  };
  return {part,material,assembly};
}

// Moving road users are drawn inside their existing collision boxes. Height is
// measured from the tyre contact plane and the front faces local -Z.
function serviceVehicle(THREE,build,item){
  const {part,material}=build,group=build.assembly(item);
  const [w,h,l]=item.sizeM,front=-l/2,rear=l/2,rescue=item.kind==='emergency';
  group.position.y=-h/2;
  const paint=item.color,glass='#193446',trim='#202b31',metal='#a9b8bb',warning='#f36924';
  const panel=(name,size,pos,color,rotation)=>part(group,name,'box',size,pos,color,{rotation});
  const rim=(name,r,length,pos,color)=>part(group,name,'cylinder',[r,r,length,20],pos,color,
    {rotation:[0,0,Math.PI/2],metalness:color===metal ? .55:0});
  const shell=(name,width,profile,color)=>{
    const outline=new THREE.Shape(profile.map(([z,y])=>new THREE.Vector2(z,y)));
    const shape=new THREE.ExtrudeGeometry(outline,{depth:width,steps:1,
      bevelEnabled:true,bevelSegments:2,bevelSize:.025,bevelThickness:.025});
    shape.translate(0,0,-width/2);shape.rotateY(-Math.PI/2);
    const body=new THREE.Mesh(shape,material(color,.16,.36));
    body.name=name;group.add(body);
  };
  const tire=rescue ? .36:.46,hoodY=h*.51,roof=h-.19;
  const windshieldBottom=front+(rescue ? .64:.14),windshieldTop=windshieldBottom+(rescue ? .54:.36);
  const cabEnd=front+(rescue?1.96:2.03);
  panel('service-chassis',[w*.74,.27,l-.25],[0,tire,0],trim);
  shell('service-cab',w-.19,[[front+.09,tire+.06],[front+.09,hoodY-.18],
    [windshieldBottom,hoodY],[cabEnd,hoodY],[cabEnd,tire+.06]],paint);
  shell('service-glass',w-.24,[[windshieldBottom,hoodY],[windshieldTop,roof-.07],
    [cabEnd-.08,roof-.07],[cabEnd-.08,hoodY]],glass);
  panel('cab-roof',[w-.12,.12,cabEnd-windshieldTop+.09],[0,roof-.06,(cabEnd+windshieldTop)/2-.02],paint);
  panel('front-bumper',[w-.06,.22,.15],[0,tire+.08,front+.075],trim);
  panel('radiator-grille',[w*.45,.27,.06],[0,tire+.34,front+.065],trim);
  panel('rear-bumper',[w-.04,.18,.12],[0,tire+.04,rear-.06],trim);
  const cargoZ=(cabEnd+rear)/2,cargoLength=rear-cabEnd-.12;
  if(rescue){
    shell('rescue-body',w-.12,[[cabEnd,tire+.07],[cabEnd,roof-.08],[cabEnd+.19,h-.08],
      [rear-.18,h-.08],[rear-.09,h-.19],[rear-.09,tire+.07]],paint);
    panel('rear-door-seal',[.027,h-tire-.29,.035],[0,(h+tire)/2,rear-.06],trim);
    panel('rescue-roof-vent',[w*.42,.05,.57],[0,h-.025,cargoZ],metal);
    panel('beacon-base',[w*.76,.06,.31],[0,roof+.03,windshieldTop+.28],trim);
  }else{
    panel('tipper-bed',[w-.08,.19,cargoLength],[0,2*tire+.11,cargoZ],trim);
    panel('tipper-tailgate',[w-.12,1,.125],[0,1.57,rear-.12],paint);
    panel('tipper-bulkhead',[w-.12,1.61,.12],[0,1.845,cabEnd+.11],paint);
    panel('tipper-load',[w-.34,.79,cargoLength-.5],[0,1.49,cargoZ],'#736960');
  }
  for(const side of [-1,1]){
    const x=side*(w/2-.046);
    for(const z of [front+.94,...(rescue?[rear-.98]:[rear-1.8,rear-.74])]){
      rim('service-tyre',tire,.24,[side*(w/2-.13),tire,z],'#161d22');
      rim('service-hub',tire*.64,.25,[side*(w/2-.13),tire,z],metal);
      rim('service-hub-centre',tire*.32,.26,[side*(w/2-.13),tire,z],trim);
    }
    panel('cab-pillar',[.065,roof-hoodY,.09],[x*.96,(roof+hoodY)/2,cabEnd-.08],paint);
    const dz=windshieldTop-windshieldBottom,dy=roof-hoodY-.07;
    panel('cab-pillar',[.068,Math.hypot(dy,dz),.07],[x*.96,hoodY+dy/2,windshieldBottom+dz/2],paint,
      [Math.atan2(dz,dy),0,0]);
    panel('cab-mirror',[.12,.22,.13],[x*.98,hoodY+.175,windshieldBottom+.16],trim);
    panel('service-headlight',[w*.2,.145,.075],[side*w*.35,tire+.34,front+.064],'#fff3c9');
    panel('service-tail-lamp',[.19,.2,.064],[side*w*.4,tire+.30,rear-.046],'#b22d22');
    if(rescue){
      panel('warning-beacon',[w*.33,.125,.27],[side*w*.18,roof+.122,windshieldTop+.28],
        side<0?'#1264d7':'#cf202c');
      panel('rescue-window',[.036,.39,1.52],[x,1.61,cargoZ+.24],glass);
      panel('rescue-rear-window',[.71,.46,.04],[side*w*.22,1.6,rear-.049],glass);
      panel('rescue-rear-stripe',[.865,.21,.04],[side*w*.235,1.1,rear-.05],warning);
      panel('rescue-stripe',[.035,.23,cargoLength],[x,1.10,cargoZ],warning);
      panel('rescue-sill',[.035,.08,cargoLength],[x,.884,cargoZ],'#137a87');
      panel('rescue-door-stripe',[.04,.14,cabEnd-windshieldBottom],[x*.97,1.04,(cabEnd+windshieldBottom)/2],warning);
      for(const z of [cabEnd+.32,cabEnd+.62])
        panel('rescue-chevron',[.035,.37,.116],[x,1.62,z],'#137a87',[.48,0,0]);
    }else{
      panel('tipper-side',[.11,1.06,cargoLength],[x*.98,1.57,cargoZ],paint);
      for(let n=1;n<=5;n++)
        panel('tipper-rib',[.057,.93,.072],[x,1.59,cabEnd+n*cargoLength/6],'#b77a29');
      panel('work-stripe',[.062,.11,cargoLength],[x,1.13,cargoZ],'#efe4c5');
    }
  }
}

function doorDetails(build,item){
  const group=build.assembly(item),[w,h,l]=item.sizeM,{part}=build;
  part(group,'opening-door-panel','box',[w,.51*h,l],[0,-.245*h,0],item.color);
  part(group,'opening-door-window','box',[w*.42,.46*h,l*.92],[0,.24*h,0],'#203946');
  part(group,'opening-door-header','box',[w,.04*h,l],[0,.48*h,0],item.color);
  for(const side of [-1,1]){
    part(group,'opening-door-frame','box',[w,.49*h,l*.045],[0,.255*h,side*l*.4775],item.color);
  }
}

function carDetails(THREE,builder,item) {
  const group=builder.assembly(item),{part}=builder;
  const [width,height,length]=item.sizeM,paint=item.color;
  part(group,'vehicle-underbody','box',[width*.95,.20,length*.93],[0,-height*.34,0],'#242a2b');
  part(group,'painted-body','box',[width,.50,length],[0,-height*.14,0],paint,{metalness:.32,roughness:.36});
  const outline=new THREE.Shape();
  outline.moveTo(-length*.29,-.02);outline.lineTo(-length*.20,.50);
  outline.lineTo(length*.13,.53);outline.lineTo(length*.27,.02);outline.closePath();
  const geometry=new THREE.ExtrudeGeometry(outline,{depth:width*.83,bevelEnabled:true,bevelSegments:2,
    bevelSize:.035,bevelThickness:.035,steps:1});
  geometry.translate(0,0,-width*.415);geometry.rotateY(Math.PI/2);
  const cabin=new THREE.Mesh(geometry,builder.material('#22343a',.25,.15));
  cabin.name='vehicle-glazed-cabin';cabin.position.y=height*.08;cabin.castShadow=true;group.add(cabin);
  part(group,'vehicle-roof','box',[width*.80,.065,length*.34],[0,height*.45,-.08],paint,{metalness:.3,roughness:.32});
  for(const side of [-1,1]) {
    for(const z of [-length*.31,length*.31]) {
      const wheel=part(group,'radial-tire','cylinder',[.33,.33,.22,18],[side*(width/2-.06),-height*.30,z],
        '#1e2020',{rotation:[0,0,Math.PI/2]});
      part(group,'alloy-wheel','cylinder',[.20,.20,.229,12],wheel.position.toArray(),'#7e8586',
        {rotation:[0,0,Math.PI/2],metalness:.85,roughness:.32});
    }
    part(group,'front-headlight','box',[.36,.12,.045],[side*width*.32,-height*.10,-length/2-.025],'#dce3d8',
      {metalness:.3,roughness:.15});
    part(group,'rear-brake-light','box',[.35,.11,.045],[side*width*.32,-height*.10,length/2+.025],'#a82b24',
      {metalness:.17,roughness:.24});
    part(group,'side-mirror','box',[.14,.14,.24],[side*(width/2+.07),height*.17,-length*.14],paint);
  }
  return group;
}

function constructionDetails(THREE,build,item) {
  const group=build.assembly(item),{part}=build;
  for(const side of [-1,1]) {
    part(group,'excavator-track','box',[.48,.52,3.9],[side*.88,-.90,0],'#333936');
    for(let index=0;index<8;index++) part(group,'track-grouser','box',[.50,.56,.055],
      [side*.88,-.90,-1.68+index*.48],'#5b625b',{metalness:.35});
  }
  part(group,'counterweight','box',[2.1,.86,1.65],[0,-.24,.92],item.color,{metalness:.16});
  part(group,'glazed-excavator-cab','box',[1.04,1.48,1.53],[-.46,.41,-.07],'#32484a',{roughness:.20});
  part(group,'cab-roof','box',[1.15,.12,1.64],[-.46,1.20,-.07],item.color);
  part(group,'hydraulic-boom','box',[.39,.43,3.7],[.48,.64,-1.63],item.color,{rotation:[-.54,0,0]});
  part(group,'hydraulic-stick','box',[.30,.35,2.28],[.48,.78,-3.93],item.color,{rotation:[.88,0,0]});
  part(group,'digging-bucket','box',[1.09,.69,.85],[.48,-.32,-4.59],'#625d41',{metalness:.46});
  part(group,'rear-warning-beacon','cylinder',[.11,.11,.15,12],[.58,1.27,.80],'#e4a22f');
  return group;
}

function cyclistDetails(THREE,build,item) {
  const group=build.assembly(item),{part}=build;
  const rubber=build.material('#222824'),metal=build.material('#4b5e61',.45,.4);
  for(const z of [-.58,.58]) {
    const wheel=new THREE.Mesh(new THREE.TorusGeometry(.33,.027,7,24),rubber);
    wheel.name='bicycle-tire';wheel.position.set(0,-.41,z);wheel.rotation.y=Math.PI/2;group.add(wheel);
    const rim=new THREE.Mesh(new THREE.TorusGeometry(.303,.009,5,24),metal);
    rim.position.copy(wheel.position);rim.rotation.copy(wheel.rotation);group.add(rim);
  }
  for(const [z,angle] of [[-.28,-.8],[.28,.8]]) part(group,'bicycle-frame','cylinder',[.022,.022,.90,8],
    [0,-.20,z],'#467b82',{rotation:[angle,0,0],metalness:.5});
  part(group,'bicycle-seat','box',[.21,.065,.27],[0,.11,.18],'#25302b');
  part(group,'rider-jacket','box',[.40,.42,.28],[0,.35,.01],item.color,{rotation:[.30,0,0]});
  part(group,'rider-helmet','sphere',[.12,12,8],[0,.68,-.13],'#cdbb88');
  part(group,'rider-trousers','box',[.29,.33,.39],[0,.01,.13],'#424b57');
  part(group,'handlebar','box',[.50,.035,.035],[0,.18,-.47],'#727c77',{metalness:.6});
  return group;
}

function signBacking(THREE,group,build,{sizeM,sign}) {
  const [width,height,depth]=sizeM;
  if(['speed','height','width'].includes(sign.kind)) {
    const back=build.part(group,'round-aluminium-sign','cylinder',[width/2,width/2,depth,36],
      [0,0,0],'#8b9494',{metalness:.72,roughness:.39,rotation:[Math.PI/2,0,0]});
    return back;
  }
  if(sign.kind==='warning') {
    const shape=new THREE.Shape();
    shape.moveTo(0,height/2);shape.lineTo(width/2,-height/2);shape.lineTo(-width/2,-height/2);shape.closePath();
    const mesh=new THREE.Mesh(new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:false}),build.material('#8b9494',.72,.39));
    mesh.position.z=-depth/2;mesh.name='triangular-aluminium-sign';group.add(mesh);return mesh;
  }
  return build.part(group,'galvanized-sign-back','box',sizeM,[0,0,0],'#8b9494',{metalness:.72,roughness:.39});
}

function personDetails(THREE,builder,item) {
  const group=builder.assembly(item),{part}=builder;
  const height=item.sizeM[1],worker=item.role==='road-worker';
  part(group,'trousers','box',[.29,.51,.22],[0,-height*.22,0],'#303c46');
  for(const side of [-1,1]) {
    part(group,'leg','cylinder',[.068,.077,.62,8],[side*.095,-height*.31,0],'#303c46');
    part(group,'shoe','box',[.13,.10,.26],[side*.095,-height*.47,-.05],'#282b29');
    part(group,'sleeve','cylinder',[.065,.07,.51,8],[side*.22,height*.12,0],item.color,
      {rotation:[0,0,side*.09]});
  }
  part(group,'jacket','box',[.37,.52,.26],[0,height*.14,0],item.color);
  part(group,'head','sphere',[.115,12,10],[0,height*.40,0],'#c3a388');
  if(worker) {
    part(group,'high-visibility-stripe','box',[.385,.055,.275],[0,height*.12,0],'#e4e8bf');
    part(group,'safety-helmet','sphere',[.128,12,8],[0,height*.46,0],'#e8c432');
  }
  return group;
}

function hedgeDetails(THREE,build,item) {
  const group=build.assembly(item),[width,height,depth]=item.sizeM,material=createGroundFoliageMaterial(THREE);
  const core=new THREE.Mesh(new THREE.BoxGeometry(width,height,depth),material);
  core.name='Opaque-clipped-hedge';group.add(core);
  const columns=Math.max(2,Math.ceil(depth/.45)),count=columns*4;
  const radius=Math.min(.12,width/6,height/6,depth/6),margin=radius*1.65;
  const leaves=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),material,count);
  const pose=new THREE.Object3D();
  for(let index=0;index<count;index++) {
    const row=index%4,column=Math.floor(index/4);
    pose.position.set(row<2?(row?1:-1)*(width/2-margin):0,
      row<2?Math.sin(column*2.1)*height*.28:height/2-margin,-depth/2+margin+column*(depth-2*margin)/(columns-1));
    pose.scale.set(radius,radius*1.5,radius);pose.rotation.y=index*.9;pose.updateMatrix();leaves.setMatrixAt(index,pose.matrix);
  }
  leaves.computeBoundingSphere();leaves.name='Clipped-hedge-leaf-clusters';group.add(leaves);return group;
}

function mooseDetails(THREE,build,item) {
  const group=build.assembly(item),{part}=build;
  const ellipsoid=(name,size,position,color)=>{
    const mesh=part(group,name,'sphere',[1,14,10],position,color);mesh.scale.fromArray(size);return mesh;
  };
  ellipsoid('Moose-torso',[.39,.46,.99],[0,-.03,.12],'#655746');
  ellipsoid('Moose-shoulder',[.34,.49,.49],[0,.18,-.45],'#574a3b');
  for(const side of [-1,1]) for(const front of [-1,1]) {
    part(group,'Moose-leg','cylinder',[.058,.044,.86,9],[side*.25,-.64,front*.63],'#5c4e3f');
    part(group,'Moose-hoof','cylinder',[.075,.085,.14,8],[side*.25,-1.055,front*.63],'#2c2c26');
  }
  part(group,'Moose-neck','cylinder',[.22,.26,.75,12],[0,.42,-.70],'#5a4d3d',{rotation:[-.44,0,0]});
  ellipsoid('Moose-head',[.17,.27,.35],[0,.68,-.99],'#74614c');
  ellipsoid('Moose-muzzle',[.20,.16,.21],[0,.54,-1.13],'#4c4539');
  for(const side of [-1,1]) {
    const ear=ellipsoid('Moose-ear',[.115,.055,.20],[side*.24,.89,-.90],'#655642');
    ear.rotation.z=side*.28;
    part(group,'Moose-antler-stem','cylinder',[.025,.034,.35,7],[side*.23,.96,-.91],'#b9ac8d',
      {rotation:[.25,0,-side*.75]});
    for(let index=0;index<3;index++) part(group,'Moose-antler-tine','cylinder',[.012,.021,.18,6],
      [side*(.26+index*.055),1.015,-1.02+index*.09],'#c3b697',{rotation:[-.35,0,-side*.18]});
  }
  part(group,'Moose-tail','cylinder',[.045,.025,.25,8],[0,.04,1.08],'#625441',{rotation:[Math.PI/2,0,0]});
  const bounds=new THREE.Box3().setFromObject(group),size=bounds.getSize(new THREE.Vector3());
  const center=bounds.getCenter(new THREE.Vector3());
  group.scale.set(item.sizeM[0]/size.x,item.sizeM[1]/size.y,item.sizeM[2]/size.z);
  group.position.copy(center.multiply(group.scale).negate());return group;
}

function trainDetails(THREE,build,item) {
  const group=build.assembly(item),{part}=build,[width,height,length]=item.sizeM;
  const locomotive=item.kind==='train',paint=locomotive?'#d9ded7':'#d8ded8';
  part(group,'Rail-vehicle-underframe','box',[width*.87,.42,length*.97],[0,-height*.37,0],'#394347',{metalness:.55});
  part(group,'Rail-vehicle-body','box',[width*.97,height*.72,length*.96],[0,height*.02,0],paint,
    {metalness:.35,roughness:.4});
  part(group,'Rail-vehicle-roof','box',[width*.94,.16,length*.91],[0,height*.40,0],'#a6b2b0',{metalness:.5});
  for(const side of [-1,1]) {
    part(group,'Rail-vehicle-blue-band','box',[.035,height*.13,length*.94],
      [side*width*.49,height*.035,0],'#27658c',{metalness:.25});
    for(const z of [-length*.38,length*.38]) part(group,'Rail-vehicle-door','box',[.039,height*.56,1.05],
      [side*width*.491,-height*.01,z],'#abb7b5',{metalness:.45});
  }
  const windows=locomotive?4:9,windowGeometry=new THREE.BoxGeometry(.045,height*.20,1.12);
  const glazing=new THREE.InstancedMesh(windowGeometry,build.material('#243b43',.32,.17),windows*2);
  const pose=new THREE.Object3D();let index=0;
  for(const side of [-1,1]) for(let column=0;column<windows;column++) {
    pose.position.set(side*width*.49,height*.16,-length*.29+column*length*.58/(windows-1));pose.updateMatrix();
    glazing.setMatrixAt(index++,pose.matrix);
  }
  glazing.computeBoundingSphere();glazing.name='Rail-passenger-glazing';group.add(glazing);
  const wheels=new THREE.InstancedMesh(new THREE.CylinderGeometry(.48,.48,.17,16),build.material('#313b3e',.65,.4),8);
  index=0;
  for(const side of [-1,1]) for(const bogie of [-1,1]) for(const axle of [-1,1]) {
    pose.position.set(side*1.435/2,-height/2+.48,bogie*length*.29+axle*.71);pose.rotation.z=Math.PI/2;pose.updateMatrix();
    wheels.setMatrixAt(index++,pose.matrix);
  }
  wheels.computeBoundingSphere();wheels.name='Rail-bogie-wheelsets';group.add(wheels);
  if(locomotive) {
    part(group,'Locomotive-windscreen','box',[width*.79,height*.23,.045],[0,height*.15,-length*.482],
      '#243b43',{metalness:.3,roughness:.15});
    for(const side of [-1,1]) part(group,'Locomotive-headlight','box',[.32,.18,.055],
      [side*width*.31,-height*.11,-length*.484],'#eadfb9');
    part(group,'Pantograph-insulator','box',[1.1,.15,1.6],[0,height*.44,-length*.08],'#424e50',{metalness:.6});
    for(const side of [-1,1]) part(group,'Pantograph-frame','cylinder',[.025,.025,.36,6],
      [side*.25,height*.45,-length*.08],'#5c6767',{metalness:.7,rotation:[.60,0,side*.3]});
  }
  return group;
}

function batchActorParts(THREE,root) {
  root.updateMatrixWorld(true);
  const groups=new Map();
  root.traverse(mesh=>{
    if(!mesh.isMesh||mesh.isInstancedMesh||!mesh.material?.isMaterial) return;
    if(!groups.has(mesh.material)) groups.set(mesh.material,[]);
    groups.get(mesh.material).push(mesh);
  });
  for(const [material,meshes] of groups) {
    if(meshes.length<3) continue;
    const parts=meshes.map(mesh=>mesh.geometry.clone().applyMatrix4(mesh.matrixWorld));
    const geometry=mergeGeometries(parts,false);for(const part of parts)part.dispose();
    if(!geometry) continue;
    for(const mesh of meshes)mesh.visible=false;
    const mesh=new THREE.Mesh(geometry,material);mesh.name='Batched-actor-parts';mesh.castShadow=mesh.receiveShadow=true;
    root.add(mesh);
  }
}

export function createGroundActorModel({THREE,actor}) {
  const root=new THREE.Group(),build=builder(THREE,root);
  const item={...actor,positionM:[0,0,0],rotationRad:[0,0,0],color:actor.color??'#788e99'};
  root.name='traffic-model:'+actor.id;
  root.userData.dynamicScene=true;
  if(actor.kind==='car') carDetails(THREE,build,item);
  else if(actor.kind==='emergency'||actor.kind==='construction-vehicle') serviceVehicle(THREE,build,item);
  else if(actor.kind==='door') doorDetails(build,item);
  else if(actor.kind==='pedestrian') personDetails(THREE,build,item);
  else if(actor.kind==='child') {
    const model=personDetails(THREE,build,{...item,sizeM:[actor.sizeM[0],1.76,actor.sizeM[2]]});
    model.scale.setScalar(actor.sizeM[1]/1.76);
  } else if(actor.kind==='cyclist') cyclistDetails(THREE,build,item);
  else if(actor.kind==='moose') mooseDetails(THREE,build,item);
  else if(actor.kind==='hedge') hedgeDetails(THREE,build,item);
  else if(actor.kind==='train'||actor.kind==='train-carriage') trainDetails(THREE,build,item);
  else if(actor.kind==='wall') {
    const group=build.assembly(item),[width,height,depth]=actor.sizeM;
    build.part(group,'Opaque-building-corner','box',actor.sizeM,[0,0,0],'#a6aa9c');
    build.part(group,'Building-corner-coping','box',[width,height*.06,depth],[0,height*.47,0],'#7f887e');
  } else if(actor.kind==='truck'||actor.kind==='van') {
    const group=build.assembly(item),[width,height,length]=actor.sizeM,{part}=build;
    part(group,'truck-box-body','box',[width,height*.78,length*.72],[0,height*.07,length*.12],item.color,
      {metalness:.1,roughness:.76});
    part(group,'truck-cab','box',[width*.95,height*.65,length*.25],[0,-height*.02,-length*.37],
      '#c0c8c5',{metalness:.2,roughness:.4});
    part(group,'truck-windscreen','box',[width*.83,height*.22,.035],[0,height*.17,-length*.497],
      '#2d444c',{metalness:.2,roughness:.18});
    for(const side of [-1,1]) for(const z of [-length*.34,length*.21,length*.34]) {
      part(group,'truck-tire','cylinder',[height*.14,height*.14,.29,16],
        [side*(width/2-.12),-height*.36,z],'#272b29',{rotation:[0,0,Math.PI/2]});
    }
  } else return null;
  batchActorParts(THREE,root);
  return root;
}

export function decorateGroundFurniture({THREE,root,meshes,preset}) {
  const build=builder(THREE,root),{part,assembly}=build;
  const lights=[],signals=[],maps=new Map(),signMaterials=new Map();
  for(const item of preset.objects) {
    const mesh=meshes.get(item.id);
    if(!mesh||!item.role) continue;
    if(item.role==='traffic-sign') {
      mesh.visible=false;
      const group=assembly(item),[width,height,depth]=item.sizeM;
      signBacking(THREE,group,build,item);
      const key=JSON.stringify(item.sign);
      if(!maps.has(key)) maps.set(key,signMap(THREE,item.sign));
      if(!signMaterials.has(key)) signMaterials.set(key,new THREE.MeshStandardMaterial({map:maps.get(key),
        alphaTest:.1,roughness:.73,side:THREE.FrontSide}));
      const material=signMaterials.get(key);
      const face=new THREE.Mesh(new THREE.PlaneGeometry(width,height),material);
      face.name='Chinese-traffic-sign';face.position.z=depth/2+.003;group.add(face);
    } else if(item.role==='parked-car') {
      mesh.visible=false;carDetails(THREE,build,item);
    } else if(item.role==='pedestrian'||item.role==='road-worker') {
      mesh.visible=false;personDetails(THREE,build,item);
    } else if(item.role==='cyclist') {
      mesh.visible=false;cyclistDetails(THREE,build,item);
    } else if(item.role==='construction-machine') {
      mesh.visible=false;constructionDetails(THREE,build,item);
    } else if(item.role==='traffic-signal') {
      const group=assembly(item);
      part(group,'signal-arm','box',[5.8,.15,.17],[-2.8,2.95,0],'#687477',{metalness:.7});
      part(group,'signal-housing','box',[.41,1.18,.28],[-4.9,2.34,0],'#20282a');
      const lenses=[];
      for(const [index,color] of ['#e12f25','#e4a72b','#38b56a'].entries()) {
        const lens=part(group,'signal-lens-'+index,'cylinder',[.135,.135,.035,16],[-4.9,2.69-index*.35,.16],color,
          {rotation:[Math.PI/2,0,0],roughness:.22});
        lens.material=lens.material.clone();lens.material.emissive.set(color);lenses.push(lens);
        part(group,'signal-sunhood','box',[.34,.07,.29],[-4.9,2.86-index*.35,.25],'#20282a');
      }
      signals.push({lenses,group:item.signalGroup});
    } else if(item.role==='street-lamp') {
      const group=assembly(item),height=item.fixtureHeightM;
      part(group,'lamp-arm','box',[1.8,.10,.13],[-.85,height/2-.34,0],'#7e8586',{metalness:.7});
      part(group,'LED-housing','box',[.82,.12,.35],[-1.6,height/2-.36,0],'#444e52',{metalness:.6});
      const lens=part(group,'LED-diffuser','box',[.71,.018,.27],[-1.6,height/2-.429,0],'#e5e5ce');
      lens.material.emissive.set('#ffe5ad');
      lights.push({lens});
    } else if(item.role==='construction-cone'||item.role==='practice-cone') {
      mesh.material.color.set('#dc692b');mesh.material.roughness=.88;
      const group=assembly(item);
      part(group,'cone-rubber-base','box',[.48,.055,.48],[0,-item.heightM/2+.025,0],'#363c39');
      for(const y of [-.10,.10]) {
        const radius=item.radiusM*(.5-y/item.heightM);
        part(group,'cone-reflective-band','cylinder',[radius-.025,radius+.025,.085,14],[0,y,0],'#e8e9de');
      }
    } else if(item.role==='construction-barrier') {
      const group=assembly(item);mesh.visible=false;
      part(group,'roadworks-panel','box',[2.9,.70,.13],[0,.10,0],'#eee8d5');
      for(let index=0;index<7;index++) part(group,'red-reflector','box',[.24,.67,.15],[-1.26+index*.42,.10,.02],
        '#bd4032',{rotation:[0,0,-.25]});
      for(const side of [-1,1]) part(group,'barrier-foot','box',[.22,.20,.55],[side*1.13,-.45,0],'#626b68');
    } else if(item.role==='tunnel-lamp') {
      mesh.material.color.set('#dce8df');mesh.material.emissive.set('#cadacb');mesh.material.emissiveIntensity=1.3;
    } else if(item.role==='charging-pedestal') {
      const group=assembly(item);
      part(group,'charger-screen','box',[.40,.51,.03],[0,.35,.265],'#1c3339');
      part(group,'charger-green-side','box',[.11,1.95,.515],[.26,0,0],'#5a9c71');
      const cable=new THREE.Mesh(new THREE.TorusGeometry(.30,.019,6,22,Math.PI*1.6),build.material('#252d2c'));
      cable.name='charging-cable';cable.position.set(-.34,-.18,.06);group.add(cable);
    } else if(item.role==='building') {
      const group=assembly(item),[width,height,depth]=item.sizeM;
      const geometry=new THREE.BoxGeometry(1.4,1.7,.08),material=build.material('#36535b',.35,.22);
      const floors=Math.floor((height-1.6)/3),columns=Math.floor((width-2.0)/2.7),pose=new THREE.Object3D();
      const windows=new THREE.InstancedMesh(geometry,material,floors*columns*2);
      windows.name='Reflective-building-window-bays';windows.receiveShadow=true;
      let index=0;
      for(const side of [-1,1]) for(let floor=0;floor<floors;floor++) for(let column=0;column<columns;column++) {
        pose.position.set((column-(columns-1)/2)*2.7,-height/2+2.4+floor*3,side*(depth/2+.044));
        pose.updateMatrix();windows.setMatrixAt(index++,pose.matrix);
      }
      windows.computeBoundingSphere();group.add(windows);
      part(group,'building-roof-coping','box',[width+.30,.22,depth+.30],[0,height/2+.11,0],'#848a80');
      part(group,'shop-front-canopy','box',[width*.75,.18,1.6],[0,-height/2+3.05,depth/2+.65],'#596b64');
    } else if(item.role==='toll-booth') {
      const group=assembly(item);
      part(group,'booth-canopy','box',[3.3,.20,3.3],[0,item.sizeM[1]/2+.10,0],'#718b89',{metalness:.4});
      for(const side of [-1,1]) part(group,'toll-glazing','box',[.04,1.20,1.7],[side*1.02,.35,0],
        '#284249',{metalness:.3,roughness:.16});
    } else if(item.role==='rail-barrier') {
      const group=assembly(item);
      part(group,'raised-rail-crossing-arm','box',[.12,5.5,.11],[0,2.55,0],'#e1ded1',
        {rotation:[0,0,-.10]});
      for(let index=0;index<7;index++) part(group,'rail-red-reflector','box',[.13,.29,.12],
        [.05+index*.072,.40+index*.72,.01],'#bd4937',{rotation:[0,0,-.10]});
    }
  }
  return {
    update({timeS=0,parameters}) {
      const night=parameters.lightingLux<1000;
      for(const {lens} of lights) lens.material.emissiveIntensity=night?1.7:.08;
      for(const {lenses,group} of signals) {
        const phase=(Math.floor(timeS)%60+(group?30:0))%60;
        const active=phase<25?2:phase<29?1:0;
        lenses.forEach((lens,index)=>lens.material.emissiveIntensity=index===active?2.1:.035);
      }
    },
    dispose(){for(const map of maps.values())map.dispose();},
  };
}
