import * as THREE from './vendor/three.module.min.js';
import {rotationQuaternion,projectRotationPoint,rotationPointerAngle,rotationRulerTicks,rotationRulerDistance,signedRotationDelta,snapRotationDegrees} from './viewer-rotation-math.js';

const AXES=['x','y','z'],TAU=Math.PI*2,DEGREES=180/Math.PI;
const editable=target=>Boolean(target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])'));
const svgElement=(doc,name,attributes={})=>{const element=doc.createElementNS('http://www.w3.org/2000/svg',name);for(const [key,value]of Object.entries(attributes))element.setAttribute(key,String(value));return element;};
const number=value=>Number(value.toFixed(3));

// A transient, projected 3D rotation tool. Only its strokes and arrow grips
// receive pointer input; the rest remains the existing viewer's Alt orbit.
export function createViewerRotationGizmo(mount,{canvas,onBegin=()=>{},onChange=()=>{}}={}){
  const doc=mount.ownerDocument||document,win=doc.defaultView||window;
  const root=doc.createElement('div'),svg=svgElement(doc,'svg',{'aria-label':'三轴旋转辅助环'}),readout=doc.createElement('div'),value=doc.createElement('span'),hint=doc.createElement('small');
  root.className='viewer-rotation-gizmo';root.hidden=true;root.setAttribute('aria-hidden','true');
  svg.classList.add('viewer-rotation-svg');readout.className='viewer-rotation-readout';value.className='viewer-rotation-value';hint.textContent='靠近刻度 5° 吸附 · Shift 1°';readout.append(value,hint);root.append(svg,readout);mount.append(root);
  const rings=new Map(),ticks=svgElement(doc,'g',{class:'viewer-rotation-ticks','aria-hidden':'true'}),spoke=svgElement(doc,'path',{class:'viewer-rotation-spoke','aria-hidden':'true'}),marker=svgElement(doc,'circle',{class:'viewer-rotation-marker',r:4,'aria-hidden':'true'});
  for(const axis of AXES){
    const ring=svgElement(doc,'g',{'data-axis':axis,class:'viewer-rotation-axis'}),back=svgElement(doc,'path',{class:'viewer-rotation-ring viewer-rotation-back'}),front=svgElement(doc,'path',{class:'viewer-rotation-ring viewer-rotation-front'}),hit=svgElement(doc,'path',{class:'viewer-rotation-hit','data-axis':axis}),line=svgElement(doc,'path',{class:'viewer-rotation-axis-line'}),handle=svgElement(doc,'g',{class:'viewer-rotation-handle','data-axis':axis,role:'button',tabindex:0,'aria-label':`绕 ${axis.toUpperCase()} 轴拖动旋转；Shift 精细吸附`}),grip=svgElement(doc,'circle',{class:'viewer-rotation-grip',r:17}),arrows=svgElement(doc,'path',{class:'viewer-rotation-arrows',d:'M -15 0 L -5 -5 L -5 5 Z M 15 0 L 5 -5 L 5 5 Z M -5 -2 L 5 -2 L 5 2 L -5 2 Z'}),label=svgElement(doc,'text',{class:'viewer-rotation-axis-name'});
    label.textContent=axis.toUpperCase();handle.append(grip,arrows);ring.append(back,front,hit,line,handle,label);svg.append(ring);rings.set(axis,{ring,back,front,hit,line,handle,label});
  }
  svg.append(ticks,spoke,marker);
  const tickElements=Array.from({length:72},(_,i)=>{const line=svgElement(doc,'path',{class:i%3===0?'viewer-rotation-tick major':'viewer-rotation-tick'});ticks.append(line);return line;});
  let options={visible:false,orientation:[0,0,0,1],cameraQuaternion:[0,0,0,1],center:{x:0,y:0},width:0,height:0};
  let disposed=false,inside=false,alt=false,rightAlt=false,fine=false,hoverAxis=null,drag=null,lastDegrees=0,shown=false,signature='',handlePositions=[];
  const listeners=[];
  function listen(target,type,callback,capture=false){target.addEventListener(type,callback,capture);listeners.push(()=>target.removeEventListener(type,callback,capture));}
  function scope(){return inside||mount.contains?.(doc.activeElement);}
  function point(event){const rect=mount.getBoundingClientRect();return {x:event.clientX-rect.left,y:event.clientY-rect.top};}
  function project(axis,angle,view,radius=geometry(view).radius){return projectRotationPoint(axis,angle,view.orientation,view.cameraQuaternion,view.center,radius);}
  function geometry(view){return {center:view.center,radius:Math.max(24,Math.min(150,Math.min(view.width,view.height)*.32))};}
  function paths(axis,view,radius){
    let front='',back='',all='';let previous=project(axis,0,view,radius);
    for(let i=1;i<=120;i++){const next=project(axis,i/120*TAU,view,radius),part=`M${number(previous.x)} ${number(previous.y)}L${number(next.x)} ${number(next.y)}`;if(previous.z+next.z>=0)front+=part;else back+=part;all+=part;previous=next;}
    return {front,back,all};
  }
  function arrow(axis,view,radius){
    const q=new THREE.Quaternion().fromArray(view.orientation),cameraInverse=new THREE.Quaternion().fromArray(view.cameraQuaternion).invert(),normal=new THREE.Vector3(...AXES.map(a=>a===axis?1:0)).applyQuaternion(q).applyQuaternion(cameraInverse);
    let dx=normal.x,dy=-normal.y,length=Math.hypot(dx,dy);
    // A view-facing axis has no useful screen-space normal. Keep its handle
    // off the device centre, on a visible point of that axis's ring instead.
    if(length<.24){const p=project(axis,Math.PI*.25,view,radius);dx=(p.x-view.center.x)/radius;dy=(p.y-view.center.y)/radius;length=Math.hypot(dx,dy);}
    if(length<.01){dx=1;dy=0;length=1;}
    const distance=radius*Math.max(.62,length)*1.16;
    return {axis,x:view.center.x+dx/length*distance,y:view.center.y+dy/length*distance,angle:Math.atan2(dy,dx)*DEGREES};
  }
  function render(){
    if(disposed)return;
    shown=options.visible&&(!!drag||options.pinned||alt&&scope()&&!editable(doc.activeElement));root.hidden=!shown;root.setAttribute('aria-hidden',String(!shown));
    if(!shown){signature='';return;}
    const view=drag?.view||options,active=drag?.axis||hoverAxis,{radius,center}=geometry(view),degrees=drag?.degrees||0;
    const nextSignature=JSON.stringify([view.orientation,view.cameraQuaternion,center,view.width,view.height,active,degrees,drag?.startAngle,drag?.snapping,fine]);if(nextSignature===signature)return;signature=nextSignature;
    svg.setAttribute('viewBox',`0 0 ${view.width} ${view.height}`);root.classList.toggle('has-ruler',!!active);root.classList.toggle('is-dragging',!!drag);root.dataset.axis=active||'';
    handlePositions=[];
    for(const axis of AXES){const elements=rings.get(axis),d=paths(axis,view,radius),position=arrow(axis,view,radius);handlePositions.push(position);elements.ring.classList.toggle('active',axis===active);elements.front.setAttribute('d',d.front);elements.back.setAttribute('d',d.back);elements.hit.setAttribute('d',d.all);elements.line.setAttribute('d',`M${number(center.x)} ${number(center.y)}L${number(position.x)} ${number(position.y)}`);elements.handle.setAttribute('transform',`translate(${number(position.x)} ${number(position.y)}) rotate(${number(position.angle)})`);elements.label.setAttribute('x',number(position.x+9));elements.label.setAttribute('y',number(position.y-10));}
    ticks.style.display=spoke.style.display=marker.style.display=readout.style.display=active?'':'none';
    if(!active)return;
    const start=drag?.startAngle??0,current=start+degrees/DEGREES;
    const ruler=drag?.ruler||rotationRulerTicks(active,view.orientation,view.cameraQuaternion,center,radius,start);
    for(let i=0;i<tickElements.length;i++){const {from:a,to:b}=ruler[i];tickElements[i].setAttribute('d',`M${number(a.x)} ${number(a.y)}L${number(b.x)} ${number(b.y)}`);}
    const end=project(active,current,view,radius);spoke.setAttribute('d',`M${number(center.x)} ${number(center.y)}L${number(end.x)} ${number(end.y)}`);marker.setAttribute('cx',number(end.x));marker.setAttribute('cy',number(end.y));
    value.textContent=`${active.toUpperCase()}: ${degrees.toFixed(2)}°`;hint.textContent=drag?(drag.snapping?(fine?'1° 精细吸附':'5° 小刻度吸附'):'自由旋转 · 靠近刻度吸附'):'靠近刻度 5° 吸附 · Shift 1°';readout.style.left=`${Math.max(6,Math.min(view.width-174,center.x-83))}px`;readout.style.top=`${Math.max(8,center.y-radius-58)}px`;
  }
  function emitPreview(){
    if(!drag)return;drag.rulerDistance=rotationRulerDistance(drag.previousPoint,drag.ruler);
    // A small release margin prevents flickering at the edge of the tick band.
    drag.snapping=drag.rulerDistance<=(drag.snapping?12:8);
    drag.degrees=drag.snapping?snapRotationDegrees(drag.totalDegrees,{fine}):drag.totalDegrees;lastDegrees=drag.degrees;
    onChange(rotationQuaternion(drag.view.orientation,drag.axis,drag.degrees),{phase:'preview',axis:drag.axis,degrees:drag.degrees});render();
  }
  function finish(cancelled){
    if(!drag)return;const current=drag;drag=null;
    const quaternion=cancelled?[...current.view.orientation]:rotationQuaternion(current.view.orientation,current.axis,current.degrees);
    options={...options,orientation:quaternion};lastDegrees=cancelled?0:current.degrees;
    try{if(svg.hasPointerCapture?.(current.id))svg.releasePointerCapture(current.id);}catch{ /* The browser may already have revoked capture. */ }
    onChange(quaternion,{phase:cancelled?'cancel':'commit',axis:current.axis,degrees:cancelled?0:current.degrees});render();
  }
  function cancel({hide=false}={}){finish(true);hoverAxis=null;if(hide)alt=false;signature='';render();}
  function begin(event){
    const axis=event.target.closest?.('[data-axis]')?.getAttribute('data-axis');if(!AXES.includes(axis)||!shown)return;
    event.preventDefault();event.stopPropagation();if(event.button!==0||drag)return;
    onBegin();
    const view={...options,orientation:[...options.orientation],cameraQuaternion:[...options.cameraQuaternion],center:{...options.center}},p=point(event),{radius}=geometry(view),angle=rotationPointerAngle(axis,view.orientation,view.cameraQuaternion,view.center,radius,p);
    const u=project(axis,0,view,radius),v=project(axis,Math.PI/2,view,radius),det=Math.abs((u.x-view.center.x)*(v.y-view.center.y)-(u.y-view.center.y)*(v.x-view.center.x))/(radius*radius);
    let startAngle=angle??0,tangent={x:1,y:0};
    // Near edge-on, inverse ellipse coordinates amplify tiny pointer errors.
    // Select a fixed visible tangent and use only screen displacement there.
    if(angle===null||det<.08){let length=0;for(let i=0;i<16;i++){const at=i/16*TAU,a=project(axis,at-.01,view,radius),b=project(axis,at+.01,view,radius),n=Math.hypot(b.x-a.x,b.y-a.y);if(n>length){length=n;startAngle=at;tangent={x:(b.x-a.x)/n,y:(b.y-a.y)/n};}}}
    const ruler=rotationRulerTicks(axis,view.orientation,view.cameraQuaternion,view.center,radius,startAngle),rulerDistance=rotationRulerDistance(p,ruler);
    fine=event.shiftKey;hoverAxis=axis;drag={id:event.pointerId,axis,view,startAngle,ruler,rulerDistance,snapping:rulerDistance<=8,previousAngle:angle,totalDegrees:0,degrees:0,previousPoint:p,tangent,linear:angle===null||det<.08};
    svg.setPointerCapture?.(event.pointerId);canvas?.focus?.({preventScroll:true});render();
  }
  function move(event){
    if(!drag){const axis=event.target.closest?.('[data-axis]')?.getAttribute('data-axis')||null;if(axis!==hoverAxis){hoverAxis=AXES.includes(axis)?axis:null;render();}return;}
    event.preventDefault();event.stopPropagation();if(event.pointerId!==drag.id)return;
    const p=point(event),{radius}=geometry(drag.view);fine=event.shiftKey;
    if(drag.linear){drag.totalDegrees+=((p.x-drag.previousPoint.x)*drag.tangent.x+(p.y-drag.previousPoint.y)*drag.tangent.y)/radius*DEGREES;}
    else{const angle=rotationPointerAngle(drag.axis,drag.view.orientation,drag.view.cameraQuaternion,drag.view.center,radius,p);if(angle!==null){drag.totalDegrees+=signedRotationDelta(drag.previousAngle,angle)*DEGREES;drag.previousAngle=angle;}}
    drag.previousPoint=p;emitPreview();
  }
  function end(event){if(!drag)return;event.preventDefault();event.stopPropagation();if(event.pointerId===drag.id)finish(event.type!=='pointerup');}
  function key(event){
    if(event.code==='AltRight')rightAlt=event.type==='keydown';
    if(event.key==='Escape'&&drag){event.preventDefault();event.stopImmediatePropagation?.();event.stopPropagation();cancel({hide:true});return;}
    if(editable(event.target)||event.ctrlKey||event.metaKey||event.getModifierState?.('AltGraph')){if(!drag){alt=false;hoverAxis=null;render();}return;}
    const wasFine=fine;fine=event.shiftKey;alt=event.type==='keydown'?(event.key==='Alt'||event.altKey):event.altKey;
    // Right Alt is the existing Fn mapping on keyboard devices. Preserve that
    // chord until a pointer rotation is actually captured; left Alt owns HUD use.
    if(options.visible&&(drag||alt&&scope())&&((event.key==='Alt'&&event.code!=='AltRight')||(event.key==='Shift'&&(!rightAlt||drag))))event.preventDefault();
    const focusedAxis=doc.activeElement?.closest?.('.viewer-rotation-handle')?.getAttribute('data-axis');
    if(event.type==='keydown'&&shown&&!drag&&AXES.includes(focusedAxis)){
      if(['ArrowLeft','ArrowRight'].includes(event.key)){
        event.preventDefault();event.stopPropagation();onBegin();
        const degrees=(event.key==='ArrowLeft'?-1:1)*(fine?1:5),q=rotationQuaternion(options.orientation,focusedAxis,degrees);
        options={...options,orientation:q};lastDegrees=degrees;hoverAxis=focusedAxis;onChange(q,{phase:'commit',axis:focusedAxis,degrees});render();return;
      }
      if(event.key==='Enter'||event.key===' '){event.preventDefault();hoverAxis=focusedAxis;render();return;}
    }
    if(drag&&fine!==wasFine)emitPreview();else render();
  }
  function enter(event){inside=true;if(!drag)fine=event.shiftKey===true;if(!event.ctrlKey&&!event.metaKey)alt=event.altKey;render();}
  function leave(){inside=false;if(!drag)hoverAxis=null;render();}
  function lost(event){if(drag&&event.pointerId===drag.id)finish(true);}
  function blur(){inside=false;rightAlt=false;fine=false;cancel({hide:true});}
  function visibility(){if(doc.hidden)blur();}
  function swallowed(event){event.preventDefault();event.stopPropagation();}
  function secondaryPointer(event){if(drag&&event.pointerId!==drag.id&&mount.contains?.(event.target))swallowed(event);}
  function focus(){if(editable(doc.activeElement)){alt=false;hoverAxis=null;}render();}
  // Refocusing a window or replacing 2D with 3D need not produce pointerenter
  // when the pointer never left the mount. A real move re-establishes scope.
  listen(mount,'pointerenter',enter);listen(mount,'pointermove',enter);listen(mount,'pointerleave',leave);listen(svg,'pointerdown',begin);listen(svg,'pointermove',move);listen(svg,'pointerup',end);listen(svg,'pointercancel',end);listen(svg,'lostpointercapture',lost);listen(svg,'pointerleave',()=>{if(!drag){hoverAxis=null;render();}});listen(root,'click',swallowed);listen(root,'dblclick',swallowed);listen(doc,'pointerdown',secondaryPointer,true);listen(doc,'keydown',key,true);listen(doc,'keyup',key,true);listen(doc,'focusin',focus);listen(win,'blur',blur);listen(doc,'visibilitychange',visibility);
  return {
    update(next){if(disposed)return;if(!next?.visible){cancel({hide:true});options={...options,visible:false};render();return;}options={visible:true,pinned:next.pinned===true,orientation:[...next.orientation],cameraQuaternion:[...next.cameraQuaternion],center:{...next.center},width:next.width,height:next.height};render();},
    cancel,
    getState(){return {visible:shown,hoverAxis,axis:drag?.axis||hoverAxis,dragging:!!drag,pointerId:drag?.id??null,degrees:drag?.degrees??lastDegrees,snapping:!!drag?.snapping,snapDegrees:drag&&!drag.snapping?0:fine?1:5,rulerDistance:drag?.rulerDistance??null,center:{...options.center},radius:geometry(drag?.view||options).radius,handles:handlePositions.map(({axis,x,y})=>({axis,x,y})),hasRuler:shown&&!!(drag||hoverAxis)};},
    dispose(){if(disposed)return;cancel({hide:true});disposed=true;for(const remove of listeners)remove();root.remove();},
  };
}
