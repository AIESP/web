import {UNCALIBRATED_MODEL_NOTICE} from './model-scale.js';
import {accessoryIndex} from './catalog-selection.js';
// A source-backed planning surface. No guest runtime or firmware loader is used here.
const PAGE_SIZE=25,STORAGE_KEY='esp-online-tester:accessory-plan:v1';
const collectionNames={unit:'Unit','for-stick':'For Stick','for-stack':'For Stack','for-atom':'For Atom','for-chain':'For Chain'};
const electricalNames={compatible:'条件相容',incompatible:'连接冲突',unknown:'资料待核实'};
const simulationNames={unavailable:'当前规划未接入模拟',partial:'部分路由已实现',implemented:'路径已实现'};
const supportNames={pending:'待适配',unavailable:'待适配','metadata-only':'仅资料',metadata:'仅资料','visual-only':'3D 外观','logical-input':'逻辑输入',partial:'部分模拟',verified:'已验证',implemented:'已实现',catalogued:'已收录',unknown:'待核实'};
Object.assign(supportNames,{'partial-behavior':'部分模拟 · 限已核验路径','3d-only':'3D 与资料 · 行为未实现','controller-listed':'主控已有条目','not-adapted':'待适配'});
const classificationNames={accessory:'配件',controller:'主控','controller-kit':'主控套件',kit:'套件',mechanical:'机械件',cable:'线缆',adapter:'转接件',unknown:'分类待核实'};
Object.assign(classificationNames,{'human-input':'人机输入','passive-parallel-hub':'被动并联 Hub','i2c-channel-multiplexer':'I²C 多路器','active-uart-chain-bridge':'UART Chain 桥','i2c-controlled-gpio-expander':'I²C 控制的 GPIO 扩展','active-uart-chain-node':'UART Chain 节点','sensor':'传感器','actuator':'执行器','power':'电源','peripheral':'外设','standalone-controller':'独立主控','requires-role-review':'类别待核对'});
Object.assign(classificationNames,{'active-peripheral':'有源外设','analog-input-converter':'模拟输入转换','analog-output-generator':'模拟输出','audio-input':'音频输入','audio-output':'音频输出','battery-base':'电池底座','bridge-connector':'桥接连接件','controller-module':'主控模块','credential-id-reader':'卡片与身份读取','current-voltage-power-sensor':'电流、电压与功率测量','dc-dc-power-converter':'直流电源转换','display-output':'显示输出','distance-ranging-sensor':'测距传感器','embedded-controller-camera':'含主控的摄像设备','embedded-controller-keyboard':'含主控的键盘设备','embedded-controller-network':'含主控的联网设备','environment-sensor':'环境传感器','gesture-sensor':'手势传感器','gnss-positioning-peripheral':'卫星定位外设','host-specific-fpc-video-expansion':'指定主机的 FPC 视频扩展','i2c-servo-driver':'I²C 舵机驱动','infrared-reflective-receiver':'红外反射接收','infrared-temperature-sensor':'红外测温','infrared-tx-rx':'红外收发','light-color-sensor':'光照与颜色传感器','light-led-laser-output':'灯光与激光输出','logic-to-fieldbus-transceiver':'逻辑电平与现场总线收发','magnetic-switch-sensor':'磁感应与开关传感器','mcu-remote-io-expander':'MCU 远端 I/O 扩展','mechanical-prototype':'机械与原型件','moisture-sensor-pump':'湿度与泵控制','motion-orientation-sensor':'运动与姿态传感器','motor-driver-output':'电机驱动','motor-vibration-fan-output':'振动、电机与风扇','passive-terminal-adapter':'被动端子转接','power-injection-signal-splitter':'电源注入与信号分线','power-or-mechanical':'电源或机械件','pressure-sensor':'压力传感器','programmable-power-controller':'可编程电源控制','prototype':'原型板','prototyping-board':'原型板','radio-network-peripheral':'无线与网络外设','relay-switch-output':'继电器与开关输出','return-routing-connector':'回转连接件','rtc-timekeeper':'实时时钟','secure-authentication':'安全认证外设','smart-motor-node':'智能电机节点','switched-power-current-sense':'电源开关与电流采样','uart-chain-servo-driver':'UART Chain 舵机驱动','voice-recognition-peripheral':'语音识别外设','weight-force-sensor':'称重与力传感器'});
const strings=value=>Array.isArray(value)?value.filter(item=>typeof item==='string'):typeof value==='string'?[value]:[];
export const accessoryPreviewLimitations=entry=>[...new Set([...strings(entry?.limitations),...strings(entry?.visual?.limitations)])].slice(0,7);
export function auditPreviewSelection(item,accessories,search='') {
  const ids=new Set(strings(item.catalogIds)),entries=accessories.filter(entry=>ids.has(entry.id)&&(typeof entry.visual?.modelUrl==='string'||typeof entry.visual?.previewUrl==='string'));
  const query=search.trim().toLowerCase(),requestedSku=strings(item.skus).find(sku=>sku.toLowerCase()===query),exact=entries.find(entry=>typeof entry.sku==='string'&&entry.sku.toLowerCase()===query);
  return {entries,requestedSku:requestedSku||null,selectedId:exact?.id||(requestedSku?null:entries.find(entry=>entry.visual?.modelUrl)?.id||entries[0]?.id||null)};
}
export function accessoryPreviewLinkLabel(entry) {
  const number=entry?.visual?.previewArchive?.number;
  return typeof number==='string'&&/^\d{3}$/.test(number)?`批次 ${number} 下载`:'前批模型';
}
const catalogued=item=>strings(item.catalogIds).length>0;
const supportText=item=>typeof item.support==='string'?supportNames[item.support]||item.support:item.support?.label||supportNames[item.support?.status]||(catalogued(item)?'已收录':'待适配');
export function filterAuditListings(listings,{search='',collection='',protocol='',support='',scope=''}={},findAccessories) {
  const query=search.trim().toLocaleLowerCase();
  // Keep literal storefront/notes search and all planner filters. Synonyms
  // apply to linked catalog IDs, never to an arbitrary SKU in a family.
  const ids=query&&findAccessories?new Set(findAccessories(query).map(item=>item.id)):null;
  return listings.filter(item=>(!collection||item.collection===collection||strings(item.collections).includes(collection))&&(!scope||strings(item.skuCategories).includes(scope))&&(!protocol||strings(item.protocols).includes(protocol))&&(!support||(support==='catalogued'?catalogued(item):!catalogued(item)))&&(!query||ids&&strings(item.catalogIds).some(id=>ids.has(id))||[item.title,item.id,item.handle,...strings(item.skus),...strings(item.connectors),...strings(item.protocols),...strings(item.notes)].join(' ').toLocaleLowerCase().includes(query)));
}
export function officialPairAssessment(listing,hostSku) {
  const conflicts=(listing.officialIncompatibilities||[]).filter(pair=>pair.hostSku===hostSku&&strings(listing.skus).includes(pair.layerSku));
  return {status:conflicts.length?'incompatible':'unknown',conflicts};
}
export function definitionWithAddressOption(definition,optionId,data) {
  if(optionId===undefined||optionId==='')return definition;
  if(typeof optionId!=='string'||optionId.length>100)throw Error('地址档位必须是当前配置的标识。');
  const options=definition?.addressOptions,matches=Array.isArray(options)&&options.length<=128?options.filter(item=>item.id===optionId):[],option=matches.length===1?matches[0]:null;
  if(!option)throw Error('地址档位不在当前有来源的配置中。');
  const validSources=Array.isArray(option.sourceIds)&&option.sourceIds.length>0&&option.sourceIds.every(id=>{
    const source=typeof id==='string'?data.sources?.find(source=>source.id===id):null;
    return typeof source?.url==='string'&&source.url.startsWith('https://')&&(source.status===undefined||source.status==='fetched');
  });
  const target=option.target===undefined?'device':option.target;
  if(target==='mux'){
    if(!validSources||definition.bridge?.kind!=='i2c-mux'||option.addresses!==undefined||!Number.isInteger(option.muxAddress)||option.muxAddress<0||option.muxAddress>127)throw Error('多路器地址档位的地址或来源声明无效。');
    return {...definition,bridge:{...definition.bridge,muxAddress:option.muxAddress,sourceIds:[...new Set([...(definition.bridge.sourceIds||[]),...option.sourceIds])]},addressSelection:{id:option.id,target:'mux',sourceIds:[...option.sourceIds]}};
  }
  if(target!=='device'||definition.device?.protocol!=='i2c'||option.muxAddress!==undefined)throw Error('地址档位不在当前有来源的配置中。');
  const validAddresses=Array.isArray(option.addresses)&&option.addresses.length>0&&option.addresses.length<=128&&option.addresses.every(address=>Number.isInteger(address)&&address>=0&&address<=127)&&new Set(option.addresses).size===option.addresses.length;
  if(!validAddresses||!validSources||definition.device.addressesComplete!==undefined&&typeof definition.device.addressesComplete!=='boolean')throw Error('地址档位的地址或来源声明无效。');
  if(definition.device.addressesComplete===false&&(!Array.isArray(definition.device.addresses)||definition.device.addresses.some(address=>!option.addresses.includes(address))))throw Error('地址档位不能移除已知固定占用。');
  return {...definition,device:{...definition.device,addresses:[...option.addresses],addressesComplete:true,sourceIds:[...new Set([...(definition.device.sourceIds||[]),...option.sourceIds])]},addressSelection:{id:option.id,sourceIds:[...option.sourceIds]}};
}
export function validateSavedPlan(value,data) {
  const plan=value?.plan||value;
  if(!plan||plan.schemaVersion!=='1'||plan.format!=='esp-accessory-plan'||!Array.isArray(plan.nodes)||plan.nodes.length>32||!data.hosts.some(host=>host.id===plan.hostId))throw Error('计划格式、主控或模块数量不符合当前目录。');
  const ids=new Set([plan.hostId]),validText=value=>typeof value==='string'&&value.length<=100;
  const nodes=plan.nodes.map(node=>{
    if(!node||!validText(node.id)||!/^module-[1-9][0-9]{0,5}$/.test(node.id)||ids.has(node.id)||!data.definitions.some(item=>item.id===node.definitionId))throw Error('计划含重复实例或当前目录中没有的配件。');
    ids.add(node.id);
    if(!['parentId','fromPortId','toPortId','adapterId','addressOptionId'].every(key=>node[key]===undefined||validText(node[key])))throw Error('连接字段无效。');
    definitionWithAddressOption(data.definitions.find(item=>item.id===node.definitionId),node.addressOptionId,data);
    return {id:node.id,definitionId:node.definitionId,parentId:node.parentId||'',fromPortId:node.fromPortId||'',toPortId:node.toPortId||'',adapterId:node.adapterId||'',...(node.addressOptionId?{addressOptionId:node.addressOptionId}:{})};
  });
  for(const node of nodes){
    if(node.parentId&&!ids.has(node.parentId))throw Error('计划的上游实例不存在。');
    const parent=node.parentId===plan.hostId?data.hosts.find(host=>host.id===plan.hostId):data.definitions.find(item=>item.id===nodes.find(other=>other.id===node.parentId)?.definitionId);
    const definition=data.definitions.find(item=>item.id===node.definitionId);
    if(node.fromPortId&&!parent?.ports?.some(port=>port.id===node.fromPortId&&port.direction==='out'))throw Error('上游端口不在当前目录中。');
    if(node.toPortId&&!definition.ports?.some(port=>port.id===node.toPortId&&port.direction==='in'))throw Error('模块输入端口不在当前目录中。');
    if(node.adapterId&&!data.adapters?.some(adapter=>adapter.id===node.adapterId))throw Error('转接件不在当前目录中。');
  }
  return {format:'esp-accessory-plan',schemaVersion:'1',hostId:plan.hostId,nodes};
}
export function buildConnectionGraph(plan,data) {
  const host=data.hosts.find(item=>item.id===plan.hostId);
  return {host,nodes:plan.nodes.map(node=>({id:node.id,definition:definitionWithAddressOption(data.definitions.find(item=>item.id===node.definitionId),node.addressOptionId,data)})),edges:plan.nodes.filter(node=>node.parentId&&node.fromPortId&&node.toPortId).map(node=>({id:`link-${node.id}`,from:{nodeId:node.parentId,portId:node.fromPortId},to:{nodeId:node.id,portId:node.toPortId},...(node.adapterId?{adapterId:node.adapterId}:{})})),sources:data.sources||[],adapters:data.adapters||[],simulationRoutes:data.simulationRoutes||[]};
}

