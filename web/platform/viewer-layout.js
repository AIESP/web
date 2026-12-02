// Page-owned visible HUD bounds in scene viewport pixels; no scene or camera state.
export function visibleViewerOverlayRects(mount,overlays=[]){
  const base=mount?.getBoundingClientRect?.();if(!base||!Number.isFinite(base.width)||!Number.isFinite(base.height)||base.width<=0||base.height<=0)return [];
  return overlays.flatMap(element=>{
    if(!element||element.hidden||!element.getClientRects?.().length)return [];
    const style=element.ownerDocument?.defaultView?.getComputedStyle(element);if(style&&(style.display==='none'||style.visibility==='hidden'||style.visibility==='collapse'||Number(style.opacity)===0))return [];
    const r=element.getBoundingClientRect(),rect=[Math.max(0,r.left-base.left),Math.max(0,r.top-base.top),Math.min(base.width,r.right-base.left),Math.min(base.height,r.bottom-base.top)];
    return r.width>0&&r.height>0&&rect.every(Number.isFinite)&&rect[0]<rect[2]&&rect[1]<rect[3]?[rect]:[];
  });
}

// Native fullscreen where available; an in-page viewport on browsers/embeds
// that cannot grant it. Neither path navigates away from running firmware.
export function mountViewerLayout({workspace,button,onChange=()=>{}}) {
  const doc=workspace.ownerDocument,win=doc.defaultView,stage=workspace.querySelector('#device-stage');
  const area=doc.createElement('div');area.className='viewer-area';stage.before(area);area.append(stage);
  const details=workspace.querySelector('#shell-settings'),body=details?.querySelector('.shell-settings-body');
  let editor,observer,disposed=false,active=false,native=false,pending=false,scroll=[0,0],previousOverflow='';
  const chrome=doc.createElement('button');chrome.type='button';chrome.className='viewer-chrome-toggle button';chrome.textContent='收起工具';chrome.hidden=true;chrome.setAttribute('aria-pressed','false');workspace.append(chrome);
  const notify=()=>{if(!disposed)win.requestAnimationFrame(onChange);};
  const syncEditor=()=>{
    if(!editor)return;
    editor.hidden=!details.open||details.hidden;area.classList.toggle('shell-editing',!editor.hidden);
    details.querySelector('summary')?.setAttribute('aria-expanded',String(!editor.hidden));notify();
  };
  if(body){
    editor=doc.createElement('aside');editor.id='shell-editor';editor.className='shell-editor';editor.setAttribute('aria-label','外壳与贴纸编辑');editor.hidden=true;
    const header=doc.createElement('div');header.className='shell-editor-heading';
    const title=doc.createElement('strong');title.textContent='外壳与贴纸';
    const close=doc.createElement('button');close.type='button';close.className='icon-button';close.textContent='×';close.setAttribute('aria-label','收起外壳编辑');
    close.addEventListener('click',()=>{details.open=false;details.querySelector('summary')?.focus();});
    header.append(title,close);editor.append(header,body);area.append(editor);
    details.querySelector('summary')?.setAttribute('aria-controls',editor.id);
    details.addEventListener('toggle',syncEditor);observer=new MutationObserver(syncEditor);observer.observe(details,{attributes:true,attributeFilter:['hidden']});syncEditor();
  }
  function viewport(){
    if(active){workspace.style.setProperty('--viewer-height',`${win.visualViewport?.height||win.innerHeight}px`);workspace.style.setProperty('--viewer-width',`${win.visualViewport?.width||win.innerWidth}px`);}
    notify();
  }
  function setActive(value){
    if(active===value)return;active=value;
    if(active){scroll=[win.scrollX,win.scrollY];previousOverflow=doc.documentElement.style.overflow;doc.documentElement.style.overflow='hidden';if(details)details.open=false;}
    else{doc.documentElement.style.overflow=previousOverflow;workspace.classList.remove('viewer-chrome-hidden');chrome.setAttribute('aria-pressed','false');chrome.textContent='收起工具';win.scrollTo(...scroll);button?.focus();}
    workspace.classList.toggle('viewer-immersive',active);chrome.hidden=!active;
    button?.setAttribute('aria-pressed',String(active));button?.setAttribute('aria-label',active?'退出全屏':'全屏显示模拟器');if(button)button.title=active?'退出全屏':'全屏';
    if(!active){delete workspace.dataset.fullscreenMode;workspace.style.removeProperty('--viewer-height');workspace.style.removeProperty('--viewer-width');}
    viewport();
  }
  const fullscreenElement=()=>doc.fullscreenElement||doc.webkitFullscreenElement;
  async function exit(){
    if(fullscreenElement()===workspace){const leave=doc.exitFullscreen||doc.webkitExitFullscreen;await leave?.call(doc);}
    native=false;setActive(false);
  }
  async function toggle(){
    if(pending||disposed)return;pending=true;
    try{
      if(active){await exit();return;}
      // Call synchronously from the gesture before awaiting anything else.
      const request=workspace.requestFullscreen||workspace.webkitRequestFullscreen;
      setActive(true);workspace.dataset.fullscreenMode='viewport';
      if(request){try{await request.call(workspace,{navigationUI:'hide'});native=fullscreenElement()===workspace;if(native)workspace.dataset.fullscreenMode='native';}catch{native=false;}}
      viewport();
    }finally{pending=false;}
  }
  const changed=()=>{if(fullscreenElement()===workspace){native=true;setActive(true);workspace.dataset.fullscreenMode='native';viewport();}else if(native){native=false;setActive(false);}};
  const key=event=>{if(event.key==='Escape'&&active&&!native&&!doc.querySelector('dialog:modal')){event.preventDefault();void exit();}};
  const toggleChrome=()=>{const hidden=workspace.classList.toggle('viewer-chrome-hidden');if(hidden&&details)details.open=false;chrome.textContent=hidden?'显示工具':'收起工具';chrome.setAttribute('aria-pressed',String(hidden));notify();};
  chrome.addEventListener('click',toggleChrome);doc.addEventListener('fullscreenchange',changed);doc.addEventListener('webkitfullscreenchange',changed);doc.addEventListener('keydown',key);win.addEventListener('resize',viewport);win.visualViewport?.addEventListener('resize',viewport);
  return {toggle,get active(){return active;},getPageState(){return {active,chromeHidden:workspace.classList.contains('viewer-chrome-hidden')};},restorePageState(value){if(!value||typeof value.active!=='boolean'||typeof value.chromeHidden!=='boolean')return;native=false;setActive(value.active);if(active){workspace.dataset.fullscreenMode='viewport';workspace.classList.toggle('viewer-chrome-hidden',value.chromeHidden);chrome.setAttribute('aria-pressed',String(value.chromeHidden));chrome.textContent=value.chromeHidden?'显示工具':'收起工具';}viewport();},dispose(){disposed=true;observer?.disconnect();details?.removeEventListener('toggle',syncEditor);doc.removeEventListener('fullscreenchange',changed);doc.removeEventListener('webkitfullscreenchange',changed);doc.removeEventListener('keydown',key);win.removeEventListener('resize',viewport);win.visualViewport?.removeEventListener('resize',viewport);if(active)doc.documentElement.style.overflow=previousOverflow;}};
}

