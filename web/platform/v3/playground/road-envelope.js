const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);

// Plant dimensions in device metres, projected at course scale. Use the
// full visible tyre, including steering and camber. The 12 mm crown used
// for rolling contacts alone would understate the width at the cones.
const vector=(p,n)=>Array.isArray(p)&&p.length===n&&p.every(Number.isFinite);
export function footprint(pos,yaw,wheels,scale){
  if(!Array.isArray(wheels)||wheels.length!==4)return null;
  const tyreRadius=.05461*scale,tyreHalfWidth=.05334*scale/2;
  const c=Math.cos(yaw),s=Math.sin(yaw);
  const boxes=[
    {pos,yaw,halfWidth:.099*scale,front:.081*scale,rear:.173*scale},
    {pos,yaw,halfWidth:.05*scale,front:.204*scale,rear:0},
  ];
  for(const [id,right,front] of [['wheel-rf',1,1],['wheel-lf',-1,1],['wheel-lr',-1,-1],['wheel-rr',1,-1]]){
    const wheel=wheels.find(w=>w?.id===id);
    if(!vector(wheel?.positionM,3)||!vector(wheel.rotation,4)||Math.abs(Math.hypot(...wheel.rotation)-1)>.01)return null;
    // A stale or unscaled set of wheel poses cannot establish clearances.
    // Allow suspension travel about the hub locations in the V6 plant.
    const dx=(wheel.positionM[0]-pos[0])/scale,dz=(wheel.positionM[2]-pos[2])/scale;
    if(Math.hypot(c*dx-s*dz-right*.101477,-s*dx-c*dz-front*.101477)>.05)return null;
    // The local X axle is independent of wheel spin.
    const [x,y,z,w]=wheel.rotation;
    const ax=1-2*(y*y+z*z),ay=2*(x*y+z*w),az=2*(x*z-y*w);
    const halfWidth=tyreHalfWidth*Math.hypot(ax,az)+tyreRadius*Math.abs(ay);
    boxes.push({pos:wheel.positionM.slice(),yaw:Math.atan2(-az,ax),halfWidth,front:tyreRadius,rear:tyreRadius});
  }
  return boxes;
}

export function footprintCorners({pos,yaw,halfWidth,front,rear}){
  const c=Math.cos(yaw),s=Math.sin(yaw),corners=[];
  for(const side of [-halfWidth,halfWidth])for(const along of [-rear,front]){
    corners.push([pos[0]+c*side-s*along,0,pos[2]-s*side-c*along]);
  }
  return corners;
}

// Interpolated poses can reject contact but can never satisfy a gate.
export function sweepFootprint(previous,boxes,visit){
  for(const [index,box] of boxes.entries()){
    const last=previous?.[index]??box;
    const turn=wrap(box.yaw-last.yaw);
    const travel=distance(box.pos,last.pos)+Math.abs(turn)*Math.hypot(box.halfWidth,Math.max(box.front,box.rear));
    if(travel>12)return 'discontinuous';
    const steps=Math.max(1,Math.ceil(travel/.05));
    for(let i=1;i<=steps;i++){
      const t=i/steps;
      visit(i===steps?box:{...box,pos:last.pos.map((v,j)=>v+(box.pos[j]-v)*t),
        yaw:last.yaw+turn*t,halfWidth:Math.max(last.halfWidth,box.halfWidth)});
    }
  }
}
