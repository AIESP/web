import test from 'node:test';
import assert from 'node:assert/strict';
import {deferredResizeNotice,pageScriptLocations} from '../web/platform/error-ui.js';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createViewerObserverCamera} from '../web/platform/viewer-observer-camera.js';
import {createViewerObserverControls} from '../web/platform/viewer-observer-controls.js';

// Small DOM/event surface, with real camera math. Canvas ownership, focus, RAF
// cancellation and listener cleanup are observable without a WebGL renderer.
class Element extends EventTarget {
  constructor(tag,doc){super();this.tagName=tag.toUpperCase();this.ownerDocument=doc;this.children=[];this.attributes=new Map();this.style={cursor:'crosshair',touchAction:'pan-y'};this.dataset={};this.value='';this.hidden=false;this.disabled=false;this.clientHeight=500;this.captured=new Set();}
  append(...children){for(const child of children){child.parentElement=this;this.children.push(child);}}
  remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(child=>child!==this);}
  setAttribute(key,value){this.attributes.set(key,String(value));}
  getAttribute(key){return this.attributes.has(key)?this.attributes.get(key):null;}
  removeAttribute(key){this.attributes.delete(key);}
  set tabIndex(value){this.setAttribute('tabindex',value);}
  get tabIndex(){return Number(this.getAttribute('tabindex')??-1);}
  get valueAsNumber(){return this.value===''?NaN:Number(this.value);}
  focus(){const previous=this.ownerDocument.activeElement;if(previous!==this)previous?.dispatchEvent(new Event('blur'));this.ownerDocument.activeElement=this;}
  setPointerCapture(id){this.captured.add(id);}
  hasPointerCapture(id){return this.captured.has(id);}
  releasePointerCapture(id){this.captured.delete(id);}
}
const fire=(target,type,properties={})=>{const event=new Event(type,{cancelable:true});Object.assign(event,properties);target.dispatchEvent(event);return event;};
const find=(root,predicate)=>predicate(root)?root:root.children.map(child=>find(child,predicate)).find(Boolean);
const close=(a,b,tolerance=1e-8)=>assert.ok(Math.abs(a-b)<tolerance,`${a} != ${b}`);
const distance=view=>Math.hypot(...view.eyeMm.map((value,axis)=>value-view.targetMm[axis]));
function fixture(size=100,callbacks={}) {
  const win=new EventTarget(),doc=new EventTarget();let now=0,sequence=0;const frames=new Map();
  win.performance={now:()=>now};win.requestAnimationFrame=callback=>{frames.set(++sequence,callback);return sequence;};win.cancelAnimationFrame=id=>frames.delete(id);
  doc.defaultView=win;doc.hidden=false;doc.createElement=tag=>new Element(tag,doc);doc.head=doc.createElement('head');
  const canvas=doc.createElement('canvas'),mount=doc.createElement('section'),camera=new THREE.PerspectiveCamera(40,1.6,2,3000),root=new THREE.Group();
  camera.position.set(0,0,size*2);camera.lookAt(0,0,0);
  const body=new THREE.Mesh(new THREE.BoxGeometry(size,size*.7,size*.4),new THREE.MeshBasicMaterial());root.add(body);
  const cameraController=createViewerObserverCamera({camera});cameraController.resize(800,500);cameraController.setContext('device',{root,up:'y'});
  let allowed=true,objectOwnsPointer=false;const changes=[],errors=[],modes=[];
  const controls=createViewerObserverControls({canvas,mount,cameraController,isEnabled:event=>allowed&&!(objectOwnsPointer&&event?.type?.startsWith('pointer')),
    onChange:(view,reason)=>changes.push({view,reason}),onError:error=>errors.push(error),onModeChange:mode=>modes.push(mode),...callbacks});
  const advance=milliseconds=>{now+=milliseconds;const pending=[...frames.values()];frames.clear();for(const callback of pending)callback(now);};
  const dispose=()=>{controls.dispose();cameraController.dispose();body.geometry.dispose();body.material.dispose();};
  return {win,doc,canvas,mount,camera,root,body,cameraController,controls,changes,errors,modes,frames,advance,dispose,
    allow:value=>{allowed=value;},ownPointer:value=>{objectOwnsPointer=value;}};
}

