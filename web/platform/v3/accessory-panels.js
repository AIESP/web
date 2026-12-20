import {hasPowerEnvironment} from '../power-environment.js';
import {peripheralRoute,tracePeripheral} from './system/peripheral-context.js';

// app.js owns one live set of controls, always for the project's primary scene.
// Other controllers and system peripherals have their own inspection paths.
export function mountAccessoryPanels({list,properties,text,button,tr,openProperties,openWiring,openAccessories,inspect}) {
  const environment=list.parentElement;
  list.querySelector(':scope > .empty-list')?.remove();
  const scope=text('div','v3-control-scope'),entry=text('div','v3-control-scope');
  const open=button(tr('打开对象属性','Open properties'));
  const browse=button(tr('浏览配件','Browse accessories')),wiring=button(tr('查看接线','View wiring'));
  open.addEventListener('click',openProperties);
  browse.addEventListener('click',openAccessories);
  wiring.addEventListener('click',openWiring);
  const system=text('div','v3-control-scope v3-selected-peripheral'),label=text('strong'),route=text('p');
  const mechanics=button(tr('查看机械结构','Inspect mechanics'));
  let projectId,systems=new Map(),selected;
  mechanics.addEventListener('click',()=>{if(selected)inspect(selected);});
  system.hidden=true;
  system.append(label,route,text('p','',tr('在「机械结构」中核对外设连接。外设上报数据后，点「查看信号」查看采样。',
    'Check the connections in Mechanics. Once the peripheral reports data, choose View signals to see samples.')),mechanics);
  const owner=text('strong'),summary=text('p'),availability=text('p'),guide=text('p');
  guide.textContent=tr('机电系统的供电和外设在「机械结构」中查看。','Inspect system power and peripherals in Mechanics.');
  scope.append(owner,summary,guide,browse,wiring);
  properties.append(system,scope,list);
  entry.append(availability,open);
  environment.append(entry);

  function select(controllerId,instanceId) {
    const trace=tracePeripheral(systems.get(controllerId),instanceId);
    selected=trace?{controllerId,instanceId}:null;
    system.hidden=!trace;
    guide.hidden=!!trace||!systems.size;
    label.textContent=trace?[tr('系统外设','System peripheral'),trace.kind,instanceId].join(' · '):'';
    route.textContent=trace?[controllerId,peripheralRoute(trace)].join(' · '):'';
  }
  function update({id,scene,product,targets}) {
    if(id!==projectId)selected=null;
    projectId=id;
    systems=new Map(targets.filter(target=>target.system?.electronics).map(target=>[target.id,target.system]));
    select(selected?.controllerId,selected?.instanceId);
    const count=scene.accessories.length,power=hasPowerEnvironment(product);
    const pending=scene.assembly&&scene.assembly.revision!==scene.assembly.appliedRevision;
    const powerText=power?tr('可调节虚拟电源。','Virtual power controls are available.'):
      tr('此主控暂不支持调节虚拟电源。','Virtual power controls are unavailable for this controller.');
    const ports=count?tr(`可查看 ${count} 个端口配件的接线与参数。`,`Wiring and settings are available for ${count} port ${count===1?'accessory':'accessories'}.`):
      tr('尚无已应用的端口配件。','No port accessories have been applied.');
    const draft=pending?tr('接线草稿尚未应用。','Wiring changes are pending.'):'';
    owner.textContent=[tr('项目主控','Primary controller'),product?.name??scene.productId].join(' · ');
    summary.textContent=[powerText,ports,draft].filter(Boolean).join(tr('',' '));
    availability.textContent=owner.textContent+' · '+summary.textContent;
    browse.hidden=!!pending||!!count;
    wiring.hidden=!pending;
  }
  return {update,select,get selected(){return selected;}};
}
