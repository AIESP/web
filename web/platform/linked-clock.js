// Internal worker pacing. No new command is exposed by window.espTester.
const endpoints=new WeakMap();

export function registerLinkClock(runtime,getRunningWorker){
  let serial=0,active=null;
  endpoints.set(runtime,arrive=>{
    const worker=getRunningWorker();
    // A controlled step already has its own clock and runs with paused guests.
    if(!worker||active)return null;
    const id=++serial;
    const post=(action,turn)=>worker.postMessage({op:'link-clock',action,id,turn});
    active={id,arrive};
    post('join');
    return {
      advance(turn){if(active?.id===id&&getRunningWorker()===worker)post('advance',turn);},
      close(){
        if(active?.id!==id)return;
        active=null;
        if(getRunningWorker()===worker)post('leave');
      },
    };
  });
  return ({id,turn})=>{if(active?.id===id)active.arrive(turn);};
}

export function shareLinkClock(runtime,wrapper){
  const join=endpoints.get(runtime);
  if(join)endpoints.set(wrapper,join);
}

// Both workers post their UART output before the boundary on the same port.
// Only grant the next interval once both have reached it and all the resulting
// inputs have been queued (or actually dropped). An explicitly disabled radio
// still advances both guests so their firmware watchdogs continue to work.
export function paceLinkedGuests(a,b,idle){
  const left=endpoints.get(a),right=endpoints.get(b);
  if(!left||!right)return null;
  let turn=0,received=0,closed=false;
  const pair=[];
  function close(){
    closed=true;
    for(const endpoint of pair)endpoint?.close();
  }
  function arrive(side,n){
    if(closed||n!==turn||(received&side))return;
    received|=side;
    if(received!==3)return;
    idle().then(()=>{
      if(closed)return;
      received=0;turn++;
      for(const endpoint of pair)endpoint.advance(n);
    });
  }
  pair.push(left(n=>arrive(1,n)),right(n=>arrive(2,n)));
  if(pair.some(endpoint=>!endpoint)){close();return null;}
  return {close,get intervals(){return turn;}};
}
