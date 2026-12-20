// Worker samples carry the physics configuration but no project revision.
// Bind each controller only after its own placement and readback complete.
// This also fences A → B → A changes while a previous request is in flight.
function matches(binding,receipt) {
  const {config,keys}=binding;
  if (!receipt || receipt.id!==config.id || receipt.vehicleScale!==config.vehicleScale ||
      (receipt.scenarioId??receipt.spawn?.scenarioId??receipt.traffic?.scenarioId??null)!==config.scenarioId) return false;
  const values=receipt.parameters;
  if (!values) return false;
  for (let i=0;i<keys.length;i++) {
    const key=keys[i];
    if (values[key]!==config.parameters[key]) return false;
  }
  return true;
}

export function createCourseFeedback({state,runtimes,ingestSystem,ingestFlight,onChange,onDisconnect,tr=(_,en)=>en}) {
  const bindings=new Map(),poses=new Map();
  function clear(id) {
    if (id===undefined) {
      bindings.clear();poses.clear();state.receipts=[];
    } else {
      bindings.delete(id);poses.delete(id);
      state.receipts=state.receipts.filter(item=>item.controllerId!==id);
    }
    if (id===undefined || id===state.vehicleControllerId) {
      state.body=null;state.simTimeS=null;
    }
  }
  function publish(controllerId,receipt,bodies) {
    const index=state.receipts.findIndex(item=>item.controllerId===controllerId);
    const next={...receipt,controllerId};
    if (index<0) state.receipts.push(next); else state.receipts[index]=next;
    if (bodies) poses.set(controllerId,bodies);
  }
  function accepts(id,receipt,source) {
    const binding=bindings.get(id);
    return binding?.source===source && receipt?.source===source && matches(binding,receipt);
  }
  function connected(id) {
    const source=bindings.get(id)?.source;
    return source==='rigid-body-course'||source==='stampfly-bounded-obstacles';
  }
  async function sync(id) {
    const config=state.config;
    const physics=config?{id:config.id,parameters:config.parameters,
      vehicleScale:config.vehicleScale,scenarioId:config.scenarioId}:null;
    const binding={config:physics,keys:physics?Object.keys(physics.parameters):[]};
    const current=()=>bindings.get(id)===binding;
    bindings.set(id,binding);
    try {
      const runtime=runtimes.get(id);
      const receipt=await runtime.setPlayground(physics);
      if (!current() || !physics) return;
      const rigid=receipt.source==='rigid-body-course',flight=receipt.source==='stampfly-bounded-obstacles';
      if ((rigid||flight) && !matches(binding,receipt)) throw Error(tr('载具回传的场地设置与当前选择不符。','The vehicle reported different course settings.'));
      // A paused vehicle will not send another tick. Use its actual pose now.
      const system=rigid?await runtime.readProductSystem():null;
      if (!current()) return;
      const observed=id===state.vehicleControllerId?await runtime.observe():null;
      if (!current()) return;
      if (observed) state.phase=observed.status;
      if ((rigid||flight) && observed && !['ready','running','paused'].includes(observed.status)) {
        throw Error(tr('请先装载载具固件。','Load the vehicle firmware first.'));
      }
      binding.source=receipt.source;
      if (rigid) {
        if (!accepts(id,system?.plant?.playground,receipt.source)) throw Error(tr('未收到当前场地的载具读数。','No current course physics sample.'));
        ingestSystem(system,id);
      } else if (flight && observed) {
        if (!accepts(id,observed.flight?.playground,receipt.source)) throw Error(tr('未收到当前场地的飞行读数。','No current flight sample.'));
        publish(id,receipt);
        ingestFlight(observed.flight);
      } else {
        poses.delete(id);
        publish(id,receipt);
        if (observed) onDisconnect();
      }
    } catch (error) {
      if (!current()) return;
      clear(id);
      publish(id,{error:error.message});
      if (id===state.vehicleControllerId) onDisconnect();
    }
    onChange();
  }
  return {clear,sync,connected,accepts,publish,poses,
    selected:()=>state.receipts.find(item=>item.controllerId===state.vehicleControllerId)};
}
