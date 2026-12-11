import {GROUND_SCENARIO_GROUPS,resolveGroundScenario} from './ground-scenarios.js';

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
  const goal=create('p',null,'v3-ground-course-goal');
  const details=create('dl',null,'v3-ground-course-details');
  const zoneValue=create('dd');
  const triggerValue=create('dd');
  const metricsValue=create('dd');
  const preparation=create('p',null,'v3-muted v3-ground-course-preparation');
  const status=create('output',null,'v3-muted v3-ground-course-status');
  const actions=create('div',null,'v3-playground-commands');
  const locate=button(tr('定位查看','Locate view'),() => perform('view'),'v3-button v3-quiet');
  const activate=button(tr('启用测试','Select test'),() => perform('select'),'v3-button');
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
  category.append(option('',tr('全部项目','All tests')),...GROUND_SCENARIO_GROUPS.map(group =>
    option(group.id,tr(...group.name))));
  details.append(create('dt',tr('道路区域','Road area')),zoneValue,
    create('dt',tr('触发条件','Trigger')),triggerValue,
    create('dt',tr('观察指标','Measurements')),metricsValue);
  actions.append(locate,activate);
  status.setAttribute('role','status');
  root.append(label(tr('项目类别','Test category'),category),label(tr('测试项目','Driving test'),scenario),
    goal,details,preparation,actions,status);
  root.hidden=true;
  container.append(root);

  function selection() {
    return resolveGroundScenario(selectedId,currentNetwork);
  }

  function fillScenarios() {
    const groups=GROUND_SCENARIO_GROUPS.filter(group => !category.value || group.id===category.value);
    const available=groups.flatMap(group => group.scenarios);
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
    const active=activeId===selectedId;
    locate.disabled=busy || !item.view;
    activate.disabled=busy || !item.zone || active;
    category.disabled=scenario.disabled=busy;
    activate.textContent=active ? tr('当前测试','Current test') : tr('启用测试','Select test');
    status.textContent=item.zone
      ? tr('三维测试区域已就绪，结果待运行测量。','The 3D area is ready. Run and measure to obtain results.')
      : tr('此场地缺少对应的道路区域。','The required road area is missing from this course.');
  }

  async function perform(kind) {
    if (disposed || busy || current?.id!=='ground') return;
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
  fillScenarios();
  return {
    update(config,nextNetwork=currentNetwork) {
      if (disposed) return;
      current=config;
      currentNetwork=nextNetwork;
      root.hidden=config?.id!=='ground';
      const nextId=config?.scenarioId;
      if (nextId && nextId!==activeId) {
        const item=resolveGroundScenario(nextId,currentNetwork);
        selectedId=nextId;
        category.value=item.category;
      }
      activeId=nextId ?? null;
      fillScenarios();
    },
    select(id) {
      const item=resolveGroundScenario(id,currentNetwork);
      selectedId=id;
      category.value=item.category;
      fillScenarios();
      return item;
    },
    getSelection:selection,
    dispose() {disposed=true;root.remove();},
  };
}
