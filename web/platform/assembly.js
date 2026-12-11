import {reservedPins,withPinReservations} from './external-pins.js';
import {analyzeConnectionTopology} from './connection-topology.js';
import {connectorFamily,connectorForms,isMechanicalConnector,additionalAssemblyPorts,manufacturerAssemblyRestriction,draftPortDirection,unknownRoleConnector} from './assembly-connectors.js';
import {normalizeAssemblyRotation,isAssemblyRotation} from './assembly-transform.js';
// A portable editing graph. It never creates a guest peripheral or assumes that
// equal connector housings imply equal pins, supply direction or mechanical fit.
export const HOST_NODE = 'device:host';
export const ASSEMBLY_LIMITS = {devices:32,links:64};
const copy=value=>structuredClone(value);
const list=value=>Array.isArray(value)?value:[];
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const id=value=>typeof value==='string'&&/^[a-z0-9][a-z0-9:-]{0,79}$/.test(value);
const key=end=>end?`${end.nodeId}/${end.portId}`:'';
const equal=(a,b)=>!!a&&!!b&&key(a)===key(b);
const ignored=new Set(['GPIO','I2C','I²C','SPI','QSPI','SDMMC','UART','I2S','I²S','CAN','RS485','microSD']);
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const labelFor=kind=>({cable:'线缆',direct:'直插',stack:'堆叠',bridge:'Chain 桥接'}[kind]||kind);
export {labelFor as assemblyKindLabel};

export function validateAssemblyShape(value,definitionIds) {
  const errors=[],issue=message=>errors.push({code:'ASSEMBLY',path:'/assembly',message});
  if(!object(value)||Object.keys(value).some(k=>!['schemaVersion','revision','appliedRevision','devices','links','positions','positions3d','rotations3d'].includes(k)))return [{code:'ASSEMBLY',path:'/assembly',message:'Invalid assembly object.'}];
  if(value.schemaVersion!=='1'||!Number.isSafeInteger(value.revision)||value.revision<0)issue('Assembly version/revision is invalid.');
  if(value.appliedRevision!==undefined&&(!Number.isSafeInteger(value.appliedRevision)||value.appliedRevision<0||value.appliedRevision>value.revision))issue('Applied revision is invalid.');
  if(!Array.isArray(value.devices)||value.devices.length>ASSEMBLY_LIMITS.devices)issue('At most 32 assembly devices are allowed.');
  if(!Array.isArray(value.links)||value.links.length>ASSEMBLY_LIMITS.links)issue('At most 64 assembly links are allowed.');
  const ids=new Set([HOST_NODE]);
  for(const device of list(value.devices)){
    if(!object(device)||Object.keys(device).some(k=>!['id','catalogId','parameters','binding'].includes(k))||!id(device.id)||ids.has(device.id)||!id(device.catalogId)||!object(device.parameters)||device.binding!==undefined&&device.binding!=='logical-uart1')issue('Devices require unique ids, catalogId, parameters and an optional logical binding.');
    else {ids.add(device.id);if(definitionIds&&!definitionIds.has(device.catalogId))issue(`Unknown assembly definition: ${device.catalogId}`);}
  }
  const linkIds=new Set(),used=new Set();
  for(const link of list(value.links)){
    if(!object(link)||Object.keys(link).some(k=>!['id','kind','a','b'].includes(k))||!id(link.id)||linkIds.has(link.id)||!['cable','direct','stack','bridge'].includes(link.kind)){issue('Invalid or repeated link.');continue;}
    linkIds.add(link.id);
    for(const end of [link.a,link.b]){
      if(end===null)continue;
      if(!object(end)||Object.keys(end).some(k=>!['nodeId','portId'].includes(k))||!ids.has(end.nodeId)||!id(end.portId)){issue('Invalid link endpoint.');continue;}
      if(used.has(key(end)))issue('A socket can hold only one endpoint.');used.add(key(end));
    }
    if(link.a&&link.b&&link.a.nodeId===link.b.nodeId)issue('A device cannot connect to itself.');
    if(link.kind!=='cable'&&(!link.a||!link.b))issue('Direct mates require both endpoints.');
    if(!link.a&&!link.b)issue('A cable needs at least one attached endpoint.');
  }
  if(value.positions!==undefined){
    if(!object(value.positions)||Object.keys(value.positions).length>33)issue('Invalid layout positions.');
    else for(const [nodeId,point] of Object.entries(value.positions))if(!ids.has(nodeId)||!Array.isArray(point)||point.length!==2||point.some(n=>!Number.isFinite(n)||Math.abs(n)>10000))issue('Invalid layout coordinate.');
  }
  if(value.positions3d!==undefined){
    if(!object(value.positions3d)||Object.keys(value.positions3d).length>33)issue('Invalid 3D layout positions.');
    else for(const [nodeId,point] of Object.entries(value.positions3d))if(!ids.has(nodeId)||!Array.isArray(point)||point.length!==3||point.some(n=>!Number.isFinite(n)||Math.abs(n)>10000))issue('Invalid 3D layout coordinate.');
  }
  if(value.rotations3d!==undefined){
    if(!object(value.rotations3d)||Object.keys(value.rotations3d).length>33)issue('Invalid 3D layout rotations.');
    else for(const [nodeId,rotation] of Object.entries(value.rotations3d))if(!ids.has(nodeId)||!isAssemblyRotation(rotation))issue('Invalid 3D layout quaternion; use a unit xyzw rotation for an existing node.');
  }
  if(!errors.length&&directedCycle(value))issue('Assembly links cannot contain a directed cycle.');
  return errors;
}

