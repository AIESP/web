// Presentation state only. This module never constructs or controls an emulator.
import {assertSafeJson,projectError} from './project.js';
export const WORKSPACES=Object.freeze(['program','build','simulate']);
export const WORKSPACE_LABELS=Object.freeze({program:'编程',build:'搭建',simulate:'仿真'});
export const WIDTH_BANDS=Object.freeze(['desktop','compact','tablet','mobile']);
const clone=value=>structuredClone(value);
const idPattern=/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/;
const fail=(code,message)=>{throw projectError(code,message);};
const validSpace=space=>{if(!WORKSPACES.includes(space))fail('INVALID_WORKSPACE','Unknown workbench workspace.');return space;};
const validBand=band=>{if(!WIDTH_BANDS.includes(band))fail('INVALID_WORKSPACE','Unknown width band.');return band;};
export function responsiveBand(width) {
  if(typeof width!=='number'||!Number.isFinite(width)||width<=0)fail('INVALID_VIEWPORT','Supply a positive CSS viewport width.');
  return width>=1440?'desktop':width>=1024?'compact':width>=768?'tablet':'mobile';
}
export const workspaceLayoutKey=(space,band)=>`${validSpace(space)}:${validBand(band)}`;

export function defaultWorkspaceLayout(space='build',band='desktop') {
  validSpace(space);validBand(band);
  const types=space==='program'?['build-output','serial','tests']:space==='build'?['connections','properties','sensors']:['sensors','environment','timeline'];
  const panels=types.map(type=>({id:`${space}-${type}`,type}));
  const groups=band==='desktop'?[{id:'bottom-left',panelIds:panels.slice(0,2).map(panel=>panel.id),activePanelId:panels[0].id},{id:'bottom-right',panelIds:[panels[2].id],activePanelId:panels[2].id}]:[{id:'bottom',panelIds:panels.map(panel=>panel.id),activePanelId:panels[0].id}];
  return {schemaVersion:1,mainView:space==='program'?'code':'3d',panels,groups,visibleResources:band==='desktop',visibleAi:band==='desktop',sizes:{mainRatio:0.66,leftWidth:240,rightWidth:340}};
}

export function validateWorkspaceLayout(layout) {
  assertSafeJson(layout,{maxBytes:256*1024});
  if(!layout||layout.schemaVersion!==1||!['3d','2d','code','connections'].includes(layout.mainView)||!Array.isArray(layout.panels)||!Array.isArray(layout.groups)||layout.panels.length>32||layout.groups.length>16)fail('INVALID_LAYOUT','Invalid or unsupported panel layout.');
  const panelIds=new Set(),groupIds=new Set(),assigned=new Set();
  for(const panel of layout.panels) {
    if(!panel||!idPattern.test(panel.id||'')||!idPattern.test(panel.type||'')||panelIds.has(panel.id))fail('INVALID_LAYOUT','Panel IDs must be unique and stable.');
    panelIds.add(panel.id);
    for(const key of ['objectId','signalId'])if(panel[key]!==undefined&&(typeof panel[key]!=='string'||panel[key].length>256))fail('INVALID_LAYOUT','Invalid panel binding.');
  }
  for(const group of layout.groups) {
    if(!group||!idPattern.test(group.id||'')||groupIds.has(group.id)||!Array.isArray(group.panelIds)||!group.panelIds.length||!group.panelIds.includes(group.activePanelId))fail('INVALID_LAYOUT','Panel groups need unique IDs and an active panel.');
    groupIds.add(group.id);
    for(const id of group.panelIds) {
      if(!panelIds.has(id)||assigned.has(id))fail('INVALID_LAYOUT','A visible panel must belong to exactly one group.');
      assigned.add(id);
    }
  }
  if(assigned.size!==panelIds.size)fail('INVALID_LAYOUT','A visible panel is missing its group.');
  for(const key of ['visibleResources','visibleAi'])if(typeof layout[key]!=='boolean')fail('INVALID_LAYOUT','Sidebar visibility must be explicit.');
  if(!layout.sizes||!Number.isFinite(layout.sizes.mainRatio)||layout.sizes.mainRatio<0.2||layout.sizes.mainRatio>0.9||!Number.isFinite(layout.sizes.leftWidth)||layout.sizes.leftWidth<180||layout.sizes.leftWidth>480||!Number.isFinite(layout.sizes.rightWidth)||layout.sizes.rightWidth<240||layout.sizes.rightWidth>640)fail('INVALID_LAYOUT','Panel sizes are outside the supported bounds.');
  return layout;
}

