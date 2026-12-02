// Source-backed connection planning only. This module never attaches a guest device.
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const list=value=>Array.isArray(value)?value:[];
const finite=value=>Number.isFinite(value)&&value>0;
const range=value=>Array.isArray(value)&&value.length===2&&finite(value[0])&&finite(value[1])&&value[0]<=value[1];
const voltageRange=value=>Array.isArray(value)&&value.length===2&&Number.isFinite(value[0])&&value[0]>=0&&finite(value[1])&&value[0]<=value[1];
const https=value=>{try{return new URL(value).protocol==='https:';}catch{return false;}};
const rank={compatible:0,unknown:1,incompatible:2};
const combine=(...values)=>values.reduce((a,b)=>rank[b]>rank[a]?b:a,'compatible');
const signalKind=signal=>signal==='gnd'?'ground':signal==='vcc'?'power':'signal';
const serialMate={tx:'rx',rx:'tx','chain-out':'chain-in','chain-in':'chain-out'};
const compatibleSignal=(a,b)=>serialMate[a]?serialMate[a]===b:a===b;
const validId=value=>typeof value==='string'&&value.length>0&&value.length<=100;
// Source ids follow knowledge.schema sourceId; graph entity ids keep their own limit.
const validSourceId=value=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,159}$/.test(value);
const socket=endpoint=>JSON.stringify([endpoint?.nodeId,endpoint?.portId]);
const positiveLimit=(value,fallback,ceiling)=>Number.isInteger(value)&&value>0?Math.min(value,ceiling):fallback;
const exclusivePaths=(a,b)=>a.switches.some(sw=>sw.exclusive&&b.switches.some(other=>other.exclusive&&other.nodeId===sw.nodeId&&other.portId!==sw.portId));

/**
 * Analyze an explicitly sourced rooted connection plan. See accessory-topology.md.
 * Evidence and implementation claims are caller-supplied; they are not discovered
 * from names, brand, connector shape, a model URL, or the existence of a cable.
 */