/** Combine exact connection profiles, retaining the richer per-port profile.
 * Other brands and local definitions use explicit physical interface declarations
 * as draft sockets. No USB role, generic header pin map, or bus is invented. */
export function assemblyContext(scene,catalog,connections={}) {
  const definitions=new Map([...list(catalog.accessories),...list(scene.localAccessories)].map(d=>[d.id,d]));
  const product=list(catalog.products).find(p=>p.id===scene.productId),nodes=new Map();
  const usedPortIds=nodeId=>list(scene.assembly?.links).flatMap(link=>[link.a,link.b]).filter(end=>end?.nodeId===nodeId).map(end=>end.portId);
  const usedHostPortIds=usedPortIds(HOST_NODE);
  const hostPorts=new Map();
  for(const profile of list(connections.hosts).filter(p=>p.productId===scene.productId||p.id===scene.productId))for(const port of list(profile.ports)){
    const previous=hostPorts.get(port.id);
    if(!previous)hostPorts.set(port.id,{...copy(port),modes:[copy(port)]});
    else {previous.modes.push(copy(port));previous.protocols=[...new Set([...list(previous.protocols),...list(port.protocols)])];if(!list(previous.pins).length&&list(port.pins).length)previous.pins=copy(port.pins);}
  }
  for(const port of list(product?.interfaces))if(port.id&&((port.external===true&&!ignored.has(port.type))||(port.legacyUnmapped===true&&usedHostPortIds.includes(port.id)))){
    if(!hostPorts.has(port.id))hostPorts.set(port.id,{id:port.id,name:port.name,direction:draftPortDirection(port.type,true),connector:port.type,protocols:[],pins:[],sourceIds:port.sourceIds||[],draft:true});
    else if(!hostPorts.get(port.id).connector)hostPorts.get(port.id).connector=port.type;
  }
  for(const port of list(product?.interfaces))if(port.legacyUnmapped===true&&hostPorts.has(port.id)){const legacy=hostPorts.get(port.id);legacy.legacyUnmapped=true;legacy.name=port.name||legacy.name;legacy.replacementPortIds=list(port.replacementPortIds);}
  for(const [id,port]of hostPorts){const facts=product?.interfaces?.find(p=>p.id===id&&p.external===true);hostPorts.set(id,{...withPinReservations(port,facts),...(port.modes?{modes:port.modes.map(mode=>withPinReservations(mode,facts))}:{})});}
  for(const port of hostPorts.values())if(unknownRoleConnector(port.connector)&&!list(port.protocols).length&&!port.powerRole){port.direction='unknown';for(const mode of list(port.modes))mode.direction='unknown';}
  nodes.set(HOST_NODE,{id:HOST_NODE,name:product?.name||scene.productId,definition:product,host:true,ports:[...hostPorts.values()],usedPortIds:usedHostPortIds});
  for(const instance of list(scene.assembly?.devices||scene.accessories)){
    const definition=definitions.get(instance.catalogId),profiles=list(connections.definitions).filter(p=>p.catalogId===instance.catalogId||p.id===instance.catalogId),ports=new Map();
    for(const profile of profiles)for(const port of list(profile.ports))if(!ports.has(port.id)||list(port.pins).length>list(ports.get(port.id).pins).length)ports.set(port.id,{...copy(port),draft:!!profile.coverageDraft});
    if(!ports.size&&definition?.connector?.type)ports.set('in',{id:'in',direction:draftPortDirection(definition.connector.type,false),connector:definition.connector.type,protocols:[],pins:[],draft:true});
    for(const port of ports.values())if(unknownRoleConnector(port.connector)&&!list(port.protocols).length&&!port.powerRole)port.direction='unknown';
    for(const port of additionalAssemblyPorts(definition))ports.set(port.id,port);
    const audit=list(connections.audit?.listings).filter(row=>list(row.catalogIds).includes(instance.catalogId));
    nodes.set(instance.id,{id:instance.id,name:definition?.name||instance.catalogId,definition,instance,ports:instance.binding?[]:[...ports.values()],profile:profiles[0],audit,usedPortIds:usedPortIds(instance.id)});
  }
  return {nodes,definitions,product,connections};
}