test('normal orbit mode leaves pointer, wheel and keyboard arbitration completely to the scene',t=>{
  const f=fixture();t.after(f.dispose);const before=f.cameraController.getView();
  for(const [type,event]of [['keydown',{code:'KeyW'}],['pointerdown',{button:0,pointerId:1,clientX:20,clientY:30}],['pointermove',{pointerId:1,clientX:40,clientY:50}],['wheel',{deltaY:-100}]])assert.equal(fire(f.canvas,type,event).defaultPrevented,false);
  assert.deepEqual(f.cameraController.getView(),before);assert.equal(f.frames.size,0);assert.equal(f.controls.isFree(),false);
});

test('free flight captures only the canvas and uses elapsed time rather than browser key repeat',t=>{
  const a=fixture(),b=fixture();t.after(a.dispose);t.after(b.dispose);
  a.controls.setMode('free');b.controls.setMode('free');const initial=a.cameraController.getView(),body=a.body.matrixWorld.toArray();
  assert.equal(fire(a.canvas,'keydown',{code:'KeyW'}).defaultPrevented,true);
  for(let repeat=0;repeat<12;repeat++)fire(a.canvas,'keydown',{code:'KeyW',repeat:true});
  fire(b.canvas,'keydown',{code:'KeyW'});assert.equal(a.frames.size,1);
  a.advance(16);b.advance(16);close(a.camera.position.distanceTo(b.camera.position),0);
  close(new THREE.Vector3(...initial.eyeMm).distanceTo(a.camera.position),distance(initial)*.8*.016);
  assert.deepEqual(a.body.matrixWorld.toArray(),body);assert.equal(a.canvas.getAttribute('tabindex'),'0');
  const outside=a.doc.createElement('input');outside.focus();const paused=a.cameraController.getView();
  assert.equal(fire(outside,'keydown',{code:'KeyW'}).defaultPrevented,false);a.advance(40);assert.deepEqual(a.cameraController.getView(),paused);
});

test('movement controls and scroll take device-scale steps, including very small devices',t=>{
  for(const size of [.1,100,10000]){
    const f=fixture(size);t.after(f.dispose);f.controls.setMode('free');
    const initial=f.cameraController.getView(),start=f.camera.position.clone();
    find(f.mount,node=>node.tagName==='BUTTON'&&node.textContent==='前').dispatchEvent(new Event('click',{cancelable:true}));
    close(f.camera.position.distanceTo(start),distance(initial)*.07,Math.max(1e-8,size*1e-8));
    const scrollStart=f.camera.position.clone();assert.equal(fire(f.canvas,'wheel',{deltaY:-100,deltaMode:0}).defaultPrevented,true);
    close(f.camera.position.distanceTo(scrollStart),distance(initial)*.15,Math.max(1e-8,size*1e-8));
    if(size<=100)assert.ok(f.camera.position.distanceTo(start)<100,'small ESP devices never jump a hard-coded 0.4m');
    const stable=f.cameraController.getView();assert.equal(fire(f.canvas,'wheel',{deltaY:0,deltaX:100}).defaultPrevented,false);assert.deepEqual(f.cameraController.getView(),stable);
  }
});