export function initialAccessoryPreview(accessories,definitions,requestedId,platformUrl=import.meta.url) {
  const local=item=>{const value=item?.visual?.modelUrl;if(typeof value!=='string'||value.split('/').includes('..'))return false;try{const base=new URL('./',platformUrl),url=new URL(value,base);return url.origin===base.origin&&url.pathname.startsWith(new URL('./assets/',base).pathname);}catch{return false;}};
  return accessories.find(item=>item.id===requestedId&&local(item))||accessories.find(item=>local(item)&&definitions.some(definition=>definition.id===item.id||definition.catalogId===item.id));
}

export function createAccessoryPreviewFeedback({mount,status,controls,inspectionControl,inspectionInput,focusControl,focusInput,setFocusOptions=()=>{}}) {
  let mode='pending',webglUnavailable=false,inspectionAvailable=false,focusAvailable=false;
  const unavailableMessage='当前浏览器无法创建 WebGL，暂时不能显示 3D。仍可查看产品资料与模型来源 JSON。';
  const refreshControls=()=>{for(const control of controls)control.disabled=mode!=='3d'||webglUnavailable;inspectionControl.hidden=mode!=='3d'||webglUnavailable||!inspectionAvailable;if(focusControl)focusControl.hidden=mode!=='3d'||webglUnavailable||!focusAvailable;};
  const modelStateChanged=()=>{
    if(webglUnavailable){status.textContent=unavailableMessage;return;}
    if(mount.dataset.modelStatus==='ready'&&mode==='3d')status.textContent=mount.dataset.modelScale==='uncalibrated'?UNCALIBRATED_MODEL_NOTICE:'拖动旋转 · 滚轮缩放 · 仅外观预览';
    else if(mount.dataset.modelStatus==='error')status.textContent='模型或纹理加载失败，可打开来源 JSON 检查；未替换成通用示意模型。';
  };
  refreshControls();
  return {
    loading(){mode='pending';focusAvailable=false;setFocusOptions([]);if(focusInput)focusInput.value='';refreshControls();status.textContent=webglUnavailable?unavailableMessage:'正在加载本地模型与纹理…';},
    onModeChange(value,unavailable){mode=value;webglUnavailable=unavailable;refreshControls();modelStateChanged();},
    onModelReady:modelStateChanged,
    onInspectionChange(value){inspectionAvailable=value.available;inspectionInput.value=String(Math.round((value.progress||0)*100));refreshControls();},
    onFocusChange(value){const targets=Array.isArray(value.targets)?value.targets:[];focusAvailable=targets.length>0;setFocusOptions(targets);if(focusInput)focusInput.value=value.selectedId||'';refreshControls();},
    modelStateChanged,
    error(error){mode='pending';refreshControls();status.textContent=webglUnavailable?unavailableMessage:`模型预览不可用：${error.message}。仍可打开模型来源 JSON。`;},
  };
}