export function initialAssembly(scene,catalog,connections) {
  if(scene.assembly)return copy(scene.assembly);
  const graph={schemaVersion:'1',revision:0,appliedRevision:0,devices:scene.accessories.map(({id,catalogId,parameters,wiring})=>({id,catalogId,parameters:copy(parameters),...(wiring?.mode==='logical'?{binding:'logical-uart1'}:{})})),links:[],positions:{}};
  const ctx=assemblyContext({...scene,assembly:graph},catalog,connections);
  for(const instance of scene.accessories){
    if(instance.wiring?.mode!=='physical')continue;
    const upstream=instance.wiring.viaAccessoryId||HOST_NODE,portId=instance.wiring.portId||instance.wiring.interfaceId;
    if(!portId||!ctx.nodes.get(upstream)?.ports.some(p=>p.id===portId)||!ctx.nodes.get(instance.id)?.ports.some(p=>p.id==='in'))continue;
    graph.links.push({id:`legacy:${instance.id}`,kind:'cable',a:{nodeId:upstream,portId},b:{nodeId:instance.id,portId:'in'}});
  }
  return graph;
}

export function assemblyPort(ctx,end){return end&&ctx.nodes.get(end.nodeId)?.ports.find(p=>p.id===end.portId);}
export function assemblyOccupant(graph,end,except){return graph.links.find(link=>link.id!==except&&(equal(link.a,end)||equal(link.b,end)));}

