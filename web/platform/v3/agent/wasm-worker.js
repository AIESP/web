import init,{AgentMachine} from './wasm/aiesp_agent_wasm.js';
let machine=null;
self.onmessage=async({data})=>{
  try{
    let value=null;
    if(data.op==='load'){await init(data.wasmBytes?{module_or_path:data.wasmBytes}:undefined);}
    else if(data.op==='start'){machine?.free();machine=null;machine=new AgentMachine(JSON.stringify(data.config));}
    else if(data.op==='restore'){machine?.free();machine=null;machine=AgentMachine.restore(JSON.stringify(data.snapshot),JSON.stringify(data.context));}
    else if(data.op==='dispatch'){if(!machine)throw new Error('AGENT_NOT_STARTED');value=JSON.parse(machine.dispatch(JSON.stringify(data.event)));}
    else if(data.op==='snapshot'){if(!machine)throw new Error('AGENT_NOT_STARTED');value=JSON.parse(machine.snapshot());}
    else throw new Error('INVALID_AGENT_OPERATION');
    self.postMessage({id:data.id,ok:true,value});
  }catch(error){self.postMessage({id:data.id,ok:false,error:typeof error==='string'?error:String(error?.message||'AGENT_WORKER_FAILED')});}
};
