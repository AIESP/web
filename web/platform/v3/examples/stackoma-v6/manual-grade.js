import {playgroundPreset} from '../../playground/presets.js';
import {GROUND_SCENARIOS,resolveGroundScenario} from '../../playground/ground-scenarios.js';

// Only the configured start counts. Previewing another area must never change
// the drive mode. Use the actual lane tangent, including reverse approaches.
const starts=new Map();
export function manualStartGrade(config){
  if(config?.id!=='ground'||!config.scenarioId)return 0;
  const id=config.scenarioId;
  if(!starts.has(id)){
    if(!GROUND_SCENARIOS.some(s=>s.id===id))return 0;
    const start=resolveGroundScenario(id,playgroundPreset('ground')).spawn;
    starts.set(id,start?.gradePct??0);
  }
  return starts.get(id);
}

const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const issue=code=>Object.assign(new Error(code),{code});

// Manual, straight motion only. The same guarded guest commands as the
// hill test, without steering to gates, relocating the car or awarding a pass.
// The firmware expires a CLIMB lease in 2 simulated seconds without STEER.
export async function manualGradeMotion({durationS,signal,valid,sample,command,renew,onStage,
  delay=sleep,now=()=>performance.now()}){
  let lastTime=-1,changedAt=now(),driving=false;
  function current(){
    signal.throwIfAborted();
    if(!valid())throw issue('GRADE_CONTEXT');
    const s=sample();
    if(!Number.isFinite(s?.timeS)||s.timeS<lastTime||s.positionM?.length!==3||!s.positionM.every(Number.isFinite)||
        !['running','paused'].includes(s.phase))throw issue('GRADE_CONTEXT');
    if(s.timeS>lastTime||s.phase==='paused')changedAt=now();
    if(now()-changedAt>20000)throw issue('GRADE_CLOCK');
    lastTime=s.timeS;
    return s;
  }
  async function running(){
    for(;;){
      const s=current();
      if(s.phase==='running')return s;
      await delay(75);
    }
  }
  async function hold(final){
    onStage(final?'parking':'securing');
    await running();
    await command('PARK');
    driving=false;
    const start=await running(),startTime=start.timeS;
    // Capture scalar values even when a provider reuses its telemetry object.
    let since=startTime,x=start.positionM[0],z=start.positionM[2];
    for(;;){
      await delay(40);
      const s=await running();
      if(Math.hypot(s.positionM[0]-x,s.positionM[2]-z)>.025){
        since=s.timeS;x=s.positionM[0];z=s.positionM[2];
      }
      if(s.timeS-since>=.5&&Number.isFinite(s.speedMps)&&s.speedMps>=0&&s.speedMps<=.08)return;
      if(s.timeS-startTime>=3)throw issue('GRADE_ROLL');
    }
  }
  if(durationS===0)return hold(true);
  if(![2.4,10].includes(durationS))throw issue('GRADE_DURATION');
  await hold(false);
  await running();
  onStage('moving');
  try{
    driving=true;
    await command('CLIMB 0');
    const start=(await running()).timeS;
    let lease=start;
    for(;;){
      await delay(45);
      const s=await running();
      if(s.timeS-lease>=1.8)throw issue('GRADE_LEASE');
      if(s.timeS-start>=durationS)break;
      if(s.timeS-lease>=.55){
        await renew();
        lease=s.timeS;
      }
    }
  }finally{
    // Stop owns the replacement brake request on cancellation. Never send
    // recovery input into a different project or a restarted guest.
    if(driving&&!signal.aborted&&valid())await hold(true);
  }
}
