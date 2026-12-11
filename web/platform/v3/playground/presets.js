// A playground has its own metre-based, Y-up coordinate system. Course
// geometry is shared by the renderer and the supported physics adapters.
import {normalizeLights} from './lighting.js';
import {normalizeSensors} from './sensors.js';
const deg = Math.PI / 180;
const box = (id,sizeM,positionM,color,options={})=>({id,shape:'box',sizeM,positionM,color,solid:true,...options});
const cylinder = (id,radiusM,heightM,positionM,color,options={})=>({
  id,shape:'cylinder',radiusM,heightM,positionM,color,solid:true,...options,
});
const rock = (id,sizeM,positionM,color)=>box(id,sizeM,positionM,color,{rotationRad:[.08,.3,-.11],rock:true});
const paint = (id,sizeM,positionM,color,rotationRad)=>box(id,sizeM,positionM,color,{solid:false,rotationRad});

function strip(id,a,b,width,color) {
  const dx=b[0]-a[0], dz=b[1]-a[1];
  return paint(id,[width,.002,Math.hypot(dx,dz)],[a[0]+dx/2,.003,a[1]+dz/2],color,[0,Math.atan2(dx,dz),0]);
}

function groundCourse() {
  const course = [box('test-pad',[7,.16,11],[0,-.08,-3.4],'#3d474c',{friction:.9})];
  const slalom = [[0,.6],[0,-.2],[.37,-.9],[.44,-1.6],[-.30,-2.26],[-.42,-2.85],[0,-3.5],[0,-4.5]];
  for (let i=1;i<slalom.length;i++) {
    course.push(strip('s-curve-'+i,slalom[i-1],slalom[i],.035,'#f1db81'));
    const [x,z]=slalom[i];
    course.push(cylinder('slalom-cone-'+i,.055,.10,[x+(i%2?.30:-.30),.05,z],'#ec6e30',{cone:true}));
  }
  for (const [index,slope] of [8,16,24].entries()) {
    const angle=slope*deg, x=1.02+index*.83, length=1.35;
    course.push(box('grade-'+slope,[.70,.10,length],[x,Math.sin(angle)*length/2-Math.cos(angle)*.05,-1.33],
      ['#8fa7a4','#89a4a2','#709190'][index],{rotationRad:[angle,0,0],friction:.92}));
    const y=length*Math.sin(angle);
    course.push(box('grade-deck-'+slope,[.70,y,.51],[x,y/2,-2.195],'#6d8587'));
  }
  const testLane = [[-2.4,.55],[-2.4,-.9],[-1.55,-1.85],[-1.55,-3],[-2.4,-3.9],[-2.4,-5.75]];
  for (const side of [-1,1]) {
    const edge = testLane.map(([x,z])=>[x+side*.29,z]);
    for(let i=1;i<edge.length;i++) course.push(strip('lane-change-'+side+'-'+i,edge[i-1],edge[i],.025,'#e9ece6'));
    edge.forEach(([x,z],index)=>course.push(cylinder('lane-cone-'+side+'-'+index,.048,.10,[x,.05,z],
      '#fa9c37',{cone:true})));
  }
  course.push(box('roller-bed',[1,.07,.73],[1.95,.035,-4.2],'#445c67'));
  for (let i=0;i<4;i++) {
    course.push(cylinder('roller-'+i,.07,.82,[1.95,.09,-4.46+i*.17],'#9ba8ab',
      {rotationRad:[0,0,Math.PI/2],friction:.52,roller:true}));
  }
  for (const x of [-3.05,3.05]) course.push(strip('road-edge-'+x,[x,1.4],[x,-8.4],.034,'#a5b7b6'));
  for(let i=0;i<13;i++) {
    const z=1.1-i*.71;
    course.push(strip('guide-line-'+i,[.67,z],[.67,z-.34],.025,'#d2e2db'));
  }
  for(let i=0;i<8;i++) course.push(paint('crosswalk-'+i,[.055,.002,.27],[-.42+i*.12,.004,-5.05],'#f0efe1'));
  course.push(paint('starting-box',[.66,.002,.04],[0,.004,.42],'#f4f1db'));
  return course;
}

