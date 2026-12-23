import {shareLinkClock} from './linked-clock.js';
import {controlInput} from './control-input.js';
// Stable automation surface shared by coding agents and the human interface.
import { encodeScene } from './catalog.js';
import { setSharedPlayback } from './shared-startup.js';
import { createRecordingController, encodeRecording, validateRecording } from './recording.js';

export function installAutomation(runtime, { target = globalThis.window, assembly } = {}) {
  if (!target) throw new Error('Automation installation requires a window target.');
  const recorder = createRecordingController(runtime);
  const api = Object.freeze({
    ...runtime,
    ...recorder.api,
    ...(assembly?{assemblyObserve:()=>assembly.observe(),assemblyEdit:command=>assembly.edit(command),assemblyAdd:(catalogId,options)=>assembly.add(catalogId,options),assemblyUndo:()=>assembly.undo(),assemblyApply:()=>assembly.apply()}:{}),
    subscribe(listener) {
      const stopRuntime = runtime.subscribe(listener), stopRecorder = recorder.subscribe(listener);
      return () => { stopRuntime(); stopRecorder(); };
    },
    async audioConfigure(options){if(options?.input)await recorder.beforeLifecycle('audio-input');return runtime.audioConfigure(options);},
    async setCameraPicture(options){await recorder.beforeLifecycle('camera-picture');return runtime.setCameraPicture(options);},
    async pushAudio(options){await recorder.beforeLifecycle('audio-input');return runtime.pushAudio(options);},
    async configureNetwork(options){await recorder.beforeLifecycle('network-configure');return runtime.configureNetwork(options);},
    async provisionNetwork(){await recorder.beforeLifecycle('network-provision');return runtime.provisionNetwork();},
    async input(event) { await recorder.beforeInput(); return runtime.input(event); },
    async setGpsFix(options) { await recorder.beforeLifecycle('gps-fix'); return runtime.setGpsFix(options); },
    async injectGps(options) { await recorder.beforeLifecycle('gps-input'); return runtime.injectGps(options); },
    async configureFlight(options){await recorder.beforeLifecycle('flight-configure');return runtime.configureFlight(options);},
    async setImu(options) { await recorder.beforeLifecycle('imu-input'); return runtime.setImu(options); },
    async setRawImu(options) { await recorder.beforeLifecycle('imu-input'); return runtime.setRawImu(options); },
    async sdioHostCommand(options) { await recorder.beforeLifecycle('sdio-host'); return runtime.sdioHostCommand(options); },
    async receiveLoRa(packet) { await recorder.beforeLifecycle('lora-input'); return runtime.receiveLoRa(packet); },
    async configure(scene) { await recorder.beforeLifecycle('configure'); return runtime.configure(scene); },
    async configureProject(scene, namespace, options) { await recorder.beforeLifecycle('configure'); return runtime.configureProject(scene, namespace, options); },
    async configureSystem(system) { await recorder.beforeLifecycle('configure'); return runtime.configureSystem(system); },
    async setProductEnvironment(patch) { await recorder.beforeLifecycle('system-environment'); return runtime.setProductEnvironment(patch); },
    async setPlayground(config) { return runtime.setPlayground(config); },
    async resetPlaygroundStart(expected) { await recorder.beforeLifecycle('playground-reset');return runtime.resetPlaygroundStart(expected); },
    async setProductDeviceState(options) { await recorder.beforeLifecycle('system-device'); return runtime.setProductDeviceState(options); },
    async loadFirmware(source) { await recorder.beforeLifecycle('load-firmware'); return runtime.loadFirmware(source); },
    async pause() { await recorder.beforeLifecycle('pause'); return runtime.pause(); },
    async bootPaused(options) { await recorder.beforeLifecycle('paused-boot'); return runtime.bootPaused(options); },
    async step(options) { await recorder.beforeLifecycle('controlled-step'); return runtime.step(options); },
    async reset() { await recorder.beforeLifecycle('reset'); return runtime.reset(); },
    async resetPaused(options) { await recorder.beforeLifecycle('reset'); return runtime.reset({...options,paused:true}); },
    async clearDeviceStorage() { await recorder.beforeLifecycle('clear-device-storage'); return runtime.clearDeviceStorage(); },
    async writeFirmwareConfiguration(profile,options={}) {
      // Capture the target before recording shutdown can yield to another load.
      const selected=structuredClone(profile),targetOptions={...options},inspection=runtime.inspectFirmwareConfiguration();
      inspection.catch(()=>{});
      await recorder.beforeLifecycle('firmware-configuration');
      const target=await inspection;
      if(!target.available)throw Object.assign(new Error(target.reason.message),{code:target.reason.code});
      return runtime.writeFirmwareConfiguration(selected,{...targetOptions,sessionId:targetOptions.sessionId??target.sessionId});
    },
    async attachSdCard(options) { await recorder.beforeLifecycle('attach-sd-card'); return runtime.attachSdCard(options); },
    async clearSdCard() { await recorder.beforeLifecycle('clear-sd-card'); return runtime.clearSdCard(); },
    async dispose() { await recorder.dispose(); return runtime.dispose(); },
    async press(id, { durationMs = 100 } = {}) {
      if (!Number.isFinite(durationMs) || durationMs < 0 || durationMs > 10000) throw Object.assign(new Error('Press duration must be 0…10000 ms.'), { code: 'INVALID_INPUT' });
      const product=(await runtime.observe()).product;
      await api.input(controlInput({type:'button',id,pressed:true},product));
      try { await new Promise(resolve => setTimeout(resolve, durationMs)); }
      finally { await api.input(controlInput({type:'button',id,pressed:false},product)); }
      return { accepted: true, id, durationMs };
    },
    async waitFor({ status, serialIncludes, port, serialPorts, fromNow = false, currentRunOnly = false, timeoutMs = 10000, signal } = {}) {
      if ((!status && typeof serialIncludes !== 'string') || !Number.isFinite(timeoutMs) || timeoutMs < 0 || timeoutMs > 120000 ||
        (serialPorts !== undefined && (!Array.isArray(serialPorts) || !serialPorts.length || !serialPorts.every(p => typeof p === 'string' && p))) ||
        (signal !== undefined && typeof signal?.addEventListener !== 'function')) {
        throw Object.assign(new Error('waitFor needs status or serialIncludes, a timeout of 0…120000 ms and an optional AbortSignal.'), { code: 'INVALID_WAIT' });
      }
      const serialCheck = typeof serialIncludes === 'string';
      let freshSerial = Object.create(null);
      const matchesSerial = streams => {
        if (!serialCheck) return true;
        // Historical callers can still wait on host diagnostics. A firmware
        // assertion supplies the guest lanes even when no port was named.
        const sources = port ? [port] : serialPorts ?? Object.keys(streams);
        return sources.some(source => (!serialPorts || serialPorts.includes(source)) &&
          typeof streams[source] === 'string' && streams[source].includes(serialIncludes));
      };
      return new Promise((resolve, reject) => {
        let done = false, timer, lastState, unsubscribe = () => {};
        const finish = (err, value) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          unsubscribe();
          signal?.removeEventListener('abort', onAbort);
          err ? reject(err) : resolve(value);
        };
        const onAbort = () => finish(Object.assign(new Error('Wait for firmware output was cancelled.'), {code:'ABORTED'}));
        const stopped = state => finish(Object.assign(new Error('Session entered ' + state.status + ' before the expected condition.'), {
          code:'WAIT_INTERRUPTED', details:state.lastError,
        }));
        if (signal?.aborted) { onAbort(); return; }
        signal?.addEventListener('abort', onAbort, {once:true});
        const check = async () => {
          // Pair each fresh match with the snapshot requested at that point.
          // A late observe() from a previous load cannot settle the new wait.
          const streams = freshSerial;
          try {
            const matched = fromNow && matchesSerial(streams);
            const state = await runtime.observe();
            if (done || streams !== freshSerial) return;
            lastState = state;
            if ((!status || state.status === status) && (fromNow ? matched : matchesSerial(state.serialByPort ?? {}))) finish(null, state);
            else if (['disposed', 'error'].includes(state.status)) stopped(state);
          } catch (e) { if (streams === freshSerial) finish(e); }
        };
        unsubscribe = runtime.subscribe(event => {
          if (serialCheck && currentRunOnly && event.type === 'state' && ['disposed', 'error'].includes(event.state?.status)
              && status !== event.state.status) return stopped(event.state);
          if (serialCheck && event.type === 'state' && ['idle', 'configured', 'loading'].includes(event.state?.status)) {
            // Workbench assertions are scoped to one guest load, even if the
            // exact same image boots again. A pause/resume is still one run.
            if (currentRunOnly) {
              finish(Object.assign(new Error('The guest was reconfigured or reloaded during the serial check.'), {
                code:'WAIT_INTERRUPTED', details:{reason:'RUN_CHANGED'},
              }));
              return;
            }
            // General automation may register before a load, but must never
            // concatenate fragments across loads or expose the previous tail.
            freshSerial = Object.create(null);
            lastState = undefined;
          }
          if (serialCheck && fromNow && event.type === 'serial') freshSerial[event.source] = ((freshSerial[event.source] || '') + event.data).slice(-65536);
          if (['serial', 'state', 'error'].includes(event.type)) void check();
        });
        timer = setTimeout(() => finish(Object.assign(new Error(`Timed out waiting for ${JSON.stringify({ status, serialIncludes, port, fromNow })}.`), {
          code: 'WAIT_TIMEOUT', details: { expected: { status, serialIncludes, port, fromNow }, status: lastState?.status, stats: lastState?.stats,
            serialTail: Object.fromEntries(Object.entries(lastState?.serialByPort || {}).map(([source, text]) => [source, text.slice(-1500)])) },
        })), timeoutMs);
        void check();
      });
    },
    async share({ mode, baseUrl = target.location?.href, includeRecording = true, autostart = true, autoplay = true } = {}) {
      const state = await runtime.observe();
      if (!state.scene) throw Object.assign(new Error('Configure a scene before sharing.'), { code: 'NOT_CONFIGURED' });
      if (state.firmware?.source === 'local') throw Object.assign(new Error('Local firmware bytes cannot be included in a URL. Publish the firmware at a CORS-enabled URL or share its manifest first.'), { code: 'LOCAL_FIRMWARE_NOT_SHAREABLE' });
      if (mode !== undefined && !['studio', 'embed'].includes(mode)) throw Object.assign(new Error('Share mode must be studio or embed.'), { code: 'INVALID_INPUT' });
      setSharedPlayback(new URLSearchParams(),{autostart,autoplay});
      const scene = structuredClone(state.scene);
      if (mode) scene.view.mode = mode;
      const recordingState = await recorder.api.recordingObserve(), recorded = recordingState.recording;
      if (!(includeRecording && recorded) && state.thermalEnvironment) scene.thermalEnvironment = structuredClone(state.thermalEnvironment);
      const url = new URL(mode === 'embed' ? 'embed.html' : mode === 'studio' ? 'index.html' : baseUrl, baseUrl);
      const params = setSharedPlayback(new URLSearchParams({scene: encodeScene(scene)}), {autostart:autostart&&!!scene.firmware, autoplay});
      if (includeRecording && ['preparing','recording','playing'].includes(recordingState.status)) throw Object.assign(new Error('Stop recording or playback before sharing its replay payload.'), {code:'RECORDING_NOT_SHAREABLE'});
      if (includeRecording && recorded) {
        const validation = validateRecording(recorded, {scene});
        if (!validation.valid) throw Object.assign(new Error('Stop recording and match its product, firmware and accessories before sharing.'), {code:'RECORDING_NOT_SHAREABLE',details:validation});
        params.set('recording', encodeRecording(recorded));
      }
      url.hash = params.toString();
      return url.href;
    },
  });
  shareLinkClock(runtime,api);
  Object.defineProperty(target, 'espTester', { value: api, configurable: true, enumerable: true, writable: false });
  return api;
}
