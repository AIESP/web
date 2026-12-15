// The part's outside size and pose stay in metres. The nested planar
// sketch has explicitly named mm dimensions, like the plate outline format.
// No mesh or generated geometry is stored. UI and commands share this solver.
import {clean,profileContours,cutError,normalisePolygon,polygonError} from './sketch-outline.js';

export const OUTLINES=['rectangle','capsule','ellipse','polygon'];
export const BUILDS=['solid','frame','tray'];
export const MAX_CUT_GROUPS=4;
export const MAX_VERTICES=24;
const between=(n,lo,hi)=>Number.isFinite(n)&&n>=lo-1e-10&&n<=hi+1e-10;
const own=(v,keys)=>v&&typeof v==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(v))&&
  Reflect.ownKeys(v).every(key=>keys.includes(key)&&Object.hasOwn(Object.getOwnPropertyDescriptor(v,key),'value'));
const profileKeys=['outline','mode','wallMm','floorMm','cornerMm','vertices','holes','clearanceMm'];
const cutKeys=['xMm','yMm','diameterMm','lengthMm','mirrorX','mirrorY','vertical','suppressed'];
const list=(v,max)=>Array.isArray(v)&&v.length<=max&&Reflect.ownKeys(v).length===v.length+1&&
  Array.from({length:v.length},(_,i)=>Object.hasOwn(Object.getOwnPropertyDescriptor(v,i)??{},'value')).every(Boolean);
const validPoints=(v,limit)=>list(v,MAX_VERTICES)&&v.length>=3&&v.every(p=>list(p,2)&&p.length===2&&p.every(x=>between(x,-limit,limit)));

export function profileError(part,en=true){
  const tr=(zh,english)=>en?english:zh,p=part.profile;
  if(!own(p,profileKeys)||!OUTLINES.includes(p.outline)||!BUILDS.includes(p.mode))
    return tr('请为草图指定轮廓和成形方式。','Specify a supported sketch outline and mode.');
  const [w,h,d]=part.sizeM.map(n=>n*1000),short=Math.min(w,h);
  if(p.outline==='polygon'){
    if(p.mode!=='solid')return tr('自绘轮廓目前可做实心板和贯穿孔。','Custom polygons support solid plates and through cuts.');
    if(!validPoints(p.vertices,.5)||[0,1].some(i=>Math.min(...p.vertices.map(v=>v[i]))!==-.5||Math.max(...p.vertices.map(v=>v[i]))!==.5))
      return tr('轮廓需要 3 至 24 个顶点，并占满草图的宽和高。','Use 3–24 normalised vertices spanning −0.5 to 0.5 on both axes.');
    const issue=polygonError(p.vertices.map(([x,y])=>[x*w,y*h]),en);
    if(issue)return issue;
  }else if(Object.hasOwn(p,'vertices'))return tr('顶点只用于自绘轮廓。','Only a polygon accepts vertices.');
  if(Object.hasOwn(p,'cornerMm')&&(p.outline!=='rectangle'||!between(p.cornerMm,0,short/2)))
    return tr('矩形圆角半径应为 0 至 '+clean(short/2)+' mm。','Rectangle corner radius must be 0–'+clean(short/2)+' mm.');
  if(p.mode==='solid'?Object.hasOwn(p,'wallMm'):!between(p.wallMm,.1,(short-.2)/2))
    return tr('边框和盒体需要至少 0.1 mm 的壁厚，内腔宽高至少 0.2 mm。','Use a wall on a frame or tray only, at least 0.1 mm. Leave 0.2 mm inside.');
  if(p.mode==='tray'?!between(p.floorMm,.1,d-.1):Object.hasOwn(p,'floorMm'))
    return tr('仅盒体需要底厚，底厚与内深均应至少 0.1 mm。','Only a tray needs a floor. Leave 0.1 mm for both floor and recess.');
  if(Object.hasOwn(p,'clearanceMm')&&(p.mode!=='tray'||!between(p.clearanceMm,0,100)||short-2*(p.wallMm+p.clearanceMm)<.5-1e-9||d-p.floorMm<.5-1e-9))
    return tr('单侧间隙仅用于按机身尺寸设计的盒体，范围为 0 至 100 mm。机身各边至少 0.5 mm。','Clearance is for a tray sized from a body. Use 0–100 mm and allow 0.5 mm for each body dimension.');
  if(!Object.hasOwn(p,'holes'))return '';
  if(!list(p.holes,MAX_CUT_GROUPS))
    return tr('实心板和带底盒可添加最多 4 组孔。通框没有底面。','Use up to 4 cut groups on a solid or tray. A frame has no floor.');
  for(const [i,hole] of p.holes.entries()){
    if(!own(hole,cutKeys)||!between(hole.xMm,-500,500)||!between(hole.yMm,-500,500)||!between(hole.diameterMm,.2,1000)||
        Object.hasOwn(hole,'lengthMm')&&!between(hole.lengthMm,hole.diameterMm,1000)||
        ['mirrorX','mirrorY','vertical','suppressed'].some(k=>Object.hasOwn(hole,k)&&typeof hole[k]!=='boolean'))
      return (en?'Cut ':'孔组 ')+(i+1)+tr(' 的中心坐标须有效，孔径至少 0.2 mm，槽总长不能小于孔径。',' needs valid coordinates, Ø ≥ 0.2 mm and slot length ≥ diameter.');
  }
  if(p.holes.every(h=>h.suppressed))return '';
  if(p.mode==='frame')return tr('通框没有底面。请先停用或移除孔组。','A frame has no floor. Suppress or remove the cuts.');
  const {outer,inner}=profileContours(part,2);
  return cutError((inner??outer).points,p.holes,en);
}

