import {courseScenarioGroups,courseScenarios,resolveCourseScenario} from './scenario-catalog.js';

export function mountGroundCourse({container,create,button,tr,onView,onSelect,onError=()=>{},network}) {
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
  actions.append(locate,activate);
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
    preparation.textContent+=' · '+tr('设置起点会恢复场地基线并应用本项环境；之后仍可调整。场景不会自动评定测试是否通过。',
      'Setting the start restores baseline conditions and applies this test’s environment. You can adjust it afterwards. This scene does not automatically assess pass or fail.');
    const active=activeId===selectedId;
    locate.disabled=busy || !item.view;
    activate.disabled=busy || !item.zone || active;
    category.disabled=scenario.disabled=busy;
    activate.textContent=active ? tr('起点已设置','Start configured') : tr('设置起点与环境','Set start and conditions');
    status.dataset.scenarioState=active?'configured':'preview';
    status.textContent=busy
      ? tr('正在更新场景…','Updating the scene…')
      : item.zone ? active
        ? tr('起点与环境已配置。点击上方「启动」，在传感器或机械结构中查看运行数据。','Start and conditions configured. Use Start above, then inspect Sensors or Mechanics for runtime readings.')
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
        activate.disabled=!item.zone || activeId===selectedId;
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
