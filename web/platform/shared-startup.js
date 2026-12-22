// These are explicit links to pinned templates, never to a saved project,
// arbitrary firmware or a command supplied by a URL. Only the lap drives.
export function workbenchDemo(pageUrl) {
  const {hash,searchParams:params}=new URL(pageUrl);
  if(hash||params.getAll('workbench').length!==1||!['3','pro'].includes(params.get('workbench'))||
    params.getAll('demo').length!==1||[...params.keys()].some(key=>!['workbench','lang','demo','v'].includes(key)))return null;
  const id=params.get('demo');
  switch(id){
    case 'stackoma-hairpin':return {id,starter:'stackoma-v6',productId:'m5stack-k151',runLap:true,scenarioId:'hairpin-turn'};
    case 'stackoma-lap':return {id,starter:'stackoma-v6',productId:'m5stack-k151',runLap:true};
    case 'seeed-xiao-robot-kit':return {id,starter:'seeed-xiao-robot-kit',productId:'seeed-xiao-esp32s3-plus',runLap:false};
    default:return null;
  }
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
