export async function createCoreClient({wasmBytes,worker=typeof Worker!=='undefined'}={}){
  if(worker&&typeof Worker!=='undefined'){
    const owned=new Worker(new URL('./wasm-worker.js',import.meta.url),{type:'module',name:'aiesp-agent-core'});
    let id=0;let disposed=false;const pending=new Map();
    owned.onmessage=({data})=>{const entry=pending.get(data.id);if(!entry)return;pending.delete(data.id);if(data.ok)entry.resolve(data.value);else entry.reject(Object.assign(new Error(data.error||'AGENT_WORKER_FAILED'),{code:data.error||'AGENT_WORKER_FAILED'}));};
    const fail=()=>{for(const entry of pending.values())entry.reject(Object.assign(new Error('AGENT_WORKER_FAILED'),{code:'AGENT_WORKER_FAILED'}));pending.clear();};
    owned.onerror=fail;
    const request=(op,args={})=>new Promise((resolve,reject)=>{if(disposed)return reject(new Error('AGENT_DISPOSED'));const next=++id;pending.set(next,{resolve,reject});owned.postMessage({id:next,op,...args});});
    await request('load',{wasmBytes});
    return {start:config=>request('start',{config}),dispatch:event=>request('dispatch',{event}),snapshot:()=>request('snapshot'),restore:(snapshot,context)=>request('restore',{snapshot,context}),dispose(){disposed=true;owned.terminate();fail();}};
  }
  const module=await import('./wasm/aiesp_agent_wasm.js');
  if(wasmBytes)module.initSync({module:wasmBytes});else await module.default();
  let machine=null;
  return {
    async start(config){machine?.free();machine=null;machine=new module.AgentMachine(JSON.stringify(config));},
    async dispatch(event){if(!machine)throw new Error('AGENT_NOT_STARTED');return JSON.parse(machine.dispatch(JSON.stringify(event)));},
    async snapshot(){if(!machine)throw new Error('AGENT_NOT_STARTED');return JSON.parse(machine.snapshot());},
    async restore(snapshot,context){machine?.free();machine=null;machine=module.AgentMachine.restore(JSON.stringify(snapshot),JSON.stringify(context));},
    dispose(){machine?.free();machine=null;},
  };
}
