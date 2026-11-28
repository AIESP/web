// Local recovery bytes stay in IndexedDB, separate from portable scenes and URLs.
const LIMIT=256*1024*1024;
const hash=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
export function createPageFileStore({indexedDB=globalThis.indexedDB,maxBytes=LIMIT,dbName='aiesp-page-files-v1'}={}) {
  let opening;
  const open=()=>opening??=new Promise((resolve,reject)=>{
    if(!indexedDB){reject(Error('Browser file storage is unavailable.'));return;}
    const request=indexedDB.open(dbName,1);request.onupgradeneeded=()=>request.result.createObjectStore('sets',{keyPath:'id'});
    request.onerror=request.onblocked=()=>reject(Error('Browser file storage could not open.'));
    request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>{db.close();opening=null;};resolve(db);};
  });
  async function transaction(mode,operation){const db=await open();return new Promise((resolve,reject)=>{const tx=db.transaction('sets',mode);let result;tx.oncomplete=()=>resolve(result);tx.onabort=tx.onerror=()=>reject(Error('Browser file recovery storage failed.'));operation(tx.objectStore('sets'),value=>{result=value;});});}
  return {
    async save(files,productId){
      if(!Array.isArray(files)||!files.length||files.length>64||files.some(file=>!(file instanceof Blob)||!file.name||file.size<=0)||files.reduce((sum,file)=>sum+file.size,0)>maxBytes)throw Error('Local firmware recovery exceeds the file limit.');
      const records=await Promise.all(files.map(async file=>({name:file.name,type:file.type,lastModified:file.lastModified||0,path:file.webkitRelativePath||'',size:file.size,sha256:await hash(await file.arrayBuffer()),blob:file})));
      const id=crypto.randomUUID(),row={id,productId,at:Date.now(),bytes:files.reduce((sum,file)=>sum+file.size,0),files:records};
      await transaction('readwrite',store=>{store.put(row);const request=store.getAll();request.onsuccess=()=>{let bytes=0,count=0;for(const old of request.result.sort((a,b)=>a.id===id?-1:b.id===id?1:b.at-a.at)){bytes+=old.bytes;if(++count>4||bytes>maxBytes)store.delete(old.id);}};});
      return {id,productId,files:records.map(({blob,...metadata})=>metadata)};
    },
    async load(reference,productId){
      if(!reference||reference.productId!==productId||typeof reference.id!=='string'||reference.id.length>100||!Array.isArray(reference.files)||!reference.files.length||reference.files.length>64)throw Error('Invalid local firmware recovery identity.');
      const row=await transaction('readonly',(store,done)=>{const request=store.get(reference.id);request.onsuccess=()=>done(request.result);});
      if(!row||row.productId!==productId||row.bytes>maxBytes||row.files.length!==reference.files.length)throw Error('The saved local firmware is unavailable.');
      const files=[];
      for(let i=0;i<row.files.length;i++){
        const file=row.files[i],expected=reference.files[i];if(file.name!==expected.name||file.path!==expected.path||file.size!==expected.size||!Number.isSafeInteger(file.size)||file.size<=0||!(file.blob instanceof Blob)||file.blob.size!==file.size||!/^[a-f0-9]{64}$/.test(expected.sha256)||await hash(await file.blob.arrayBuffer())!==expected.sha256)throw Error('Saved local firmware bytes do not match.');
        const restored=new File([file.blob],file.name,{type:file.type,lastModified:file.lastModified});if(file.path)Object.defineProperty(restored,'webkitRelativePath',{value:file.path});files.push(restored);
      }
      return files;
    },
  };
}
