import {workbenchDemo,workbenchEntry as entry} from './shared-startup.js';

// Keep the first release's lap-link helpers usable while a cached shell
// transitions to the multi-template entry point.
export function requestsStackomaLap(pageUrl) {
  return workbenchDemo(pageUrl)?.runLap===true;
}
export function workbenchEntry(pageUrl,{lap=false}={}) {
  return entry(pageUrl,{demo:lap?'stackoma-lap':null});
}

// A lap drives both controllers. Only let callers pause/resume the moving
// vehicle, never race the internal load, reset, positioning or stop sequence.
export function lapControlsLocked(stage,command,args={}) {
  if(!stage)return false;
  if(command==='run_pause'||command==='run_start'){
    return args.controllerId!==undefined||!['driving','paused'].includes(stage);
  }
  if(command==='run_input')return args.event?.type==='serial';
  return ['run_restart','run_step','run_send_serial','firmware_load','timeline_record','timeline_replay',
    'playground_configure','playground_reset_start','playground_trial_start'].includes(command);
}

export function assertLapControl(stage,command,args,error=(code,message)=>Object.assign(new Error(message),{code})) {
  if(lapControlsLocked(stage,command,args)){
    throw error('LAP_IN_PROGRESS','Pause or resume both controllers together. Use playground_lap_stop with scope=lap and wait for a stop before changing the active test.');
  }
}

// The public automation API addresses just the primary controller. Only
// the runner and the radio use the original API, even when sending serial
// input with identical bytes or logicalLinkId. Both views share one guest.
export function lapAutomationApi(api,getStage) {
  const view={...api};
  for(const [method,command] of Object.entries({
    start:'run_start',pause:'run_pause',step:'run_step',input:'run_input',
    reset:'run_restart',resetPaused:'run_restart',bootPaused:'run_restart',dispose:'run_restart',
    configure:'firmware_load',configureProject:'firmware_load',configureSystem:'firmware_load',
    loadFirmware:'firmware_load',cancelPendingLoad:'firmware_load',
    // Replacing media also restarts only the addressed guest.
    clearDeviceStorage:'run_restart',writeFirmwareConfiguration:'run_restart',
    attachSdCard:'run_restart',clearSdCard:'run_restart',
    recordingStart:'timeline_record',recordingPlay:'timeline_replay',
    setPlayground:'playground_configure',resetPlaygroundStart:'playground_reset_start',
  })){
    if(typeof api[method]!=='function')continue;
    view[method]=async(...args)=>{
      const stage=getStage();
      if(stage){
        // input() can wait for a recorder. Check the event we will deliver,
        // so a caller cannot change its type while it is queued.
        if(method==='input')args[0]=structuredClone(args[0]);
        assertLapControl(stage,command,{controllerId:'primary',event:args[0]});
      }
      return api[method](...args);
    };
  }
  return Object.freeze(view);
}

export async function runLapFromUi({execute,controller,lap,scenarioId='circle-lap'}) {
  const initial=controller.getContext();
  try{return await execute('playground_lap_run',{scenarioId});}
  catch(error){
    if(error?.code!=='STALE_CONTEXT')throw error;
    // Keep the registry's rejection for agents. A UI lap already presents
    // its interruption and the verified braking result in the course bar.
    if(controller.getContext().projectId!==initial.projectId)return;
    const status=lap?.status(scenarioId);
    if(status&&!status.active&&['failed','interrupted'].includes(status.stage))return status;
    throw error;
  }
}

export async function startStackomaLap(services,lap) {
  if(services.project.demo?.runLap!==true||services.project.demo.viewOnly)return;
  // Use the same telemetry, stop control and braking checks as the UI and AI.
  return runLapFromUi({execute:services.execute,controller:services.project.controller,lap,scenarioId:services.project.demo.scenarioId});
}
