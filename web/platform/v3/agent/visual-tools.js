import {projectError} from '../project.js';

// Only stand-alone, affirmative commands. Questions, negations, instructions
// containing code and compound requests must still go through the agent.
export function explicitViewMode(value){
  const input=String(value).normalize('NFKC').trim().toLowerCase();
  const match=/^(?:(?:请|麻烦)?(?:帮我)?(?:把设备)?(?:切换?|换|回|打开|显示|恢复)(?:到|回|至|成|为)?(?:设备的?)?|(?:please\s+)?(?:switch(?:\s+back)?\s+to|show|open|restore)\s+(?:the\s+)?(?:device\s+)?)\s*([23]\s*d|二维|三维)(?:\s*(?:设备)?(?:视图|模式|画面|显示|模型|view|mode))?[。.!！]?$/.exec(input);
  return match?(/^(?:3|三)/.test(match[1])?'3d':'2d'):null;
}

// Only these simulated surfaces can be captured. No page, desktop or media
// capture, and no arbitrary URLs in either the tool arguments or its receipt.
const cameraErrors={
  NO_PLAYGROUND:'No playground selected. For a device or firmware screenshot use workbench_capture or run_capture. For a requested scene, use playground_presets and playground_configure before taking a photo.',
  INVALID_CAMERA:'Choose a valid cameraId from playground_status, or omit cameraId for an observer view.',
  SENSOR_MOUNT_UNAVAILABLE:'Open the scene in the simulation workspace for cameraId free, use overview for a fixed observer, or check the configured camera mount.',
  CAMERA_UNAVAILABLE:'Unable to render the camera. Check that the 3D scene is ready and WebGL is available.',
  STALE_CONTEXT:'The scene changed while capturing. Inspect the current project before continuing.',
};

export async function captureScene(playground,cameraId){
  const id=cameraId??(playground.sceneVisible?.()===false?'overview':'free');
  try{
    const {blob,...photo}=await playground.capture({cameraId:id,width:480,height:270});
    return photo;
  }catch(error){
    if(Object.hasOwn(cameraErrors,error?.code))throw projectError(error.code,cameraErrors[error.code]);
    throw projectError('CAMERA_UNAVAILABLE',cameraErrors.CAMERA_UNAVAILABLE);
  }
}

// A vision model can misread a tiny LCD after JPEG compression. Report the
// actual dominant pixel values separately, sampled before encoding.
export function displayColors(pixels){
  const colors=new Map();
  const step=Math.max(1,Math.ceil(pixels.length/(4*65536)))*4;
  let count=0;
  for(let i=0;i<pixels.length;i+=step){
    if(!pixels[i+3])continue;
    const rgb=(pixels[i]<<16)|(pixels[i+1]<<8)|pixels[i+2];
    colors.set(rgb,(colors.get(rgb)??0)+1);
    count++;
  }
  return [...colors].filter(([,n])=>n>=count*.01).sort((a,b)=>b[1]-a[1]).slice(0,4)
    .map(([rgb,n])=>({rgb:'#'+rgb.toString(16).padStart(6,'0'),samplePercent:Math.round(1000*n/count)/10}));
}

// A small two-tone LCD can be described without a vision API. Only return
// exact solid rectangles, never guessed objects, words or lossy pixel art.
export function displaySummary(pixels,width,height){
  const dominantColors=displayColors(pixels);
  const summary={dominantColors};
  if(dominantColors.length!==2||dominantColors[0].samplePercent<55||width*height>1_048_576)return summary;
  const [background,foreground]=dominantColors.map(color=>parseInt(color.rgb.slice(1),16));
  const rects=[];
  let previous=new Map();
  for(let y=0;y<height;y++){
    const next=new Map();
    let start=-1;
    for(let x=0;x<=width;x++){
      const i=(y*width+x)*4;
      const color=x===width?background:(pixels[i]<<16)|(pixels[i+1]<<8)|pixels[i+2];
      if(x!==width&&pixels[i+3]!==255)return summary;
      if(color===foreground){if(start<0)start=x;continue;}
      if(color!==background)return summary;
      if(start<0)continue;
      let rect=previous.get(start);
      if(!rect||rect.width!==x-start){
        if(rects.length>=12)return summary;
        rect={x:start,y,width:x-start,height:0};
        rects.push(rect);
      }
      rect.height++;
      next.set(start,rect);
      start=-1;
    }
    previous=next;
  }
  if(rects.length)summary.solidRects={rgb:dominantColors[1].rgb,origin:'top-left',units:'source pixels',rects};
  return summary;
}

