// Metres, Y up. Optical panes use the same thin, solid boxes for contact and
// geometric ranging; the optical renderer adds only their front appearance.
const box=(id,sizeM,positionM,color,extra={})=>({id,shape:'box',sizeM,positionM,color,solid:true,...extra});
const palette={frame:'#596a68',floor:'#a5aaa1',glass:'#edf8f5',mirror:'#e9edeb',red:'#a74938',blue:'#3d7394',wood:'#957955'};

export function createAirOpticalCourse() {
  const objects=[],zones=[],routes=[],openings=[];
  const add=(...items)=>objects.push(...items);
  const at=(center,offset)=>center.map((value,axis)=>value+offset[axis]);
  function pane(id,roomId,widthM,heightM,positionM,optical,rotationRad=[0,0,0],extra={}) {
    const thicknessM=optical==='glass'?.024:.045;
    add(box(id,[widthM,heightM,thicknessM],positionM,palette[optical],{
      rotationRad,role:'optical-pane',optical,
      optics:{roomId,widthM,heightM,thicknessM,normalLocal:[0,0,1],ior:1.5,roughness:optical==='glass'?.018:.035},...extra,
    }));
    // Frame members are separate proxies: a glass pane cannot be mistaken for
    // an open portal merely because its surround has a range return.
    for(const side of [-1,1]) {
      const c=Math.cos(rotationRad[1]),s=Math.sin(rotationRad[1]);
      add(box(id+'-jamb-'+side,[.055,heightM+.12,.065],
        at(positionM,[side*(widthM+.055)/2*c,0,-side*(widthM+.055)/2*s]),palette.frame,{rotationRad,role:'optical-frame'}));
      // These rooms use vertical panes; floor/ceiling mirrors are added below.
      add(box(id+'-rail-'+side,[widthM+.12,.055,.065],at(positionM,[0,side*(heightM+.055)/2,0]),
        palette.frame,{rotationRad,role:'optical-frame'}));
    }
  }
  function doorway(id,roomId,center,widthM,heightM,optical) {
    const openingWidthM=5,openingHeightM=6,sideWidth=(widthM-openingWidthM)/2;
    for(const sign of [-1,1])pane(id+'-side-'+sign,roomId,sideWidth,heightM,
      at(center,[sign*(openingWidthM+sideWidth)/2,0,0]),optical);
    pane(id+'-lintel',roomId,openingWidthM,heightM-openingHeightM,
      at(center,[0,openingHeightM/2,0]),optical);
    // Every entrance really is empty, not a transparent collision sheet.
    openings.push({id,centerM:at(center,[0,-(heightM-openingHeightM)/2,0]),
      widthM:openingWidthM,heightM:openingHeightM,axis:'z'});
  }
  function furnishings(prefix,center) {
    // Unequal heights, off-centre placement and ordinary colour cues make
    // reflected/refracted copies observable without labelling the answer.
    add(box(prefix+'-workbench',[2.6,.18,1.3],at(center,[-7.4,1.15,-5.8]),palette.wood,{role:'optical-prop'}));
    for(const dx of [-1,1])for(const dz of [-1,1])add(box(prefix+'-workbench-leg-'+dx+'-'+dz,[.08,1.1,.08],
      at(center,[-7.4+dx*1.1,.55,-5.8+dz*.5]),palette.frame,{role:'optical-prop'}));
    add(box(prefix+'-red-crate',[1.15,1.6,1.15],at(center,[-9.6,.8,-5.8]),palette.red,{role:'optical-prop'}),
      box(prefix+'-blue-crate',[1.8,.9,1],at(center,[8,.45,5.5]),palette.blue,{role:'optical-prop'}));
    for(const sign of [-1,1])add(box(prefix+'-shelf-post-'+sign,[.08,4.4,.16],
      at(center,[-8.2+sign*1.25,2.2,3.4]),palette.frame,{role:'optical-prop'}));
    for(let level=0;level<4;level++)add(box(prefix+'-shelf-'+level,[2.7,.07,1],
      at(center,[-8.2,.7+level*1.1,3.4]),palette.wood,{role:'optical-prop'}));
    add(box(prefix+'-shelf-toolbox',[.8,.55,.6],at(center,[-8.7,3.245,3.4]),palette.blue,{role:'optical-prop'}),
      box(prefix+'-shelf-tall-case',[.5,1.45,.6],at(center,[-7.7,4.76,3.4]),palette.red,{role:'optical-prop'}));
    for(let index=0;index<7;index++)add(box(prefix+'-floor-inlay-'+index,[.16,.012,1.7],
      at(center,[-5.5+index*.36,.018,6]),index%2?'#eee9d6':'#2e403e',{solid:false,role:'optical-inlay'}));
  }
  function room(id,name,center,kind) {
    const first=objects.length,width=26,depth=34,height=14;
    // Room centre is specified in X/Z; its floor is at 0 m.
    add(box(id+'-subfloor',[width+.4,.24,depth+.4],at(center,[0,-.12,0]),palette.floor,{role:'optical-floor'}));
    if(kind==='mirror') {
      add(box(id+'-floor-mirror',[width-1,depth-1,.045],at(center,[0,.023,0]),palette.mirror,{
        rotationRad:[-Math.PI/2,0,0],role:'optical-pane',optical:'mirror',
        optics:{roomId:id,widthM:width-1,heightM:depth-1,thicknessM:.045,normalLocal:[0,0,1],roughness:.045},
      }));
    }
    for(const side of [-1,1]) {
      const optical=kind==='mixed'?(side<0?'mirror':'glass'):kind;
      pane(id+'-sidewall-'+side,id,depth,height,at(center,[side*width/2,height/2,0]),optical,[0,-side*Math.PI/2,0]);
    }
    // Clear roof admits the editable scene light. The opaque structure never
    // conceals the inside from a nearby observer at the door.
    add(box(id+'-roof-glass',[width,depth,.024],at(center,[0,height+.02,0]),palette.glass,{
      rotationRad:[Math.PI/2,0,0],role:'optical-pane',optical:'glass',
      optics:{roomId:id,widthM:width,heightM:depth,thicknessM:.024,normalLocal:[0,0,1],ior:1.5,roughness:.022},
    }));
    const frontStart=objects.length;
    doorway(id+'-front',id,at(center,[0,height/2,depth/2]),width,height,kind==='mirror'?'mirror':'glass');
    for(const item of objects.slice(frontStart))item.rotationRad=[0,Math.PI,0];
    // Back panes face into the room, keeping the reflecting side on the inside.
    doorway(id+'-rear',id,at(center,[0,height/2,-depth/2]),width,height,kind==='glass'?'glass':'mirror');
    furnishings(id,center);
    if(kind==='glass') {
      for(let index=0;index<4;index++) {
        const side=index%2?-1:1,z=10-index*6.5;
        pane(id+'-interior-'+index,id,8,8,at(center,[side*7,4.1,z]),'glass',[0,side*.18,0]);
      }
    } else if(kind==='mixed') {
      pane(id+'-glass-partition',id,8,8,at(center,[-7.5,4.1,-1]),'glass',[0,.24,0]);
      pane(id+'-angled-mirror',id,7.5,8,at(center,[7.5,4.1,-5]),'mirror',[0,-.30,0]);
      pane(id+'-second-glass',id,6,7,at(center,[7.5,3.6,7]),'glass',[0,-.16,0]);
    }
    const routeId=id+'-through';
    routes.push({id:routeId,zoneId:id,closed:false,pointsM:[at(center,[0,3,depth/2+5]),at(center,[0,3,9]),
      at(center,[0,3,0]),at(center,[0,3,-9]),at(center,[0,3,-depth/2-5])]});
    zones.push({id,name,positionM:at(center,[0,4,0]),
      spawn:{positionM:at(center,[0,3,depth/2+5]),headingDeg:0},
      objectIds:objects.slice(first).map(item=>item.id),
      inspectionTargets:[{id:id+'-red-crate',positionM:at(center,[-9.6,.8,-5.8]),label:'WORKBENCH'}],
      view:{eyeM:at(center,[1,4,depth/2+1.5]),targetM:at(center,[-2,4,-9])},
      opticalRoom:{kind,widthM:width,depthM:depth,heightM:height,routeId},
    });
  }
  room('air-transparent-room',['多层透明玻璃房','Layered transparent-glass room'],[-18,0,-151],'glass');
  room('air-mirror-room',['多面镜室与重复反射','Facing-mirror room'],[15,0,-151],'mirror');
  room('air-glass-gallery',['玻璃与镜面混合回廊','Mixed glass and mirror gallery'],[48,0,-151],'mixed');
  return {objects,zones,routes,openings,
    features:[['可进入的透明玻璃房、多面镜室与混合回廊；真实平面反射和有限次反射，薄玻璃折射',
      'Enterable glass, facing-mirror and mixed rooms; scene-local planar reflections with bounded bounces and thin-glass refraction']],
  };
}
