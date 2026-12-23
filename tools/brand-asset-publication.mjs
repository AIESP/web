// Node publication adapter: runtime validation and real public GETs, no proxy or fallback.
import {setTimeout as delay} from 'node:timers/promises';
import {readFile,readdir,lstat,writeFile} from 'node:fs/promises';
import {resolve,join,relative,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {createBrandAssetLoader,validateBrandAssetIndex} from '../web/platform/brand-assets.js';
export const INTERMEDIATE_MARKER='.brand-raw-intermediate.json',PUBLICATION_BYTE_LIMIT=1_000_000_000;
export const byteReceipt=bytes=>({sha256:createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length});
export async function* publicationFiles(root){for(const e of await readdir(root,{withFileTypes:true})){const p=join(root,e.name);if(e.isSymbolicLink())throw Error('Publication refuses symlinks: '+relative(root,p));if(e.isDirectory())yield*publicationFiles(p);else if(e.isFile())yield p;}}
export async function publicationInventory(root){const rows=[];for await(const file of publicationFiles(root)){if(relative(root,file)===INTERMEDIATE_MARKER)continue;rows.push({path:relative(root,file).split(sep).join('/'),...byteReceipt(await readFile(file))});}rows.sort((a,b)=>a.path.localeCompare(b.path));return{files:rows,bytes:rows.reduce((n,r)=>n+r.bytes,0),inventorySha256:byteReceipt(Buffer.from(JSON.stringify(rows))).sha256};}
export async function readIntermediate(root,{required=false}={}){let b;try{b=await readFile(join(root,INTERMEDIATE_MARKER));}catch(e){if(e.code!=='ENOENT')throw e;if(required)throw Error('Final assembly requires an explicit checked brand-raw intermediate');return null;}const m=JSON.parse(b);if(m.schemaVersion!==1||m.status!=='NOT_DEPLOYABLE'||!m.originalSource||!Array.isArray(m.files)||!m.checkedModels?.allDecodedGeometryBytesIdentical)throw Error('Invalid intermediate marker');return m;}
export async function verifyIntermediate(root){const m=await readIntermediate(root,{required:true}),actual=await publicationInventory(root);if(actual.inventorySha256!==m.inventorySha256||actual.bytes!==m.bytes||JSON.stringify(actual.files)!==JSON.stringify(m.files))throw Error('Intermediate file inventory mismatch');return m;}
// Node-only staging. Re-read the same pinned object after a connection reset,
// including a reset in the response stream. Each attempt checks the entire
// payload again. No alternative URL, partial byte reuse or HTTP fallback.
async function readPublicationAsset(read,signal){
  for(let attempt=0;;attempt++){
    signal?.throwIfAborted();
    try{return await read();}
    catch(error){
      signal?.throwIfAborted();
      if(attempt>=2||error?.name==='AbortError'||
        (error?.code!=='ECONNRESET'&&error?.cause?.code!=='ECONNRESET'))throw error;
      console.warn('Model staging connection reset. Retrying pinned GET '+(attempt+1)+'/2.');
      await delay(250*4**attempt,undefined,{signal});
    }
  }
}
export async function verifiedPublicationDistribution(platform,indexFile,{fetchImpl=(...args)=>fetch(...args)}={}){
 const bytes=await readFile(indexFile),index=validateBrandAssetIndex(JSON.parse(bytes)),receipt=JSON.parse(await readFile(indexFile+'.receipt.json'));if(receipt.status!=='PUBLIC_VERIFIED'||receipt.index?.sha256!==byteReceipt(bytes).sha256||receipt.index?.bytes!==bytes.length)throw Error('Matching PUBLIC_VERIFIED receipt required');const url=pathToFileURL(resolve(platform,'brand-assets.json')),descriptor={url:'./brand-assets.json',...byteReceipt(bytes)},config=await readFile(resolve(platform,'brand-asset-config.js'),'utf8');if(!config.includes(JSON.stringify(descriptor)))throw Error('Final generated config/index binding mismatch');const local=await readFile(url);if(!local.equals(bytes))throw Error('Final local index differs');
 const loader=createBrandAssetLoader({descriptor,platformUrl:pathToFileURL(resolve(platform)+'/'),fetchImpl:async(u,o)=>{if(String(u)===url.href+'?sha256='+descriptor.sha256){const r=new Response(bytes);Object.defineProperty(r,'url',{value:String(u)});return r;}return fetchImpl(u,o);}});
 const mapped=(url,kind,sha,signal)=>readPublicationAsset(()=>loader.mapped(url,kind,sha,signal),signal);
 return {loader:{...loader,mapped},index,receipt};
}
export async function checkPublicationClosure(root){
 const platform=resolve(root,'platform'),rows=[];
 const check=async(name,base,reason)=>{if(typeof name!=='string'||!(/^(?:\.\/|assets\/|knowledge\/)/.test(name))||name.includes('${'))return;const u=new URL(name,pathToFileURL(base+'/'));u.search='';u.hash='';if(u.protocol!=='file:')throw Error('Unexpected local catalog URL');const path=decodeURIComponent(u.pathname),rel=relative(platform,path);if(rel==='..'||rel.startsWith('..'+sep))throw Error('Catalog local URL escapes platform');const s=await lstat(path);if(!s.isFile()||s.isSymbolicLink())throw Error('Missing ordinary catalog dependency: '+name);rows.push({path:relative(root,path).split(sep).join('/'),reason});};
 const scan=async(value)=>{if(typeof value==='string')await check(value,platform,'catalog local URL');else if(Array.isArray(value))for(const x of value)await scan(x);else if(value&&typeof value==='object')for(const x of Object.values(value))await scan(x);};
 for(const name of await readdir(join(platform,'catalog')))if(name.endsWith('.json'))await scan(JSON.parse(await readFile(join(platform,'catalog',name))));return{catalogLocalReferences:rows.length,allPresent:true};
}
export function assertPublicationBudget(bytes,limit=PUBLICATION_BYTE_LIMIT){if(!Number.isSafeInteger(bytes)||bytes<0||!Number.isSafeInteger(limit)||limit<0||limit>PUBLICATION_BYTE_LIMIT)throw Error('Invalid publication budget');if(bytes>limit)throw Error(`Published site exceeds the conservative 1 GB Pages budget: ${bytes} bytes.`);return{publishedBytes:bytes,publishedByteLimit:limit};}
