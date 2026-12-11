// Run with the task-owned Playwright CLI in a fresh origin containing the
// default Stackoma project. UI actions configure the scene; public readbacks
// check real physics and sensor output. No autonomous-driving pass is inferred.
async page => {
  const assert=(condition,message)=>{if(!condition)throw Error(message);};
  const observe=()=>page.evaluate(()=>aiespWorkbench.playground.observe());
  const directSummary=details=>details.locator(':scope > summary');
  const open=async details=>{if(!await details.evaluate(node=>node.open))await directSummary(details).click();};
  const close=async details=>{if(await details.evaluate(node=>node.open))await directSummary(details).click();};
  const pickedSurfaces=[];
  const clickMechanicalSurface=async kind=>{
    let diagnostic;
    for(let attempt=0;attempt<3;attempt++){
      const candidates=await page.evaluate(async({kind,previous})=>{
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        const THREE=await import(new URL('./vendor/three.module.min.js',location.href).href);
        const node=aiespWorkbench.projectModels?.getMeshNode({modelId:'stackoma-v6',nodeId:'chassis'});
        const view=aiespWorkbench.observerCamera.get();
        const canvas=document.querySelector('#scene-mount canvas[data-engine]'),rect=canvas.getBoundingClientRect();
        if(!node||!view)return {points:[],reason:'Missing displayed chassis or observer view'};
        const camera=new THREE.PerspectiveCamera(view.fov,rect.width/rect.height,.001,1e9);
        camera.position.fromArray(view.eyeMm);camera.up.fromArray(view.up);
        if(view.quaternion)camera.quaternion.fromArray(view.quaternion);else camera.lookAt(...view.targetMm);
        if(view.viewOffset?.enabled){
          const offset=view.viewOffset,aspect=camera.aspect;
          camera.setViewOffset(offset.fullWidth,offset.fullHeight,offset.offsetX,offset.offsetY,offset.width,offset.height);
          camera.aspect=aspect;camera.updateProjectionMatrix();
        }
        camera.updateMatrixWorld(true);
        let root=node;while(root.parent&&!root.parent.isScene)root=root.parent;
        const meshes=[],preferred=new Set();node.traverseVisible(object=>{if(object.isMesh)preferred.add(object);});
        root.traverseVisible(object=>{
          if(!object.isMesh||!object.geometry||object.isInstancedMesh)return;
          for(let parent=object;parent;parent=parent.parent)if(parent.userData?.pickIgnore||parent.userData?.framingIgnore)return;
          if(![].concat(object.material||[]).some(material=>material.visible!==false&&(material.opacity??1)>.05))return;
          meshes.push(object);
        });
        const samples=[],forward=camera.getWorldDirection(new THREE.Vector3());
        const project=point=>{const clip=point.clone().project(camera);return{x:(clip.x+1)*rect.width/2,y:(1-clip.y)*rect.height/2};};
        for(const mesh of meshes){
          const positions=mesh.geometry.getAttribute('position'),index=mesh.geometry.index;
          if(!positions)continue;
          const count=Math.floor((index?.count??positions.count)/3),stride=Math.max(1,Math.floor(count/180));
          for(let triangle=0;triangle<count;triangle+=stride){
            const points=[0,1,2].map(corner=>new THREE.Vector3().fromBufferAttribute(positions,index?index.getX(triangle*3+corner):triangle*3+corner).applyMatrix4(mesh.matrixWorld));
            const center=points[0].clone().add(points[1]).add(points[2]).multiplyScalar(1/3);
            if(center.clone().sub(camera.position).dot(forward)<=0)continue;
            const pixel=project(center);
            if(pixel.x<5||pixel.y<5||pixel.x>rect.width-5||pixel.y>rect.height-5)continue;
            if(document.elementFromPoint(rect.left+pixel.x,rect.top+pixel.y)!==canvas)continue;
            if(previous.some(point=>center.distanceTo(new THREE.Vector3(...point))<8))continue;
            const [a,b,c]=points.map(project),area=Math.abs((b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x))/2;
            if(!Number.isFinite(area)||area<.2)continue;
            samples.push({...pixel,area,world:center.toArray(),preferred:preferred.has(mesh),part:mesh.userData.modelPartName||mesh.name||'mechanical surface'});
          }
        }
        const heights=samples.map(point=>point.world[1]),low=Math.min(...heights),span=Math.max(1,Math.max(...heights)-low);
        const score=point=>(point.preferred?100:0)+Math.log1p(point.area)+(kind==='lidar'?(point.world[1]-low)/span*4:0);
        samples.sort((a,b)=>score(b)-score(a));
        const ray=new THREE.Raycaster(),accepted=[];
        for(const sample of samples.slice(0,40)){
          ray.setFromCamera(new THREE.Vector2(sample.x/rect.width*2-1,1-sample.y/rect.height*2),camera);
          const hits=[];for(const mesh of meshes)THREE.Mesh.prototype.raycast.call(mesh,ray,hits);
          hits.sort((a,b)=>a.distance-b.distance);if(!hits.length)continue;
          if(previous.some(point=>hits[0].point.distanceTo(new THREE.Vector3(...point))<8))continue;
          accepted.push({...sample,world:hits[0].point.toArray()});
          if(accepted.length===5)break;
        }
        return {points:accepted,meshCount:meshes.length,sampled:samples.length,view};
      },{kind,previous:pickedSurfaces});
      diagnostic=candidates;
      for(const point of candidates.points){
        await page.locator('#scene-mount canvas[data-engine]').click({position:{x:point.x,y:point.y}});
        if(await page.locator('#scene-mount').getAttribute('data-playground-pick')!=='active'){
          pickedSurfaces.push(point.world);
          return {pixel:[point.x,point.y],worldMm:point.world,part:point.part};
        }
      }
    }
    throw Error('No clickable mechanical surface: '+JSON.stringify(diagnostic));
  };
  const expectedMount=async sensor=>page.evaluate(async sensor=>{
    const THREE=await import(new URL('./vendor/three.module.min.js',location.href).href),state=aiespWorkbench.playground.observe();
    return new THREE.Vector3(...sensor.positionM).multiplyScalar(state.active.vehicleScale)
      .applyQuaternion(new THREE.Quaternion(...state.vehicle.rotation)).add(new THREE.Vector3(...state.vehicle.positionM)).toArray();
  },sensor);
  const near=(actual,expected)=>actual.length===3&&actual.every((value,index)=>Math.abs(value-expected[index])<.00001);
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

  const addMounted=async(type,name)=>{
    const rig=page.locator('.v3-playground-rig');await open(rig);
    await page.getByRole('button',{name:type==='camera'?'添加摄像头':'添加激光雷达',exact:true}).click();
    await page.getByRole('textbox',{name:'名称',exact:true}).fill(name);
    await page.getByRole('combobox',{name:'安装位置',exact:true}).selectOption('vehicle');
    await page.getByRole('combobox',{name:'载具',exact:true}).selectOption('chassis');
    await page.getByRole('combobox',{name:'跟随部件',exact:true}).selectOption('chassis');
    await page.getByRole('button',{name:'在载具模型上选点',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('#scene-mount').dataset.playgroundPick==='active');
    const surface=await clickMechanicalSurface(type);
    await page.waitForFunction(()=>document.querySelector('#scene-mount').dataset.playgroundPick!=='active');
    const local=await page.getByRole('group',{name:'安装点局部坐标 (m)',exact:true}).getByRole('spinbutton').evaluateAll(nodes=>nodes.map(node=>node.valueAsNumber));
    assert(local.every(value=>Math.abs(value)<1),'Picking uses the selected body’s local frame after scenario placement');
    await page.getByRole('button',{name:'保存传感器',exact:true}).click();
    await page.waitForFunction(name=>aiespWorkbench.playground.observe().active.sensors.some(sensor=>sensor.name===name&&sensor.mount.bodyId==='chassis'),name);
    return {localPoint:local,surface,sensor:(await observe()).active.sensors.find(sensor=>sensor.name===name)};
  };
  const camera=await addMounted('camera','前向相机');
  const lidar=await addMounted('lidar','顶部雷达');
  await page.getByRole('button',{name:'扫描点云',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.v3-playground-rig-status').textContent.startsWith('命中'));
  const scan=await page.evaluate(id=>aiespWorkbench.playground.scanLidar(id),lidar.sensor.id);
  const hits=scan.pointsM.filter(Array.isArray).length;
  assert(hits>0&&scan.simTimeS===0&&near(scan.positionM,await expectedMount(lidar.sensor)),
    'Mounted LiDAR samples the selected local point on the placed vehicle before running');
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
  assert(frame.cameraRole==='sensor'&&near(frame.positionM,await expectedMount(camera.sensor))&&frame.bytes>1000,
    'Real mounted-camera render uses the selected local point and placed chassis pose');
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
    camera:{mount:camera.sensor.mount,local:camera.localPoint,surface:camera.surface,frame},lidar:{mount:lidar.sensor.mount,local:lidar.localPoint,surface:lidar.surface,hits,rays:scan.pointsM.length},caption,
    scope:'Ordinary UI placement, mounts, photos, LiDAR and environment readback with actual guest clock; no autonomous behavior or pass/fail assessment inferred.'};
}
