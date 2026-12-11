// Habitat geometry uses the same metre-based primitive volumes as contacts
// and geometric sensors. The renderer may dress these volumes, not close the
// empty spaces between them. In particular a cave is not one solid boulder.
const box=(id,sizeM,positionM,role,extra={})=>({id,shape:'box',sizeM,positionM,role,
  solid:true,color:'#758579',...extra});
const cylinder=(id,radiusM,heightM,positionM,role,extra={})=>({id,shape:'cylinder',radiusM,heightM,
  positionM,role,solid:true,color:'#7c8a80',...extra});
const TAU=Math.PI*2;

function random(seed) {
  return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
}

export function createMarineHabitats({bedHeight}) {
  const objects=[],zones=[],routes=[],openings=[];
  const add=(...items)=>objects.push(...items);
  // Several overlapping rounded shoulders replace the old single rectangular
  // shelf. Smaller scanned rocks break the shoreline into real submerged and
  // emergent crests. Every raised part also exists in the contact geometry.
  const shoulders=[[-133,-67,18,-4.4,-1.8],[-121,-67,14,-4.4,-1.35],[-137,-77,13,-5.2,-.8],
    [-127,-82,10,-5.2,-1.6],[-139,-57,11,-4.1,-2.0]];
  for(const [i,[x,z,radius,,top]]of shoulders.entries()) {
    const bottom=bedHeight(z-radius)-.7;
    add(cylinder('shoal-rounded-shoulder-'+i,radius,top-bottom,[x,(top+bottom)/2,z],
      'reef-shelf',{terrain:'shoal',color:'#aaa58d'}));
  }
  const rng=random(351914);
  for(let i=0;i<70;i++) {
    const shoulder=shoulders[i%shoulders.length],angle=rng()*TAU;
    const radial=shoulder[2]*(.35+rng()*.65),x=shoulder[0]+Math.cos(angle)*radial,z=shoulder[1]+Math.sin(angle)*radial;
    const width=1.8+rng()*3.1,depth=1.8+rng()*3.4,height=.8+rng()*2.4;
    const top=i%11===0?.55+rng()*.3:shoulder[4]+.3+rng()*.9;
    add(box('shoal-crest-'+i,[width,height,depth],[x,top-height/2,z],'reef',{
      rock:true,terrain:'shoal',exposure:top>.35?'emergent':'submerged',color:'#8b927d',
      rotationRad:[.05*(rng()-.5),rng()*TAU,.06*(rng()-.5)]}));
  }

  // A slightly meandering natural rock passage follows the sloping bed. Its
  // roof is an arch of separate stones; the two portals and the starboard
  // escape opening contain no hidden collision cap.
  const caveX=z=>115+1.4*Math.sin((z+112)/46*Math.PI);
  const caveY=z=>bedHeight(z)+3.5;
  const segmentLength=4.6;
  for(let i=0;i<10;i++) {
    const z=-114.3-i*segmentLength,x=caveX(z),base=bedHeight(z);
    const pitch=-Math.atan2(bedHeight(z+2.3)-bedHeight(z-2.3),segmentLength);
    add(box('reef-cave-floor-'+i,[10.6,.7,segmentLength+.08],[x,base-.05,z],'reef-cave-floor',{
      rotationRad:[pitch,0,0],color:'#a39e83'}));
    for(const side of [-1,1]) {
      if(side===1&&(i===4||i===5))continue;
      add(box('reef-cave-wall-'+side+'-'+i,[3.2,4.3,segmentLength+.55],
        [x+side*5.5,base+1.2,z],'reef-cliff',{rock:true,habitat:'reef-cavern',
          rotationRad:[pitch,0,0],color:i%2?'#747d6c':'#7f8674'}));
    }
    for(let j=0;j<=10;j++) {
      if((i===4||i===5)&&j<2)continue;
      const angle=j*Math.PI/10,radius=5.1+(i%3)*.12;
      add(box('reef-cave-arch-'+i+'-'+j,[1.91,1.7+(j%3)*.12,segmentLength+.5],
        [x+Math.cos(angle)*radius,base+2.8+Math.sin(angle)*radius,z],'reef-cave-arch',{
          rock:true,habitat:'reef-cavern',rotationRad:[pitch,0,angle-Math.PI/2],
          color:i%2?'#8b8d78':'#788471'}));
    }
    // Broken rock shoulders ground the outer arch rather than leaving a neat
    // concrete-looking tube standing on a featureless plane.
    for(const side of [-1,1]) {
      if(side===1&&(i===4||i===5))continue;
      add(box('reef-cave-talus-'+side+'-'+i,[3.8,2.8,5.1],[x+side*8,base+.8,z],
        'reef',{rock:true,habitat:'reef-cavern',rotationRad:[.04,side*.23,.02],color:'#7d8674'}));
    }
  }
  const cavePoints=Array.from({length:25},(_,i)=>{
    const z=-108-i*2.2;return[caveX(z),caveY(z),z];
  });
  routes.push({id:'reef-cavern-through',zoneId:'reef-cavern',pointsM:cavePoints,closed:false},
    {id:'reef-cavern-side-exit',zoneId:'reef-cavern',pointsM:[
      [caveX(-135),caveY(-135),-135],[122,caveY(-135),-135],[130,caveY(-135),-135]],closed:false});
  for(const [id,z]of [['north',-112],['south',-158]])openings.push({
    id:'reef-cave-portal-'+id,zoneId:'reef-cavern',centerM:[caveX(z),bedHeight(z)+3.0,z],
    widthM:5.4,heightM:5.0,axis:'z'});
  openings.push({id:'reef-cave-side-portal',zoneId:'reef-cavern',centerM:[122,bedHeight(-135)+2.2,-135],
    widthM:7.5,heightM:3.0,axis:'x'});
  zones.push({id:'reef-cavern',name:['海底礁石洞与侧向出口','Reef cavern and side opening'],
    positionM:[caveX(-135),caveY(-135),-135],
    spawn:{positionM:[caveX(-106),caveY(-106),-106],headingDeg:0},
    view:{eyeM:[caveX(-109),caveY(-109),-109],targetM:[caveX(-121),caveY(-121),-121]},
    clearanceM:{width:5.4,height:5.0},routeIds:['reef-cavern-through','reef-cavern-side-exit']});

  // Abandoned concrete water tower: open supports, hollow tank, a broken wall
  // sector and a ruptured central floor. The chamber can really be entered
  // from the side or through the floor; there is no cylinder filling it.
  const tower=[-55,-100],towerBed=bedHeight(tower[1]),tankBottom=-4.5,tankTop=1.3;
  for(const [i,dx,dz]of [[0,-5,-5],[1,5,-5],[2,-5,5],[3,5,5]]) {
    const height=tankBottom-towerBed;
    add(cylinder('submerged-tower-pillar-'+i,.65,height,[tower[0]+dx,towerBed+height/2,tower[1]+dz],
      'tower-concrete',{habitat:'submerged-tower'}));
    add(box('submerged-tower-foot-'+i,[2.8,.7,2.8],[tower[0]+dx,towerBed+.05,tower[1]+dz],
      'tower-concrete',{habitat:'submerged-tower'}));
  }
  const count=48;
  for(let i=0;i<count;i++) {
    const angle=i*TAU/count,s=Math.sin(angle),c=Math.cos(angle),rotationRad=[0,Math.PI/2-angle,0];
    const doorway=Math.abs(Math.atan2(Math.sin(angle-Math.PI/2),Math.cos(angle-Math.PI/2)))<.24;
    if(!doorway)add(box('submerged-tower-shell-'+i,[1.14,tankTop-tankBottom,1.05],
      [tower[0]+c*8.05,(tankTop+tankBottom)/2,tower[1]+s*8.05],'tower-concrete',{
        habitat:'submerged-tower',rotationRad}));
    add(box('submerged-tower-floor-'+i,[.8,.35,6.1],
      [tower[0]+c*5.2,tankBottom-.175,tower[1]+s*5.2],'tower-concrete',{
        habitat:'submerged-tower',rotationRad}));
    if(!doorway&&i%3!==0)add(box('submerged-tower-roof-'+i,[1.18,.24,3.8],
      [tower[0]+c*6.4,tankTop+.12,tower[1]+s*6.4],'tower-concrete',{
        habitat:'submerged-tower',rotationRad}));
    add(box('submerged-tower-rim-'+i,[1.22,.16,.18],
      [tower[0]+c*8.7,tankTop+.35,tower[1]+s*8.7],'tower-steel',{
        habitat:'submerged-tower',rotationRad,color:'#6a7a6a'}));
  }
  add(cylinder('submerged-tower-riser',.24,10.8,[tower[0]-3.3,-3.0,tower[1]-3.3],
    'tower-pipe',{habitat:'submerged-tower',color:'#6c7964'}));
  for(let i=0;i<12;i++)add(box('submerged-tower-ladder-'+i,[.8,.045,.08],
    [tower[0]+7.35,-4.05+i*.43,tower[1]],'tower-steel',{habitat:'submerged-tower'}));
  routes.push({id:'submerged-tower-enter',zoneId:'submerged-tower',closed:false,
    pointsM:[[-55,-1.4,-86],[-55,-1.4,-95],[-55,-1.4,-100]]},
    {id:'submerged-tower-floor-hatch',zoneId:'submerged-tower',closed:false,
      pointsM:[[-55,towerBed+1.1,-100],[-55,-5.1,-100],[-55,-1.4,-100]]});
  openings.push({id:'submerged-tower-doorway',zoneId:'submerged-tower',centerM:[-55,-1.4,-91.95],
    widthM:2.4,heightM:5.4,axis:'z'},
    {id:'submerged-tower-floor-hatch',zoneId:'submerged-tower',centerM:[-55,-4.5,-100],
      widthM:2.8,heightM:2.8,diameterM:4.2,axis:'y'});
  zones.push({id:'submerged-tower',name:['沉水塔支柱、破口与内腔','Submerged tower, supports and chamber'],
    positionM:[-55,-1.4,-100],spawn:{positionM:[-55,-1.4,-85],headingDeg:0},
    view:{eyeM:[-55,-1.4,-86],targetM:[-55,-1.4,-98]},
    clearanceM:{doorWidth:2.4,doorHeight:5.4,floorHatchWidth:2.8},
    routeIds:['submerged-tower-enter','submerged-tower-floor-hatch']});

  // Two spatially separated deterministic schools. Every fish has its own
  // kinematic solid body: images, contacts and geometric scans use this exact
  // sampled pose. These are not reactive animal or fluid-dynamics models.
  for(const school of [
    {id:'reef-school',centerM:[114,-5.2,-104],count:32,radiusM:4.4,periodS:32,species:'reef'},
    {id:'pelagic-school',centerM:[148,-9.2,-176],count:18,radiusM:6.7,periodS:39,species:'pelagic'},
  ])for(let i=0;i<school.count;i++) {
    const layer=i%3,phase=i*school.periodS/school.count,radius=school.radiusM+(layer-1)*.55;
    const angle=TAU*phase/school.periodS,length=school.species==='reef'?.65+(i%5)*.13:1.1+(i%4)*.23;
    const height=length*.28,width=length*.20,centerM=[school.centerM[0],school.centerM[1]+(layer-1)*.45,school.centerM[2]];
    add(box(school.id+'-fish-'+i,[width,height,length],
      [centerM[0]+Math.cos(angle)*radius,centerM[1],centerM[2]+Math.sin(angle)*radius],'fish',{
        color:school.species==='reef'?['#d7bb6f','#7aabab','#b3b39b'][i%3]:'#a5b9b2',
        fish:{lengthM:length,heightM:height,widthM:width,species:school.species,schoolId:school.id,phase:i*.7},
        collisionModel:'fish-envelope',motion:{kind:'orbit',centerM,radiusM:radius,
          periodS:school.periodS,phaseS:phase,plane:'xz',faceMotion:true}}));
  }
  zones.push({id:'fish-school',name:['可碰撞鱼群与动态避障','Collidable fish schools and avoidance'],
    positionM:[114,-5.2,-104],spawn:{positionM:[114,-5.2,-92],headingDeg:0},
    view:{eyeM:[114,-5.2,-92],targetM:[114,-5.2,-104]},
    movingObjectIds:objects.filter(item=>item.fish).map(item=>item.id)});

  // Short eelgrass beds differ from the tall kelp forest. Individual blades
  // and stems remain shared moving/static contact proxies, not a billboard.
  for(const [patch,[cx,cz]]of [[-150,-106],[-132,-109],[129,-114],[94,-137]].entries())for(let i=0;i<36;i++) {
    const x=cx+(i%6-2.5)*.55+(rng()-.5)*.24,z=cz+(Math.floor(i/6)-2.5)*.58+(rng()-.5)*.2;
    const base=bedHeight(z),height=.65+rng()*.7,id='eelgrass-'+patch+'-'+i;
    add(cylinder(id+'-stem',.018,height,[x,base+height/2,z],'kelp-stem',{
      vegetation:'eelgrass',color:'#5e7546'}));
    add(box(id+'-frond',[.42,height,.42],[x,base+height/2,z],'kelp-frond',{
      vegetation:'eelgrass',color:i%3?'#5d7d4e':'#81915c',rotationRad:[.08,rng()*TAU,.11],
      motion:{kind:'oscillate',axis:[1,0,.4],amplitudeM:.045,periodS:4.5+i%4,phaseS:i*.17}}));
  }
  return {objects,zones,routes,openings};
}