export function validateWorkspaceState(state) {
  assertSafeJson(state,{maxBytes:4*1024*1024});
  if(!state||state.schemaVersion!==1||!state.layouts||typeof state.layouts!=='object'||Array.isArray(state.layouts))fail('INVALID_WORKSPACE','Invalid workbench state.');
  validSpace(state.space);validBand(state.band);
  if(![null,'resources','ai'].includes(state.overlay)||!['project','workbench','ai'].includes(state.mobileView))fail('INVALID_WORKSPACE','Invalid active workbench surface.');
  if(Object.keys(state.layouts).length>12)fail('INVALID_WORKSPACE','Too many workspace layout variants.');
  for(const [key,layout] of Object.entries(state.layouts)) {
    const [space,band,...rest]=key.split(':');
    if(rest.length||workspaceLayoutKey(space,band)!==key)fail('INVALID_WORKSPACE','Invalid layout variant key.');
    validateWorkspaceLayout(layout);
  }
  if(!state.layouts[workspaceLayoutKey(state.space,state.band)])fail('INVALID_WORKSPACE','The active layout is missing.');
  if(state.selection!==null&&(!state.selection||typeof state.selection!=='object'||Array.isArray(state.selection)||Object.keys(state.selection).some(key=>!['objectId','signalId','filePath'].includes(key))||Object.values(state.selection).some(value=>typeof value!=='string'||value.length>256)))fail('INVALID_SELECTION','Invalid workbench selection.');
  return state;
}

export function createWorkspaceState({width=1440,space='build',layouts={},selection=null}={}) {
  const band=responsiveBand(width),key=workspaceLayoutKey(space,band),variants=clone(layouts);
  variants[key]??=defaultWorkspaceLayout(space,band);
  return validateWorkspaceState({schemaVersion:1,space,band,layouts:variants,selection:clone(selection),overlay:null,mobileView:'workbench'});
}

