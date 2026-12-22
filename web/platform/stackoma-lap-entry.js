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
export function lapControlsLocked(stage,command) {
  if(!stage)return false;
  if(command==='run_pause'||command==='run_start')return !['driving','paused'].includes(stage);
  return ['run_restart','firmware_load','playground_configure','playground_reset_start','playground_trial_start'].includes(command);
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