test('pointer look changes camera orientation, rejects object ownership, and restores pointer capture on release',t=>{
  const f=fixture();t.after(f.dispose);f.controls.setMode('free');const eye=f.camera.position.toArray(),quaternion=f.camera.quaternion.toArray();
  assert.equal(fire(f.canvas,'pointerdown',{button:0,pointerId:7,clientX:10,clientY:10}).defaultPrevented,true);assert.equal(f.canvas.hasPointerCapture(7),true);
  fire(f.canvas,'pointermove',{pointerId:7,clientX:50,clientY:25});assert.deepEqual(f.camera.position.toArray(),eye);assert.notDeepEqual(f.camera.quaternion.toArray(),quaternion);
  f.ownPointer(true);const view=f.cameraController.getView();assert.equal(fire(f.canvas,'pointermove',{pointerId:7,clientX:90,clientY:45}).defaultPrevented,false);
  assert.deepEqual(f.cameraController.getView(),view);assert.equal(f.canvas.hasPointerCapture(7),false);
  assert.equal(fire(f.canvas,'pointerdown',{button:0,pointerId:8,clientX:10,clientY:10}).defaultPrevented,false);
});

test('disabling 3D/navigation, blur, Escape and disposal release all held motion and listeners',t=>{
  const f=fixture();t.after(f.dispose);f.controls.setMode('free');fire(f.canvas,'keydown',{code:'KeyW'});f.advance(16);
  fire(f.win,'blur');assert.equal(f.frames.size,0);const blurred=f.cameraController.getView();f.advance(500);assert.deepEqual(f.cameraController.getView(),blurred);
  fire(f.canvas,'keydown',{code:'KeyW'});f.allow(false);f.controls.sync();assert.equal(f.frames.size,0);assert.equal(f.controls.element.hidden,true);assert.equal(f.controls.isFree(),false);
  assert.equal(fire(f.canvas,'wheel',{deltaY:-100}).defaultPrevented,false);
  f.allow(true);f.controls.sync();assert.equal(f.controls.isFree(),true);
  assert.equal(fire(f.canvas,'keydown',{code:'Escape'}).defaultPrevented,true);assert.equal(f.controls.isFree(),false);assert.equal(f.cameraController.getView().mode,'orbit');
  f.controls.setMode('free');fire(f.canvas,'keydown',{code:'KeyW'});f.controls.dispose();
  assert.equal(f.mount.children.length,0);assert.equal(f.frames.size,0);assert.equal(f.canvas.style.cursor,'crosshair');assert.equal(f.canvas.style.touchAction,'pan-y');assert.equal(f.canvas.getAttribute('tabindex'),null);
  assert.equal(fire(f.canvas,'keydown',{code:'KeyW'}).defaultPrevented,false);assert.equal(fire(f.canvas,'wheel',{deltaY:-100}).defaultPrevented,false);
});

test('FOV slider and numeric entry adjust only the observer and keep invalid entry recoverable',t=>{
  const f=fixture();t.after(f.dispose);const range=find(f.mount,node=>node.type==='range'),number=find(f.mount,node=>node.type==='number'),matrix=f.body.matrixWorld.toArray();
  range.value='67';fire(range,'input');assert.equal(f.camera.fov,67);assert.equal(number.value,'67');assert.match(range.getAttribute('aria-label'),/观察相机/);
  number.focus();number.value='';fire(number,'change');assert.equal(f.camera.fov,67);assert.equal(number.value,'67');
  number.value='999';fire(number,'change');assert.equal(f.camera.fov,110);assert.equal(number.value,'110');
  number.value='22';fire(number,'keydown',{key:'Enter'});assert.equal(f.camera.fov,22);assert.deepEqual(f.body.matrixWorld.toArray(),matrix);
});

test('held keys do not migrate between device/model contexts even when both restore free-flight mode',t=>{
  const f=fixture();t.after(f.dispose);f.controls.setMode('free');f.cameraController.setContext('model',{root:f.root});f.controls.setMode('free');
  f.cameraController.setContext('device',{root:f.root});f.controls.sync();fire(f.canvas,'keydown',{code:'KeyW'});assert.equal(f.frames.size,1);
  f.cameraController.setContext('model',{root:f.root});f.controls.sync();const view=f.cameraController.getView();assert.equal(f.frames.size,0);assert.equal(f.controls.isFree(),true);
  f.advance(50);assert.deepEqual(f.cameraController.getView(),view);
});

