// These checks can withhold a success claim. They never create a part,
// guess an ID or grant a write. Only match explicit modelling instructions.
export function patternIntent(text){
  if(/(?:不要|不用|无需|别|不必)\s*(?:做|进行)?\s*(?:镜像|阵列|复制)|\b(?:don't|do not|without)\s+(?:mirror|copy|duplicat)/i.test(text))return null;
  if(/圆周阵列|环形阵列|\bradial (?:pattern|array)\b/i.test(text)){
    const count=text.match(/(\d+)\s*(?:个|份)?\s*(?:圆周阵列|环形阵列)|(?:圆周阵列|环形阵列|radial (?:pattern|array))\s*(?:共|总数|为|成|of|with)?\s*(\d+)/i);
    return {mode:'radial',count:count?Number(count[1]??count[2]):null};
  }
  if(/镜像复制|左右镜像|镜像.{0,8}(?:部件|挂耳|圆弧)|\bmirror (?:this |the |a )?(?:part|lug|arc|copy)\b/i.test(text))return {mode:'mirror'};
  if(/复制同级|复制.{0,12}(?:部件|挂耳|圆弧)|\b(?:copy|duplicate) (?:this |the |a )?(?:part|lug|arc)\b/i.test(text))return {mode:'copy'};
  return null;
}

export const caseIntent=text=>/挂绳.{0,8}(?:外壳|表壳|保护壳)|(?:外壳|表壳|保护壳).{0,12}(?:挂绳|挂耳)|\blanyard.{0,16}case\b|\bcase.{0,24}lanyard\b/i.test(text);

export function shapeIntent(text){
  const pattern=patternIntent(text);
  if(pattern)return {pattern};
  if(caseIntent(text))return {housing:true};
  const fillet=/圆角(?:长方体|方块|盒子|块)|\brounded (?:box|cuboid)\b/i.test(text);
  const arc=/弧形|圆弧|\b(?:arc|annular sector)\b/i.test(text);
  const ring=arc||/圆环|\bring\b/i.test(text);
  return fillet||ring?{fillet,ring,arc}:null;
}

export function missingGeometry(intent,items,patterns){
  if(!intent)return null;
  const parts=items.filter(t=>!t.mesh&&t.created);
  const geom=parts.map(item=>item.geometry);
  if(intent.pattern){
    const {mode,count}=intent.pattern;
    if(patterns.length!==1||patterns[0].mode!==mode||count!==undefined&&count!==null&&patterns[0].parts.length!==count-1||
      !patterns[0].parts.every(k=>parts.some(item=>item.id===patterns[0].id&&item.partId===k)))
      return {pattern:mode,...(count?{count}:{})};
  }
  // A single annulus plus a decorative block does not show a round
  // housing and a distinct eye. Require two scales in one assembly.
  if(intent.housing&&!parts.some(t=>t.geometry.shape==='ring'&&t.geometry.sweepDeg===360&&
    parts.some(other=>other.id===t.id&&other.geometry.shape==='ring'&&other.geometry.sizeM?.[0]>t.geometry.sizeM?.[0])))
    return {shape:'case-with-eye'};
  if(intent.fillet&&!geom.some(p=>p.shape==='roundedBox'&&p.radiusM>0))return {shape:'roundedBox'};
  if(intent.ring&&!geom.some(p=>p.shape==='ring'&&(!intent.arc||p.sweepDeg<360)))return {shape:intent.arc?'arc':'ring'};
  return null;
}

// Only compare explicit, unit-bearing targets. These hints cannot identify
// a write target, synthesize a tool call or weaken a transaction fence.
const lengthLabels={
  '单侧间隙':'clearance','挂绳孔径':'eye','挂绳孔直径':'eye','绳孔直径':'eye','孔径':'eye','壁厚':'wall',
  '圆角半径':'radius','边缘圆角':'edge','边缘圆角半径':'edge','外径':'outer','内径':'inner','深度':'depth',
  '起始角':'start','圆弧角':'sweep','圆弧角度':'sweep','圆心角':'sweep',
  'eye diameter':'eye','bore diameter':'eye','wall thickness':'wall','fillet radius':'radius','edge radius':'edge',
  'outer diameter':'outer','inner diameter':'inner','start angle':'start','sweep angle':'sweep',
};
const targetMeasure=/(单侧间隙|挂绳孔径|挂绳孔直径|绳孔直径|孔径|壁厚|边缘圆角(?:半径)?|圆角半径|外径|内径|深度|起始角|圆弧角度?|圆心角|eye diameter|bore diameter|wall thickness|fillet radius|edge radius|outer diameter|inner diameter|start angle|sweep angle)\s*(?:改为|改成|调到|调整为|设为|设置为|为|to|of|[：:=])?\s*(-?(?:\d+(?:\.\d+)?|\.\d+))\s*(mm\b|mm(?=[\u4e00-\u9fff])|毫米|°|度)/ig;
export function requestedDimensions(text){
  if(!/圆角|圆弧|弧形|圆环|挂绳|挂耳|耳座|表圈|外壳|表壳|护圈|弧壁|\b(?:rounded box|fillet|lug|bezel|arc|ring|lanyard|case)\b/i.test(text))return [];
  if(/请问|怎么|如何|只读|只看|是否|不要改成|不要改为|\b(?:how|inspect only|read[- ]only)\b/i.test(text))return [];
  const measures=[];
  for(const match of text.matchAll(targetMeasure)){
    if(/(?:不[要用必]?|无需|保留|保持|原[有来]|当前|约|至少|最多|小于|大于)\s*$/i.test(text.slice(0,match.index)))continue;
    const label=match[1],field=lengthLabels[label.toLowerCase()];
    if(!field||['start','sweep'].includes(field)!==['°','度'].includes(match[3]))continue;
    const partId=field==='radius'&&/(?:左(?:圆角)?耳座|\bleft[- ]lug\b)/i.test(text)?'left-lug':
      field==='radius'&&/(?:右(?:圆角)?耳座|\bright[- ]lug\b)/i.test(text)?'right-lug':null;
    measures.push({field,label,partId,target:Number(match[2]),unit:['start','sweep'].includes(field)?'°':'mm'});
  }
  return measures;
}

function measurement({geometry:g,productId},field){
  if(field==='radius')return g.shape==='roundedBox'?g.radiusM*1000:NaN;
  if(g.shape!=='ring'||!Array.isArray(g.sizeM))return NaN;
  const [d,,depth]=g.sizeM;
  switch(field){
    case 'eye':case 'inner':return (d-2*g.wallM)*1000;
    case 'wall':return g.wallM*1000;
    case 'outer':return d*1000;
    case 'depth':return depth*1000;
    case 'start':return g.startDeg;
    case 'sweep':return g.sweepDeg;
    case 'edge':return (g.edgeRadiusM??0)*1000;
    case 'clearance':return productId==='m5stack-stopwatch'?(d/2-g.wallM)*1000-26:NaN;
  }
}

export function missingDimension(measures,items){
  if(!measures.length)return null;
  const parts=items.filter(t=>!t.mesh&&t.geometry);
  for(const {field,label,partId,target,unit} of measures){
    // The trim and the eye have their own thickness. Do not use those
    // to certify the case wall. Prefer the template's full rear band.
    const key=partId??(field==='eye'?'eye':['wall','clearance','outer','inner'].includes(field)&&
      parts.some(t=>t.partId==='rear-band')?'rear-band':null);
    const values=parts.filter(t=>!key||t.partId===key).map(t=>measurement(t,field)).filter(Number.isFinite);
    if(values.some(n=>Math.abs(n-target)<1e-6))continue;
    return {dimension:label,expected:target,unit,...(key?{partId:key}:{}),
      ...(values.length===1?{actual:Number(values[0].toFixed(6))}:{})};
  }
  return null;
}
