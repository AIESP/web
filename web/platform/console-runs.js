// Index the *visible* primary console, including local workbench messages.
// Addresses are absolute character offsets so truncating the UI's 64 KiB
// buffers cannot make an earlier load point into a later one. No delimiters
// are inserted into the guest stream, assertions, project files or storage.
export function createConsoleRuns(buffers,{limit=65536,maxRuns=60}={}){
  const ports=Object.keys(buffers),archives=new Map(),listeners=new Set();
  const values=read=>Object.fromEntries(ports.map(port=>[port,read(port)]));
  const fresh=()=>({runs:[],end:values(port=>buffers[port].length)});
  let projectId,sequence=0,page=fresh(),active=null;
  const notify=change=>{for(const listener of listeners)listener(change);};
  const finish=()=>{
    if(active)active.end={...page.end};
    active=null;
  };
  function select(id){
    if(!id||id===projectId)return;
    finish();
    if(projectId){
      archives.set(projectId,{page,buffers:{...buffers}});
      const saved=archives.get(id);
      archives.delete(id);
      for(const port of ports)buffers[port]=saved?.buffers[port]??'';
      page=saved?.page??fresh();
    }else page=fresh(); // Imported page logs predate the first recorded run.
    projectId=id;
    notify('project');
  }
  function range(id,port){
    const item=page.runs.find(row=>row.id===id);
    if(!item||!Object.hasOwn(buffers,port))return null;
    const offset=page.end[port]-buffers[port].length;
    const start=item.start[port]-offset,end=(item.end??page.end)[port]-offset;
    return {start:Math.max(0,start),end:Math.max(0,end),partial:start<0};
  }
  return {
    select,
    begin(){
      finish();
      active={id:++sequence,start:{...page.end}};
      page.runs.push(active);
      if(page.runs.length>maxRuns)page.runs.shift();
      notify('begin');
      return active.id;
    },
    finish(){if(active){finish();notify('finish');}},
    append(port,data){
      if(!Object.hasOwn(buffers,port)||typeof data!=='string')return;
      page.end[port]+=data.length;
      buffers[port]=(buffers[port]+data).slice(-limit);
    },
    clear(){
      for(const port of ports)buffers[port]='';
      page.runs=active?[active]:[];
      if(active)active.start={...page.end};
      notify('clear');
    },
    get active(){return active?.id??null;},
    list(){return page.runs.map(row=>row.id).reverse();},
    range,
    read(port,id){
      if(!id)return buffers[port]??'';
      const span=range(id,port);
      return span?buffers[port].slice(span.start,span.end):'';
    },
    subscribe(listener){listeners.add(listener);return ()=>listeners.delete(listener);}
  };
}
