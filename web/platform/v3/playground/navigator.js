const LOOK_SPEED_DPS = 95;
const LOOK_DEG_PER_PIXEL = .18;
const MOVE_SPEED_MPS = 2.4;
const FAST_SPEED_MPS = 7;
const STEP_METRES = .4;
const POSITION_LIMIT_M = 2000;
const RADIANS = Math.PI / 180;
const MOVE_KEYS = new Set([
  'KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','ArrowUp','ArrowDown',
  'ArrowLeft','ArrowRight','ShiftLeft','ShiftRight',
]);
const STEPS = {
  forward:[1,0,0],backward:[-1,0,0],left:[0,-1,0],right:[0,1,0],
  up:[0,0,1],down:[0,0,-1],
};
const clamp = (value,min,max)=>Math.max(min,Math.min(max,value));
const boundedPosition = value=>clamp(value,-POSITION_LIMIT_M,POSITION_LIMIT_M);
const boundedPitch = value=>clamp(value,-89.5,89.5);
const signedAngle = value=>((value%360+540)%360)-180;
const isVector = value=>Array.isArray(value) && value.length===3 && value.every(Number.isFinite);

export function createPlaygroundNavigator({canvas,onPose=()=>{},onExit=()=>{},getSpeedScale=()=>1}) {
  const doc = canvas.ownerDocument;
  const win = doc.defaultView;
  let listeners=null, pose=null, drag=null, raf=null, lastTick=0, restoreStyle=null, disposed=false;
  const keys = new Set();
  const getPose = ()=>pose && {positionM:[...pose.positionM],rotationDeg:[...pose.rotationDeg]};
  const difference = (positive,negative)=>Number(keys.has(positive))-Number(keys.has(negative));

  function move(forward,right,up,distance,pitchDelta=0,yawDelta=0) {
    const [pitch,yaw,roll] = pose.rotationDeg;
    const nextPitch = boundedPitch(pitch+pitchDelta), nextYaw = signedAngle(yaw+yawDelta);
    const p = nextPitch*RADIANS, y = nextYaw*RADIANS;
    // Y-up and -Z forward. Positive yaw turns toward -X. Strafe stays level.
    const direction = [
      -Math.sin(y)*Math.cos(p)*forward+Math.cos(y)*right,
      Math.sin(p)*forward+up,
      -Math.cos(y)*Math.cos(p)*forward-Math.sin(y)*right,
    ];
    const length = Math.hypot(...direction);
    const scale = length>0 ? distance / length : 0;
    const positionM = pose.positionM.map((value,axis)=>boundedPosition(value+direction[axis]*scale));
    if (pitch===nextPitch && yaw===nextYaw && positionM.every((value,axis)=>value===pose.positionM[axis])) return false;
    pose = {positionM,rotationDeg:[nextPitch,nextYaw,roll]};
    onPose(getPose());
    return true;
  }

  function motion() {
    return [
      difference('KeyW','KeyS'),difference('KeyD','KeyA'),difference('KeyE','KeyQ'),
      difference('ArrowUp','ArrowDown'),difference('ArrowLeft','ArrowRight'),
    ];
  }

  function tick(time) {
    raf = null;
    if (!listeners) return;
    const axes = motion();
    if (!axes.some(Boolean)) return;
    const elapsed = clamp((time-lastTick)/1000,0,.075);
    lastTick = time;
    const [forward,right,up,pitch,yaw] = axes;
    const speed = (keys.has('ShiftLeft') || keys.has('ShiftRight') ? FAST_SPEED_MPS : MOVE_SPEED_MPS)*getSpeedScale();
    const changed = move(forward,right,up,speed*elapsed,pitch*LOOK_SPEED_DPS*elapsed,yaw*LOOK_SPEED_DPS*elapsed);
    if (listeners && (changed || elapsed===0) && raf===null) raf=win.requestAnimationFrame(tick);
  }

  function scheduleMotion() {
    if (raf!==null || !motion().some(Boolean)) return;
    lastTick = win.performance.now();
    raf = win.requestAnimationFrame(tick);
  }

  function releaseDrag() {
    if (!drag) return;
    const {id} = drag;
    drag = null;
    canvas.style.cursor = 'grab';
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  }

  function releaseMotion() {
    keys.clear();
    if (raf!==null) win.cancelAnimationFrame(raf);
    raf = null;
  }

  function clearInput() {
    releaseMotion();
    releaseDrag();
  }

  function swallow(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  function keydown(event) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) {
      releaseMotion();
      return;
    }
    if (event.code==='Tab') return;
    event.stopImmediatePropagation();
    if (event.code==='Escape') {
      event.preventDefault();
      deactivate();
      onExit();
    } else if (MOVE_KEYS.has(event.code)) {
      event.preventDefault();
      keys.add(event.code);
      scheduleMotion();
    }
  }

  function keyup(event) {
    if (keys.delete(event.code)) swallow(event);
    else if (event.code!=='Tab' && !event.altKey && !event.ctrlKey && !event.metaKey) event.stopImmediatePropagation();
    scheduleMotion();
  }

  function pointerdown(event) {
    swallow(event);
    if (event.button!==0 || drag) return;
    canvas.focus({preventScroll:true});
    canvas.setPointerCapture(event.pointerId);
    drag = {id:event.pointerId,x:event.clientX,y:event.clientY};
    canvas.style.cursor = 'grabbing';
  }

  function pointermove(event) {
    swallow(event);
    if (drag?.id!==event.pointerId) return;
    const dx = event.clientX-drag.x, dy = event.clientY-drag.y;
    drag.x = event.clientX;
    drag.y = event.clientY;
    move(0,0,0,0,-dy*LOOK_DEG_PER_PIXEL,-dx*LOOK_DEG_PER_PIXEL);
  }

  function pointerup(event) {
    swallow(event);
    if (drag?.id===event.pointerId) releaseDrag();
  }
  function wheel(event) {
    swallow(event);
    if (!event.deltaY) return;
    const unit=event.deltaMode===1?16:event.deltaMode===2?canvas.clientHeight:1;
    const distance=Math.max(.1,Math.min(100,Math.abs(event.deltaY)*unit*.015))*getSpeedScale();
    move(event.deltaY<0?1:-1,0,0,distance);
  }

  function deactivate() {
    if (!listeners) return;
    clearInput();
    listeners.abort();
    listeners = null;
    canvas.style.touchAction = restoreStyle.touchAction;
    canvas.style.cursor = restoreStyle.cursor;
    restoreStyle = null;
  }

  function activate({positionM,rotationDeg}) {
    if (disposed) throw new Error('Playground navigator is disposed.');
    if (!isVector(positionM) || !isVector(rotationDeg)) throw new TypeError('A position and rotation in three axes are required.');
    deactivate();
    const [pitch,yaw,roll] = rotationDeg;
    pose = {positionM:positionM.map(boundedPosition),rotationDeg:[boundedPitch(pitch),signedAngle(yaw),signedAngle(roll)]};
    restoreStyle = {touchAction:canvas.style.touchAction,cursor:canvas.style.cursor};
    canvas.style.touchAction = 'none';
    canvas.style.cursor = 'grab';
    listeners = new win.AbortController();
    const options = {capture:true,passive:false,signal:listeners.signal};
    canvas.addEventListener('keydown',keydown,options);
    canvas.addEventListener('keyup',keyup,options);
    canvas.addEventListener('pointerdown',pointerdown,options);
    canvas.addEventListener('pointermove',pointermove,options);
    for (const event of ['pointerup','pointercancel','lostpointercapture']) canvas.addEventListener(event,pointerup,options);
    for (const event of ['click','dblclick','contextmenu']) canvas.addEventListener(event,swallow,options);
    canvas.addEventListener('wheel',wheel,options);
    canvas.addEventListener('blur',clearInput,{signal:listeners.signal});
    win.addEventListener('blur',clearInput,{signal:listeners.signal});
    win.addEventListener('pagehide',deactivate,{signal:listeners.signal});
    doc.addEventListener('visibilitychange',()=>{if (doc.hidden) clearInput();},{signal:listeners.signal});
    canvas.focus({preventScroll:true});
    onPose(getPose());
  }

  return {
    activate,deactivate,getPose,
    step(action) {return !!listeners && Object.hasOwn(STEPS,action) && move(...STEPS[action],STEP_METRES*getSpeedScale());},
    dispose() {deactivate();disposed=true;},
  };
}