export function profileSummary(part,en){
  const {outline,mode,cornerMm,wallMm,floorMm,holes,clearanceMm,vertices}=part.profile;
  const dims=part.sizeM.map(n=>clean(n*1000)),[w,h,d]=dims;
  const fields=[(en?['Rectangle','Capsule','Ellipse','Polygon']:['矩形','长圆','椭圆','自绘'])[OUTLINES.indexOf(outline)],
    (en?['Plate','Open frame','Tray']:['实心板','通框','带底盒'])[BUILDS.indexOf(mode)],dims.join(' × ')+' mm'];
  if(vertices)fields.push(vertices.length+(en?' vertices':' 个顶点'));
  if(cornerMm)fields.push('R'+cornerMm+' mm');
  if(wallMm)fields.push((en?'Wall ':'壁厚 ')+wallMm+' mm',(en?'Inside ':'内腔 ')+[w-2*wallMm,h-2*wallMm,d-(floorMm??0)].map(clean).join(' × ')+' mm');
  if(floorMm)fields.push((en?'Floor ':'底厚 ')+floorMm+' mm');
  if(clearanceMm!==undefined)fields.push((en?'Clearance ':'单侧间隙 ')+clearanceMm+' mm');
  if(holes)for(const hole of holes){
    const count=(hole.mirrorX?2:1)*(hole.mirrorY?2:1);
    fields.push((hole.suppressed?(en?'Suppressed ':'已停用 '):'')+count+' × '+(hole.lengthMm?hole.diameterMm+' × '+hole.lengthMm:'Ø'+hole.diameterMm)+' mm');
  }
  return fields.join(' · ');
}

export function defaultProfile(sizeM){
  return {mode:'solid',outline:'rectangle',cornerMm:clean(Math.min(sizeM[0],sizeM[1])*100)};
}

// If clearance is present W/H/D are the reference body's dimensions.
// Persist the outside size once. No automatic controller or CAD link.
export function extrusionSettings({profile,sizeM}){
  const [w,h,d]=sizeM.map(n=>n*1000),{vertices,...params}=structuredClone(profile);
  const offset=params.clearanceMm===undefined?0:2*(params.clearanceMm+params.wallMm);
  return {...params,widthMm:clean(w-offset),heightMm:clean(h-offset),depthMm:clean(d-(offset?params.floorMm:0)),
    ...(vertices?{pointsMm:vertices.map(([x,y])=>[clean(x*w),clean(y*h)])}:{})};
}

