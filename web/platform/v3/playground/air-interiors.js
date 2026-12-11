// All dimensions are metres. These shells use the same separated members for
// camera rendering, propeller contacts and geometric sensors; no solid box
// occupies an apparently open doorway, floor void or chimney bore.
const concrete='#9b9e92',brick='#987d68',steel='#697773',roof='#677d7a';
const box=(id,sizeM,positionM,color=concrete,extra={})=>
  ({id,shape:'box',sizeM,positionM,color,solid:true,role:'concrete',interior:true,...extra});

function ring(objects,id,centerM,radiusM,heightM,thicknessM,{segments=64,color=brick,role='brick-stack',skip}={}) {
  for(let i=0;i<segments;i++) {
    const angle=i*Math.PI*2/segments;
    if(skip?.(angle))continue;
    objects.push(box(id+'-'+i,[2*(radiusM+thicknessM/2)*Math.tan(Math.PI/segments)+.006,heightM,thicknessM],
      [centerM[0]+radiusM*Math.sin(angle),centerM[1],centerM[2]+radiusM*Math.cos(angle)],color,
      {role,rotationRad:[0,angle,0],structureId:id.split('-wall')[0]}));
  }
}

export function createHollowChimney({id,positionM,heightM,radiusM=3.2}) {
  const objects=[],[x,,z]=positionM,thicknessM=.36,entryHeightM=5.8;
  ring(objects,id+'-wall-lower',[x,entryHeightM/2,z],radiusM,entryHeightM,thicknessM,
    {skip:angle=>Math.cos(angle)>.70});
  ring(objects,id+'-wall-upper',[x,(heightM+entryHeightM)/2,z],radiusM,heightM-entryHeightM,thicknessM);
  for(let level=7;level<heightM;level+=8)ring(objects,id+'-collar-'+level,[x,level,z],radiusM+.23,.14,.11,
    {segments:48,color:steel,role:'steel-member'});
  ring(objects,id+'-rim',[x,heightM-.02,z],radiusM+.07,.36,.58,{color:concrete,role:'concrete'});
  // The side opening has a structural lintel, not a cylinder cap. The entire
  // bore stays clear above the entry and at the rim.
  objects.push(box(id+'-entry-lintel',[4.7,.30,.40],[x,entryHeightM-.15,z+radiusM*.72],concrete,
    {role:'concrete',structureId:id}));
  return {objects,openings:[
    {id:id+'-side-entry',centerM:[x,2.9,z+radiusM],widthM:4.2,heightM:5.2,axis:'z'},
    {id:id+'-top-opening',centerM:[x,heightM,z],widthM:5.7,heightM:5.7,axis:'y',shape:'circle',diameterM:5.96},
  ],interior:{id,kind:'chimney-bore',boundsM:{minM:[x-radiusM,0,z-radiusM],maxM:[x+radiusM,heightM,z+radiusM]},
    clearRadiusM:radiusM-.22,view:{eyeM:[x,8,z+.9],targetM:[x,heightM+2,z-.2]}},
  route:{id:id+'-through-bore',pointsM:[[x,2.9,z+8],[x,2.9,z],[x,heightM+3,z]]}};
}

function floorRing(objects,id,[x,y,z],widthM,depthM,voidWidthM,voidDepthM,extra={}) {
  const side=(widthM-voidWidthM)/2,end=(depthM-voidDepthM)/2;
  for(const s of [-1,1]) {
    objects.push(box(id+'-side-'+s,[side,.28,depthM],[x+s*(voidWidthM+side)/2,y,z],concrete,extra));
    objects.push(box(id+'-end-'+s,[voidWidthM,.28,end],[x,y,z+s*(voidDepthM+end)/2],concrete,extra));
  }
}

function safetyRail(objects,id,a,b,y,heightM=1) {
  const alongX=Math.abs(b[0]-a[0])>Math.abs(b[1]-a[1]),length=Math.hypot(b[0]-a[0],b[1]-a[1]);
  const mid=[(a[0]+b[0])/2,y+heightM,(a[1]+b[1])/2];
  objects.push(box(id+'-top',alongX?[length,.055,.055]:[.055,.055,length],mid,steel,{role:'steel-member'}));
  const count=Math.ceil(length/2.8);
  for(let i=0;i<=count;i++)objects.push(box(id+'-post-'+i,[.055,heightM,.055],
    [a[0]+(b[0]-a[0])*i/count,y+heightM/2,a[1]+(b[1]-a[1])*i/count],steel,{role:'steel-member'}));
}