export function assemblyPair(ctx,a,b) {
  let from=assemblyPort(ctx,a);const to=assemblyPort(ctx,b),reasons=[];
  const reject=message=>({allowed:false,status:'incompatible',reasons:[message],kinds:[]});
  if(!from||!to)return reject('端口资料不存在。');
  if(from.legacyUnmapped||to.legacyUnmapped)return reject('旧端口编号尚未对应实体位置，请明确选择新的具名接口；已有连线不会自动重接。');
  from=list(from.modes).find(mode=>list(mode.protocols).some(protocol=>list(to.protocols).includes(protocol)))||from;
  if(reservedPins(from).length||reservedPins(to).length)return reject('部分针脚由内部功能占用，不能外接。');
  if(a.nodeId===b.nodeId)return reject('不能连接同一设备的两个口。');
  if(from.direction==='unknown'||to.direction==='unknown')return reject('端口的主从／供电角色未核实，不能自动配对。');
  if(from.direction!=='out'||to.direction!=='in')return reject('从设备的输出口连接到配件输入口。');
  if(!from.connector||!to.connector)return reject('连接器型号未明确，不能自动匹配。');
  if(connectorFamily(from.connector)!==connectorFamily(to.connector))return reject(`接口不匹配：${from.connector} / ${to.connector}；需要有针序资料的转接器。`);
  if(from.connector!==to.connector)reasons.push('仅映射 Grove 四针连接器族；不继承其他品牌的针序、电压或固件路由');
  const left=list(from.protocols),right=list(to.protocols);
  if(left.length&&right.length&&!left.some(p=>right.includes(p)))return reject('接口形状相同，但协议不匹配。');
  const ranges=[to.supplyRangeV,to.receiveRangeV].filter(Array.isArray);
  if(Number.isFinite(from.voltageV)&&ranges.some(r=>from.voltageV<r[0]||from.voltageV>r[1]))return reject('供电电压超出配件声明范围。');
  if(from.powerRole==='source'&&to.powerRole==='source')return reject('两个电源输出不能直接并接。');
  const node=ctx.nodes.get(b.nodeId),host=ctx.product;
  if(list(node.audit).some(row=>list(row.officialIncompatibilities).some(rule=>rule.hostSku===host?.sku)||list(row.officialPinMaps).some(map=>list(map.blockedHostSkus).includes(host?.sku))))return reject(`官方兼容资料明确列出此配件与 ${host.sku} 不兼容。`);
  const restriction=manufacturerAssemblyRestriction(node,host);if(restriction)return reject(restriction);
  if(!left.length||!right.length)reasons.push('协议或信号用途待核对');
  if(!list(from.pins).length||!list(to.pins).length)reasons.push('逐针映射待核对');
  // Same conductor ids are meaningful only for these explicit pin profiles.
  if(list(from.pins).length&&list(to.pins).length){
    const serial={tx:'rx',rx:'tx','chain-out':'chain-in','chain-in':'chain-out'};
    for(const pin of from.pins){const target=to.pins.find(p=>p.id===pin.id);if(target&&pin.signal&&target.signal&&(serial[pin.signal]||pin.signal)!==target.signal)return reject(`导线 ${pin.id} 信号冲突：${pin.signal} / ${target.signal}。`);}
  }
  if(isMechanicalConnector(from.connector))reasons.push('装配朝向、间隙及供电方向待逐型号核对');
  if(!from.sourceIds?.length||!to.sourceIds?.length)reasons.push('接口来源待补齐');
  return {allowed:true,status:reasons.length?'draft':'compatible',reasons,kinds:connectorForms(from,to)};
}

export function assemblyCandidates(graph,ctx,nodeId,{linkId,side}={}) {
  const node=ctx.nodes.get(nodeId),result=[];
  const inputs=side==='a'?list(node?.ports).filter(p=>p.direction==='out'):list(node?.ports).filter(p=>p.direction==='in');
  for(const input of inputs)for(const other of ctx.nodes.values())for(const output of other.ports){
    const a=side==='a'?{nodeId,portId:input.id}:{nodeId:other.id,portId:output.id},b=side==='a'?{nodeId:other.id,portId:output.id}:{nodeId,portId:input.id};
    const match=assemblyPair(ctx,a,b);if(!match.allowed)continue;
    const target=side==='a'?b:a,occupied=assemblyOccupant(graph,target,linkId),own=assemblyOccupant(graph,side==='a'?a:b,linkId);
    result.push({a,b,target,occupied,own,...match,name:`${ctx.nodes.get(target.nodeId).name} · ${assemblyPort(ctx,target).name||target.portId}`});
  }
  return result;
}

function directedCycle(graph){
  const next=new Map();for(const link of graph.links)if(link.a&&link.b){const children=next.get(link.a.nodeId)||[];children.push(link.b.nodeId);next.set(link.a.nodeId,children);}
  const active=new Set(),done=new Set();const visit=node=>{if(active.has(node))return true;if(done.has(node))return false;active.add(node);for(const child of next.get(node)||[])if(visit(child))return true;active.delete(node);done.add(node);return false;};
  return [...next.keys()].some(visit);
}

