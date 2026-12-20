import {PLAYGROUND_FIELDS} from './presets.js';
import {
  LIGHT_TYPES,LIGHT_INTENSITY_MAX,LIGHT_POSITION_LIMIT_M,LIGHT_RANGE_M,LIGHT_ANGLE_DEG,
  MAX_PLAYGROUND_LIGHTS,normalizeLights,
} from './lighting.js';

const lightTitles = {sun:['太阳','Sun'],point:['点光源','Point light'],spot:['聚光灯','Spotlight']};
const parameterSteps = {
  temperatureC:.5,lightingLux:100,windSpeedMps:.1,windDirectionDeg:1,
  visibilityM:.1,waterLevelM:.01,waterPressureKpa:.005,currentMps:.01,
  rainIntensity:.05,snowIntensity:.05,roadWetness:.05,
};

// Match the renderer and the supported vehicle adapters. In particular,
// rain alone does not change road grip, and pressure is a readout.
const impacts = {
  lightingLux:['调节场景和相机画面的环境亮度。太阳和其他光源可单独调整。','Sets ambient light for the scene and cameras. Adjust the sun and other lights separately.'],
  windDirectionDeg:['风吹向的方向以场地为准，0° 沿 −Z，90° 沿 +X。','Wind flows along the course axes, toward −Z at 0° and +X at 90°.'],
  visibilityM:['改变场景和相机画面的雾浓度，激光雷达仍按几何距离测量。','Changes fog in the scene and cameras. LiDAR still measures geometric distances.'],
  rainIntensity:['调节画面中的雨量。模拟湿滑路面请另调「路面湿滑程度」。','Sets visible rainfall. Adjust Road wetness separately for slippery surfaces.'],
  snowIntensity:['降雪越强，画面中的雪花越多，道路接触摩擦越小。','More snow adds visible flakes and reduces road contact friction.'],
  roadWetness:['数值越大，模拟路面的接触摩擦越小。','Higher values reduce contact friction on simulated road surfaces.'],
  waterLevelM:['改变水面高度，也会改变物体的浸没深度和浮力。','Changes the surface height, immersion depth and buoyancy.'],
  waterPressureKpa:['用于估算水下压力。浮力按浸没体积计算。','Sets the reference for underwater pressure readings. Buoyancy depends on submerged volume.'],
  currentMps:['水流沿场地 −Z 方向作用于浸入水中的部分。','Current flows toward −Z and acts on submerged parts.'],
};
const venueImpacts = {
  ground:{
    temperatureC:['地面有风时，按气温估算空气密度和风阻。','In windy conditions, air temperature affects air density and drag.'],
    windSpeedMps:['有风时计算载具受到的风阻，设为 0 可关闭。','Enables aerodynamic drag on the vehicle. Set to 0 to turn it off.'],
  },
  air:{
    temperatureC:['气温影响空气密度，参与飞行阻力计算。','Air temperature affects the air density used for flight drag.'],
    windSpeedMps:['改变飞行器相对空气的速度，影响飞行阻力。','Changes the aircraft’s speed relative to the air and thus its drag.'],
  },
  water:{
    temperatureC:['气温影响露出水面的部分所受的空气阻力。','Air temperature affects drag on parts above water.'],
    windSpeedMps:['风作用于露出水面的部分。水下请调「水流速度」。','Wind acts above the surface. Adjust Current for underwater flow.'],
    visibilityM:['影响水下相机画面。「清晰旁观」只改善旁观画面。','Affects underwater camera images. Clear observer only brightens and clarifies observer views.'],
  },
};
export function parameterImpact(venue,key,tr) {
  return tr(...(venueImpacts[venue]?.[key] ?? impacts[key]));
}

