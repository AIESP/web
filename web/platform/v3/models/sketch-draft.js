import {extrusionPart,extrusionSettings} from './sketch-profile.js';
import {clean} from './sketch-outline.js';

export const plateSettings=()=>({outline:'rectangle',widthMm:60,heightMm:36,depthMm:3,cornerMm:4,mode:'solid'});
export function deviceSettings([widthMm,heightMm,depthMm]){
  const wallMm=clean(Math.min(2,Math.max(.6,Math.round(Math.min(widthMm,heightMm)/8)/2)));
  return {outline:'rectangle',mode:'tray',widthMm,heightMm,depthMm,clearanceMm:.5,wallMm,
    floorMm:Math.min(1.6,wallMm),cornerMm:clean(Math.min(5,wallMm+.5))};
}
export function withMode(settings,mode){
  if(mode===settings.mode)return settings;
  const next={...settings,mode};
  if(next.clearanceMm!==undefined){
    const {sizeM}=extrusionPart(settings);
    [next.widthMm,next.heightMm,next.depthMm]=sizeM.map(n=>clean(n*1000));
    delete next.clearanceMm;
  }
  if(mode!=='tray')delete next.floorMm;
  if(mode==='solid')delete next.wallMm;
  else next.wallMm??=clean(Math.min(2,Math.min(next.widthMm,next.heightMm)/5));
  if(mode==='tray')next.floorMm??=clean(Math.min(1.6,next.depthMm/3));
  return next;
}

// Reinterpret the dimension fields without moving the existing surfaces.
export function withReference(settings,enabled,en){
  const p=extrusionPart(settings,en);
  if(enabled)p.profile.clearanceMm=clean(Math.max(0,Math.min(.5,(Math.min(...p.sizeM.slice(0,2))*1000-2*p.profile.wallMm-.5)/2)));
  else delete p.profile.clearanceMm;
  const next=extrusionSettings(p);
  extrusionPart(next,en);
  return next;
}

export function initialCut(part){
  const [w,h]=part.sizeM.map(n=>n*1000-2*(part.profile.wallMm??0));
  const diameterMm=clean(Math.max(.2,Math.min(3.2,Math.min(w,h)/6)));
  const group={diameterMm,xMm:0,yMm:0};
  const cuts=part.profile.holes??[];
  if(cuts.length){
    // Start off the existing holes. Let validation flag a crowded outline.
    const k=cuts.length-1;
    group.xMm=clean([w/4,-w/4,0][k]??0);
    group.yMm=clean(k===2?h/4:0);
  }
  return group;
}

export function draftHistory(initial){
  const undo=[],redo=[];
  let current=structuredClone(initial),group=null;
  const seed=JSON.stringify(initial);
  const snapshot=()=>structuredClone(current);
  function change(mutate,join){
    const next=snapshot();mutate(next);
    if(!join||join!==group){undo.push(current);if(undo.length>40)undo.shift();}
    current=next;group=join;redo.length=0;
  }
  function step(forward=false){
    const from=forward?redo:undo,to=forward?undo:redo;
    if(!from.length)return;
    to.push(current);current=from.pop();group=null;
  }
  return {change,step,get:()=>current,split(){group=null;},dirty:()=>JSON.stringify(current)!==seed,
    canUndo:()=>!!undo.length,canRedo:()=>!!redo.length};
}
