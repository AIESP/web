import {holeInstances} from '../models/sketch-outline.js';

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

export const sketchIntent=text=>/草图拉伸|拉伸件|安装板|通框|带底盒|开口盒|盒底开孔|长圆槽|孔组|第\s*[1-4一二三四]\s*组(?:的)?(?:安装|长圆|圆)?[孔槽]|\b(?:cut|hole|slot) group\s*[1-4]\b|(?:矩形|长方形|椭圆|非圆形|长圆|自绘).{0,8}(?:轮廓|外壳|盒|板|边框)|\b(?:extrusion|extrude|open tray|mounting plate|sketch profile|open frame|rectangular case)\b/i.test(text);

function extrusionIntent(text){
  const outline=/椭圆|ellipse|elliptical/i.test(text)?'ellipse':/长圆(?:形)?(?:板|轮廓|外壳|盒|边框)|capsule/i.test(text)?'capsule':
    /多边形|自绘|polygon/i.test(text)?'polygon':/矩形|长方形|rectang/i.test(text)?'rectangle':null;
  const mode=/带底|开口盒|tray/i.test(text)?'tray':/通框|open frame/i.test(text)?'frame':/实心板/i.test(text)?'solid':null;
  const noCuts=/(?:不要|无需|不用|不必|不需要|不|无)(?:再|额外|任何)?(?:开|打|加|做|添加)?(?:通|圆|安装|长圆)?[孔槽]|(?:without|no)\s+(?:holes?|slots?|cuts?)\b/i.test(text);
  const groupIndex=text.match(/(?:第\s*([1-4一二三四])\s*组(?:的)?(?:安装|长圆|圆)?[孔槽]|孔组\s*([1-4])|(?:cut|hole|slot) group\s*([1-4]))/i);
  const group=groupIndex?({一:1,二:2,三:3,四:4}[groupIndex[1]]??Number(groupIndex[1]??groupIndex[2]??groupIndex[3])):null;
  const append=!group&&/(?:再加|再开|追加|新增|增加|添加|多开|补上|补加)[^，。；\n]{0,12}[孔槽]|\b(?:add|append)\b[^,;\n]{0,30}\b(?:holes?|slots?)\b/i.test(text);
  const num=text.match(/(?<![\d.])([1-9]\d?|一|两|二|三|四|五|六|七|八|九|十)\s*个?\s*(?:(?:左右|上下|中心|对称|镜像|贯穿|安装|长圆|圆|通|的)\s*)*[孔槽](?!径|距|宽|长)|\b(\d+)\s+(?:(?:mirrored|symmetric|through|round)\s+)*(?:holes|slots)\b/i);
  const count=num?({一:1,两:2,二:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9,十:10}[num[1]]??Number(num[1]??num[2])):undefined;
  const cut=!noCuts&&(!!count||/开孔|打孔|通孔|开槽|长圆槽|孔径|孔距|\b(?:slot|hole)s?\b/i.test(text));
  const slot=/开槽|长圆槽|槽宽|槽总长|\bslots?\b/i.test(text);
  const mirrorX=/左右(?:对称|镜像)|水平(?:孔距|对称)|孔距\s*X|pitch X/i.test(text);
  const mirrorY=/上下(?:对称|镜像)|垂直(?:孔距|对称)|孔距\s*Y|pitch Y/i.test(text);
  const symmetric=/(?:对称|镜像)(?:的)?(?:安装|长圆|通|圆|贯穿)?[孔槽]|(?:mirrored|symmetric)\s+(?:holes|slots)/i.test(text);
  const device=/(?:按|参考|使用|依据|根据)\s*(?:当前|所选|选中)?(?:的)?(?:设备|主控|机身)(?:的)?(?:外形)?尺寸|(?:use|from|match)\s+(?:the )?(?:current |selected )?(?:controller|device|body) (?:size|dimensions)/i.test(text);
  const remove=group&&/(?:移除|删除|删掉|去除|remove|delete)/i.test(text)&&!/(?:不要|别|不必|无需)\s*(?:移除|删除|删掉|去除)|\b(?:do not|don't)\s+(?:delete|remove)/i.test(text);
  const enabled=group&&/停用|禁用|暂不启用|suppress|disable/i.test(text)?false:
    group&&/恢复|启用|enable|resume/i.test(text)?true:undefined;
  return {extrusion:true,outline,mode,noCuts,cut,count,slot,mirrorX,mirrorY,symmetric,device,group,append,enabled,remove};
}

export const sketchCutEdit=text=>sketchIntent(text)&&
  !/(?:不[要用必]?|无需|别)\s*(?:再|额外)?(?:开|打|加|做|添加)|\b(?:without|don't|no)\b/i.test(text)&&
  /(?:打|开|添加|增加|追加|再加|新增|停用|禁用|启用|恢复|移除|删除|删掉|去除|改成|改为|调整|修改|设置)[^，。；\n]{0,18}(?:孔|槽)|\b(?:cut|drill|add|change|adjust|remove|delete|suppress|disable|enable|resume)\b.{0,26}\b(?:holes?|slots?)\b/i.test(text);

const same=(a,b)=>Math.abs(a-b)<1e-6;
function symmetricCuts(cuts,sx,sy){
  return cuts.some(h=>!same(h.x,sx*h.x)||!same(h.y,sy*h.y))&&
    cuts.every(a=>cuts.some(b=>same(a.x*sx,b.x)&&same(a.y*sy,b.y)&&same(a.w,b.w)&&same(a.h,b.h)));
}
function matchesSketch(intent,item,measures,reference){
  const p=item.geometry;
  if(p?.shape!=='extrusion'||!p.profile)return false;
  if(intent.outline&&p.profile.outline!==intent.outline||intent.mode&&p.profile.mode!==intent.mode)return false;
  // Require all measurements on one part. Never assemble apparent
  // evidence from unrelated pieces with one matching value each.
  const all=p.profile.holes??[],index=intent.group-1,group=all[index];
  const prior=item.original?.profile?.holes??[];
  if(intent.edit&&intent.group){
    // Group numbers are 1-based in the editor. A targeted change may not
    // quietly remove, reorder or rewrite a neighbouring group.
    if(!prior[index])return false;
    if(intent.remove){
      return all.length===prior.length-1&&all.every((h,i)=>sameGroup(h,prior[i<index?i:i+1]));
    }
    if(prior.length!==all.length||prior.some((h,i)=>i!==index&&!sameGroup(h,all[i])))return false;
  }
  if(intent.group&&(!group||intent.enabled!==undefined&&!!group.suppressed===intent.enabled))return false;
  if(missingDimension(measures,[item],intent))return false;
  if(intent.device){
    const size=item.reference??reference;
    if(!size||!['bodyWidth','bodyHeight','bodyDepth'].every((f,i)=>same(measurement(item,f),size[i])))return false;
  }
  const visible=group?[group]:intent.edit&&intent.append?all.slice(prior.length):all;
  const cuts=holeInstances(visible);
  if(intent.noCuts||intent.enabled===false)return !cuts.length;
  if(intent.slot&&!cuts.some(h=>!same(h.w,h.h)))return false;
  if(intent.edit&&intent.append){
    if(!item.original||item.original.shape!=='extrusion')return false;
    if(!cuts.length||intent.count&&intent.count!==cuts.length)return false;
    // Explicit addition must leave existing groups unchanged.
    if(prior.some((h,i)=>!sameGroup(h,all[i])))return false;
  }else if(intent.cut&&!cuts.length||intent.count&&intent.count!==cuts.length)return false;
  if(intent.cut&&(intent.mirrorX&&!symmetricCuts(cuts,-1,1)||intent.mirrorY&&!symmetricCuts(cuts,1,-1)))return false;
  if(intent.cut&&intent.symmetric&&!intent.mirrorX&&!intent.mirrorY&&!symmetricCuts(cuts,-1,1)&&
     !symmetricCuts(cuts,1,-1)&&!symmetricCuts(cuts,-1,-1))return false;
  return true;
}

export function shapeIntent(text){
  const pattern=sketchCutEdit(text)&&/镜像.{0,6}[孔槽]/.test(text)?null:patternIntent(text);
  if(pattern)return {pattern};
  if(caseIntent(text))return {housing:true};
  if(sketchIntent(text))return extrusionIntent(text);
  const fillet=/圆角(?:长方体|方块|盒子|块)|\brounded (?:box|cuboid)\b/i.test(text);
  const arc=/弧形|圆弧|\b(?:arc|annular sector)\b/i.test(text);
  const ring=arc||/圆环|\bring\b/i.test(text);
  return fillet||ring?{fillet,ring,arc}:null;
}

export function missingGeometry(intent,items,patterns,measures=[],reference){
  if(!intent)return null;
  const parts=items.filter(t=>!t.mesh&&(intent.edit?!t.created:t.created));
  const geom=parts.map(item=>item.geometry);
  if(intent.extrusion){
    if(!parts.some(item=>matchesSketch(intent,item,measures,reference)))
      return {shape:'extrusion',mode:intent.mode,outline:intent.outline,...(intent.device?{reference:'model_context'}:{}),
        ...(intent.cut||intent.noCuts?{cuts:intent.noCuts?0:intent.count??'required'}:{})};
  }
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
  const sketch=sketchIntent(text);
  if(!sketch&&!/圆角|圆弧|弧形|圆环|挂绳|挂耳|耳座|表圈|外壳|表壳|护圈|弧壁|\b(?:rounded box|fillet|lug|bezel|arc|ring|lanyard|case)\b/i.test(text))return [];
  if(/请问|怎么|如何|只读|只看|是否|不要改成|不要改为|\b(?:how|inspect only|read[- ]only)\b/i.test(text))return [];
  const measures=[];
  if(sketch){
    const labels={'外宽':'width','外高':'height','机身宽度':'bodyWidth','机身高度':'bodyHeight','机身厚度':'bodyDepth','底厚':'floor','槽总长':'slot','槽宽':'slotWidth',
      '水平孔距':'pitchX','垂直孔距':'pitchY','孔距x':'pitchX','孔距y':'pitchY','pitch x':'pitchX','pitch y':'pitchY',
      'hole diameter':'cutDiameter','floor thickness':'floor','outside width':'width','outside height':'height','slot length':'slot','slot width':'slotWidth'};
    for(const m of text.matchAll(/(外宽|外高|机身宽度|机身高度|机身厚度|底厚|槽总长|槽宽|水平孔距|垂直孔距|孔距\s*[xy]|pitch [xy]|hole diameter|floor thickness|outside width|outside height|slot length|slot width)\s*(?:改为|改成|调到|调整为|设为|设置为|为|to|of|[：:=])?\s*(\d+(?:\.\d+)?|\.\d+)\s*(?:mm\b|mm(?=[\u4e00-\u9fff])|毫米)/ig)){
      if(!/(?:不[要用必]?|无需|保留|保持|原[有来]|当前|约|至少|最多|小于|大于)\s*$/i.test(text.slice(0,m.index)))
        measures.push({field:labels[m[1].toLowerCase().replace(/^孔距\s+/,'孔距')],label:m[1],target:Number(m[2]),unit:'mm'});
    }
  }
  for(const match of text.matchAll(targetMeasure)){
    if(/(?:不[要用必]?|无需|保留|保持|原[有来]|当前|约|至少|最多|小于|大于)\s*$/i.test(text.slice(0,match.index)))continue;
    const label=match[1],field=sketch&&label==='孔径'?'cutDiameter':lengthLabels[label.toLowerCase()];
    if(!field||['start','sweep'].includes(field)!==['°','度'].includes(match[3]))continue;
    const partId=field==='radius'&&/(?:左(?:圆角)?耳座|\bleft[- ]lug\b)/i.test(text)?'left-lug':
      field==='radius'&&/(?:右(?:圆角)?耳座|\bright[- ]lug\b)/i.test(text)?'right-lug':null;
    measures.push({field,label,partId,target:Number(match[2]),unit:['start','sweep'].includes(field)?'°':'mm'});
  }
  return measures;
}

function sameGroup(a,b){
  return !!a&&!!b&&['xMm','yMm','diameterMm','lengthMm','vertical','mirrorX','mirrorY','suppressed']
    .every(k=>(a[k]??false)===(b[k]??false));
}

function measurement({geometry:g,productId,original},field,intent){
  if(g.shape==='extrusion'&&g.profile){
    const p=g.profile,[w,h,d]=g.sizeM.map(n=>n*1000);
    const gap=p.clearanceMm===undefined?NaN:p.wallMm+p.clearanceMm;
    const list=intent?.group?p.holes?.slice(intent.group-1,intent.group):
      intent?.edit&&intent.append?p.holes?.slice(original?.profile?.holes?.length??0):p.holes;
    const cuts=list?.filter(h=>!h.suppressed);
    if(field==='pitchX'||field==='pitchY'){
      const axis=field==='pitchX'?'x':'y';
      return holeInstances(cuts).map(h=>Math.abs(h[axis])*2);
    }
    return {radius:p.cornerMm,wall:p.wallMm,depth:d,width:w,height:h,floor:p.floorMm,clearance:p.clearanceMm,
      bodyWidth:w-2*gap,bodyHeight:h-2*gap,bodyDepth:Number.isFinite(gap)?d-p.floorMm:NaN,
      cutDiameter:cuts?.map(h=>h.diameterMm),slot:cuts?.map(h=>h.lengthMm),
      slotWidth:cuts?.filter(h=>h.lengthMm).map(h=>h.diameterMm)}[field];
  }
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

export function missingDimension(measures,items,intent){
  if(!measures.length)return null;
  const parts=items.filter(t=>!t.mesh&&t.geometry);
  for(const {field,label,partId,target,unit} of measures){
    // The trim and the eye have their own thickness. Do not use those
    // to certify the case wall. Prefer the template's full rear band.
    const key=partId??(field==='eye'?'eye':['wall','clearance','outer','inner'].includes(field)&&
      parts.some(t=>t.partId==='rear-band')?'rear-band':null);
    const values=parts.filter(t=>!key||t.partId===key).flatMap(t=>measurement(t,field,intent)).filter(Number.isFinite);
    const uniform=['slot','slotWidth','cutDiameter','pitchX','pitchY'].includes(field)&&
      measures.filter(m=>m.field===field).length===1;
    if(values.length&&(uniform?values.every(n=>same(n,target)):values.some(n=>same(n,target))))continue;
    return {dimension:label,expected:target,unit,...(key?{partId:key}:{}),
      ...(values.length===1?{actual:Number(values[0].toFixed(6))}:{})};
  }
  return null;
}