/** Every command is calculated on a copy and committed only after validation. */
export function editAssembly(graph,command,ctx) {
  const next=copy(graph),kind=command?.type;
  const detach=(link,side)=>{if(link.kind==='cable'){link[side]=null;if(!link.a&&!link.b)next.links=next.links.filter(x=>x.id!==link.id);}else next.links=next.links.filter(x=>x.id!==link.id);};
  if(kind==='add'){
    if(next.devices.length>=32)fail('ASSEMBLY_LIMIT','最多添加 32 件配件。');
    next.devices.push(copy(command.device));
  }else if(kind==='connect'){
    const match=assemblyPair(ctx,command.a,command.b);if(!match.allowed)fail('ASSEMBLY_INCOMPATIBLE',match.reasons.join(' '));
    if(!match.kinds.includes(command.kind))fail('ASSEMBLY_KIND','该接口不支持选择的连接形式。');
    const existing=next.links.find(l=>l.id===command.id);
    for(const end of [command.a,command.b]){
      const occupied=assemblyOccupant(next,end,command.id);
      if(occupied){if(!command.replace)fail('ASSEMBLY_OCCUPIED','插口已占用，请明确选择替换。');detach(occupied,equal(occupied.a,end)?'a':'b');}
    }
    if(existing)Object.assign(existing,{kind:command.kind,a:copy(command.a),b:copy(command.b)});
    else next.links.push({id:command.id,kind:command.kind,a:copy(command.a),b:copy(command.b)});
  }else if(kind==='unplug'){
    const link=next.links.find(l=>l.id===command.id);if(!link||!['a','b'].includes(command.side))fail('ASSEMBLY_ENDPOINT','找不到线缆端点。');detach(link,command.side);
  }else if(kind==='delete-link')next.links=next.links.filter(l=>l.id!==command.id);
  else if(kind==='remove'){
    if(!next.devices.some(d=>d.id===command.id))fail('ASSEMBLY_DEVICE','找不到配件。');
    next.devices=next.devices.filter(d=>d.id!==command.id);
    for(const link of [...next.links])for(const side of ['a','b'])if(link[side]?.nodeId===command.id)detach(link,side);
    if(next.positions)delete next.positions[command.id];if(next.positions3d)delete next.positions3d[command.id];if(next.rotations3d)delete next.rotations3d[command.id];
  }else if(kind==='parameters'){
    const device=next.devices.find(d=>d.id===command.id);if(!device||!object(command.parameters))fail('ASSEMBLY_DEVICE','找不到配件或参数格式无效。');device.parameters=copy(command.parameters);
  }else if(kind==='binding'){
    const device=next.devices.find(d=>d.id===command.id);if(!device||ctx.definitions.get(device.catalogId)?.model?.id!=='uart-nmea')fail('ASSEMBLY_BINDING','此型号没有已实现的逻辑 UART 绑定。');
    if(command.enabled){device.binding='logical-uart1';for(const link of [...next.links])for(const side of ['a','b'])if(link[side]?.nodeId===device.id)detach(link,side);}else delete device.binding;
  }else if(kind==='position'){
    if(!ctx.nodes.has(command.id))fail('ASSEMBLY_DEVICE','找不到设备。');next.positions||={};next.positions[command.id]=copy(command.position);
  }else if(kind==='position3d'){
    if(!ctx.nodes.has(command.id))fail('ASSEMBLY_DEVICE','找不到设备。');next.positions3d||={};next.positions3d[command.id]=copy(command.position);
  }else if(kind==='rotation3d'){
    if(!ctx.nodes.has(command.id))fail('ASSEMBLY_DEVICE','找不到设备。');
    let rotation;try{rotation=normalizeAssemblyRotation(command.rotation);}catch(error){fail('ASSEMBLY_INVALID',error.message);}
    next.rotations3d||={};next.rotations3d[command.id]=rotation;
  }else if(kind==='arrange'){
    if(!Object.keys(next.positions||{}).length)return next;next.positions={};
  }else if(kind==='clear'){next.devices=[];next.links=[];next.positions={};delete next.positions3d;delete next.rotations3d;}
  else fail('ASSEMBLY_COMMAND','未知拼搭命令。');
  next.revision++;if(['position','position3d','rotation3d','arrange'].includes(kind)&&graph.appliedRevision===graph.revision)next.appliedRevision=next.revision;
  const errors=validateAssemblyShape(next,ctx.definitions&&new Set(ctx.definitions.keys()));
  if(errors.length)fail('ASSEMBLY_INVALID',errors.map(e=>e.message).join(' '));
  if(directedCycle(next))fail('ASSEMBLY_CYCLE','连接会形成闭环；串接与装配不能循环。');
  return next;
}