export function mountEnvironmentFields({container,create,button,tr,onApply}) {
  const doc = container.ownerDocument;
  const format = new Intl.NumberFormat(doc.documentElement.lang || undefined,{maximumFractionDigits:3});
  const parameters = create('div',null,'v3-playground-parameters');
  const lighting = create('section',null,'v3-playground-lights');
  const lightList = create('div',null,'v3-playground-light-list');
  const lightEmpty = create('p',tr('暂无光源','No light sources'),'v3-muted');
  const lightAdd = create('div',null,'v3-playground-light-add');
  const typeSelect = create('select');
  typeSelect.setAttribute('aria-label',tr('新光源类型','New light type'));
  const addButton = button(tr('添加光源','Add light'),addLight,'v3-button v3-quiet');
  const actions = create('div',null,'v3-playground-commands');
  const applyButton = button(tr('应用环境','Apply environment'),publish,'v3-button');
  const status = create('output',null,'v3-playground-settings-status');
  status.setAttribute('role','status');
  status.hidden = true;
  fillTypes(typeSelect);
  typeSelect.value = 'point';
  lightAdd.append(typeSelect,addButton);
  lighting.append(create('h3',tr('光源','Light sources')),lightList,lightEmpty,lightAdd);
  actions.append(applyButton);
  container.append(parameters,lighting,actions,status);

  const parameterInputs = new Map();
  const lightRows = new Map();
  let confirmed = null,draft = null,queued = null,pending = null,generation = 0;
  let disposed = false,dirty = false;

  function fillTypes(select) {
    for (const type of LIGHT_TYPES) {
      const option = create('option',tr(...lightTitles[type]));
      option.value = type;
      select.append(option);
    }
  }

  function range(title,min,max,step,onValue,name,description) {
    const label = create('label',null,'v3-field v3-playground-range');
    const caption = create('span',null,'v3-playground-range-head');
    const output = create('output',null,'v3-playground-range-value');
    const input = create('input');
    input.type='range';input.min=min;input.max=max;input.step=step;
    input.setAttribute('aria-label',title);
    if (name) input.name = name;
    caption.append(create('span',title),output);
    label.append(caption,input);
    if(description){
      const note=create('small',description,'v3-muted v3-parameter-impact');
      note.id='v3-impact-'+name;
      input.setAttribute('aria-describedby',note.id);
      label.append(note);
    }
    function paint(value) {output.value = format.format(value);}
    input.addEventListener('input',()=>{
      paint(input.valueAsNumber);
      onValue(input.valueAsNumber);
    });
    input.addEventListener('change',()=>{
      onValue(input.valueAsNumber);
      publish();
    });
    return {label,set(value){if (input.valueAsNumber!==value) input.value=value;paint(value);}};
  }

  function parameterTitle(key) {
    return key==='lightingLux' ? tr('天空光照 (lx)','Sky illuminance (lx)') : tr(...PLAYGROUND_FIELDS[key].title);
  }

  function renderParameters() {
    const keys = Object.keys(draft.parameters).filter(key=>key!=='backlight'&&Object.hasOwn(PLAYGROUND_FIELDS,key));
    if (parameters.dataset.venue!==draft.id || keys.length!==parameterInputs.size || keys.some(key=>!parameterInputs.has(key))) {
      parameters.dataset.venue=draft.id;
      parameters.replaceChildren(create('p',tr('松开滑杆即应用。载具接入场地物理后，才能观察受力和运动变化。',
        'Release a slider to apply. To observe forces and motion, connect a vehicle to course physics.'),'v3-muted v3-parameter-guide'));
      parameterInputs.clear();
      for (const key of keys) {
        const {min,max} = PLAYGROUND_FIELDS[key];
        const field = range(parameterTitle(key),min,max,parameterSteps[key]??'any',value=>{
          draft.parameters[key] = value;
          dirty = true;
        },key,parameterImpact(draft.id,key,tr));
        parameterInputs.set(key,field);
        parameters.append(field.label);
      }
    }
    for (const [key,field] of parameterInputs) field.set(draft.parameters[key]);
  }

  function findLight(id) {
    return draft.lights.find(light=>light.id===id);
  }

  function lightEditor(light,open) {
    const {id,type} = light;
    const row = create('details',null,'v3-playground-light');
    const summary = create('summary');
    const lightCaption = create('strong');
    const lightNote = create('span',null,'v3-muted');
    const body = create('div',null,'v3-playground-light-fields');
    const identity = create('div',null,'v3-playground-light-identity');
    const prefs = create('div',null,'v3-playground-light-prefs');
    const label = (title,input,cls='v3-field')=>{
      const element = create('label',null,cls);
      element.append(create('span',title),input);
      return element;
    };
    const name = create('input');
    name.type='text';name.maxLength=48;name.required=true;
    name.setAttribute('aria-label',tr('光源名称','Light name'));
    const typeInput = create('select');
    fillTypes(typeInput);
    typeInput.value = type;
    const enabled = create('input');
    enabled.type = 'checkbox';
    const color = create('input');
    color.type = 'color';
    identity.append(label(tr('名称','Name'),name),label(tr('类型','Type'),typeInput));
    prefs.append(label(tr('启用','Enabled'),enabled,'v3-playground-light-toggle'),label(tr('颜色','Color'),color));
    body.append(identity,prefs);
    const meters = ' (m)';
    const degrees = ' (°)';
    const controls = [];
    const set = (key,value)=>{
      findLight(id)[key] = value;
      dirty = true;
    };
    const control = (title,key,min,max,step,index)=>{
      const field = range(title,min,max,step,value=>{
        if (index===undefined) set(key,value);
        else {
          findLight(id)[key][index] = value;
          dirty = true;
        }
      },key);
      controls.push({key,field,index});
      body.append(field.label);
    };
    control(type==='sun'?tr('亮度','Intensity'):tr('光强 (cd)','Intensity (cd)'),
      'intensity',0,LIGHT_INTENSITY_MAX[type],type==='sun'?.05:.5);
    if (type!=='sun') {
      for (const [index,axis] of ['X','Y','Z'].entries()) {
        control(tr(axis+' 坐标',axis+' position')+meters,'positionM',-LIGHT_POSITION_LIMIT_M,LIGHT_POSITION_LIMIT_M,.01,index);
      }
      control(tr('照射范围','Range')+meters,'rangeM',...LIGHT_RANGE_M,.1);
    }
    if (type!=='point') {
      control(tr('方位角','Azimuth')+degrees,'azimuthDeg',0,360,1);
      control((type==='sun'?tr('高度角','Elevation'):tr('俯仰角','Pitch'))+degrees,'elevationDeg',type==='sun'?0:-90,90,1);
    }
    if (type==='spot') control(tr('光束半角','Beam half-angle')+degrees,'angleDeg',...LIGHT_ANGLE_DEG,1);
    const remove = button(tr('删除光源','Remove light'),()=>{
      draft.lights = draft.lights.filter(light=>light.id!==id);
      dirty=true;renderLights();publish();
      if (!addButton.disabled) addButton.focus();
    },'v3-button v3-quiet');
    body.append(remove);
    row.open=open;
    summary.append(lightCaption,lightNote);
    row.append(summary,body);
    name.addEventListener('input',()=>{
      set('name',name.value);
      lightCaption.textContent = name.value.trim() || id;
    });
    name.addEventListener('change',publish);
    for (const [input,key,read] of [[enabled,'enabled',()=>enabled.checked],[color,'color',()=>color.value]]) {
      input.addEventListener('change',()=>{
        set(key,read());
        lightNote.textContent = describe(findLight(id));
        publish();
      });
    }
    typeInput.addEventListener('change',()=>{
      const selection = typeInput.value;
      const before = findLight(id);
      const {name,enabled,color} = before;
      const replacement = normalizeLights(draft.id,[{id,name:name.trim()||id,type:selection,enabled,color,
        intensity:Math.min(before.intensity,LIGHT_INTENSITY_MAX[selection])}])[0];
      draft.lights = draft.lights.map(light=>light.id===id ? replacement : light);
      dirty=true;renderLights();publish();
      lightRows.get(id).typeInput.focus();
    });
    return {row,type,typeInput,name,update(value){
      lightCaption.textContent=value.name.trim() || id;
      lightNote.textContent=describe(value);
      if (name.value!==value.name) name.value=value.name;
      enabled.checked=value.enabled;color.value=value.color;
      for (const {key,field,index} of controls) field.set(index===undefined?value[key]:value[key][index]);
    }};
  }

  function describe(light) {
    const type = tr(...lightTitles[light.type]);
    return light.enabled ? type : type+' · '+tr('已关闭','Off');
  }

  function renderLights(openId) {
    const desired = new Set(draft.lights.map(light=>light.id));
    for (const [id,view] of lightRows) {
      if (!desired.has(id)) {view.row.remove();lightRows.delete(id);}
    }
    draft.lights.forEach((light,index)=>{
      const previous = lightRows.get(light.id);
      const view = previous?.type===light.type ? previous
        : lightEditor(light,previous?.row.open ?? (index===0 || light.id===openId));
      if (previous && previous!==view) previous.row.remove();
      lightRows.set(light.id,view);
      if (lightList.children[index]!==view.row) lightList.insertBefore(view.row,lightList.children[index]??null);
      view.update(light);
    });
    lightEmpty.hidden=draft.lights.length!==0;
    addButton.disabled=typeSelect.disabled=draft.lights.length>=MAX_PLAYGROUND_LIGHTS;
  }

  function addLight() {
    const type = typeSelect.value;
    let suffix = 1;
    while (findLight(type+'-'+suffix)) suffix++;
    const id = type+'-'+suffix;
    const light = normalizeLights(draft.id,[{id,type,name:tr(...lightTitles[type])+' '+suffix}])[0];
    draft.lights.push(light);
    dirty=true;renderLights(id);publish();
    lightRows.get(id).name.focus();
  }

  function paint() {
    parameters.hidden=lighting.hidden=actions.hidden=!draft;
    if (!draft) return;
    renderParameters();
    renderLights();
  }

  function payload(state) {
    const {backlight,...parameters} = state.parameters;
    return {parameters,lights:normalizeLights(state.id,state.lights)};
  }

  function showError(error) {
    status.textContent = error?.message || String(error ?? '');
    status.hidden = !status.textContent;
  }

  function publish() {
    if (disposed || !draft) return;
    try {
      const value = payload(draft);
      const key = JSON.stringify(value);
      showError(null);
      if (pending?.generation===generation && key===pending.key) {queued=null;return;}
      if (!pending && key===JSON.stringify(payload(confirmed))) {dirty=false;return;}
      queued = {generation,key,value};
      if (!pending) void drain();
    } catch (error) {showError(error);}
  }

  async function drain() {
    while (queued && !disposed) {
      const entry = queued;
      queued = null;
      pending = entry;
      try {
        await onApply(entry.value);
        if (!disposed && entry.generation===generation && JSON.stringify(payload(draft))===entry.key) dirty=false;
      } catch (error) {
        if (!disposed && entry.generation===generation) showError(error);
      } finally {pending=null;}
    }
  }

  function update(config) {
    if (disposed) return;
    const reset = confirmed?.id!==config?.id || !config;
    const previous = confirmed;
    if (reset) {
      generation++;
      dirty=false;queued=null;
      showError(null);
    }
    confirmed = config ? {id:config.id,...payload(config)} : null;
    if (!dirty) {
      draft = confirmed && structuredClone(confirmed);
    } else {
      // A racing project update can change another field while a slider
      // is in use. Keep the active edits and accept untouched values.
      for (const [key,value] of Object.entries(confirmed.parameters)) {
        if (draft.parameters[key]===previous.parameters[key]) draft.parameters[key]=value;
      }
      if (JSON.stringify(draft.lights)===JSON.stringify(previous.lights)) {
        draft.lights=structuredClone(confirmed.lights);
      }
    }
    paint();
  }

  paint();
  return {update,dispose(){
    disposed=true;queued=null;
    parameters.remove();lighting.remove();actions.remove();status.remove();
    parameterInputs.clear();lightRows.clear();
  }};
}
