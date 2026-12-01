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
export const MAX_REJECTED_PAGE_ARCHIVE_BYTES=2*1024*1024;
export function createPageStateStore({storage,sessionStorage,key=PAGE_STATE_KEY,identity='workbench',validateScene=()=>true,now=Date.now,locks=globalThis.navigator?.locks}={}) {
  const archivePrefix=key+':rejected-pages:v1:',areas=[['tab',sessionStorage],['persistent',storage]],observedRejected=new Map();
  const bytes=value=>new TextEncoder().encode(value).length;
  const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
  function checked(value){
    if(!plain(value)||!plain(value.scene)||!plain(value.ui))throw Error('Invalid saved page.');
    json(value);if(!validateScene(value.scene))throw Error('Saved scene is no longer valid.');
    return value;
  }
  function envelope(raw,matchIdentity=true){
    if(typeof raw!=='string'||raw.length>MAX_PAGE_STATE_BYTES||bytes(raw)>MAX_PAGE_STATE_BYTES)return null;
    const saved=JSON.parse(raw);
    if(!plain(saved)||saved.version!==1||typeof saved.identity!=='string'||matchIdentity&&saved.identity!==identity||!Number.isFinite(saved.savedAt)||!plain(saved.scene)||!plain(saved.ui))return null;
    json(saved);return saved;
  }
  function readRejected(){
    for(const [area,store]of areas)try{
      const raw=store?.getItem(key),saved=envelope(raw);
      if(saved&&!validateScene(saved.scene))observedRejected.set(area,{raw,saved});else observedRejected.delete(area);
    }catch{}
    const entries=[];for(const [area,{raw,saved}]of observedRejected){
      const same=entries.find(entry=>entry.raw===raw);if(same)same.areas.push(area);else entries.push({raw,scene:structuredClone(saved.scene),ui:structuredClone(saved.ui),savedAt:saved.savedAt,areas:[area]});
    }
    return entries;
  }
  function archiveRecords(){
    const records=[];if(!storage||typeof storage.key!=='function')return records;
    if(storage.length>10000)fail('PAGE_ARCHIVE_INVALID','Recovery archive cannot be read.');
    for(let i=0;i<storage.length;i++){
      const name=storage.key(i);if(typeof name!=='string'||!name.startsWith(archivePrefix))continue;
      const raw=storage.getItem(name);if(typeof raw!=='string'||bytes(raw)>MAX_REJECTED_PAGE_ARCHIVE_BYTES)fail('PAGE_ARCHIVE_INVALID','Recovery archive is invalid.');
      const record=JSON.parse(raw);if(!plain(record)||Object.keys(record).some(k=>!['version','archivedAt','raw'].includes(k))||record.version!==1||!Number.isFinite(record.archivedAt)||!envelope(record.raw,false))fail('PAGE_ARCHIVE_INVALID','Recovery archive is invalid.');
      records.push({id:name.slice(archivePrefix.length),name,bytes:bytes(raw),...record});
    }
    return records;
  }
  function readArchived(){
    return archiveRecords().flatMap(record=>{const saved=envelope(record.raw,false);return saved.identity===identity?[{id:record.id,raw:record.raw,scene:structuredClone(saved.scene),ui:structuredClone(saved.ui),savedAt:saved.savedAt,archivedAt:record.archivedAt}]:[];});
  }
  function serialized(value){
    checked(value);const raw=JSON.stringify({version:1,identity,savedAt:now(),scene:value.scene,ui:value.ui});if(bytes(raw)>MAX_PAGE_STATE_BYTES)throw Error('Saved page exceeds the recovery limit.');return raw;
  }
  function writeRaw(raw){
    let tab=false,persistent=false;
    try{sessionStorage?.setItem(key,raw);tab=!!sessionStorage;}catch{}
    try{storage?.setItem(key,raw);persistent=!!storage;}catch{}
    if(!tab&&!persistent)throw Error('Browser page storage is unavailable.');
    return {tab,persistent};
  }
  return {
    read(){
      readRejected();
      for(const [,area]of areas)try{
        const saved=envelope(area?.getItem(key));if(!saved)continue;
        checked(saved);return {scene:structuredClone(saved.scene),ui:structuredClone(saved.ui)};
      }catch{}
      return null;
    },
    readRejected,readArchived,
    write(value){
      const raw=serialized(value);if(readRejected().length)fail('PAGE_STATE_REVIEW_REQUIRED','Saved scene requires review before replacement.');return writeRaw(raw);
    },
    async replaceRejected(value){
      const raw=serialized(value);
      if(!readRejected().length)return writeRaw(raw);
      // One origin/key owns one append-only archive, across page identities.
      // Serializing the entire read/check/archive/replace sequence prevents two
      // tabs from both consuming the same remaining count or byte capacity.
      if(typeof locks?.request!=='function')fail('PAGE_ARCHIVE_UNAVAILABLE','Original page could not be archived.');
      return locks.request(archivePrefix,{mode:'exclusive'},()=>{
        const pending=readRejected();if(!pending.length)return writeRaw(raw);
        const active=areas.map(([,area])=>area?.getItem(key)??null);
        if(!storage||typeof storage.key!=='function')fail('PAGE_ARCHIVE_UNAVAILABLE','Original page could not be archived.');
        const capacity=records=>{
          const total=records.reduce((sum,record)=>sum+record.bytes,0);
          if(records.length>32||total>MAX_REJECTED_PAGE_ARCHIVE_BYTES)fail('PAGE_ARCHIVE_FULL','Original page archive is full.');
          return total;
        };
        const records=archiveRecords(),additions=[];let archiveBytes=capacity(records),sequence=0;
        for(const entry of pending)if(!records.some(record=>record.raw===entry.raw)){
          const record={version:1,archivedAt:now(),raw:entry.raw},archived=JSON.stringify(record);
          additions.push(archived);archiveBytes+=bytes(archived);
        }
        // Check the complete batch before writing even its first original.
        if(records.length+additions.length>32||archiveBytes>MAX_REJECTED_PAGE_ARCHIVE_BYTES)fail('PAGE_ARCHIVE_FULL','Original page archive is full.');
        for(const archived of additions){
          let name;do{name=archivePrefix+(globalThis.crypto?.randomUUID?.()||`${Date.now().toString(36)}-${sequence++}`);}while(storage.getItem(name)!==null);
          try{storage.setItem(name,archived);if(storage.getItem(name)!==archived)throw Error('Archive was not retained.');}catch{fail('PAGE_ARCHIVE_UNAVAILABLE','Original page could not be archived.');}
          // Older or unrelated writers may not take our lock. Detect their
          // overflow and leave every active original untouched; never delete
          // an archive another tab may already have relied on.
          capacity(archiveRecords());
        }
        capacity(archiveRecords());
        if(areas.some(([,area],index)=>(area?.getItem(key)??null)!==active[index]))fail('PAGE_STATE_CONFLICT','Saved page changed before replacement.');
        const result=writeRaw(raw);if(readRejected().length)fail('PAGE_STATE_REPLACEMENT_INCOMPLETE','Original page is archived; active page could not be replaced.');return {...result,archived:pending.length};
      });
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
