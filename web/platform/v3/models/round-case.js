import {validateParametricModel} from './parametric-model.js';

// Templates produce ordinary editable parts. They never rewrite a host mesh,
// consume stock assembly IDs, create physics or assert physical tolerances.
export const ROUND_DEVICE='m5stack-stopwatch';
export const CASE_LIMITS=Object.freeze({
  diameterMm:[20,140,52],depthMm:[8,36,15.6],clearanceMm:[.2,2,.4],wallMm:[1,4,2.4],boreMm:[2,10,6],
});
export const caseFields=()=>Object.fromEntries(Object.entries(CASE_LIMITS).map(([key,[minimum,maximum]])=>
  [key,{type:'number',minimum,maximum}]));
export function caseSettings(input,en=false){
  const values={};
  for(const [key,[min,max,initial]] of Object.entries(CASE_LIMITS)){
    const n=input[key]===undefined?initial:input[key];
    if(!Number.isFinite(n)||n<min||n>max)
      throw new RangeError(en?'Enter '+min+'–'+max+' mm for '+key+'.':'尺寸超出范围，请输入 '+min+' 至 '+max+' mm。');
    if(input.productId&&((key==='diameterMm'||key==='depthMm')&&n!==initial))
      throw new RangeError(en?'Use the fixed StopWatch body dimensions or make a detached case.':'请使用 StopWatch 的固定尺寸，或新建独立外壳。');
    values[key]=n;
  }
  if(input.productId!==undefined&&input.productId!==ROUND_DEVICE)throw new RangeError('Unknown case preset.');
  return values;
}
const metres=mm=>Number((mm/1000).toFixed(10));
const xyz=(x,y,z)=>[x,y,z].map(metres);
export function roundCase(input,{en=false,independentPositionM}={}){
  const {diameterMm,depthMm,wallMm:w,clearanceMm,boreMm}=caseSettings(input,en);
  const tr=(zh,english)=>en?english:zh,watch=!!input.productId;
  // The shell is ~51.95 mm across. The 44.45 mm live display looks along
  // local +Z. Socket and button directions match platform/stopwatch-model.js.
  const r=diameterMm/2,inside=r+clearanceMm,outside=inside+w,z=depthMm/2;
  const main=input.color??'#156965',trim=input.color??'#e4ae56';
  const parts=[];
  const hoop=(id,name,outer,wall,depth,offset,startDeg=0,sweepDeg=360,color=main)=>{
    parts.push({id,name,shape:'ring',sizeM:xyz(outer*2,outer*2,depth),wallM:metres(wall),
      ...(id==='eye'||id.startsWith('bezel')||id.startsWith('inlay')?{edgeRadiusM:metres(Math.min(depth,wall)*.44)}:{}),
      startDeg,sweepDeg,positionM:xyz(0,0,offset),color,finish:'satin'});
  };
  const rim=Math.min(2.6,z*.32);
  // A side cutout alone would still hide all three button caps in the
  // default front view. Continue each opening through all front layers.
  const sections=watch?[
    ['',tr('下','Lower '),240,150],['-top',tr('上','Upper '),60,60],['-left',tr('左','Left '),150,60],
  ]:[['','',0,360]];
  for(const [suffix,label,start,angle] of sections){
    hoop('bezel'+suffix,label+tr('护圈','bezel'),outside,outside-(r-1.25),1.2,z+.6,start,angle);
    // Inset segmented trim so its end caps cannot be coplanar with the bezel.
    hoop('inlay'+suffix,label+tr('饰线','inlay'),r-.12,.48,.5,z+1.03,watch?start+1:start,watch?angle-2:angle,trim);
    hoop('front-band'+suffix,label+tr('前缘','front band'),outside,w,rim,z-rim/2,start,angle);
  }
  hoop('rear-band',tr('后缘','Rear band'),outside,w,rim,-z+rim/2);
  if(watch){
    // Preserve the sectors around A / B, power, USB-C and Grove. Leave
    // the back open for the headers. This is not a connector fit test.
    for(const [id,name,start,angle] of [
      ['east',tr('右侧弧壁','Right wall'),337.5,45],
      ['north',tr('挂耳下方弧壁','Upper wall'),63.75,52.5],
      ['west',tr('左侧弧壁','Left wall'),157.5,45],
    ])hoop(id,name,outside,w,depthMm-2*rim,0,start,angle);
  }else hoop('wall',tr('环形侧壁','Circular wall'),outside,w,depthMm-2*rim,0);
  const hole=boreMm/2,eyeWall=Math.max(1.5,w*.9),eye=hole+eyeWall,eyeDepth=Math.min(6,3+w*.8);
  const pivot=outside+eye-.3;
  hoop('eye',tr('挂绳环','Lanyard eye'),eye,eyeWall,eyeDepth,0);
  parts.at(-1).positionM=xyz(0,pivot,0);
  // Join two specific points inside the wall and the eye. A fixed tangent
  // length would leave the feet floating on small or thin-walled cases.
  const tabWidth=Math.min(2.7,w+.4);
  const topX=hole+tabWidth/2+.08,footX=topX+Math.min(1.8,eye*.32);
  const footY=Math.sqrt((outside-Math.min(.8,w*.4))**2-footX**2);
  const length=Math.hypot(pivot-footY,footX-topX),angle=Math.atan2(footX-topX,pivot-footY);
  const y=(pivot+footY)/2;
  for(const sign of [-1,1]){
    const x=(topX+footX)/2;
    parts.push({id:sign<0?'left-lug':'right-lug',name:sign<0?tr('左圆角耳座','Left lug'):tr('右圆角耳座','Right lug'),
      parentId:'eye',shape:'roundedBox',sizeM:xyz(tabWidth,length,eyeDepth-.25),radiusM:metres(tabWidth*.42),
      positionM:xyz(sign*x,y-pivot,0),rotation:[0,0,sign*Math.sin(angle/2),Math.cos(angle/2)],color:main,finish:'satin'});
  }
  const positionM=!watch&&independentPositionM?.(xyz(2*outside,2*(outside+2*eye),depthMm+3));
  return validateParametricModel({id:input.id,name:input.name??(watch?tr('秒表挂绳外壳','StopWatch case'):tr('圆形挂绳外壳','Round case')),
    anchor:'origin',...(watch?{productId:input.productId}:positionM?{positionM}:{}),parts});
}
