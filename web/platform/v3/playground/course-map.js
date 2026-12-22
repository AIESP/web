import {circleCourse,coursePoint} from './circle-course.js';

// The presets are shared, static objects. Keep references to their polylines,
// not the scene's contact meshes or a copy of every point for every card.
const courses=new WeakMap();
function bounds(points) {
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for(const [x,,z] of points){
    left=Math.min(left,x);right=Math.max(right,x);
    top=Math.min(top,z);bottom=Math.max(bottom,z);
  }
  return {left,top,right,bottom};
}

function geometry(preset) {
  if(courses.has(preset))return courses.get(preset);
  const lines=[];
  function add(kind,{id,pointsM,closed,zoneId,zoneIds}) {
    lines.push({kind,id,pointsM,closed,zoneId,zoneIds,...bounds(pointsM)});
  }
  for(const road of preset.roads??[])add('road',road);
  for(const rail of preset.railways??[])add('railway',rail);
  for(const route of preset.routes??[])add('route',route);
  // The training lines on the pad and in the lane-change corridor are
  // separate from the centre lines of the roads serving them.
  if(preset.id==='ground'&&preset.zones.some(zone=>zone.id===circleCourse.zoneId)){
    add('route',{id:circleCourse.id,zoneId:circleCourse.zoneId,closed:true,
      pointsM:Array.from({length:64},(_,i)=>coursePoint(i*Math.PI/32))});
  }
  for(const [zoneId,fixture] of Object.entries(preset.testFixtures??{})){
    if(fixture.pathM)add('route',{id:fixture.routeId??zoneId,zoneId,pointsM:fixture.pathM});
  }
  const course={lines,features:footprints(preset),views:new Map()};
  courses.set(preset,course);
  return course;
}

// Selected static contact volumes seen from above, independent of altitude.
// Keep thin fixtures separate so the UI can outline them at thumbnail scale.
const featureRoles=new Map(Object.entries({
  terrain:['rock-face','reef-cliff','reef-shelf','reef-cave-rock'],
  vegetation:['vegetation-crown','hedge','kelp-stem'],
  structure:['yard-surface','optical-floor','bridge-deck','brick-wall','wall','quay','timber-deck',
    'breakwater','channel-wall','current-channel-wall','tunnel-wall','wreck-hull','tower-concrete'],
  fixture:['landing-pad','exhaust-stack','race-gate','mesh-wire','steel-member','optical-pane','optical-panel',
    'bridge-pile-cap','fishing-net','net-anchor','pipeline','pipeline-cradle','pipeline-valve','depth-gate','wreck-deck'],
}).flatMap(([kind,roles])=>roles.map(role=>[role,kind])));

// The cave has thousands of half-metre slices at different heights. Union
// overlapping X intervals in each Z row once, without filling gaps.
function mergeRow(rows,z,box) {
  const row=rows.get(z)??[];
  for(let i=row.length-1;i>=0;i--){
    const part=row[i];
    if(box.left>part.right||box.right<part.left)continue;
    box.left=Math.min(box.left,part.left);box.right=Math.max(box.right,part.right);
    row.splice(i,1);
  }
  row.push(box);
  rows.set(z,row);
}

function featureKind(item) {
  if(item.motion||item.floating||item.solid===false)return;
  const {role,zoneId,sizeM}=item;
  // Keep major members and omit the common campus floor and repeating
  // interiors. The upper and lower beams of a gate project to one line.
  if(role==='yard-surface'&&!zoneId)return;
  if(role==='brick-wall'&&item.interior)return;
  if(role==='steel-member'&&!(zoneId==='air-steel-yard'&&sizeM?.[0]>1))return;
  if(role==='tower-concrete'&&!item.id.includes('-shell-'))return;
  if(role==='kelp-stem'&&item.vegetation==='eelgrass')return;
  if((role==='race-gate'||role==='mesh-wire'||role==='depth-gate')&&sizeM[0]<.5)return;
  return featureRoles.get(role);
}

