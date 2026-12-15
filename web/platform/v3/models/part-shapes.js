// Persist full local dimensions in metres. Angles on rings are degrees.
// Keep legacy shapes byte-compatible with stored projects and shared URLs.
export const MODEL_SHAPES=Object.freeze(['box','sphere','cylinder','roundedBox','ring']);
export const FINISHES=Object.freeze(['matte','satin','metal']);
export const SHAPE_FIELDS=Object.freeze(['radiusM','wallM','startDeg','sweepDeg','edgeRadiusM']);
export const MIN_WALL_M=.0001;
export const MIN_BORE_M=.0002;
export const PART_GEOMETRY_HELP='roundedBox: radiusM <= half the shortest side. ring: sizeM [outer diameter, same diameter, depth], wallM >= 0.0001, inner diameter >= 0.0002, optional edgeRadiusM <= half of wall or depth, whichever is smaller. XY plane, +Z depth, startDeg 0..360 from +X towards +Y, sweepDeg 1..360.';
export const partShapeFields=()=>({
  shape:{type:'string',enum:[...MODEL_SHAPES]},
  radiusM:{type:'number',minimum:0,maximum:.5},
  wallM:{type:'number',minimum:MIN_WALL_M,maximum:.5},
  edgeRadiusM:{type:'number',minimum:0,maximum:.25},
  startDeg:{type:'number',minimum:0,maximum:360},
  sweepDeg:{type:'number',minimum:1,maximum:360},
  finish:{type:'string',enum:[...FINISHES]},
});
export function shapeName(shape,en){
  return ({box:en?'Box':'长方体',cylinder:en?'Cylinder':'圆柱体',sphere:en?'Sphere':'球体',
    roundedBox:en?'Rounded box':'圆角长方体',ring:en?'Ring / arc':'圆环 / 圆弧'})[shape];
}
export function defaultParameters(shape,sizeM){
  if(shape==='roundedBox')return {radiusM:Math.min(...sizeM)/5};
  if(shape==='ring')return {wallM:Math.max(MIN_WALL_M,sizeM[0]/8),startDeg:0,sweepDeg:360};
  return {};
}

const length=n=>Number((n*1000).toFixed(6));
const between=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
// Validates shape-specific keys before the canonical object is created.
// The inspector also calls this so the user can fix a field before saving.
export function shapeError(part,en=true){
  const {shape,sizeM,radiusM,wallM,startDeg,sweepDeg}=part;
  if(!MODEL_SHAPES.includes(shape))return en?'Choose a supported part shape.':'请选择部件形状。';
  if(sizeM.length!==3||!sizeM.every(n=>between(n,.0005,1)))return en?'Each dimension must be 0.5–1000 mm.':'每个尺寸都应在 0.5 至 1000 mm 之间。';
  if(SHAPE_FIELDS.some(k=>Object.hasOwn(part,k)&&shape!==(k==='radiusM'?'roundedBox':'ring')))
    return en?'Use radiusM only on roundedBox, and wallM, edgeRadiusM, startDeg and sweepDeg only on ring.':'圆角半径只用于圆角长方体，壁厚、边缘圆角和角度只用于圆环。';
  if(shape==='roundedBox'){
    const limit=Math.min(...sizeM)/2;
    if(!between(radiusM,0,limit))return en?'Radius must be 0–'+length(limit)+' mm (half the shortest side).':'半径应为 0 至 '+length(limit)+' mm，最大为最短边的一半。';
  }
  if(shape==='ring'){
    if(sizeM[0]!==sizeM[1])return en?'Use equal X and Y outer diameters for a ring.':'圆环的 X 与 Y 外径应相同。';
    // Leave tolerance for the last binary digit at an exact 0.2 mm bore.
    if(!between(wallM,MIN_WALL_M,(sizeM[0]-MIN_BORE_M)/2+1e-15))
      return en?'Wall must be at least 0.1 mm. Leave a bore of at least 0.2 mm.':'壁厚至少 0.1 mm，内径至少 0.2 mm。';
    const edgeLimit=Math.min(wallM,sizeM[2])/2;
    if(Object.hasOwn(part,'edgeRadiusM')&&!between(part.edgeRadiusM,0,edgeLimit))
      return en?'Edge radius must be 0–'+length(edgeLimit)+' mm.':'边缘圆角应为 0 至 '+length(edgeLimit)+' mm，最大为壁厚与深度中较小值的一半。';
    if(!between(startDeg,0,360))return en?'Enter a start angle from 0 to 360°.':'起始角应为 0 至 360°。';
    if(!between(sweepDeg,1,360))return en?'Enter a sweep from 1 to 360°.':'圆弧角应为 1 至 360°。';
  }
  return '';
}

export function partParameters(part,invalid){
  const extra=defaultParameters(part.shape,part.sizeM);
  for(const key of SHAPE_FIELDS)if(Object.hasOwn(part,key))extra[key]=part[key];
  const error=shapeError({shape:part.shape,sizeM:part.sizeM,...extra});
  if(error)invalid(error);
  if(part.finish!==undefined){
    if(!FINISHES.includes(part.finish))invalid('Choose a matte, satin, or metal finish.');
    extra.finish=part.finish;
  }
  return extra;
}

// Never drop a pose, finish or attachment during a partial material update.
// Explicit incompatible parameters are still rejected by the validator.
export function mergePart(previous,patch){
  const next={...previous};
  if(patch.shape!==undefined&&patch.shape!==previous.shape)for(const key of SHAPE_FIELDS)delete next[key];
  if(/^#[0-9a-fA-F]{8}$/.test(patch.color))delete next.opacity;
  Object.assign(next,patch);
  if(patch.parentId===null)delete next.parentId;
  return next;
}

export function scaledPart(part,scale){
  if(scale.every(n=>n===1))return part;
  const sizeM=part.sizeM.map((n,i)=>n*scale[i]);
  const extra=part.shape==='roundedBox'?{radiusM:part.radiusM*Math.min(...scale)}
    :part.shape==='ring'?{wallM:part.wallM*scale[0],...(part.edgeRadiusM===undefined?{}:{edgeRadiusM:part.edgeRadiusM*Math.min(...scale)})}:{};
  return {...part,sizeM,...extra};
}

// A common, local-space dimension note for the offline manual and AI receipts.
export function localDimensions(part,tr){
  const niceNumber=value=>Number.isFinite(value)?Number(value.toFixed(5)).toString():'—';
  const mm=n=>niceNumber(1000*n),[w,h,d]=part.sizeM;
  const {radiusM,wallM,edgeRadiusM,startDeg,sweepDeg}={...defaultParameters(part.shape,part.sizeM),...part};
  const label=shapeName(part.shape,tr(false,true));
  const values=part.shape==='ring'
    ?['Ø'+mm(w)+' mm',tr('内径 ','Bore ')+mm(w-2*wallM)+' mm',tr('壁厚 ','Wall ')+mm(wallM)+' mm',tr('深度 ','Depth ')+mm(d)+' mm',
      tr('起始 ','Start ')+niceNumber(startDeg)+'°',tr('圆弧 ','Sweep ')+niceNumber(sweepDeg)+'°']
    :[[w,h,d].map(mm).join(' × ')+' mm'];
  if(radiusM||edgeRadiusM)values.push('R'+mm(radiusM||edgeRadiusM)+' mm');
  return [label,...values].join(' · ');
}
