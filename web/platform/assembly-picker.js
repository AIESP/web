import {HOST_NODE,assemblyContext,assemblyPair,assemblyPort,assemblyOccupant} from './assembly.js';
import {accessoryBrowserChoices,ALL_ACCESSORY_BRANDS} from './accessory-selection.js';

// Selection is derived from the same port validator as the actual command.
// Browsing brand/family labels never grant compatibility or guest support.
export function accessoriesForAssemblyPort(scene,graph,catalog,connections,target,preferences={}) {
  const ctx=assemblyContext({...scene,assembly:graph},catalog,connections),port=assemblyPort(ctx,target),options=[];
  let probeId='candidate:0',sequence=0;while(ctx.nodes.has(probeId))probeId=`candidate:${++sequence}`;
  if(port?.direction==='out')for(const definition of catalog.accessories||[]){
    const device={id:probeId,catalogId:definition.id,parameters:definition.parameters||{}};
    const candidate=assemblyContext({...scene,assembly:{...graph,devices:[...graph.devices,device]}},catalog,connections);
    const inputs=(candidate.nodes.get(probeId)?.ports||[]).filter(p=>p.direction==='in').flatMap(input=>{
      const match=assemblyPair(candidate,target,{nodeId:probeId,portId:input.id});return match.allowed?[{port:input,...match}]:[];
    });
    if(inputs.length)options.push({definition,inputs});
  }
  const browser=accessoryBrowserChoices(options.map(row=>row.definition),{brand:ALL_ACCESSORY_BRANDS,...preferences},connections.audit?.listings||[]),query=String(preferences.query||'').trim().toLocaleLowerCase();
  const tokens=query.split(/\s+/).filter(Boolean);
  const choices=browser.choices.filter(item=>tokens.every(token=>`${item.name} ${item.sku||''} ${item.id} ${item.family?.name||''}`.toLocaleLowerCase().includes(token))).map(item=>options.find(row=>row.definition.id===item.id));
  return {...browser,choices,total:options.length,port,node:ctx.nodes.get(target?.nodeId),occupied:assemblyOccupant(graph,target),reason:!port?'找不到这个接口。':port.direction==='unknown'?'接口角色待核对，暂不能自动连接。':port.direction!=='out'?'从配件输入口选择已有的上游设备。':options.length?'':'此接口暂没有收录匹配的配件。'};
}

export function assemblyReachableNodes(graph) {
  const reached=new Set([HOST_NODE]);let changed=true;
  while(changed){changed=false;for(const link of graph.links||[])if(link.a&&link.b&&reached.has(link.a.nodeId)&&!reached.has(link.b.nodeId)){reached.add(link.b.nodeId);changed=true;}}
  return reached;
}

// Include declared external storage/protocol ports as informational rows, never
// as invented electrical endpoints. Existing editable ports keep their ids.
export function assemblyDisplayPorts(node) {
  const ports=[...node.ports];
  if(node.host)for(const port of node.definition?.interfaces||[])if(port.external===true&&port.id&&!ports.some(p=>p.id===port.id))ports.push({...port,connector:port.type,direction:'unknown',displayOnly:true});
  return ports;
}

export const ASSEMBLY_CARD_WIDTH=224;
export const assemblyCardHeight=node=>102+assemblyDisplayPorts(node).length*34;
export function layoutAssemblyDiagram(graph,ctx) {
  const nodes=[...ctx.nodes.values()],depths=new Map([[HOST_NODE,0]]);
  for(let round=0;round<nodes.length;round++)for(const link of graph.links)if(link.a&&link.b&&depths.has(link.a.nodeId)&&!depths.has(link.b.nodeId))depths.set(link.b.nodeId,depths.get(link.a.nodeId)+1);
  const last=Math.max(0,...depths.values()),rows=new Map(),points=new Map();
  for(const node of nodes){const depth=depths.get(node.id)??last+1;const row=rows.get(depth)||[];row.push(node);rows.set(depth,row);}
  let y=24;
  for(const [depth,row]of [...rows].sort((a,b)=>a[0]-b[0])){
    row.forEach((node,index)=>points.set(node.id,graph.positions?.[node.id]||[24+index*(ASSEMBLY_CARD_WIDTH+44),y]));
    y+=Math.max(...row.map(assemblyCardHeight))+72;
  }
  return {points,width:Math.max(272,...nodes.map(node=>points.get(node.id)[0]+ASSEMBLY_CARD_WIDTH+24)),height:Math.max(260,...nodes.map(node=>points.get(node.id)[1]+assemblyCardHeight(node)+30))};
}
