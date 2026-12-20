import {reservedPinNames} from './external-pins.js';
import {assemblyDevice,previewAccessory} from './accessory-preview.js';
import {HOST_NODE,initialAssembly,assemblyContext,assemblyPair,assemblyPort,assemblyOccupant,assemblyCandidates,editAssembly,addAssemblyDevice,addAssemblyDeviceAtPort,createAssemblyHistory,assemblyKindLabel,assemblyDiagnostics} from './assembly.js';
import {assemblyWireRoute} from './assembly-wires.js';
import {projectAssemblyScene} from './assembly-runtime.js';
import {accessoriesForAssemblyPort,assemblyReachableNodes,assemblyDisplayPorts,layoutAssemblyDiagram,ASSEMBLY_CARD_WIDTH} from './assembly-picker.js';
const svgNS='http://www.w3.org/2000/svg';
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const same=(a,b)=>a?.nodeId===b?.nodeId&&a?.portId===b?.portId;
const portName=(node,port)=>port.name||port.interfaceAudit?.name||node.definition?.interfaces?.find(p=>p.id===port.id)?.name||({in:'IN',out:'OUT'}[port.id])||port.id;
const shortName=node=>{const brand=node.definition?.manufacturer;return brand&&node.name.startsWith(brand+' ')?node.name.slice(brand.length+1):node.name;};

