// Explicit, opt-in integration test. It reads credentials in-process and emits no auth data.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createProvider} from '../web/platform/v3/agent/provider.js';
import {createAgentSession} from '../web/platform/v3/agent/session.js';
const args=process.argv.slice(2);const option=name=>{const index=args.indexOf(name);return index<0?undefined:args[index+1];};
const configPath=option('--config');const providerId=option('--provider')||'strata';const output=option('--receipt');const pairingPath=option('--local-relay-pairing-file');const protocol=option('--protocol')||'openai-compatible';
if(!configPath&&(!pairingPath||!option('--model')))throw new Error('Pass --config for the authorized OpenCode provider, or a paired relay plus --model.');
const config=configPath?JSON.parse(await readFile(resolve(configPath),'utf8')):{};const settings=config.provider?.[providerId]||{};
if(configPath&&!Object.keys(settings).length)throw new Error('Configured provider not found.');
const options=settings.options||{};let apiKey=options.apiKey||'';
const envRef=typeof apiKey==='string'&&/^\{env:([^}]+)\}$/.exec(apiKey);if(envRef)apiKey=process.env[envRef[1]]||'';
const model=option('--model')||Object.keys(settings.models||{})[0];let pairing=null;let providerOptions={protocol,baseURL:options.baseURL,model,apiKey,stream:true};
if(pairingPath){
  pairing=JSON.parse(await readFile(resolve(pairingPath),'utf8'));
  const clientModule=option('--local-relay-client');
  const {createLocalModelProviderOptions}=await import(clientModule?pathToFileURL(resolve(clientModule)):new URL('../web/platform/v3/firmware/client.js',import.meta.url));
  providerOptions=createLocalModelProviderOptions({...pairing,protocol,model,stream:true});
}
const transport=createProvider(providerOptions);
const provider={...transport,async complete(effect,host){const reply=await transport.complete(effect,host);if(args.includes('--diagnostic'))console.log(JSON.stringify({turn:effect.turn,toolNames:reply.toolCalls.map(call=>call.name),textExcerpt:reply.text.slice(0,400)}));return reply;}};
const files=new Map();let context={projectId:'aiesp-live-agent-test',revision:0,epoch:1};let toolCalls=0;let writes=0;const events=[];
const registry={list:()=>[
  {name:'project_write_file',description:'Actually write a UTF-8 source file to the isolated test project.',inputSchema:{type:'object',properties:{path:{type:'string'},content:{type:'string'}},required:['path','content'],additionalProperties:false},mutates:true},
  {name:'project_read_file',description:'Read the actual stored file from the isolated test project.',inputSchema:{type:'object',properties:{path:{type:'string'}},required:['path'],additionalProperties:false},mutates:false},
],execute:async(name,args,{context:bound,signal,requestId})=>{
  signal.throwIfAborted();if(['projectId','revision','epoch'].some(key=>bound[key]!==context[key]))return {ok:false,context,error:{code:'STALE_CONTEXT'},requestId};
  toolCalls++;
  if(args.path!=='servo_test.cpp')return {ok:false,stage:'accepted',context,error:{code:'INVALID_PATH'},requestId};
  if(name==='project_write_file'){
    if(typeof args.content!=='string'||args.content.length>4096)return {ok:false,context,error:{code:'INVALID_CONTENT'},requestId};
    writes++;files.set(args.path,args.content);context={...context,revision:context.revision+1};return {ok:true,stage:'applied',context,value:{path:args.path,bytes:new TextEncoder().encode(args.content).length},requestId};
  }
  if(name==='project_read_file')return {ok:files.has(args.path),stage:'executed',context,value:{path:args.path,content:files.get(args.path)||''},requestId};
  return {ok:false,context,error:{code:'UNKNOWN_TOOL'},requestId};
}};
const wasmBytes=await readFile(new URL('../web/platform/v3/agent/wasm/aiesp_agent_wasm_bg.wasm',import.meta.url));
let agent;let pausedCheckpoint;let pauseTriggered=false;let resumed=false;
const onEvent=event=>{
  if(['tool_start','tool_result','error','paused'].includes(event.type))events.push(event);
  if(args.includes('--suspend-on-first-tool')&&!pauseTriggered&&event.type==='tool_result'&&event.result?.ok&&event.result?.stage==='applied'){
    pauseTriggered=true;pausedCheckpoint=agent.suspend();pausedCheckpoint.catch(()=>{});
  }
};
agent=await createAgentSession({registry,getContext:()=>structuredClone(context),provider,wasmBytes,onEvent});
const started=performance.now();let result;
const timeout=setTimeout(()=>agent.cancel('test timeout'),120000);
try{
  result=await agent.run('Use project_write_file to create servo_test.cpp with exactly this text: int target_angle = 45;\nThen use project_read_file to read servo_test.cpp and verify the stored text. Finally report the value of target_angle. You must use BOTH tools, in that order. Do not claim to compile or simulate this source.',{maxTurns:6,maxOutputTokens:4096,maxTotalTokens:16384});
  if(result.status==='paused'&&pausedCheckpoint){
    let saved=JSON.parse(JSON.stringify(await pausedCheckpoint));const file=option('--checkpoint');
    if([apiKey,pairing?.token].some(secret=>secret&&JSON.stringify(saved).includes(secret)))throw new Error('CHECKPOINT_CREDENTIAL_LEAK');
    if(file){await mkdir(dirname(resolve(file)),{recursive:true});await writeFile(resolve(file),JSON.stringify(saved));saved=JSON.parse(await readFile(resolve(file),'utf8'));}
    agent.dispose();agent=await createAgentSession({registry,getContext:()=>structuredClone(context),provider,wasmBytes,onEvent});resumed=true;result=await agent.resume(saved);
  }
}
finally{clearTimeout(timeout);agent.dispose();}
const checkpoint=result.checkpoint;const serialized=JSON.stringify({result,events,checkpoint});
const credentialLeak=[apiKey,pairing?.token].some(secret=>secret&&serialized.includes(secret));
const passed=result.status==='completed'&&toolCalls>=2&&files.get('servo_test.cpp')?.includes('target_angle = 45')&&events.some(event=>event.type==='tool_start'&&event.call.name==='project_read_file')&&!credentialLeak&&(!args.includes('--suspend-on-first-tool')||(resumed&&writes===1));
const receipt={schemaVersion:2,test:'real LAN model -> Rust WASM -> isolated project write/read -> model',provider:providerId,protocol,connection:pairing?'paired-loopback-relay':'configured-provider',model,passed,status:result.status,toolCalls,writes,resumed,revision:context.revision,usage:result.usage,error:result.error||null,durationMs:Math.round(performance.now()-started),credentialLeak,limitations:['Uses an isolated in-memory project with real tool execution.','Does not claim firmware compilation, emulator execution or browser CORS acceptance.'],sourceVerified:files.get('servo_test.cpp')==='int target_angle = 45;'};
if(output){await mkdir(dirname(resolve(output)),{recursive:true});await writeFile(resolve(output),JSON.stringify(receipt,null,2)+'\n');}
console.log(JSON.stringify(receipt));
if(!passed)process.exitCode=1;
