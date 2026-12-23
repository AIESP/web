import {OBSERVER_FOV_MIN,OBSERVER_FOV_MAX} from './viewer-observer-camera.js';

const styledDocuments=new WeakSet();
let sequence=0;
const MOVE_KEYS=new Set(['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','ShiftLeft','ShiftRight','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']);
const directions={forward:{forward:1},backward:{forward:-1},left:{right:-1},right:{right:1},up:{up:1},down:{up:-1}};
const stop=event=>{event.preventDefault();event.stopImmediatePropagation();};
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));

/**
 * The regular orbit/pan/pinch router remains with the scene owner. Only free
 * flight installs capture handlers on the canvas. isEnabled(event) must also
 * reject object/gizmo/device input ownership before free-flight captures it.
 * onChange(view,{reason,mode}) asks the owner to render; no firmware APIs exist.
 */
export function createViewerObserverControls({canvas,mount,cameraController,isEnabled=()=>true,onChange=()=>{},onError=()=>{},getEditMode=null,onEditModeChange=()=>{},canEdit=()=>false,
  onModeChange=()=>{},onFit=()=>cameraController.fit(),onFront=null,getCourseControls=()=>null,tr=zh=>zh}={}) {
  if(!canvas?.ownerDocument||!mount?.append||!cameraController?.getView)throw new TypeError('Observer controls require a canvas, mount and camera controller.');
  const doc=canvas.ownerDocument,win=doc.defaultView;
  if(!styledDocuments.has(doc)&&doc.head){
    const sheet=doc.createElement('link');sheet.rel='stylesheet';sheet.href=new URL('./viewer-observer-controls.css',import.meta.url).href;
    sheet.dataset.viewerObserverControls='';doc.head.append(sheet);styledDocuments.add(doc);
  }
  const element=(tag,text,className)=>{const node=doc.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;};
  const toolbar=element('div',undefined,'viewer-observer-controls');toolbar.setAttribute('role','group');toolbar.setAttribute('aria-label',tr('观察相机控制','Observer camera controls'));
  const commands=element('div',undefined,'viewer-observer-commands'),pad=element('div',undefined,'viewer-observer-fly-pad');
  const fovLabel=element('div',undefined,'viewer-observer-fov'),range=element('input'),number=element('input');
  const fovId=`viewer-observer-fov-${++sequence}`;
  range.id=fovId;
  const fovName=tr('观察相机 FOV','Observer camera FOV');
  Object.assign(range,{type:'range',min:String(OBSERVER_FOV_MIN),max:String(OBSERVER_FOV_MAX),step:'1'});
  Object.assign(number,{type:'number',min:String(OBSERVER_FOV_MIN),max:String(OBSERVER_FOV_MAX),step:'1',inputMode:'decimal'});
  range.setAttribute('aria-label',fovName);number.setAttribute('aria-label',tr('观察视场角数值','Observer FOV value'));
  fovLabel.title=tr('仅改变观察视角，不影响设备摄像头。','Changes the observer view, independently of mounted cameras.');
  const lensName=element('label','FOV');
  lensName.setAttribute('for',fovId);
  fovLabel.append(lensName,range,number,element('span','°'));
  const hint=element('span',undefined,'viewer-observer-hint');
  toolbar.append(commands,fovLabel,pad,hint);mount.append(toolbar);

  let disposed=false,free=false,lastMode='orbit',lastContext=null,drag=null,frame=null,lastTick=0,captureOff=null,restore=null;
  const keys=new Set(),listeners=[];
  const listen=(target,type,handler,options,list=listeners)=>{target.addEventListener(type,handler,options);list.push(()=>target.removeEventListener(type,handler,options));};
  const report=error=>onError(error instanceof Error?error:new Error(String(error)));
  const available=event=>{
    if(disposed)return false;
    try{return isEnabled(event)!==false;}catch(error){report(error);return false;}
  };
  const enabled=event=>!doc.hidden&&available(event);
  const viewDistance=()=>{
    const view=cameraController.getView(),distance=Math.hypot(...view.eyeMm.map((value,axis)=>value-view.targetMm[axis]));
    return Number.isFinite(distance)&&distance>0?distance:1;
  };
  // The course already has its own metre-based navigator. Share these controls
  // without installing another pointer/keyboard router on the same canvas.
  function changed(reason) {
    sync();
    if(!getCourseControls())onChange(cameraController.getView(),{reason,mode:free?'free':'orbit'});
  }
  function act(reason,work) {
    if(!enabled())return false;
    try{
      const result=work();
      if(result?.then){void Promise.resolve(result).then(value=>{if(!disposed&&value!==false)changed(reason);}).catch(report);return true;}
      if(result!==false)changed(reason);else sync();return result!==false;
    }catch(error){report(error);sync();return false;}
  }
  function button(title,action,group=commands,aria=title) {
    const node=element('button',title);node.type='button';node.title=aria;node.setAttribute('aria-label',aria);
    listen(node,'click',event=>{event.preventDefault();action();});group.append(node);return node;
  }
  const chooseMode=(editMode,mode)=>{
    if(getEditMode&&!getCourseControls())onEditModeChange(editMode);
    setMode(mode);
  };
  const orbitButton=button(tr(getEditMode?'观察':'环绕',getEditMode?'Observe':'Orbit'),()=>chooseMode('observe','orbit'));
  const moveButton=getEditMode?button(tr('移动部件','Move part'),()=>chooseMode('move','orbit')):null;
  const rotateButton=getEditMode?button(tr('旋转部件','Rotate part'),()=>chooseMode('rotate','orbit')):null;
  const freeButton=button(tr('自由飞行','Free flight'),()=>setMode(free?'orbit':'free'));
  const frontButton=button(tr('正面','Front'),()=>act('front',onFront));
  const fitButton=button(tr('适应','Fit'),()=>act('fit',getCourseControls()?.fit??onFit));
  const step=action=>act('move',()=>{
    const course=getCourseControls();
    return course?course.move(action):cameraController.move({...directions[action],distanceMm:viewDistance()*.07});
  });
  const zoom=closer=>act(closer?'zoom-in':'zoom-out',()=>{
    const course=getCourseControls(),factor=closer?.8:1.25;
    if(course)return course.zoom(factor);
    return free?cameraController.move({forward:closer?1:-1,distanceMm:viewDistance()*.12}):cameraController.dolly(factor);
  });
  const zoomOut=button('−',()=>zoom(false),commands,tr('缩小观察画面','Zoom out observer'));
  const zoomIn=button('+',()=>zoom(true),commands,tr('放大观察画面','Zoom in observer'));
  for(const [id,node] of Object.entries({observe:orbitButton,move:moveButton,rotate:rotateButton,fly:freeButton,front:frontButton,fit:fitButton,out:zoomOut,in:zoomIn})){
    if(node)node.dataset.viewAction=id;
  }
  for(const [action,zh,en] of [['forward','前','Forward'],['backward','后','Backward'],['left','左','Left'],['right','右','Right'],['up','上升','Ascend'],['down','下降','Descend']])button(tr(zh,en),()=>step(action),pad);
  const readFov=()=>getCourseControls()?.fov??cameraController.getView().fov;
  const applyFov=value=>act('fov',()=> (getCourseControls()??cameraController).setFov(value));
  const paintFov=()=>{
    const value=readFov();
    range.value=String(value);range.setAttribute('aria-valuetext',`${value}°`);
    if(doc.activeElement!==number)number.value=String(value);
  };
  listen(range,'input',()=>applyFov(range.valueAsNumber));
  const applyNumber=()=>{
    const value=number.valueAsNumber;
    if(Number.isFinite(value))applyFov(clamp(value,OBSERVER_FOV_MIN,OBSERVER_FOV_MAX));
    number.value=String(readFov());
  };
  listen(number,'change',applyNumber);
  listen(number,'keydown',event=>{if(event.key==='Enter'){event.preventDefault();applyNumber();}});

  function releaseDrag() {
    if(!drag)return;
    const id=drag.id;drag=null;
    if(captureOff)canvas.style.cursor='grab';
    try{if(canvas.hasPointerCapture?.(id))canvas.releasePointerCapture(id);}catch{}
  }
  function release() {
    keys.clear();
    if(frame!==null)win.cancelAnimationFrame(frame);
    frame=null;lastTick=0;releaseDrag();
  }
  const difference=(positive,negative)=>Number(keys.has(positive))-Number(keys.has(negative));
  const motion=()=>[difference('KeyW','KeyS'),difference('KeyD','KeyA'),difference('KeyE','KeyQ'),difference('ArrowRight','ArrowLeft'),difference('ArrowDown','ArrowUp')];
  function tick(time) {
    frame=null;
    if(!captureOff||!enabled()){release();sync();return;}
    const axes=motion();if(!axes.some(Boolean))return;
    const elapsed=clamp((time-lastTick)/1000,0,.075);lastTick=time;
    if(elapsed>0){
      const [forward,right,up,lookX,lookY]=axes;
      let moved=false;
      if(lookX||lookY)moved=cameraController.look({dx:lookX*95*elapsed/.18,dy:lookY*95*elapsed/.18})||moved;
      if(forward||right||up)moved=cameraController.move({forward,right,up,distanceMm:viewDistance()*.8*elapsed*(keys.has('ShiftLeft')||keys.has('ShiftRight')?3:1)})||moved;
      if(moved)changed('flight');
    }
    if(captureOff&&motion().some(Boolean)&&frame===null)frame=win.requestAnimationFrame(tick);
  }
  function schedule() {
    if(frame!==null||!motion().some(Boolean))return;
    lastTick=win.performance.now();frame=win.requestAnimationFrame(tick);
  }
  function usable(event) {
    if(!captureOff||!free||event.defaultPrevented||!enabled(event)){release();return false;}
    return true;
  }
  function keydown(event) {
    if(!usable(event))return;
    if(event.code==='Tab'||event.altKey||event.ctrlKey||event.metaKey||event.isComposing){release();return;}
    stop(event);
    if(event.code==='Escape'){setMode('orbit');return;}
    if(MOVE_KEYS.has(event.code)){keys.add(event.code);schedule();}
  }
  function keyup(event) {
    if(!usable(event))return;
    keys.delete(event.code);
    if(event.code!=='Tab'&&!event.altKey&&!event.ctrlKey&&!event.metaKey)stop(event);
    if(!motion().some(Boolean)&&frame!==null){win.cancelAnimationFrame(frame);frame=null;}
  }
  function pointerdown(event) {
    if(!usable(event))return;
    stop(event);
    if(event.button!==0||drag)return;
    canvas.focus({preventScroll:true});
    drag={id:event.pointerId,x:event.clientX,y:event.clientY};canvas.style.cursor='grabbing';
    try{canvas.setPointerCapture(event.pointerId);}catch{}
  }
  function pointermove(event) {
    if(!usable(event))return;
    stop(event);
    if(drag?.id!==event.pointerId)return;
    const dx=event.clientX-drag.x,dy=event.clientY-drag.y;drag.x=event.clientX;drag.y=event.clientY;
    if(cameraController.look({dx,dy}))changed('look');
  }
  function pointerup(event) {
    if(!captureOff||drag?.id!==event.pointerId)return;
    stop(event);releaseDrag();
  }
  function wheel(event) {
    if(!usable(event)||!event.deltaY)return;
    stop(event);
    const unit=event.deltaMode===1?16:event.deltaMode===2?canvas.clientHeight||500:1;
    const scale=clamp(Math.abs(event.deltaY)*unit*.0015,.001,.6);
    if(cameraController.move({forward:event.deltaY<0?1:-1,distanceMm:viewDistance()*scale}))changed('flight-wheel');
  }
  function attach() {
    if(captureOff)return;
    captureOff=[];restore={cursor:canvas.style.cursor,touchAction:canvas.style.touchAction,tabindex:canvas.getAttribute('tabindex')};
    if(canvas.tabIndex<0)canvas.tabIndex=0;
    canvas.style.cursor='grab';canvas.style.touchAction='none';
    const options={capture:true,passive:false};
    for(const [type,handler] of [['keydown',keydown],['keyup',keyup],['pointerdown',pointerdown],['pointermove',pointermove],['pointerup',pointerup],['pointercancel',pointerup],['lostpointercapture',pointerup],['wheel',wheel]])listen(canvas,type,handler,options,captureOff);
    for(const type of ['click','dblclick','contextmenu'])listen(canvas,type,event=>{if(usable(event))stop(event);},options,captureOff);
    listen(canvas,'blur',release,undefined,captureOff);listen(win,'blur',release,undefined,captureOff);
    listen(win,'pagehide',()=>{release();detach();},undefined,captureOff);
  }
  function detach() {
    if(!captureOff)return;
    release();for(const off of captureOff)off();captureOff=null;
    canvas.style.cursor=restore.cursor;canvas.style.touchAction=restore.touchAction;
    if(restore.tabindex===null)canvas.removeAttribute('tabindex');else canvas.setAttribute('tabindex',restore.tabindex);
    restore=null;
  }
  function sync() {
    if(disposed)return false;
    // Hiding this sibling changes the observed canvas height. When a background
    // tab is resized, suspend its input without changing the layout inside RO.
    const course=getCourseControls();
    const visible=available(),allowed=visible&&!doc.hidden,view=course??cameraController.getView();
    frontButton.hidden=!onFront||!!course;
    toolbar.dataset.viewSpace=course?'scene':'assembly';
    if(view.context!==lastContext){release();lastContext=view.context;}
    free=view.mode==='free';toolbar.hidden=!visible;
    for(const control of [...commands.children,...pad.children,range,number])control.disabled=!allowed;
    const editMode=course?'observe':getEditMode?.()||'observe';
    orbitButton.setAttribute('aria-pressed',String(!free&&editMode==='observe'));freeButton.setAttribute('aria-pressed',String(free));
    const editable=!!getEditMode&&!course&&canEdit();
    for(const [control,mode]of [[moveButton,'move'],[rotateButton,'rotate']])if(control){
      control.hidden=!!course;
      control.disabled=!allowed||!editable;
      control.title=editable?tr('仅修改选中的部件，按 Esc 返回观察。','Edit the selected part. Esc returns to observation.'):
        tr('先在模型或三维视图中选中可编辑的部件。','Select an editable part in the model list or 3D view first.');
      control.setAttribute('aria-pressed',String(!free&&editMode===mode));
    }
    pad.hidden=!free;paintFov();
    hint.textContent=free?tr('拖动转头 · WASD 移动 · Q/E 升降 · Shift 加速 · 滚轮前后 · Esc 返回环绕',
      'Drag to look · WASD move · Q/E rise/lower · Shift faster · Scroll to move · Esc orbit'):
      course?tr('拖动观察 · 右键平移 · 滚轮缩放','Drag to observe · Right drag to pan · Scroll to zoom'):
      editMode==='move'?tr('拖动选中的部件移动 · Alt 拖动观察 · Esc 返回观察','Drag the selected part to move · Alt drag to orbit · Esc observe'):
      editMode==='rotate'?tr('拖动三轴旋转环 · Shift 精细吸附 · Esc 返回观察','Drag an axis ring · Shift for fine snapping · Esc observe'):
      tr('拖动观察 · 点击选择部件 · 右键平移 · 滚轮缩放','Drag to observe · Click to select a part · Right drag to pan · Scroll to zoom');
    const active=free&&allowed&&!course?'free':'orbit';
    if(lastMode!==active){lastMode=active;try{onModeChange(active);}catch(error){report(error);}}
    if(active==='free')attach();else detach();
    return true;
  }
  function setMode(value) {
    if(disposed||(value!=='free'&&value!=='orbit')||(value==='free'&&!enabled()))return false;
    release();
    const course=getCourseControls();
    if(course)return act('mode',()=>course.setMode(value));
    const view=cameraController.getView();
    if(view.mode!==value&&!cameraController.setView({...view,mode:value}))return false;
    sync();onChange(cameraController.getView(),{reason:'mode',mode:value});
    if(value==='free')canvas.focus({preventScroll:true});return true;
  }
  listen(doc,'visibilitychange',()=>sync());
  listen(win,'pageshow',()=>sync());
  sync();
  return {element:toolbar,sync,setMode,isFree:()=>!disposed&&!!captureOff&&free&&enabled(),release,
    dispose(){if(disposed)return;detach();for(const off of listeners)off();toolbar.remove();disposed=true;},
  };
}