export function mountAssemblyWorkbench({container,getScene,getCatalog,getDefinitions,onUpdate,onApply,onError,onMessage,onSelectionChange=()=>{},onViewChange=()=>{},canEdit=()=>true,hasFirmware=()=>!!getScene().firmware}) {
  if(!container)return null;
  const css=el('link');css.rel='stylesheet';css.href=new URL('./assembly.css',import.meta.url);document.head.append(css);
  const root=el('section','assembly-workbench'),heading=el('div','assembly-heading'),body=el('div','assembly-body'),history=createAssemblyHistory();
  root.id='assembly-workbench';heading.append(el('h3','','接口连接图'));
  const expand=el('button','text-link','展开拼搭 ↗');expand.type='button';heading.append(expand);root.append(heading,body);container.append(root);
  const dialog=el('dialog','assembly-dialog'),close=el('button','button secondary','收起拼搭');dialog.setAttribute('aria-label','拼搭工作台');dialog.append(close);document.body.append(dialog);
  let previousOverflow=null,disposed=false;
  const returnBody=()=>{if(dialog.open||disposed)return;root.append(body);if(previousOverflow!==null){document.documentElement.style.overflow=previousOverflow;previousOverflow=null;}render();onViewChange();};
  const setExpanded=value=>{if(disposed)return;if(value&&!dialog.open){previousOverflow=document.documentElement.style.overflow;document.documentElement.style.overflow='hidden';(document.fullscreenElement||document.webkitFullscreenElement||document.body).append(dialog);dialog.append(body);dialog.showModal();render();}else if(!value&&dialog.open){dialog.close();returnBody();}onViewChange();};
  expand.onclick=()=>setExpanded(true);close.onclick=()=>setExpanded(false);dialog.addEventListener('close',returnBody);
  let lastBrowser={brand:'*',group:'*'};
  try{const saved=JSON.parse(localStorage.getItem('aiesp:assembly-accessory-filter')||'null');if(saved&&typeof saved.brand==='string'&&saved.brand.length<120&&typeof saved.group==='string'&&saved.group.length<120)lastBrowser={brand:saved.brand,group:saved.group};}catch{}
  const rememberBrowser=(brand,group)=>{lastBrowser={brand,group};try{localStorage.setItem('aiesp:assembly-accessory-filter',JSON.stringify(lastBrowser));}catch{}};
  let connections={},selected=null,pending=null,picker=null,portBrowser=null,selectedNode=null,selectedLink=null,productId='',sequence=0,loading=true,busy=false,ready,queue=Promise.resolve(),zoom=1,scroll=[0,0];
  const enqueue=callback=>{const task=queue.then(callback);queue=task.catch(()=>{});return task;};
  // A scene can render while an outer action is still busy. Refresh only the
  // controls eligible for editing, preserving history, port limits and focus.
  const editControls=new Set();
  let review,appliedWiring;
  // The same controller model can be reconfigured with another scene. A
  // previously seen graph is clean only against the same runtime routes.
  const wiringOf=graph=>JSON.stringify([graph.devices,graph.links,getScene().accessories]);
  function refreshControls(){
    const locked=busy||loading||!canEdit();
    for(const button of editControls)button.disabled=locked;
    if(review){
      const graph=getScene()?.assembly;
      review.button.disabled=locked||!graph||graph.revision===graph.appliedRevision;
    }
  }
  const run=async (callback,{queued=true}={})=>{
    if(busy||!canEdit())return;
    busy=true;refreshControls();
    try{await ready;if(queued)await enqueue(callback);else await callback();}
    catch(e){onError(e);}
    finally{busy=false;if(queued)render();else refreshControls();}
  };
  const current=()=>{const scene=getScene(),catalog={...getCatalog(),accessories:getDefinitions()},graph=initialAssembly(scene,catalog,connections);return {scene,catalog,graph,ctx:assemblyContext({...scene,assembly:graph},catalog,connections)};};
  const id=()=>`wire:${Date.now().toString(36)}:${++sequence}`;
  const resetSelection=({notify=true}={})=>{selected=null;pending=null;picker=null;portBrowser=null;selectedLink=null;selectedNode=null;if(notify)onSelectionChange(null);};
  async function commit(next,{record=true,localDefinition}={}){
    const before=current().graph;
    if(record&&JSON.stringify(before)===JSON.stringify(next))return;
    if(!record)next={...next,revision:before.revision+1,appliedRevision:before.appliedRevision};
    // Undo, redo and clearing a new draft may restore the applied wiring. A
    // changed diagram position alone must not require a firmware restart.
    const empty=!next.devices.length&&!next.links.length&&!getScene().accessories.length;
    if(empty||appliedWiring===wiringOf(next))next.appliedRevision=next.revision;
    await onUpdate(next,localDefinition);
    if(record)history.push(before);
    resetSelection();render();
  }
  async function stepHistory(direction){
    const before=current().graph,next=history[direction](before);if(!next)return;
    try{await commit(next,{record:false});}
    catch(error){history[direction==='undo'?'redo':'undo'](next);throw error;}
    if(wiringOf(before)!==wiringOf(next))onMessage(appliedWiring===wiringOf(next)?'草稿已恢复到当前运行接线。':'接线草稿已更新，应用后才会更改运行配置。');
  }
  async function command(value){const {graph,ctx}=current();await commit(editAssembly(graph,value,ctx));}
  function actionButton(text,callback,cls='button secondary',{disabled=false}={}){
    const button=el('button',cls,text);button.type='button';button.disabled=disabled;
    if(!disabled)editControls.add(button);
    button.onclick=()=>void run(callback);
    return button;
  }
  async function requestApply(event){
    const trigger=event.currentTarget;
    await run(async()=>{
      const {scene,graph,catalog}=await enqueue(current);
      if(graph.revision===graph.appliedRevision)return;
      const before=JSON.stringify(scene),next=projectAssemblyScene(scene,graph,catalog);
      if(review&&!await review.confirm(next,hasFirmware(),onMessage))return;
      if(disposed)return;
      if(!canEdit()||before!==JSON.stringify(getScene())){onMessage('设备或接线已变化，请重新核对草稿。',true);return;}
      await onApply(next);
      if(!catalog.products.find(item=>item.id===scene.productId)?.runtime?.board)onMessage('草稿已应用。当前主控仅支持预览。');
      else if(hasFirmware())onMessage('接线已应用。请重新启动固件。');
      else onMessage(review?'接线已应用。请先在“固件”中选择程序，或编译项目源码。':'接线已应用。请先选择或导入固件。');
    },{queued:false});
    if(trigger.isConnected&&!trigger.disabled&&document.activeElement===document.body)trigger.focus({preventScroll:true});
  }
  function closePane(){resetSelection();render();}
  async function connect(a,b,{linkId,kind,replace=false}={}){
    const {ctx}=current(),match=assemblyPair(ctx,a,b);if(!match.allowed)throw Error(match.reasons.join(' '));
    await command({type:'connect',id:linkId||id(),kind:kind||match.kinds[0],a,b,replace});onMessage(replace?'已在草稿中替换连接。原配件和参数已保留，可撤销。':'接线草稿已更新，应用后才会更改运行配置。');
  }
  function propose(a,b,{linkId,kind}={}){
    const {graph,ctx}=current(),match=assemblyPair(ctx,a,b);if(!match.allowed){onMessage(match.reasons.join(' '));return;}
    const occupied=[a,b].some(end=>assemblyOccupant(graph,end,linkId));portBrowser=null;
    picker={pairs:[{a,b,...match,occupied,name:`${shortName(ctx.nodes.get(a.nodeId))} · ${a.portId} → ${shortName(ctx.nodes.get(b.nodeId))} · ${b.portId}`}],linkId,kind};render();
  }
  function choosePort(end,displayPort,{focus=true}={}){
    const {graph,ctx}=current(),port=assemblyPort(ctx,end);
    if(displayPort?.displayOnly){if(pending){onMessage('这个接口仅作资料展示，不能重接线缆。');return;}if(same(selected,end)){closePane();return;}resetSelection({notify:false});selected=end;selectedNode=end.nodeId;portBrowser={target:end,info:displayPort};onSelectionChange(end,{focus});render();return;}
    if(pending){const link=graph.links.find(l=>l.id===pending.id);if(!link)return;const a=pending.side==='a'?end:link.a,b=pending.side==='b'?end:link.b;if(a&&b)propose(a,b,{linkId:link.id,kind:link.kind});return;}
    if(same(selected,end)){closePane();return;}
    const first=assemblyPort(ctx,selected);
    if(first&&port&&selected.nodeId!==end.nodeId&&first.direction!==port.direction&&first.direction!=='unknown'&&port.direction!=='unknown'){
      propose(first.direction==='out'?selected:end,first.direction==='out'?end:selected);return;
    }
    resetSelection({notify:false});selected=end;selectedNode=end.nodeId;onSelectionChange(end,{focus});
    if(port?.direction==='out')portBrowser={target:end,...lastBrowser,query:''};
    else if(port?.direction==='in')picker={pairs:assemblyCandidates(graph,ctx,end.nodeId).filter(pair=>same(pair.b,end)),nodeId:end.nodeId};
    else portBrowser={target:end,info:displayPort||port};
    render();
  }
  function openPicker(nodeId){const {graph,ctx}=current();resetSelection();selectedNode=nodeId;picker={pairs:assemblyCandidates(graph,ctx,nodeId),nodeId};render();}
  function pane(title){const box=el('section','assembly-picker');box.setAttribute('aria-label',title);const h=el('div','assembly-picker-heading');h.append(el('h4','',title));const close=el('button','icon-button','×');close.type='button';close.setAttribute('aria-label','关闭接口选择');close.onclick=closePane;h.append(close);box.append(h);return box;}
  function renderPicker(host){
    if(!picker)return;
    const box=pane(picker.nodeId?'选择连接位置':'确认连接');
    box.append(el('p','helper',`${picker.pairs.length} 个位置 · 替换会保留原配件与参数。`));
    if(!picker.pairs.length)box.append(el('p','helper','没有明确匹配的端口。可以选择其他接口或保留为未连接。'));
    const list=el('div','assembly-choice-list');
    for(const pair of picker.pairs){const row=el('div','assembly-choice');row.append(el('strong','',pair.name));const occupied=pair.occupied||pair.own;
      row.append(el('p','helper',pair.status==='draft'?'示意连接 · 接口资料或插合位置待核对':'已声明接口匹配 · 固件行为另行适配'));
      for(const kind of picker.kind?[picker.kind]:pair.kinds)row.append(actionButton(`${occupied?'替换并':''}${assemblyKindLabel(kind)}`,()=>connect(pair.a,pair.b,{linkId:picker.linkId,kind,replace:!!occupied}),occupied?'button assembly-replace':'button primary'));list.append(row);
    }box.append(list);host.append(box);
  }
  function renderPortBrowser(host){
    if(!portBrowser)return;
    const {scene,graph,catalog,ctx}=current(),target=portBrowser.target,node=ctx.nodes.get(target.nodeId),port=assemblyPort(ctx,target)||portBrowser.info;
    if(!node||!port){resetSelection();return;}
    const box=pane(`${shortName(node)} · ${portName(node,port)}`);box.dataset.portPicker=target.nodeId+'/'+target.portId;
    box.append(el('p','assembly-port-context',`${port.connector||port.type||'接口'}${port.displayOnly?' · 资料展示':''}`));
    if(port.direction!=='out'){
      box.append(el('p','helper',port.displayOnly?'这个接口仅作资料展示，不能重接线缆。':port.type==='microSD'?'存储卡可在设备存储中配置；此处保留卡槽位置，不作为配件连线。':'接口角色或用途尚未核对，暂不能自动匹配。'));
      host.append(box);return;
    }
    const choices=accessoriesForAssemblyPort(scene,graph,catalog,connections,target,portBrowser),occupied=choices.occupied;
    if(occupied){const other=ctx.nodes.get(same(occupied.a,target)?occupied.b?.nodeId:occupied.a?.nodeId);box.append(el('p','assembly-occupied',`当前连接：${other?shortName(other):'悬空线缆'} · 选择新配件可替换`));}
    const filters=el('div','assembly-browser-filters');
    const brandLabel=el('label','','品牌'),brand=el('select');brand.setAttribute('aria-label','接口配件品牌');brand.append(new Option('不限','*'),...choices.brands.map(v=>new Option(v,v)));brand.value=choices.brand;brand.onchange=()=>{rememberBrowser(brand.value,'*');portBrowser={...portBrowser,brand:brand.value,group:'*',catalogId:null};render();};brandLabel.append(brand);
    const groupLabel=el('label','',choices.groupLabel),group=el('select');group.setAttribute('aria-label','接口配件'+choices.groupLabel);group.append(new Option('不限'+choices.groupLabel,'*'),...choices.groups.map(v=>new Option(v.name,v.id)));group.value=choices.group;group.onchange=()=>{rememberBrowser(choices.brand,group.value);portBrowser={...portBrowser,group:group.value,catalogId:null};render();};groupLabel.append(group);filters.append(brandLabel,groupLabel);box.append(filters);
    const search=el('input','assembly-browser-search');search.type='search';search.placeholder='搜索名称或型号';search.setAttribute('aria-label','搜索接口配件');search.value=portBrowser.query||'';
    search.oninput=search.oncompositionend=event=>{if(event.isComposing)return;const at=search.selectionStart;portBrowser={...portBrowser,query:search.value,catalogId:null};render();const next=body.querySelector('.assembly-browser-search');next?.focus();try{next?.setSelectionRange(at,at);}catch{}};box.append(search);
    box.append(el('p','assembly-browser-count',`${choices.choices.length} 款匹配配件 · 添加后自动连接此接口`));
    const list=el('div','assembly-browser-list');list.setAttribute('role','list');
    for(const option of choices.choices){
      const definition=option.definition,active=portBrowser.catalogId===definition.id,row=el('div',`assembly-browser-item${active?' is-active':''}`);row.setAttribute('role','listitem');
      const choose=el('button','assembly-browser-choice');choose.type='button';choose.dataset.assemblyCatalogId=definition.id;choose.setAttribute('aria-pressed',String(active));
      const title=definition.name.startsWith(choices.brand+' ')?definition.name.slice(choices.brand.length+1):definition.name;choose.append(el('strong','',title),el('span','',`${definition.sku||''} · ${option.inputs.some(p=>p.status==='compatible')?'接口匹配':'连接示意'}`));
      choose.onclick=()=>{portBrowser={...portBrowser,catalogId:definition.id,inputPortId:option.inputs.length===1?option.inputs[0].port.id:'',kind:option.inputs[0]?.kinds[0]};render();};row.append(choose);list.append(row);
    }
    if(!choices.choices.length)list.append(el('p','helper',choices.reason||'没有符合当前筛选的配件。试试“品牌不限”或清除搜索。'));box.append(list);
    const chosen=choices.choices.find(row=>row.definition.id===portBrowser.catalogId);
    if(chosen){
      if(chosen.inputs.length>1){const label=el('label','assembly-browser-port','配件接入端口'),input=el('select');input.setAttribute('aria-label','配件接入端口');input.append(new Option('请选择输入口',''),...chosen.inputs.map(row=>new Option(row.port.name||row.port.id,row.port.id)));input.value=portBrowser.inputPortId||'';input.onchange=()=>{portBrowser={...portBrowser,inputPortId:input.value};render();};label.append(input);box.append(label);}
      const input=chosen.inputs.find(row=>row.port.id===portBrowser.inputPortId);
      if(input?.kinds.length>1){const label=el('label','assembly-browser-port','连接方式'),kind=el('select');kind.setAttribute('aria-label','配件连接方式');kind.append(...input.kinds.map(v=>new Option(assemblyKindLabel(v),v)));kind.value=portBrowser.kind||input.kinds[0];kind.onchange=()=>{portBrowser={...portBrowser,kind:kind.value};render();};label.append(kind);box.append(label);}
      const add=actionButton(occupied?'替换连接':'添加并连接',()=>{rememberBrowser(choices.brand,choices.group);return addDevice(chosen.definition.id,{target:portBrowser.target,inputPortId:portBrowser.inputPortId,kind:portBrowser.kind,replace:!!occupied});},'button primary wide',{disabled:!input||graph.devices.length>=32});add.dataset.assemblyAddAtPort='';box.append(add);
      if(graph.devices.length>=32)box.append(el('p','helper','已达到 32 件配件上限。请先移除一件。'));
    }
    const existing=[];for(const candidate of ctx.nodes.values())if(candidate.id!==target.nodeId)for(const input of candidate.ports){const end={nodeId:candidate.id,portId:input.id},match=assemblyPair(ctx,target,end);if(match.allowed)existing.push({node:candidate,end,match});}
    if(existing.length){const details=el('details','assembly-existing');details.append(el('summary','',`连接场景内设备（${existing.length}）`));for(const candidate of existing)details.append(actionButton(`${shortName(candidate.node)} · ${candidate.end.portId}`,()=>propose(target,candidate.end),'text-link'));box.append(details);}
    host.append(box);
  }
  function renderMap(host,graph,ctx){
    const viewport=el('div','assembly-viewport'),sheet=el('div','assembly-sheet'),canvas=el('div','assembly-canvas'),svg=document.createElementNS(svgNS,'svg');
    viewport.setAttribute('aria-label','拼搭连接图，可拖动卡片或点击端口');viewport.tabIndex=0;svg.classList.add('assembly-wires');canvas.append(svg);sheet.append(canvas);viewport.append(sheet);host.append(viewport);
    const {points,width,height}=layoutAssemblyDiagram(graph,ctx),ends=new Map(),cards=new Map(),dragged=new Map(),reached=assemblyReachableNodes(graph);let reroute=()=>{};
    canvas.style.width=`${width}px`;canvas.style.height=`${height}px`;canvas.style.transform=`scale(${zoom})`;sheet.style.width=`${width*zoom}px`;sheet.style.height=`${height*zoom}px`;svg.setAttribute('width',width);svg.setAttribute('height',height);
    for(const node of ctx.nodes.values()){
      const card=el('article',`assembly-node${node.host?' is-host':''}${selectedNode===node.id?' is-current':''}${!reached.has(node.id)?' is-detached':''}`);card.dataset.assemblyNode=node.id;const point=points.get(node.id);card.style.left=`${point[0]}px`;card.style.top=`${point[1]}px`;cards.set(node.id,{card,point});
      const handle=el('button','assembly-node-handle',shortName(node));handle.type='button';handle.title=node.name+' · 拖动卡片，方向键移动';handle.setAttribute('aria-label',`移动 ${node.name}`);card.append(handle);
      const role=node.host?'主控':node.instance?.binding?'逻辑 UART1 输入':node.profile?.bridge?.kind==='chain'?'Chain · 串接':node.profile?.bridge?.kind==='passive'?'Hub · 分支':node.profile?.bridge?.kind==='i2c-mux'?'I²C 多路器':'配件';card.append(el('span','assembly-node-role',`${role}${!reached.has(node.id)?' · 未接主控':''}`));
      for(const port of assemblyDisplayPorts(node)){
        const end={nodeId:node.id,portId:port.id},used=!port.displayOnly&&assemblyOccupant(graph,end),button=el('button',`assembly-port ${port.direction==='out'?'is-out':port.direction==='in'?'is-in':'is-unknown'}${used?' is-used':''}${same(selected,end)?' is-selected':''}`);
        button.type='button';button.dataset.assemblyPort=port.id;button.setAttribute('aria-pressed',String(same(selected,end)));button.setAttribute('aria-label',`${shortName(node)} · ${portName(node,port)} · ${port.connector||port.type||'未知接口'}${used?' · 已占用':''}`);button.title=port.displayOnly?'接口信息':used?'已连接；点击更换配件或端口':port.direction==='out'?'点击选择配件':'点击选择上游连接';
        button.append(el('span','assembly-port-dot',port.direction==='out'?'+':port.direction==='in'?'•':'i'),el('span','assembly-port-name',portName(node,port)),el('span','assembly-port-type',port.connector||port.type||'待核对'));button.onclick=()=>choosePort(end,port);card.append(button);
        const reserved=reservedPinNames(node.host?node.definition?.interfaces?.find(item=>item.id===port.id):port);if(reserved.length){const notice=el('p','helper','内部占用，不可外接');notice.append(document.createTextNode(': '+reserved.join(' / ')));card.append(notice);}
        if(!port.displayOnly)ends.set(node.id+'/'+port.id,{button,point,port});
      }
      if(!node.ports.length&&!node.instance?.binding)card.append(el('p','helper','端口资料待补齐'));
      const footer=el('div','assembly-node-footer');
      if(!node.host){const inspect=el('button','text-link','管理');inspect.type='button';inspect.onclick=()=>{resetSelection();selectedNode=node.id;render();};footer.append(inspect);}
      else footer.append(el('span','',node.definition?.sku||''));card.append(footer);
      const move=(x,y)=>command({type:'position',id:node.id,position:[Math.max(0,Math.min(9500,x)),Math.max(0,Math.min(9500,y))]});
      handle.onkeydown=event=>{const delta={ArrowLeft:[-20,0],ArrowRight:[20,0],ArrowUp:[0,-20],ArrowDown:[0,20]}[event.key];if(delta){event.preventDefault();void run(()=>move(point[0]+delta[0],point[1]+delta[1]));}};
      handle.onpointerdown=event=>{if(event.button!==0||!canEdit()||busy)return;event.preventDefault();handle.setPointerCapture(event.pointerId);const x=event.clientX,y=event.clientY;let dx=0,dy=0;const moving=e=>{dx=(e.clientX-x)/zoom;dy=(e.clientY-y)/zoom;card.style.transform=`translate(${dx}px,${dy}px)`;dragged.set(node.id,[dx,dy]);reroute();};const cleanup=e=>{handle.removeEventListener('pointermove',moving);handle.removeEventListener('pointerup',end);handle.removeEventListener('pointercancel',cancel);if(handle.hasPointerCapture(e.pointerId))handle.releasePointerCapture(e.pointerId);};const end=e=>{cleanup(e);if(Math.abs(dx)+Math.abs(dy)>3)void run(()=>move(point[0]+dx,point[1]+dy));else{card.style.transform='';dragged.delete(node.id);reroute();}};const cancel=e=>{cleanup(e);card.style.transform='';dragged.delete(node.id);reroute();};handle.addEventListener('pointermove',moving);handle.addEventListener('pointerup',end);handle.addEventListener('pointercancel',cancel);};canvas.append(card);
    }
    const defs=document.createElementNS(svgNS,'defs');svg.append(defs);
    for(const kind of ['cable','direct','stack','bridge']){
      const marker=document.createElementNS(svgNS,'marker');marker.id=`assembly-direction-${kind}`;for(const [key,value]of Object.entries({viewBox:'0 0 8 6',refX:8,refY:3,markerWidth:7,markerHeight:6,orient:'auto',markerUnits:'userSpaceOnUse'}))marker.setAttribute(key,value);
      const arrow=document.createElementNS(svgNS,'path');arrow.setAttribute('d','M 0 0 L 8 3 L 0 6 Z');arrow.setAttribute('fill',({cable:'#639480',direct:'#7e829c',stack:'#7d8ea6',bridge:'#7e8cbd'})[kind]);marker.append(arrow);defs.append(marker);
    }
    const wires=[];
    for(const [index,link]of graph.links.entries()){
      const group=document.createElementNS(svgNS,'g'),path=document.createElementNS(svgNS,'path'),hit=document.createElementNS(svgNS,'path'),label=document.createElementNS(svgNS,'text');
      group.classList.add('assembly-wire-group',`is-${link.kind}`);if(selectedLink===link.id)group.classList.add('is-selected');path.classList.add('assembly-wire',`is-${link.kind}`);hit.classList.add('assembly-wire-hit');hit.setAttribute('aria-hidden','true');
      if(!link.a||!link.b)path.classList.add('is-loose');else path.setAttribute('marker-end',`url(#assembly-direction-${link.kind})`);
      if(selectedLink===link.id)path.classList.add('is-selected');path.setAttribute('tabindex','0');path.setAttribute('role','button');path.setAttribute('aria-label',`${assemblyKindLabel(link.kind)} ${link.id}`);
      const focus=()=>{resetSelection();selectedLink=link.id;render();};path.onclick=hit.onclick=focus;path.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();focus();}};
      const title=document.createElementNS(svgNS,'title');title.textContent=assemblyKindLabel(link.kind);group.append(title,hit,path);label.textContent=assemblyKindLabel(link.kind);label.classList.add('assembly-wire-label');group.append(label);
      let circle=null;if(!link.a||!link.b){circle=document.createElementNS(svgNS,'circle');circle.setAttribute('r','5');circle.classList.add('assembly-loose-end');group.append(circle);}
      svg.append(group);wires.push({link,index,path,hit,label,circle,group});
    }
    reroute=()=>{
      let right=width,bottom=height;
      const positions=new Map();for(const [name,{button,point,port}]of ends){const delta=dragged.get(name.slice(0,name.lastIndexOf('/')))||[0,0];positions.set(name,[point[0]+delta[0]+(port.direction==='out'?ASSEMBLY_CARD_WIDTH:0),point[1]+delta[1]+button.offsetTop+button.offsetHeight/2]);}
      const box=id=>{const value=cards.get(id);if(!value)return;const delta=dragged.get(id)||[0,0];return {left:value.point[0]+delta[0],right:value.point[0]+delta[0]+ASSEMBLY_CARD_WIDTH,bottom:value.point[1]+delta[1]+value.card.offsetHeight};};
      for(const {link,index,path,hit,label,circle,group}of wires){
        const a=link.a&&positions.get(link.a.nodeId+'/'+link.a.portId),b=link.b&&positions.get(link.b.nodeId+'/'+link.b.portId);group.style.display=a||b?'':'none';if(!a&&!b)continue;
        const route=assemblyWireRoute(a,b,{lane:index,sourceBox:box(link.a?.nodeId),targetBox:box(link.b?.nodeId)});right=Math.max(right,route.bounds.right+24);bottom=Math.max(bottom,route.bounds.bottom+24);path.setAttribute('d',route.d);hit.setAttribute('d',route.d);label.setAttribute('x',route.label[0]);label.setAttribute('y',route.label[1]);
        if(circle){const loose=a?route.finish:route.start;circle.setAttribute('cx',loose[0]);circle.setAttribute('cy',loose[1]);}
      }
      for(const {card,point}of cards.values()){const delta=dragged.get(card.dataset.assemblyNode)||[0,0];right=Math.max(right,point[0]+delta[0]+ASSEMBLY_CARD_WIDTH+24);bottom=Math.max(bottom,point[1]+delta[1]+card.offsetHeight+24);}
      canvas.style.width=`${right}px`;canvas.style.height=`${bottom}px`;svg.setAttribute('width',right);svg.setAttribute('height',bottom);sheet.style.width=`${right*zoom}px`;sheet.style.height=`${bottom*zoom}px`;
    };reroute();
    viewport.scrollLeft=scroll[0];viewport.scrollTop=scroll[1];viewport.onscroll=()=>{scroll=[viewport.scrollLeft,viewport.scrollTop];onViewChange();};
    viewport.addEventListener('keydown',e=>{if(e.target===viewport&&e.key==='Escape'){closePane();}});
    return {viewport,width,height};
  }
  function renderDetails(host,graph,ctx){
    const link=graph.links.find(l=>l.id===selectedLink),node=ctx.nodes.get(selectedNode);
    if(link){const box=pane(assemblyKindLabel(link.kind));box.dataset.linkId=link.id;const label=end=>end?`${shortName(ctx.nodes.get(end.nodeId))} · ${end.portId}`:'○ 悬空端';box.append(el('p','',`${label(link.a)} → ${label(link.b)}`));
      for(const side of ['a','b']){if(link.kind==='cable'&&link[side])box.append(actionButton(`拔下${side==='a'?'输出':'输入'}端`,()=>command({type:'unplug',id:link.id,side}),'button'));box.append(actionButton(`${link[side]?'更换':'重接'}${side==='a'?'输出':'输入'}端`,()=>{resetSelection();pending={id:link.id,side};},'button'));}
      box.append(actionButton(link.kind==='cable'?'删除线缆':'拆开装配',()=>command({type:'delete-link',id:link.id}),'text-link'));host.append(box);
    }else if(node&&!node.host&&!selected&&!picker&&!portBrowser){const box=pane(shortName(node));box.append(el('p','helper','更换端口会保留设备；移除设备不会自动短接下游。'));if(node.definition?.model?.id==='uart-nmea')box.append(actionButton(node.instance.binding?'停止逻辑 UART 注入':'启用逻辑 UART 输入',()=>command({type:'binding',id:node.id,enabled:!node.instance.binding}),'button'));if(!node.instance.binding)box.append(actionButton('连接 / 换口',()=>openPicker(node.id),'button'));box.append(actionButton('移除配件',()=>{selectedNode=null;return command({type:'remove',id:node.id});},'text-link'));host.append(box);}
  }
  function render(){
    if(disposed)return;onViewChange();
    const old=body.querySelector('.assembly-viewport');if(old)scroll=[old.scrollLeft,old.scrollTop];
    if(loading){body.replaceChildren(el('p','helper','正在读取连接资料…'));return;}
    const {scene,graph,ctx}=current();if(productId!==scene.productId){history.clear();appliedWiring=undefined;resetSelection();selectedNode=null;productId=scene.productId;scroll=[0,0];zoom=1;}
    if(graph.revision===graph.appliedRevision)appliedWiring=wiringOf(graph);
    if(selected&&!ctx.nodes.has(selected.nodeId))resetSelection();
    editControls.clear();body.replaceChildren();
    const tools=el('div','assembly-toolbar');
    const undo=actionButton('↶ 撤销',()=>stepHistory('undo'),'button secondary',{disabled:!history.canUndo});
    const redo=actionButton('↷ 重做',()=>stepHistory('redo'),'button secondary',{disabled:!history.canRedo});
    const arrange=actionButton('整理',()=>{scroll=[0,0];resetSelection();return command({type:'arrange'});});arrange.title='整理布局';
    tools.append(undo,redo,arrange);const zoomControls=el('div','assembly-zoom');for(const [label,delta]of [['−',-.1],['+',.1]]){const button=el('button','button tiny',label);button.type='button';button.setAttribute('aria-label',delta>0?'放大连接图':'缩小连接图');button.onclick=()=>{zoom=Math.max(.35,Math.min(1.5,zoom+delta));render();};zoomControls.append(button);}const fit=el('button','button tiny',`${Math.round(zoom*100)}%`);fit.type='button';fit.setAttribute('aria-label','适合连接图宽度');fit.onclick=()=>{const layout=layoutAssemblyDiagram(graph,ctx),view=body.querySelector('.assembly-viewport');zoom=Math.max(.35,Math.min(1,(view.clientWidth-12)/layout.width));scroll=[0,0];render();};zoomControls.append(fit);tools.append(zoomControls);body.append(tools);
    const reached=assemblyReachableNodes(graph),detached=graph.devices.filter(d=>!reached.has(d.id)).length,stats=el('div','assembly-stats');stats.append(el('span','',`${graph.devices.length} 件配件 · ${graph.links.length} 个连接${detached?` · ${detached} 件未接主控`:''}`));body.append(stats);
    const hint=el('p','assembly-hint',pending?`选择新的${pending.side==='a'?'上游':'配件'}端口，原连接会保留到确认。`:'点击接口选配件 · 拖动卡片整理 · 点击连线编辑');body.append(hint);
    renderMap(body,graph,ctx);renderPortBrowser(body);renderPicker(body);renderDetails(body,graph,ctx);
    if(selected||pending||picker){const cancel=el('button','assembly-cancel-selection','取消选口');cancel.type='button';cancel.onclick=closePane;body.append(cancel);}
    const statusBar=el('div','assembly-status-bar');statusBar.append(el('span','',graph.appliedRevision!==graph.revision?'预览已更新 · 接线待应用':'接口位置与固件支持分别核对'));const runtime=el('details','assembly-runtime-details');runtime.append(el('summary','','运行接线'));
    const diagnosis=assemblyDiagnostics(graph,ctx),errors=diagnosis.diagnostics.filter(d=>d.severity==='error');if(errors.length){const notes=el('details','assembly-diagnostics');notes.append(el('summary','',`${errors.length} 项电气或拓扑提示`));for(const diagnostic of errors)notes.append(el('p','helper',`${diagnostic.code}: ${diagnostic.message}`));runtime.append(notes);}
    runtime.append(el('p','helper','3D 连线会自动预览；虚线端点表示位置待标定。应用接线会重新配置设备，需重新启动固件，不清空 Flash 或 TF。未实现的传输仍保留为外观。'));
    const changed=graph.appliedRevision!==graph.revision;
    const applyButton=el('button',review&&changed?'button primary':'button','应用接线到运行设备');
    applyButton.type='button';applyButton.dataset.assemblyApply='';applyButton.onclick=requestApply;
    applyButton.disabled=!changed;if(changed)editControls.add(applyButton);
    if(review&&changed)tools.append(applyButton);else runtime.append(applyButton);
    if(graph.devices.length)runtime.append(actionButton('清空拼搭',()=>{selectedNode=null;return command({type:'clear'});},'text-link'));
    statusBar.append(runtime);body.append(statusBar);refreshControls();
  }
  async function addDevice(catalogId,options={}){
    const {scene,catalog,graph}=current(),definition=getDefinitions().find(d=>d.id===catalogId);if(!definition)throw Error('请先选择配件。');
    const device=assemblyDevice(definition,`accessory-${Date.now().toString(36)}-${++sequence}`,options.target);
    const result=options.target?addAssemblyDeviceAtPort(graph,device,options.target,scene,catalog,connections,options):addAssemblyDevice(graph,device,scene,catalog,connections);
    await commit(result.graph,{localDefinition:catalogId.startsWith('local:')?definition:undefined});render();
    if(!result.automatic&&!device.binding)openPicker(device.id);
    onMessage(device.binding?'逻辑 UART 输入已加入草稿，尚未应用。':result.automatic?'已在草稿中自动接线，尚未应用到运行设备。':'配件已加入草稿，请在接线图中选择端口。');
    requestAnimationFrame(()=>{const node=body.querySelector(`[data-assembly-node="${device.id}"]`);const viewport=body.querySelector('.assembly-viewport');if(node&&viewport){viewport.scrollTop=Math.max(0,node.offsetTop*zoom-20);viewport.scrollLeft=Math.max(0,node.offsetLeft*zoom-20);}node?.querySelector('.assembly-port.is-out,.assembly-node-handle')?.focus({preventScroll:true});});
    return {id:device.id,automatic:result.automatic,candidates:result.candidates.length};
  }
  ready=(async()=>{try{const response=await fetch(new URL('./catalog/accessory-connections.json',import.meta.url));if(!response.ok)throw Error(`连接资料 HTTP ${response.status}`);const text=await response.text();if(text.length>8*1024*1024)throw Error('连接资料超出 8 MiB。');connections=JSON.parse(text);try{const response=await fetch(new URL('./catalog/accessory-audit.json',import.meta.url));if(response.ok){const text=await response.text();if(text.length<=8*1024*1024)connections.audit=JSON.parse(text);}}catch{}}catch(error){onMessage(`连接资料未加载，暂按显式接口编辑：${error.message}`);}finally{loading=false;render();}})();
  css.addEventListener('load',()=>{if(!loading)render();},{once:true});
  return {ready,render,refreshControls,
    accessoryPreview(){
      const {scene,catalog,graph,ctx}=current();
      const snapshot={scene,catalog,graph,connections};
      return {product:ctx.product, pending:loading?ready:null, inspect:item=>previewAccessory(snapshot,item)};
    },
    resetHistory(){history.clear();appliedWiring=undefined;resetSelection();render();},
    bindWiringReview(button,confirm){
      review={button,confirm};button.addEventListener('click',requestApply);render();
      return ()=>{button.removeEventListener('click',requestApply);review=null;};
    },
    getViewState(){const view=body.querySelector('.assembly-viewport');return {expanded:dialog.open,zoom,scroll:view?[view.scrollLeft,view.scrollTop]:[...scroll],selectedNode,selectedLink,selected:selected?{...selected}:null,browser:portBrowser&&!portBrowser.info?{brand:portBrowser.brand,group:portBrowser.group,query:portBrowser.query}:null};},
    async restoreViewState(value){await ready;if(!value||typeof value.expanded!=='boolean'||!Number.isFinite(value.zoom)||value.zoom<.35||value.zoom>1.5||!Array.isArray(value.scroll)||value.scroll.length!==2||value.scroll.some(n=>!Number.isFinite(n)||n<0||n>1000000))return;const {ctx,graph}=current();zoom=value.zoom;resetSelection({notify:false});selectedNode=ctx.nodes.has(value.selectedNode)?value.selectedNode:null;selectedLink=graph.links.some(link=>link.id===value.selectedLink)?value.selectedLink:null;const selectedNodeObj=value.selected?ctx.nodes.get(value.selected.nodeId):null,selectedDisplayPort=selectedNodeObj?assemblyDisplayPorts(selectedNodeObj).find(port=>port.id===value.selected.portId):null;if(value.selected&&selectedDisplayPort)choosePort(value.selected,selectedDisplayPort,{focus:false});else onSelectionChange(null,{focus:false});if(portBrowser&&value.browser)for(const key of ['brand','group','query'])if(typeof value.browser[key]==='string'&&value.browser[key].length<=120)portBrowser[key]=value.browser[key];setExpanded(value.expanded);render();scroll=[...value.scroll];const view=body.querySelector('.assembly-viewport');if(view){view.scrollLeft=scroll[0];view.scrollTop=scroll[1];}},
    async add(catalogId,options={}){await ready;return enqueue(()=>addDevice(catalogId,options));},
    async edit(value){await ready;await enqueue(()=>command(value));return this.observe();},
    observe(){const {graph,ctx}=current();return {graph:structuredClone(graph),ports:[...ctx.nodes.values()].map(n=>({id:n.id,name:n.name,ports:structuredClone(n.ports)})),pending:graph.revision!==graph.appliedRevision};},
    presentation(){const {graph,ctx}=current();return {graph:structuredClone(graph),ports:[...ctx.nodes.values()].map(n=>({id:n.id,name:n.name,host:!!n.host,ports:structuredClone(assemblyDisplayPorts(n))}))};},
    async undo(){await enqueue(()=>stepHistory('undo'));return this.observe();},
    async apply({onApply:apply=onApply}={}){await ready;const next=await enqueue(()=>{const {scene,graph,catalog}=current();return projectAssemblyScene(scene,graph,catalog);});await apply(next);return this.observe();},
    visuals(){return current().graph.devices;},families(){return connections.audit?.listings||[];},
    dispose(){disposed=true;if(dialog.open)dialog.close();if(previousOverflow!==null)document.documentElement.style.overflow=previousOverflow;dialog.remove();root.remove();css.remove();},
  };
}