export function addAssemblyDevice(graph,device,scene,catalog,connections) {
  let ctx=assemblyContext({...scene,assembly:graph},catalog,connections),next=editAssembly(graph,{type:'add',device},ctx);
  ctx=assemblyContext({...scene,assembly:next},catalog,connections);
  const candidates=assemblyCandidates(next,ctx,device.id);
  // Count occupied positions too. A single remaining free socket among several
  // positions is a choice, not permission to silently choose that socket.
  if(candidates.length===1&&!candidates[0].occupied){const c=candidates[0];next=editAssembly(next,{type:'connect',id:`link:${device.id}`,kind:c.kinds[0],a:c.a,b:c.b},ctx);}
  return {graph:next,candidates,automatic:candidates.length===1&&!candidates[0].occupied};
}

// One user operation: adding a device at a chosen socket must never leave an
// unconnected new instance behind when compatibility or replacement fails.
export function addAssemblyDeviceAtPort(graph,device,target,scene,catalog,connections,{inputPortId,kind,replace=false}={}) {
  const before=assemblyContext({...scene,assembly:graph},catalog,connections);
  let next=editAssembly(graph,{type:'add',device},before);
  const ctx=assemblyContext({...scene,assembly:next},catalog,connections),node=ctx.nodes.get(device.id);
  const candidates=list(node?.ports).filter(port=>port.direction==='in').map(port=>({port,match:assemblyPair(ctx,target,{nodeId:device.id,portId:port.id})})).filter(row=>row.match.allowed);
  const chosen=inputPortId?candidates.find(row=>row.port.id===inputPortId):candidates.length===1?candidates[0]:null;
  if(!chosen)fail(candidates.length>1?'ASSEMBLY_INPUT_CHOICE':'ASSEMBLY_INCOMPATIBLE',candidates.length>1?'请选择配件的接入端口。':'这个接口没有匹配的配件输入口。');
  const link={id:`link:${device.id}`,kind:kind||chosen.match.kinds[0],a:copy(target),b:{nodeId:device.id,portId:chosen.port.id}};
  next=editAssembly(next,{type:'connect',...link,replace:replace===true},ctx);
  return {graph:next,link,candidates,automatic:true};
}

export function createAssemblyHistory(limit=30){
  const undo=[],redo=[];return {push(before){undo.push(copy(before));if(undo.length>limit)undo.shift();redo.length=0;},undo(current){if(!undo.length)return null;redo.push(copy(current));return undo.pop();},redo(current){if(!redo.length)return null;undo.push(copy(current));return redo.pop();},clear(){undo.length=redo.length=0;},get canUndo(){return !!undo.length;},get canRedo(){return !!redo.length;}};
}

export function assemblyDiagnostics(graph,ctx){
  const host=ctx.nodes.get(HOST_NODE);
  const definition=node=>{const ports=node.ports.map(port=>{const edge=graph.links.find(l=>l.a?.nodeId===node.id&&l.a.portId===port.id&&l.b),target=edge&&assemblyPort(ctx,edge.b);return structuredClone(list(port.modes).find(mode=>list(mode.protocols).some(p=>list(target?.protocols).includes(p)))||port);});return {...structuredClone(node.profile||{}),id:node.id,ports};};
  const report=analyzeConnectionTopology({host:definition(host),nodes:[...ctx.nodes.values()].filter(n=>!n.host).map(n=>({id:n.id,definition:definition(n)})),edges:graph.links.filter(l=>l.a&&l.b).map(l=>({id:l.id,from:l.a,to:l.b})),sources:ctx.connections.sources||[],adapters:ctx.connections.adapters||[]});
  return report;
}
