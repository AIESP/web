#!/usr/bin/env node
// Original merged BIN -> production Node Worker/WASM -> Linux USB shell/evdev/fb0.
// Usage: node tools/probe-tab5-linux.mjs --firmware /path/to/original.bin [--timeout-ms 240000]
// No downloaded firmware, guest output, host paths or private captures enter the receipt.
import {readFile} from 'node:fs/promises';
import {Worker} from 'node:worker_threads';
import {createHash,randomBytes} from 'node:crypto';
import {createPlatformRuntime} from '../web/platform/runtime.js';
import {createDefaultScene} from '../web/platform/catalog.js';
import {createDeviceStorage} from '../web/platform/device-storage.js';

const PRODUCT='m5stack-c145-st7121',FIRMWARE_BYTES=16777216;
const FIRMWARE_SHA256='13ef3e8e19c25de30932edcad8a801d0ea14216f64585f8c6a5bbf2eca6cdbab';
const EXPECTED_RGBA_SHA256='ee3ef3b322ebd70b894d9a0792c2be3947ddd75c86662dd842ba78d6e5a469d4';
const root=new URL('../',import.meta.url),origin='https://tab5-linux-probe.invalid';
const sha256=data=>createHash('sha256').update(data).digest('hex');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const nonce=()=>randomBytes(12).toString('hex');
const threads=new Set(),workerLogHash=createHash('sha256');
let runtime=null,phase='arguments',workerLogBytes=0,options,usbCapture=null;
const receipt={schema:1,productId:PRODUCT,backend:'actual-platform-worker-wasm',bootMode:'merged-rom',
 firmwareBytes:FIRMWARE_BYTES,firmwareSha256:FIRMWARE_SHA256,checks:[],frames:[],boots:[]};
