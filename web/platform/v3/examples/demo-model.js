import {forkProjectDocument,projectError} from '../project.js';

// Temporary demos may expose verified metadata and firmware independently
// of one large model. No partial project is written to a project store.
export async function prepareDemoModel({template,name,store,whenPreviewReady,onError=()=>{}}) {
  const {project,assets,geometry}=template;
  const {resource,modelId,total,load}=geometry;
  const initial=forkProjectDocument({...project,checkpoints:[]},{name});
  const put=async (record,data)=>{
    const saved=await store.putAsset(data,{kind:'source',mime:record.mime});
    if(saved.sha256!==record.sha256||saved.bytes!==record.bytes)
      throw projectError('INVALID_EXAMPLE','The demo file does not match its receipt.');
  };
  for(const asset of assets)await put(asset,asset.data);
  let resolve,active,unwatch,disposed=false;
  const ready=new Promise(done=>{resolve=done;});
  const listeners=new Set();
  let state={phase:'waiting',loaded:0,total};
  const notify=change=>{
    if(disposed||state.phase==='ready')return;
    state={...state,...change};
    if(state.phase==='ready')unwatch?.();
    for(const listener of listeners)try{listener({...state});}catch(error){onError(error);}
  };
  const pending=()=>state.phase!=='ready';
  const start=async()=>{
    if(disposed||active||!pending())return;
    active=new AbortController();
    try {
      notify({phase:'download',loaded:0,attempt:1,code:null});
      const data=await load({onProgress:notify,signal:active.signal});
      if(disposed||!pending())return;
      await put(resource,data);
      if(disposed||!pending())return;
      // Release the renderer first. Keep the indicator visible until the
      // first assembly has been placed, even on slower devices.
      resolve(true);
      if(whenPreviewReady)await whenPreviewReady();
      notify({phase:'ready',loaded:total});
    }catch(error){
      if(!disposed)notify({phase:'failed',code:error.code??'EXAMPLE_UNAVAILABLE'});
    }finally{active=null;}
  };
  return {initial,download:{
    modelId,start,ready,
    get pending(){return pending();},
    get state(){return {...state};},
    subscribe(listener){listeners.add(listener);listener({...state});return ()=>listeners.delete(listener);},
    watchProject(controller){
      // Removing the entire assembly also removes the need for its file.
      // A future kit restore supplies its own verified bytes.
      unwatch=controller.subscribe(({project})=>{
        if(project.resources.some(item=>item.sha256===resource.sha256))return;
        active?.abort();
        resolve(false);
        notify({phase:'ready',removed:true});
      });
    },
    // Only the renderer waits across a retry. User commands fail promptly
    // with a specific reason instead of queuing behind a network request.
    previewStore:{async getAsset(hash){
      if(hash===resource.sha256&&pending()&&!(await ready))return null;
      return store.getAsset(hash);
    }},
    assertReady(){
      if(!pending())return;
      const failed=state.phase==='failed';
      throw projectError(failed?'MODEL_DOWNLOAD_FAILED':'MODEL_DOWNLOADING',failed
        ?'The model download failed. Retry it in the workbench header.'
        :'The 3D model is downloading. You can edit files and part materials now. Retry this operation when ready.');
    },
    dispose(){disposed=true;unwatch?.();active?.abort();listeners.clear();resolve(false);},
  }};
}