export function createAbandonedBuilding({id,positionM,heightM}) {
  const objects=[],openings=[],[x,,z]=positionM,levels=[];
  objects.push(box(id+'-ground-slab',[20,.28,16],[x,.14,z],concrete,{role:'yard-surface'}));
  for(let floor=0;floor<heightM-.5;floor+=5)levels.push(floor);
  for(const floor of levels) {
    const top=Math.min(heightM,floor+5),height=top-floor;
    if(floor>0)floorRing(objects,id+'-floor-'+floor,[x,floor,z],20,16,6,8,{role:'concrete'});
    for(const sx of [-1,1])for(const dz of [-8,-3,3,8])objects.push(box(id+'-column-'+floor+'-'+sx+'-'+dz,
      [.38,height,.38],[x+sx*9.8,floor+height/2,z+dz],concrete,{role:'concrete'}));
    for(const sz of [-1,1]) {
      for(const dx of [-9.8,-5,5,9.8])objects.push(box(id+'-facade-pier-'+floor+'-'+sz+'-'+dx,
        [.42,height,.30],[x+dx,floor+height/2,z+sz*7.9],brick,{role:'brick-wall'}));
      objects.push(box(id+'-lintel-'+floor+'-'+sz,[20,.55,.32],[x,top-.275,z+sz*7.9],concrete));
      if(floor>0)objects.push(box(id+'-spandrel-'+floor+'-'+sz,[20,.80,.30],
        [x,floor+.40,z+sz*7.9],brick,{role:'brick-wall'}));
      const openingBottom=floor+(floor>0?.8:.28),openingTop=top-.55;
      openings.push({id:id+'-facade-opening-'+floor+'-'+sz,centerM:[x,(openingBottom+openingTop)/2,z+sz*7.9],
        widthM:9.5,heightM:openingTop-openingBottom,axis:'z'});
    }
    for(const sx of [-1,1]) {
      objects.push(box(id+'-side-lintel-'+floor+'-'+sx,[.30,.55,16],
        [x+sx*9.9,top-.275,z],concrete));
      if(floor>0)objects.push(box(id+'-side-spandrel-'+floor+'-'+sx,[.30,.80,16],
        [x+sx*9.9,floor+.40,z],brick,{role:'brick-wall'}));
    }
    // Exposed rooms on either side keep the central 6 x 8 m floor void open.
    if(floor<heightM-3)for(const sx of [-1,1]) {
      objects.push(box(id+'-partition-'+floor+'-'+sx,[3.6,2.3,.16],[x+sx*6.7,floor+1.3,z-2.7],brick,
        {role:'brick-wall'}));
      if(floor>0) {
        safetyRail(objects,id+'-atrium-rail-'+floor+'-'+sx,[x+sx*3,z-4],[x+sx*3,z+4],floor+.14);
        // Broken handrails leave a visible service opening at the end.
        safetyRail(objects,id+'-atrium-end-rail-'+floor+'-'+sx,[x-3,z+sx*4],[x+1,z+sx*4],floor+.14);
      }
    }
    if(floor===0)for(let p=0;p<4;p++)objects.push(box(id+'-rubble-'+p,[.7+p*.12,.22,.55],
      [x-8+p*.5,.39,z-5.5],concrete,{role:'rubble',rotationRad:[0,p*.63,0]}));
  }
  floorRing(objects,id+'-roof',[x,heightM,z],20.5,16.5,6,8,{role:'roof'});
  for(const s of [-1,1])objects.push(box(id+'-parapet-'+s,[20.5,.65,.28],
    [x,heightM+.45,z+s*8.1],concrete));
  openings.push({id:id+'-roof-void',centerM:[x,heightM,z],widthM:6,heightM:8,axis:'y'});
  return {objects,openings,interior:{id,kind:'abandoned-building',floorHeightsM:levels,
    clearShaftM:[6,8],boundsM:{minM:[x-10,0,z-8],maxM:[x+10,heightM,z+8]},
    view:{eyeM:[x,7.5,z+2.4],targetM:[x,9,z-6]}},
  route:{id:id+'-interior-ascent',pointsM:[[x,2.5,z+12],[x,2.5,z],[x,heightM+1,z],
    [x,heightM+1,z+3],[x,heightM+4,z+3],[x,heightM+4,z]]}};
}