function requireCheck(value,code){if(!value)throw Object.assign(new Error(code),{probeCode:code});}
function checked(id,values={}){receipt.checks.push({id,passed:true,...values});}
function parseOptions(args){
 const out={timeoutMs:240000};
 for(let i=0;i<args.length;i++){
  const key=args[i];requireCheck(['--firmware','--timeout-ms'].includes(key),'INVALID_ARGUMENT');
  requireCheck(i+1<args.length&&!args[i+1].startsWith('--'),'MISSING_ARGUMENT');
  if(key==='--firmware'){requireCheck(!out.firmware,'DUPLICATE_FIRMWARE');out.firmware=args[++i];}
  else{out.timeoutMs=Number(args[++i]);requireCheck(Number.isSafeInteger(out.timeoutMs)&&out.timeoutMs>=120000,'INVALID_TIMEOUT');}
 }
 requireCheck(typeof out.firmware==='string'&&out.firmware.length>0,'FIRMWARE_REQUIRED');return out;
}
function serial(state,port){return state.serialByPort?.[port]||'';}
async function waitFor(predicate,code,timeoutMs=options.timeoutMs){
 const deadline=Date.now()+timeoutMs;
 while(Date.now()<deadline){
  const state=await runtime.observe();requireCheck(state.status!=='error','RUNTIME_ERROR');
  if(predicate(state))return state;await sleep(20);
 }
 throw Object.assign(new Error(code),{probeCode:code});
}
async function guestDelay(seconds,timeoutMs=options.timeoutMs){
 const before=await runtime.observe(),start=Number(before.stats?.time);
 requireCheck(Number.isFinite(start),'GUEST_TIME_MISSING');
 return waitFor(state=>Number(state.stats?.time)>=start+seconds,'GUEST_TIME_TIMEOUT',timeoutMs);
}
async function usbCommand(body,code){
 // The complete markers are assembled by guest printf and never appear in the
 // transmitted command, so tty echo cannot satisfy a successful command.
 const token=nonce(),begin=`AIESP_BEGIN_${token}`,end=`AIESP_END_${token}`;
 const command=`printf '\\nAIESP_%s_%s\\n' BEGIN '${token}'; ${body}; printf '\\nAIESP_%s_%s\\n' END '${token}'\n`;
 requireCheck(!command.includes(begin)&&!command.includes(end),'MARKER_ECHO_GUARD');
 const capture={text:'',overflow:false};usbCapture=capture;
 try{
  await runtime.input({type:'serial',port:'usb',data:command});
  await waitFor(()=>{requireCheck(!capture.overflow,'USB_CAPTURE_OVERFLOW');return capture.text.includes(end);},code);
  const fresh=capture.text,at=fresh.indexOf(begin),finish=fresh.indexOf(end,at+begin.length);
  requireCheck(at>=0&&finish>at,'USB_MARKERS_MISSING');
  return fresh.slice(at+begin.length,finish).replaceAll('\r','').trim();
 }finally{usbCapture=null;}
}
async function checkUsbShell(label){
 phase=`${label}-usb-shell`;
 await runtime.input({type:'serial',port:'usb',data:'\n'});
 await waitFor(s=>serial(s,'usb').includes('~ #'),'USB_SHELL_TIMEOUT');
 const body=await usbCommand('uname -s; cat /sys/devices/system/cpu/online','USB_COMMAND_TIMEOUT');
 const lines=body.split('\n').map(line=>line.trim());
 requireCheck(lines.includes('Linux'),'USB_UNAME_NOT_EXECUTED');requireCheck(lines.includes('0-1'),'USB_SMP_NOT_ONLINE');
 checked(`${label}-usb-command-executed`,{unameLinux:true,onlineCpus:2,responseSha256:sha256(Buffer.from('Linux\n0-1\n'))});
}
async function checkBoot(label){
 phase=`${label}-boot`;
 const state=await waitFor(s=>/self-test:\s*\d+\s+frames\/600ms after re-arm\s*->\s*stream healthy/.test(serial(s,'uart0')),'SCANOUT_SELF_TEST_TIMEOUT');
 const text=serial(state,'uart0'),match=text.match(/self-test:\s*(\d+)\s+frames\/600ms after re-arm\s*->\s*stream healthy/);
 requireCheck(/panel ST7121\b/.test(text),'ST7121_NOT_IDENTIFIED');
 requireCheck(/irq-off stall\s*\(chen=0\b[^\r\n]*re-arm issued/.test(text),'IRQ_OFF_STALL_OR_REARM_MISSING');
 const wraps=Number(match?.[1]);requireCheck(wraps>=30,'SCANOUT_RATE_TOO_LOW');
 await waitFor(s=>s.frame?.width===720&&s.frame?.height===1280&&Number(s.stats?.frames)>0,'BOOT_FRAME_TIMEOUT');
 receipt.boots.push({label,st7121:true,irqOffStalled:true,rearmIssued:true,windowMs:600,wraps,minimumWraps:30});
 checked(`${label}-original-bin-self-test`,{wraps,windowMs:600});
 await waitFor(s=>/input:\s*st7123-touch/.test(serial(s,'usb')),'LINUX_TOUCH_PROBE_TIMEOUT');
 await checkUsbShell(label);
}
function expectedBands(){
 const out=new Uint8Array(720*1280*4),words=[0xf8f8,0x0707,0x1f1f];
 const rgba=words.map(p=>[Math.round((p>>11)*255/31),Math.round((p>>5&63)*255/63),Math.round((p&31)*255/31),255]);
 for(let y=0;y<1280;y++){const color=rgba[y<426?0:y<852?1:2];for(let x=0;x<720;x++)out.set(color,(y*720+x)*4);}
 return out;
}
async function capture(label,expected=null){
 const deadline=Date.now()+options.timeoutMs,expectedHash=expected?sha256(expected):null;let result;
 if(expected)requireCheck(expectedHash===EXPECTED_RGBA_SHA256,'EXPECTED_PATTERN_HASH_MISMATCH');
 while(Date.now()<deadline){
  await runtime.pause();const frame=await runtime.capture({format:'rgba'});
  requireCheck(frame.width===720&&frame.height===1280&&frame.pixels.length===720*1280*4,'FRAME_GEOMETRY_MISMATCH');
  let nonBlackPixels=0,mismatchedBytes=0;
  for(let i=0;i<frame.pixels.length;i++){
   if(expected&&frame.pixels[i]!==expected[i])mismatchedBytes++;
   if(i%4===0&&(frame.pixels[i]||frame.pixels[i+1]||frame.pixels[i+2]))nonBlackPixels++;
  }
  result={label,width:frame.width,height:frame.height,frameNumber:frame.frameNumber,rgbaSha256:sha256(frame.pixels),nonBlackPixels,...(expected?{mismatchedBytes,expectedRgbaSha256:expectedHash}:{})};
  if(nonBlackPixels>0&&(!expected||mismatchedBytes===0&&result.rgbaSha256===EXPECTED_RGBA_SHA256)){
   receipt.frames.push(result);return result;
  }
  // A healthy shim message precedes backlight initialization and Linux boot.
  // Resume real guest time until its framebuffer/scanout reaches the capture.
  await runtime.start();await guestDelay(0.05,Math.max(1,deadline-Date.now()));
 }
 if(result)receipt.frames.push(result);requireCheck(false,expected?'FRAME_PIXELS_MISMATCH':'BLACK_FRAME_TIMEOUT');
}

async function checkFramebuffer(){
 phase='linux-framebuffer';await runtime.start();
 await usbCommand("{ dd if=/dev/zero bs=1440 count=426 2>/dev/null | tr '\\000' '\\370'; dd if=/dev/zero bs=1440 count=426 2>/dev/null | tr '\\000' '\\007'; dd if=/dev/zero bs=1440 count=428 2>/dev/null | tr '\\000' '\\037'; } > /dev/fb0",'FRAMEBUFFER_WRITE_TIMEOUT');
 await guestDelay(0.1);const result=await capture('linux-dd-tr-three-bands',expectedBands());
 checked('linux-fb0-complete-rgba',{pixelCount:720*1280,rgbaBytes:720*1280*4,mismatchedBytes:result.mismatchedBytes});return result;
}
function parseRv32Events(body,allowEmpty=false){
 const lines=body.split('\n').filter(line=>/^\s*(?:[0-9a-fA-F]{8}\s*)+$/.test(line));
 const words=lines.flatMap(line=>line.trim().split(/\s+/)).map(value=>Number.parseInt(value,16));
 requireCheck((allowEmpty||words.length>0)&&words.length%4===0,'EVDEV_PACKED_LENGTH');
 const packed=Buffer.alloc(words.length*4);words.forEach((value,index)=>packed.writeUInt32LE(value,index*4));
 const events=[];for(let at=0;at<packed.length;at+=16)events.push({type:packed.readUInt16LE(at+8),code:packed.readUInt16LE(at+10),value:packed.readInt32LE(at+12)});
 return {packed,events};
}
async function checkTouch(){
 phase='linux-evdev';await runtime.start();const file=`/tmp/aiesp-tab5-probe-${nonce()}.bin`;
 let armed=false,body;
 try{
  // No fixed event count: some kernels emit repeated down/up while a contact
  // remains held. Keep this one dd alive through the move and final release.
  await usbCommand(`dd if=/dev/input/event0 of=${file} bs=16 2>/dev/null & AIESP_TAB5_PROBE_DD_PID=$!`,'EVDEV_ARM_TIMEOUT');armed=true;
  await guestDelay(0.12);
  for(const [x,y,down] of [[120,350,true],[220,500,true],[220,500,false]]){
   await runtime.input({type:'touch',x,y,down});await guestDelay(0.15);
  }
 }finally{
  await runtime.input({type:'touch',x:220,y:500,down:false}).catch(()=>{});
  if(armed)body=await usbCommand(`kill "$AIESP_TAB5_PROBE_DD_PID" 2>/dev/null; wait "$AIESP_TAB5_PROBE_DD_PID" 2>/dev/null; unset AIESP_TAB5_PROBE_DD_PID; od -An -v -tx4 ${file}`,'EVDEV_READ_TIMEOUT');
 }
 const {packed,events}=parseRv32Events(body||'');
 const find=(codes,value,from=0)=>events.findIndex((event,index)=>index>=from&&event.type===3&&codes.includes(event.code)&&event.value===value);
 const x120=find([0,53],120),y350=find([1,54],350),first=Math.max(x120,y350);
 requireCheck(x120>=0&&y350>=0,'EVDEV_PRESS_COORDINATES');
 const x220=find([0,53],220,first+1),y500=find([1,54],500,first+1),moved=Math.max(x220,y500);
 requireCheck(x220>=0&&y500>=0,'EVDEV_MOVE_COORDINATES');
 const releaseIndex=events.findIndex((event,index)=>index>moved&&(event.type===3&&event.code===57&&event.value===-1||event.type===1&&event.code===330&&event.value===0));
 requireCheck(releaseIndex>moved,'EVDEV_RELEASE_AFTER_MOVE');
 receipt.evdev={packedBytes:packed.length,eventBytes:16,eventCount:events.length,packedSha256:sha256(packed),pressX:120,pressY:350,moveX:220,moveY:500,releasedAfterMove:true,sequenceExcerpt:[...new Set([x120,y350,x220,y500,releaseIndex])].sort((a,b)=>a-b).map(index=>({index,...events[index]})),omitted:'Other aligned events and all timeval fields; selected event indices retain order.'};
 checked('original-linux-evdev-press-move-release',{eventCount:events.length});
 // The original kernel drains an empty report as a release even while held.
 // Prove host-up stops future contacts, rather than accepting that incidental
 // release as evidence that the host-up input reached the touch controller.
 await guestDelay(0.1);let idleArmed=false,idleBody;
 const idleFile=`/tmp/aiesp-tab5-idle-${nonce()}.bin`;
 try{
  await usbCommand(`dd if=/dev/input/event0 of=${idleFile} bs=16 2>/dev/null & AIESP_TAB5_PROBE_IDLE_PID=$!`,'EVDEV_IDLE_ARM_TIMEOUT');idleArmed=true;
  await guestDelay(0.02);
  const alive=await usbCommand(`kill -0 "$AIESP_TAB5_PROBE_IDLE_PID" 2>/dev/null && printf 'IDLE_%s\\n' ALIVE`,'EVDEV_IDLE_ALIVE_TIMEOUT');
  requireCheck(alive.split('\n').includes('IDLE_ALIVE'),'EVDEV_IDLE_READER_NOT_ALIVE');
  await guestDelay(0.15);
  const stillAlive=await usbCommand(`kill -0 "$AIESP_TAB5_PROBE_IDLE_PID" 2>/dev/null && printf 'IDLE_%s\\n' ALIVE`,'EVDEV_IDLE_ALIVE_TIMEOUT');
  requireCheck(stillAlive.split('\n').includes('IDLE_ALIVE'),'EVDEV_IDLE_READER_EXITED_EARLY');
 }finally{
  if(idleArmed)idleBody=await usbCommand(`kill "$AIESP_TAB5_PROBE_IDLE_PID" 2>/dev/null; wait "$AIESP_TAB5_PROBE_IDLE_PID" 2>/dev/null; unset AIESP_TAB5_PROBE_IDLE_PID; od -An -v -tx4 ${idleFile}`,'EVDEV_IDLE_READ_TIMEOUT');
 }
 const idle=parseRv32Events(idleBody||'',true);
 const newContacts=idle.events.filter(event=>event.type===3&&([53,54].includes(event.code)||event.code===57&&event.value>=0)||event.type===1&&event.code===330&&event.value===1);
 requireCheck(newContacts.length===0,'EVDEV_HOST_RELEASE_NOT_STABLE');
 receipt.evdev.idleAfterRelease={settleGuestSeconds:0.1,windowGuestSeconds:0.15,eventCount:idle.events.length,newContactEvents:newContacts.length};
 checked('host-release-stops-new-linux-contacts',{windowGuestSeconds:0.15,newContactEvents:0});
}

try{
 options=parseOptions(process.argv.slice(2));receipt.timeoutMs=options.timeoutMs;
 phase='firmware-validation';const firmware=await readFile(options.firmware);
 requireCheck(firmware.length===FIRMWARE_BYTES,'FIRMWARE_SIZE_MISMATCH');requireCheck(sha256(firmware)===FIRMWARE_SHA256,'FIRMWARE_HASH_MISMATCH');
 checked('caller-original-bin-size-and-sha256');
 const catalog={};for(const key of ['products','accessories','firmwares'])catalog[key]=JSON.parse(await readFile(new URL(`web/platform/catalog/${key}.json`,root))).items;
 requireCheck(catalog.products.some(product=>product.id===PRODUCT),'ST7121_PRODUCT_MISSING');
 receipt.wasmSha256=sha256(await readFile(new URL('web/wasm/esp32sim.wasm',root)));
 receipt.workerSha256=sha256(await readFile(new URL('web/wasm/worker.js',root)));
 receipt.harnessSha256=sha256(await readFile(new URL('tools/probe-tab5-linux.mjs',root)));
 const fetchImpl=async value=>{
  const url=new URL(value);requireCheck(url.origin===origin,'NONLOCAL_FETCH_REFUSED');
  if(url.pathname==='/original.bin')return new Response(firmware);
  requireCheck(/^\/(?:wasm|platform)\/[a-zA-Z0-9_./-]+$/.test(url.pathname)&&!url.pathname.split('/').includes('..'),'ASSET_PATH_REFUSED');
  try{return new Response(await readFile(new URL('web'+url.pathname,root)));}catch{return new Response('',{status:404});}
 };
 const workerFactory=url=>{
  requireCheck(url.origin===origin&&url.pathname==='/wasm/worker.js','WORKER_PATH_REFUSED');
  const real=new URL('web'+url.pathname,root);
  const bootstrap=`import {parentPort} from 'node:worker_threads';globalThis.onmessage=null;globalThis.postMessage=(data,transfer)=>parentPort.postMessage(data,transfer);await import(${JSON.stringify(String(real))});parentPort.on('message',data=>globalThis.onmessage({data}));`;
  const thread=new Worker(new URL('data:text/javascript,'+encodeURIComponent(bootstrap)),{stdout:true,stderr:true});threads.add(thread);
  for(const stream of [thread.stdout,thread.stderr])stream.on('data',data=>{workerLogBytes+=data.length;workerLogHash.update(data);});
  const worker={postMessage:(...args)=>thread.postMessage(...args),terminate:()=>thread.terminate()};
  thread.on('message',data=>worker.onmessage?.({data}));thread.on('error',()=>worker.onerror?.({message:'Native worker failed'}));thread.on('exit',()=>threads.delete(thread));return worker;
 };
 runtime=createPlatformRuntime({catalog,fetchImpl,workerFactory,baseUrl:origin+'/platform/',assetBaseUrl:origin+'/',
  onEvent:event=>{if(usbCapture&&event.type==='serial'&&event.source==='usb'){if(usbCapture.text.length+event.data.length>4*1024*1024)usbCapture.overflow=true;else usbCapture.text+=event.data;}},
  deviceStorage:createDeviceStorage({indexedDB:null,BroadcastChannel:null,dbName:'tab5-linux-probe-'+nonce()})});
 phase='configure';const scene=createDefaultScene(catalog,PRODUCT);scene.firmware=null;await runtime.configure(scene);
 await runtime.loadFirmware({url:origin+'/original.bin',format:'merged',bootMode:'rom',sha256:FIRMWARE_SHA256});
 const loaded=await runtime.observe(),proof=loaded.firmware;
 requireCheck(loaded.scene?.productId===PRODUCT&&!proof?.appDirect&&!proof?.stubs?.length&&proof?.flashLayout,'ROM_BOOT_REQUIRED');
 requireCheck(proof.artifacts?.some(artifact=>artifact.kind==='rom'),'ROM_ARTIFACT_MISSING');
 requireCheck(proof.artifacts?.some(artifact=>artifact.kind==='flash'&&artifact.sha256===FIRMWARE_SHA256&&artifact.bytes===FIRMWARE_BYTES),'MERGED_FLASH_ARTIFACT_MISSING');
 receipt.artifacts=proof.artifacts.map(({kind,bytes,sha256})=>({kind,bytes,sha256}));checked('explicit-st7121-merged-rom-no-stubs');
 await runtime.start();await checkBoot('initial');const colors=await checkFramebuffer();await checkTouch();
 phase='reset';await runtime.reset();await checkBoot('reset');
 await usbCommand("printf '\\033[2J\\033[HAIESP TAB5 RESET CHECK\\n' > /dev/tty0",'RESET_TTY_WRITE_TIMEOUT');
 await guestDelay(0.1);const after=await capture('reset-linux-tty-frame');requireCheck(after.rgbaSha256!==colors.rgbaSha256,'RESET_FRAME_DID_NOT_CHANGE');
 checked('reset-repeats-self-test-and-produces-new-frame');checked('no-flash-or-tf-clear-requested');receipt.status='passed';
}catch(error){receipt.status='failed';receipt.failure={phase,code:error?.probeCode||'OPERATION_FAILED'};process.exitCode=1;}
finally{
 try{await runtime?.dispose();}catch{receipt.status='failed';receipt.failure={phase:'dispose',code:'DISPOSE_FAILED'};process.exitCode=1;}
 await Promise.allSettled([...threads].map(thread=>thread.terminate()));
 receipt.workerLogBytes=workerLogBytes;receipt.workerLogSha256=workerLogHash.digest('hex');
 console.log(JSON.stringify(receipt,null,2));
}
