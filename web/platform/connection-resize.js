const minimum=285,storageKey='aiesp:connection-panel-width';
export const connectionPanelWidth=(value,viewport)=>Math.max(minimum,Math.min(Math.floor(viewport*.4),Number.isFinite(value)?value:minimum));

export function mountConnectionResize({container,panel,onResize=()=>{}}) {
  if(!container||!panel)return null;
  container.classList.add('connection-layout');panel.classList.add('connection-inspector');
  const handle=document.createElement('div');handle.id='connection-panel-resizer';handle.className='connection-panel-resizer';handle.tabIndex=0;handle.setAttribute('role','separator');handle.setAttribute('aria-orientation','vertical');handle.setAttribute('aria-label','调整连接工作台宽度');handle.title='拖动调整宽度 · 双击恢复 · 方向键微调';handle.append(document.createElement('span'));panel.before(handle);
  let width=minimum,ratio=null,drag=null;
  try{const stored=Number(localStorage.getItem(storageKey));if(stored>0&&stored<=.4)ratio=stored;}catch{}
  const viewport=()=>document.documentElement.clientWidth;
  const paint=value=>{width=connectionPanelWidth(value,viewport());container.style.setProperty('--connection-panel-width',`${width}px`);handle.setAttribute('aria-valuemin',String(minimum));handle.setAttribute('aria-valuemax',String(Math.max(minimum,Math.floor(viewport()*.4))));handle.setAttribute('aria-valuenow',String(width));handle.setAttribute('aria-valuetext',`${width} 像素，最多页面宽度的 40%`);onResize();};
  const save=()=>{ratio=width/viewport();try{localStorage.setItem(storageKey,String(ratio));}catch{}};
  const reset=()=>{ratio=null;try{localStorage.removeItem(storageKey);}catch{}paint(minimum);};
  const resized=()=>paint(ratio===null?minimum:ratio*viewport());
  const move=event=>{if(drag&&event.pointerId===drag.id)paint(drag.width+drag.x-event.clientX);};
  const finish=event=>{if(!drag||event.pointerId!==drag.id)return;if(event.type==='pointercancel')paint(drag.width);else save();if(handle.hasPointerCapture(event.pointerId))handle.releasePointerCapture(event.pointerId);drag=null;document.body.classList.remove('connection-resizing');};
  handle.addEventListener('pointerdown',event=>{if(event.button!==0)return;event.preventDefault();drag={id:event.pointerId,x:event.clientX,width};handle.setPointerCapture(event.pointerId);document.body.classList.add('connection-resizing');});
  handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',finish);handle.addEventListener('pointercancel',finish);handle.addEventListener('dblclick',reset);
  handle.addEventListener('keydown',event=>{const step=event.shiftKey?64:24,value={ArrowLeft:width+step,ArrowRight:width-step,Home:minimum,End:viewport()*.4}[event.key];if(value!==undefined){event.preventDefault();paint(value);save();}});
  window.addEventListener('resize',resized);resized();
  return {dispose(){window.removeEventListener('resize',resized);document.body.classList.remove('connection-resizing');handle.remove();container.classList.remove('connection-layout');}};
}
