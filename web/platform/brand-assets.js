import {BRAND_ASSET_INDEX} from './brand-asset-config.js';
import {readModelBinary} from './model-binary.js';
export const BRAND_ASSET_LIMIT=64*1024*1024;
const INDEX_LIMIT=4*1024*1024,BRANDS=new Set(['m5stack','waveshare','seeed','lilygo','cloudzao','espressif']);
const MODES=new Set(['gzip','gzip-xor-shuffle-24','gzip-split-indexed-12']);
const hash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
const exact=(value,keys)=>object(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const count=value=>Number.isSafeInteger(value)&&value>=0&&value<=BRAND_ASSET_LIMIT;
const mode=value=>value===null||MODES.has(value);
const logical=value=>typeof value==='string'&&/^[A-Za-z0-9_][A-Za-z0-9._/-]*$/.test(value)&&!value.split('/').some(p=>!p||p==='.'||p==='..');
const image=/\.(?:png|jpe?g|webp|gif|avif|svg)$/i;
const fail=(code,detail)=>{const error=Error(`Brand asset ${code}: ${detail}`);error.code='BRAND_ASSET_'+code.toUpperCase();return error;};
const abort=signal=>{if(signal?.aborted)throw signal.reason||new DOMException('Aborted','AbortError');};
export async function brandAssetSha256(bytes){if(!globalThis.crypto?.subtle)throw fail('integrity','SHA-256 requires a secure browser context');return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');}
export function brandAssetRawUrl(entry){
  if(!BRANDS.has(entry.brand)||!/^[a-f0-9]{40}$/.test(entry.commit||''))throw fail('policy','Untrusted brand or unpinned commit');
  const path=entry.path;
  if(!logical(path))throw fail('policy','Invalid material path');
  const cas=path.match(/^(?:runtime|sources)\/objects\/([a-f0-9]{2})\/([a-f0-9]{64})(\.[a-z0-9.]+)$/),generated=path.match(/^distribution\/v1\/geometry\/(gzip|gzip-xor-shuffle-24|gzip-split-indexed-12)\/([a-f0-9]{64})\.bin\.gz$/),namedImage=/^(?:runtime|sources)\/models\/[A-Za-z0-9][A-Za-z0-9._-]*\/(?:[A-Za-z0-9][A-Za-z0-9._-]*\/)*[A-Za-z0-9][A-Za-z0-9._-]*\.(?:png|jpe?g|webp|gif|avif|svg)$/.test(path);
  if(cas){if(cas[1]!==cas[2].slice(0,2)||cas[2]!==entry.wire?.sha256)throw fail('policy','CAS digest binding');}
  else if(generated){if(entry.kind!=='geometry'||generated[1]!==entry.wire?.compression||generated[2]!==entry.wire?.sha256)throw fail('policy','Distribution digest or mode binding');}
  else if(!namedImage||entry.kind!=='texture')throw fail('policy','Material object path outside supported asset storage');
  if(entry.kind==='texture'&&!image.test(path))throw fail('policy','Unsupported image object');
  return new URL(`https://raw.githubusercontent.com/AIESP/${entry.brand}/${entry.commit}/${path}`);
}
export function validateBrandAssetIndex(value){
  if(!exact(value,['schemaVersion','entries'])||value.schemaVersion!==1||!object(value.entries)||Object.keys(value.entries).length>8192)throw fail('index','Invalid schema or entry limit');
  const entries=Object.create(null);
  for(const [name,entry]of Object.entries(value.entries)){
    if(!logical(name)||name.endsWith('/model.json')||!['geometry','texture'].includes(entry?.kind))throw fail('index','Invalid logical asset or kind');
    const geometry=entry.kind==='geometry',keys=['brand','commit','path','kind','source','wire',...(geometry?['decoded']:[])];
    if(!exact(entry,keys)||!exact(entry.source,['sha256','bytes',...(geometry?['compression']:[])])||!exact(entry.wire,['sha256','bytes',...(geometry?['compression']:[])])||![entry.source,entry.wire].every(p=>hash(p.sha256)&&count(p.bytes)))throw fail('index','Invalid byte receipt');
    if(geometry){if(!mode(entry.source.compression)||!mode(entry.wire.compression)||!exact(entry.decoded,['sha256','bytes'])||!hash(entry.decoded.sha256)||!count(entry.decoded.bytes)||entry.decoded.bytes%24)throw fail('index','Invalid geometry receipt');}
    else if(!image.test(name)||entry.source.sha256!==entry.wire.sha256||entry.source.bytes!==entry.wire.bytes)throw fail('index','Texture source bytes must be unchanged');
    brandAssetRawUrl(entry);const copy=structuredClone(entry);Object.freeze(copy.source);Object.freeze(copy.wire);if(copy.decoded)Object.freeze(copy.decoded);entries[name]=Object.freeze(copy);
  }
  return Object.freeze({schemaVersion:1,entries:Object.freeze(entries)});
}
async function bounded(response,expected,limit,label){
  if(!response.body)throw fail('download',label+' empty response');
  // Fetch exposes the HTTP-decoded body; CDN Content-Length may describe gzip/br transfer bytes.
  // The declared logical wire length is enforced on every actual body chunk below.
  const advertised=response.headers.get('content-length');
  if(advertised!==null&&(!/^\d+$/.test(advertised)||Number(advertised)>limit)){await response.body.cancel().catch(()=>{});throw fail('length',label+' Content-Length exceeds limit');}
  const reader=response.body.getReader(),chunks=[];let size=0;
  try{for(;;){const{done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>expected||size>limit)throw fail('length',label+' exceeds declared size');chunks.push(value);}}
  catch(error){await reader.cancel(error).catch(()=>{});throw error;}finally{reader.releaseLock();}
  if(size!==expected)throw fail('length',label+' truncated body');
  const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.length;}return bytes;
}
export function createBrandAssetLoader({descriptor=BRAND_ASSET_INDEX,platformUrl=new URL('./',import.meta.url),fetchImpl=(...args)=>globalThis.fetch(...args)}={}){
  platformUrl=new URL('./',platformUrl);const assets=new URL('assets/',platformUrl);let indexState;const transfers=new Map();
  async function index(signal){
    if(descriptor===null)return null;
    if(!exact(descriptor,['url','sha256','bytes'])||descriptor.url!=='./brand-assets.json'||!hash(descriptor.sha256)||!Number.isSafeInteger(descriptor.bytes)||descriptor.bytes<1||descriptor.bytes>INDEX_LIMIT)throw fail('index','Invalid local index descriptor');
    if(!indexState){const state={controller:new AbortController(),users:0,settled:false};indexState=state;state.promise=(async()=>{const url=new URL(descriptor.url,platformUrl);url.searchParams.set('sha256',descriptor.sha256);const r=await fetchImpl(url,{signal:state.controller.signal,credentials:'same-origin',redirect:'error',cache:'no-store'});if(!r.ok||r.redirected||r.url!==url.href){await r.body?.cancel().catch(()=>{});throw fail('index','Local index HTTP/redirect failure');}const b=await bounded(r,descriptor.bytes,INDEX_LIMIT,'index');if(await brandAssetSha256(b)!==descriptor.sha256)throw fail('integrity','Local index SHA-256');let value;try{value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b));}catch{throw fail('index','Invalid local JSON');}return validateBrandAssetIndex(value);})().then(value=>{state.settled=true;return value;},error=>{state.settled=true;if(indexState===state)indexState=null;throw error;});}
    const state=indexState;state.users++;let stop;
    try{return await(signal?new Promise((resolve,reject)=>{stop=()=>reject(signal.reason||new DOMException('Aborted','AbortError'));signal.addEventListener('abort',stop,{once:true});if(signal.aborted)stop();state.promise.then(resolve,reject);}):state.promise);}
    finally{if(stop)signal.removeEventListener('abort',stop);state.users--;if(!state.users&&!state.settled){state.controller.abort();if(indexState===state)indexState=null;}}
  }
  function key(url){url=new URL(url);if(url.origin!==assets.origin||!url.pathname.startsWith(assets.pathname)||url.username||url.password||url.hash)throw fail('policy','Logical asset must stay inside local platform/assets');const name=url.pathname.slice(assets.pathname.length);if(!logical(name))throw fail('policy','Invalid logical asset');return name;}
  async function mapped(url,kind,expectedSha,signal){
    abort(signal);if(descriptor===null)return null;const name=key(url),entry=(await index(signal)).entries[name];abort(signal);if(!entry)return null;
    if(entry.kind!==kind)throw fail('binding',name+' resource kind');
    if(expectedSha!==undefined&&(!hash(expectedSha)||entry.source.sha256!==expectedSha))throw fail('binding',name+' source artifact SHA-256');
    const remote=brandAssetRawUrl(entry),r=await fetchImpl(remote,{signal,mode:'cors',credentials:'omit',redirect:'error',cache:'force-cache'});
    if(!r.ok||r.redirected||r.url!==remote.href){await r.body?.cancel().catch(()=>{});throw fail('download',name+' HTTP/redirect failure');}
    const bytes=await bounded(r,entry.wire.bytes,BRAND_ASSET_LIMIT,name);abort(signal);if(await brandAssetSha256(bytes)!==entry.wire.sha256)throw fail('integrity',name+' wire SHA-256');abort(signal);
    let binary;if(kind==='geometry'){binary=await readModelBinary(new Response(bytes),entry.wire.compression??undefined,BRAND_ASSET_LIMIT);if(binary.byteLength!==entry.decoded.bytes||await brandAssetSha256(binary)!==entry.decoded.sha256)throw fail('integrity',name+' expanded geometry');abort(signal);}
    const receipt={logicalPath:name,url:remote.href,source:entry.source,wire:entry.wire,...(entry.decoded?{decoded:entry.decoded}:{})};transfers.set(name,receipt);return{bytes,binary,entry,receipt};
  }
  return {mapped,async geometry(url,compression,expectedSha,signal){const resource=await mapped(url,'geometry',expectedSha,signal);if(resource){if(resource.entry.source.compression!==(compression??null))throw fail('binding','Logical geometry compression');return resource.binary;}const r=await fetchImpl(url,{signal});if(!r.ok)throw Error(`Model geometry HTTP ${r.status}`);return readModelBinary(r,compression);},getTransfers:()=>structuredClone([...transfers.values()])};
}
export const brandAssets=createBrandAssetLoader();
export function assertSelfContainedBrandSvg(bytes){const text=new TextDecoder().decode(bytes);if(/<(?:script|foreignObject)\b|@import/i.test(text))throw fail('image','SVG executable or external content');for(const m of text.matchAll(/(?:href\s*=\s*["']([^"']*)["']|url\(\s*["']?([^"')\s]+))/gi)){const ref=(m[1]??m[2]).trim();if(ref&&!ref.startsWith('#')&&!ref.startsWith('data:'))throw fail('image','SVG must be self-contained');}}
const MIMES={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',avif:'image/avif',svg:'image/svg+xml'};
export async function loadBrandTexture(THREE,url,expectedSha,signal,loader=brandAssets){
  const resource=await loader.mapped(url,'texture',expectedSha,signal);abort(signal);if(!resource)return new THREE.TextureLoader().loadAsync(url.href);
  const extension=resource.entry.path.split('.').at(-1).toLowerCase();if(extension==='svg')assertSelfContainedBrandSvg(resource.bytes);const objectUrl=URL.createObjectURL(new Blob([resource.bytes],{type:MIMES[extension]}));let texture;
  try{return await new Promise((resolve,reject)=>{const image=new Image(),stop=()=>{cleanup();image.src='';reject(signal.reason||new DOMException('Aborted','AbortError'));},cleanup=()=>{signal?.removeEventListener('abort',stop);image.onload=null;image.onerror=null;};image.onload=()=>{cleanup();try{abort(signal);texture=new THREE.Texture(image);texture.needsUpdate=true;texture.userData.brandAsset=resource.receipt;resolve(texture);}catch(error){reject(error);}};image.onerror=()=>{cleanup();reject(fail('image',resource.receipt.logicalPath+' decode failed'));};signal?.addEventListener('abort',stop,{once:true});image.src=objectUrl;});}
  finally{URL.revokeObjectURL(objectUrl);if(signal?.aborted)texture?.dispose();}
}