export function extrusionPart(settings,en=true,source){
  const tr=(zh,english)=>en?english:zh;
  function fail(message){throw Object.assign(new RangeError(message),{code:'INVALID_PARAMETRIC_MODEL'});}
  if(!own(settings,['widthMm','heightMm','depthMm','pointsMm',...profileKeys.filter(k=>k!=='vertices')]))
    fail(tr('包含无法识别的草图参数。','Unknown sketch parameters.'));
  const {widthMm,heightMm,depthMm,pointsMm,...profile}=settings;
  let w=widthMm,h=heightMm,d=depthMm;
  if(profile.outline==='polygon'){
    if(!validPoints(pointsMm,1000))fail(tr('自绘轮廓需要 3 至 24 个有效坐标。','Provide 3–24 valid points for the outline.'));
    const problem=polygonError(pointsMm,en);if(problem)fail(problem);
    const shape=normalisePolygon(pointsMm);
    if(w===undefined)w=shape.widthMm;
    if(h===undefined)h=shape.heightMm;
    // Non-geometric edits and resizes must not re-quantise the saved
    // fractions through the editor's formatted millimetre coordinates.
    const existing=source?.profile?.outline==='polygon'?extrusionSettings(source).pointsMm:null;
    const same=existing?.length===pointsMm.length&&pointsMm.every(([x,y],i)=>x===existing[i][0]&&y===existing[i][1]);
    profile.vertices=same?source.profile.vertices:shape.vertices;
  }else if(Object.hasOwn(settings,'pointsMm'))fail(tr('只有自绘轮廓可以设置顶点。','Use points only with a polygon.'));
  if(![w,h,d].every(n=>between(n,.5,1000)))
    fail(tr('宽、高和拉伸深度都应在 0.5 至 1000 mm 之间。','Width, height and depth must each be 0.5–1000 mm.'));
  if(Object.hasOwn(profile,'clearanceMm')){
    if(profile.mode!=='tray'||![profile.clearanceMm,profile.wallMm,profile.floorMm].every(Number.isFinite))
      fail(tr('按机身设计时请填写间隙、壁厚和底厚。','Set tray clearance, wall and floor when sizing from a body.'));
    w+=2*(profile.wallMm+profile.clearanceMm);h+=2*(profile.wallMm+profile.clearanceMm);d+=profile.floorMm;
  }
  const sizeM=[w,h,d].map(n=>clean(n)/1000);
  if(sizeM.some(n=>n>1||n<.0005))fail(tr('零件外形每边都应在 0.5 至 1000 mm 之间。','The outside dimensions must be 0.5–1000 mm.'));
  const part={shape:'extrusion',sizeM,profile};
  const problem=profileError(part,en);if(problem)fail(problem);
  return {...part,profile:structuredClone(profile)};
}

// Part-level resizing preserves circles and constant wall thickness in XY.
// A nonuniform assembly transform is still allowed on the outer model.
export function scaleProfile(profile,[sx,sy,sz]){
  const p=structuredClone(profile),factor=Math.min(sx,sy);
  if(p.cornerMm!==undefined)p.cornerMm=clean(p.cornerMm*factor);
  if(p.wallMm!==undefined)p.wallMm=clean(p.wallMm*factor);
  if(p.clearanceMm!==undefined)p.clearanceMm=clean(p.clearanceMm*factor);
  if(p.floorMm!==undefined)p.floorMm=clean(p.floorMm*sz);
  for(const hole of p.holes??[]){
    hole.xMm=clean(hole.xMm*sx);hole.yMm=clean(hole.yMm*sy);
    hole.diameterMm=clean(hole.diameterMm*factor);
    if(hole.lengthMm!==undefined)hole.lengthMm=clean(hole.lengthMm*(hole.vertical?sy:sx));
  }
  return p;
}
export function reflectProfileX(p){
  if(p.vertices)p.vertices=p.vertices.map(([x,y])=>[-x,y]);
  for(const cut of p.holes??[])cut.xMm=-cut.xMm;
}
