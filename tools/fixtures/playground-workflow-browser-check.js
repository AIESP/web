// Run with the task-owned Playwright CLI in a fresh origin containing the
// default Stackoma project. UI actions configure the scene; public readbacks
// check real physics and sensor output. No autonomous-driving pass is inferred.
async page => {
  const assert=(condition,message)=>{if(!condition)throw Error(message);};
  const observe=()=>page.evaluate(()=>aiespWorkbench.playground.observe());
  const directSummary=details=>details.locator(':scope > summary');
  const open=async details=>{if(!await details.evaluate(node=>node.open))await directSummary(details).click();};
  const close=async details=>{if(await details.evaluate(node=>node.open))await directSummary(details).click();};
  await page.waitForFunction(()=>Boolean(window.aiespWorkbench?.playground));
  await page.setViewportSize({width:1440,height:1000});
  await page.getByRole('button',{name:'仿真',exact:true}).click();
  await page.getByRole('button',{name:'场地',exact:true}).click();
  const preset=page.getByRole('combobox',{name:'预设场地',exact:true});
  assert(await preset.inputValue()==='none','Use a fresh test origin without a previous playground');
  assert(await page.locator('.v3-playground-empty-guide').isVisible(),'No-playground view explains the next step');
  await preset.selectOption('ground');
  await page.waitForFunction(()=>Boolean(aiespWorkbench.playground.observe().vehicle));
  assert(await page.getByRole('button',{name:'添加摄像头',exact:true}).isVisible(),'Custom camera entry is exposed without scrolling past environment editors');
  assert(await page.getByRole('button',{name:'添加激光雷达',exact:true}).isVisible(),'Custom LiDAR entry is exposed');
  const before=await observe();
  assert(before.vehicle&&before.cameras.find(camera=>camera.id==='vehicle').source==='vehicle-pose',
    'The built-in vehicle camera selects the mechanical Core2 despite the primary electronic StackChan');
  await page.getByRole('combobox',{name:'项目类别',exact:true}).selectOption({label:'车道与并道'});
  await page.getByRole('combobox',{name:'测试项目',exact:true}).selectOption({label:'车道终止并道'});
  await page.getByRole('button',{name:'只查看区域',exact:true}).click();
  const viewed=await observe();
  assert(viewed.active.scenarioId===null&&JSON.stringify(viewed.vehicle)===JSON.stringify(before.vehicle),
    'Viewing a test does not move or select the vehicle start');
  await page.getByRole('button',{name:'设置起点与环境',exact:true}).click();
  await page.waitForFunction(()=>aiespWorkbench.playground.observe().vehicle?.positionM[2]===-100);
  const placed=await observe();
  assert(placed.active.scenarioId==='lane-end-merge'&&placed.simTimeS===0,'Paused placement returns an immediate, real chassis sample');
  assert(await page.locator('.v3-ground-course-status').getAttribute('data-scenario-state')==='configured','Scenario state is configured, not passed');

  const addMounted=async(type,name,point)=>{
    const rig=page.locator('.v3-playground-rig');await open(rig);
    await page.getByRole('button',{name:type==='camera'?'添加摄像头':'添加激光雷达',exact:true}).click();
    await page.getByRole('textbox',{name:'名称',exact:true}).fill(name);
    await page.getByRole('combobox',{name:'安装位置',exact:true}).selectOption('vehicle');
    await page.getByRole('combobox',{name:'载具',exact:true}).selectOption('chassis');
    await page.getByRole('combobox',{name:'跟随部件',exact:true}).selectOption('chassis');
    await page.getByRole('button',{name:'在载具模型上选点',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('#scene-mount').dataset.playgroundPick==='active');
    const canvas=page.locator('#scene-mount canvas[data-engine]'),bounds=await canvas.boundingBox();
    await canvas.click({position:{x:bounds.width*point[0],y:bounds.height*point[1]}});
    await page.waitForFunction(()=>document.querySelector('#scene-mount').dataset.playgroundPick!=='active');
    const local=await page.getByRole('group',{name:'安装点局部坐标 (m)',exact:true}).getByRole('spinbutton').evaluateAll(nodes=>nodes.map(node=>node.valueAsNumber));
    assert(local.every(value=>Math.abs(value)<1),'Picking uses the selected body’s local frame after scenario placement');
    await page.getByRole('button',{name:'保存传感器',exact:true}).click();
    await page.waitForFunction(name=>aiespWorkbench.playground.observe().active.sensors.some(sensor=>sensor.name===name&&sensor.mount.bodyId==='chassis'),name);
    return {local,sensor:(await observe()).active.sensors.find(sensor=>sensor.name===name)};
  };
  const camera=await addMounted('camera','前向相机',[.5,.65]);
  const lidar=await addMounted('lidar','顶部雷达',[.485,.26]);
  await page.getByRole('button',{name:'扫描点云',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.v3-playground-rig-status').textContent.startsWith('命中'));
  const scan=await page.evaluate(id=>aiespWorkbench.playground.scanLidar(id),lidar.sensor.id);
  const hits=scan.pointsM.filter(Array.isArray).length;
  assert(hits>0&&scan.simTimeS===0&&scan.positionM[2]<-99,'Mounted LiDAR samples the placed vehicle location before running');
  const photos=page.locator('.v3-playground-camera');await open(photos);
  const source=page.getByRole('combobox',{name:'照片与视频来源',exact:true});
  await source.selectOption(camera.sensor.id);
  await page.getByRole('button',{name:'拍照',exact:true}).click();
  await page.locator('.v3-playground-capture-info').waitFor({state:'visible'});
  const caption=await page.locator('.v3-playground-capture-info').innerText();
  assert(caption.includes('车载机位')&&caption.includes('0.000 s'),'Photo labels its actual source and guest timestamp');
  const frame=await page.evaluate(async id=>{
    const {positionM,cameraRole,simTimeS,blob}=await aiespWorkbench.playground.capture({cameraId:id,width:320,height:180});
    return {positionM,cameraRole,simTimeS,bytes:blob.size};
  },camera.sensor.id);
  assert(frame.cameraRole==='sensor'&&frame.positionM[2]<-99&&frame.bytes>1000,'Real mounted-camera render uses the placed chassis pose');
  await page.getByRole('button',{name:'预览视频',exact:true}).click();
  await page.locator('.v3-playground-camera video').waitFor({state:'visible'});
  await page.evaluate(()=>window.__workflowTracks=[...document.querySelector('.v3-playground-camera video').srcObject.getTracks()]);
  await source.selectOption('overview');
  assert(await page.locator('.v3-playground-camera video').isHidden(),'Changing capture source closes the previous preview');
  assert(await page.evaluate(()=>__workflowTracks.every(track=>track.readyState==='ended')),'Previous preview tracks stop');
  // Delay only JPEG delivery to exercise a real in-flight capture/source race.
  await page.evaluate(()=>{
    window.__workflowToBlob=HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob=function(callback,...args){
      return __workflowToBlob.call(this,blob=>setTimeout(()=>callback(blob),300),...args);
    };
  });
  try{
    await page.getByRole('button',{name:'拍照',exact:true}).click();
    await source.selectOption(camera.sensor.id);
    await page.getByRole('button',{name:'拍照',exact:true}).click({trial:true});
    assert(await page.locator('.v3-playground-camera img').isHidden(),'An older in-flight photo cannot replace the newly selected source');
  }finally{await page.evaluate(()=>{HTMLCanvasElement.prototype.toBlob=__workflowToBlob;delete window.__workflowToBlob;});}

  const environment=page.locator('.v3-playground-environment');await open(environment);
  const wind=page.getByRole('slider',{name:'风速 (m/s)',exact:true});await wind.focus();await wind.press('ArrowRight');
  await page.waitForFunction(()=>{const state=aiespWorkbench.playground.observe();return state.active.parameters.windSpeedMps===.1&&state.physics.some(item=>item.controllerId==='chassis'&&item.parameters?.windSpeedMps===.1);});
  await close(environment);await close(photos);await close(page.locator('.v3-playground-rig'));
  await page.getByRole('combobox',{name:'项目类别',exact:true}).selectOption({label:'路面与车辆控制'});
  await page.getByRole('combobox',{name:'测试项目',exact:true}).selectOption({label:'上下坡'});
  await page.getByRole('button',{name:'设置起点与环境',exact:true}).click();
  await page.waitForFunction(()=>{const state=aiespWorkbench.playground.observe();return state.active.scenarioId!=='lane-end-merge'&&state.active.parameters.windSpeedMps===0;});
  assert((await observe()).active.sensors.length===2,'Selecting another test retains custom sensor mounts');
  await page.getByRole('button',{name:'自由飞行',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#scene-mount').dataset.playgroundFlight==='active');
  await page.keyboard.press('Escape');
  await page.locator('#start-runtime').click();
  await page.waitForFunction(()=>aiespWorkbench.playground.observe().simTimeS>0,undefined,{timeout:45000});
  await page.getByRole('button',{name:'暂停仿真',exact:true}).click();
  const final=await observe();
  return {passed:true,scenarioId:final.active.scenarioId,simTimeS:final.simTimeS,vehicle:final.vehicle,
    camera:{mount:camera.sensor.mount,local:camera.local,frame},lidar:{mount:lidar.sensor.mount,local:lidar.local,hits,rays:scan.pointsM.length},caption,
    scope:'Ordinary UI placement, mounts, photos, LiDAR and environment readback with actual guest clock; no autonomous behavior or pass/fail assessment inferred.'};
}