async function initialize() {
  const $=id=>document.getElementById(id),element=(tag,className,text)=>{const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=String(text);return node;};
  let audit={listings:[],collections:[]},connections={hosts:[],definitions:[],sources:[]},accessories=[],products=[],page=0,plan={format:'esp-accessory-plan',schemaVersion:'1',hostId:'',nodes:[]},analysis=null,analyze=null,selectedId=null,viewer=null,viewerPromise=null,previewGeneration=0;
  const previewFeedback=createAccessoryPreviewFeedback({mount:$('preview-mount'),status:$('preview-status'),controls:['preview-front','preview-back','preview-side','preview-appearance','preview-inspection','preview-focus'].map($).filter(Boolean),inspectionControl:$('inspection-control'),inspectionInput:$('preview-inspection'),focusControl:$('focus-control'),focusInput:$('preview-focus'),setFocusOptions(targets){const input=$('preview-focus');if(!input)return;input.replaceChildren();for(const target of [{id:'',label:'整件'},...targets]){const option=element('option','',target.label);option.value=target.id;input.append(option);}}});
  const status=(message,error=false)=>{$('load-status').textContent=message;$('load-status').classList.toggle('error',error);};
  const safeUrl=(value,local=false)=>{
    if(typeof value!=='string'||!value.trim())return null;
    try{const url=new URL(value,import.meta.url),base=new URL('./',import.meta.url);if(local)return url.origin===base.origin&&url.pathname.startsWith(new URL('./assets/',base).pathname)&&!value.split('/').includes('..')?url.href:null;return url.protocol==='https:'?url.href:null;}catch{return null;}
  };
  const link=(label,url,local=false)=>{const href=safeUrl(url,local);if(!href)return null;const node=element('a','',label);node.href=href;node.target='_blank';node.rel='noopener noreferrer';return node;};
  const select=(items,value,placeholder)=>{const input=element('select');if(placeholder!==undefined){const option=element('option','',placeholder);option.value='';input.append(option);}for(const item of items){const option=element('option','',item.name||item.label||item.id);option.value=item.id;input.append(option);}input.value=value||'';return input;};
  const field=(title,input)=>{const label=element('label','',title);label.append(input);return label;};
  const getDefinition=id=>connections.definitions.find(item=>item.id===id);
  const host=()=>connections.hosts.find(item=>item.id===plan.hostId);
  const definitionForNode=id=>id===plan.hostId?host():getDefinition(plan.nodes.find(node=>node.id===id)?.definitionId);
  const accessoryFor=id=>accessories.find(item=>item.id===id||item.id===getDefinition(id)?.catalogId);
  const currentFilter=()=>({search:$('audit-search').value,collection:$('collection-filter').value,protocol:$('protocol-filter').value,support:$('support-filter').value,scope:$('scope-filter').value});

  let findAccessories;
  function renderAudit() {
    const items=filterAuditListings(audit.listings,currentFilter(),findAccessories),pages=Math.max(1,Math.ceil(items.length/PAGE_SIZE));page=Math.min(page,pages-1);
    $('audit-count').textContent=`${items.length} / ${audit.listings.length} 个商品条目${audit.uniqueSkuCount?` · 全部 ${audit.uniqueSkuCount} 个独立 SKU`:''}`;$('page-count').textContent=`${page+1} / ${pages}`;$('previous-page').disabled=page===0;$('next-page').disabled=page>=pages-1;
    const rows=$('audit-rows');rows.replaceChildren();
    for(const item of items.slice(page*PAGE_SIZE,(page+1)*PAGE_SIZE)){
      const row=element('tr'),identity=element('td'),protocol=element('td'),support=element('td'),sources=element('td');
      identity.append(element('strong','',item.title||item.handle||item.id),element('small','',`${strings(item.skus).join(' / ')||'SKU 待核实'} · ${collectionNames[item.collection]||item.collection||strings(item.collections).join(' / ')||'分类待核实'}`));
      if(item.classification)identity.append(element('div','muted',classificationNames[item.classification]||item.classification));
      const chips=element('div','chips');for(const type of strings(item.protocols))chips.append(element('span','chip',type));protocol.append(chips,element('small','',strings(item.connectors).join(' / ')||'接口资料待核实'));
      const badge=element('span',`badge ${catalogued(item)?'good':'neutral'}`,supportText(item));support.append(badge);
      const referenceHost=products.find(product=>product.id===$('audit-host').value);
      if(referenceHost){const pair=officialPairAssessment(item,referenceHost.sku);support.append(element('p',pair.status==='incompatible'?'error':'muted',pair.status==='incompatible'?`官方明确不兼容：${referenceHost.name}`:`与 ${referenceHost.name} 的组合尚未验证；无黑名单记录不表示兼容。`));}
      if(strings(item.notes).length){const notes=element('ul','table-notes');for(const note of strings(item.notes).slice(0,3))notes.append(element('li','',note));support.append(notes);}
      if(item.sourceIdentityCorrections?.length)support.append(element('p','error','官方商品文档曾错链到其他 SKU；已改用精确型号来源，旧文档事实不继承。'));
      if(item.officialPinMaps||item.officialIncompatibilities||item.simulationPlan||item.sourceIdentityCorrections){
        const details=element('details'),summary=element('summary','','兼容与引脚资料');details.append(summary,element('p','muted','未列为不兼容不等于已验证兼容。引脚、供电与硬件版次仍须分别核对。'));
        const facts={...(item.sourceIdentityCorrections?{sourceIdentityCorrections:item.sourceIdentityCorrections}:{}),...(item.officialPinMaps?{officialPinMaps:item.officialPinMaps}:{}),...(item.officialIncompatibilities?{officialIncompatibilities:item.officialIncompatibilities}:{}),...(item.simulationPlan?{simulationPlan:item.simulationPlan}:{})};details.append(element('pre','',JSON.stringify(facts,null,2)));
        const toolSource=link('官方兼容工具来源',item.compatibilitySourceUrl);if(toolSource)details.append(toolSource);support.append(details);
      }
      const actions=element('div','source-links');for(const [title,url] of [['官方商品',item.productUrl],['官方文档',item.docsUrl]]){const source=link(title,url);if(source)actions.append(source);}
      const choice=auditPreviewSelection(item,accessories,currentFilter().search);
      if(choice.entries.length){
        const picker=choice.entries.length>1||!choice.selectedId?select(choice.entries.map(entry=>({id:entry.id,name:`${entry.sku||entry.id} · ${entry.name}`})),choice.selectedId,choice.selectedId?undefined:`${choice.requestedSku||'此型号'} 尚无模型，请选其他型号`):null;
        if(picker)actions.append(field('型号预览',picker));
        const selected=()=>choice.entries.find(entry=>entry.id===(picker?picker.value:choice.selectedId)),show=element('button'),previous=element('a');show.type='button';previous.target='_blank';previous.rel='noopener noreferrer';
        const refresh=()=>{const entry=selected(),local=safeUrl(entry?.visual?.modelUrl,true),remote=safeUrl(entry?.visual?.previewUrl);show.hidden=!local;show.textContent=`查看模型 · ${entry?.sku||''}`;previous.hidden=!!local||!remote;previous.textContent=`${accessoryPreviewLinkLabel(entry)} · ${entry?.sku||''}`;if(remote)previous.href=remote;else previous.removeAttribute('href');};
        show.addEventListener('click',()=>{const entry=selected();if(entry)void preview(entry.id,true);});if(picker)picker.addEventListener('change',refresh);refresh();actions.append(show,previous);
      }
      sources.append(actions);row.append(identity,protocol,support,sources);rows.append(row);
    }
    if(!items.length){const row=element('tr'),cell=element('td','muted','没有符合这些条件的条目。');cell.colSpan=4;row.append(cell);rows.append(row);}
  }
  function setTab(id){for(const button of document.querySelectorAll('[data-tab]')){const active=button.dataset.tab===id;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));}$('audit-panel').hidden=id!=='audit';$('plan-panel').hidden=id!=='plan';}
  document.querySelectorAll('[data-tab]').forEach(button=>button.addEventListener('click',()=>setTab(button.dataset.tab)));
  for(const id of ['audit-search','collection-filter','protocol-filter','support-filter','scope-filter'])$(id).addEventListener(id==='audit-search'?'input':'change',()=>{page=0;renderAudit();});
  $('audit-host').addEventListener('change',()=>renderAudit());
  $('previous-page').addEventListener('click',()=>{page--;renderAudit();});$('next-page').addEventListener('click',()=>{page++;renderAudit();});

  function renderNodes() {
    const mount=$('plan-nodes');mount.replaceChildren();
    if(!plan.nodes.length)mount.append(element('p','node-empty','添加配件后，分别选择每件模块的上游设备、上游插口与模块输入。最多 32 件，可建立多层 Hub 或方向性菊链。'));
    for(const node of plan.nodes){
      const definition=getDefinition(node.definitionId),card=element('article',`node-card${selectedId===node.definitionId?' selected':''}`),heading=element('div','node-heading'),identity=element('div'),actions=element('div','node-actions');
      card.dataset.nodeId=node.id;identity.append(element('h3','',definition?.name||node.definitionId),element('p','',node.id));heading.append(identity,actions);
      if(accessoryFor(node.definitionId)?.visual?.modelUrl){const show=element('button','','查看模型');show.type='button';show.addEventListener('click',()=>void preview(node.definitionId,true));actions.append(show);}
      else {const entry=accessoryFor(node.definitionId),previous=link(accessoryPreviewLinkLabel(entry),entry?.visual?.previewUrl);if(previous)actions.append(previous);}
      const remove=element('button','','移除');remove.type='button';remove.addEventListener('click',()=>{plan.nodes=plan.nodes.filter(other=>other.id!==node.id).map(other=>other.parentId===node.id?{...other,parentId:'',fromPortId:''}:other);renderPlan();});actions.append(remove);
      const parents=[{id:plan.hostId,name:`主控 · ${host()?.name||plan.hostId}`},...plan.nodes.filter(other=>other.id!==node.id).map(other=>({id:other.id,name:`${other.id} · ${getDefinition(other.definitionId)?.name||other.definitionId}`}))];
      const parentInput=select(parents,node.parentId,'请选择上游'),fromInput=select((definitionForNode(node.parentId)?.ports||[]).filter(port=>port.direction==='out').map(port=>({id:port.id,name:port.name||port.label||port.id})),node.fromPortId,'请选择插口'),toInput=select((definition?.ports||[]).filter(port=>port.direction==='in').map(port=>({id:port.id,name:port.name||port.label||port.id})),node.toPortId,'请选择输入');
      parentInput.addEventListener('change',()=>{node.parentId=parentInput.value;node.fromPortId='';renderPlan();});fromInput.addEventListener('change',()=>{node.fromPortId=fromInput.value;renderPlan();});toInput.addEventListener('change',()=>{node.toPortId=toInput.value;renderPlan();});
      const fields=element('div','node-fields');fields.append(field('上游设备 / 模块',parentInput),field('上游输出插口',fromInput),field('本模块输入插口',toInput));card.append(heading,fields);
      if(definition?.addressOptions?.length){const optionInput=select(definition.addressOptions.map(option=>({id:option.id,name:option.name||option.id})),node.addressOptionId,'档位未选择 · 地址待核实');optionInput.addEventListener('change',()=>{if(optionInput.value)node.addressOptionId=optionInput.value;else delete node.addressOptionId;renderPlan();});card.append(field('I²C 地址档位（仅规划）',optionInput),element('small','muted','按该实例的实际开关位置选择；此处不会修改3D开关或向固件发送指令。'));}
      if(connections.adapters?.length){const adapterInput=select(connections.adapters.map(item=>({id:item.id,name:item.name||item.id})),node.adapterId,'无转接件 / 直连');adapterInput.addEventListener('change',()=>{node.adapterId=adapterInput.value;renderPlan();});card.append(field('转接线（按来源针序映射）',adapterInput));}
      const hint=element('p','muted',definition?.bridge?`内部路由：${({passive:'被动逐脚并联','i2c-mux':'I²C 多路选择',chain:'方向性串行转发'})[definition.bridge.kind]||'需独立电路模型'}`:definition?.device?.protocol?`器件协议：${definition.device.protocol}`:'器件协议待核实');hint.style.margin='12px 0 0';card.append(hint);mount.append(card);
    }
  }
  function renderTopology() {
    const graph=$('topology');graph.replaceChildren();graph.append(element('div','topology-root',host()?.name||'未选择主控'));
    const remaining=new Set(plan.nodes.map(node=>node.id)),depths=new Map([[plan.hostId,0]]);let ordered=[];
    for(let pass=0;pass<=plan.nodes.length;pass++){let changed=false;for(const node of plan.nodes){if(!remaining.has(node.id)||!depths.has(node.parentId))continue;depths.set(node.id,Math.min(6,depths.get(node.parentId)+1));remaining.delete(node.id);ordered.push(node);changed=true;}if(!changed)break;}
    ordered.push(...plan.nodes.filter(node=>remaining.has(node.id)));
    for(const node of ordered){const definition=getDefinition(node.definitionId),item=element('div','topology-item',`${node.id} · ${definition?.name||node.definitionId}`);item.style.setProperty('--depth',String(depths.get(node.id)||1));item.append(element('small','',node.parentId?`${node.parentId} / ${node.fromPortId||'输出未选'} → ${node.toPortId||'输入未选'}`:'尚未选择上游'));graph.append(item);}
  }
  const diagnosticLabels={SOURCE_UNKNOWN:'缺少已核验来源',PORTS_UNKNOWN:'接口资料不完整',SOCKET_OCCUPIED:'同一实体插口被重复占用',PORT_DIRECTION:'插口方向不符',MULTIPLE_UPSTREAM:'模块存在多个上游',CYCLE:'连接形成循环',ENDPOINT:'上游或插口不存在',BRIDGE_UNKNOWN:'缺少该内部电路的规划模型',BRIDGE_PORT:'插口不属于已声明的内部路由',BRIDGE_PIN_MAP:'内部分线映射不完整',BRIDGE_POWER_MAP:'内部映射混用了电源与信号',PASSIVE_VOLTAGE_TRANSFORM:'被动连接不能转换供电电压',PASSIVE_LOGIC_TRANSFORM:'被动连接不能转换逻辑电平',MUX_PROTOCOL:'多路器两端须为 I²C',CHAIN_BRANCH:'串行转发不能直接分叉',CHAIN_PROTOCOL:'Chain 路径未声明正确协议',PROTOCOL_UNKNOWN:'两端协议待核实',PROTOCOL_MISMATCH:'两端协议不相容',CONNECTOR_UNKNOWN:'连接器型号待核实',CONNECTOR_MISMATCH:'需要有明确针序的转接件',CABLE_PIN_MAP:'线缆针序不完整',PIN_SIGNAL:'两端信号线序不相容',SUPPLY_UNKNOWN:'供电范围待核实',SUPPLY_VOLTAGE:'供电电压超出接受范围',LOGIC_UNKNOWN:'逻辑电平范围待核实',LOGIC_VOLTAGE:'逻辑电平不相容',I2C_ADDRESS_UNKNOWN:'I²C 地址待核实',I2C_ADDRESS_CONFLICT:'同一有效总线存在重复 I²C 地址',GPIO_CONTENTION:'共享信号存在输出争用',UNCONNECTED:'模块未接到主控',ADAPTER_UNKNOWN:'转接件资料待核实',ADAPTER_CONNECTOR:'转接件方向或连接器不符',ADAPTER_CIRCUIT_UNKNOWN:'转接件电路尚无规划模型',ADAPTER_PIN_MAP_UNKNOWN:'转接线针序待核实'};
  diagnosticLabels.I2C_ADDRESS_DECLARATION='I²C 地址完整性声明无效';
  Object.assign(diagnosticLabels,{POWER_ROLE:'供电角色声明无效',POWER_SOURCE_CONFLICT:'两个供电输出不能直接并接',REVERSE_POWER_UNMODELED:'反向供电路径尚未建模',POWER_ROLE_UNKNOWN:'上游供电路径待核实'});
  Object.assign(diagnosticLabels,{ADAPTER:'转接件定义无效',BRIDGE_PIN_MAP_UNKNOWN:'Hub 内部针序映射待核实',BRIDGE_SIGNAL_MAP:'Hub 内部信号映射不符',DEPTH_LIMIT:'连接层数超出规划上限',DEVICE_PROTOCOL:'器件与输入口协议不符',DEVICE_PROTOCOL_UNKNOWN:'器件协议待核实',DEVICE_UNKNOWN:'缺少器件协议模型',DISCONNECTED:'模块尚未连接到主控',EDGE:'连接定义无效',GPIO:'GPIO 编号无效',GPIO_DIRECTION_UNKNOWN:'器件信号方向待核实',HOST:'请选择有效主控',HOST_UPSTREAM:'主控不能接在配件下游',I2C_INTERNAL_ADDRESS:'器件内部出现重复 I²C 地址',I2C_NETS_UNKNOWN:'I²C SDA / SCL 网表待核实',MUX_MULTICHANNEL:'当前多路器允许同时开通多个通道，仍需检查重复地址',NODE:'模块定义或实例 ID 无效',PASSIVE_CHAIN_UNKNOWN:'被动连接不能代替 Chain 转发电路',PIN_MAP:'引脚映射无效',PIN_MAP_UNKNOWN:'逐针信号映射待核实',PORT:'端口定义或 ID 无效',POWER_PINS_UNKNOWN:'电源与地针序待核实',PROTOCOL_DECLARATION:'连接协议声明无效',PROTOCOL_MODEL_UNKNOWN:'该协议尚无规划模型',REVERSE_ANALOG_UNKNOWN:'配件模拟输出与主控接受范围待核实',REVERSE_ANALOG_VOLTAGE:'配件模拟输出超出主控接受范围',REVERSE_LOGIC_UNKNOWN:'配件输出逻辑电平与主控接受范围待核实',REVERSE_LOGIC_VOLTAGE:'配件输出逻辑电平超出主控接受范围',SERIAL_PINS_UNKNOWN:'串行收发针序待核实',SOURCE:'来源定义无效',TOPOLOGY_LIMIT:'模块或连接数量超出规划上限',TOPOLOGY_SHAPE:'规划数据格式无效',UPSTREAM_UNKNOWN:'上游路径尚未核实'});
  function renderAnalysis() {
    const list=$('plan-diagnostics');list.replaceChildren();
    if(!analyze||!host()){$('electrical-result').textContent='无法分析';$('simulation-result').textContent='尚未接入';$('plan-status').textContent='连接资料或分析引擎尚未就绪。';return;}
    try{analysis=analyze(buildConnectionGraph(plan,connections));}catch(error){analysis=null;$('plan-status').textContent=`分析失败：${error.message}`;return;}
    const connected=plan.nodes.filter(node=>node.parentId&&node.fromPortId&&node.toPortId).length;
    $('electrical-result').textContent=connected?electricalNames[analysis.electricalCompatibility]||'资料待核实':'尚未建立连接';$('electrical-result').className=`badge ${!connected?'neutral':analysis.electricalCompatibility==='compatible'?'good':analysis.electricalCompatibility==='incompatible'?'bad':'warning'}`;
    $('simulation-result').textContent=simulationNames[analysis.simulationSupport]||'当前规划未接入模拟';$('simulation-result').className=`badge ${analysis.simulationSupport==='implemented'?'good':'neutral'}`;
    $('plan-status').textContent=`${plan.nodes.length} 个模块，${connected} 条规划连接。当前是静态规划，未向客体挂载外设。`;
    for(const diagnostic of analysis.diagnostics||[]){const item=element('li',diagnostic.severity||'',`${diagnostic.nodeId?`${diagnostic.nodeId}：`:''}${diagnosticLabels[diagnostic.code]||diagnostic.message||diagnostic.code}`);if(diagnostic.edgeId)item.append(element('small','',` (${diagnostic.edgeId})`));list.append(item);}
    if(plan.nodes.some(node=>!node.parentId||!node.fromPortId||!node.toPortId))list.prepend(element('li','unknown','有模块尚未选完两端插口；该模块保留为未连接草稿。'));
    $('analysis-json').textContent=JSON.stringify(analysis,null,2);
  }
  function renderPlan(){renderNodes();renderTopology();renderAnalysis();$('add-node').disabled=!host()||plan.nodes.length>=32||!$('plan-definition').value;}
  $('plan-host').addEventListener('change',()=>{const old=plan.hostId;plan.hostId=$('plan-host').value;plan.nodes=plan.nodes.map(node=>node.parentId===old?{...node,parentId:'',fromPortId:''}:node);renderPlan();});
  $('add-node').addEventListener('click',()=>{const definition=getDefinition($('plan-definition').value);if(!definition||plan.nodes.length>=32)return;let number=1;while(plan.nodes.some(node=>node.id===`module-${number}`))number++;const inputs=(definition.ports||[]).filter(port=>port.direction==='in');plan.nodes.push({id:`module-${number}`,definitionId:definition.id,parentId:'',fromPortId:'',toPortId:inputs.length===1?inputs[0].id:'',adapterId:''});renderPlan();if(accessoryFor(definition.id)?.visual?.modelUrl)void preview(definition.id,false);});
  $('save-plan').addEventListener('click',()=>{try{localStorage.setItem(STORAGE_KEY,JSON.stringify(plan));$('plan-status').textContent='连接草稿已保存在本机浏览器。';}catch{$('plan-status').textContent='浏览器无法保存，请使用导出 JSON。';}});
  $('export-plan').addEventListener('click',()=>{const payload={plan,graph:buildConnectionGraph(plan,connections),analysis},blob=new Blob([JSON.stringify(payload,null,2)+'\n'],{type:'application/json'}),url=URL.createObjectURL(blob),download=element('a');download.href=url;download.download='m5stack-accessory-plan.json';download.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
  $('import-plan').addEventListener('change',async event=>{const file=event.target.files?.[0];if(!file)return;try{if(file.size>256*1024)throw Error('计划文件不能超过 256 KiB。');plan=validateSavedPlan(JSON.parse(await file.text()),connections);$('plan-host').value=plan.hostId;renderPlan();$('plan-status').textContent='连接草稿已导入，并按当前资料重新检查。';}catch(error){$('plan-status').textContent=`未导入：${error.message}`;}finally{event.target.value='';}});
  $('clear-plan').addEventListener('click',()=>{plan.nodes=[];renderPlan();$('plan-status').textContent='当前草稿已清空；如需覆盖本机保存，请点击保存到本机。';});

  async function getViewer() {
    if(viewer)return viewer;if(viewerPromise)return viewerPromise;
    viewerPromise=import('./scene-view.js').then(({createSceneView})=>{
      viewer=createSceneView($('preview-mount'),previewFeedback);return viewer;
    }).catch(error=>{viewerPromise=null;throw error;});return viewerPromise;
  }
  async function preview(id,scroll) {
    const entry=accessoryFor(id),url=safeUrl(entry?.visual?.modelUrl,true),token=++previewGeneration;
    if(!entry||!url)return;selectedId=id;$('preview-title').textContent=entry.name;previewFeedback.loading();$('preview-description').textContent=(entry.visual.unit==='displayUnits'?UNCALIBRATED_MODEL_NOTICE+'。':'')+(entry.summary||'来源可追溯的配件外观。尺寸、内部未知项与模拟边界以资料记录为准。');$('preview-appearance').value='original';$('preview-links').replaceChildren();$('preview-limitations').replaceChildren();
    const metadata=link('模型来源 JSON',entry.visual.modelUrl,true);if(metadata)$('preview-links').append(metadata);
    for(const source of (entry.sources||[]).slice(0,2)){const item=link(source.title||'官方来源',source.url);if(item)$('preview-links').append(item);}
    for(const note of accessoryPreviewLimitations(entry))$('preview-limitations').append(element('li','',note));
    if(scroll)document.querySelector('.preview-section').scrollIntoView({behavior:'smooth',block:'start'});
    try{const stage=await getViewer();if(token!==previewGeneration)return;stage.setProduct({id:entry.id,name:entry.name,model:{url:entry.visual.modelUrl,...(entry.visual.unit?{unit:entry.visual.unit,...(entry.visual.unit==='displayUnits'?{scaleCalibration:entry.visual.scaleCalibration}:{})}:{})},...(entry.visual.unit==='displayUnits'?{dimensions:null}:{}),display:null,controls:[],runtime:{}},{previewOnly:true});stage.setMode('3d');}catch(error){if(token===previewGeneration)previewFeedback.error(error);}
    for(const card of $('plan-nodes').children)card.classList.toggle('selected',plan.nodes.find(node=>node.id===card.dataset.nodeId)?.definitionId===id);
  }
  $('preview-front').addEventListener('click',()=>viewer?.setOrientation([0,0,0,1],{notify:false}));$('preview-back').addEventListener('click',()=>viewer?.setOrientation([0,1,0,0],{notify:false}));$('preview-side').addEventListener('click',()=>viewer?.setOrientation([0,Math.SQRT1_2,0,Math.SQRT1_2],{notify:false}));
  $('preview-appearance').addEventListener('change',event=>{const presets={gold:{shell:{color:'#d7ab52',opacity:1,finish:'metal'}},'purple-clear':{shell:{color:'#8456cf',opacity:.36,finish:'plastic'}}};viewer?.setAppearance(presets[event.target.value]||null);});$('preview-inspection').addEventListener('input',event=>viewer?.setInspectionProgress(Number(event.target.value)/100));
  $('preview-focus')?.addEventListener('change',event=>{try{viewer?.focusTarget(event.target.value);}catch{if(viewer?.focusTarget(''))$('preview-status').textContent='该部件当前不可近看，已回到整件预览。';}});
  const previewObserver=new MutationObserver(previewFeedback.modelStateChanged);previewObserver.observe($('preview-mount'),{attributes:true,attributeFilter:['data-model-status']});
  window.addEventListener('pagehide',()=>{previewGeneration++;previewObserver.disconnect();viewer?.dispose();});
  async function read(path){const response=await fetch(new URL(path,import.meta.url),{cache:'no-store'});if(!response.ok)throw Error(`${path.split('/').pop()} HTTP ${response.status}`);return response.json();}
  const results=await Promise.allSettled([read('./catalog/accessory-audit.json'),read('./catalog/accessory-connections.json'),read('./catalog/accessories.json'),import('./connection-topology.js'),read('./catalog/products.json')]);
  const failures=[];
  if(results[0].status==='fulfilled'&&Array.isArray(results[0].value.listings))audit=results[0].value;else failures.push('审计清单暂不可用');
  if(results[1].status==='fulfilled'&&Array.isArray(results[1].value.hosts)&&Array.isArray(results[1].value.definitions))connections=results[1].value;else failures.push('连接资料暂不可用');
  if(results[2].status==='fulfilled'&&Array.isArray(results[2].value.items))accessories=results[2].value.items;else failures.push('配件模型目录暂不可用');
  findAccessories=accessoryIndex(accessories);
  if(results[3].status==='fulfilled'&&typeof results[3].value.analyzeConnectionTopology==='function')analyze=results[3].value.analyzeConnectionTopology;else failures.push('连接分析引擎暂不可用');
  if(results[4].status==='fulfilled'&&Array.isArray(results[4].value.items)){products=results[4].value.items;for(const product of products){const option=element('option','',product.name);option.value=product.id;$('audit-host').append(option);}}
  for(const collection of audit.collections||[]){const value=collection.id||collection.collection,option=element('option','',collectionNames[value]||collection.name||value);option.value=value;$('collection-filter').append(option);$('collection-counts').append(element('span','',`${collectionNames[value]||value} · ${collection.count}`));}
  for(const protocol of [...new Set(audit.listings.flatMap(item=>strings(item.protocols)))].sort()){const option=element('option','',protocol);option.value=protocol;$('protocol-filter').append(option);}
  const fill=(target,items)=>{for(const item of items){const option=element('option','',item.name||item.id);option.value=item.id;$(target).append(option);}};fill('plan-host',connections.hosts);fill('plan-definition',connections.definitions);
  const requestedHost=new URL(location.href).searchParams.get('host');plan.hostId=connections.hosts.find(item=>item.id===requestedHost)?.id||connections.hosts[0]?.id||'';
  try{const saved=localStorage.getItem(STORAGE_KEY);if(saved&&!requestedHost)plan=validateSavedPlan(JSON.parse(saved),connections);}catch{/* A stale plan stays in storage and never changes the current draft. */}
  $('plan-host').value=plan.hostId;for(const id of ['save-plan','export-plan','import-plan','add-node'])$(id).disabled=!connections.hosts.length||!connections.definitions.length;
  $('plan-definition').addEventListener('change',()=>$('add-node').disabled=plan.nodes.length>=32||!$('plan-definition').value);
  status(failures.length?`${failures.join('；')}。其余资料仍可查看。`:`官方分类资料已载入 · ${audit.generatedAt?`更新于 ${new Date(audit.generatedAt).toLocaleDateString('zh-CN')}`:'按当前快照核对'}。`,failures.length>0);
  renderAudit();renderPlan();
  const first=initialAccessoryPreview(accessories,connections.definitions,new URL(location.href).searchParams.get('model'));if(first)void preview(first.id,false);
}
if(typeof document!=='undefined')initialize().catch(error=>{const status=document.getElementById('load-status');if(status){status.textContent=`页面初始化失败：${error.message}`;status.classList.add('error');}});
