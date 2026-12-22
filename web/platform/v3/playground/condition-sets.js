import {normalizePlayground,playgroundPreset,PLAYGROUND_FIELDS,plannedPlayground,conditionSetNames} from './presets.js';
import {LIGHT_TYPES,MAX_PLAYGROUND_LIGHTS} from './lighting.js';
import {courseScenarios} from './scenario-catalog.js';

const format='aiesp-playground-conditions',schemaVersion=1,maxBytes=16*1024;
const names={sun:['太阳','Sun'],point:['点光源','Point light'],spot:['聚光灯','Spotlight']};
const lightKeys={
  sun:['azimuthDeg','elevationDeg'],point:['positionM','rangeM'],
  spot:['positionM','rangeM','azimuthDeg','elevationDeg','angleDeg'],
};
const keysFor=type=>['type','enabled','color','intensity',...lightKeys[type]];
const pick=(source,keys)=>Object.fromEntries(keys.map(key=>[key,source[key]]));
const exact=(value,keys)=>value && typeof value==='object' && !Array.isArray(value) &&
  Object.keys(value).length===keys.length && keys.every(key=>Object.hasOwn(value,key));

// Do not include project data, sensor mounts or arbitrary strings such as
// user-defined light names and IDs. The source scenario is descriptive only.
function snapshot({id,scenarioId,parameters,lights}) {
  return {format,schemaVersion,playgroundId:id,scenarioId,
    parameters:pick(parameters,Object.keys(playgroundPreset(id).defaults)),
    lights:lights.map(light=>pick(light,keysFor(light.type)))};
}

function decode(text,config,tr) {
  const value=JSON.parse(text);
  if(!exact(value,['format','schemaVersion','playgroundId','scenarioId','parameters','lights'])||
      value.format!==format||value.schemaVersion!==schemaVersion)throw new TypeError();
  const {playgroundId:id,scenarioId,parameters,lights}=value;
  if(id!==config.id)throw new RangeError();
  if(!exact(parameters,Object.keys(playgroundPreset(id).defaults))||
      !Array.isArray(lights)||lights.length>MAX_PLAYGROUND_LIGHTS)throw new TypeError();
  const ids=new Set(config.lights.map(light=>light.id));
  const entries=lights.map((light,index)=>{
    const type=light?.type;
    if(!LIGHT_TYPES.includes(type)||!exact(light,keysFor(type)))throw new TypeError();
    const current=config.lights[index];
    if(current?.type===type)return {...light,id:current.id,name:current.name};
    let n=1;
    while(ids.has(type+'-'+n))n++;
    const id=type+'-'+n;
    ids.add(id);
    return {...light,id,name:tr(...names[type])+' '+n};
  });
  // Project normalization enforces per-venue numeric ranges, canonical
  // colours, light geometry and membership of the source scenario.
  return normalizePlayground({id,scenarioId,parameters,lights:entries});
}