// Bounded page layout, no model/camera changes. Always plan from the CSS default.
export function planViewerHint({preferredRect,viewport,protectedRect,obstacles=[],gap=8,padding=8}={}){
  const rect=r=>Array.isArray(r)&&r.length===4&&r.every(Number.isFinite)&&r[0]<r[2]&&r[1]<r[3];
  if(!rect(preferredRect)||!rect(protectedRect)||!Array.isArray(viewport)||viewport.length!==2||!viewport.every(n=>Number.isFinite(n)&&n>0)||!Array.isArray(obstacles)||obstacles.length>15||!obstacles.every(rect)||!Number.isFinite(gap)||gap<0||!Number.isFinite(padding)||padding<0)return null;
  const [width,height]=viewport,w=preferredRect[2]-preferredRect[0],h=preferredRect[3]-preferredRect[1],blocked=[protectedRect,...obstacles],distance=(a,b)=>Math.hypot(Math.max(a[0]-b[2],b[0]-a[2],0),Math.max(a[1]-b[3],b[1]-a[3],0)),inside=r=>r[0]>=padding&&r[1]>=padding&&r[2]<=width-padding&&r[3]<=height-padding,score=r=>Math.min(...blocked.map(b=>distance(r,b))),make=(x,y)=>[x,y,x+w,y+h];
  if(inside(preferredRect)&&score(preferredRect)>=gap)return {rect:preferredRect.slice(),clear:true,inViewport:true,offset:[0,0]};
  const clamp=(v,limit,size)=>Math.max(padding,Math.min(limit-padding-size,v)),xs=[preferredRect[0],padding,width-padding-w],ys=[preferredRect[1],padding,height-padding-h];
  for(const b of blocked){xs.push(b[0]-gap-w,b[2]+gap);ys.push(b[1]-gap-h,b[3]+gap);}
  const candidates=[];for(const x of new Set(xs.map(x=>clamp(x,width,w))))for(const y of new Set(ys.map(y=>clamp(y,height,h)))){const r=make(x,y),clear=inside(r)&&score(r)>=gap-1e-7;candidates.push({rect:r,clear,inViewport:inside(r),offset:[x-preferredRect[0],y-preferredRect[1]],movement:(x-preferredRect[0])**2+(y-preferredRect[1])**2,clearance:score(r)});}
  candidates.sort((a,b)=>Number(b.clear)-Number(a.clear)||Number(b.inViewport)-Number(a.inViewport)||(a.clear?a.movement-b.movement:b.clearance-a.clearance)||a.movement-b.movement||a.rect[1]-b.rect[1]||a.rect[0]-b.rect[0]);const {movement,clearance,...best}=candidates[0];return best;
}

