// The overview is an observer pose, not an extra road or a vehicle spawn.
// Look across the route so that the direction of travel reads left to right.
const framing={
  // Elevation, rotation about Y, clear margin around the lane in metres.
  'straight-lane':[63,-18,8],
  'lead-braking':[48,-12,9],
  'pedestrian-crosswalk':[67,-22,10],
  'grade-control':[33,14,7],
  'bridge-deck':[46,12,12],
  'tunnel-entry':[38,20,18],
  's-bend':[61,0,13],
  'double-lane-change':[56,-4,9],
  hairpin:[58,0,11],
};

export function roadOverview(route,fovDeg=46){
  const {pathM,gates,id}=route;
  const [elevation,angle,margin]=framing[id],start=pathM[0],end=pathM.at(-1);
  const targetM=start.map((_,axis)=>{
    const values=pathM.map(p=>p[axis]);
    return (Math.min(...values)+Math.max(...values))/2;
  });
  const pitch=elevation*Math.PI/180,yaw=Math.atan2(end[2]-start[2],end[0]-start[0])+angle*Math.PI/180;
  const c=Math.cos(yaw),s=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
  const back=[-s*cp,sp,c*cp];
  let halfWidth=0,halfHeight=0,depth=0;
  for(const point of pathM){
    const x=point[0]-targetM[0],y=point[1]-targetM[1],z=point[2]-targetM[2];
    const across=-x*s+z*c;
    halfWidth=Math.max(halfWidth,Math.abs(x*c+z*s));
    halfHeight=Math.max(halfHeight,Math.abs(y*cp-across*sp));
    depth=Math.max(depth,y*sp+across*cp);
  }
  // Use the observer lens chosen by the user. Keep the area around each
  // narrow lane readable and leave room above the markers. fitCourseView
  // increases distance for narrow panes and changes no hand-edited pose.
  const tangent=Math.tan(Math.min(76,fovDeg)*Math.PI/360);
  const height=(halfHeight+margin)*1.17;
  const distance=depth+height/tangent;
  return {
    eyeM:targetM.map((v,i)=>v+back[i]*distance),targetM,
    fitAspect:(halfWidth+margin)/height,
    markers:[{id:'start',positionM:[...start]},...gates.map(g=>({id:g.id,positionM:route.at(g.stationM)}))],
  };
}

// Keep the whole road network in view, including the nearest two corners.
// Use the home lens, not the zoom chosen by the user afterwards. A tall
// viewport looks along the longer dimension to stay inside the flight limits.
export function groundObserverHome(bounds,aspect,fovDeg=46){
  const {minM,maxM}=bounds;
  const portrait=aspect<.98,across=portrait?2:0,along=portrait?0:2;
  const width=(maxM[across]-minM[across])/2,depth=(maxM[along]-minM[along])/2;
  const lens=Math.tan(fovDeg*Math.PI/360)*.9;
  const angle=portrait?50:Math.min(76,Math.max(46,108-30*aspect));
  const up=Math.sin(angle*Math.PI/180),back=Math.cos(angle*Math.PI/180);
  const targetM=[(minM[0]+maxM[0])/2,0,(minM[2]+maxM[2])/2];
  // Centre the projected ground plane, compensating for perspective.
  targetM[along]+=depth*back*lens/up;
  let distance=0;
  for(const y of [minM[1],maxM[1]])for(const z of [minM[along],maxM[along]]){
    const dz=z-targetM[along];
    const extent=Math.max(width/Math.max(.1,aspect),Math.abs(y*back-dz*up));
    distance=Math.max(distance,y*up+dz*back+extent/lens);
  }
  // A nearly collapsed panel must still have an orbit and a valid flight pose.
  distance=Math.min(distance,4999/up,(4999-targetM[along])/back);
  const eyeM=[...targetM];
  eyeM[1]=distance*up;
  eyeM[along]+=distance*back;
  return {eyeM,targetM};
}

// Only an elevated observer gets distance relief. Keep the actual scene fog
// for road-level inspection, low-visibility tests and all sensor images.
export function groundFogFactor(cameraRole,clarity,altitudeM,visibilityM){
  if(cameraRole!=='observer'||!clarity||!(altitudeM>300)||!(visibilityM>400))return 1;
  const height=Math.min(1,(altitudeM-300)/1200),clear=Math.min(1,(visibilityM-400)/800);
  return 1-.8*height*clear;
}