function footprints(preset) {
  const shapes=[];
  if(preset.id!=='water'&&preset.id!=='air')return shapes;
  const caveRows=new Map();
  for(const item of preset.objects??[]){
    const kind=featureKind(item);
    if(!kind)continue;
    const {role,positionM,sizeM,radiusM,rotationRad=[]}=item;
    const [x,,z]=positionM;
    if(item.shape==='cylinder'&&!rotationRad.some(Boolean)){
      shapes.push({kind,left:x-radiusM,right:x+radiusM,top:z-radiusM,bottom:z+radiusM,radiusM});
      continue;
    }
    // Pipeline runs are cylinders lying along X. The other selected shapes
    // are boxes with XYZ Euler angles and zero pitch.
    const [pitch=0,yaw=0,roll=0]=rotationRad;
    if(pitch||!sizeM&&role!=='pipeline')continue;
    const w=sizeM?sizeM[0]*Math.abs(Math.cos(roll))+sizeM[1]*Math.abs(Math.sin(roll)):item.heightM;
    const h=sizeM?sizeM[2]:radiusM*2;
    if(!yaw){
      const box={kind,left:x-w/2,right:x+w/2,top:z-h/2,bottom:z+h/2};
      if(role==='reef-cave-rock')mergeRow(caveRows,z,box);
      else shapes.push(box);
    }else{
      const c=Math.cos(yaw),s=Math.sin(yaw);
      const points=[[w,h],[-w,h],[-w,-h],[w,-h]].map(([u,v])=>[x+(c*u+s*v)/2,0,z+(c*v-s*u)/2]);
      shapes.push({kind,points,...bounds(points)});
    }
  }
  // Coalesce adjacent rows only where both edges coincide.
  const strips=new Map();
  for(const z of [...caveRows.keys()].sort((a,b)=>a-b))for(const box of caveRows.get(z)){
    const key=box.left+','+box.right,prior=strips.get(key);
    if(prior&&prior.bottom>=box.top)prior.bottom=Math.max(prior.bottom,box.bottom);
    else {shapes.push(box);strips.set(key,box);}
  }
  for(const {kind,boundsM,clearRadiusM} of preset.interiors??[]){
    if(kind!=='chimney-bore')continue;
    const box=bounds([boundsM.minM,boundsM.maxM]);
    shapes.push({...box,kind:'structure',radiusM:(box.right-box.left)/2,clearRadiusM});
  }
  return shapes;
}

const round=value=>Math.round(value*10)/10;
function featurePaths(shapes,project,scale,width,height) {
  if(!shapes.length)return Object.freeze([]);
  const layers={terrain:new Set(),vegetation:new Set(),structure:new Set(),fixture:new Set()};
  for(const {kind,left,right,top,bottom,points,radiusM,clearRadiusM} of shapes){
    const [x,y]=project([left,0,top]),[u,v]=project([right,0,bottom]);
    if(x>=width||y>=height||u<=0||v<=0)continue;
    let d;
    if(radiusM){
      const cx=round((x+u)/2),cy=round((y+v)/2);
      // The smaller path winds the opposite way to leave the shaft open.
      const circle=(radius,sweep)=>{
        const r=round(radius*scale);
        if(r<.2)return 'M'+cx+','+cy+'h0';
        const arc='a'+r+','+r+' 0 1 '+sweep+' ';
        return 'M'+round(cx-r)+','+cy+arc+(r*2)+',0'+arc+(-r*2)+',0Z';
      };
      d=circle(radiusM,1)+(clearRadiusM?circle(clearRadiusM,0):'');
    }else if(points){
      d='M'+points.map(point=>project(point).map(round).join(',')).join('L')+'Z';
    }else{
      const a=round(Math.max(0,x)),b=round(Math.max(0,y));
      d='M'+a+','+b+'H'+round(Math.min(width,u))+'V'+round(Math.min(height,v))+'H'+a+'Z';
    }
    layers[kind].add(d);
  }
  return Object.freeze(Object.entries(layers).filter(([,parts])=>parts.size)
    .map(([kind,parts])=>Object.freeze({kind,d:[...parts].join('')})));
}

function localBounds(zone,start,lines,venue) {
  const points=[zone.positionM,start];
  // In underwater and indoor areas the camera can aim at an opening some
  // distance beyond the nominal zone centre.
  if(zone.view?.targetM)points.push(zone.view.targetM);
  // An approach road can extend across the entire venue. Fit the start, area
  // and authored exercise routes, then clip the surrounding road network.
  for(const line of lines)if(line.kind==='route'&&line.zoneId===zone.id)points.push(...line.pointsM);
  const {left,right,top,bottom}=bounds(points);
  const hasRoute=lines.some(line=>line.kind==='route'&&line.zoneId===zone.id);
  const minimum=venue==='water'?10:zone.roadIds&&!hasRoute?16:1.5;
  const margin=Math.max(minimum,Math.max(right-left,bottom-top)*.22);
  return {left:left-margin,right:right+margin,top:top-margin,bottom:bottom+margin};
}