// Subscribe before checking the initial snapshot so we cannot lose a frame
// between the two. A stopped, paused or unsupported guest must not be started.
export async function waitForDisplay(runtime,signal,timeoutMs=4500){
  if(!runtime.subscribe||!runtime.observe||signal?.aborted)return;
  let finish;
  const frame=new Promise(resolve=>{finish=resolve;});
  const stop=runtime.subscribe(event=>{
    if(event.type==='frame'||event.type==='state'&&event.state?.status!=='running')finish();
  });
  const timer=setTimeout(finish,timeoutMs);
  signal?.addEventListener('abort',finish,{once:true});
  try{
    const current=await runtime.observe();
    if(current.status==='running'&&!current.frame&&!signal?.aborted)await frame;
  }finally{
    clearTimeout(timer);stop();signal?.removeEventListener('abort',finish);
  }
}

export function createDeviceImages({document,sceneView,stage}){
  const images=new Map();
  function store(source,metadata){
    const scale=Math.min(1,960/Math.max(source.width,source.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(source.width*scale));
    canvas.height=Math.max(1,Math.round(source.height*scale));
    const context=canvas.getContext('2d',{alpha:false});
    if(!context||!source.width||!source.height)throw projectError('CAPTURE_UNAVAILABLE','The selected view is not ready.');
    context.fillStyle='#f2f4f3';
    context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(source,0,0,canvas.width,canvas.height);
    let image;
    for(const quality of [.91,.75,.55,.35]){
      image=canvas.toDataURL('image/jpeg',quality);
      if(image.length<=256*1024)break;
    }
    if(!image.startsWith('data:image/jpeg;base64,')||image.length>256*1024)throw projectError('CAPTURE_UNAVAILABLE','Could not encode a bounded image of the selected view.');
    const frameId='device-'+crypto.randomUUID();
    images.set(frameId,image);
    while(images.size>6)images.delete(images.keys().next().value);
    return {...metadata,frameId,width:canvas.width,height:canvas.height,sourceWidth:source.width,sourceHeight:source.height,mime:'image/jpeg'};
  }
  async function capture({runtime,controllerId,signal}={}){
    if(!runtime){
      const view=stage();
      const canvas=['device','models'].includes(view)&&sceneView.captureDeviceCanvas?.();
      if(!canvas)throw projectError('DEVICE_VIEW_UNAVAILABLE','Open the device or models panel in 3D and wait for it to load. Use playground_capture for a scene or run_capture for a firmware display.');
      return store(canvas,{view});
    }
    if(typeof runtime.capture!=='function')throw projectError('CAPTURE_UNAVAILABLE','This controller has no supported display capture.');
    let frame;
    await waitForDisplay(runtime,signal);
    if(signal?.aborted)throw projectError('CANCELLED','Display capture was cancelled.');
    try{frame=await runtime.capture({format:'rgba'});}
    catch(error){
      if(error?.code==='NO_FRAME')throw projectError('NO_FRAME','This controller has not produced a display frame. Inspect run_read and the firmware state. Do not retry until a frame is available.');
      throw projectError('CAPTURE_UNAVAILABLE','Could not read the simulated firmware display. Check run_read.');
    }
    const source=document.createElement('canvas');
    source.width=frame.width;source.height=frame.height;
    const context=source.getContext('2d');
    if(!context)throw projectError('CAPTURE_UNAVAILABLE','The display could not be drawn.');
    context.putImageData(new ImageData(new Uint8ClampedArray(frame.pixels),frame.width,frame.height),0,0);
    return store(source,{view:'display',controllerId,frameNumber:frame.frameNumber,...displaySummary(frame.pixels,frame.width,frame.height)});
  }
  return {capture,image:id=>images.get(id),clear:()=>images.clear()};
}