test('front/fit callbacks are owned by the scene and asynchronous errors surface through onError',async t=>{
  let fit=0,front=0;const f=fixture(100,{onFit:()=>{fit++;},onFront:async()=>{front++;throw new Error('front unavailable');}});t.after(f.dispose);
  fire(find(f.mount,node=>node.tagName==='BUTTON'&&node.textContent==='适应'),'click');assert.equal(fit,1);
  fire(find(f.mount,node=>node.tagName==='BUTTON'&&node.textContent==='正面'),'click');await new Promise(resolve=>setImmediate(resolve));assert.equal(front,1);assert.equal(f.errors.length,1);assert.equal(f.errors[0].message,'front unavailable');
});

test('part editing requires an editable selection and observation exits editing without changing camera pose',t=>{
  let mode='observe',selected=false;
  const f=fixture(100,{getEditMode:()=>mode,onEditModeChange:value=>{mode=value;},canEdit:()=>selected});t.after(f.dispose);
  const button=title=>find(f.mount,node=>node.tagName==='BUTTON'&&node.textContent===title);
  assert.equal(button('移动部件').disabled,true);assert.equal(button('旋转部件').disabled,true);
  selected=true;f.controls.sync();const before=f.cameraController.getView();
  fire(button('旋转部件'),'click');assert.equal(mode,'rotate');assert.equal(button('旋转部件').getAttribute('aria-pressed'),'true');
  fire(button('移动部件'),'click');assert.equal(mode,'move');
  fire(button('观察'),'click');assert.equal(mode,'observe');assert.equal(button('观察').getAttribute('aria-pressed'),'true');
  assert.deepEqual(f.cameraController.getView(),before);
});

test('background resize keeps toolbar height stable and releases keys until foreground input',t=>{
  const f=fixture();t.after(f.dispose);
  f.controls.setMode('free');
  fire(f.canvas,'keydown',{code:'KeyW'});assert.equal(f.frames.size,1);
  const pose=f.cameraController.getView();
  f.doc.hidden=true;fire(f.doc,'visibilitychange');f.controls.sync();
  assert.equal(f.controls.element.hidden,false);
  assert.equal(f.controls.isFree(),false);
  assert.equal(f.frames.size,0);
  assert.equal(fire(f.canvas,'keydown',{code:'KeyW'}).defaultPrevented,false);
  f.advance(1000);
  f.doc.hidden=false;fire(f.doc,'visibilitychange');
  assert.equal(f.controls.isFree(),true);
  assert.equal(f.controls.element.hidden,false);
  f.advance(16);assert.deepEqual(f.cameraController.getView(),pose);
  fire(f.canvas,'keydown',{code:'KeyW'});assert.equal(f.frames.size,1);
  f.allow(false);f.controls.sync();assert.equal(f.controls.element.hidden,true);
  f.controls.dispose();f.doc.hidden=true;fire(f.doc,'visibilitychange');assert.equal(f.mount.children.length,0);
});

test('only native window resize deferrals bypass the page failure dialog',()=>{
  const win={};
  for(const message of ['ResizeObserver loop completed with undelivered notifications.','ResizeObserver loop limit exceeded']){
    const event={message,target:win,isTrusted:true,error:null};
    assert.equal(deferredResizeNotice(event,win),true);
    assert.equal(deferredResizeNotice({...event,lineno:0,colno:0},win),true);
    for(const change of [{target:{}},{isTrusted:false},{lineno:23},{colno:1},{error:Error(message)},{error:0},
      {message:message+' Other error'},{message:'Script error.'},{message:'Slow connection'}])
      assert.equal(deferredResizeNotice({...event,...change},win),false);
  }
});

