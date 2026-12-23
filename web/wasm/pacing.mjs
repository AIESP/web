// During interaction, choose slices from observed cost independently of guest time.
// Keep the original slice size otherwise. A slice cannot be preempted; slow/JIT-cold
// work may still exceed the interaction target.
export function createPacing() {
  let interactiveUntil = -Infinity;
  let cyclesPerMs = 16_000;
  return {
    input(now) { interactiveUntil = now + 250; },
    turnMs(now) { return now < interactiveUntil ? 8 : 25; },
    sliceCycles(remaining, wallBudgetMs, now) {
      if (now >= interactiveUntil) return Math.max(1, Math.floor(Math.min(remaining, 2_000_000)));
      return Math.max(1, Math.floor(Math.min(remaining, 2_000_000,
        cyclesPerMs * Math.max(0.1, Math.min(4, wallBudgetMs)))));
    },
    observe(cycles, elapsedMs) {
      if (cycles <= 0 || elapsedMs <= 0) return;
      const measured = cycles / elapsedMs;
      // Respond immediately to expensive work; grow gradually when work becomes cheaper.
      cyclesPerMs = Math.min(measured, cyclesPerMs * 1.25);
    },
  };
}

// Pairwise logical-radio pacing bounds the *advance* of each running guest,
// without changing its clock rate, resetting its cycle count or changing any
// firmware timeout. Old grants cannot revive a paused/replaced worker.
export const LINK_INTERVAL_MS=25;
export function createLinkPacing(){
  let fence=null;
  return {
    update({action,id,turn},generation,cycle,hz){
      if(action==='join'&&Number.isSafeInteger(id)&&id>0){
        const wake=fence?.generation===generation&&fence.waiting;
        const interval=Math.round(hz*LINK_INTERVAL_MS/1000);
        fence={id,generation,interval,limit:cycle+interval,turn:0,waiting:false};
        return wake;
      }
      if(!fence||fence.generation!==generation||fence.id!==id)return false;
      const wake=fence.waiting;
      if(action==='leave')fence=null;
      else if(action==='advance'&&wake&&turn===fence.turn){
        fence.limit+=fence.interval;
        fence.turn++;
        fence.waiting=false;
      }else return false;
      return wake;
    },
    limit(generation,target){
      return fence?.generation===generation?Math.min(target,fence.limit):target;
    },
    reached(generation,cycle){
      if(fence?.generation!==generation||cycle<fence.limit||fence.waiting)return null;
      fence.waiting=true;
      return {id:fence.id,turn:fence.turn};
    },
  };
}