export function mountViewerHintLayout({mount,element,obstacles=()=>[],onChange=()=>{}}){
  let offset=[0,0],baseline=null,disposed=false;const reset=()=>{offset=[0,0];baseline=null;element?.style.removeProperty('--mouth-hud-x');element?.style.removeProperty('--mouth-hud-y');if(element)delete element.dataset.mouthHudLayout;};
  const update=projection=>{
    if(disposed||!mount||!element)return null;
    if(projection?.status!=='source-port-envelope'||!projection.rect||element.hidden||!element.getClientRects().length){reset();return null;}
    const base=mount.getBoundingClientRect(),current=element.getBoundingClientRect(),style=element.ownerDocument.defaultView.getComputedStyle(element),signature=[base.width,base.height,current.width,current.height,style.left,style.right,style.top,style.bottom,style.fontSize,style.lineHeight].join('|');
    if(!baseline||baseline.signature!==signature){reset();const r=element.getBoundingClientRect();baseline={signature,rect:[r.left-base.left,r.top-base.top,r.right-base.left,r.bottom-base.top]};}
    const layout=planViewerHint({preferredRect:baseline.rect,viewport:[base.width,base.height],protectedRect:projection.pixelRect||projection.rect,obstacles:visibleViewerOverlayRects(mount,obstacles().filter(o=>o!==element))});
    if(!layout){reset();return null;}layout.mouthInViewport=projection.inViewport!==false;layout.clear=layout.clear&&layout.mouthInViewport;offset=layout.offset;
    if(offset.every(n=>Math.abs(n)<1e-7)&&layout.clear){const saved=baseline;reset();baseline=saved;return layout;}
    element.style.setProperty('--mouth-hud-x',`${offset[0]}px`);element.style.setProperty('--mouth-hud-y',`${offset[1]}px`);element.dataset.mouthHudLayout=layout.clear?'clear':'uncleared';return layout;
  };
  const observer=element&&globalThis.MutationObserver?new MutationObserver(onChange):null;observer?.observe(element,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['hidden']});const resize=element&&globalThis.ResizeObserver?new ResizeObserver(onChange):null;resize?.observe(element);
  return {update,dispose(){disposed=true;observer?.disconnect();resize?.disconnect();reset();}};
}