function airCourse() {
  const course = [box('factory-yard',[8,.16,11],[0,-.08,-3.7],'#6e7774')];
  for (const [i,[x,y,z]] of [[0,.58,-1.2],[.53,.92,-2.73],[-.7,1.28,-4.25],[.26,1.48,-6.4]].entries()) {
    const width=.9, height=.74, color=i%2?'#f2b554':'#21bca9';
    for(const side of [-1,1]) {
      course.push(box('race-gate-'+i+'-post-'+side,[.06,height,.065],[x+side*width/2,y,z],color));
      course.push(box('race-gate-'+i+'-beam-'+side,[width+.06,.055,.065],[x,y+side*height/2,z],color));
    }
    course.push(paint('gate-mark-'+i,[.92,.002,.04],[x,.003,z],color));
  }
  for (const [i,x] of [-2.9,2.65].entries()) {
    const h=2.60+i*.63;
    course.push(box('factory-wing-'+i,[1.18,1.7,3.9],[x,.85,-4.28],'#83877b'));
    course.push(box('factory-roof-'+i,[1.30,.11,4.0],[x,1.72,-4.28],'#676d64'));
    course.push(cylinder('brick-chimney-'+i,.22,h,[x,h/2,-5.55+i*.58],'#8e6959'));
    course.push(cylinder('chimney-cap-'+i,.26,.11,[x,h,-5.55+i*.58],'#b3aa96'));
    for(let k=0;k<4;k++) {
      const z=-2.71-k*.9;
      course.push(paint('factory-window-'+i+'-'+k,[.012,.51,.40],[x+(i?-.596:.596),1.09,z],'#3d4c4d'));
    }
  }
  for (let i=0;i<4;i++) {
    const x=-.91+(i%2)*1.50, z=-5.05-Math.floor(i/2)*.75;
    course.push(box('optical-panel-'+i,[.46,.85,.018],[x,1.25,z],
      i%2?'#b6c9d9':'#a6dded',{optical:i%2?'mirror':'glass'}));
    for (const side of [-1,1]) {
      course.push(box('pane-frame-'+i+'-'+side,[.03,.90,.035],[x+side*.23,1.25,z],'#536971'));
    }
  }
  for(let i=0;i<36;i++){
    const x=-1.61+(i%9)*.067, z=-.50-Math.floor(i/9)*.14, height=.22+(i%7)*.043;
    course.push(cylinder('reed-'+i,.009,height,[x,height/2,z],'#afa15f',{solid:false,rotationRad:[.07,0,-.12]}));
  }
  return course;
}

function waterCourse() {
  const course = [
    box('harbor-floor',[7,.18,3.7],[0,-.31,.35],'#6e9d90'),
    box('basin-floor',[7,.18,7.1],[0,-2.14,-4.95],'#33565e'),
    box('shore-bank',[7,.45,.65],[0,.12,2.03],'#728e7c'),
    box('reef-shelf',[1.85,.26,2.8],[-2.10,-.46,-2.68],'#63877d'),
    box('pier',[.38,.19,1.75],[1.38,.40,.57],'#887d6c'),
    box('pier-support-1',[.14,.64,.14],[1.38,.07,.01],'#66766c'),
    box('pier-support-2',[.14,.64,.14],[1.38,.07,1.18],'#66766c'),
    rock('reef-crest',[.61,.42,.40],[-.89,-.10,-.44],'#8ba88e'),
    rock('shallow-reef',[.55,.33,.51],[-1.17,-.13,.26],'#93b193'),
    rock('submerged-reef',[.98,.98,1.08],[.85,-1.18,-3.31],'#526d67'),
    rock('reef-cluster',[.64,.72,.58],[1.7,-1.05,-3.68],'#507775'),
    rock('trench-wall',[1.3,1.21,2.66],[-2.22,-1.45,-5.24],'#40545b'),
    rock('basin-rock',[.71,.58,1.66],[2.23,-1.78,-6.42],'#4f666a'),
  ];
  for(const [i,[x,z]] of [[-.59,-1.26],[.65,-1.26],[-.65,-2.69],[.41,-4.2],[-.26,-6.52]].entries()){
    course.push(cylinder('course-buoy-'+i,.079,.19,[x,.36,z],i%2?'#fac766':'#eb8854',{solid:false,floating:true}));
  }
  for(let i=0;i<10;i++) course.push(cylinder('sea-grass-'+i,.024,.21+(i%4)*.034,[-2.8+i*.19,-.12,.52],'#466d61',
    {solid:false,rotationRad:[.15,0,.12]}));
  return course;
}

