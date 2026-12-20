import {shapeName,shapeError,defaultParameters,FINISHES} from './part-shapes.js';

export const shapeChoices=en=>['box','roundedBox','cylinder','sphere','ring'].map(id=>[id,shapeName(id,en)]);
const mm=n=>Number((n*1000).toFixed(8));
const metres=n=>n/1000;

// An XY diagram makes angles legible even with an oblique camera.
function arcDiagram(document){
  function svg(tag,attrs){
    const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);
    return node;
  }
  const icon=svg('svg',{viewBox:'-30 -30 60 60',width:56,height:56,'aria-hidden':true});
  const arc=svg('circle',{fill:'none',stroke:'currentColor',pathLength:360});
  const dot=svg('circle',{r:2.1,fill:'currentColor'});
  icon.append(svg('circle',{r:24,fill:'none',stroke:'currentColor','stroke-dasharray':'2 2',opacity:.4}),
    svg('path',{d:'M-28 0H28 M0 -28V28',stroke:'currentColor',opacity:.45}),arc,dot);
  return {icon,update({startDeg,sweepDeg,sizeM,wallM}){
    const width=48*wallM/sizeM[0],r=24-width/2;
    arc.setAttribute('r',r);
    arc.setAttribute('stroke-width',Math.max(width,.6));
    arc.setAttribute('stroke-dasharray',sweepDeg+' 360');
    arc.setAttribute('transform','scale(1 -1) rotate('+startDeg+')');
    dot.setAttribute('cx',r*Math.cos(startDeg*Math.PI/180));
    dot.setAttribute('cy',-r*Math.sin(startDeg*Math.PI/180));
  }};
}