export function analyzeConnectionTopology(input={}) {
  const diagnostics=[],edgeResults=[],routes=[];
  const issue=(code,message,details={},severity='error')=>{
    const item={code,severity,message,...details};diagnostics.push(item);return item;
  };
  const unknown=(code,message,details={})=>issue(code,message,details,'unknown');
  const warning=(code,message,details={})=>issue(code,message,details,'warning');
  const result=()=>{
    for(const edge of edgeResults){
      const matching=diagnostics.filter(item=>item.edgeId===edge.id||item.otherEdgeId===edge.id);
      for(const item of matching)if(!edge.diagnostics.includes(item))edge.diagnostics.push(item);
      if(matching.some(item=>item.severity==='error'))edge.electricalCompatibility='incompatible';
      else if(matching.some(item=>item.severity==='unknown'))edge.electricalCompatibility=combine(edge.electricalCompatibility,'unknown');
    }
    const electricalCompatibility=diagnostics.some(item=>item.severity==='error')?'incompatible':diagnostics.some(item=>item.severity==='unknown')?'unknown':combine(...edgeResults.map(item=>item.electricalCompatibility));
    // Implementation is an exact host/ancestry capability, never a catalog model label.
    const simulationSupport=electricalCompatibility!=='compatible'||!routes.length||routes.some(route=>route.simulationSupport==='unavailable')?'unavailable':routes.some(route=>route.simulationSupport==='partial')?'partial':'implemented';
    return {valid:!diagnostics.some(item=>item.severity==='error'),canConnect:electricalCompatibility==='compatible',electricalCompatibility,simulationSupport,edges:edgeResults,routes,diagnostics};
  };
  if(!object(input)||!object(input.host)||!validId(input.host.id)){
    issue('HOST','A host with a stable id is required.');return result();
  }
  const limits=object(input.limits)?input.limits:{};
  const maxNodes=positiveLimit(limits.maxNodes,32,256),maxEdges=positiveLimit(limits.maxEdges,64,512),maxDepth=positiveLimit(limits.maxDepth,32,64);
  const rawNodes=list(input.nodes),rawEdges=list(input.edges);
  if(rawNodes.length>maxNodes||rawEdges.length>maxEdges){issue('TOPOLOGY_LIMIT',`The plan exceeds ${maxNodes} accessories or ${maxEdges} connections.`);return result();}
  if(input.nodes!==undefined&&!Array.isArray(input.nodes)||input.edges!==undefined&&!Array.isArray(input.edges)){issue('TOPOLOGY_SHAPE','nodes and edges must be arrays.');return result();}
  const sources=new Map();
  for(const source of list(input.sources)){
    if(object(source)&&validSourceId(source.id)&&typeof source.url==='string'&&https(source.url)&&!sources.has(source.id))sources.set(source.id,source);
    else issue('SOURCE','Sources need unique ids and HTTPS URLs.');
  }
  const evidence=(entity,details)=>{
    const refs=list(entity?.sourceIds);
    if(!refs.length||refs.some(id=>typeof id!=='string'||!sources.has(id)||['linked','unknown','failed'].includes(sources.get(id)?.status))){unknown('SOURCE_UNKNOWN','Every electrical port, device, bridge and adapter needs resolvable sourceIds.',details);return false;}
    return true;
  };
  const nodes=new Map([[input.host.id,{id:input.host.id,definition:input.host,host:true}]]),ports=new Map(),incoming=new Map(),outgoing=new Map();
  for(const raw of rawNodes){
    if(!object(raw)||!validId(raw.id)||nodes.has(raw.id)||!object(raw.definition)){issue('NODE','Accessories need unique ids and a definition.',{nodeId:raw?.id});continue;}
    nodes.set(raw.id,raw);
  }
  for(const node of nodes.values()){
    const ids=new Set();
    for(const port of list(node.definition.ports)){
      if(!object(port)||!validId(port.id)||ids.has(port.id)){issue('PORT','Ports need unique ids within a node.',{nodeId:node.id,portId:port?.id});continue;}
      ids.add(port.id);ports.set(socket({nodeId:node.id,portId:port.id}),port);
      if(port.powerRole!==undefined&&!['source','sink','unknown'].includes(port.powerRole))issue('POWER_ROLE','Power roles must be source, sink or unknown.',{nodeId:node.id,portId:port.id});
    }
    if(!ids.size)unknown('PORTS_UNKNOWN','No source-backed connection ports are declared.',{nodeId:node.id});
  }
  const adapters=new Map();
  for(const adapter of list(input.adapters)){
    if(!object(adapter)||!validId(adapter.id)||adapters.has(adapter.id))issue('ADAPTER','Adapters need unique ids.');
    else adapters.set(adapter.id,adapter);
  }
  const ids=new Set(),usedSockets=new Map(),edges=[];
  for(const [index,raw] of rawEdges.entries()){
    const edgeId=validId(raw?.id)?raw.id:`edge-${index}`;
    const details={edgeId};
    if(!object(raw)||ids.has(edgeId)||!object(raw.from)||!object(raw.to)){issue('EDGE','Connections need unique ids and from/to endpoints.',details);continue;}
    ids.add(edgeId);
    const fromNode=nodes.get(raw.from.nodeId),toNode=nodes.get(raw.to.nodeId),fromPort=ports.get(socket(raw.from)),toPort=ports.get(socket(raw.to));
    const record={id:edgeId,from:raw.from,to:raw.to,electricalCompatibility:'compatible',simulationSupport:'unavailable',diagnostics:[]};edgeResults.push(record);
    if(!fromNode||!toNode||!fromPort||!toPort){record.electricalCompatibility='incompatible';record.diagnostics.push(issue('ENDPOINT','A connection references an unknown node or port.',details));continue;}
    const edge={...raw,id:edgeId,fromNode,toNode,fromPort,toPort,record};edges.push(edge);
    for(const end of [raw.from,raw.to]){
      const key=socket(end);if(usedSockets.has(key))issue('SOCKET_OCCUPIED','Only one cable may occupy a physical socket.',{...details,nodeId:end.nodeId,portId:end.portId,otherEdgeId:usedSockets.get(key)});else usedSockets.set(key,edgeId);
    }
    if(fromPort.direction!=='out'||toPort.direction!=='in')issue('PORT_DIRECTION','Edges must run from an output port to an input port.',details);
    if(toNode.host)issue('HOST_UPSTREAM','The host cannot be an accessory child.',details);
    if(incoming.has(toNode.id))issue('MULTIPLE_UPSTREAM','Multiple upstream paths require an explicit supported circuit model.',{...details,nodeId:toNode.id});else incoming.set(toNode.id,edge);
    const children=outgoing.get(fromNode.id)||[];children.push(edge);outgoing.set(fromNode.id,children);
  }
  // Check every component, including disconnected cycles, before rooted traversal.
  const visited=new Set(),active=new Set();
  const cycle=id=>{
    if(active.has(id)){issue('CYCLE','Connection plans cannot contain directed cycles.',{nodeId:id});return;}
    if(visited.has(id))return;visited.add(id);active.add(id);
    for(const edge of outgoing.get(id)||[])cycle(edge.toNode.id);
    active.delete(id);
  };
  for(const id of nodes.keys())cycle(id);
  const contexts=new Map(),supplySources=new Map();
  const pinList=(port,details)=>{
    const pins=list(port.pins),ids=new Set();
    if(!pins.length){unknown('PIN_MAP_UNKNOWN','A physical pin map is required.',details);return [];}
    for(const pin of pins){
      if(!object(pin)||!validId(pin.id)||typeof pin.signal!=='string'||!pin.signal||ids.has(pin.id)){issue('PIN_MAP','Pins need unique ids and explicit signal names.',details);return [];}
      ids.add(pin.id);
      if(pin.reserved===true)issue('PIN_RESERVED','A contact is reserved for an internal function and cannot be connected externally.',{...details,pinId:pin.id,...(Number.isInteger(pin.gpio)?{gpio:pin.gpio}:{})});
      if(pin.gpio!==undefined&&(!Number.isInteger(pin.gpio)||pin.gpio<0))issue('GPIO','GPIO numbers must be non-negative integers.',details);
    }
    if(!pins.some(pin=>pin.signal==='gnd')||!pins.some(pin=>pin.signal==='vcc'))unknown('POWER_PINS_UNKNOWN','Ground and supply pins must be explicitly identified.',details);
    return pins;
  };
  const claimSets=[];
  const evaluated=new Set();
  const walk=(edge,depth)=>{
    if(evaluated.has(edge.id))return;evaluated.add(edge.id);
    const details={edgeId:edge.id,nodeId:edge.toNode.id},start=diagnostics.length;
    const parent=contexts.get(edge.fromNode.id),from=edge.fromPort,to=edge.toPort,fromDef=edge.fromNode.definition,toDef=edge.toNode.definition;
    if(depth>maxDepth){issue('DEPTH_LIMIT',`The plan exceeds ${maxDepth} connections in a path.`,details);edge.record.electricalCompatibility='incompatible';return;}
    const fromPins=pinList(from,{...details,nodeId:edge.fromNode.id,portId:from.id}),toPins=pinList(to,{...details,portId:to.id});
    evidence(from,{...details,nodeId:edge.fromNode.id,portId:from.id});evidence(to,{...details,portId:to.id});
    // A side-channel MCU socket is a separate, presently unmodeled circuit.
    // Do not interpret it as one of the node's UART-chain forwarding sockets.
    const independentPort=!edge.fromNode.host&&from.forwarding==='mcu-side-channel';
    let bridge=independentPort?null:fromDef.bridge,bridgeMap=null,voltageV=from.voltageV,logicV=from.logicV,receiveLogicRangeV=from.receiveLogicRangeV,receiveRangeV=from.receiveRangeV,switches=parent?.switches||[];
    // direction is tree orientation, not supply direction. A declared output
    // voltage keeps its existing source meaning unless an explicit role blocks it.
    let supplySource=from.powerRole==='source'||from.powerRole===undefined&&finite(voltageV);
    let ancestry=parent?[...parent.viaNodeIds,edge.fromNode.id]:[],hostPortId=parent?.hostPortId||from.id;
    const rootNets={};
    if(edge.fromNode.host){
      for(const pin of fromPins)rootNets[pin.id]=Number.isInteger(pin.gpio)?`gpio:${pin.gpio}`:`host:${from.id}:${pin.id}`;
    }else{
      if(!parent){unknown('UPSTREAM_UNKNOWN','The upstream path is not resolved.',details);}
      if(independentPort)unknown('BRIDGE_UNKNOWN','This MCU side-channel socket needs its own forwarding model.',{...details,nodeId:edge.fromNode.id,portId:from.id});
      else if(!object(bridge)||!['passive','passive-series','i2c-mux','chain'].includes(bridge.kind))unknown('BRIDGE_UNKNOWN','This node does not declare a supported forwarding circuit.',{...details,nodeId:edge.fromNode.id});
      else{
        evidence(bridge,{...details,nodeId:edge.fromNode.id});
        if(bridge.upstreamPortId!==incoming.get(edge.fromNode.id)?.toPort.id||!list(bridge.downstreamPortIds).includes(from.id))issue('BRIDGE_PORT','The selected socket is outside the bridge circuit.',details);
        bridgeMap=bridge.pinMaps?.[from.id];
        if(!object(bridgeMap))unknown('BRIDGE_PIN_MAP_UNKNOWN','Forwarding requires a per-output pin map to the upstream socket.',details);
        else{
          const seen=new Set(),upstreamPins=list(incoming.get(edge.fromNode.id)?.toPort.pins);
          if(!upstreamPins.length)unknown('BRIDGE_PIN_MAP_UNKNOWN','The bridge upstream pin map is not known.',details);
          for(const pin of fromPins){
            const upstreamId=bridgeMap[pin.id],upstreamPin=upstreamPins.find(p=>p?.id===upstreamId);
            if(!validId(upstreamId)||seen.has(upstreamId)||upstreamPins.length&&!upstreamPin)issue('BRIDGE_PIN_MAP','Bridge maps must identify each output pin once.',details);
            else if(upstreamPin&&(signalKind(pin.signal)!==signalKind(upstreamPin.signal)||signalKind(pin.signal)!=='signal'&&pin.signal!==upstreamPin.signal))issue('BRIDGE_POWER_MAP','A bridge must not swap power, ground and signal pins.',details);
            else if(upstreamPin&&bridge.kind==='passive-series'&&signalKind(pin.signal)==='signal'&&!compatibleSignal(pin.signal,upstreamPin.signal))issue('BRIDGE_SIGNAL_MAP','A passive serial link must preserve the transmitter-to-receiver conductor path.',details);
            else if(upstreamPin&&!['chain','passive-series'].includes(bridge.kind)&&pin.signal!==upstreamPin.signal)issue('BRIDGE_SIGNAL_MAP','A transparent bus bridge must preserve signal functions.',details);
            seen.add(upstreamId);rootNets[pin.id]=parent?.nets[upstreamId];
          }
        }
        if(['passive','passive-series','i2c-mux'].includes(bridge.kind)){
          if(finite(voltageV)&&finite(parent?.voltageV)&&voltageV!==parent.voltageV)issue('PASSIVE_VOLTAGE_TRANSFORM','A passive bus path does not convert supply voltage.',details);
          if(finite(logicV)&&finite(parent?.logicV)&&logicV!==parent.logicV)issue('PASSIVE_LOGIC_TRANSFORM','No logic-level conversion is declared for this bus path.',details);
          voltageV=parent?.voltageV;logicV=parent?.logicV;receiveLogicRangeV=parent?.receiveLogicRangeV;receiveRangeV=parent?.receiveRangeV;
          supplySource=supplySources.get(edge.fromNode.id)===true&&!['sink','unknown'].includes(from.powerRole);
          if(bridge.kind==='passive-series'){
            if(list(bridge.downstreamPortIds).length!==1)issue('SERIES_BRANCH','A passive serial extension has exactly one downstream socket; branching needs a separate verified circuit.',details);
            const upstream=list(incoming.get(edge.fromNode.id)?.toPort.protocols);
            if(!['uart','chain'].some(protocol=>list(from.protocols).includes(protocol)&&upstream.includes(protocol)))issue('SERIES_PROTOCOL','A passive serial extension must declare the same UART or Chain transport on both sides.',details);
          }
          if(bridge.kind==='i2c-mux'){
            if(bridge.selection!=='exclusive')warning('MUX_MULTICHANNEL','Mux channels may be active together; address isolation is not assumed.',details);
            switches=[...switches,{nodeId:edge.fromNode.id,portId:from.id,exclusive:bridge.selection==='exclusive'}];
            if(!list(from.protocols).includes('i2c')||!list(incoming.get(edge.fromNode.id)?.toPort.protocols).includes('i2c'))issue('MUX_PROTOCOL','An I2C mux requires I2C on both sides.',details);
          }
        }else{
          if(list(bridge.downstreamPortIds).length!==1)issue('CHAIN_BRANCH','A serial forwarding device has one downstream link; a branch needs a separate hub model.',details);
          if(!list(from.protocols).includes('chain')||!list(incoming.get(edge.fromNode.id)?.toPort.protocols).includes('chain'))issue('CHAIN_PROTOCOL','A serial forwarding path must explicitly declare the chain protocol.',details);
          // Chain forwarding regenerates a link; it is not parallel copper or I2C.
          for(const pin of fromPins)if(signalKind(pin.signal)==='signal')rootNets[pin.id]=`chain:${edge.fromNode.id}:${from.id}:${pin.id}`;
        }
      }
    }
    if([from,to].some(port=>list(port.protocols).some(protocol=>typeof protocol!=='string'||!protocol)))issue('PROTOCOL_DECLARATION','Protocol capabilities must be nonempty strings.',details);
    const common=list(from.protocols).filter(p=>list(to.protocols).includes(p));
    const device=toDef.device,protocol=edge.protocol||device?.protocol;
    if(!list(from.protocols).length||!list(to.protocols).length)unknown('PROTOCOL_UNKNOWN','Both ports need verified protocol capabilities.',details);
    else if(!common.length||protocol&&!common.includes(protocol))issue('PROTOCOL_MISMATCH','The connected ports have no matching selected protocol.',details);
    if(protocol&&!['gpio','i2c','uart','chain'].includes(protocol))unknown('PROTOCOL_MODEL_UNKNOWN','This electrical protocol is outside the planner model.',details);
    if(bridge?.kind==='chain'&&protocol&&protocol!=='chain')issue('CHAIN_PROTOCOL','A chain forwarding device does not transparently forward another bus protocol.',details);
    if(bridge?.kind==='passive-series'&&protocol&&!['uart','chain'].includes(protocol))issue('SERIES_PROTOCOL','A passive serial extension does not translate to another bus protocol.',details);
    if(bridge?.kind==='passive'&&(protocol==='chain'||common.length===1&&common[0]==='chain'))unknown('PASSIVE_CHAIN_UNKNOWN','Passive chain branching requires a separately verified circuit model.',details);
    let pinMap=null;
    if(edge.adapterId!==undefined){
      const adapter=adapters.get(edge.adapterId);
      if(!adapter)unknown('ADAPTER_UNKNOWN','The selected connector adapter is not declared.',details);
      else{
        evidence(adapter,details);
        if(adapter.kind!=='passive')unknown('ADAPTER_CIRCUIT_UNKNOWN','Only a sourced passive pin adapter is implemented by this planner.',details);
        if(adapter.fromConnector!==from.connector||adapter.toConnector!==to.connector)issue('ADAPTER_CONNECTOR','Adapter connector orientation does not match the edge.',details);
        if(object(adapter.pinMap)){
          pinMap=adapter.pinMap;const entries=Object.entries(pinMap);
          if(entries.some(([source,destination])=>!validId(source)||!validId(destination))||new Set(entries.map(([,destination])=>destination)).size!==entries.length)issue('CABLE_PIN_MAP','An explicit adapter map must use distinct, valid pin ids.',details);
        }else unknown('ADAPTER_PIN_MAP_UNKNOWN','An adapter must declare every source-to-destination pin.',details);
      }
    }else{
      if(typeof from.connector!=='string'||!from.connector||typeof to.connector!=='string'||!to.connector)unknown('CONNECTOR_UNKNOWN','Both connector identities must be known.',details);
      else if(from.connector!==to.connector)issue('CONNECTOR_MISMATCH','Different connector families require an explicit pin-mapped adapter.',details);
      pinMap=Object.fromEntries(fromPins.map(pin=>[pin.id,pin.id]));
    }
    const nets={},mapped=new Set();
    // Missing endpoint evidence is unknown, not proof that a cable omits pins.
    // An explicit wrong mapping is still rejected when both pin maps are known.
    if(pinMap&&fromPins.length&&toPins.length)for(const pin of fromPins){
      const target=toPins.find(p=>p.id===pinMap[pin.id]);
      if(!target||mapped.has(target.id)){issue('CABLE_PIN_MAP','Each source pin must map to a distinct destination pin.',details);continue;}
      mapped.add(target.id);
      if(!compatibleSignal(pin.signal,target.signal))issue('PIN_SIGNAL','The cable maps incompatible signal functions or power roles.',{...details,fromPin:pin.id,toPin:target.id});
      nets[target.id]=rootNets[pin.id];
    }
    if(pinMap&&fromPins.length&&toPins.length&&toPins.some(pin=>!mapped.has(pin.id)))issue('CABLE_PIN_MAP','Every destination pin must be mapped.',details);
    if(to.powerRole==='source'){
      if(supplySource)issue('POWER_SOURCE_CONFLICT','Two supply outputs cannot share this path without a separately verified power-selection circuit.',details);
      else unknown('REVERSE_POWER_UNMODELED','A supply-output accessory needs a separately modeled reverse-power path; this host-powered tree cannot approve it.',details);
    }
    if(['sink','unknown'].includes(from.powerRole)||to.powerRole==='unknown')unknown('POWER_ROLE_UNKNOWN','The selected port does not establish the required upstream supply path.',details);
    if(!finite(voltageV)||!range(to.supplyRangeV))unknown('SUPPLY_UNKNOWN','Known output supply and accepted input range are required.',details);
    else if(voltageV<to.supplyRangeV[0]||voltageV>to.supplyRangeV[1])issue('SUPPLY_VOLTAGE','Supply voltage falls outside the accessory range.',{...details,voltageV,acceptedRangeV:to.supplyRangeV});
    if(!finite(logicV)||!range(to.logicRangeV))unknown('LOGIC_UNKNOWN','Known output logic level and accepted input range are required.',details);
    else if(logicV<to.logicRangeV[0]||logicV>to.logicRangeV[1])issue('LOGIC_VOLTAGE','Logic level falls outside the accessory range.',{...details,logicV,acceptedRangeV:to.logicRangeV});
    const context={nodeId:edge.toNode.id,hostPortId,viaNodeIds:ancestry,nets,voltageV,logicV,receiveLogicRangeV,receiveRangeV,switches,depth};
    contexts.set(edge.toNode.id,context);
    supplySources.set(edge.toNode.id,supplySource);
    const claims=[],addresses=[];
    const drivenSignal=mode=>{
      if(mode==='analog-output'){
        if(!voltageRange(to.driveRangeV)||!voltageRange(receiveRangeV))unknown('REVERSE_ANALOG_UNKNOWN','An analog output needs its full voltage range and upstream receiver limits.',details);
        else if(to.driveRangeV[0]<receiveRangeV[0]||to.driveRangeV[1]>receiveRangeV[1])issue('REVERSE_ANALOG_VOLTAGE','The accessory analog output exceeds upstream input limits.',details);
      }else if(mode==='output'){
        if(!finite(to.driveLogicV)||!range(receiveLogicRangeV))unknown('REVERSE_LOGIC_UNKNOWN','An accessory-driven signal needs its output level and upstream receiver limits.',details);
        else if(to.driveLogicV<receiveLogicRangeV[0]||to.driveLogicV>receiveLogicRangeV[1])issue('REVERSE_LOGIC_VOLTAGE','The accessory output level exceeds upstream input limits.',details);
      }
    };
    const addI2c=(address,sourceEntity)=>{
      evidence(sourceEntity,details);
      if(!Number.isInteger(address)||address<0||address>127)unknown('I2C_ADDRESS_UNKNOWN','A source-backed 7-bit I2C address is required.',details);
      else addresses.push(address);
    };
    if(object(toDef.bridge)){
      evidence(toDef.bridge,details);
      if(!['passive','passive-series','i2c-mux','chain'].includes(toDef.bridge.kind))unknown('BRIDGE_UNKNOWN','This forwarding circuit is not implemented by the planner.',details);
      if(toDef.bridge.kind==='i2c-mux')addI2c(toDef.bridge.muxAddress,toDef.bridge);
    }
    if(object(device)){
      evidence(device,details);
      if(typeof device.protocol!=='string')unknown('DEVICE_PROTOCOL_UNKNOWN','A device needs an explicit protocol.',details);
      else if(!list(to.protocols).includes(device.protocol))issue('DEVICE_PROTOCOL','The device protocol does not match its upstream port.',details);
      if(device.protocol==='i2c'){
        if(device.addressesComplete!==undefined&&typeof device.addressesComplete!=='boolean')issue('I2C_ADDRESS_DECLARATION','Address completeness must be an explicit boolean when supplied.',details);
        if(!list(device.addresses).length||device.addressesComplete===false)unknown('I2C_ADDRESS_UNKNOWN','All occupied I2C addresses and source-backed address settings must be resolved.',details);
        for(const address of list(device.addresses))addI2c(address,device);
        if(new Set(addresses).size!==addresses.length)issue('I2C_INTERNAL_ADDRESS','The same node declares a duplicate I2C address.',details);
      }
      if(device.protocol==='uart'||device.protocol==='chain'){
        const signals=device.protocol==='uart'?['tx','rx']:['tx','rx','chain-in','chain-out'];
        const mapped=toPins.filter(pin=>signals.includes(pin.signal));
        if(!mapped.length)unknown('SERIAL_PINS_UNKNOWN','Serial links need explicit transmit/receive signal roles.',details);
        for(const pin of mapped)if(nets[pin.id]){const mode=['tx','chain-out'].includes(pin.signal)?'output':'input';drivenSignal(mode);claims.push({net:nets[pin.id],mode,protocol:device.protocol});}
      }
      if(device.protocol==='gpio'){
        if(!list(device.signals).length)unknown('GPIO_DIRECTION_UNKNOWN','GPIO devices need per-signal drive modes.',details);
        for(const signal of list(device.signals)){
          const pin=toPins.find(p=>p.signal===signal?.signal),mode=signal?.mode;
          if(!pin||!['input','output','open-drain','analog-output'].includes(mode)||!nets[pin.id])unknown('GPIO_DIRECTION_UNKNOWN','A GPIO signal needs a mapped pin and known drive mode.',details);
          else{drivenSignal(mode);claims.push({net:nets[pin.id],mode,protocol:'gpio'});}
        }
      }
    }else if(!object(toDef.bridge))unknown('DEVICE_UNKNOWN','No electrical device or forwarding circuit is declared.',details);
    if(addresses.length||device?.protocol==='i2c'||toDef.bridge?.kind==='i2c-mux'){
      const sda=toPins.find(p=>p.signal==='sda'),scl=toPins.find(p=>p.signal==='scl');
      if(!sda||!scl||!nets[sda.id]||!nets[scl.id]||nets[sda.id]===nets[scl.id])unknown('I2C_NETS_UNKNOWN','I2C needs distinct, fully mapped SDA/SCL nets.',details);
      else{
        context.i2cBus=JSON.stringify([nets[sda.id],nets[scl.id]]);context.addresses=addresses;
        claims.push({net:nets[sda.id],mode:'open-drain',protocol:'i2c'},{net:nets[scl.id],mode:'open-drain',protocol:'i2c'});
      }
    }
    const local=diagnostics.slice(start),localStatus=local.some(d=>d.severity==='error')?'incompatible':local.some(d=>d.severity==='unknown')?'unknown':'compatible';
    context.electricalCompatibility=combine(parent?.electricalCompatibility||'compatible',localStatus);
    edge.record.electricalCompatibility=context.electricalCompatibility;edge.record.diagnostics.push(...local);
    const matchingCapability=list(input.simulationRoutes).find(route=>route?.nodeId===context.nodeId&&route.hostPortId===hostPortId&&Array.isArray(route.viaNodeIds)&&route.viaNodeIds.length===ancestry.length&&route.viaNodeIds.every((id,i)=>id===ancestry[i]));
    context.simulationSupport=context.electricalCompatibility==='compatible'&&['partial','implemented'].includes(matchingCapability?.status)?matchingCapability.status:'unavailable';
    edge.record.simulationSupport=context.simulationSupport;
    routes.push(context);claimSets.push({...context,claims,edgeId:edge.id});
    for(const next of outgoing.get(edge.toNode.id)||[])walk(next,depth+1);
  };
  for(const edge of outgoing.get(input.host.id)||[])walk(edge,1);
  for(const node of rawNodes)if(nodes.has(node?.id)&&!contexts.has(node.id))unknown('DISCONNECTED','The accessory has no resolved path from the host.',{nodeId:node.id});
  const conflict=(a,b,code,message,extra={})=>{
    const diagnostic=issue(code,message,{nodeId:a.nodeId,otherNodeId:b.nodeId,...extra});
    for(const entry of [a,b]){
      const edge=edgeResults.find(item=>item.id===entry.edgeId);if(edge){edge.electricalCompatibility='incompatible';edge.simulationSupport='unavailable';edge.diagnostics.push(diagnostic);}
      const route=routes.find(item=>item.nodeId===entry.nodeId);if(route){route.electricalCompatibility='incompatible';route.simulationSupport='unavailable';}
    }
  };
  for(let i=0;i<claimSets.length;i++)for(let j=i+1;j<claimSets.length;j++){
    const a=claimSets[i],b=claimSets[j];if(exclusivePaths(a,b))continue;
    if(a.i2cBus&&a.i2cBus===b.i2cBus){
      for(const address of a.addresses.filter(address=>b.addresses.includes(address)))conflict(a,b,'I2C_ADDRESS_CONFLICT','Two reachable devices occupy the same I2C address.',{address});
    }
    for(const one of a.claims)for(const two of b.claims){
      if(one.net!==two.net||one.mode==='input'||two.mode==='input')continue;
      if(one.protocol==='i2c'&&two.protocol==='i2c'&&a.i2cBus===b.i2cBus)continue;
      conflict(a,b,'SIGNAL_CONTENTION','Independent drivers share a signal without a verified compatible bus.',{net:one.net});
    }
  }
  // An invalid or unknown plan cannot expose execution merely because a local
  // edge had a matching implementation record before a later conflict was found.
  const final=result();
  if(final.electricalCompatibility!=='compatible'){
    final.simulationSupport='unavailable';
    for(const route of final.routes)route.simulationSupport='unavailable';
    for(const edge of final.edges)edge.simulationSupport='unavailable';
  }
  return final;
}