const common = {temperatureC:22,lightingLux:12_000,windSpeedMps:0,windDirectionDeg:0};
const presets = {
  ground:{id:'ground',name:['地面试车场','Ground proving ground'],features:[
    ['坡道 · S 弯 · 麋鹿换道 · 滚筒测试位 · 标线','Grades, S-curves, lane change, roller station and road markings'],
  ],objects:groundCourse(),defaults:{...common},sky:'#dce5e2',camera:{eyeM:[5.6,6.3,5],targetM:[0,0,-3.17]}},
  air:{id:'air',name:['空中试飞场','Drone flight course'],features:[
    ['竞速门 · 厂房烟囱 · 芦苇烟雾 · 透明与镜面障碍','Race gates, factory chimneys, reeds, smoke and optical obstacles'],
  ],objects:airCourse(),defaults:{...common,windSpeedMps:.5,visibilityM:18},sky:'#c7d3cf',
    camera:{eyeM:[5.6,4.5,4.8],targetM:[0,1.1,-3.35]}},
  water:{id:'water',name:['水面与水下试验场','Surface and underwater basin'],features:[
    ['浅礁 · 暗礁 · 深水区 · 航道浮标','Shallow reefs, submerged reefs, deep basin and buoys'],
  ],objects:waterCourse(),defaults:{...common,temperatureC:19,lightingLux:6500,waterLevelM:.35,waterPressureKpa:101.325,
    currentMps:.12,visibilityM:4},sky:'#b1d6d6',camera:{eyeM:[5.9,4.6,4.9],targetM:[0,-.48,-3.1]}},
};

export const PLAYGROUND_IDS = Object.freeze(Object.keys(presets));
export const PLAYGROUND_FIELDS = Object.freeze({
  temperatureC:{title:['温度 (°C)','Temperature (°C)'],min:-40,max:85},
  lightingLux:{title:['天空光照 (lx)','Sky illuminance (lx)'],min:0,max:120_000},
  windSpeedMps:{title:['风速 (m/s)','Wind speed (m/s)'],min:0,max:25},
  windDirectionDeg:{title:['风向 (°)','Wind direction (°)'],min:0,max:360},
  visibilityM:{title:['能见度 (m)','Visibility (m)'],min:.3,max:80},
  waterLevelM:{title:['水面高度 (m)','Water level (m)'],min:.05,max:1.25},
  waterPressureKpa:{title:['水面基准压力 (kPa)','Surface pressure (kPa)'],min:80,max:135},
  currentMps:{title:['水流速度 (m/s)','Current (m/s)'],min:0,max:3},
});
export const PLAYGROUND_CAMERAS = Object.freeze(['overview','vehicle','course']);
export const playgroundPreset = id=>Object.hasOwn(presets,id) ? presets[id] : null;

const invalid = message=>Object.assign(new TypeError(message),{code:'INVALID_PLAYGROUND'});
const record = item=>item && typeof item==='object' && !Array.isArray(item);

export function normalizePlayground(value) {
  if (value === undefined || value === null) return null;
  if (!record(value) || Object.keys(value).some(key=>!['id','parameters','lights','sensors'].includes(key))) throw invalid('Invalid playground configuration.');
  const preset = playgroundPreset(value.id);
  if (!preset || (value.parameters !== undefined && !record(value.parameters))) throw invalid('Choose a built-in playground and valid parameters.');
  const parameters = {...preset.defaults};
  for (const [key,entry] of Object.entries(value.parameters ?? {})) {
    if (key==='backlight' && Number.isFinite(entry) && entry>=0 && entry<=1) continue;
    if (!Object.hasOwn(parameters,key)) throw invalid('This playground does not expose '+key+'.');
    const {min,max} = PLAYGROUND_FIELDS[key];
    if (!Number.isFinite(entry) || entry < min || entry > max) throw invalid(key+' must be between '+min+' and '+max+'.');
    parameters[key] = entry;
  }
  const sensors=normalizeSensors(value.sensors);
  if (sensors.some(sensor=>[...PLAYGROUND_CAMERAS,'free'].includes(sensor.id))) throw invalid('Use a unique name for a custom sensor ID.');
  return {id:preset.id,parameters,lights:normalizeLights(preset.id,value.lights),sensors};
}

export function playgroundWind({windSpeedMps,windDirectionDeg}) {
  const heading = windDirectionDeg*deg;
  // 0° flows along the course's -Z axis.
  return [Math.sin(heading)*windSpeedMps,0,-Math.cos(heading)*windSpeedMps];
}

export function waterSample(parameters,positionM) {
  const [x,y,z] = positionM;
  const inside = Math.abs(x)<=3.5 && z>=-8.5 && z<=1.7;
  const depthM = inside ? Math.max(0,parameters.waterLevelM-y) : 0;
  // Fresh water at nominal 1000 kg/m³. Surface pressure stays user-adjustable.
  return {depthM,pressureKpa:parameters.waterPressureKpa+9.81*depthM};
}
