import {normalizeSensors,PLAYGROUND_SENSOR_LIMITS as limits} from './sensors.js';

const MAX_PREVIEWS = 3;
const isPoint = value => Array.isArray(value) && value.length===3 && value.every(Number.isFinite);

export function mountSensorRig({container,create,button,tr,onApply,onPick,onUseView,onPreview,onScan}) {
  const rig=create('details',null,'v3-playground-rig');
  const content=create('div',null,'v3-playground-rig-content');
  const controls=create('div',null,'v3-playground-commands');
  const form=create('form',null,'v3-playground-rig-form');
  const status=create('output',null,'v3-muted v3-playground-rig-status');
  const empty=create('p',tr('添加相机或激光雷达。车载机位可在模型上选择任意安装点，场地机位可使用当前观察视角。',
    'Add cameras or LiDAR. Pick any mounting point on the vehicle model, or use the current observer pose for a world-mounted sensor.'),'v3-muted v3-playground-rig-empty');
  const previews=create('fieldset',null,'v3-playground-rig-previews');
  const cameraChecks=create('div',null,'v3-playground-rig-camera-list');
  const radar=create('section',null,'v3-playground-rig-radar');
  const cloud=create('canvas',null,'v3-playground-rig-cloud');
  cloud.width=360;
  cloud.height=224;
  cloud.setAttribute('aria-label',tr('激光雷达点云俯视图','Top view of the lidar point cloud'));
  cloud.setAttribute('role','img');
  radar.append(cloud);
  radar.hidden=true;
  status.setAttribute('role','status');
  const sensorSelect=create('select');
  const label=(title,input)=>{
    const field=create('label',null,'v3-field');
    field.append(create('span',title),input);
    return field;
  };
  const option=(value,title)=>{
    const node=create('option',title);
    node.value=value;
    return node;
  };
  const selectField=(title,choices,value)=>{
    const select=create('select');
    select.append(...choices.map(([id,name])=>option(id,name)));
    select.value=value;
    return {field:label(title,select),select};
  };
  const numeric=(title,value,min,max,step='any')=>{
    const input=create('input');
    input.type='number';
    input.min=min;
    input.max=max;
    input.step=step;
    input.value=value;
    input.required=true;
    return {field:label(title,input),input};
  };
  const vector=(title,axes,values,bounds)=>{
    const group=create('fieldset',null,'v3-playground-rig-vector');
    const entries=axes.map((axis,index)=>numeric(axis,values[index],...bounds));
    group.append(create('legend',title),...entries.map(entry=>entry.field));
    return {
      group,
      read:()=>entries.map(({input})=>input.valueAsNumber),
      write:values=>entries.forEach(({input},index)=>{input.value=Number(values[index].toFixed(5));}),
    };
  };
  let configId=null, sensors=[], targets=[], storedKey='', activeId='', expectedId=null;
  let readForm=null, refreshMount=null, running=null;
  let previewIds=new Set(), previewChosen=false, disposed=false;
  const selected=()=>sensors.find(sensor=>sensor.id===activeId);
  const sameContext=operation=>running===operation && !disposed;
  const errorMessage=error=>error instanceof Error ? error.message : String(error);
  function tell(message) { status.textContent=message; }
  async function perform(work) {
    if (running || disposed || configId===null) return;
    const operation={sensorId:activeId};
    running=operation;
    rig.setAttribute('aria-busy','true');
    try { await work(operation); }
    catch (error) { if (sameContext(operation)) tell(errorMessage(error)); }
    finally {
      if (running===operation) {
        running=null;
        rig.removeAttribute('aria-busy');
      }
    }
  }
  async function apply(next,nextId,operation) {
    expectedId=nextId;
    try { await onApply(normalizeSensors(next)); }
    finally { if (sameContext(operation)&&expectedId===nextId) expectedId=null; }
  }
  function add(type) {
    return perform(async operation=>{
      if (sensors.length>=limits.maxSensors) return;
      let number=1;
      while (sensors.some(sensor=>sensor.id===type+'-'+number)) number++;
      const id=type+'-'+number;
      const name=(type==='camera'?tr('相机','Camera'):tr('激光雷达','Lidar'))+' '+number;
      const spec={id,name,type,mount:{type:'world'},positionM:[0,1,1],rotationDeg:[0,0,0]};
      await apply([...sensors,spec],id,operation);
      if(sameContext(operation)){
        rig.open=true;
        tell(tr('已添加场地机位。选择「随载具移动」可继续设置车载安装点，修改后请保存。',
          'World-mounted sensor added. Choose Vehicle mount to configure an onboard mounting point, then save your changes.'));
        form.querySelector('input')?.focus({preventScroll:true});
        form.scrollIntoView({block:'nearest'});
      }
    });
  }
  const addCamera=button(tr('添加摄像头','Add camera'),()=>add('camera'));
  const addLidar=button(tr('添加激光雷达','Add lidar'),()=>add('lidar'));
  const preview=button(tr('并排预览','Preview cameras'),()=>perform(()=>onPreview([...previewIds])));
  controls.append(addCamera,addLidar);
  previews.append(create('legend',tr('多机位','Camera feeds')),cameraChecks,preview);
  previews.append(create('p',tr('最多并排预览 3 路已保存的相机。','Preview up to three saved cameras side by side.'),'v3-muted v3-playground-rig-guide'));
  content.append(empty,label(tr('传感器','Sensor'),sensorSelect),controls,form,previews,radar,status);
  rig.append(create('summary',tr('相机与激光雷达','Cameras and LiDAR')),content);
  container.append(rig);

  function renderPreviews() {
    const pool=sensors.filter(sensor=>sensor.type==='camera');
    const valid=new Set(pool.map(sensor=>sensor.id));
    previewIds=new Set([...previewIds].filter(id=>valid.has(id)));
    if (!previewChosen && !previewIds.size && pool.length) previewIds.add(pool[0].id);
    previews.hidden=pool.length===0;
    cameraChecks.replaceChildren(...pool.map(sensor=>{
      const checkbox=create('input');
      checkbox.type='checkbox';
      checkbox.value=sensor.id;
      checkbox.checked=previewIds.has(sensor.id);
      const line=create('label',null,'v3-playground-rig-camera-choice');
      line.append(checkbox,create('span',sensor.name));
      return line;
    }));
    syncPreviewControls();
  }
  function syncPreviewControls() {
    preview.disabled=previewIds.size===0;
    for (const checkbox of cameraChecks.querySelectorAll('input')) {
      checkbox.disabled=!checkbox.checked&&previewIds.size>=MAX_PREVIEWS;
    }
  }
  cameraChecks.addEventListener('change',event=>{
    const checkbox=event.target;
    if (checkbox.type!=='checkbox') return;
    previewChosen=true;
    if (checkbox.checked) previewIds.add(checkbox.value);
    else previewIds.delete(checkbox.value);
    syncPreviewControls();
  });

  function renderSensor() {
    const sensor=selected();
    radar.hidden=true;
    form.hidden=!sensor;
    form.replaceChildren();
    readForm=refreshMount=null;
    if (!sensor) return;
    const name=create('input');
    name.type='text';
    name.maxLength=80;
    name.value=sensor.name;
    name.required=true;
    const mount=selectField(tr('安装位置','Mount'),[
      ['world',tr('场地坐标','World pose')],['vehicle',tr('随载具移动','Vehicle mount')],
    ],sensor.mount.type);
    const controllerSelect=selectField(tr('载具','Vehicle'),[],null);
    const bodySelect=selectField(tr('跟随部件','Follow body'),[],null);
    const position=vector(tr('位置 (m)','Position (m)'),['X','Y','Z'],sensor.positionM,limits.positionM);
    const rotation=vector(tr('朝向 (°)','Orientation (°)'),[
      tr('俯仰','Pitch'),tr('偏航','Yaw'),tr('横滚','Roll'),
    ],sensor.rotationDeg,limits.rotationDeg);
    const mountGuide=create('p',null,'v3-playground-rig-guide');
    mountGuide.id='playground-mount-guide-'+sensor.id;
    position.group.setAttribute('aria-describedby',mountGuide.id);
    rotation.group.setAttribute('aria-describedby',mountGuide.id);
    const camera=sensor.type==='camera';
    const setting=(key,title,step='any')=>numeric(title,sensor[key],...limits[key],step);
    const settings=camera ? {
      fovDeg:setting('fovDeg',tr('相机视场角 (°)','Camera field of view (°)')),
    } : {
      horizontalFovDeg:setting('horizontalFovDeg',tr('水平扫描角 (°)','Horizontal field of view (°)')),
      verticalFovDeg:setting('verticalFovDeg',tr('垂直扫描角 (°)','Vertical field of view (°)')),
      samples:setting('samples',tr('每线采样数','Samples per channel'),1),
      channels:setting('channels',tr('扫描线数','Channels'),1),
      maxRangeM:setting('maxRangeM',tr('最大测距 (m)','Maximum range (m)')),
    };
    const poseActions=create('div',null,'v3-playground-commands');
    const pick=button(tr('在载具模型上选点','Pick a point on the vehicle'),()=>perform(async operation=>{
      const controllerId=controllerSelect.select.value;
      const bodyId=bodySelect.select.value||undefined;
      tell(tr('请在三维载具模型上点击安装点。','Click a mounting point on the 3D vehicle.'));
      const point=await onPick({controllerId,bodyId});
      if (!sameContext(operation)||!name.isConnected||selected()?.id!==operation.sensorId||mount.select.value!=='vehicle'||
          controllerSelect.select.value!==controllerId||bodySelect.select.value!==(bodyId??'')) return;
      if (isPoint(point)) {
        position.write(point);
        tell(tr('已填入安装点，保存后生效。','Mounting point entered. Save to apply it.'));
      } else tell(tr('已取消选点，安装参数保持原值。','Point selection cancelled. Existing mounting parameters are preserved.'));
    }));
    const useView=button(tr('使用当前场地视角','Use current world view'),()=>perform(async operation=>{
      const pose=await onUseView();
      if (!sameContext(operation)||!name.isConnected||selected()?.id!==operation.sensorId||mount.select.value!=='world') return;
      if (isPoint(pose?.positionM)&&isPoint(pose.rotationDeg)) {
        position.write(pose.positionM);
        rotation.write(pose.rotationDeg);
        tell(tr('已填入位姿，保存后生效。','Pose entered. Save to apply it.'));
      }else tell(tr('请先打开场景并调整观察视角，再使用当前视角。','Open the scene and adjust the observer camera before using its pose.'));
    }));
    poseActions.append(pick,useView);
    const actions=create('div',null,'v3-playground-commands');
    const save=create('button',tr('保存传感器','Save sensor'),'v3-button');
    save.type='submit';
    const remove=button(tr('移除','Remove'),()=>perform(async operation=>{
      const index=sensors.findIndex(item=>item.id===sensor.id);
      const remaining=sensors.filter(item=>item.id!==sensor.id);
      await apply(remaining,remaining[Math.min(index,remaining.length-1)]?.id??'',operation);
    }),'v3-button v3-quiet');
    actions.append(save,remove);
    if (!camera) {
      const scan=button(tr('扫描点云','Scan point cloud'),()=>perform(async operation=>{
        const result=await onScan(sensor.id);
        if (sameContext(operation)&&name.isConnected&&selected()?.id===operation.sensorId) {
          const {hits,rays}=drawScan(cloud,result);
          radar.hidden=false;
          tell(tr(`命中 ${hits} / ${rays} 束`,`${hits} / ${rays} beams hit`));
        }
      }));
      scan.title=tr('使用已保存的安装位置和扫描参数','Scan using the saved mount and settings');
      actions.append(scan);
    }
    function updatePickAvailability() {
      const selectedBody=bodySelect.select.value;
      const target=targets.find(target=>target.id===controllerSelect.select.value);
      pick.disabled=!target||!!selectedBody&&!target.bodies?.some(body=>body.id===selectedBody);
    }
    function updateBodies(bodyId) {
      const target=targets.find(target=>target.id===controllerSelect.select.value);
      const bodies=target?.bodies??[];
      bodySelect.select.replaceChildren(option('',tr('载具根节点','Vehicle origin')),
        ...bodies.map(body=>option(body.id,body.name||body.id)));
      if (bodyId && !bodies.some(body=>body.id===bodyId)) {
        bodySelect.select.append(option(bodyId,bodyId+' · '+tr('未找到','Unavailable')));
      }
      bodySelect.select.value=bodyId??'';
      updatePickAvailability();
    }
    refreshMount=(controllerId=controllerSelect.select.value,bodyId=bodySelect.select.value)=>{
      const vehicle=mount.select.value==='vehicle';
      controllerSelect.field.hidden=bodySelect.field.hidden=pick.hidden=!vehicle;
      useView.hidden=vehicle;
      position.group.querySelector('legend').textContent=vehicle?tr('安装点局部坐标 (m)','Local mount coordinates (m)'):tr('场地坐标 (m)','World coordinates (m)');
      mountGuide.textContent=vehicle
        ? tr('选主控和跟随部件，再在模型上点选安装点。坐标相对该部件：X 向右、Y 向上、−Z 向前；朝向随部件旋转。修改后保存。',
          'Choose a controller and body, then pick a mounting point on its model. Coordinates are relative to that body: X right, Y up, −Z forward. Orientation follows the body. Save your changes.')
        : tr('固定机位使用场地坐标。可先自由观察场景，再使用当前视角；车载机位请选择「随载具移动」。修改后保存。',
          'World-mounted sensors use world coordinates. Explore the scene, then use the current view. Choose Vehicle mount for an onboard sensor. Save your changes.');
      controllerSelect.select.required=vehicle;
      controllerSelect.select.replaceChildren(...targets.map(target=>option(target.id,target.name||target.id)));
      if (controllerId&&!targets.some(target=>target.id===controllerId)) {
        controllerSelect.select.append(option(controllerId,controllerId+' · '+tr('未找到','Unavailable')));
      }
      controllerSelect.select.value=controllerId||targets[0]?.id||'';
      updateBodies(bodyId);
    };
    refreshMount(sensor.mount.controllerId,sensor.mount.bodyId);
    controllerSelect.select.addEventListener('change',()=>updateBodies(''));
    bodySelect.select.addEventListener('change',updatePickAvailability);
    mount.select.addEventListener('change',()=>refreshMount(controllerSelect.select.value,bodySelect.select.value));
    form.append(label(tr('名称','Name'),name),mount.field,controllerSelect.field,bodySelect.field,mountGuide,poseActions,
      position.group,rotation.group,...Object.values(settings).map(entry=>entry.field),actions);
    readForm=()=>{
      const location=mount.select.value==='world' ? {type:'world'} : {
        type:'vehicle',
        ...(controllerSelect.select.value?{controllerId:controllerSelect.select.value}:{}),
        ...(bodySelect.select.value?{bodyId:bodySelect.select.value}:{}),
      };
      return {id:sensor.id,type:sensor.type,name:name.value.trim(),mount:location,
        positionM:position.read(),rotationDeg:rotation.read(),
        ...Object.fromEntries(Object.entries(settings).map(([key,{input}])=>[key,input.valueAsNumber])),
      };
    };
  }
  sensorSelect.addEventListener('change',()=>{
    expectedId=null;
    activeId=sensorSelect.value;
    tell('');
    renderSensor();
  });
  form.addEventListener('submit',event=>{
    event.preventDefault();
    if (!readForm||!form.reportValidity()) return;
    const value=readForm();
    void perform(async operation=>{
      await apply(sensors.map(sensor=>sensor.id===value.id?value:sensor),value.id,operation);
      if (sameContext(operation)) tell(tr('已保存传感器。','Sensor saved.'));
    });
  });

  function update(config,nextTargets=[]) {
    if (disposed) return;
    const nextId=config?.id??null;
    rig.hidden=nextId===null;
    if (nextId!==configId) {
      configId=nextId;
      rig.open=nextId!==null&&!config?.sensors?.length;
      storedKey='';activeId='';expectedId=null;
      running=null;
      rig.removeAttribute('aria-busy');
      previewIds.clear();previewChosen=false;
      tell('');
    }
    const targetsChanged=JSON.stringify(targets)!==JSON.stringify(nextTargets);
    targets=nextTargets;
    sensors=config?.sensors??[];
    empty.hidden=sensors.length>0;
    const key=JSON.stringify(sensors);
    if (key!==storedKey) {
      storedKey=key;
      const desired=expectedId??activeId;
      expectedId=null;
      activeId=sensors.some(sensor=>sensor.id===desired)?desired:sensors[0]?.id??'';
      sensorSelect.replaceChildren(...sensors.map(sensor=>option(sensor.id,sensor.name)));
      sensorSelect.hidden=!sensors.length;
      sensorSelect.parentElement.hidden=!sensors.length;
      sensorSelect.value=activeId;
      addCamera.disabled=addLidar.disabled=sensors.length>=limits.maxSensors;
      renderSensor();
      renderPreviews();
    } else if (targetsChanged) refreshMount?.();
  }
  update(null);
  return {
    update,
    dispose() { disposed=true;running=null;rig.remove(); },
  };
}

