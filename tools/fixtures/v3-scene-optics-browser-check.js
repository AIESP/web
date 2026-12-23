// Use a task-owned browser profile with the default Stackoma example.
// Real WebGL, camera video, observer/sensor pixels and physical course data.
async page => {
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  const errors=[],listen=message=>{if(message.type()==='error')errors.push(message.text());};
  page.on('console',listen);
  const wait=()=>page.waitForFunction(()=>aiespWorkbench.playground.observe().assets==='ready');
  const photo=id=>page.evaluate(async cameraId=>{
    const {blob,...metadata}=await aiespWorkbench.playground.capture({cameraId,width:640,height:360});
    const bitmap=await createImageBitmap(blob),canvas=document.createElement('canvas');
    canvas.width=bitmap.width;canvas.height=bitmap.height;const ctx=canvas.getContext('2d');ctx.drawImage(bitmap,0,0);bitmap.close();
    const values=ctx.getImageData(0,0,canvas.width,canvas.height).data;
    let hash=2166136261,sum=0,squares=0;
    for(let i=0;i<values.length;i++){
      hash=Math.imul(hash^values[i],16777619)>>>0;
      if(i%4===0){const luminance=.2126*values[i]+.7152*values[i+1]+.0722*values[i+2];sum+=luminance;squares+=luminance*luminance;}
    }
    const count=values.length/4,mean=sum/count;
    return {...metadata,hash,mean,contrast:Math.sqrt(squares/count-mean*mean)};
  },id);
  try {
    await page.reload();await page.waitForFunction(()=>!!window.aiespWorkbench);
    await page.evaluate(async()=>{
      await aiespWorkbench.execute('playground_configure',{id:'air'});
      await aiespWorkbench.playground.viewCourse({zoneId:'air-mirror-room'});
    });await wait();
    const mirrors=await photo('free');
    const optics=await page.evaluate(()=>aiespWorkbench.playground.observe().render.optics);
    check(optics.passes>0&&optics.bounces===2&&optics.passes<=12,'Real bounded mirror rendering is active');
    await page.screenshot({path:'output/playwright/v3-scene/air-mirror-final-1212.png'});
    await page.getByRole('button',{name:'缩小观察画面',exact:true}).click();
    const zoomed=await photo('free');
    check(Math.hypot(...zoomed.positionM.map((v,i)=>v-mirrors.positionM[i]))>.1,'Observer zoom changes camera position');
    await page.getByRole('button',{name:'自由飞行',exact:true}).click();
    await page.keyboard.down('w');await page.waitForTimeout(100);await page.keyboard.up('w');
    const flown=await photo('free');await page.keyboard.press('Escape');
    check(Math.hypot(...flown.positionM.map((v,i)=>v-zoomed.positionM[i]))>.01,'Free flight moves the camera');
    const interiors=[];
    for(const zoneId of ['air-transparent-room','air-chimneys','air-mall']){
      await page.evaluate(zoneId=>aiespWorkbench.playground.viewCourse({zoneId}),zoneId);
      interiors.push({zoneId,photo:await photo('free')});
      await page.screenshot({path:'output/playwright/v3-scene/'+zoneId+'-final-1212.png'});
    }
    await page.evaluate(async()=>{
      const w=aiespWorkbench;await w.execute('playground_configure',{id:'water',parameters:{visibilityM:2}});
      const {view}=await w.playground.viewCourse({zoneId:'fish-school'});
      const d=view.targetM.map((v,i)=>v-view.eyeM[i]);
      const pitch=Math.atan2(d[1],Math.hypot(d[0],d[2]))*180/Math.PI,yaw=Math.atan2(-d[0],-d[2])*180/Math.PI;
      await w.execute('playground_configure',{id:'water',sensors:[{id:'proof-sensor',name:'Sensor presentation check',type:'camera',
        mount:{type:'world'},positionM:view.eyeM,rotationDeg:[pitch,yaw,0],fovDeg:55}]});
      await w.execute('playground_view',{observerClarity:true});
    });await wait();
    const sensorA=await photo('proof-sensor'),observer=await photo('free');
    await page.screenshot({path:'output/playwright/v3-scene/water-clear-observer-final-1212.png'});
    await page.evaluate(()=>aiespWorkbench.execute('playground_view',{observerClarity:false}));
    const sensorB=await photo('proof-sensor'),physicalObserver=await photo('free');
    check(sensorA.hash===sensorB.hash,'Sensor pixels are identical across observer clarity changes');
    check(sensorA.cameraRole==='sensor'&&!sensorA.observerClarity&&observer.cameraRole==='observer'&&observer.observerClarity,'Photos disclose their camera presentation');
    check(observer.contrast>physicalObserver.contrast*1.2,'Clear observer preserves visible underwater detail');
    const stream=await page.evaluate(async()=>{
      const feed=aiespWorkbench.playground.stream({cameraId:'proof-sensor',width:160,height:90,fps:2});
      const video=document.createElement('video');video.muted=true;video.autoplay=true;video.srcObject=feed.mediaStream;
      video.style.cssText='position:fixed;width:1px;height:1px;bottom:0;right:0;opacity:.01';document.body.append(video);
      try {
        await video.play();
        if(!video.videoWidth)await new Promise((resolve,reject)=>{video.onloadeddata=resolve;setTimeout(()=>reject(Error('No video frame')),7000);});
        return {width:video.videoWidth,height:video.videoHeight,tracks:feed.mediaStream.getTracks().length};
      }finally{feed.close();video.srcObject=null;video.remove();}
    });check(stream.width===160&&stream.height===90,'Actual camera video frames are decoded');
    const cave=await page.evaluate(async()=>{
      const w=aiespWorkbench;await w.execute('playground_view',{observerClarity:true,zoneId:'reef-cavern'});
      const page=w.playground.inspectCourse({query:'礁',limit:12});
      const item=page.scenarios.find(item=>item.zoneId==='reef-cavern');
      const detail=w.playground.inspectCourse({scenarioId:item.id});
      const object=w.playground.inspectCourse({objectId:detail.zone.objectIds[0]});
      return {objectCount:detail.zone.objectCount,sample:detail.zone.objectIds.length,omitted:detail.zone.omittedObjects,
        detailBytes:JSON.stringify(detail).length,objectId:object.object.id,visibilityM:w.playground.observe().environment.visibilityM};
    });
    check(cave.sample<=12&&cave.omitted>0&&cave.detailBytes<16000,'A complex course remains bounded for AI');
    check(cave.visibilityM===2,'Observer clarity did not change water parameters');
    const cavePhoto=await photo('free');
    await page.screenshot({path:'output/playwright/v3-scene/water-natural-cave-final-1212.png'});
    const gl=await page.locator('#scene-mount canvas').evaluateAll(nodes=>nodes.map(canvas=>{
      const context=canvas.getContext('webgl2');return context?context.getError():null;
    }).filter(value=>value!==null));
    check(gl.every(value=>value===0),'No WebGL errors');
    check(errors.length===0,'No browser rendering errors: '+errors.join('; '));
    return {passed:true,optics,mirrors,interiors,cameras:{sensorA,sensorB,observer,physicalObserver},stream,cave,cavePhoto,gl,errors};
  } finally {page.off('console',listen);}
}
