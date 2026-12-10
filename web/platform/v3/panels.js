// The layout owns DOM placement only. Devices, workers and subscriptions belong to the page.
export const WORKBENCH_SPACES = Object.freeze(['program','build','simulate']);
export const PANEL_TYPES = Object.freeze(['device','code','connections','serial','sensors','properties','environment','timeline','build-output','tests']);
const bands = new Set(['desktop','compact','tablet','mobile']);
export function workbenchBand(width) {
  if(!Number.isFinite(width)||width<0)throw new TypeError('Supply a finite viewport width.');
  return width>=1440?'desktop':width>=1024?'compact':width>=768?'tablet':'mobile';
}
export function defaultPanelOrder(space,band) {
  if(!WORKBENCH_SPACES.includes(space)||!bands.has(band))throw new TypeError('Unknown workspace or responsive band.');
  const orders={program:['code','device','build-output','serial','tests'],build:['device','connections','sensors','properties'],simulate:['device','sensors','environment','timeline','serial']};
  return [...orders[space]];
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

export async function mountDockPanels({container,panels,onChange=()=>{},onVisibility=()=>{},onError=()=>{},resize=()=>{},space='build',band='desktop'}={}) {
  if(!container?.ownerDocument)throw new TypeError('A panel container is required.');
  await import('./vendor/dockview-core-8.11.1.min.js');
  const {createDockview,themeLight}=globalThis['dockview-core'];
  const doc=container.ownerDocument,win=doc.defaultView,definitions=new Map(panels.map(panel=>[panel.id,panel]));
  const parking=doc.createElement('div');parking.className='v3-panel-parking';parking.hidden=true;container.after(parking);
  for(const panel of panels)parking.append(panel.element);
  let activeSpace=space,activeBand=band,restoring=false,disposed=false,scheduled=0;
  const layouts={};
  const schedule=()=>{if(scheduled||disposed)return;scheduled=win.requestAnimationFrame(()=>{scheduled=0;if(disposed)return;resize();if(!restoring)onChange(getState());});};
  const dock=createDockview(container,{
    theme:themeLight,disableFloatingGroups:true,disableDnd:band==='mobile',singleTabMode:'default',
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
  function add(id,position,inactive=false){
    const definition=definitions.get(id);if(!definition)return null;
    return dock.addPanel({id,title:definition.title,component:'aiesp-panel',params:{panelId:id},renderer:'always',minimumWidth:activeBand==='mobile'?120:160,minimumHeight:80,inactive,...(position?{position}:{}),...(position?.direction==='below'?{initialHeight:Math.max(180,container.clientHeight*.35)}:{})});
  }
  function defaults(){
    dock.clear();const order=defaultPanelOrder(activeSpace,activeBand).filter(id=>definitions.has(id));
    const first=add(order[0]);
    if(activeBand==='mobile'){
      for(const id of order.slice(1))add(id,{referencePanel:first.id,direction:'within'},true);
    }else{
      let bottom;
      for(const id of order.slice(1)){
        if(id==='device'&&activeSpace==='program'){add(id,{referencePanel:first.id,direction:'within'},true);continue;}
        const separate=activeBand==='desktop'&&activeSpace==='build'&&id==='sensors';
        const position=!bottom?{referencePanel:first.id,direction:'below'}:separate?{referencePanel:bottom.id,direction:'right'}:{referencePanel:bottom.id,direction:'within'};
        const panel=add(id,position,!!bottom&&!separate);if(!bottom)bottom=panel;
      }
      if(bottom)bottom.group.api.setSize({height:Math.max(180,container.clientHeight*.35)});
    }
    first?.api.setActive();
  }
  function restoreCurrent(){
    restoring=true;
    try{dock.updateOptions({disableDnd:activeBand==='mobile'});if(layouts[key()])dock.fromJSON(sanitizeDockLayout(layouts[key()],[...definitions.keys()]));else defaults();}
    catch(error){delete layouts[key()];defaults();onError(error);}
    finally{restoring=false;layout();schedule();}
  }
  function layout(){if(disposed)return;const width=container.clientWidth,height=container.clientHeight;if(width>0&&height>0)dock.layout(width,height);resize();}
  const observer=new ResizeObserver(layout);observer.observe(container);
  const subscriptions=[dock.onDidLayoutChange(()=>{if(!restoring&&!disposed){try{layouts[key()]=capture();}catch(error){onError(error);}schedule();}}),dock.onDidActivePanelChange(schedule)];
  restoreCurrent();
  return {
    dock,getState,
    setSpace(next){if(!WORKBENCH_SPACES.includes(next))throw new TypeError('Unknown workspace.');if(next===activeSpace)return;layouts[key()]=capture();activeSpace=next;restoreCurrent();},
    setBand(next){if(!bands.has(next))throw new TypeError('Unknown responsive band.');if(next===activeBand)return;layouts[key()]=capture();activeBand=next;restoreCurrent();},
    open(id,{split=false}={}){const existing=dock.getPanel(id);if(existing){existing.api.setActive();return existing;}const reference=dock.activePanel||dock.panels[0];const panel=add(id,reference?{referencePanel:reference.id,direction:split&&activeBand!=='mobile'?'right':'within'}:undefined);schedule();return panel;},
    close(id){dock.getPanel(id)?.api.close();schedule();},
    maximize(id){const panel=dock.getPanel(id)||dock.activePanel;if(!panel)return;if(panel.group.api.isMaximized())panel.group.api.exitMaximized();else panel.group.api.maximize();schedule();},
    reset(){delete layouts[key()];restoreCurrent();},
    restore(value){if(value?.schemaVersion!==1||!value.layouts||typeof value.layouts!=='object')return false;const next={};for(const [name,json]of Object.entries(value.layouts)){const [savedSpace,savedBand,...rest]=name.split(':');if(rest.length||!WORKBENCH_SPACES.includes(savedSpace)||!bands.has(savedBand))continue;next[name]=sanitizeDockLayout(json,[...definitions.keys()]);}Object.assign(layouts,next);restoreCurrent();return true;},
    layout,
    dispose(){if(disposed)return;disposed=true;observer.disconnect();if(scheduled)win.cancelAnimationFrame(scheduled);for(const subscription of subscriptions)subscription.dispose();dock.dispose();for(const panel of panels)parking.append(panel.element);},
  };
}