test('page error locations keep local source positions only, without project paths, queries or duplicated frames',()=>{
  const base='https://studio.test/web/platform/?lang=zh-CN';
  const script=base.split('?')[0]+'v3/workbench.js?debug=private';
  const event={filename:script,lineno:1120,colno:22};
  const stack=[
    'Error: text containing https://studio.test/web/platform/pseudo.js:2:3',
    '    at run ('+script+':1120:22)',
    '    at async open ('+script+':1130:3)',
    '    at https://studio.test/web/platform/app.js?v=42:1620:19',
    'run@https://studio.test/web/platform/v3/panels.js:4:7',
    '@https://studio.test/web/platform/scene-view.mjs:5:10',
    '    at file:///tmp/private/test.js:5:3',
    '    at https://other.test/web/platform/foreign.js:2:2',
    '    at https://studio.test/web/platform-external/private.js:30:40',
    '    at https://studio.test/web/platform/%20name.js:5:3',
  ].join('\n');
  assert.deepEqual(pageScriptLocations({stack},event,base),[
    'workbench.js:1120:22','workbench.js:1130:3','app.js:1620:19','panels.js:4:7','scene-view.mjs:5:10',
  ]);
  const many=Array.from({length:20},(_,i)=>'    at '+script+':'+(i+1)+':1').join('\n');
  assert.equal(pageScriptLocations({stack:many},null,base).length,6);
  const opaqueError={get stack(){throw Error('unreadable');}};
  assert.deepEqual(pageScriptLocations(opaqueError,event,base),['workbench.js:1120:22']);
  assert.deepEqual(pageScriptLocations(opaqueError,{filename:'not a URL',lineno:1},base),[]);
  assert.deepEqual(pageScriptLocations(null,undefined,base),[]);
});

test('one observer strip delegates the course in metres without moving the assembly or double capturing flight',async t=>{
  let active=false;
  const received=[], course={
    context:'course',mode:'orbit',fov:46,
    setFov(value){this.fov=value;},
    setMode(mode){this.mode=mode;},
    move(id){received.push(id);},
    zoom(k){received.push(k);},
    fit(){received.push('course fit');},
  };
  const f=fixture(250,{getEditMode:()=>'observe',canEdit:()=>true,
    getCourseControls:()=>active?course:null,onFront:()=>received.push('front')});
  t.after(f.dispose);
  const action=id=>find(f.mount,node=>node.dataset.viewAction===id);
  const slider=find(f.mount,node=>node.type==='range');
  const initial=f.cameraController.getView();
  fire(action('front'),'click');
  active=true;f.controls.sync();
  for(const key of ['move','rotate','front'])assert(action(key).hidden);
  assert.equal(slider.value,'46');
  slider.value='75';fire(slider,'input');
  assert.equal(course.fov,75);
  fire(action('in'),'click');fire(action('out'),'click');fire(action('fit'),'click');
  fire(action('fly'),'click');
  assert.equal(course.mode,'free');
  assert.equal(f.controls.element.dataset.viewSpace,'scene');
  assert.equal(fire(f.canvas,'keydown',{code:'KeyW'}).defaultPrevented,false);
  assert.equal(fire(f.canvas,'wheel',{deltaY:1}).defaultPrevented,false);
  fire(find(f.mount,node=>node.tagName==='BUTTON'&&node.textContent==='上升'),'click');
  assert.deepEqual(received,['front',.8,1.25,'course fit','up']);
  fire(action('observe'),'click');
  assert.equal(course.mode,'orbit');
  active=false;f.controls.sync();
  for(const key of ['move','rotate','front'])assert(!action(key).hidden);
  assert.equal(f.controls.element.dataset.viewSpace,'assembly');
  assert.equal(slider.value,String(initial.fov));
  assert.deepEqual(f.cameraController.getView(),initial);
  assert.deepEqual(f.changes.map(row=>row.reason.reason),['front']);assert.deepEqual(f.errors,[]);
});