export function createMallInterior({id,positionM}) {
  const objects=[],openings=[],[x,,z]=positionM;
  objects.push(box(id+'-foundation',[52,.32,54],[x,.16,z],concrete,{role:'yard-surface'}));
  // Three occupied floors surround a long atrium, with genuine voids between
  // levels and a skylight opening above. Shops and passages remain accessible.
  for(let floor=0;floor<3;floor++) {
    const y=floor*6;
    if(floor>0)floorRing(objects,id+'-floor-'+floor,[x,y,z],52,54,14,28,{role:'concrete'});
    for(const sx of [-1,1]) {
      const sideX=x+sx*25.8;
      for(let bay=0;bay<7;bay++) {
        const bayZ=z-23+bay*7.6;
        objects.push(box(id+'-exterior-pier-'+floor+'-'+sx+'-'+bay,[.45,5.8,.45],
          [sideX,y+3,bayZ],concrete));
      }
      objects.push(box(id+'-side-spandrel-'+floor+'-'+sx,[.28,.75,54],[sideX,y+.55,z],brick,{role:'brick-wall'}),
        box(id+'-side-lintel-'+floor+'-'+sx,[.35,.70,54],[sideX,y+5.65,z],concrete));
      for(let shop=0;shop<5;shop++) {
        const shopZ=z-20+shop*10;
        objects.push(box(id+'-shop-back-'+floor+'-'+sx+'-'+shop,[.18,4.7,9.6],
          [x+sx*23.8,y+2.55,shopZ],brick,{role:'brick-wall'}),
          box(id+'-shop-divider-'+floor+'-'+sx+'-'+shop,[10,4.7,.18],
          [x+sx*18.7,y+2.55,shopZ-4.9],brick,{role:'brick-wall'}),
          box(id+'-shop-header-'+floor+'-'+sx+'-'+shop,[.25,.75,9.6],
          [x+sx*13.8,y+4.8,shopZ],floor%2?'#7b9286':'#b79b77',{role:'concrete'}),
          box(id+'-shop-display-'+floor+'-'+sx+'-'+shop,[2,1.5,1.6],
          [x+sx*21,y+.95,shopZ+2.3],shop%2?'#9b8570':'#77908c',{role:'cargo-rack'}));
        openings.push({id:id+'-shop-door-'+floor+'-'+sx+'-'+shop,centerM:[x+sx*13.8,y+2.5,shopZ],
          widthM:7,heightM:4,axis:'x'});
      }
      if(floor>0) {
        safetyRail(objects,id+'-gallery-rail-'+floor+'-'+sx,[x+sx*7,z-14],[x+sx*7,z+14],y+.15,1.1);
        safetyRail(objects,id+'-gallery-end-'+floor+'-'+sx,[x-7,z+sx*14],[x+7,z+sx*14],y+.15,1.1);
      }
    }
    for(const sz of [-1,1]) {
      // A broad central entrance lines up with the atrium on every floor.
      for(const sx of [-1,1])objects.push(box(id+'-end-wall-'+floor+'-'+sz+'-'+sx,[18,5.7,.35],
        [x+sx*17,y+3,z+sz*26.8],brick,{role:'brick-wall'}));
      objects.push(box(id+'-entrance-lintel-'+floor+'-'+sz,[16,.7,.45],[x,y+5.65,z+sz*26.8],concrete));
      openings.push({id:id+'-entrance-'+floor+'-'+sz,centerM:[x,y+2.8,z+sz*26.8],widthM:16,heightM:5,axis:'z'});
    }
    // Offset bridges connect the galleries while keeping the central vertical
    // inspection shaft free. Their rails are real collision members.
    if(floor>0) {
      const bridgeZ=z+(floor===1?-8:8);
      objects.push(box(id+'-atrium-bridge-'+floor,[14,.22,3.2],[x,y,bridgeZ],concrete));
      for(const side of [-1,1])safetyRail(objects,id+'-bridge-rail-'+floor+'-'+side,
        [x-7,bridgeZ+side*1.6],[x+7,bridgeZ+side*1.6],y+.14,1.1);
    }
  }
  floorRing(objects,id+'-roof',[x,18,z],52,54,14,28,{role:'roof'});
  for(const sx of [-1,1])for(const sz of [-1,1])objects.push(box(id+'-atrium-column-'+sx+'-'+sz,[.55,18,.55],
    [x+sx*10,9,z+sz*18],concrete));
  // Long internal stairs connect the gallery levels without occupying the
  // drone's atrium flight corridor. Distinct treads are physical surfaces.
  for(let flight=0;flight<2;flight++)for(let step=0;step<24;step++)objects.push(box(id+'-stair-'+flight+'-'+step,
    [3,.25,.45],[x+10.5,flight*6+(step+.5)*.25,z-10.3+step*.42],concrete));
  openings.push({id:id+'-skylight',centerM:[x,18,z],widthM:14,heightM:28,axis:'y'});
  return {objects,openings,interior:{id,kind:'mall-atrium',floorHeightsM:[0,6,12],clearShaftM:[14,28],
    boundsM:{minM:[x-26,0,z-27],maxM:[x+26,18,z+27]},
    view:{eyeM:[x+3,4.5,z+11],targetM:[x-3,9,z-10]}},routes:[
    {id:id+'-ground-traverse',pointsM:[[x,3,z+35],[x,3,z-35]]},
    {id:id+'-atrium-ascent',pointsM:[[x,3,z+35],[x,3,z],[x,22,z]]},
    {id:id+'-first-gallery',pointsM:[[x,8.5,z+35],[x,8.5,z+19],[x-11.5,8.5,z+19],[x-11.5,8.5,z-19],[x,8.5,z-19],[x,8.5,z-35]]},
  ]};
}