export function createWorkspaceController(initial,{width=1440,space='build',onChange=()=>{}}={}) {
  let state=initial&&Object.keys(initial).length?clone(validateWorkspaceState(initial)):createWorkspaceState({width,space});
  const listeners=new Set();let sequence=0;
  const layoutKey=()=>workspaceLayoutKey(state.space,state.band);
  const emit=(type)=>{
    const event={type,state:clone(state)};
    try{onChange(clone(event));}catch{/* State cannot depend on a view observer. */}
    for(const listener of listeners)try{listener(clone(event));}catch{/* Other view subscribers still receive the state. */}
    return clone(state);
  };
  const updateLayout=(fn,type)=>{
    const next=clone(state.layouts[layoutKey()]);fn(next);validateWorkspaceLayout(next);state.layouts[layoutKey()]=next;return emit(type);
  };
  const ensureLayout=()=>{state.layouts[layoutKey()]??=defaultWorkspaceLayout(state.space,state.band);};
  const api={
    get:()=>clone(state),
    restore(value,{width=1440}={}) {
      const replacement=value&&Object.keys(value).length?clone(validateWorkspaceState(value)):createWorkspaceState({width});
      replacement.band=responsiveBand(width);replacement.overlay=null;replacement.mobileView='workbench';
      const key=workspaceLayoutKey(replacement.space,replacement.band);replacement.layouts[key]??=defaultWorkspaceLayout(replacement.space,replacement.band);
      state=validateWorkspaceState(replacement);return emit('restore');
    },
    subscribe(listener){listeners.add(listener);return()=>listeners.delete(listener);},
    setWidth(value) {
      const band=responsiveBand(value);
      if(band===state.band)return clone(state);
      state.band=band;state.overlay=null;state.mobileView='workbench';ensureLayout();return emit('resize');
    },
    setSpace(value){validSpace(value);if(value===state.space)return clone(state);state.space=value;ensureLayout();return emit('space');},
    getLayout:()=>clone(state.layouts[layoutKey()]),
    setLayout(value){state.layouts[layoutKey()]=clone(validateWorkspaceLayout(value));return emit('layout');},
    resetLayout(){state.layouts[layoutKey()]=defaultWorkspaceLayout(state.space,state.band);return emit('reset-layout');},
    setSelection(value){const next={...state,selection:clone(value)};validateWorkspaceState(next);state=next;return emit('selection');},
    show(surface) {
      if(!['resources','ai','workbench'].includes(surface))fail('INVALID_WORKSPACE','Unknown workbench surface.');
      if(state.band==='desktop') {
        state.overlay=null;state.mobileView='workbench';
        if(surface!=='workbench')return updateLayout(layout=>{layout[surface==='resources'?'visibleResources':'visibleAi']=true;},'surface');
      } else {state.overlay=surface==='workbench'?null:surface;state.mobileView=surface==='resources'?'project':surface==='ai'?'ai':'workbench';}
      return emit('surface');
    },
    closeOverlay(){state.overlay=null;state.mobileView='workbench';return emit('surface');},
    setMainView(value){return updateLayout(layout=>{layout.mainView=value;},'main-view');},
    addPanel(panel,{groupId}={}) {
      assertSafeJson(panel,{maxBytes:16*1024});
      return updateLayout(layout=>{
        const item={...clone(panel),id:panel.id||`${panel.type}-${++sequence}`};
        while(layout.panels.some(existing=>existing.id===item.id)){if(panel.id)fail('INVALID_LAYOUT','This panel ID is already open.');item.id=`${panel.type}-${++sequence}`;}
        layout.panels.push(item);
        let group=layout.groups.find(existing=>existing.id===(groupId||layout.groups[0]?.id));
        if(!group){group={id:groupId||'bottom',panelIds:[],activePanelId:item.id};layout.groups.push(group);}
        group.panelIds.push(item.id);group.activePanelId=item.id;
      },'add-panel');
    },
    closePanel(id){return updateLayout(layout=>{
      if(!layout.panels.some(panel=>panel.id===id))fail('PANEL_NOT_FOUND','This panel is not open.');
      layout.panels=layout.panels.filter(panel=>panel.id!==id);
      for(const group of layout.groups){group.panelIds=group.panelIds.filter(item=>item!==id);if(group.activePanelId===id)group.activePanelId=group.panelIds[0];}
      layout.groups=layout.groups.filter(group=>group.panelIds.length);
    },'close-panel');},
    movePanel(id,{groupId,index=Infinity}={}) {return updateLayout(layout=>{
      if(!layout.panels.some(panel=>panel.id===id)||!idPattern.test(groupId||'')||!(index===Infinity||Number.isSafeInteger(index)&&index>=0))fail('INVALID_LAYOUT','Invalid panel move.');
      for(const group of layout.groups){group.panelIds=group.panelIds.filter(item=>item!==id);if(group.activePanelId===id)group.activePanelId=group.panelIds[0];}
      let destination=layout.groups.find(group=>group.id===groupId);
      if(!destination){destination={id:groupId,panelIds:[],activePanelId:id};layout.groups.push(destination);}
      destination.panelIds.splice(Math.min(index,destination.panelIds.length),0,id);destination.activePanelId=id;
      layout.groups=layout.groups.filter(group=>group.panelIds.length);
    },'move-panel');},
    selectPanel(id){return updateLayout(layout=>{const group=layout.groups.find(item=>item.panelIds.includes(id));if(!group)fail('PANEL_NOT_FOUND','This panel is not open.');group.activePanelId=id;},'select-panel');},
  };
  // Restored desktop preferences are retained, but the active band follows the actual viewport.
  const band=responsiveBand(width);if(state.band!==band){state.band=band;state.overlay=null;state.mobileView='workbench';ensureLayout();}
  return api;
}
