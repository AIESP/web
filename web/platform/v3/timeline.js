import {projectError} from './project.js';
import {MAX_STEP_CYCLES} from '../../wasm/guest-clock.mjs';

const MAX_EVENTS = 512;
const RTC_EPOCH = 1_700_000_000_000;
const digest = state => state.firmware?.artifacts?.map(artifact=>artifact.sha256).join(':') || null;
const pristine = state => state.storage?.pristine!==false && (!state.sdCard?.mounted || state.sdCard.pristine);

export function createRunTimeline(api,{runtimes}={}) {
  let rows = [], dropped = 0, recording = null, replaying = false;
  let status = null;
  const grouped=()=>runtimes?.multiple===true;
  const runtimeFor=id=>id===undefined ? api : runtimes.get(id);
  const identity=async()=>{
    const states=grouped() ? await runtimes.snapshots() : [{id:'primary',state:await api.observe()}];
    const targets=states.map(({id,state})=>[id,state.scene?.productId,digest(state)]);
    return {targets,clean:states.every(({state})=>digest(state)&&pristine(state))};
  };
  const reset=()=>grouped() ? runtimes.restart({paused:true,rtcEpochMs:RTC_EPOCH}) : api.resetPaused({rtcEpochMs:RTC_EPOCH});
  const record = (event,time,detail={}) => {
    rows.push({event,time:Number.isFinite(time)?time:null,detail});
    if (rows.length>MAX_EVENTS) { rows.shift(); dropped++; }
  };
  function capture(command,args,receipt) {
    if (!recording?.active || replaying) return;
    if (recording.events.length>=MAX_EVENTS) {
      recording.active=false;
      recording.interrupted=true;
      return;
    }
    recording.events.push({command,args:structuredClone(args),receipt:structuredClone(receipt)});
  }
  const unsubscribe = api.subscribe(event=>{
    if (event.type==='state' && event.state.status!==status) {
      status = event.state.status;
      if (recording?.active && ['running','loading','configured','error'].includes(status)) {
        recording.active=false; recording.interrupted=true;
      }
      record(status,event.state.stats?.time,{productId:event.state.scene?.productId});
    } else if (event.type==='guest-step') {
      record('step',event.step.time,{cycle:event.step.cycle,advanced:event.step.advancedCycles});
      if (!grouped()) capture('run_step',{cycles:event.step.requestedCycles},event.step);
    } else if (event.type==='input') {
      if (event.event.logicalLinkId) return;
      record('input',event.receipt?.guestTime,{type:event.event.type,id:event.event.id ?? event.event.accessoryId ?? null});
      capture('run_input',{event:event.event},event.receipt);
    }
  });
  return {
    get recording(){return !!recording?.active;},
    read(limit=30) { return {events:structuredClone(rows.slice(-limit)),dropped,recording:!!recording?.active,replaying}; },
    clear() { rows=[]; dropped=0; recording=null; },
    note(message,time,detail) { record(message,time,detail); },
    capture(command,args,receipt) {
      if (!recording?.active || replaying) return;
      if (['run_start','run_restart','system_apply','firmware_load'].includes(command)) {
        recording.active=false; recording.interrupted=true;
      } else if (['run_raw_imu','system_environment','system_device_fault'].includes(command)) {
        capture(command,args,receipt);
      } else if (grouped()&&['run_step','run_radio_link'].includes(command)) {
        capture(command,args,receipt);
      } else if (grouped()&&args.controllerId&&args.controllerId!=='primary'&&['run_input','run_send_serial'].includes(command)) {
        const event=command==='run_input' ? args.event : {type:'serial',port:args.port,data:args.data};
        capture('run_input',{event,controllerId:args.controllerId},receipt);
      }
    },
    async start(context) {
      const baseline=await identity();
      if (!baseline.clean) throw projectError('REPLAY_STORAGE_REQUIRED','Load firmware with clean project test storage before recording a repeatable run.');
      const links=grouped() ? (await runtimes.observe()).logicalLinks.map(({id,enabled})=>({id,enabled})) : [];
      await reset();
      recording={context:{...context},targets:baseline.targets,links,events:[],active:true,interrupted:false};
      record('recording-start',0);
      return this.read();
    },
    stop() {
      if (recording) recording.active=false;
      record('recording-stop',rows.at(-1)?.time);
      return this.read();
    },
    async replay(context, signal) {
      const baseline=await identity();
      if (!recording || recording.active || recording.interrupted || !recording.events.length ||
        recording.context.projectId!==context.projectId || recording.context.revision!==context.revision ||
        JSON.stringify(recording.targets)!==JSON.stringify(baseline.targets) || !baseline.clean) {
        throw projectError('REPLAY_NOT_READY','A stopped, complete test recording needs the same project, firmware and clean storage.');
      }
      const replay = structuredClone(recording.events);
      const discrepancies = [];
      replaying=true;
      try {
        await reset();
        for (const link of recording.links) await runtimes.setLinkEnabled(link);
        for (const [index,entry] of replay.entries()) {
          signal?.throwIfAborted();
          const {command,args,receipt} = entry;
          if (command==='run_step') {
            const step = await (grouped() ? runtimes : api).step({cycles:Math.min(args.cycles,MAX_STEP_CYCLES),signal});
            if (receipt.targets) {
              for (const expected of receipt.targets) {
                const actual=step.targets?.find(target=>target.id===expected.id);
                if (actual?.cycle!==expected.cycle) discrepancies.push({index,controllerId:expected.id,expectedCycle:expected.cycle,cycle:actual?.cycle??null});
              }
            } else if (step.cycle!==receipt.cycle) discrepancies.push({index,expectedCycle:receipt.cycle,cycle:step.cycle});
          } else if (command==='run_input') {
            const input=await runtimeFor(args.controllerId).input(args.event);
            if (Number.isFinite(receipt?.guestTime) && input.guestTime!==receipt.guestTime) {
              discrepancies.push({index,expectedGuestTime:receipt.guestTime,guestTime:input.guestTime});
            }
          }
          else if (command==='run_raw_imu') await api.setRawImu(args);
          else if (command==='run_radio_link') await runtimes.setLinkEnabled(args);
          else {
            const {controllerId,...settings}=args;
            const target=runtimeFor(controllerId);
            if (command==='system_environment') await target.setProductEnvironment(settings);
            else await target.setProductDeviceState(settings);
          }
        }
        const final = await api.observe();
        record('replay-end',final.stats?.time,{discrepancies:discrepancies.length});
        return {events:replay.length,discrepancies,cycle:final.stats?.cycles ?? null};
      } finally { replaying=false; }
    },
    dispose:unsubscribe,
  };
}
