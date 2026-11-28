// Page recovery stores configuration and presentation, never an emulator RAM snapshot.
export const PAGE_STATE_KEY='aiesp:workbench-state:v1';
export const MAX_PAGE_STATE_BYTES=512*1024;
const plain=value=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.getPrototypeOf(value)===Object.prototype;
function json(value,depth=0,budget={left:30000}) {
  if(--budget.left<0||depth>32)throw Error('Page state is too complex.');
  if(value===null||typeof value==='boolean')return;
  if(typeof value==='string'){if(value.length>262144)throw Error('Page state text is too large.');return;}
  if(typeof value==='number'&&Number.isFinite(value))return;
  if(Array.isArray(value)){for(const item of value)json(item,depth+1,budget);return;}
  if(!plain(value))throw Error('Page state must contain JSON values only.');
  for(const [key,item]of Object.entries(value)){if(item===undefined)continue;if(['__proto__','constructor','prototype'].includes(key))throw Error('Unsafe page state key.');json(item,depth+1,budget);}
}
export function pageStateIdentity(hash='') {
  const params=new URLSearchParams(hash.replace(/^#/,''));
  if(!params.has('scene')&&!params.has('recording'))return 'workbench';
  params.sort();return 'shared:'+params.toString();
}
export const canRecoverPage=(hash,navigationType)=>pageStateIdentity(hash)==='workbench'||['reload','back_forward'].includes(navigationType);
export function createPageStateStore({storage,sessionStorage,key=PAGE_STATE_KEY,identity='workbench',validateScene=()=>true,now=Date.now}={}) {
  function checked(value){
    if(!plain(value)||!plain(value.scene)||!plain(value.ui))throw Error('Invalid saved page.');
    json(value);if(!validateScene(value.scene))throw Error('Saved scene is no longer valid.');
    return value;
  }
  return {
    read(){
      for(const area of [sessionStorage,storage])try{
        const raw=area?.getItem(key);if(!raw||raw.length>MAX_PAGE_STATE_BYTES||new TextEncoder().encode(raw).length>MAX_PAGE_STATE_BYTES)continue;
        const saved=JSON.parse(raw);if(saved.version!==1||saved.identity!==identity||!Number.isFinite(saved.savedAt))continue;
        checked(saved);return {scene:structuredClone(saved.scene),ui:structuredClone(saved.ui)};
      }catch{}
      return null;
    },
    write(value){
      checked(value);const raw=JSON.stringify({version:1,identity,savedAt:now(),scene:value.scene,ui:value.ui});
      if(new TextEncoder().encode(raw).length>MAX_PAGE_STATE_BYTES)throw Error('Saved page exceeds the recovery limit.');
      let tab=false,persistent=false;
      try{sessionStorage?.setItem(key,raw);tab=!!sessionStorage;}catch{}
      try{storage?.setItem(key,raw);persistent=!!storage;}catch{}
      if(!tab&&!persistent)throw Error('Browser page storage is unavailable.');
      return {tab,persistent};
    },
  };
}
export function mountPageAutosave({window,document=window.document,snapshot,store,onError=()=>{},delay=180,enabled=()=>true}) {
  let timer=null,disposed=false,last='',reported=false;
  const flush=()=>{
    if(disposed||!enabled())return;window.clearTimeout(timer);timer=null;
    try{const value=snapshot(),raw=JSON.stringify(value);if(raw===last)return;store.write(value);last=raw;reported=false;}
    catch(error){if(!reported){reported=true;onError(error);}}
  };
  const schedule=()=>{if(disposed)return;window.clearTimeout(timer);timer=window.setTimeout(flush,delay);};
  const hidden=()=>{if(document.hidden)flush();};
  const events=['input','change','click','pointerup','wheel','keyup','toggle','scroll'];
  for(const name of events)document.addEventListener(name,schedule,{capture:true,passive:true});
  const stop=()=>{disposed=true;window.clearTimeout(timer);for(const name of events)document.removeEventListener(name,schedule,true);window.removeEventListener('pagehide',leave,true);window.removeEventListener('beforeunload',flush,true);document.removeEventListener('visibilitychange',hidden,true);};
  const leave=()=>{flush();stop();};
  window.addEventListener('pagehide',leave,{capture:true});window.addEventListener('beforeunload',flush,{capture:true});document.addEventListener('visibilitychange',hidden,{capture:true});
  return {schedule,flush,dispose(){if(disposed)return;flush();stop();}};
}
