import {HOST_NODE,initialAssembly,assemblyContext,assemblyPair,assemblyPort,assemblyOccupant,assemblyCandidates,editAssembly,addAssemblyDevice,createAssemblyHistory,assemblyKindLabel,assemblyDiagnostics} from './assembly.js';
import {projectAssemblyScene} from './assembly-runtime.js';
const svgNS='http://www.w3.org/2000/svg';
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const same=(a,b)=>a?.nodeId===b?.nodeId&&a?.portId===b?.portId;

export function mountAssemblyWorkbench({container,getScene,getCatalog,getDefinitions,onUpdate,onApply,onError,onMessage}) {
  if(!container)return null;
  const css=el('link');css.rel='stylesheet';css.href=new URL('./assembly.css',import.meta.url);document.head.append(css);
  const root=el('section','assembly-workbench'),heading=el('div','assembly-heading'),body=el('div','assembly-body'),history=createAssemblyHistory();
  root.id='assembly-workbench';heading.append(el('h3','','拼搭与连线'));
  const expand=el('button','text-link','展开拼搭 ↗');expand.type='button';heading.append(expand);root.append(heading,body);container.append(root);
  const dialog=el('dialog','assembly-dialog'),close=el('button','button secondary','收起拼搭');dialog.setAttribute('aria-label','拼搭工作台');dialog.append(close);document.body.append(dialog);
  expand.onclick=()=>{dialog.append(body);dialog.showModal();};const collapse=()=>root.append(body);close.onclick=()=>dialog.close();dialog.addEventListener('close',collapse);
  let connections={},selected=null,pending=null,picker=null,productId='',sequence=0,loading=true,busy=false,ready,queue=Promise.resolve();
  const enqueue=callback=>{const task=queue.then(callback);queue=task.catch(()=>{});return task;};
  const run=async callback=>{if(busy)return;busy=true;try{await ready;await enqueue(callback);}catch(e){onError(e);}finally{busy=false;render();}};
  const current=()=>{const scene=getScene(),catalog={...getCatalog(),accessories:getDefinitions()};const graph=initialAssembly(scene,catalog,connections);return {scene,catalog,graph,ctx:assemblyContext({...scene,assembly:graph},catalog,connections)};};
  const id=()=>`wire:${Date.now().toString(36)}:${++sequence}`;
  async function commit(next,{record=true,localDefinition}={}){const before=current().graph;if(!record)next={...next,revision:before.revision+1,appliedRevision:before.appliedRevision};await onUpdate(next,localDefinition);if(record)history.push(before);selected=null;pending=null;picker=null;render();}
  async function command(value){const {graph,ctx}=current();await commit(editAssembly(graph,value,ctx));}
  function actionButton(text,callback,cls='button secondary'){const button=el('button',cls,text);button.type='button';button.onclick=()=>void run(callback);return button;}
  async function connect(a,b,{linkId,kind,replace=false}={}){
    const {ctx}=current(),match=assemblyPair(ctx,a,b);if(!match.allowed)throw Error(match.reasons.join(' '));
    await command({type:'connect',id:linkId||id(),kind:kind||match.kinds[0],a,b,replace});
    onMessage(replace?'已替换连接；旧配件和参数已保留，可撤销。':'连接已保存。');
  }
  function propose(a,b,{linkId,kind}={}){
    const {graph,ctx}=current(),match=assemblyPair(ctx,a,b);if(!match.allowed){onMessage(match.reasons.join(' '));return;}
    const occupied=[a,b].some(end=>assemblyOccupant(graph,end,linkId));
    picker={pairs:[{a,b,...match,occupied,name:`${ctx.nodes.get(a.nodeId).name} · ${a.portId} → ${ctx.nodes.get(b.nodeId).name} · ${b.portId}`}],linkId,kind,occupied};render();
  }
  function choosePort(end){
    const {graph,ctx}=current();
    if(pending){const link=graph.links.find(l=>l.id===pending.id);if(!link)return;const a=pending.side==='a'?end:link.a,b=pending.side==='b'?end:link.b;if(a&&b)propose(a,b,{linkId:link.id,kind:link.kind});return;}
    if(!selected){selected=end;render();return;}
    if(same(selected,end)){selected=null;render();return;}
    const first=assemblyPort(ctx,selected),a=first?.direction==='out'?selected:end,b=first?.direction==='out'?end:selected;
    propose(a,b);
  }
  function openPicker(nodeId){const {graph,ctx}=current();picker={pairs:assemblyCandidates(graph,ctx,nodeId),nodeId};selected=null;pending=null;render();}
  function renderPicker(host){
    if(!picker)return;
    const box=el('section','assembly-picker');box.setAttribute('aria-label','选择连接位置');
    box.append(el('h4','',picker.nodeId?'选择连接位置':'确认连接'),el('p','helper',`${picker.pairs.length} 个位置 · 已占用的位置可替换；取消会保留原连接。`));
    if(!picker.pairs.length)box.append(el('p','helper','没有明确匹配的端口。配件保留在未连接区，可点其他端口查看。'));
    for(const pair of picker.pairs){
      const row=el('div','assembly-choice');row.append(el('strong','',pair.name),el('p','helper',pair.status==='draft'?`示意拼搭 · ${pair.reasons.join('；')}`:'接口与已声明信号匹配；3D 插合及客体行为单独核对。'));
      const occupied=pair.occupied||pair.own;
      if(occupied)row.append(el('span','assembly-occupied','已占用 · 原配件保留为未连接'));
      for(const kind of picker.kind?[picker.kind]:pair.kinds)row.append(actionButton(`${occupied?'替换并':''}${assemblyKindLabel(kind)}`,()=>connect(pair.a,pair.b,{linkId:picker.linkId,kind,replace:!!occupied}),occupied?'button assembly-replace':'button'));
      box.append(row);
    }
    box.append(actionButton('取消',()=>{picker=null;pending=null;selected=null;}));host.append(box);
  }
  function renderMap(host,graph,ctx){
    const viewport=el('div','assembly-viewport'),canvas=el('div','assembly-canvas'),svg=document.createElementNS(svgNS,'svg');
    viewport.setAttribute('aria-label','拼搭连接图，可拖动卡片或点击端口');viewport.tabIndex=0;svg.classList.add('assembly-wires');canvas.append(svg);viewport.append(canvas);host.append(viewport);
    const positions=new Map(),ends=new Map(),portButtons=new Map(),nodes=[...ctx.nodes.values()];
    const depths=new Map([[HOST_NODE,0]]);for(let round=0;round<nodes.length;round++)for(const l of graph.links)if(l.a&&l.b&&depths.has(l.a.nodeId)&&!depths.has(l.b.nodeId))depths.set(l.b.nodeId,depths.get(l.a.nodeId)+1);
    const rows=new Map();let maxX=600,maxY=280;
    for(const node of nodes){const col=depths.get(node.id)??0,y=rows.get(col)||24,height=110+node.ports.length*34+Math.ceil(node.name.length/27)*18;rows.set(col,y+height+28);const point=graph.positions?.[node.id]||[24+col*258,y];positions.set(node.id,point);maxX=Math.max(maxX,point[0]+250);maxY=Math.max(maxY,point[1]+height+28);}
    canvas.style.width=`${maxX}px`;canvas.style.height=`${maxY}px`;svg.setAttribute('width',maxX);svg.setAttribute('height',maxY);
    for(const node of nodes){
      const card=el('article',`assembly-node${node.host?' is-host':''}`);card.dataset.assemblyNode=node.id;const point=positions.get(node.id);card.style.left=`${point[0]}px`;card.style.top=`${point[1]}px`;
      const handle=el('button','assembly-node-handle',node.name);handle.type='button';handle.title='拖动卡片，或用方向键移动';handle.setAttribute('aria-label',`移动 ${node.name}`);card.append(handle);
      const kind=node.host?'主控':node.instance?.binding?'逻辑 UART1 输入 · 无物理线缆':node.profile?.bridge?.kind==='chain'?'Chain · 定向串接':node.profile?.bridge?.kind==='passive'?'Hub · 并联分支':node.profile?.bridge?.kind==='i2c-mux'?'I²C 多路器':'配件';card.append(el('span','assembly-node-role',kind));
      for(const [index,port] of node.ports.entries()){
        const end={nodeId:node.id,portId:port.id},used=assemblyOccupant(graph,end),button=el('button',`assembly-port ${port.direction==='out'?'is-out':port.direction==='in'?'is-in':'is-unknown'}${used?' is-used':''}${same(selected,end)?' is-selected':''}`,`${port.direction==='out'?'●':port.direction==='in'?'○':'?'} ${port.name||port.id} · ${port.connector||'未知接口'}${port.direction==='unknown'?' · 角色待核对':''}`);
        button.type='button';button.dataset.assemblyPort=port.id;button.setAttribute('aria-pressed',String(same(selected,end)));button.title=used?'已占用，可选择替换':'点击开始连接';button.onclick=()=>choosePort(end);card.append(button);
        portButtons.set(`${node.id}/${port.id}`,{button,card,point,port});
      }
      if(!node.ports.length&&!node.instance?.binding)card.append(el('p','helper','端口资料待补齐'));
      if(!node.host&&!node.instance?.binding)card.append(actionButton('连接 / 换口',()=>openPicker(node.id),'text-link'));
      const move=(x,y)=>command({type:'position',id:node.id,position:[Math.max(0,Math.min(9500,x)),Math.max(0,Math.min(9500,y))]});
      handle.onkeydown=event=>{const delta={ArrowLeft:[-20,0],ArrowRight:[20,0],ArrowUp:[0,-20],ArrowDown:[0,20]}[event.key];if(delta){event.preventDefault();void run(()=>move(point[0]+delta[0],point[1]+delta[1]));}};
      handle.onpointerdown=event=>{if(event.button!==0)return;event.preventDefault();handle.setPointerCapture(event.pointerId);const x=event.clientX,y=event.clientY;let dx=0,dy=0;const moving=e=>{dx=e.clientX-x;dy=e.clientY-y;card.style.transform=`translate(${dx}px,${dy}px)`;};const end=e=>{handle.removeEventListener('pointermove',moving);handle.removeEventListener('pointerup',end);handle.removeEventListener('pointercancel',cancel);if(handle.hasPointerCapture(e.pointerId))handle.releasePointerCapture(e.pointerId);if(Math.abs(dx)+Math.abs(dy)>3)void run(()=>move(point[0]+dx,point[1]+dy));};const cancel=()=>{card.style.transform='';handle.removeEventListener('pointermove',moving);handle.removeEventListener('pointerup',end);handle.removeEventListener('pointercancel',cancel);};handle.addEventListener('pointermove',moving);handle.addEventListener('pointerup',end);handle.addEventListener('pointercancel',cancel);};
      canvas.append(card);
    }
    for(const [name,{button,point,port}] of portButtons)ends.set(name,[point[0]+(port.direction==='out'?224:0),point[1]+button.offsetTop+button.offsetHeight/2]);
    for(const link of graph.links){
      const a=link.a&&ends.get(`${link.a.nodeId}/${link.a.portId}`),b=link.b&&ends.get(`${link.b.nodeId}/${link.b.portId}`);if(!a&&!b)continue;
      const start=a||[b[0]-65,b[1]+45],finish=b||[a[0]+65,a[1]+45],path=document.createElementNS(svgNS,'path');
      const middle=(start[0]+finish[0])/2;path.setAttribute('d',`M ${start} C ${middle},${start[1]} ${middle},${finish[1]} ${finish}`);path.classList.add('assembly-wire',`is-${link.kind}`);if(!a||!b)path.classList.add('is-loose');path.setAttribute('tabindex','0');path.setAttribute('role','button');path.setAttribute('aria-label',`${assemblyKindLabel(link.kind)} ${link.id}`);const focus=()=>body.querySelector(`[data-link-id="${link.id}"]`)?.scrollIntoView({block:'nearest'});path.onclick=focus;path.onkeydown=e=>{if(e.key==='Enter')focus();};svg.append(path);
      if(!a||!b){const circle=document.createElementNS(svgNS,'circle');circle.setAttribute('cx',a?finish[0]:start[0]);circle.setAttribute('cy',a?finish[1]:start[1]);circle.setAttribute('r','6');circle.classList.add('assembly-loose-end');svg.append(circle);}
    }
  }
  function render(){
    if(loading){body.replaceChildren(el('p','helper','正在读取连接资料…'));return;}
    const {scene,graph,ctx}=current();if(productId!==scene.productId){history.clear();selected=null;picker=null;pending=null;productId=scene.productId;}
    body.replaceChildren();const tools=el('div','assembly-toolbar'),undo=actionButton('↶ 撤销',async()=>{const next=history.undo(graph);if(next)await commit(next,{record:false});}),redo=actionButton('↷ 重做',async()=>{const next=history.redo(graph);if(next)await commit(next,{record:false});});undo.disabled=!history.canUndo;redo.disabled=!history.canRedo;tools.append(undo,redo,actionButton('整理布局',()=>{const next=structuredClone(graph);next.positions={};next.revision++;if(graph.appliedRevision===graph.revision)next.appliedRevision=next.revision;return commit(next);}));body.append(tools);
    const connected=new Set(graph.links.filter(l=>l.a&&l.b).map(l=>l.b.nodeId));
    body.append(el('p','assembly-stats',`${graph.devices.length} 件配件 · ${graph.links.length} 个连接 · ${graph.devices.filter(d=>!connected.has(d.id)).length} 件未连接`));
    body.append(el('p','helper',pending?`正在更换${pending.side==='a'?'输出':'输入'}端：点击图中目标端口。`:selected?'已选端口：再点另一设备的端口，确认连接。':'点一个输出口，再点配件输入口。卡片可拖动；直插、堆叠、Chain 桥接与线缆使用各自标记。'));
    body.append(el('p','assembly-boundary','这里编辑的是连接草稿。图中直插与堆叠为拓扑示意；未核准装配坐标的组合不会在 3D 中假装插合。'));
    if(selected||pending)body.append(actionButton('取消选口',()=>{selected=null;pending=null;picker=null;},'text-link'));
    renderPicker(body);renderMap(body,graph,ctx);
    const diagnosis=assemblyDiagnostics(graph,ctx);
    const errors=diagnosis.diagnostics.filter(d=>d.severity==='error');
    if(errors.length){const notes=el('details','assembly-diagnostics');notes.append(el('summary','',`${errors.length} 项电气或拓扑问题 · 草稿仍保留`));for(const diagnostic of errors)notes.append(el('p','helper',`${diagnostic.code}: ${diagnostic.message}`));body.append(notes);}
    const items=el('div','assembly-device-list');
    for(const node of ctx.nodes.values())if(!node.host){const row=el('div','assembly-device-row');row.append(el('strong','',node.name));if(node.definition?.model?.id==='uart-nmea')row.append(actionButton(node.instance.binding?'停止逻辑 UART 注入':'启用逻辑 UART 输入',()=>command({type:'binding',id:node.id,enabled:!node.instance.binding}),'text-link'));if(!node.instance.binding)row.append(actionButton(connected.has(node.id)?'换口 / 替换':'选择连接位置',()=>openPicker(node.id),'text-link'));row.append(actionButton('移除',()=>command({type:'remove',id:node.id}),'text-link'));items.append(row);}body.append(items);
    const links=el('div','assembly-link-list');
    const projected=projectAssemblyScene(scene,graph,getCatalog());
    for(const link of graph.links){const row=el('article','assembly-link');row.dataset.linkId=link.id;const label=end=>end?`${ctx.nodes.get(end.nodeId)?.name||end.nodeId} · ${end.portId}`:'○ 悬空端';row.append(el('strong','',assemblyKindLabel(link.kind)),el('p','',`${label(link.a)} → ${label(link.b)}`));
      const match=link.a&&link.b?assemblyPair(ctx,link.a,link.b):null;row.append(el('p','helper',match?match.allowed?(match.status==='draft'?`接口草稿 · ${match.reasons.join('；')}`:'已声明接口与信号匹配；未核准 3D 插合'):`连接资料变化：${match.reasons.join('；')}`:'线缆保留在场景中，点击“重接”选择新端口。'));
      const route=projected.accessories.find(d=>d.id===link.b?.nodeId)?.wiring,applied=scene.accessories.find(d=>d.id===link.b?.nodeId)?.wiring;
      row.append(el('p','helper',route?.mode==='physical'?(graph.revision!==graph.appliedRevision||JSON.stringify(route)!==JSON.stringify(applied)?'客体：接线待应用':'客体：已配置部分路由，行为仍由固件驱动'):'客体：尚无传输适配，仅保存连接草稿'));
      for(const side of ['a','b']){if(link.kind==='cable'&&link[side])row.append(actionButton(`拔下${side==='a'?'输出':'输入'}端`,()=>command({type:'unplug',id:link.id,side}),'text-link'));row.append(actionButton(`${link[side]?'更换':'重接'}${side==='a'?'输出':'输入'}端`,()=>{pending={id:link.id,side};picker=null;selected=null;},'text-link'));}
      row.append(actionButton(link.kind==='cable'?'删除线缆':'拆开装配',()=>command({type:'delete-link',id:link.id}),'text-link'));links.append(row);
    }body.append(links);
    const pendingApply=graph.appliedRevision!==graph.revision;body.append(el('p','assembly-apply-note',pendingApply?'接线草稿尚未应用到运行设备。编辑不会中断当前固件。':'已保存的拼搭；客体只接入当前已实现的逐型号路由。'));
    const apply=actionButton('应用接线到运行设备',async()=>{const {scene,graph,catalog}=current();await onApply(projectAssemblyScene(scene,graph,catalog));onMessage('接线已应用；设备已重新配置，点击运行加载固件。未实现的连接保留为外观。');},'button');apply.dataset.assemblyApply='';body.append(apply,el('p','helper','应用会重新配置设备，需重新启动固件；不会清空持久 Flash 或 TF 数据。GPIO / I²C 只接入已有适配，其余为外观连接。'));
  }
  ready=(async()=>{try{const response=await fetch(new URL('./catalog/accessory-connections.json',import.meta.url));if(!response.ok)throw Error(`连接资料 HTTP ${response.status}`);const text=await response.text();if(text.length>8*1024*1024)throw Error('连接资料超出 8 MiB。');connections=JSON.parse(text);try{const response=await fetch(new URL('./catalog/accessory-audit.json',import.meta.url));if(response.ok){const text=await response.text();if(text.length<=8*1024*1024)connections.audit=JSON.parse(text);}}catch{/* Explicit socket editing remains available without browsing categories. */}}catch(error){onMessage(`连接资料未加载，暂按显式接口编辑草稿：${error.message}`);}finally{loading=false;render();}})();
  return {
    ready,render,
    async add(catalogId){await ready;return enqueue(async()=>{const {scene,catalog,graph}=current(),definition=getDefinitions().find(d=>d.id===catalogId);if(!definition)throw Error('请先选择配件。');const device={id:`accessory-${Date.now().toString(36)}-${++sequence}`,catalogId,parameters:structuredClone(definition.parameters||{}),...(definition.model?.id==='uart-nmea'?{binding:'logical-uart1'}:{})};const result=addAssemblyDevice(graph,device,scene,catalog,connections);await commit(result.graph,{localDefinition:catalogId.startsWith('local:')?definition:undefined});if(!result.automatic&&!device.binding)openPicker(device.id);onMessage(device.binding?'已加入逻辑 UART 输入；它不代表物理接线。':result.automatic?'已加入并自动连接到唯一位置，可撤销。':'配件已加入，请选择连接位置。');return {id:device.id,automatic:result.automatic,candidates:result.candidates.length};});},
    async edit(value){await ready;await enqueue(()=>command(value));return this.observe();},
    observe(){const {graph,ctx}=current();return {graph:structuredClone(graph),ports:[...ctx.nodes.values()].map(n=>({id:n.id,name:n.name,ports:structuredClone(n.ports)})),pending:graph.revision!==graph.appliedRevision};},
    async undo(){await enqueue(async()=>{const {graph}=current(),next=history.undo(graph);if(next)await commit(next,{record:false});});return this.observe();},
    async apply(){await enqueue(async()=>{const {scene,graph,catalog}=current();await onApply(projectAssemblyScene(scene,graph,catalog));});return this.observe();},
    visuals(){const {graph}=current();return graph.devices;},
    families(){return connections.audit?.listings||[];},
    dispose(){if(dialog.open)dialog.close();dialog.remove();root.remove();css.remove();},
  };
}
