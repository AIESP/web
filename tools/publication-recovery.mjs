// Private, task-owned recovery state. HMAC detects damaged/edited checkpoints;
// filesystem ownership remains the trust boundary (not hostile local writers).
import {readFile,writeFile,mkdir,rename,open} from 'node:fs/promises';
import {dirname} from 'node:path';
import {createHash,createHmac,randomBytes} from 'node:crypto';
export const sha256=b=>createHash('sha256').update(b).digest('hex');
export const canonical=v=>JSON.stringify(v);
export async function atomicJson(path,value){await mkdir(dirname(path),{recursive:true});const temp=path+'.'+randomBytes(8).toString('hex')+'.tmp';const handle=await open(temp,'wx',0o600);try{await handle.writeFile(JSON.stringify(value,null,2)+'\n');await handle.sync();}finally{await handle.close();}await rename(temp,path);}
export async function createRecoveryKey(path){const key=randomBytes(32);await writeFile(path,key,{flag:'wx',mode:0o600});return key;}
export async function readRecoveryKey(path){const key=await readFile(path);if(key.length!==32)throw Error('Invalid owned recovery key');return key;}
export const seal=(value,key)=>({value,authentication:createHmac('sha256',key).update(canonical(value)).digest('hex')});
export async function readSealed(path,key){const v=JSON.parse(await readFile(path));if(Object.keys(v).sort().join()!=='authentication,value'||seal(v.value,key).authentication!==v.authentication)throw Error('Invalid recovery authentication: '+path);return v.value;}
export function errorDiagnostic(error){const seen=new Set();const describe=(e,depth=0)=>{if(!e||seen.has(e)||depth>=12)return null;seen.add(e);const message=String(e.message||e).replace(/https?:\/\/[^\s]+/g,s=>{try{const u=new URL(s);u.username='';u.password='';u.search='';return u.href;}catch{return '[URL]';}});return{name:String(e.name||'Error'),message,...(e.code?{code:String(e.code)}:{}),...(e.cause?{cause:describe(e.cause,depth+1)}:{}),...(Array.isArray(e.errors)?{errors:e.errors.map(x=>describe(x,depth+1))}:{})};};return{error:describe(error),...(error?.publicVerification?{publicVerification:error.publicVerification}:{}),...(error?.publicTransport?{publicTransport:error.publicTransport}:{})};}