function drawScan(canvas,result) {
  const points=(result?.pointsM??[]).filter(isPoint);
  const origin=result?.positionM??result?.pose?.positionM??[0,0,0];
  const context=canvas.getContext('2d');
  const {width,height}=canvas;
  const halfWidth=width/2,halfHeight=height/2;
  const extent=points.reduce((span,[x,,z])=>Math.max(span,Math.abs(x-origin[0]),Math.abs(z-origin[2])),1);
  const scale=(halfHeight-12)/extent;
  context.fillStyle='#192321';
  context.fillRect(0,0,width,height);
  context.lineWidth=1;
  context.strokeStyle='#576964';
  context.beginPath();
  context.moveTo(0,halfHeight);context.lineTo(width,halfHeight);
  context.moveTo(halfWidth,0);context.lineTo(halfWidth,height);
  context.stroke();
  context.fillStyle='#8cdbb1';
  for (const [x,,z] of points) {
    context.fillRect(halfWidth+(x-origin[0])*scale-1,halfHeight+(z-origin[2])*scale-1,2,2);
  }
  context.fillStyle='#f5e1a4';
  context.beginPath();context.arc(halfWidth,halfHeight,3,0,Math.PI*2);context.fill();
  const ruler=extent>=5?Math.floor(extent/2):extent>=2?1:.5;
  context.fillStyle='#c2cdc8';
  context.fillRect(8,height-12,ruler*scale,1);
  context.font='11px sans-serif';
  context.fillText(ruler+' m',8,height-17);
  return {hits:points.length,rays:result?.rangesM?.length??result?.pointsM?.length??0};
}
