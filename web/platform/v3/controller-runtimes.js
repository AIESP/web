import {projectError} from './project.js';
import {createLogicalRadio} from './system/logical-radio.js';

const LOADED = new Set(['ready', 'running', 'paused']);
const PAUSABLE = new Set(['running', 'paused']);

function summarizeTarget(id, state) {
  return {id, productId:state.scene?.productId ?? null, status:state.status,
    time:state.stats?.time ?? null, firmware:state.firmware?.artifacts?.map(({kind, sha256}) => ({kind, sha256})) ?? []};
}

// The workbench keeps its existing primary runtime. Additional controllers own
// their worker, firmware and storage namespace until their project leaves.
export function createControllerRuntimes({primary, createRuntime, onEvent=()=>{}, onError=()=>{}}) {
  let projectId = null;
  let primaryId = 'primary';
  let secondary = new Map();
  let radios = new Map();
  let linkDefinitions = '[]';
  let queue = Promise.resolve();
  let disposed = false;

  function exclusive(action) {
    const run = queue.then(() => {
      if (disposed) throw projectError('RUNTIMES_DISPOSED', 'The project runtime has closed.');
      return action();
    });
    queue = run.catch(() => {});
    return run;
  }

  function entries() {
    return [[primaryId, primary], ...[...secondary].map(([id, entry]) => [id, entry.runtime])];
  }

  function publish(event) {
    try { onEvent(event); } catch { /* A subscriber does not change runtime state. */ }
  }

  async function closeTarget(entry) {
    entry.unsubscribe?.();
    try { await entry.runtime.dispose(); }
    catch (error) { try { onError(error); } catch { /* Keep disposing the other workers. */ } }
  }

  async function setRadiosOpen(open) {
    for (const radio of radios.values()) radio.setOpen(open);
    if (!open) await Promise.all([...radios.values()].map(radio => radio.idle()));
  }

  function linkStates() {
    return [...radios.values()].map(radio => radio.observe());
  }

  async function observeGuests() {
    return Promise.all(entries().map(async ([id, runtime]) => ({id, runtime, state:await runtime.observe()})));
  }

  function assertLoaded(guests) {
    const missing = guests.find(({state}) => !LOADED.has(state.status));
    if (missing) throw projectError('CONTROLLER_FIRMWARE_REQUIRED', `Load firmware for ${missing.id} before running the project.`);
  }

  async function pauseGuests(guests) {
    const active = guests.filter(({state}) => PAUSABLE.has(state.status));
    const receipts = await Promise.allSettled(active.map(({runtime}) => runtime.pause()));
    for (const [index, receipt] of receipts.entries()) {
      if (receipt.status === 'fulfilled') active[index].state = receipt.value;
    }
    return receipts.find(receipt => receipt.status === 'rejected');
  }

  async function changeGuests(guests, action) {
    const receipts = await Promise.allSettled(guests.map(action));
    const failure = receipts.find(receipt => receipt.status === 'rejected');
    if (failure) {
      await setRadiosOpen(false);
      await pauseGuests(await observeGuests());
      throw failure.reason;
    }
    return receipts.map(receipt => receipt.value);
  }

  function groupResult(guests) {
    return {...guests[0].state, targets:guests.map(({id, state}) => summarizeTarget(id, state)), logicalLinks:linkStates()};
  }

  function targetRuntime(id) {
    const runtime=id===primaryId ? primary : secondary.get(id)?.runtime;
    if (!runtime) throw projectError('UNKNOWN_CONTROLLER',`Controller ${id} is not open in this project.`);
    return runtime;
  }

  function targetAction(id,action,{loaded=false}={}) {
    return exclusive(async()=>{
      const runtime=targetRuntime(id),before=await runtime.observe();
      if (loaded) assertLoaded([{id,state:before}]);
      await setRadiosOpen(false);
      try { return await action(runtime,before); }
      finally { await setRadiosOpen((await observeGuests()).every(({state})=>state.status==='running')); }
    });
  }

  return {
    get multiple() { return secondary.size > 0; },
    get(id=primaryId) {
      return targetRuntime(id);
    },
    rememberTargetConfiguration(id,signature=null) {
      if (id===primaryId) return;
      const entry=secondary.get(id);
      if (!entry) throw projectError('UNKNOWN_CONTROLLER',`Controller ${id} is not open in this project.`);
      entry.signature=signature;
    },
    suspendLinks() {
      return exclusive(()=>setRadiosOpen(false));
    },
    removeTarget(id,{signal,prepare=async()=>null,commit=()=>{}}={}) {
      return exclusive(async()=>{
        if(id===primaryId)throw projectError('PRIMARY_TARGET_REQUIRED','The project primary instance cannot be removed.');
        const entry=secondary.get(id);
        if(!entry)throw projectError('UNKNOWN_CONTROLLER',`Controller ${id} is not open in this project.`);
        const affected=[...radios].filter(([,radio])=>{const link=radio.observe();return link.a===id||link.b===id;});
        const previousOpen=affected.map(([key,radio])=>[key,radio.observe().open]);
        let paused=false,committed=false;
        try {
          signal?.throwIfAborted();
          const initial=await entry.runtime.observe();
          if(initial.status==='loading')throw projectError('CONTROLLER_BUSY','Finish or cancel this controller firmware download before removing it.');
          signal?.throwIfAborted();
          for(const [,radio]of affected)radio.setOpen(false);
          await Promise.all(affected.map(([,radio])=>radio.idle()));
          signal?.throwIfAborted();
          if(initial.status==='running'){await entry.runtime.pause();paused=true;}
          signal?.throwIfAborted();
          const state=await entry.runtime.observe();
          if(state.storage?.scope){
            if(state.storage.status==='conflict')throw projectError('STORAGE_CONFLICT','Resolve this controller storage conflict before removing it.');
            await entry.runtime.flushDeviceStorage?.();
          }
          if(state.sdCard?.scope&&state.sdCard.present){
            if(state.sdCard.status==='conflict')throw projectError('SD_CONFLICT','Resolve this controller TF card conflict before removing it.');
            await entry.runtime.flushSdCard?.();
          }
          signal?.throwIfAborted();
          const prepared=await prepare(state);
          signal?.throwIfAborted();
          // No await separates the guarded project commit and map update.
          // Unchanged guests and unrelated logical radios keep their objects.
          commit(prepared);committed=true;
          secondary.delete(id);
          for(const [key,radio]of affected){radio.dispose();radios.delete(key);}
          linkDefinitions=JSON.stringify(JSON.parse(linkDefinitions).filter(link=>link.a!==id&&link.b!==id));
          await closeTarget(entry);
          publish({type:'controllers-changed'});
          return prepared;
        } catch(error) {
          if(!committed){
            if(paused){try{await entry.runtime.start();}catch(restoreError){try{onError(restoreError);}catch{}}}
            for(const [key,open]of previousOpen)radios.get(key)?.setOpen(open);
          }
          throw error;
        }
      });
    },
    configure({id, primaryId:nextPrimaryId='primary', targets=[], links=[]}, {signal}={}) {
      return exclusive(async () => {
        const targetIds = new Set([nextPrimaryId,...targets.map(target => target.id)]);
        const linkIds = new Set();
        const linkedTargets = new Set();
        if (targetIds.size !== targets.length + 1 || links.some(link => {
          if (link.kind !== 'esp-now-logical' || linkIds.has(link.id) || link.a === link.b ||
              !targetIds.has(link.a) || !targetIds.has(link.b) || linkedTargets.has(link.a) || linkedTargets.has(link.b)) return true;
          linkIds.add(link.id);
          linkedTargets.add(link.a);
          linkedTargets.add(link.b);
          return false;
        })) throw projectError('INVALID_CONTROLLER_LINK', 'Each logical radio link needs two distinct project controllers.');
        const next = new Map();
        const created = [];
        const suspended = [];
        const nextLinks = JSON.stringify(links);
        let changed = id !== projectId || nextPrimaryId !== primaryId || targets.length !== secondary.size || nextLinks !== linkDefinitions;
        try {
          for (const target of targets) {
            signal?.throwIfAborted();
            const existing = id === projectId && secondary.get(target.id);
            if (existing && existing.signature === target.signature) {
              next.set(target.id, existing);
              continue;
            }
            changed = true;
            if (!createRuntime) throw projectError('CONTROLLERS_UNAVAILABLE', 'This workbench cannot open additional controllers.');
            if (existing && (await existing.runtime.observe()).status === 'running') {
              await setRadiosOpen(false);
              await existing.runtime.pause();
              suspended.push(existing.runtime);
            }
            const runtime = await createRuntime(target.id);
            const entry = {runtime, signature:target.signature};
            created.push(entry);
            const cancel = () => { void runtime.cancelPendingLoad?.().catch(onError); };
            signal?.addEventListener('abort', cancel, {once:true});
            try {
              signal?.throwIfAborted();
              await runtime.configureProject(target.scene, target.namespace, {system:target.system});
              if (target.offline) await runtime.configureNetwork?.({enabled:false});
              signal?.throwIfAborted();
              if (target.source || target.scene.firmware) await runtime.loadFirmware(target.source ?? target.scene.firmware);
              signal?.throwIfAborted();
            } finally { signal?.removeEventListener('abort', cancel); }
            next.set(target.id, entry);
          }
          if (!changed) return;
          signal?.throwIfAborted();
        } catch (error) {
          await Promise.all(created.map(closeTarget));
          if (suspended.length) {
            const results = await Promise.allSettled(suspended.map(runtime => runtime.start()));
            for (const result of results) if (result.status === 'rejected') onError(result.reason);
            await setRadiosOpen((await observeGuests()).every(({state}) => state.status === 'running'));
          }
          throw error;
        }

        await setRadiosOpen(false);
        for (const radio of radios.values()) radio.dispose();
        radios.clear();
        const old = secondary;
        projectId = id;
        primaryId = nextPrimaryId;
        secondary = next;
        linkDefinitions = nextLinks;
        const runtimes = new Map(entries());
        for (const link of links) radios.set(link.id, createLogicalRadio(link, runtimes));
        for (const [targetId, entry] of secondary) {
          entry.unsubscribe ??= entry.runtime.subscribe(event => {
            if (event.type === 'state') publish({type:'controller-state', controllerId:targetId, state:summarizeTarget(targetId, event.state)});
            if (event.type === 'serial') publish({type:'controller-serial', controllerId:targetId, source:event.source, data:event.data});
            if (event.type === 'product-system') publish({type:'controller-system', controllerId:targetId, system:event.system});
          });
        }
        await Promise.all([...old].filter(([key, entry]) => next.get(key) !== entry).map(([, entry]) => closeTarget(entry)));
        if (radios.size) await setRadiosOpen((await observeGuests()).every(({state}) => state.status === 'running'));
        publish({type:'controllers-changed'});
      });
    },
    logicalLinks:linkStates,
    // Individual guests publish their state at different times (e.g. while
    // flushing storage on pause). A control loop needs the whole transition,
    // including any resume already queued behind it, before sampling again.
    async waitForTransitions() {
      let tail;
      do {
        tail = queue;
        await tail;
      } while (tail !== queue);
    },
    async observe() {
      const guests = await observeGuests();
      return {targets:guests.map(({id,state}) => summarizeTarget(id,state)), logicalLinks:linkStates()};
    },
    async snapshots() {
      return (await observeGuests()).map(({id,state})=>({id,state}));
    },
    startTarget(id) {
      return targetAction(id,runtime=>runtime.start(),{loaded:true});
    },
    resetPlaygroundStart(id,expected,assertCurrent) {
      // A primary pause event may arrive before the other guest has stopped.
      // Serialize with the whole group and recheck the scenario at execution.
      return exclusive(async()=>{
        const runtime=targetRuntime(id);
        const state=await runtime.observe();
        assertCurrent?.();
        if(!['ready','paused'].includes(state.status)){
          throw projectError('PLAYGROUND_PAUSE_REQUIRED','Load or pause the vehicle before resetting the start.');
        }
        return runtime.resetPlaygroundStart(expected);
      });
    },
    pauseTarget(id) {
      return targetAction(id,(runtime,state)=>PAUSABLE.has(state.status)?runtime.pause():state);
    },
    restartTarget(id,{paused=false,rtcEpochMs}={}) {
      return targetAction(id,runtime=>paused?runtime.resetPaused({rtcEpochMs}):runtime.reset(),{loaded:true});
    },
    start() {
      return exclusive(async () => {
        if (!secondary.size) return primary.start();
        const guests = await observeGuests();
        assertLoaded(guests);
        const results = await changeGuests(guests, ({runtime}) => runtime.start());
        for (const [index, state] of results.entries()) guests[index].state = state;
        await setRadiosOpen(true);
        return groupResult(guests);
      });
    },
    pause() {
      return exclusive(async () => {
        if (!secondary.size) return primary.pause();
        await setRadiosOpen(false);
        const guests = await observeGuests();
        const failure = await pauseGuests(guests);
        if (failure) throw failure.reason;
        return groupResult(guests);
      });
    },
    restart({paused=false, rtcEpochMs}={}) {
      return exclusive(async () => {
        const reset = runtime => paused ? runtime.resetPaused({rtcEpochMs}) : runtime.reset();
        if (!secondary.size) return reset(primary);
        const guests = await observeGuests();
        assertLoaded(guests);
        await setRadiosOpen(false);
        const results = await changeGuests(guests, ({runtime}) => reset(runtime));
        for (const [index, state] of results.entries()) guests[index].state = state;
        if (!paused) await setRadiosOpen(true);
        return groupResult(guests);
      });
    },
    step({cycles, signal}) {
      return exclusive(async () => {
        if (!secondary.size) return primary.step({cycles, signal});
        const guests = await observeGuests();
        if (guests.some(({state}) => !['ready','paused'].includes(state.status))) {
          throw projectError('PAUSE_REQUIRED', 'Load and pause every project controller before stepping.');
        }
        await Promise.all(guests.filter(({state}) => state.status === 'ready').map(({runtime}) => runtime.bootPaused()));
        await setRadiosOpen(true);
        try {
          const results = [];
          // Deterministic controller order. Queue each outbound packet before
          // stepping the next guest. Each receipt keeps that guest's own clock.
          for (const {id, runtime} of guests) {
            results.push({id, ...(await runtime.step({cycles, signal}))});
            await Promise.all([...radios.values()].map(radio => radio.idle()));
          }
          return {...results[0], targets:results, logicalLinks:linkStates()};
        } finally { await setRadiosOpen(false); }
      });
    },
    setLinkEnabled({id, enabled}) {
      return exclusive(async () => {
        const radio = radios.get(id);
        if (!radio) throw projectError('UNKNOWN_CONTROLLER_LINK', `Controller link ${id} is not in this project.`);
        return radio.setEnabled(enabled);
      });
    },
    async dispose() {
      disposed = true;
      await queue;
      await setRadiosOpen(false);
      for (const radio of radios.values()) radio.dispose();
      radios.clear();
      await Promise.all([...secondary.values()].map(closeTarget));
      secondary.clear();
    },
  };
}
