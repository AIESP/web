import {HOST_NODE,assemblyContext,assemblyPair,assemblyPort,assemblyOccupant} from './assembly.js';
import {accessoryBrowserChoices,ALL_ACCESSORY_BRANDS} from './accessory-selection.js';
import {searchAccessories} from './catalog-selection.js';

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
  // Synonyms only narrow the already validated candidates for this port.
  const matches=query ? new Set(searchAccessories(browser.choices,query).map(item=>item.id)) : null;
  const choices=browser.choices.filter(item=>!matches||matches.has(item.id)).map(item=>options.find(row=>row.definition.id===item.id));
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
  const visible=port=>!port.legacyUnmapped||node.usedPortIds?.includes(port.id);
  const ports=node.ports.filter(visible);
  if(node.host)for(const port of node.definition?.interfaces||[])if(port.external===true&&port.id&&visible(port)&&!ports.some(p=>p.id===port.id))ports.push({...port,connector:port.type,direction:'unknown',displayOnly:true});
  // Source-declared observation ports stay outside node.ports and the electrical graph.
  if(node.host)for(const port of (Array.isArray(node.definition?.displayPorts)?node.definition.displayPorts:[]).slice(0,128))if(typeof port?.id==='string'&&port.id&&!node.ports.some(p=>p.id===port.id)&&!(node.definition?.interfaces||[]).some(p=>p.id===port.id)&&!ports.some(p=>p.id===port.id))ports.push({...structuredClone(port),direction:'unknown',displayOnly:true});
  for(const port of (Array.isArray(node.profile?.displayPorts)?node.profile.displayPorts:[]).slice(0,128))if(typeof port?.id==='string'&&port.id&&!ports.some(p=>p.id===port.id))ports.push({...structuredClone(port),direction:'unknown',displayOnly:true});
  return ports;
}

export const ASSEMBLY_CARD_WIDTH=224;
export const assemblyCardHeight=node=>102+assemblyDisplayPorts(node).length*34;
export function layoutAssemblyDiagram(graph,ctx) {
  const nodes=[...ctx.nodes.values()],order=new Map(nodes.map((n,i)=>[n.id,i])),children=new Map(nodes.map(n=>[n.id,[]])),incoming=new Map(nodes.map(n=>[n.id,[]]));
  for(const link of graph.links)if(link.a&&link.b&&children.has(link.a.nodeId)&&incoming.has(link.b.nodeId)){
    const node=ctx.nodes.get(link.a.nodeId),port=node.ports.findIndex(p=>p.id===link.a.portId),edge={id:link.b.nodeId,from:link.a.nodeId,port};children.get(edge.from).push(edge);incoming.get(edge.id).push(edge);
  }
  for(const row of children.values())row.sort((a,b)=>a.port-b.port||order.get(a.id)-order.get(b.id));
  // A shared downstream device has one layout parent; every real edge remains
  // in the graph. Breadth-first assignment picks its nearest upstream branch.
  const assigned=new Set(),tree=new Map(nodes.map(n=>[n.id,[]])),roots=[];
  const assign=root=>{roots.push(root);assigned.add(root);const queue=[root];for(let i=0;i<queue.length;i++)for(const edge of children.get(queue[i])||[])if(!assigned.has(edge.id)){assigned.add(edge.id);tree.get(queue[i]).push(edge.id);queue.push(edge.id);}};
  if(ctx.nodes.has(HOST_NODE))assign(HOST_NODE);
  while(assigned.size<nodes.length){const root=nodes.find(n=>!assigned.has(n.id)&&!incoming.get(n.id).some(e=>!assigned.has(e.from)))||nodes.find(n=>!assigned.has(n.id));assign(root.id);}
  const heights=new Map(),gap=24,points=new Map();
  const measure=id=>{const row=tree.get(id),height=Math.max(assemblyCardHeight(ctx.nodes.get(id)),row.reduce((sum,child)=>sum+measure(child),0)+Math.max(0,row.length-1)*gap);heights.set(id,height);return height;};
  const place=(id,depth,top)=>{const node=ctx.nodes.get(id),height=heights.get(id),row=tree.get(id),childrenHeight=row.reduce((sum,child)=>sum+heights.get(child),0)+Math.max(0,row.length-1)*gap;
    points.set(id,[24+depth*(ASSEMBLY_CARD_WIDTH+96),top+(height-assemblyCardHeight(node))/2]);let y=top+(height-childrenHeight)/2;
    for(const child of row){place(child,depth+1,y);y+=heights.get(child)+gap;}
  };
  let top=24;for(const root of roots){measure(root);place(root,0,top);top+=heights.get(root)+48;}
  for(const node of nodes)if(graph.positions?.[node.id])points.set(node.id,[...graph.positions[node.id]]);
  return {points,width:Math.max(272,...nodes.map(node=>points.get(node.id)[0]+ASSEMBLY_CARD_WIDTH+24)),height:Math.max(260,...nodes.map(node=>points.get(node.id)[1]+assemblyCardHeight(node)+30))};
}
