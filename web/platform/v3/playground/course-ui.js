import {courseScenarioGroups,courseScenarios,resolveCourseScenario} from './scenario-catalog.js';

export function mountGroundCourse({container,create,button,tr,onView,onSelect,onReset,onTrials,onError=()=>{},network}) {
  const doc=container.ownerDocument;
  const stylesheet=new URL('./course-ui.css',import.meta.url).href;
  if (![...doc.querySelectorAll('link[rel="stylesheet"]')].some(link => link.href===stylesheet)) {
    const link=doc.createElement('link');
    link.rel='stylesheet';link.href=stylesheet;
    doc.head.append(link);
  }
  const root=create('section',null,'v3-ground-course');
  const category=create('select');
  const scenario=create('select');
  category.setAttribute('aria-label',tr('项目类别','Test category'));
  scenario.setAttribute('aria-label',tr('测试项目','Vehicle test'));
  const goal=create('p',null,'v3-ground-course-goal');
  const details=create('dl',null,'v3-ground-course-details');
  const explanation=create('details',null,'v3-ground-course-explanation');
  explanation.append(create('summary',tr('条件与观察指标','Setup and measurements')));
  const zoneValue=create('dd');
  const triggerValue=create('dd');
  const metricsValue=create('dd');
  const preparation=create('p',null,'v3-muted v3-ground-course-preparation');
  const status=create('output',null,'v3-muted v3-ground-course-status');
  const actions=create('div',null,'v3-playground-commands');
  const locate=button(tr('只查看区域','View area only'),() => perform('view'),'v3-button v3-quiet');
  const activate=button(tr('设置起点与环境','Set start and conditions'),() => perform('select'),'v3-button');
  locate.title=tr('只移动旁观相机，不改变载具位置与环境。','Moves the observer camera; vehicle position and conditions stay as configured.');
  activate.title=tr('将支持场地物理的载具放到测试起点，并恢复本项测试的环境基线。','Places supported vehicles at the test start and applies the test baseline conditions.');
  const trials=button(tr('场地测试','Course tests'),()=>onTrials?.(),'v3-button v3-quiet');
  trials.hidden=!onTrials;
  let phase='',ready=false,recording=false,guided=false;
  let current=null,selectedId='straight-lane',activeId=null,busy=false,disposed=false;
  let currentNetwork=network;

  const option=(value,title) => {
    const node=create('option',title);
    node.value=value;
    return node;
  };
  const label=(title,input) => {
    const node=create('label',null,'v3-field');
    node.append(create('span',title),input);
    return node;
  };
  details.append(create('dt',tr('测试区域','Test area')),zoneValue,
    create('dt',tr('触发条件','Trigger')),triggerValue,
    create('dt',tr('观察指标','Measurements')),metricsValue);
  actions.append(locate,activate,trials);
  explanation.append(details,preparation);
  status.setAttribute('role','status');
  root.append(label(tr('项目类别','Test category'),category),label(tr('测试项目','Vehicle test'),scenario),
    goal,actions,status,explanation);
  root.hidden=true;
  container.append(root);

  function selection() {
    return resolveCourseScenario(selectedId,currentNetwork);
  }

  function fillScenarios() {
    const groups=courseScenarioGroups(currentNetwork).filter(group => !category.value || group.id===category.value);
    const available=groups.flatMap(group => group.scenarios);
    if (!available.length) return;
    if (!available.some(item => item.id===selectedId)) selectedId=available[0].id;
    scenario.replaceChildren(...groups.map(group => {
      const node=create('optgroup');
      node.label=tr(...group.name);
      node.append(...group.scenarios.map(item => option(item.id,tr(...item.name))));
      return node;
    }));
    scenario.value=selectedId;
    renderSelection();
  }

  function renderSelection() {
    const item=selection();
    goal.textContent=tr(...item.goal);
    zoneValue.textContent=item.zone ? tr(...item.zone.name) : tr('测试区域不可用','Test area unavailable');
    triggerValue.textContent=tr(...item.trigger);
    metricsValue.textContent=tr(...item.metrics);
    preparation.textContent=tr('测试条件需配置','Required setup')+' · '+item.preparation
      .map(value => tr(...value.name)).join(tr('、',', '));
    preparation.textContent+=' · '+tr('首次设置起点会应用本项环境。回到起点会保留环境和固件，只重置位置、速度及道路交通。测试按你填写的范围判定。',
      'The first placement applies the scenario conditions. Returning resets pose, speed and road traffic while keeping firmware and environment. Only user-defined limits are graded.');
    const active=activeId===selectedId;
    if(item.id==='circle-lap')preparation.textContent=tr(
      '选择「跑一圈」可用 Stackoma V6 双主控固件测试。车辆放大 10 倍，半径 5.5 m。依次通过三个检查点，径向偏差不超过 1.15 m，70 秒内过线，在起点 0.8 m 内停稳。',
      'Run one lap uses the Stackoma V6 firmware at 10× scale on a 5.5 m radius. Pass all three checkpoints, stay within 1.15 m of the centreline, cross in 70 s and stop within 0.8 m of the start.');
    locate.disabled=busy || !item.view;
    activate.disabled=busy || guided || !item.zone || active&&(!onReset||!ready||recording);
    trials.disabled=busy||!active;
    category.disabled=scenario.disabled=busy;
    activate.textContent=active ? phase==='running'?tr('暂停并回到起点','Pause and return'):tr('回到起点','Return to start') : tr('设置起点与环境','Set start and conditions');
    activate.title=active?tr('保留固件、仿真时间、电量与环境，恢复载具起点。','Keep firmware, time, battery and conditions while repositioning the vehicle.')
      :tr('设置起点并恢复本项环境基线','Set the start and restore scenario conditions');
    status.dataset.scenarioState=active?'configured':'preview';
    status.textContent=busy
      ? tr('正在更新场景…','Updating the scene…')
      : item.zone ? active
        ? guided&&!recording?tr('正在准备绕圈，点击「取消」可结束。','Preparing the lap. Select Cancel to stop.')
          :guided?tr('正在记录轨迹，点击「停车」可中止绕圈。','Recording the lap. Use Stop to interrupt it.')
          :recording?tr('正在记录。请在场地测试中结束记录后再回到起点。','Finish recording in Course tests before returning.')
          :!ready?tr('已保存起点，等待支持该场地的载具提供物理读数。','Start saved. Waiting for compatible vehicle physics.')
          :phase==='running'?tr('仿真运行中，可以开始记录数据。','Simulation running. Ready to record.')
          :phase==='paused'?tr('已暂停。继续运行或回到起点复测。','Paused. Resume or return to the start for a new trial.')
          :tr('起点已就绪。可先开始记录，再启动仿真。','Start ready. Record, then run the simulation.')
        : tr('尚未设置此起点。只查看区域不会移动车辆；设置起点后再运行。','This start is not configured. Viewing the area does not move the vehicle; set the start before running.')
      : tr('此场地缺少对应的道路区域。','The required road area is missing from this course.');
  }

  async function perform(kind) {
    if (disposed || busy || !current) return;
    const item=selection();
    busy=true;
    renderSelection();
    try {
      if (kind==='view') await onView(item.view,item);
      else if(item.id===activeId&&onReset)await onReset();
      else await onSelect(item);
    } catch (error) {
      if (disposed) return;
      status.textContent=error?.message ?? String(error);
      onError(error);
      return;
    } finally {
      busy=false;
      if (!disposed) {
        category.disabled=scenario.disabled=false;
        locate.disabled=!item.view;
        activate.disabled=guided || !item.zone || activeId===selectedId&&(!onReset||!ready||recording);
        trials.disabled=activeId!==selectedId;
      }
    }
    if (!disposed) renderSelection();
  }

  category.addEventListener('change',fillScenarios);
  scenario.addEventListener('change',() => {
    selectedId=scenario.value;
    renderSelection();
  });
  function fillCategories() {
    category.replaceChildren(option('',tr('全部项目','All tests')),...courseScenarioGroups(currentNetwork)
      .map(group=>option(group.id,tr(...group.name))));
  }
  fillCategories();fillScenarios();
  return {
    runtime(nextPhase,nextReady,nextRecording,nextGuided=false){
      if(phase===nextPhase&&ready===nextReady&&recording===nextRecording&&guided===nextGuided)return;
      guided=nextGuided;
      phase=nextPhase;ready=nextReady;recording=nextRecording;
      if(!disposed&&!root.hidden&&!busy)renderSelection();
    },
    update(config,nextNetwork=currentNetwork) {
      if (disposed) return;
      const changed=currentNetwork?.id!==nextNetwork?.id;
      current=config;
      currentNetwork=nextNetwork;
      root.hidden=!config||!courseScenarios(currentNetwork).length;
      if (root.hidden) return;
      if (changed) {selectedId='';activeId=null;fillCategories();}
      const nextId=config?.scenarioId;
      if (nextId && nextId!==activeId) {
        const item=resolveCourseScenario(nextId,currentNetwork);
        selectedId=nextId;
        category.value=item.category;
      }
      activeId=nextId ?? null;
      fillScenarios();
    },
    select(id) {
      const item=resolveCourseScenario(id,currentNetwork);
      selectedId=id;
      category.value=item.category;
      fillScenarios();
      return item;
    },
    getSelection:selection,
    dispose() {disposed=true;root.remove();},
  };
}
