// A separate, opt-in store scoped to this browser origin. This key protects the
// payload from ordinary storage inspection, while same-origin code can use it.
const DATABASE_NAME='aiesp-v3-model-connection';
const STORE_NAME='private-connection';
const CONNECTION_KEY='current';
const MAX_CONFIG_BYTES=16*1024;
const SESSION_TOKEN=/^[a-f0-9]{64}$/;
const CONTROL_CHARACTER=/[\x00-\x1f\x7f]/;
const PROTOCOLS=['openai','openai-compatible','anthropic'];
const encoder=new TextEncoder();

const failure=code=>Object.assign(new Error(code),{code});
const unavailable=()=>failure('MODEL_CONNECTION_STORAGE_UNAVAILABLE');
const invalid=()=>failure('INVALID_MODEL_CONNECTION');

function normalizeConnection(input){
  if(!input||typeof input!=='object'||![null,Object.prototype].includes(Object.getPrototypeOf(input)))throw invalid();
  const fields=Object.getOwnPropertyDescriptors(input);
  const mode=fields.mode?.value;
  const expected=mode==='direct'?['mode','protocol','baseURL','model','apiKey']
    :mode==='local'?['mode','baseUrl','token']:null;
  if(!expected||Reflect.ownKeys(fields).length!==expected.length||
    !expected.every(name=>typeof fields[name]?.value==='string'))throw invalid();
  const rawUrl=fields[mode==='direct'?'baseURL':'baseUrl'].value;
  if(!rawUrl||rawUrl.length>2048||CONTROL_CHARACTER.test(rawUrl)||/[?#]/.test(rawUrl))throw invalid();
  let url;
  try{url=new URL(rawUrl);}catch{throw invalid();}
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)throw invalid();
  if(mode==='local'){
    const token=fields.token.value;
    if(url.protocol!=='http:'||!['127.0.0.1','localhost'].includes(url.hostname)||
      url.pathname!=='/'||!SESSION_TOKEN.test(token))throw invalid();
    return {mode,baseUrl:url.origin,token};
  }
  const protocol=fields.protocol.value;
  const model=fields.model.value.trim();
  const apiKey=fields.apiKey.value;
  if(!PROTOCOLS.includes(protocol)||!model||model.length>256||CONTROL_CHARACTER.test(model)||
    apiKey.length>8192||CONTROL_CHARACTER.test(apiKey))throw invalid();
  return {mode,protocol,baseURL:url.href.replace(/\/$/,''),model,apiKey};
}

export function createModelConnectionStore({indexedDB,crypto,databaseName=DATABASE_NAME}={}){
  let storage,cryptoService;
  try{
    storage=indexedDB===undefined?globalThis.indexedDB:indexedDB;
    cryptoService=crypto===undefined?globalThis.crypto:crypto;
  }catch{ /* Report unavailable when the caller requests an operation. */ }
  const additionalData=encoder.encode('aiesp-v3-model-connection/v1\n'+(globalThis.location?.origin||''));
  let pending=Promise.resolve();
  let closed=false;

  function serialize(operation){
    if(closed)return Promise.reject(unavailable());
    const result=pending.then(operation);
    pending=result.catch(()=>{});
    return result;
  }

  function openDatabase(create){
    return new Promise((resolve,reject)=>{
      let request;
      try{request=storage.open(databaseName,1);}catch{reject(unavailable());return;}
      let absent=false;
      let blocked=false;
      request.onupgradeneeded=event=>{
        if(blocked||!create&&event.oldVersion===0){
          absent=!blocked;
          request.transaction.abort();
          return;
        }
        request.result.createObjectStore(STORE_NAME);
      };
      request.onsuccess=()=>{
        if(blocked)request.result.close();
        else resolve(request.result);
      };
      request.onerror=()=>absent?resolve(null):reject(unavailable());
      request.onblocked=()=>{blocked=true;reject(unavailable());};
    });
  }

  async function transact(mode,operation,{create=false}={}){
    const db=await openDatabase(create);
    if(!db)return null;
    try{
      return await new Promise((resolve,reject)=>{
        const tx=db.transaction(STORE_NAME,mode);
        const request=operation(tx.objectStore(STORE_NAME));
        tx.oncomplete=()=>resolve(request.result);
        tx.onabort=tx.onerror=()=>reject(unavailable());
      });
    }catch{throw unavailable();}
    finally{db.close();}
  }

  function subtleCrypto(){
    if(!cryptoService?.subtle)throw unavailable();
    return cryptoService.subtle;
  }

  return {
    async save(config,{confirmed=false}={}){
      if(confirmed!==true)throw failure('MODEL_CONNECTION_CONSENT_REQUIRED');
      const value=normalizeConnection(config);
      return serialize(async()=>{
        const plain=encoder.encode(JSON.stringify(value));
        if(plain.byteLength>MAX_CONFIG_BYTES)throw invalid();
        if(typeof storage?.open!=='function')throw unavailable();
        const subtle=subtleCrypto();
        let key,iv,ciphertext;
        try{
          key=await subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
          iv=cryptoService.getRandomValues(new Uint8Array(12));
          ciphertext=await subtle.encrypt({name:'AES-GCM',iv,additionalData},key,plain);
        }catch{throw unavailable();}
        finally{plain.fill(0);}
        await transact('readwrite',store=>store.put({version:1,key,iv,ciphertext},CONNECTION_KEY),{create:true});
      });
    },
    load(){
      return serialize(async()=>{
        const record=await transact('readonly',store=>store.get(CONNECTION_KEY));
        if(record==null)return null;
        const subtle=subtleCrypto();
        const {version,key,iv,ciphertext}=record;
        if(version!==1||key?.type!=='secret'||key.extractable!==false||key.algorithm?.name!=='AES-GCM'||
          key.algorithm.length!==256||!(iv instanceof Uint8Array)||iv.byteLength!==12||
          !(ciphertext instanceof ArrayBuffer)||ciphertext.byteLength<=16||ciphertext.byteLength>MAX_CONFIG_BYTES+16){
          throw failure('MODEL_CONNECTION_CORRUPT');
        }
        let plain;
        try{
          plain=new Uint8Array(await subtle.decrypt({name:'AES-GCM',iv,additionalData},key,ciphertext));
          return normalizeConnection(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(plain)));
        }catch{throw failure('MODEL_CONNECTION_CORRUPT');}
        finally{plain?.fill(0);}
      });
    },
    clear(){
      return serialize(async()=>{await transact('readwrite',store=>store.delete(CONNECTION_KEY));});
    },
    close(){closed=true;},
  };
}
