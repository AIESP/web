// These are explicit links to pinned templates, never to a saved project,
// arbitrary firmware or a command supplied by a URL. Each drive starts fresh.
// Keep the two original practice links stable. The on-road hairpin has its
// own ID so bookmarks never silently trigger a different driving test.
const drives=new Map([
  ['stackoma-road-series','road-series'],
  ['stackoma-straight','straight-lane'],
  ['stackoma-crosswalk','pedestrian-crosswalk'],
  ['stackoma-bridge','bridge-deck'],
  ['stackoma-tunnel','tunnel-entry'],
  ['stackoma-mountain','hairpin'],
  ['stackoma-s-bend','s-bend'],
  ['stackoma-moose','double-lane-change'],
  ['stackoma-hill-start','grade-control'],
  ['stackoma-braking','lead-braking'],
  ['stackoma-hairpin','hairpin-turn'],
  ['stackoma-lap','circle-lap'],
]);

export function stackomaDemoId(scenarioId){
  for(const [id,route] of drives)if(route===scenarioId)return id;
  return null;
}

export function workbenchDemo(pageUrl) {
  const {hash,searchParams:params}=new URL(pageUrl);
  if(hash||params.getAll('workbench').length!==1||!['3','pro'].includes(params.get('workbench'))||
    params.getAll('demo').length!==1||[...params.keys()].some(key=>!['workbench','lang','demo','v'].includes(key)))return null;
  const id=params.get('demo');
  if(id==='seeed-xiao-robot-kit')return {id,starter:id,productId:'seeed-xiao-esp32s3-plus',runLap:false};
  if(!drives.has(id))return null;
  return {id,starter:'stackoma-v6',productId:'m5stack-k151',runLap:true,
    ...(id==='stackoma-lap'?{}:{scenarioId:drives.get(id)})};
}

export function workbenchEntry(pageUrl,{demo}={}) {
  const current=new URL(pageUrl),entry=new URL('./',current);
  entry.searchParams.set('workbench','3');
  const lang=current.searchParams.get('lang');
  if(lang==='zh-CN'||lang==='en')entry.searchParams.set('lang',lang);
  if(demo){
    entry.searchParams.set('demo',demo);
    if(!workbenchDemo(entry.href))throw new Error('Unknown demo.');
  }
  return entry.href;
}

// Only a successfully restored shared scene may start on page entry. A malformed
// link must never fall through to running the workbench's default firmware.
export function sharedStartup(params, {restored, product, recording, invalidRecording = false}) {
  if (!restored || params.get('autostart') === '0') return 'manual';
  if (!product?.runtime?.board) return 'unavailable';
  if (!restored.firmware) return 'missing-firmware';
  if (invalidRecording && params.get('autoplay') !== '0') return 'invalid-recording';
  return recording && params.get('autoplay') !== '0' ? 'replay' : 'run';
}

export function setSharedPlayback(params, {autostart = true, autoplay = true} = {}) {
  if (typeof autostart !== 'boolean' || typeof autoplay !== 'boolean') throw Object.assign(new Error('autostart and autoplay must be booleans.'), {code: 'INVALID_INPUT'});
  params.set('autostart', autostart ? '1' : '0');
  params.set('autoplay', autostart && autoplay ? '1' : '0');
  return params;
}

// Browsing another firmware is a draft choice, not a change to the running
// scene. Preserve the loaded source (including its observed hash and mode).
export function shareFirmwareSource({scene,status,firmware,selectedSource}) {
  if(firmware&&['ready','running','paused'].includes(status))return firmware.source==='local'?null:structuredClone(scene.firmware);
  return selectedSource?structuredClone(selectedSource):null;
}
