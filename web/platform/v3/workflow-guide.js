import {firmwareEntry} from './firmware/source-navigation.js';
import {peripheralRoute,tracePeripheral} from './system/peripheral-context.js';
import {playgroundPreset} from './playground/presets.js';
import {courseScenarios} from './playground/scenario-catalog.js';

// Resolve the guide from the active project. The picker never guesses the
// drivetrain from a controller name or the suffix of a mechanical part.
export function guideTargets(project){
  return project.listTargets().map(({id})=>{
    const target=project.controller.getTarget(id),context=project.getControllerContext(id);
    const electronics=target.system?.electronics,drives=[];
    for(const {instanceId} of [...(electronics?.devices??[]),...(electronics?.rs485??[])]){
      const trace=tracePeripheral(target.system,instanceId);
      for(const link of trace?.links??[]){
        if(!link.jointId||link.type!=='actuator')continue;
        const channel=link.channels.map(c=>'CH'+c).join('/');
        drives.push({instanceId,jointId:link.jointId,label:[instanceId,channel||peripheralRoute(trace),link.jointId].join(' → ')});
      }
    }
    return {id,name:context.name,role:context.roleLabel,path:firmwareEntry(target),drives};
  });
}

// The project is the source of truth. A camera preview or a previous visit
// to this dialog does not apply a starting point or complete a trial.
export function guideVenue(config,tr){
  const preset=playgroundPreset(config?.id);
  if(!preset)return null;
  const scenario=courseScenarios(preset).find(item=>item.id===config.scenarioId);
  const name=tr(...preset.name);
  return scenario?name+' · '+tr('已设起点','Applied start')+' · '+tr(...scenario.name)
    :name+' · '+tr('尚未设置起点','No start selected');
}

export function openWorkflowGuide({project,document,text,button,tr,onNavigate}){
  const {projectId,name,workspace}=project.controller.get();
  const targets=guideTargets(project),current=project.getControllerContext().id;
  const dialog=text('dialog','v3-dialog v3-workflow-guide');
  const heading=text('header'),title=text('h2','',tr('操作指南','Workbench guide'));
  title.id='v3-guide-title';
  dialog.setAttribute('aria-labelledby',title.id);
  const close=button('×','v3-button');
  close.setAttribute('aria-label',tr('关闭操作指南','Close guide'));
  close.addEventListener('click',()=>dialog.close());
  heading.append(title,close);
  dialog.append(heading,text('p','v3-guide-project',name||tr('未命名项目','Untitled project')));
  function section(label,description){
    const part=text('section');
    part.append(text('h3','',label),text('p','',description));
    dialog.append(part);
    return part;
  }
  function action(label,operation){
    const entry=button(label,'v3-button');
    entry.addEventListener('click',()=>{
      dialog.close();
      onNavigate({...operation(),projectId});
    });
    return entry;
  }
  const code=section(tr('修改固件','Edit firmware'),tr(
    '选择主控，打开对应的源码。编译出错时，在「构建输出」中点行号回到源码。',
    'Open a controller’s entry file. After building, select an error in Build output to jump back to the source.'));
  for(const target of targets){
    const entry=action('',()=>({step:'source',controllerId:target.id,path:target.path}));
    entry.classList.add('v3-guide-target');
    entry.dataset.target=target.id;
    const role=[target.name,target.role].filter(Boolean).join(' · ');
    entry.append(text('strong','',role),text('code','',target.path||tr('从文件栏新建源码','Create source in Files')));
    if(target.id===current)entry.setAttribute('aria-current','true');
    code.append(entry);
  }
  const drives=targets.flatMap(target=>target.drives.map(drive=>({...drive,controllerId:target.id,name:target.name})));
  const wiring=section(tr('看懂整机结构','Understand the assembly'),drives.length?tr(
    '从总线查到供电，或选择关节查看驱动。点「定位部件」可以找到它在模型中的位置。',
    'Check the buses and power rails. Pick a joint to inspect its driver and locate the linked model parts.'):tr(
    '在连接图中核对总线和电源。进入模型查看机械部件、安装关系和几何尺寸。',
    'Check the buses and supplies in Connections. Open Models to inspect parts, mounts and dimensions.'));
  const line=text('div','v3-guide-actions');
  line.append(action(tr('系统连接图','Connections'),()=>({step:'connections'})),
    action(tr('模型部件','Model parts'),()=>({step:'models'})));
  wiring.append(line);
  if(drives.length){
    const row=text('div','v3-guide-actions'),select=text('select');
    select.setAttribute('aria-label',tr('选择要查看的驱动与关节','Choose a drive and joint'));
    for(const [index,drive] of drives.entries()){
      const option=text('option','',drive.name+' · '+drive.label);
      option.value=String(index);select.append(option);
    }
    select.selectedIndex=Math.max(0,drives.findIndex(drive=>drive.controllerId===current));
    row.append(select,action(tr('查看驱动与供电','Inspect drive and power'),()=>({step:'drive',...drives[select.selectedIndex]})));
    wiring.append(row);
  }
  const venue=guideVenue(workspace?.playground,tr);
  const trial=section(tr('做一次场地测试','Run a field trial'),tr(
    '选好场地和测试项目，先记录一次静止状态。回到起点后再记录行驶，停车后对比两次位移。计时结束只会停止记录。',
    'Select a course and record a stationary baseline. Reset the start, drive, stop and compare displacement. A timer only ends recording.'));
  const controls=text('div','v3-guide-actions');
  controls.append(action(venue?tr('打开当前场景','Open current scene'):tr('选择测试场地','Choose a venue'),()=>({step:'scene'})));
  if(venue){
    trial.append(text('p','v3-guide-project',venue));
    controls.append(action(tr('场地测试','Field trials'),()=>({step:'trials'})),
      action(tr('照片与视频','Photos and video'),()=>({step:'camera'})),
      action(tr('环境与光照','Environment and lighting'),()=>({step:'environment'})));
    trial.append(text('p','',tr('保存项目会保留起点、环境和自定义机位。测试记录请在刷新前下载 CSV 或 JSON。',
      'Saving the project keeps the start, conditions and custom cameras. Download trial results as CSV or JSON before reloading.')));
  }
  trial.append(controls);
  const more=section(tr('搭建自己的设备','Build your own device'),tr(
    '点页头的项目名，选「另存为副本」保留原项目。也可以新建「舵机与车轮」，从单主控练习接线、串口指令和角度反馈。',
    'Open the project menu and save a copy to preserve the original. Or create Servo and wheel to explore wiring, serial commands and angle feedback with one controller.'));
  const link=text('a','',tr('查看完整操作示例 ↗','Read the full walkthrough (Chinese) ↗'));
  link.href='https://github.com/AIESP/web/blob/main/docs/platform/engineering-workflows-20261212.md';
  link.target='_blank';link.rel='noopener noreferrer';more.append(link);
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}