export function createPartInspector({el,field,button,tr,en,number,options,vector}){
  const root=el('div','','v3-mesh-primitive');
  const shape=el('select'),color=el('input'),finish=el('select');color.type='color';
  options(shape,shapeChoices(en));
  options(finish,FINISHES.map((id,i)=>[id,en?['Matte','Satin','Metal'][i]:['哑光','柔光','金属'][i]]));
  const dimensions=vector(tr('尺寸 · mm','Dimensions · mm'),'.1');
  for(const [i,input] of dimensions.inputs.entries()){
    input.closest('label').dataset.axis='XYZ'[i];input.min='.5';input.max='1000';
  }
  const hint=el('p','','helper v3-part-size-help');
  const rounded=el('div','','v3-part-controls'),ring=el('div','','v3-part-controls');
  function value(min,max){
    const node=number();node.required=true;node.min=String(min);node.max=String(max);return node;
  }
  function adjustable(input,zh,english,step){
    const label=tr(zh,english),slider=el('input'),row=el('div','','v3-part-adjust');
    slider.type='range';slider.step=String(step);slider.min=input.min;slider.max=input.max;
    slider.setAttribute('aria-label',label);
    slider.addEventListener('input',()=>{
      const rounded=Math.round(slider.valueAsNumber/step)*step;
      input.value=String(Math.min(Number(input.max),Number(rounded.toFixed(6))));
    });
    row.append(field(label,input),slider);
    return {row,sync(max){
      if(Number.isFinite(max))input.max=slider.max=String(max);
      if(Number.isFinite(input.valueAsNumber))slider.value=input.value;
    }};
  }
  const radius=value(0,500),radiusRange=adjustable(radius,'圆角半径 · mm','Radius · mm',.01);
  rounded.append(radiusRange.row);
  const diameter=value(.5,1000),depth=value(.5,1000),wall=value(.1,500),start=value(0,360),sweep=value(1,360);
  const edge=value(0,250),edgeRange=adjustable(edge,'边缘圆角 · mm','Edge radius · mm',.01);
  const sweepRange=adjustable(sweep,'圆弧角 · °','Sweep · °',1);
  const quick=el('div','','v3-part-angles');
  for(const angle of [90,180,270,360]){
    const preset=button(angle+'°',angle+'°');
    preset.addEventListener('click',()=>{sweep.value=String(angle);sweep.dispatchEvent(new Event('input',{bubbles:true}));});
    quick.append(preset);
  }
  const axes=el('div','','v3-part-diagram'),summary=el('div'),bore=el('strong'),diagram=arcDiagram(root.ownerDocument);
  summary.append(bore,el('div',tr('从 +X 向 +Y 逆时针，沿 Z 加深。','From +X towards +Y, depth along Z.')));
  axes.append(diagram.icon,summary);
  ring.append(field(tr('外径 · mm','Outer Ø · mm'),diameter),field(tr('壁厚 · mm','Wall · mm'),wall),
    field(tr('深度 · mm','Depth · mm'),depth),field(tr('起始角 · °','Start · °'),start),
    sweepRange.row,quick,axes,edgeRange.row);
  const error=el('p','','helper v3-part-error');error.setAttribute('role','status');
  const style=field(tr('材质预览','Surface preview'),finish);style.classList.add('v3-part-finish');
  const shapeField=field(tr('形状','Shape'),shape);
  root.append(shapeField,field(tr('颜色','Color'),color),dimensions.group,rounded,ring,error,hint,style);
  let original=null,prior='',modified=false;
  // Keep the exact stored metres of fields the user did not change. Decimal
  // display rounding must not resize a part when editing just its sweep.
  const originals=new Map();
  const length=node=>originals.get(node)?.text===node.value?originals.get(node).metres:metres(node.valueAsNumber);
  function setSpecific(part){
    const {radiusM,wallM,startDeg,sweepDeg}=part;
    if(part.shape==='roundedBox')radius.value=String(mm(radiusM));
    if(part.shape==='ring'){
      diameter.value=String(mm(part.sizeM[0]));depth.value=String(mm(part.sizeM[2]));
      edge.value=String(mm(part.edgeRadiusM??0));wall.value=String(mm(wallM));start.value=String(startDeg);sweep.value=String(sweepDeg);
    }
  }
  function fill(part){
    const extrusion=part.shape==='extrusion';
    shapeField.hidden=extrusion;
    options(shape,extrusion?[['extrusion',shapeName('extrusion',en)]]:shapeChoices(en));
    modified=false;original=part;prior=shape.value=part.shape;
    dimensions.set(part.sizeM.map(mm));color.value=part.color;finish.value=part.finish??'matte';
    setSpecific(part);
    originals.clear();
    const remember=(node,metres)=>originals.set(node,{text:node.value,metres});
    if(part.shape==='ring'){
      remember(diameter,part.sizeM[0]);remember(depth,part.sizeM[2]);
      remember(edge,part.edgeRadiusM??0);remember(wall,part.wallM);
    }else{
      dimensions.inputs.forEach((node,i)=>remember(node,part.sizeM[i]));
      if(part.shape==='roundedBox')remember(radius,part.radiusM);
    }
  }
  function changeShape(){
    if(prior===shape.value)return;
    if(prior==='ring')dimensions.set([diameter.valueAsNumber,diameter.valueAsNumber,depth.valueAsNumber]);
    const sizeM=dimensions.read().map(metres);
    if(!sizeM.every(n=>Number.isFinite(n)&&n>=.0005&&n<=1)){
      sizeM.splice(0,3,...original.sizeM);dimensions.set(sizeM.map(mm));
    }
    setSpecific({shape:shape.value,sizeM,...defaultParameters(shape.value,sizeM)});
    prior=shape.value;
  }
  function read(){
    if(original?.shape==='extrusion')return {shape:'extrusion',sizeM:original.sizeM,profile:original.profile};
    if(!modified&&original){
      const {shape,sizeM,radiusM,wallM,startDeg,sweepDeg}=original;
      return {shape,sizeM,...(shape==='ring'?{wallM,startDeg,sweepDeg,...(original.edgeRadiusM===undefined?{}:{edgeRadiusM:original.edgeRadiusM})}:shape==='roundedBox'?{radiusM}:{})};
    }
    if(shape.value==='ring'){
      const d=length(diameter);
      return {shape:'ring',sizeM:[d,d,length(depth)],wallM:length(wall),
        ...(length(edge)===0&&original?.edgeRadiusM===undefined?{}:{edgeRadiusM:length(edge)}),
        startDeg:start.valueAsNumber,sweepDeg:sweep.valueAsNumber};
    }
    return {shape:shape.value,sizeM:dimensions.inputs.map(length),
      ...(shape.value==='roundedBox'?{radiusM:length(radius)}:{})};
  }
  function update(disabled){
    const part=read(),type=part.shape;
    dimensions.group.hidden=type==='ring'||type==='extrusion';ring.hidden=type!=='ring';rounded.hidden=type!=='roundedBox';
    for(const control of root.querySelectorAll('input,select,button'))control.disabled=disabled||!!control.closest('.v3-part-controls[hidden],.v3-mesh-vector[hidden]');
    const issue=shapeError(part,en);
    error.textContent=issue;error.hidden=!issue;
    hint.hidden=!!issue||type==='ring'||type==='extrusion';
    if(type==='roundedBox'){
      const max=mm(Math.min(...part.sizeM)/2);
      radiusRange.sync(Math.max(0,max));
      hint.textContent=tr('12 条棱一起变圆，最大半径 ','All 12 edges, max radius ')+max+' mm';
    }else if(type==='ring'){
      edgeRange.sync(Math.max(0,mm(Math.min(part.wallM,part.sizeM[2])/2)));
      sweepRange.sync();axes.hidden=!!issue;
      for(const b of quick.children)b.setAttribute('aria-pressed',String(parseInt(b.textContent,10)===part.sweepDeg));
      wall.max=Number.isFinite(part.sizeM[0])?String(Math.max(.1,mm((part.sizeM[0]-.0002)/2))):'500';
      if(!issue){
        bore.textContent=tr('内径 ','Inner Ø ')+mm(part.sizeM[0]-2*part.wallM)+' mm';
        diagram.update(part);
      }
    }else hint.textContent=type==='cylinder'?tr('Y 为轴长，X、Z 为直径。','Y is length. X and Z are diameters.')
      :type==='sphere'?tr('X、Y、Z 为各轴直径。','Diameters along X, Y and Z.')
      :tr('部件自身的宽 × 高 × 深。','Part width × height × depth.');
    return issue;
  }
  root.addEventListener('input',event=>{
    if(event.target===color||event.target===finish)return;
    modified=true;
    if(event.target===shape)changeShape();
  });
  const material=()=>({color:color.value,...(finish.value==='matte'&&original?.finish===undefined?{}:{finish:finish.value})});
  return {root,fill,read,update,material,materialOnly:target=>target===color||target===finish};
}
