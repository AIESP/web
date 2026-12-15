import {clean,bodyEnvelope} from './sketch-outline.js';
import {OUTLINES,BUILDS,MAX_CUT_GROUPS,MAX_VERTICES,extrusionPart,extrusionSettings} from './sketch-profile.js';
import {draftHistory,plateSettings,deviceSettings,withMode,withReference,initialCut} from './sketch-draft.js';
import {sketchDrawing} from './sketch-drawing.js';
import {sketchPreview} from './sketch-preview.js';

const mm=n=>Number.isFinite(n)?String(Number(n.toFixed(3))):'–';
const dimensions=values=>values.map(mm).join(' × ')+' mm';
const scope=(n,max)=>Math.max(0,Math.min(n,max));

// The dialog owns a local history. Its only project write is saveSketch
// with the original revision fence, or an explicit, independent recovery.
export function openSketchEditor({document,tr,en,controller,models,target,destination,part,placement,deviceName,onSaved}){
  const win=document.defaultView,opening=controller.getContext(),device=models.getDeviceSizeMm();
  const edit=!!part;
  const history=draftHistory({name:part?.name??part?.id??tr('安装板','Mounting plate'),color:part?.color??'#398f86',
    settings:part?extrusionSettings(part):plateSettings(),plane:'XY',drawing:null});
  const state=history.get,params=()=>state().settings;
  const outlineLabels=en?['Rectangle','Capsule','Ellipse','Custom']:['矩形','长圆','椭圆','自绘'];
  const modes=en?['Solid plate','Open frame','Open tray']:['实心板','通框','带底盒'];
  const steps=en?['Sketch','Extrude','Hollow','Cut']:['草图','拉伸','内腔','开孔'];
  const views=en?['Plan','3D','Section']:['正视图','三维','剖面'];
  let step=0,review=false,mode='plan',index=0,activePoint=0,geometry=null,issue='',notice='',closing=false,saving=false;
  let gl=null,glFailed=false,redraw=0,dead=false,throughCut=true,sectionY=0;
  function el(tag,cls='',label=''){
    const n=document.createElement(tag);n.className=cls;n.textContent=label;return n;
  }
  function button(label,action,cls=''){
    const b=el('button',cls,label);b.type='button';b.addEventListener('click',action);return b;
  }
  function row(cls,...children){const r=el('div',cls);r.append(...children);return r;}
  const note=label=>el('p','cad-help',label);
  const mark=(b,active)=>b.setAttribute('aria-pressed',String(active));
  const dialog=el('dialog','v3-sketch'),title=el('h2','',tr('草图拉伸','Sketch extrusion'));
  dialog.setAttribute('aria-label',title.textContent);
  const undo=button(tr('撤销','Undo'),()=>time(false)),redo=button(tr('重做','Redo'),()=>time(true));
  const close=button('×',cancel,'cad-close');close.setAttribute('aria-label',tr('关闭','Close'));
  const head=row('cad-head',title,el('span','cad-placement',placement),row('cad-actions',undo,redo,close));
  const trail=el('nav','cad-trail');trail.setAttribute('aria-label',tr('建模步骤','Features'));
  const summaries=[];
  const features=steps.map((label,i)=>{
    const b=button('',()=>go(i)),detail=el('span','cad-detail');
    b.append(el('span','cad-index',String(i+1)),row('cad-name',el('strong','',label),detail));
    b.dataset.step=String(i);summaries.push(detail);trail.append(b);return b;
  });
  const viewButtons=['plan','3d','section'].map((v,i)=>button(views[i],()=>{mode=v;refresh();}));
  const whole=button('',()=>{review=!review;if(review&&step===0)mode='plan';refresh();},'cad-review');
  const reset=button(tr('斜视','Angle'),()=>gl?.reset()),front=button(tr('正面','Front'),()=>gl?.front());
  const toolbar=row('cad-toolbar',row('cad-switch',...viewButtons),front,reset,whole);
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.classList.add('cad-plan');svg.setAttribute('aria-label',tr('局部草图与尺寸','Local sketch and dimensions'));
  const canvas=el('canvas','cad-preview');canvas.tabIndex=0;canvas.setAttribute('aria-label',tr('三维预览，方向键旋转','3D preview, arrow keys rotate'));
  const blocked=el('span','cad-blocked');
  const surface=row('cad-surface-area',svg,canvas,blocked);
  const caption=el('div','cad-caption'),captionText=el('span');
  const sectionSwitch=button('',()=>{throughCut=!throughCut;refresh();},'cad-slice');
  caption.append(captionText,sectionSwitch);
  const metrics=el('div','cad-metrics');
  const stage=row('cad-stage',toolbar,surface,caption,metrics);
  const controls=el('section','cad-controls');
  const envelope=el('div','cad-envelope');caption.after(envelope);
  const info=el('span','cad-info');info.setAttribute('role','status');
  const save=button(edit?tr('保存修改','Save changes'):tr('创建部件','Create part'),()=>commit(false),'cad-primary');
  const cancelButton=button(tr('取消','Cancel'),cancel);
  const recover=button(tr('另存独立副本','Save as new part'),()=>commit(true));
  const resume=button(tr('继续编辑','Keep editing'),()=>{closing=false;refresh();});
  const discard=button(tr('放弃草图','Discard'),()=>dialog.close(),'cad-danger');
  const end=row('cad-foot',info,row('cad-actions',resume,discard,recover,cancelButton,save));
  dialog.append(head,trail,row('cad-body',stage,controls),end);
  const drawing=sketchDrawing({svg,tr,onDrag,onPick,onDimension});

  function change(fn,{rebuild=true,join}={}){
    try{history.change(fn,join);notice='';closing=false;}
    catch(error){notice=error.message;}
    if(rebuild)panel();refresh();
  }
  function time(forward){
    history.step(forward);notice='';closing=false;
    if(state().drawing){step=0;mode='plan';review=false;}
    else if(step===3&&params().mode==='frame'){step=2;}
    panel();refresh();
  }
  function cancel(){
    if(history.dirty()){closing=true;refresh();resume.focus();}
    else dialog.close();
  }
  function go(next){
    if(state().drawing&&next!==0)return;
    notice='';step=next;review=review&&step!==3;
    mode=next===0||next===3?'plan':glFailed?'section':'3d';
    history.split();panel();refresh();
  }
  function conflict(){return !controller.canKeepModelDraft(opening);}
  function canRecover(){
    const current=controller.getContext();
    return current.projectId===opening.projectId&&current.epoch===opening.epoch;
  }
  function commit(copy){
    refresh();
    if(issue||!geometry||saving||closing||review||state().drawing||!state().name.trim()||
       (copy?(!conflict()||!canRecover()):conflict()))return;
    saving=true;
    const value=state(),name=value.name.trim();
    let saved;
    try{
      saved=models.saveSketch({destination:copy?'new':destination,target,geometry,plane:value.plane,color:value.color,
        name:copy?name.slice(0,90)+tr(' · 副本',' · Copy'):name},copy?controller.getContext():opening);
    }catch(error){notice=error.message;saving=false;refresh();return;}
    dialog.close();onSaved(saved);
  }
  let sync=[];
  function field(label,control){
    const wrap=el('label','cad-field');
    control.setAttribute('aria-label',label);wrap.append(el('span','',label),control);return wrap;
  }
  function number(label,key,get,set,step=.1){
    const input=el('input');input.type='number';input.step=String(step);input.inputMode='decimal';
    input.dataset.value=key;
    sync.push(()=>{
      if(document.activeElement!==input){
        const n=get();input.value=Number.isFinite(n)?String(n):'';
      }
    });
    input.addEventListener('input',()=>change(d=>set(d,input.valueAsNumber),{rebuild:false,join:input}));
    input.addEventListener('change',history.split);
    return field(label,input);
  }
  function measure(label,key,delta){
    return number(label,key,()=>params()[key]??(key==='cornerMm'?0:''),(d,v)=>{d.settings[key]=v;},delta);
  }
  function toggle(label,key,checked,fn){
    const control=el('input');control.type='checkbox';control.checked=checked;control.dataset.value=key;
    const wrap=field(label,control);wrap.classList.add('cad-check');
    control.addEventListener('change',()=>change(d=>fn(d,control.checked)));
    return wrap;
  }
  function choose(keys,labels,current,select,cls=''){
    const group=el('div','cad-choose '+cls);
    for(const [i,k] of keys.entries()){
      const option=button(labels[i],()=>select(k));option.dataset.choice=k;
      mark(option,k===current);group.append(option);
    }
    return group;
  }
  function onDimension(key){
    if(key==='xMm'||key==='yMm'){
      const field=controls.querySelector('[data-value="'+key+'"]');field?.focus();field?.select();return;
    }
    const before=review;
    go(key==='depthMm'?1:0);
    if(before)review=false;
    if(params().clearanceMm!==undefined&&key!=='cornerMm')notice=tr('外形由机身尺寸决定，可在“内腔”中取消固定。','Body size drives the outside. Unlock it under Hollow.');
    mode='plan';refresh();
    const input=controls.querySelector('[data-value="'+key+'"]');
    input?.focus();input?.select();
  }
  function panel(){
    const oldTop=controls.scrollTop,previous=controls.dataset.step;
    controls.dataset.step=String(step);controls.replaceChildren();sync=[];
    const headings=en?['Outline dimensions','Plane and depth','Shell type','Position and symmetry']:['轮廓尺寸','方向与深度','成形方式','孔位与对称'];
    const label=el('h3','',state().drawing?tr('绘制轮廓','Trace outline'):headings[step]);
    controls.append(row('cad-controls-title',label,el('span','',tr('单位 mm','Units mm'))));
    [sketchPanel,extrudePanel,hollowPanel,cutsPanel][step]();
    sync.forEach(fn=>fn());
    controls.scrollTop=previous===String(step)?oldTop:0;
  }

  function sketchPanel(){
    const s=params(),d=state();
    if(d.drawing){drawPanel();return;}
    const name=el('input');name.value=d.name;name.maxLength=100;
    name.addEventListener('input',()=>change(v=>{v.name=name.value;},{rebuild:false,join:name}));
    name.addEventListener('blur',history.split);
    const color=el('input');color.type='color';color.value=d.color;
    color.addEventListener('input',()=>change(v=>{v.color=color.value;},{rebuild:false,join:color}));
    controls.append(row('cad-identity',field(tr('部件名称','Part name'),name),field(tr('颜色','Color'),color)));
    if(!edit&&device?.length===3&&device.every(n=>n>=.5&&n<990)){
      const preset=button('',()=>change(v=>{
        v.settings=deviceSettings(device);v.name=tr('设备外壳','Device tray');
        mode='plan';review=false;
      }),'cad-use-device');
      preset.append(el('strong','',tr('按设备尺寸做外壳','Start from device size')),el('span','',[deviceName,dimensions(device)].filter(Boolean).join(' · ')));
      controls.append(preset);
    }
    controls.append(choose(OUTLINES,outlineLabels,s.outline,k=>change(v=>{
      if(k==='polygon'){beginDrawing(v);return;}
      const p=v.settings;
      p.outline=k;delete p.pointsMm;
      if(k==='rectangle')p.cornerMm??=clean(Math.min(4,p.widthMm/6,p.heightMm/6));
      else delete p.cornerMm;
    }),'cad-outlines'));
    const fit=s.clearanceMm!==undefined;
    controls.append(row('cad-pair',
      measure(fit?tr('机身宽度','Body width'):tr('外宽','Width'),'widthMm'),
      measure(fit?tr('机身高度','Body height'):tr('外高','Height'),'heightMm')));
    if(s.outline==='rectangle')controls.append(measure(tr('轮廓圆角半径','Corner radius'),'cornerMm'));
    if(s.outline==='polygon'){
      controls.append(button(tr('调整顶点','Adjust vertices'),()=>change(beginDrawing)),
        note(tr('改宽高会按比例缩放轮廓。孔位相对中心保持不变。','Resizing scales the outline. Cut coordinates stay relative to the centre.')));
    }
    if(fit){
      controls.append(measure(tr('单侧间隙','Side clearance'),'clearanceMm'),
        note(tr('外宽 = 机身宽 + 2 ×（间隙 + 壁厚）。虚线表示机身外接矩形。只借用尺寸，不绑定设备，圆角与接口需另行核对。',
          'Outer width = body width + 2 × (gap + wall). Dashes mark the body bounds. Dimensions only. Check corners and ports.')));
    }else if(s.outline==='capsule')controls.append(note(tr('较短边决定两端圆弧的直径。','The shorter side sets the diameter of the round ends.')));
    else if(s.outline==='rectangle')controls.append(note(tr('圆角只作用于四个平面转角，填 0 保留直角。','Round the four outline corners. Use 0 for square corners.')));
    controls.append(button(tr('下一步 · 拉伸','Next · Extrude'),()=>go(1),'cad-next'));
  }
  function extrudePanel(){
    const s=params(),fit=s.clearanceMm!==undefined;
    if(!edit){
      controls.append(el('strong','',tr('起始平面','Starting plane')),
        choose(['XY','XZ','YZ'],en?['Front XY','Top XZ','Side YZ']:['正面 XY','顶面 XZ','侧面 YZ'],state().plane,
          key=>change(d=>{d.plane=key;})));
    }
    const normal=edit?tr('部件 +Z','part +Z'):{XY:'+Z',XZ:'+Y',YZ:'+X'}[state().plane];
    controls.append(measure(fit?tr('机身厚度','Body thickness'):tr('拉伸深度','Extrusion depth'),'depthMm'));
    if(fit)controls.append(note(tr('拉伸深度 = 机身厚度 + 底厚。','Depth = body thickness + floor.')));
    controls.append(note(tr('沿 '+normal+' 方向拉伸，原点在厚度中间。此处预览用部件自身坐标。装配后可在“位置与转角”中转动。',
      'Extrude towards '+normal+', centred about the plane. Preview uses local axes. Adjust the pose after insertion.')));
    controls.append(button(tr('下一步 · 内腔','Next · Hollow'),()=>go(2),'cad-next'));
  }
  function hollowPanel(){
    const s=params();
    if(s.outline==='polygon'){
      controls.append(note(tr('自绘轮廓可拉伸为实心板、开孔和开槽。做盒体请选矩形、长圆或椭圆。',
        'Custom outlines form plates with holes or slots. Use a rectangle, capsule or ellipse for a tray.')));
    }else{
      controls.append(choose(BUILDS,modes,s.mode,key=>change(v=>{
        if(key==='frame'&&v.settings.holes?.some(h=>!h.suppressed))throw new RangeError(tr('请先停用或移除底面孔组，或保留有底的形状。','Suppress or remove the cuts first, or keep a floor.'));
        v.settings=withMode(v.settings,key);
      })));
      if(s.mode!=='solid'){
        controls.append(row('cad-pair',measure(tr('壁厚','Wall'),'wallMm'),
          ...(s.mode==='tray'?[measure(tr('底厚','Floor'),'floorMm')]:[])));
        if(s.mode==='tray'){
          controls.append(toggle(tr('固定机身尺寸','Keep body size'),'reference',s.clearanceMm!==undefined,(v,enabled)=>{
            v.settings=withReference(v.settings,enabled,en);
          }));
          if(s.clearanceMm!==undefined)controls.append(measure(tr('单侧间隙','Side clearance'),'clearanceMm'));
          controls.append(note(s.clearanceMm!==undefined?
            tr('改壁厚时向外加厚，机身尺寸保持不变。','Wall changes grow outward, preserving the body size.'):
            tr('外形尺寸固定。加厚会缩小内腔。','Outside size is fixed. Thicker walls shrink the pocket.')));
        }else controls.append(note(tr('通框两面敞开，没有底板。','A frame is open through both faces.')));
        if(s.outline==='ellipse')controls.append(note(tr('椭圆壁厚沿长短轴量取，弧面法向厚度会变化。','Wall is measured at both ellipse axes. Normal thickness varies.')));
      }else controls.append(note(tr('实心板适合底座和支架。通框两面敞开，带底盒保留底板。','Use solid plates for bases and brackets. A frame is open, a tray keeps its floor.')));
    }
    if(s.mode!=='frame')controls.append(button(tr('下一步 · 开孔','Next · Cut'),()=>go(3),'cad-next'));
  }
  function cutsPanel(){
    const s=params(),cuts=s.holes??[];
    if(s.mode==='frame'){
      controls.append(note(tr('通框没有底面。请回到内腔，选择实心板或带底盒。','Frames have no floor. Choose a solid or tray under Hollow.')),
        button(tr('返回内腔','Back to hollow'),()=>go(2)));
      return;
    }
    const add=button(tr('添加孔组','Add cut'),()=>change(v=>{
      const p=v.settings,base=extrusionPart({...p,holes:[]},en);
      const hole=initialCut({...base,profile:{...base.profile,holes:p.holes}});
      p.holes??=[];index=p.holes.length;p.holes.push(hole);mode='plan';
    }));
    add.disabled=cuts.length>=MAX_CUT_GROUPS;
    if(!cuts.length){
      controls.append(note(tr('可穿透实心板或盒底。先添加一组，再点图放置孔心。也可以输入相对中心的精确偏移。','Cut the plate or tray floor. Add a group, then click to place it or enter offsets from the centre.')),add);
      return;
    }
    index=scope(index,cuts.length-1);
    const groups=cuts.map((_,i)=>{
      const tab=button(String(i+1),()=>{index=i;panel();refresh();});
      if(cuts[i].suppressed)tab.classList.add('is-suppressed');
      tab.setAttribute('aria-label',tr('孔组 ','Cut ')+(i+1)+(cuts[i].suppressed?tr(' 已停用',' suppressed'):''));mark(tab,index===i);return tab;
    });
    controls.append(row('cad-groups',...groups,add));
    const hole=cuts[index],slot=hole.lengthMm!==undefined;
    const access=d=>d.settings.holes[index];
    const enabled=toggle(tr('启用本组','Enable group'),'enabled',!hole.suppressed,(d,on)=>{
      if(on)delete access(d).suppressed;else access(d).suppressed=true;
    });
    const remove=button(tr('移除本组','Remove group'),()=>change(v=>{
      v.settings.holes.splice(index,1);if(!v.settings.holes.length)delete v.settings.holes;
    }),'cad-danger');
    if(hole.suppressed){
      controls.append(row('cad-pair',enabled,remove),note(tr('本组已停用，位置和尺寸仍保留。重新启用时将检查碰壁和重叠。','This cut group is suppressed. Values are retained. Re-enabling will check for intersections.')));
      return;
    }
    const length=(label,key)=>number(label,key,()=>access(state())[key],(d,v)=>{access(d)[key]=v;});
    const flag=(label,k)=>toggle(label,k,!!hole[k],(d,checked)=>{
      const h=access(d),axis=k==='mirrorX'?'xMm':'yMm';
      if(!checked){delete h[k];return;}
      h[k]=true;
      if(h[axis]===0&&geometry)h[axis]=clean(geometry.sizeM[axis==='xMm'?0:1]*250);
    });
    function coordinate(axis,mirror){
      if(!hole[mirror])return length(tr('中心 ','Centre ')+axis[0].toUpperCase(),axis);
      const sign=hole[axis]<0?-1:1;
      return number(tr('孔距 ','Pitch ')+axis[0].toUpperCase(),axis,()=>Math.abs(access(state())[axis]*2),
        (d,v)=>{access(d)[axis]=v<0?NaN:sign*v/2;});
    }
    controls.append(choose(['hole','horizontal','vertical'],en?['Round','Slot X','Slot Y']:['圆孔','横槽','竖槽'],
      slot?(hole.vertical?'vertical':'horizontal'):'hole',key=>change(v=>{
        const cut=access(v);
        if(key==='hole')delete cut.lengthMm;
        else cut.lengthMm??=clean(2*cut.diameterMm);
        if(key==='vertical')cut.vertical=true;else delete cut.vertical;
      })));
    controls.append(row('cad-pair',coordinate('xMm','mirrorX'),coordinate('yMm','mirrorY')),
      row('cad-pair',length(slot?tr('槽宽','Slot width'):tr('孔径','Diameter'),'diameterMm'),
        ...(slot?[length(tr('槽总长','Slot length'),'lengthMm')]:[])));
    controls.append(row('cad-pair',flag(tr('左右对称','Mirror X'),'mirrorX'),flag(tr('上下对称','Mirror Y'),'mirrorY')));
    const center=button(tr('居中','Centre'),()=>change(d=>{access(d).xMm=0;access(d).yMm=0;}));
    center.disabled=!!(hole.mirrorX||hole.mirrorY);
    controls.append(row('cad-pair',enabled,center),remove,note(tr('从轮廓中心量起。启用对称后，直接填写两个孔心之间的距离。','Offsets start at the centre. For mirrored cuts enter the centre-to-centre pitch.')));
  }

  function beginDrawing(d){
    const p=d.settings;
    const source=p.outline==='polygon'?extrusionSettings(extrusionPart(p,en)).pointsMm:[];
    const span=Math.max(10,Number.isFinite(p.widthMm)?p.widthMm:60,Number.isFinite(p.heightMm)?p.heightMm:36);
    const unit=span>300?5:span<20?.1:1;
    const w=Math.ceil(span*.65/unit)*2*unit;
    d.drawing={points:source,span:[w,w],unit};
    activePoint=0;mode='plan';review=false;
  }
  function finishDrawing(){
    change(d=>{
      const {points}=d.drawing;
      const p=d.settings;
      const settings={outline:'polygon',mode:'solid',pointsMm:points,depthMm:p.depthMm,
        ...(p.holes?.length?{holes:p.holes}:{})};
      // Validate the perimeter first. Existing cuts stay editable if the
      // new outline crosses one of them.
      const built=extrusionPart({...settings,holes:[]},en);
      const {pointsMm,widthMm,heightMm}=extrusionSettings(built);
      d.settings={...settings,pointsMm,widthMm,heightMm};d.drawing=null;
    });
  }
  function drawPanel(){
    const {points,unit}=state().drawing;
    activePoint=scope(activePoint,points.length-1);
    controls.append(note(tr('点网格添加顶点，拖动可微调。沿边界依次连线，再点第一个点闭合。','Click for a vertex, drag to adjust. Trace the boundary and click the first point to close.')));
    const snap=choose([.1,.5,1,5],['0.1','0.5','1','5'],unit,n=>change(d=>{d.drawing.unit=n;}));
    controls.append(el('strong','',tr('吸附步长','Snap step')),snap);
    if(points.length){
      const ids=points.map((_,i)=>i);
      const selector=el('select');
      for(const i of ids){const item=el('option','',tr('顶点 ','Vertex ')+(i+1));item.value=String(i);selector.append(item);}
      selector.value=String(activePoint);
      selector.addEventListener('change',()=>{activePoint=Number(selector.value);panel();refresh();});
      const coord=(key,i)=>number(key,key,()=>state().drawing.points[activePoint][i],
        (d,v)=>{d.drawing.points[activePoint][i]=v;});
      controls.append(row('cad-pair',selector,button(tr('删除顶点','Remove'),()=>change(d=>{d.drawing.points.splice(activePoint,1);}))),
        row('cad-pair',coord('X',0),coord('Y',1)));
      selector.setAttribute('aria-label',tr('选中顶点','Selected vertex'));
    }
    const addPoint=button(tr('添加顶点','Add vertex'),()=>change(d=>{
      const poly=d.drawing.points;
      const [x,y]=poly.at(-1)??[-d.drawing.unit,0];
      activePoint=poly.length;poly.push([clean(x+d.drawing.unit),y]);
    }));
    addPoint.disabled=points.length>=MAX_VERTICES;
    controls.append(addPoint);
    const finish=button(tr('闭合轮廓','Close outline'),finishDrawing,'cad-next');
    finish.disabled=points.length<3;
    const back=button(tr('退出绘制','Stop drawing'),()=>change(d=>{d.drawing=null;}));
    controls.append(row('cad-pair',finish,back),note(tr('闭合后以外接矩形中心为原点，生成实心板。可开孔，暂不做内腔。','The outline is centred on close. Custom plates accept cuts, without a pocket.')));
  }
  function snap(point){
    const unit=state().drawing?.unit??.1;
    return point.map(n=>clean(Math.round(n/unit)*unit));
  }
  function moveCut(v,cut,xy){
    const [i,sx,sy]=cut??[index,1,1];
    index=i;
    const hole=v.settings.holes[i];
    hole.xMm=sx*xy[0];hole.yMm=sy*xy[1];
  }
  function onPick({vertex,cut},point){
    if(state().drawing){
      if(vertex===0&&state().drawing.points.length>=3){finishDrawing();return;}
      if(vertex!==null){activePoint=vertex;panel();refresh();return;}
      if(state().drawing.points.length>=MAX_VERTICES){notice=tr('最多 24 个顶点。','Use at most 24 vertices.');refresh();return;}
      change(d=>{activePoint=d.drawing.points.length;d.drawing.points.push(snap(point));});
    }else if(cut){index=cut[0];panel();refresh();}
    else if(params().holes?.[index]&&!params().holes[index].suppressed)change(v=>moveCut(v,cut,snap(point)));
  }
  function onDrag(gesture,point){
    const {vertex,cut}=gesture;
    const select=vertex!==null?activePoint!==vertex:cut?.[0]!==index;
    change(v=>{
      if(vertex!==null){activePoint=vertex;v.drawing.points[vertex]=snap(point);}
      else moveCut(v,cut,snap(point));
    },{join:gesture,rebuild:select});
  }
  function draw(){
    redraw=0;
    if(dead||!dialog.open)return;
    const stage=review?step:3;
    const in3d=mode==='3d';
    svg.style.display=in3d?'none':'block';canvas.hidden=!in3d;
    reset.hidden=front.hidden=!in3d;
    blocked.hidden=!!geometry||!!state().drawing;
    blocked.textContent=tr('请先修正标出的尺寸','Check dimensions before previewing');
    if(in3d){
      try{
        gl??=sketchPreview(canvas);
        gl.render(!geometry||issue?null:{...geometry,color:state().color,finish:part?.finish??'satin',opacity:part?.opacity??1},stage);
        blocked.hidden=!!geometry&&!issue;
      }catch{
        glFailed=true;mode='plan';notice=tr('三维预览不可用，已返回草图。','3D unavailable. Showing the plan.');
        refresh();
      }
    }else{
      drawing.render({part:geometry,mode,sectionY,step:stage,drawing:state().drawing,activePoint,activeCut:index,editingCuts:step===3,invalid:!!issue});
    }
  }
  function schedule(){if(!redraw&&!dead)redraw=win.requestAnimationFrame(draw);}
  function read(){
    issue='';geometry=null;
    if(state().drawing)return;
    try{geometry=extrusionPart(params(),en,part);}
    catch(error){
      issue=error.message;
      // Keep a faulty cut draggable. The invalid preview is never meshed,
      // exported or written, and metrics remain blank.
      const s=params();
      if(step===3&&mode==='plan'&&s.holes?.length){
        try{
          const fallback=extrusionPart({...s,holes:[]},en);
          if(s.holes.every(h=>[h.xMm,h.yMm,h.diameterMm,h.lengthMm??h.diameterMm].every(x=>Number.isFinite(x)&&Math.abs(x)<=1000)&&h.diameterMm>0&&(!('lengthMm'in h)||h.lengthMm>=h.diameterMm)))
            geometry={...fallback,profile:{...fallback.profile,holes:s.holes}};
        }catch{}
      }
    }
  }
  function metric(label,value){
    return row('cad-metric',el('span','',label),el('strong','',value));
  }
  function refresh(){
    if(saving||dead)return;
    sync.forEach(fn=>fn());
    const d=state(),s=d.settings,draw=!!d.drawing,conflicted=conflict();
    read();
    if(draw||review&&step===0)mode='plan';
    const cuts=s.holes?.reduce((n,h)=>h.suppressed?n:n+(h.mirrorX?2:1)*(h.mirrorY?2:1),0)??0;
    const holeLabel=cuts?cuts+tr(' 个贯穿孔',' through cuts'):s.holes?.length?tr('孔组已停用','Cuts off'):tr('无开孔','No cuts');
    const labels=[draw?tr('正在绘制','Drawing'):outlineLabels[OUTLINES.indexOf(s.outline)],
      mm(geometry?.sizeM[2]*1000)+' mm',modes[BUILDS.indexOf(s.mode)],holeLabel];
    for(const [i,b] of features.entries()){
      summaries[i].textContent=labels[i];
      b.disabled=draw&&i!==0;
      b.classList.toggle('is-pending',review&&i>step);
      if(step===i)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current');
    }
    viewButtons.forEach((b,i)=>{
      mark(b,mode===['plan','3d','section'][i]);
      b.disabled=i!==0&&(draw||review&&step===0||i===1&&glFailed);
    });
    undo.disabled=!history.canUndo();redo.disabled=!history.canRedo();
    whole.hidden=step===3||draw;mark(whole,review);
    whole.textContent=review?tr('返回完整结果','Show result'):tr('只看到这一步','Show to here');
    dialog.dataset.review=String(review);
    const crosses=!issue&&geometry&&(!review||step>=2)&&bodyEnvelope(geometry)==='touches-or-crosses';
    envelope.hidden=!crosses;
    envelope.textContent=crosses?tr('机身外接矩形碰到内壁。请检查转角或增加间隙。','Reference rectangle reaches the wall. Check corners or increase clearance.'):'';
    stage.classList.toggle('has-warning',!!crosses);
    metrics.replaceChildren();
    if(draw){
      const {points}=d.drawing;
      metrics.append(metric(tr('顶点','Vertices'),points.length+' / '+MAX_VERTICES),
        metric(tr('吸附','Snap'),d.drawing.unit+' mm'));
      const pt=points[activePoint];
      if(pt)metrics.append(metric('X, Y',pt.map(mm).join(', ')+' mm'));
    }else if(geometry&&!issue){
      const [w,h,z]=geometry.sizeM.map(n=>n*1000);
      metrics.append(metric(tr('外形','Outside'),dimensions([w,h,z])));
      if(s.wallMm&&(!review||step>=2))
        metrics.append(metric(tr('内腔','Inside'),dimensions([w-2*s.wallMm,h-2*s.wallMm,z-(s.floorMm??0)])));
      if(!review&&cuts){
        const n=s.holes[index]&&!s.holes[index].suppressed?s.holes[index]:s.holes.find(h=>!h.suppressed);
        const pitch=[...(n.mirrorX?[Math.abs(2*n.xMm)]:[]),...(n.mirrorY?[Math.abs(2*n.yMm)]:[])];
        metrics.append(metric(pitch.length?tr('孔距','Pitch'):tr('孔径','Diameter'),dimensions(pitch.length?pitch:[n.diameterMm])));
      }
    }
    const active=s.holes?.[index];
    const slice=!!geometry&&!issue&&mode==='section'&&!review&&!!active&&!active.suppressed&&active.yMm!==0;
    sectionY=slice&&throughCut?active.yMm:0;
    sectionSwitch.hidden=!slice;
    sectionSwitch.textContent=throughCut?tr('切到中心','Centre'):tr('穿过孔心','Through cut');
    captionText.textContent=draw?tr('顺着外轮廓点选，点首点闭合。','Trace the outline and click the first point to close.'):
      mode==='section'?(sectionY?tr('孔组 '+(index+1)+' · Y = '+mm(sectionY)+' mm','Cut '+(index+1)+' · Y = '+mm(sectionY)+' mm'):
        tr('中心剖面 · Y = 0','Centre section · Y = 0')):
      mode==='3d'?tr('拖动旋转 · 滚轮缩放 · 方向键旋转','Drag or use arrows to orbit · Scroll to zoom'):
      step===3&&active?.suppressed?tr('本组已停用','Cut group off'):
      step===3&&cuts?tr('点图定位 · 拖动孔心 · 数值相对中心','Click to place · Drag a cut · Offsets from centre'):
      tr('局部 XY · 点尺寸可修改，原点在零件中心。','Local XY · Click a dimension to edit · Origin at centre');
    const problem=conflicted?(canRecover()?tr('模型已被修改。草稿仍保留，可另存为独立部件。','Model changed. Draft kept. Save as a new independent part.'):
      tr('项目或会话已切换，不能写入当前草稿。','Project or session changed. This draft cannot be applied.')):
      issue||notice||(!d.name.trim()?tr('请填写部件名称。','Give this part a name.'):'');
    info.textContent=closing?tr('放弃本次输入？已保存的项目不受影响。','Discard this draft? The project stays unchanged.'):
      problem||(review?tr('回看中，仅显示到“'+steps[step]+'”。','Reviewing up to '+steps[step]+'.'):
      draw?tr('闭合后才能拉伸','Close the outline to extrude'):tr('预览中 · 尚未写入项目','Preview · no project changes'));
    info.classList.toggle('is-error',!!problem&&!closing&&problem!==notice);
    resume.hidden=discard.hidden=!closing;cancelButton.hidden=closing;
    recover.hidden=closing||!conflicted||!canRecover();
    save.hidden=closing||conflicted;
    save.disabled=recover.disabled=!!issue||!geometry||review||!d.name.trim();
    if(edit&&!history.dirty())save.disabled=true;
    schedule();
  }
  dialog.addEventListener('cancel',e=>{e.preventDefault();cancel();});
  dialog.addEventListener('keydown',event=>{
    if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='z'&&!event.target.matches('input,textarea')){
      event.preventDefault();time(event.shiftKey);
    }
  });
  document.body.append(dialog);dialog.showModal();
  const observer=new win.ResizeObserver(schedule);
  observer.observe(surface);
  function dispose(){
    if(dead)return;dead=true;
    observer.disconnect();if(redraw)win.cancelAnimationFrame(redraw);
    gl?.dispose();dialog.remove();
  }
  dialog.addEventListener('close',dispose,{once:true});
  panel();refresh();
  return {refresh,dispose,active:()=>dialog.open&&!dead&&!saving};
}
