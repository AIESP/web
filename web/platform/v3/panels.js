// The layout owns DOM placement only. Devices, workers and subscriptions belong to the page.
export const WORKBENCH_SPACES = Object.freeze(['program','build','simulate']);
export const PANEL_TYPES = Object.freeze(['device','scene','models','code','connections','serial','sensors','properties','mechanics','environment','network','timeline','build-output','tests','course-trials','motion']);
const mainPanels = new Set(['code','models','scene','device','motion']);
const bands = new Set(['desktop','compact','tablet','mobile']);
export function workbenchBand(width) {
  if(!Number.isFinite(width)||width<0)throw new TypeError('Supply a finite viewport width.');
  return width>=1440?'desktop':width>=1024?'compact':width>=768?'tablet':'mobile';
}
export function defaultPanelOrder(space,band) {
  if(!WORKBENCH_SPACES.includes(space)||!bands.has(band))throw new TypeError('Unknown workspace or responsive band.');
  const orders={program:['code','device','build-output','serial','tests'],build:['device','models','connections','sensors','properties'],simulate:['device','scene','sensors','course-trials','environment','timeline','serial']};
  const order=[...orders[space]];if(band!=='mobile'&&space!=='program')order.splice(order.indexOf('sensors')+1,0,'mechanics');return order;
}
export function sanitizeDockLayout(value,allowed=PANEL_TYPES) {
  if(!value||typeof value!=='object'||Array.isArray(value))throw new TypeError('Invalid panel layout.');
  const raw=JSON.stringify(value);
  if(raw.length>128*1024)throw new TypeError('Panel layout exceeds its size budget.');
  const result=JSON.parse(raw),ids=new Set(allowed);let count=0;
  const check=(item,depth=0)=>{
    if(++count>4000||depth>30)throw new TypeError('Panel layout is too complex.');
    if(typeof item==='number'&&!Number.isFinite(item))throw new TypeError('Invalid layout number.');
    if(item&&typeof item==='object')for(const key of Object.keys(item)){
      if(['__proto__','prototype','constructor','apiKey','authorization','credentials'].includes(key))throw new TypeError('Invalid layout property.');
      check(item[key],depth+1);
    }
  };check(result);
  if(!result.panels||Array.isArray(result.panels)||typeof result.panels!=='object'||!result.grid)throw new TypeError('Missing panel layout structure.');
  if((result.floatingGroups?.length||0)||(result.popoutGroups?.length||0))throw new TypeError('Only in-page docked panels are supported.');
  for(const [id,panel]of Object.entries(result.panels)){
    if(!ids.has(id)||!panel||panel.id!==id)throw new TypeError('Unknown saved panel.');
    panel.contentComponent='aiesp-panel';panel.params={panelId:id};delete panel.tabComponent;
  }
  return result;
}

