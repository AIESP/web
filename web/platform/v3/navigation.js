import {workbenchDemo} from '../shared-startup.js';
import {WORKBENCH_SPACES,PANEL_TYPES} from './panels.js';
import {isProjectId,projectError,safeProjectPath} from './project.js';

// A view is a location in the UI. Never deserialize a scene, a Dockview
// layout, a command, an external URL, or editor contents from this route.
const choices={
  space:WORKBENCH_SPACES,
  resource:['controller','accessories','project','firmware','models','playground','off'],
  panel:PANEL_TYPES,
  mode:['2d','3d'],
  diagram:['control','power','mechanical','wiring'],
  modelTab:['parts','edit'],
  ai:['chat','tasks','changes','off'],
  drawer:['resources','ai'],
  settings:['general','model'],
};
const sharedKeys=['scene','project','recording','autostart','autoplay','network'];
const routeKeys=['projectId',...Object.keys(choices),'also','target','file','modelId','partId'];
const invalidLink=()=>projectError('INVALID_PROJECT_LINK','Invalid local project link.');

function readView(params){
  const view={};
  const one=key=>params.getAll(key).length===1?params.get(key):null;
  if(params.has('projectId')){
    if(!isProjectId(one('projectId')))throw invalidLink();
    view.projectId=one('projectId');
  }
  for(const [key,allowed] of Object.entries(choices)){
    const value=one(key);
    if(allowed.includes(value))view[key]=value;
  }
  const also=params.getAll('also').filter(id=>PANEL_TYPES.includes(id)&&id!==view.panel);
  if(also.length)view.also=[...new Set(also)].sort();
  if(isProjectId(one('target')))view.target=one('target');
  if(view.modelTab&&isProjectId(one('modelId'))){
    view.modelId=one('modelId');
    if(isProjectId(one('partId')))view.partId=one('partId');
  }
  if(one('file')){
    try{view.file=safeProjectPath(one('file'));}catch{/* Ignore malformed or private file paths. */}
  }
  return view;
}

export function viewFragment(view){
  const params=new URLSearchParams();
  for(const key of routeKeys){
    const value=view[key];
    if(key==='also'){
      for(const id of [...new Set(value||[])].sort())if(id!==view.panel&&PANEL_TYPES.includes(id))params.append(key,id);
    }else if(key==='file'){
      if(value)params.set(key,safeProjectPath(value));
    }else if(key==='projectId'||key==='target'||key==='modelId'||key==='partId'){
      if(isProjectId(value))params.set(key,value);
    }else if(choices[key].includes(value))params.set(key,value);
  }
  return params.toString();
}

export function readProLocation(href){
  const url=new URL(href),params=new URLSearchParams(url.hash.slice(1));
  // Basic's scene and recording and the portable #project payload have
  // separate readers. In particular a scene may auto-start, a local ID may not.
  if(sharedKeys.some(key=>params.has(key))){
    if(params.has('projectId'))throw invalidLink();
    return {view:{},demo:null,keepEntry:true};
  }
  let demo=workbenchDemo(url.href);
  const view=readView(params);
  if(url.searchParams.has('demo')&&url.hash){
    if(view.projectId)throw invalidLink();
    // The original strict, fragment-free link is the only auto-run entry.
    // A bookmarked tab opens the pinned example offline without driving it.
    url.hash='';
    const preset=workbenchDemo(url.href);
    if(preset&&view.space&&[...params.keys()].every(key=>routeKeys.includes(key)))demo={...preset,viewOnly:true};
  }
  return {view,demo,keepEntry:!!demo&&!demo.viewOnly||!!url.hash&&!Object.keys(view).length};
}

export function viewUrl(href,view){
  const url=new URL(href);
  url.hash=viewFragment(view);
  return url.href;
}

// History carries only a validated view. Preserve the original URL on the
// first visit to a portable share or a demo, even after going Back to it.
export function createViewHistory({win,snapshot,restore,reloadEntry,onError}) {
  let active=false,disposed=false,applying=false,holds=0,queued=null,frame=0;
  let last='',replaceNext=false;
  function write({replace=false,keepEntry=false}={}){
    if(disposed||holds||queued)return;
    const view=snapshot(),fragment=viewFragment(view);
    if(last===fragment&&!replace)return;
    const url=keepEntry?win.location.href:viewUrl(win.location.href,view);
    if(!replace&&last){
      // Clicking into the other, already visible pane only moves keyboard
      // focus. Keep the focused tab in the URL without adding a Back step.
      const previous=readView(new URLSearchParams(last));
      replace=previous.panel!==view.panel&&viewFragment({...previous,panel:view.panel,
        also:[previous.panel,...(previous.also||[])]})===fragment&&
        [previous.panel,...(previous.also||[])].includes(view.panel);
    }
    const state={...win.history.state,aiespView:fragment};
    if(replace||replaceNext||url===win.location.href)win.history.replaceState(state,'',url);
    else win.history.pushState(state,'',url);
    last=fragment;replaceNext=false;
  }
  function changed({replace=false}={}){
    if(!active||disposed||applying||holds)return;
    replaceNext||=replace;
    if(frame)return;
    frame=win.requestAnimationFrame(()=>{
      frame=0;
      try{if(!applying&&!holds)write();}catch(error){onError(error);}
      replaceNext=false;
    });
  }
  function cancelFrame(){
    if(frame)win.cancelAnimationFrame(frame);
    frame=0;replaceNext=false;
  }
  async function drain(){
    if(applying||disposed||holds)return;
    applying=true;
    try{
      while(queued&&!disposed&&!holds){
        const current=queued;
        queued=null;
        try{
          const {view,keepEntry}=readProLocation(current.href);
          if(keepEntry&&!current.saved&&reloadEntry){
            // Pasting a different portable share into the same tab can change
            // only the fragment. Let the normal startup code validate and
            // import it. History traversal to an existing share uses its ID.
            const params=new URLSearchParams(new URL(current.href).hash.slice(1));
            if(['scene','project','recording'].some(key=>params.has(key))){
              if(!await reloadEntry(current.href)&&!queued)write({replace:true});
              continue;
            }
          }
          const target=keepEntry&&current.saved?readView(new URLSearchParams(current.saved)):view;
          await restore(target);
          if(!queued)write({replace:true,keepEntry});
        }catch(error){
          // A rejected read/save must not leave the wrong project's URL
          // above the current editor. Do not try the failed operation twice.
          if(!queued)write({replace:true});
          onError(error);
        }
      }
    }finally{applying=false;}
  }
  function backOrForward(event){
    cancelFrame();
    queued={href:win.location.href,saved:event.state?.aiespView};
    void drain().catch(onError);
  }
  return {
    async start(){
      const {view,keepEntry}=readProLocation(win.location.href);
      // The local project was already admitted by the service. A panel or
      // editor which cannot be restored must not strand it behind the splash.
      try{if(Object.keys(view).length)await restore(view);}
      catch(error){onError(error);}
      if(disposed)return;
      active=true;
      win.addEventListener('popstate',backOrForward);
      try{write({replace:true,keepEntry});}catch(error){onError(error);}
    },
    changed,
    hold(){
      holds++;cancelFrame();
      return ()=>{
        if(--holds||applying||disposed)return;
        if(queued)void drain().catch(onError);
        else changed();
      };
    },
    dispose(){disposed=true;cancelFrame();win.removeEventListener('popstate',backOrForward);},
  };
}