export function mountConditionSets({container,create,button,tr,read,apply,onError}) {
  const doc=container.ownerDocument;
  const stylesheet=new URL('./condition-sets.css',import.meta.url).href;
  if(![...doc.querySelectorAll('link[rel="stylesheet"]')].some(link=>link.href===stylesheet)){
    const link=doc.createElement('link');link.rel='stylesheet';link.href=stylesheet;doc.head.append(link);
  }
  const root=create('section',null,'v3-condition-sets');
  const heading=tr('试验条件','Test conditions');
  root.setAttribute('aria-label',heading);
  const list=create('div',null,'v3-condition-choices');
  const files=create('div',null,'v3-condition-actions');
  const input=create('input');
  input.type='file';input.accept='.json,application/json';input.hidden=true;
  const status=create('output',null,'v3-condition-message');
  status.setAttribute('role','status');
  const preview=create('div',null,'v3-condition-preview');
  preview.hidden=true;
  const title=create('strong'),note=create('p'),diff=create('dl'),actions=create('div',null,'v3-condition-actions');
  diff.tabIndex=0;
  diff.setAttribute('aria-label',tr('当前值与预览值','Current and proposed values'));
  const action=(id,label,callback,cls='v3-button v3-quiet')=>{
    const control=button(tr(...label),callback,cls);
    control.dataset.conditionAction=id;
    return control;
  };
  const save=action('export',['下载当前条件','Download JSON'],download);
  const load=action('import',['导入条件','Import JSON'],()=>input.click());
  const confirm=action('apply',['确认应用','Apply changes'],commit,'v3-button v3-primary');
  const cancel=action('cancel',['取消','Cancel'],()=>{clear();status.textContent='';});
  files.append(save,load,input);
  actions.append(confirm,cancel);
  preview.append(title,note,diff,actions);
  root.append(create('strong',heading),list,files,create('p',tr(
    '同类场地可复用环境和光源。JSON 不含光源名称。仿真结果可能不同。',
    'Reuse environment and lights on the same playground type. JSON omits light names. Results may vary.'),'v3-muted'),status,preview);
  container.append(root);

  let disposed=false,busy=false,venue,project,locked,entry=null,picker=null;
  const signature=state=>JSON.stringify([state.projectId,state.config]);
  function protect({recording,guided,phase}) {
    if(recording||guided)return tr('请先结束记录或路线测试。','Finish the recording or driving test first.');
    if(phase==='running')return tr('请先暂停仿真。','Pause the simulation first.');
    if(phase==='loading'||phase==='disposed')return tr('请等待载具就绪。','Wait for the vehicle to be ready.');
    return '';
  }
  function clear(){
    entry=null;
    preview.hidden=true;
    confirm.disabled=true;
  }
  function update(){
    if(disposed)return;
    const state=read(),id=state.config?.id??null,reason=busy?tr('正在应用…','Applying…'):protect(state);
    const changed=project!==state.projectId||venue!==id;
    const stale=entry&&(reason||entry.key!==signature(state));
    if(!changed&&!stale&&locked===reason)return;
    if(venue!==id){
      venue=id;
      root.hidden=!id;
      list.replaceChildren(...conditionSetNames(id).map(({id:key,name:label})=>{
        const control=button(tr(...label),()=>{
          const active=begin();
          if(active&&active.config.id===id)show(active,plannedPlayground(active.config,{id,conditionSet:key}),tr(...label));
        },'v3-button');
        control.dataset.conditionSet=key;
        return control;
      }));
    }
    project=state.projectId;
    locked=reason;
    if(stale||changed)clear();
    save.disabled=busy||!id;
    load.disabled=input.disabled=busy||!id||!!reason;
    for(const control of list.children)control.disabled=load.disabled;
    status.textContent=reason||(stale?tr('项目或条件已变，请重新预览。','Project or conditions changed. Preview again.'):'');
  }
  function begin(){
    if(disposed||busy)return null;
    update();
    if(locked||!venue)return null;
    clear();
    status.textContent='';
    const state=read();
    entry={key:signature(state),config:state.config,projectId:state.projectId};
    return entry;
  }
  function current(active){
    update();
    return !disposed&&!busy&&!!active&&entry===active;
  }
  function describe(light) {
    if(!light)return tr('无','None');
    const parts=[tr(...names[light.type]),light.enabled?tr('开','On'):tr('关','Off'),light.color,
      tr('光强 ','Intensity ')+light.intensity+(light.type==='sun'?'':' cd')];
    if(light.type!=='sun')parts.push('XYZ ('+light.positionM.join(', ')+') m',tr('范围 ','Range ')+light.rangeM+' m');
    if(light.type!=='point')parts.push(tr('方位 ','Azimuth ')+light.azimuthDeg+'°',tr('仰角 ','Elevation ')+light.elevationDeg+'°');
    if(light.type==='spot')parts.push(tr('半角 ','Half-angle ')+light.angleDeg+'°');
    return parts.join(' · ');
  }
  function show(active,next,label,imported=false){
    if(!current(active))return;
    const before=active.config;
    title.textContent=label+' · '+tr('变更预览','Preview changes');
    const notes=[];
    if(imported){
      const source=courseScenarios(playgroundPreset(next.id)).find(item=>item.id===next.scenarioId);
      if(source){
        const name=tr(...source.name);
        notes.push(tr('文件来自「'+name+'」。','Source test · '+name+'. '));
      }
      if(before.lights.length!==next.lights.length)notes.push(next.lights.length?
        tr('光源将替换为文件中的 '+next.lights.length+' 个。','The file replaces the light list with '+next.lights.length+' lights. '):
        tr('文件中没有光源，应用后将移除全部光源。','Applying this file removes all lights. '));
    }
    notes.push(tr('保留当前测试、机位和倍率。','Keeps the current test, cameras and scale. '));
    if(next.id==='water')notes.push(tr('建议用机载相机对比水下能见度。','Compare underwater visibility with a mounted camera.'));
    note.textContent=notes.join('');
    diff.replaceChildren();
    const row=(name,a,b,cls)=>diff.append(create('dt',name,cls),create('dd',a+' → '+b,cls));
    for(const [key,value] of Object.entries(next.parameters)){
      if(before.parameters[key]!==value)row(tr(...PLAYGROUND_FIELDS[key].title),before.parameters[key],value);
    }
    for(let i=0;i<Math.max(before.lights.length,next.lights.length);i++){
      const a=before.lights[i],b=next.lights[i];
      if(JSON.stringify(a)===JSON.stringify(b))continue;
      const label=tr('光源 ','Light ')+(i+1);
      if(a&&b&&JSON.stringify({...a,enabled:b.enabled})===JSON.stringify(b)){
        row(label+' · '+tr(...names[b.type]),a.enabled?tr('开','On'):tr('关','Off'),b.enabled?tr('开','On'):tr('关','Off'));
      }else row(label,describe(a),describe(b),'v3-condition-lamp');
    }
    active.changes={parameters:next.parameters,lights:next.lights};
    confirm.disabled=diff.children.length===0;
    status.textContent=confirm.disabled?tr('与当前条件相同。','Conditions already match.'):tr('请核对以下变化。','Review the changes below.');
    preview.hidden=false;
  }
  async function commit(){
    const active=entry;
    if(!current(active)||!active.changes||confirm.disabled)return;
    const expected=signature({projectId:active.projectId,config:{...active.config,...active.changes}});
    clear();
    busy=true;update();
    let success=false;
    try{
      await apply(active.changes);
      success=true;
    }catch(error){
      if(!disposed&&signature(read())===active.key)onError?.(error);
    }finally{
      busy=false;update();
      if(!disposed&&!locked&&signature(read())===(success?expected:active.key)){
        status.textContent=success?tr('已应用试验条件。','Test conditions applied.'):tr('无法应用试验条件。','Could not apply test conditions.');
      }
    }
  }
  function download(){
    if(disposed||busy)return;
    const {config}=read();
    if(!config)return;
    const file=new Blob([JSON.stringify(snapshot(config),null,2)+'\n'],{type:'application/json'});
    const link=create('a');
    link.href=URL.createObjectURL(file);
    link.download='aiesp-'+config.id+'-conditions-v1.json';
    try{link.click();}
    finally{setTimeout(()=>URL.revokeObjectURL(link.href),1000);}
  }
  input.addEventListener('click',()=>{picker=begin();});
  input.addEventListener('cancel',()=>{if(entry===picker)clear();picker=null;});
  input.addEventListener('change',async()=>{
    const file=input.files?.[0],active=picker??begin();
    input.value='';picker=null;
    if(!file||!current(active))return;
    if(!Number.isSafeInteger(file.size)||file.size<=0||file.size>maxBytes){
      clear();
      status.textContent=tr('请选择非空且不超过 16 KiB 的 JSON 文件。','Choose a nonempty JSON file up to 16 KiB.');
      return;
    }
    try{
      status.textContent=tr('正在读取条件…','Reading conditions…');
      const bytes=await file.arrayBuffer();
      if(!current(active))return;
      if(bytes.byteLength>maxBytes)throw new TypeError();
      const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
      show(active,decode(text,active.config,tr),tr('导入条件','Imported conditions'),true);
    }catch(error){
      if(!current(active))return;
      clear();
      status.textContent=error instanceof RangeError?
        tr('请选择同类场地的条件文件。','Choose a file for this playground type.'):
        tr('条件文件无效，请检查 JSON 版本、字段和数值范围。','Invalid conditions. Check JSON version, fields and value ranges.');
    }
  });
  update();
  return {update,dispose(){disposed=true;entry=picker=null;root.remove();}};
}
