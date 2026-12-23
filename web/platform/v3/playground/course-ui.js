import {roadTitles,roadObjectives} from '../examples/stackoma-v6/road-titles.js';
import {courseScenarioGroups,courseScenarios,resolveCourseScenario} from './scenario-catalog.js';
import {PLAYGROUND_FIELDS,plannedPlayground} from './presets.js';
import {openCourseBrowser} from './course-browser.js';

// Use the configuration tool's own defaults. Selecting a card never writes them.
export function plannedCourseChanges(current,scenarioId,tr){
  if(!current||scenarioId===current.scenarioId)return [];
  const next=plannedPlayground(current,{id:current.id,scenarioId});
  const result=[];
  for(const [key,value] of Object.entries(next.parameters)){
    if(value!==current.parameters[key]){
      result.push(tr(...PLAYGROUND_FIELDS[key].title)+' '+current.parameters[key]+' → '+value);
    }
  }
  const sun=next.lights.find((light,index)=>light.type==='sun'&&current.lights[index]?.enabled!==light.enabled);
  if(sun)result.push(sun.enabled?tr('开启太阳光','Sun on'):tr('关闭太阳光','Sun off'));
  return result;
}

export function mountGroundCourse({container,create,button,tr,onView,onSelect,onReset,onTrials,onChange,onPickTest,onError=()=>{},network}) {
  const doc=container.ownerDocument;
  for(const file of ['course-ui.css','course-browser.css']){
    const stylesheet=new URL(file,import.meta.url).href;
    if(![...doc.querySelectorAll('link[rel="stylesheet"]')].some(link=>link.href===stylesheet)){
      const link=doc.createElement('link');link.rel='stylesheet';link.href=stylesheet;doc.head.append(link);
    }
  }
  const root=create('section',null,'v3-ground-course');
  const browse=button('',openBrowser,'v3-button v3-browse-course');
  browse.setAttribute('aria-haspopup','dialog');
  const category=create('select'),scenario=create('select');
  category.setAttribute('aria-label',tr('项目类别','Test category'));
  scenario.setAttribute('aria-label',tr('测试项目','Vehicle test'));
  const goal=create('p',null,'v3-ground-course-goal');
  const details=create('dl',null,'v3-ground-course-details');
  const explanation=create('details',null,'v3-ground-course-explanation');
  explanation.append(create('summary',tr('条件与观察指标','Setup and measurements')));
  const zoneValue=create('dd'),triggerValue=create('dd'),metricsValue=create('dd');
  const preparation=create('p',null,'v3-muted v3-ground-course-preparation');
  const guidedTest=button('',()=>{
    if(guidedTest.hidden||guidedTest.disabled)return;
    if(!onPickTest?.(selected.id))status.textContent=tr(
      '请先查看当前路测结果或结束驾驶，再选择单项。旧固件可用新版示例新建项目。',
      'Review the current report or end the drive first. For older firmware, start a new example.');
  },'v3-button v3-pick-guided');
  guidedTest.title=tr('在驾驶栏选中此项，点「跑单项」才会发车。','Select this test in the driving bar. Use Run test to drive.');
  let showPicker=false;
  const status=create('output',null,'v3-muted v3-ground-course-status');
  const difference=create('div',null,'v3-course-difference');
  const changes=create('details'),keepLabel=create('label'),keep=create('input');
  keep.type='checkbox';
  keepLabel.append(keep,create('span',tr('保留当前环境与光源','Keep current conditions and lights')));
  difference.append(changes,keepLabel);
  const actions=create('div',null,'v3-course-actions');
  const locate=button(tr('只查看区域','View area only'),()=>perform('view'),'v3-button v3-quiet');
  const activate=button('',()=>perform('select'),'v3-button v3-primary');
  locate.title=tr('重新定位旁观相机，保留载具位置与环境。','Reframe the observer. Keep the vehicle and conditions.');
  const trials=button(tr('场地测试','Course tests'),()=>onTrials?.(),'v3-button v3-quiet');
  trials.hidden=!onTrials;
  let phase='',ready=false,recording=false,guided=false,timeline=false;
  let current=null,selectedId='',activeId=null,previewId=null,busy=false,disposed=false,projectId=null;
  let currentNetwork=network,selected=null,applied=null,browser=null,epoch=0;
  const option=(value,title)=>{
    const node=create('option',title);node.value=value;return node;
  };
  const label=(title,input)=>{
    const node=create('label',null,'v3-field');node.append(create('span',title),input);return node;
  };
  details.append(create('dt',tr('测试区域','Test area')),zoneValue,
    create('dt',tr('触发条件','Trigger')),triggerValue,
    create('dt',tr('观察指标','Measurements')),metricsValue);
  actions.append(activate,locate,trials,guidedTest);
  explanation.append(details,preparation);
  status.setAttribute('role','status');
  root.append(browse,label(tr('项目类别','Test category'),category),label(tr('测试项目','Vehicle test'),scenario),
    goal,status,difference,actions,explanation);
  root.hidden=true;
  container.append(root);

  function openBrowser(){
    if(disposed||busy||!current)return;
    browser?.close();
    browser=openCourseBrowser({doc,preset:currentNetwork,selectedId,activeId,tr,create,button,onPreview:id=>{
      select(id);return perform('view');
    }});
  }
  function fillCategories(){
    const count=courseScenarios(currentNetwork).length;
    browse.textContent=tr('地图与搜索 · '+count+' 项','Map and search · '+count+' tests');
    category.replaceChildren(option('',tr('全部项目','All tests')),...courseScenarioGroups(currentNetwork)
      .map(group=>option(group.id,tr(...group.name))));
  }
  function fillScenarios(){
    const groups=courseScenarioGroups(currentNetwork).filter(group=>!category.value||group.id===category.value);
    const available=groups.flatMap(group=>group.scenarios);
    if(!available.length)return;
    if(!available.some(item=>item.id===selectedId))selectedId=available[0].id;
    scenario.replaceChildren(...groups.map(group=>{
      const node=create('optgroup');node.label=tr(...group.name);
      node.append(...group.scenarios.map(item=>option(item.id,tr(...item.name))));
      return node;
    }));
    scenario.value=selectedId;
    describe();
  }
  function describe(){
    selected=resolveCourseScenario(selectedId,currentNetwork);
    goal.textContent=tr(...selected.goal);
    zoneValue.textContent=selected.zone?tr(...selected.zone.name):tr('测试区域不可用','Test area unavailable');
    triggerValue.textContent=tr(...selected.trigger);
    metricsValue.textContent=tr(...selected.metrics);
    preparation.textContent=tr('测试条件需配置','Required setup')+' · '+selected.preparation
      .map(value=>tr(...value.name)).join(tr('、',', '));
    preparation.textContent+=' · '+tr('启动会运行当前固件。测试按你填写的范围判定。回到起点会重置位置、速度及道路交通，保留固件、时间、电量和环境。',
      'Start runs your firmware. Only the limits you set are graded. Return resets pose, speed and road traffic, keeping firmware, time, battery and conditions.');
    if(selected.guidedRun?.series){
      preparation.textContent+=' '+tr('道路联测 · ','Road tests · ')+tr(...roadObjectives[selected.id]);
      const scale=selected.guidedRun.vehicleScale;
      preparation.textContent+=' '+tr(
        'Stackoma 道路联测按 '+scale+' 倍车身运行这段路，仿真器根据底盘位置引导双主控，逐项核验行驶和停车。',
        'Stackoma road tests use '+scale+'× scale here. The simulator guides both controllers from chassis pose and checks the drive and stop.');
    }
    if(selected.guidedRun)guidedTest.textContent=tr('选作单项 · ','Select test · ')+tr(...roadTitles[selected.id]);
    if(selected.id==='circle-lap')preparation.textContent=tr(
      '选「定圆」，点「跑单项」可用 Stackoma V6 双主控固件测试。车辆放大 10 倍，半径 5.5 m。依次通过三个检查点，径向偏差不超过 1.15 m，70 秒内过线，在起点 0.8 m 内停稳。',
      'Choose Circle and Run test. This uses the Stackoma V6 firmware at 10× scale on a 5.5 m radius. Pass all three checkpoints, stay within 1.15 m of the centreline, cross in 70 s and stop within 0.8 m of the start.');
    if(selected.id==='hairpin-turn')preparation.textContent=tr(
      '用 Stackoma V6 选「平地发卡弯」，点「跑单项」。仿真器根据底盘位置引导双主控固件，车辆放大 10 倍。平地右转 180°，依次经过进弯、弯心和出弯，110 秒内过线。底盘中心横向偏差不超过 0.75 m，停车距终点不超过 1 m，过线后朝向偏差不超过 12°。',
      'Select Flat hairpin and Run test for Stackoma V6 at 10×. The simulator uses chassis pose to guide the two firmwares around a flat 180° right turn. Cross entry, apex, exit and finish within 110 s. Keep the chassis centre within 0.75 m of the path. Stop within 1 m of the finish and stay within 12° of the exit heading after crossing.');
    const delta=plannedCourseChanges(current,selectedId,tr);
    difference.hidden=!delta.length;
    changes.replaceChildren(create('summary',tr('将调整 '+delta.length+' 项条件',delta.length+' changes to review')),
      ...delta.map(label=>create('p',label)));
    keep.checked=false;
    refresh();
  }
  function select(id){
    const item=resolveCourseScenario(id,currentNetwork);
    if(selectedId!==id){
      selectedId=id;
      category.value=item.category;
      fillScenarios();
    }
    return selected;
  }
  function nextStep(active){
    if(busy)return tr('正在更新场景…','Updating the scene…');
    if(!selected.zone)return tr('此场地缺少对应的区域。','This area is missing.');
    const start=applied?tr('起点仍在「','Start remains at “')+tr(...applied.name)+tr('」。','”.'):tr('尚未设置起点。','No start set.');
    const view=previewId===selectedId?tr('仅预览。','Preview only. '):tr('选项目可预览。','Select a test to preview. ');
    if(timeline)return tr('请先在事件时间轴停止记录。','Stop recording in the Timeline first.');
    if(guided)return typeof guided==='string'
      ?tr('要中止测试，点画面下方的「'+guided+'」。','Select “'+guided+'” below the view to end the test.')
      :tr('路测中，可从画面下方的驾驶栏中止。','Use the driving bar below the view to end the test.');
    if(recording)return (active?'':start+' ')+tr('请在场地测试中结束记录再调整起点。','Finish recording in Course tests before changing the start.');
    if(!active)return view+start+(phase==='running'?tr('请先暂停再更换起点。',' Pause to change start.'):'');
    if(!ready)return tr('已保存起点。等待兼容载具的物理读数。','Start saved. Waiting for compatible vehicle physics.');
    if(phase==='running')return tr('运行中。跟随载具观察，在「场地测试」记录数据。','Running. Follow the vehicle and record in Course tests.');
    if(phase==='paused')return tr('已暂停。可继续运行或回到起点复测。','Paused. Resume or return for another trial.');
    return tr('起点就绪。点顶部「启动」运行固件，再跟随载具观察。','Start set. Run the firmware above, then follow the vehicle.');
  }

  function refresh(){
    if(disposed||!selected||!current)return;
    const active=activeId===selectedId;
    locate.disabled=busy||!selected.view;
    activate.disabled=busy||guided||recording||timeline||!selected.zone||
      (active?!onReset||!ready:phase==='running'||phase==='loading');
    guidedTest.hidden=!showPicker||!selected.guidedRun;
    guidedTest.disabled=busy||guided||timeline||recording;
    trials.disabled=busy||(!active&&!recording);
    browse.disabled=category.disabled=scenario.disabled=keep.disabled=busy;
    activate.textContent=active?phase==='running'?tr('暂停并回到起点','Pause and return'):tr('回到起点','Return to start')
      :keep.checked?tr('仅设置起点','Set start only'):tr('设置起点与环境','Set start and conditions');
    activate.title=active?tr('保留固件、仿真时间、电量与环境，恢复载具起点。','Keep firmware, time, battery and conditions while repositioning the vehicle.')
      :keep.checked?tr('保持当前环境与光源','Keep current conditions and lights'):tr('设置起点并恢复本项环境基线','Set the start and restore scenario conditions');
    status.dataset.scenarioState=active?'configured':'preview';
    status.textContent=nextStep(active);
    changes.hidden=keep.checked;
    onChange?.({selected,applied,previewId,busy,active});
  }
  async function perform(kind) {
    if(disposed||busy||!current||(kind==='select'&&activate.disabled))return;
    const action=epoch,item=selected;
    const overrides=keep.checked?{parameters:current.parameters,lights:current.lights}:{};
    busy=true;
    refresh();
    let failed;
    try{
      if(kind==='view')await onView(item.view,item);
      else if(item.id===activeId&&onReset)await onReset();
      else await onSelect(item,overrides);
    }catch(error){
      if(disposed||action!==epoch)return;
      failed=error;
      onError(error);
    }finally{
      if(!disposed&&action===epoch){
        busy=false;
        refresh();
        if(failed)status.textContent=failed.message??String(failed);
      }
    }
  }
  category.addEventListener('change',()=>{fillScenarios();void perform('view');});
  scenario.addEventListener('change',()=>{selectedId=scenario.value;describe();void perform('view');});
  keep.addEventListener('change',refresh);
  return {
    runtime(nextPhase,nextReady,nextRecording,nextGuided=false,nextTimeline=false){
      if(phase===nextPhase&&ready===nextReady&&recording===nextRecording&&guided===nextGuided&&timeline===nextTimeline)return;
      guided=nextGuided;phase=nextPhase;ready=nextReady;recording=nextRecording;timeline=nextTimeline;
      if(!root.hidden)refresh();
    },
    update(config,nextNetwork=network,nextProject=null){
      if(disposed)return;
      const changed=projectId!==nextProject||current?.id!==config?.id;
      const nextId=config?.scenarioId??null;
      if(changed||nextId!==activeId){
        browser?.close();browser=null;previewId=null;
        if(changed){epoch++;busy=false;}
      }
      projectId=nextProject;
      current=config;
      currentNetwork=nextNetwork;
      root.hidden=!config||!courseScenarios(currentNetwork).length;
      if(root.hidden){
        selectedId='';activeId=null;selected=applied=null;
        onChange?.(null);return;
      }
      if(changed){selectedId='';fillCategories();}
      applied=nextId?resolveCourseScenario(nextId,currentNetwork):null;
      if(applied&&(changed||nextId!==activeId)){selectedId=nextId;category.value=applied.category;}
      activeId=nextId;
      fillScenarios();
    },
    select,
    markView(id){
      if(previewId===id)return;
      previewId=id;refresh();
    },
    setTestPicker(visible){
      showPicker=visible&&!!onPickTest;
      guidedTest.hidden=!showPicker||!selected?.guidedRun;
    },
    getSelection:()=>selected,
    state:()=>({selectedId:selected?.id??null,previewId,activeId}),
    openBrowser,
    dispose(){disposed=true;browser?.close();root.remove();},
  };
}