// Simplify each continuous visible run independently, with a 0.35 px tolerance
// before rounding. Joining runs would draw a fictitious road across the map.
function svgRun(points) {
  const xy=([x,y])=>round(x)+','+round(y);
  let d='M'+xy(points[0]);
  function append(first,last) {
    const [x,y]=points[first],dx=points[last][0]-x,dy=points[last][1]-y;
    const length2=dx*dx+dy*dy;
    let worst=.35**2,split=-1;
    for(let i=first+1;i<last;i++){
      const u=points[i][0]-x,v=points[i][1]-y;
      const t=length2?Math.max(0,Math.min(1,(u*dx+v*dy)/length2)):0;
      const error=(u-t*dx)**2+(v-t*dy)**2;
      if(error>worst){worst=error;split=i;}
    }
    if(split<0)d+='L'+xy(points[last]);
    else {append(first,split);append(split,last);}
  }
  append(0,points.length-1);
  return d;
}

function pathData(line,project,width,height) {
  const {pointsM,closed}=line;
  const count=pointsM.length+(closed?1:0);
  let d='',run=[],a=project(pointsM[0]);
  for(let i=1;i<count;i++){
    const b=project(pointsM[i%pointsM.length]);
    let enter=0,exit=1;
    for(let axis=0;axis<2;axis++){
      const limit=axis===0?width:height,delta=b[axis]-a[axis];
      if(!delta){
        if(a[axis]<0||a[axis]>limit)exit=-1;
      }else{
        const start=-a[axis]/delta,end=(limit-a[axis])/delta;
        enter=Math.max(enter,Math.min(start,end));
        exit=Math.min(exit,Math.max(start,end));
      }
    }
    if(enter<=exit){
      const at=t=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
      if(!run.length)run.push(enter===0?a:at(enter));
      run.push(exit===1?b:at(exit));
    }
    if(exit<1&&run.length){d+=svgRun(run);run=[];}
    a=b;
  }
  return run.length?d+svgRun(run):d;
}

// Positions are in course metres, +X right and -Z up. Height is intentionally
// omitted. Pass the resolved scenario's spawn for a reverse approach.
export function courseMap(preset,{zoneId=null,width=520,height=330,padding=24,spawn}={}) {
  const zone=zoneId===null?null:preset.zones.find(item=>item.id===zoneId);
  if(zoneId!==null&&!zone)throw new RangeError('Unknown course area.');
  if(![width,height,padding].every(Number.isFinite)||padding<0||Math.min(width,height)<=padding*2)
    throw new RangeError('The course map needs a positive drawing area.');
  const {lines,features,views}=geometry(preset);
  const start=zone&&(spawn?.positionM??zone.spawn?.positionM??zone.positionM);
  const key=JSON.stringify([zoneId,width,height,padding,start?.[0],start?.[2]]);
  if(views.has(key))return views.get(key);
  const {left,right,top,bottom}=zone?localBounds(zone,start,lines,preset.id):bounds([preset.bounds.minM,preset.bounds.maxM]);
  const scalePxPerM=Math.min((width-2*padding)/(right-left),(height-2*padding)/(bottom-top));
  const cx=(left+right)/2,cz=(top+bottom)/2;
  const project=([x,,z])=>[width/2+(x-cx)*scalePxPerM,height/2+(z-cz)*scalePxPerM];
  const zones=[],paths=[];
  for(const item of preset.zones){
    const [x,y]=project(item.positionM);
    if(x>=0&&x<=width&&y>=0&&y<=height)zones.push(Object.freeze({id:item.id,x,y}));
  }
  const halfW=width/(2*scalePxPerM),halfH=height/(2*scalePxPerM);
  for(const line of lines){
    if(line.right<cx-halfW||line.left>cx+halfW||line.bottom<cz-halfH||line.top>cz+halfH)continue;
    const d=pathData(line,project,width,height);
    const active=!!zone&&!!(zone.roadIds?.includes(line.id)||line.zoneId===zoneId||line.zoneIds?.includes(zoneId));
    if(d)paths.push(Object.freeze({id:line.id,kind:line.kind,d,active}));
  }
  const result=Object.freeze({width,height,scalePxPerM,project,zones:Object.freeze(zones),paths:Object.freeze(paths),
    features:featurePaths(features,project,scalePxPerM,width,height)});
  // One preset's full map and all its thumbnails fit, even with reverse starts.
  if(views.size>=40)views.delete(views.keys().next().value);
  views.set(key,result);
  return result;
}