export async function mountDockPanels({container,panels,headerActions,onChange=()=>{},onVisibility=()=>{},onActive=()=>{},onError=()=>{},resize=()=>{},space='build',band='desktop'}={}) {
  if(!container?.ownerDocument)throw new TypeError('A panel container is required.');
  await import('./vendor/dockview-core-8.11.1.min.js');
  const {createDockview,themeLight,themeDark}=globalThis['dockview-core'];
  const doc=container.ownerDocument,win=doc.defaultView,definitions=new Map(panels.map(panel=>[panel.id,panel]));
  const dockTheme=()=>({...(doc.documentElement.dataset.theme==='dark'?themeDark:themeLight),gap:8});
  const english=doc.documentElement.lang.toLowerCase().startsWith('en'),tr=(zh,en)=>english?en:zh;
  const parking=doc.createElement('div');parking.className='v3-panel-parking';parking.hidden=true;container.after(parking);
  for(const panel of panels)parking.append(panel.element);
  if(headerActions)parking.append(headerActions);
  let activeSpace=space,activeBand=band,restoring=false,disposed=false,scheduled=0;
  const layouts={},headerHolders=new Map();let dock,headerGroup;
  function placeHeaderActions(){
    if(!headerActions||!dock||disposed)return;
    const groups=dock.groups.filter(group=>headerHolders.has(group.id));
    groups.sort((a,b)=>{const x=a.api.boundingBox||{},y=b.api.boundingBox||{};return (x.top??x.y??0)-(y.top??y.y??0)||(x.left??x.x??0)-(y.left??y.x??0);});
    headerGroup=groups[0];const holder=headerGroup&&headerHolders.get(headerGroup.id);
    if(holder&&headerActions.parentElement!==holder)holder.append(headerActions);
  }
  const activateHeaderGroup=()=>headerGroup?.activePanel?.api.setActive();
  headerActions?.addEventListener('focusin',activateHeaderGroup);
  const headerPointer=event=>{activateHeaderGroup();event.stopPropagation();};headerActions?.addEventListener('pointerdown',headerPointer);
  // A layout restore can leave the lower group's tools focused. Dockview
  // also fires transient active-panel events while removing old groups.
  // Reconcile the shared renderer with the *visible* tabs after each change.
  function syncVisiblePanels(){
    if(restoring||disposed||!dock)return;
    const visible=dock.groups.map(group=>group.activePanel?.id).filter(Boolean);
    onActive(dock.activePanel?.id,visible);
  }
  const schedule=()=>{if(scheduled||disposed)return;scheduled=win.requestAnimationFrame(()=>{scheduled=0;if(disposed)return;placeHeaderActions();syncVisiblePanels();resize();if(!restoring)onChange(getState());});};
  dock=createDockview(container,{
    theme:dockTheme(),disableFloatingGroups:true,disableDnd:band==='mobile',singleTabMode:'default',
    // Dockview's tab zones use strict inequalities. At exactly 50%, neither
    // side accepts a drop. Include the midpoint without changing other targets.
    dropOverlayModel({location}){
      if(location==='tab')return {activationSize:{type:'percentage',value:50.01},smallWidthBoundary:0,smallHeightBoundary:0};
    },
    createRightHeaderActionComponent(group){
      const element=doc.createElement('div');element.className='v3-dock-header-actions';headerHolders.set(group.id,element);
      return {element,init(){placeHeaderActions();},dispose(){if(headerActions?.parentElement===element)parking.append(headerActions);headerHolders.delete(group.id);schedule();}};
    },
    createComponent(){
      const element=doc.createElement('div');element.className='v3-panel-content';let id;
      return {element,init(parameters){id=parameters.params.panelId;const definition=definitions.get(id);if(!definition)throw new Error('Unknown workbench panel.');element.dataset.v3Panel=id;element.append(definition.element);},
        onShow(){onVisibility(id,true);schedule();},onHide(){onVisibility(id,false);},
        layout(){schedule();},dispose(){const definition=definitions.get(id);if(definition){onVisibility(id,false);parking.append(definition.element);}}};
    },
  });
  const key=()=>`${activeSpace}:${activeBand}`;
  const capture=()=>sanitizeDockLayout(dock.toJSON(),[...definitions.keys()]);
  function getState(){return {schemaVersion:1,space:activeSpace,band:activeBand,layouts:{...layouts,[key()]:capture()}};}
  // Reserve a useful viewport even on short screens. This is only for new
  // panes or a layout reset. Saved and manually resized splits keep their sizes.
  function lowerPanelHeight(){
    const h=container.clientHeight;
    return activeSpace==='program'?Math.max(180,h*.35):Math.max(174,Math.min(320,h*.29));
  }
  function add(id,position,inactive=false){
    const definition=definitions.get(id);if(!definition)return null;
    return dock.addPanel({id,title:definition.title,component:'aiesp-panel',params:{panelId:id},renderer:'always',minimumWidth:activeBand==='mobile'?120:160,minimumHeight:80,inactive,...(position?{position}:{}),...(position?.direction==='below'?{initialHeight:lowerPanelHeight()}:{})});
  }
  function defaults(){
    dock.clear();const order=defaultPanelOrder(activeSpace,activeBand).filter(id=>definitions.has(id));
    const first=add(order[0]);
    if(activeBand==='mobile'){
      for(const id of order.slice(1))add(id,{referencePanel:first.id,direction:'within'},true);
    }else{
      let bottom;
      for(const id of order.slice(1)){
        if((id==='device'&&activeSpace==='program')||id==='scene'||id==='models'){add(id,{referencePanel:first.id,direction:'within'},true);continue;}
        const position=!bottom?{referencePanel:first.id,direction:'below'}:{referencePanel:bottom.id,direction:'within'};
        const panel=add(id,position,!!bottom);if(!bottom)bottom=panel;
      }
      if(bottom)bottom.group.api.setSize({height:lowerPanelHeight()});
    }
    first?.api.setActive();
  }
  function restoreCurrent(preferred=null){
    restoring=true;
    try{dock.updateOptions({disableDnd:activeBand==='mobile'});if(layouts[key()]){const saved=sanitizeDockLayout(layouts[key()],[...definitions.keys()]);for(const [id,panel]of Object.entries(saved.panels))panel.title=definitions.get(id)?.title||panel.title;dock.fromJSON(saved);}else defaults();}
    catch(error){delete layouts[key()];defaults();onError(error);}
    finally{
      if(activeSpace==='simulate'&&dock.getPanel('device')&&!dock.getPanel('scene'))add('scene',{referencePanel:'device',direction:'within'},true);
      // Keep the scene visible across a breakpoint without adding panels
      // to a custom layout. Do this before moving the shared 3D renderer.
      if(preferred)dock.getPanel(preferred)?.api.setActive();
      restoring=false;layout();syncVisiblePanels();schedule();
    }
  }
  function layout(){if(disposed)return;const width=container.clientWidth,height=container.clientHeight;if(width>0&&height>0)dock.layout(width,height);placeHeaderActions();for(const sash of container.querySelectorAll('.dv-sash')){const horizontal=sash.parentElement?.parentElement?.classList.contains('dv-vertical');sash.dataset.v3Sash=horizontal?'rows':'columns';sash.title=horizontal?tr('拖动调整上下区域高度','Drag to resize upper and lower areas'):tr('拖动调整分组宽度','Drag to resize panel groups');sash.setAttribute('aria-label',sash.title);}resize();}
  const observer=new ResizeObserver(layout);observer.observe(container);
  const subscriptions=[dock.onDidLayoutChange(()=>{if(!restoring&&!disposed){try{layouts[key()]=capture();}catch(error){onError(error);}schedule();}}),dock.onDidActivePanelChange(()=>{syncVisiblePanels();schedule();})];
  restoreCurrent();
  return {
    dock,getState,
    visible(){
      const ids=dock.groups.map(group=>group.activePanel?.id).filter(Boolean);
      const panel=dock.activePanel?.id||ids[0];
      return {panel,also:ids.filter(id=>id!==panel)};
    },
    showTabs({panel,also=[]}){
      // Reuse the user's groups. A saved desktop pair has just one foreground
      // tab on mobile. Never import a serialized layout or split from a URL.
      const wanted=activeBand==='mobile'?[panel]:[...also,panel];
      for(const id of wanted){
        if(!definitions.has(id))continue;
        let item=dock.getPanel(id);
        if(!item){
          const group=dock.groups.find(g=>!wanted.includes(g.activePanel?.id)&&
            mainPanels.has(g.activePanel?.id)===mainPanels.has(id))||
            dock.groups.find(g=>!wanted.includes(g.activePanel?.id))||dock.activeGroup;
          const reference=group?.activePanel;
          item=add(id,reference?{referencePanel:reference.id,direction:'within'}:undefined);
        }
        if(item?.group.activePanel!==item||id===panel)item?.api.setActive();
      }
      syncVisiblePanels();
      schedule();
    },
    syncTheme(){dock.updateOptions({theme:dockTheme()});},
    setSpace(next){if(!WORKBENCH_SPACES.includes(next))throw new TypeError('Unknown workspace.');if(next===activeSpace)return;layouts[key()]=capture();activeSpace=next;restoreCurrent();},
    setBand(next){
      if(!bands.has(next))throw new TypeError('Unknown responsive band.');
      if(next===activeBand)return;
      const sceneVisible=activeSpace==='simulate'&&dock.groups.some(group=>group.activePanel?.id==='scene');
      layouts[key()]=capture();activeBand=next;
      restoreCurrent(sceneVisible?'scene':null);
    },
    open(id,{split=false}={}){const existing=dock.getPanel(id);if(existing){existing.api.setActive();return existing;}const reference=(!split&&mainPanels.has(id)&&(dock.getPanel('device')||dock.getPanel('code')||dock.getPanel('scene')))||
        (!split&&['course-trials','sensors','mechanics','serial','tests'].includes(id)&&(dock.getPanel('sensors')||dock.getPanel('build-output')))||
        dock.activePanel||dock.panels[0];const panel=add(id,reference?{referencePanel:reference.id,direction:split&&activeBand!=='mobile'?'right':'within'}:undefined);schedule();return panel;},
    close(id){dock.getPanel(id)?.api.close();schedule();},
    maximize(id){const panel=dock.getPanel(id)||dock.activePanel;if(!panel)return;if(panel.group.api.isMaximized())panel.group.api.exitMaximized();else panel.group.api.maximize();schedule();},
    reset(){delete layouts[key()];restoreCurrent();},
    restore(value){if(value?.schemaVersion!==1||!value.layouts||typeof value.layouts!=='object')return false;const next={};for(const [name,json]of Object.entries(value.layouts)){const [savedSpace,savedBand,...rest]=name.split(':');if(rest.length||!WORKBENCH_SPACES.includes(savedSpace)||!bands.has(savedBand))continue;next[name]=sanitizeDockLayout(json,[...definitions.keys()]);}Object.assign(layouts,next);restoreCurrent();return true;},
    layout,
    dispose(){if(disposed)return;disposed=true;observer.disconnect();if(scheduled)win.cancelAnimationFrame(scheduled);for(const subscription of subscriptions)subscription.dispose();headerActions?.removeEventListener('focusin',activateHeaderGroup);headerActions?.removeEventListener('pointerdown',headerPointer);dock.dispose();headerHolders.clear();for(const panel of panels)parking.append(panel.element);},
  };
}
