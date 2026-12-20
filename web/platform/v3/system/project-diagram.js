const list=value=>Array.isArray(value)?value.filter(item=>item&&typeof item==='object'):[];
const text=value=>value===undefined||value===null?'—':Array.isArray(value)?value.join(', '):String(value);
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const key=(kind,controllerId,id)=>[kind,controllerId,id].map(value=>encodeURIComponent(value??'')).join(':');
const pointer=value=>String(value).replace(/~/g,'~0').replace(/\//g,'~1');
const address=(value,protocol)=>Number.isInteger(value)?protocol==='RS485'?`${value} (0x${value.toString(16).padStart(2,'0')})`:`0x${value.toString(16).padStart(2,'0')}`:null;
const words=locale=>{
  const en=locale?.startsWith('en');return (zh,english)=>en?english:zh;
};

/** Read authored relationships only. A configured topology is not evidence of guest execution. */
export function projectConnectionGraph(project={}, {catalog={},locale='zh-CN',scopeControllerId,systemOverrides={}}={}) {
  const tr=words(locale),nodes=[],edges=[],groups=[],notes=[];
  const byId=new Map(),products=new Map(list(catalog.products).map(item=>[item.id,item]));
  const definitions=new Map(list(catalog.accessories).map(item=>[item.id,item]));
  const provenance=(path,source='saved',extra={})=>({path,source,...extra});
  const note=(message,path,controllerId,extra={})=>notes.push({message,path,controllerId,...extra});
  const fact=(label,value,path,unit='')=>value===undefined||value===null?null:{label,value:text(value)+(unit?` ${unit}`:''),path};
  const addNode=value=>{
    if(!byId.has(value.id)){
      value.facts=(value.facts??[]).filter(Boolean);value.provenance??=provenance(value.path,value.source);
      nodes.push(value);byId.set(value.id,value);
    }return value.id;
  };
  const addEdge=value=>{if(value.from&&value.to){value.facts=(value.facts??[]).filter(Boolean);value.id??=key('edge',value.controllerId,`${value.kind}/${value.path}`);edges.push(value);}return value;};
  const primaryId=project.controllers?.primaryId??'primary';
  const rawTargets=list(project.controllers?.targets);
  const targets=(rawTargets.length?rawTargets:project.scene?.productId?[{id:scopeControllerId??primaryId}]:[]).filter(target=>scopeControllerId===undefined||target.id===scopeControllerId);
  const summary={controllers:0,peripherals:0,routedDevices:0,i2cDevices:0,rs485Devices:0,accessories:0,cables:0,logicalLinks:0,packs:0,rails:0,actuators:0,sensors:0,mounts:0,bodies:0,joints:0};
  for(const target of targets){
    const controllerId=target.id,isPrimary=controllerId===primaryId||!rawTargets.length;
    const targetIndex=rawTargets.indexOf(target),targetPath=targetIndex<0?'':`/controllers/targets/${targetIndex}`;
    const scene=isPrimary?project.scene:target.scene;
    const scenePath=isPrimary?'/scene':`${targetPath}/scene`;
    const override=systemOverrides[controllerId];
    const system=override&&Object.hasOwn(override,'system')?override.system:(isPrimary?project.system:target.system);
    const systemPath=isPrimary?'/system':`${targetPath}/system`,source=override?.source??'saved';
    const product=products.get(scene?.productId),controllerNode=key('controller',controllerId,controllerId);
    const name=target.name&&target.name!=='Primary'?target.name:product?.name??scene?.productId??controllerId;
    const localDefinitions=new Map([...definitions,...list(scene?.localAccessories).map(item=>[item.id,item])]);
    const group={id:controllerId,name,productId:scene?.productId??null,systemPath,scenePath,source};groups.push(group);summary.controllers++;
    addNode({id:controllerNode,kind:'controller',controllerId,entityId:controllerId,label:name,category:'control',
      path:targetPath||scenePath,source:'saved',productId:scene?.productId,role:isPrimary?'primary':'additional',
      facts:[fact(tr('主控实例','Controller instance'),controllerId,targetPath),fact(tr('产品','Product'),scene?.productId,`${scenePath}/productId`),
        fact(tr('源码范围','Source scope'),target.firmwareScopeId,`${targetPath}/firmwareScopeId`)]});
    const deviceNodes=new Map(),accessoryNodes=new Map(),railNodes=new Map(),bodyNodes=new Map(),jointNodes=new Map();
    const ensureReference=(map,id,kind,path,category='mechanical')=>{
      if(map.has(id))return map.get(id);
      const nodeId=key('unresolved',controllerId,`${kind}/${id}`);
      addNode({id:nodeId,kind:'unresolved',referenceKind:kind,controllerId,entityId:id,label:`${text(id)} · ${tr('未找到配置','not configured')}`,
        category,path,source,resolved:false,facts:[]});
      note(tr(`引用 ${id} 未找到对应配置，未补造连接。`,`Reference ${id} has no matching configuration; no connection was invented.`),path,controllerId);
      return nodeId;
    };
    const electronics=system?.electronics,electronicsPath=`${systemPath}/electronics`;
    const i2c=list(electronics?.devices),rs485=list(electronics?.rs485),buses=new Map();
    function bus(protocol,port,path){
      const busId=key('bus',controllerId,`${protocol}/${port??'undeclared'}`);
      if(!buses.has(busId)){
        buses.set(busId,busId);
        addNode({id:busId,kind:'bus',controllerId,entityId:port??'',protocol,port,category:'control',path,source,
          label:`${protocol} · ${port??tr('端口未声明','port not declared')}`,facts:[fact(tr('板级路由','Board route'),electronics?.board,`${electronicsPath}/board`)]});
        addEdge({from:controllerNode,to:busId,kind:'controller-bus',category:'control',controllerId,label:`${protocol} · ${port??'—'}`,path,
          provenance:provenance(path,source,{basis:protocol==='I²C'?'electronics.devices schema':'electronics.rs485[].port'})});
      }
      return busId;
    }
    function device(item,index,protocol,collection){
      const path=`${electronicsPath}/${collection}/${index}`,port=protocol==='I²C'?electronics.port:item.port;
      const nodeId=key('device',controllerId,item.instanceId??`${collection}/${index}`);
      const voltageFacts=[fact(tr('逻辑 VCC','Logic VCC'),item.logicVoltageV,`${path}/logicVoltageV`,'V'),
        fact(tr('执行器 V+','Actuator V+'),item.servoVoltageV,`${path}/servoVoltageV`,'V'),
        fact(tr('供电设定','Supply setting'),item.supplyVoltageV,`${path}/supplyVoltageV`,'V')];
      addNode({id:nodeId,kind:'device',controllerId,entityId:item.instanceId,instanceId:item.instanceId,deviceKind:item.kind,
        label:`${item.kind??tr('外设','Peripheral')} · ${item.instanceId??'—'}`,protocol,port,address:item.address,connected:item.connected,category:'control',path,source,
        facts:[fact(tr('端口','Port'),port,protocol==='I²C'?`${electronicsPath}/port`:`${path}/port`),
          fact(tr('地址','Address'),address(item.address,protocol),`${path}/address`),...voltageFacts,
          fact(tr('接通设定','Connected setting'),typeof item.connected==='boolean'?tr(item.connected?'接通':'断开',item.connected?'connected':'disconnected'):undefined,`${path}/connected`)]});
      deviceNodes.set(item.instanceId,nodeId);
      addEdge({from:bus(protocol,port,protocol==='I²C'?`${electronicsPath}/port`:`${path}/port`),to:nodeId,kind:'bus-device',category:'control',controllerId,
        label:`${protocol} · ${tr('地址','address')} ${address(item.address,protocol)??tr('未声明','not declared')}`,path,connected:item.connected,
        provenance:provenance(path,source),facts:[fact('port',port,protocol==='I²C'?`${electronicsPath}/port`:`${path}/port`),fact('address',item.address,`${path}/address`)]});
      summary.peripherals++;summary.routedDevices++;if(protocol==='I²C')summary.i2cDevices++;else summary.rs485Devices++;
    }
    i2c.forEach((item,index)=>device(item,index,'I²C','devices'));rs485.forEach((item,index)=>device(item,index,'RS485','rs485'));

    const assembly=scene?.assembly,accessories=assembly?list(assembly.devices):list(scene?.accessories);
    const accessoryPath=assembly?`${scenePath}/assembly/devices`:`${scenePath}/accessories`;
    accessories.forEach((item,index)=>accessoryNodes.set(item.id,key('accessory',controllerId,item.id??index)));
    accessories.forEach((item,index)=>{
      const path=`${accessoryPath}/${index}`,definition=localDefinitions.get(item.catalogId),nodeId=key('accessory',controllerId,item.id??index);
      accessoryNodes.set(item.id,nodeId);
      addNode({id:nodeId,kind:'accessory',controllerId,entityId:item.id,instanceId:item.id,catalogId:item.catalogId,label:definition?.name??item.catalogId??item.id,
        category:'control',path,source:'saved',facts:[fact(tr('实例','Instance'),item.id,`${path}/id`),fact(tr('目录产品','Catalog product'),item.catalogId,`${path}/catalogId`)]});
      summary.peripherals++;summary.accessories++;
      if(!assembly&&item.wiring){
        const wiring=item.wiring;
        const upstream=wiring.viaAccessoryId?ensureReference(accessoryNodes,wiring.viaAccessoryId,'accessory',`${path}/wiring/viaAccessoryId`,'control'):controllerNode;
        addEdge({from:upstream,to:nodeId,kind:wiring.mode==='logical'?'logical-uart':'accessory-wiring',category:'control',controllerId,path:`${path}/wiring`,
          label:wiring.mode==='logical'?tr('逻辑 UART1','Logical UART1'):wiring.portId??wiring.interfaceId??wiring.connectorId??tr('已声明接线','Authored wiring'),
          provenance:provenance(`${path}/wiring`),facts:Object.entries(wiring).map(([name,value])=>fact(name,value,`${path}/wiring/${pointer(name)}`))});
      }
    });
    const assemblyEndpoint=(endpoint,path,linkId,side)=>{
      if(endpoint?.nodeId==='device:host')return controllerNode;
      if(endpoint)return ensureReference(accessoryNodes,endpoint.nodeId,'accessory',`${path}/nodeId`,'control');
      return addNode({id:key('unplugged',controllerId,`${linkId}/${side}`),kind:'unplugged',controllerId,entityId:linkId,
        label:tr('线缆未接入端','Unplugged cable end'),category:'control',path,source:'saved',facts:[]});
    };
    list(assembly?.links).forEach((link,index)=>{
      const path=`${scenePath}/assembly/links/${index}`;
      addEdge({id:key('cable',controllerId,link.id??index),from:assemblyEndpoint(link.a,`${path}/a`,link.id,'a'),to:assemblyEndpoint(link.b,`${path}/b`,link.id,'b'),
        kind:'cable',category:'control',controllerId,entityId:link.id,path,label:`${link.a?.portId??'—'} ↔ ${link.b?.portId??'—'}`,
        draft:assembly.appliedRevision!==assembly.revision,provenance:provenance(path,'saved'),
        facts:[fact(tr('连接形式','Connection kind'),link.kind,`${path}/kind`),fact(tr('接线修订','Wiring revision'),assembly.revision,`${scenePath}/assembly/revision`),
          fact(tr('已应用修订','Applied revision'),assembly.appliedRevision,`${scenePath}/assembly/appliedRevision`)]});summary.cables++;
    });

    const plant=system?.plant,plantPath=`${systemPath}/plant`;
    list(plant?.bodies).forEach((body,index)=>{
      const path=`${plantPath}/bodies/${index}`,nodeId=key('body',controllerId,body.id);
      bodyNodes.set(body.id,nodeId);addNode({id:nodeId,kind:'body',controllerId,entityId:body.id,label:body.id,category:'mechanical',path,source,
        facts:[fact(tr('刚体类型','Body kind'),body.kind,`${path}/kind`),fact(tr('质量','Mass'),body.massKg,`${path}/massKg`,'kg')],parameterSource:body.source,estimate:body.source?.kind==='estimate'});summary.bodies++;
    });
    list(plant?.joints).forEach((joint,index)=>{
      const path=`${plantPath}/joints/${index}`,nodeId=key('joint',controllerId,joint.id);
      jointNodes.set(joint.id,nodeId);addNode({id:nodeId,kind:'joint',controllerId,entityId:joint.id,label:joint.id,category:'mechanical',path,source,
        facts:[fact(tr('关节类型','Joint kind'),joint.kind,`${path}/kind`),fact(tr('父刚体','Parent body'),joint.parentId,`${path}/parentId`),
          fact(tr('子刚体','Child body'),joint.childId,`${path}/childId`),fact(tr('轴向','Axis'),joint.axis,`${path}/axis`)],closure:joint.closure===true});
      addEdge({from:ensureReference(bodyNodes,joint.parentId,'body',`${path}/parentId`),to:nodeId,kind:'joint-parent',category:'mechanical',controllerId,label:tr('父刚体','Parent body'),path:`${path}/parentId`,provenance:provenance(`${path}/parentId`,source)});
      addEdge({from:nodeId,to:ensureReference(bodyNodes,joint.childId,'body',`${path}/childId`),kind:'joint-child',category:'mechanical',controllerId,label:tr('子刚体','Child body'),path:`${path}/childId`,provenance:provenance(`${path}/childId`,source)});summary.joints++;
    });
    const network=plant?.powerNetwork,networkPath=`${plantPath}/powerNetwork`;
    let defaultSupply;
    if(network){
      const inputId=key('power-input',controllerId,'network');defaultSupply=inputId;
      addNode({id:inputId,kind:'power-input',controllerId,entityId:'network-input',label:tr('仿真电源网络输入','Simulation supply input'),category:'power',path:networkPath,source,
        modelRule:true,facts:[fact(tr('规则','Rule'),tr('电池按理想二极管 OR 模型汇流；不是实物导线声明','Packs feed an ideal-diode OR model; this is not a physical wire declaration'),networkPath)]});
      list(network.packs).forEach((pack,index)=>{
        const path=`${networkPath}/packs/${index}`,battery=pack.battery??{},nodeId=key('power-pack',controllerId,pack.id);
        addNode({id:nodeId,kind:'power-pack',controllerId,entityId:pack.id,label:pack.id,category:'power',path,source,
          parameterSource:battery.source,estimate:battery.source?.kind==='estimate',facts:[fact(tr('额定电压','Nominal voltage'),battery.nominalVoltageV,`${path}/battery/nominalVoltageV`,'V'),
            fact(tr('容量','Capacity'),battery.capacityAh,`${path}/battery/capacityAh`,'Ah'),fact(tr('内阻','Internal resistance'),battery.internalResistanceOhm,`${path}/battery/internalResistanceOhm`,'Ω')]});
        addEdge({from:nodeId,to:inputId,kind:'pack-input',category:'power',controllerId,label:tr('模型电源输入','Model supply input'),path,
          provenance:provenance(path,source,{basis:'product-plant-power ideal-diode OR model'}),modelRule:true});summary.packs++;
      });
      list(network.rails).forEach((rail,index)=>{
        const path=`${networkPath}/rails/${index}`,nodeId=key('power-rail',controllerId,rail.id);railNodes.set(rail.id,nodeId);
        addNode({id:nodeId,kind:'power-rail',controllerId,entityId:rail.id,label:rail.id,category:'power',path,source,parameterSource:rail.source,estimate:rail.source?.kind==='estimate',
          voltageV:rail.voltageV,consumers:[],facts:[fact(tr('输出设定','Output setting'),rail.voltageV,`${path}/voltageV`,'V'),fact(tr('输入轨','Input rail'),rail.inputRailId,`${path}/inputRailId`),
            fact(tr('限流','Current limit'),rail.currentLimitA,`${path}/currentLimitA`,'A'),fact(tr('静态负载','Idle load'),rail.idleLoadA,`${path}/idleLoadA`,'A')]});summary.rails++;
      });
      list(network.rails).forEach((rail,index)=>{
        const path=`${networkPath}/rails/${index}`;
        addEdge({from:rail.inputRailId?ensureReference(railNodes,rail.inputRailId,'power-rail',`${path}/inputRailId`,'power'):inputId,to:railNodes.get(rail.id),kind:'rail-input',category:'power',controllerId,
          label:rail.inputRailId?`${rail.inputRailId} → ${rail.id}`:tr('模型默认输入','Model default input'),path:rail.inputRailId?`${path}/inputRailId`:path,
          provenance:provenance(rail.inputRailId?`${path}/inputRailId`:path,source,{basis:rail.inputRailId?'explicit inputRailId':'powerNetwork root rail semantics'}),modelRule:!rail.inputRailId});
      });
      note(tr('供电图只连接显式 railId 消费者；不按电源轨名称推测主控或外设的供电线。','Supply edges use explicit railId consumers only; rail names do not imply controller or peripheral wiring.'),networkPath,controllerId);
    }else if(plant?.battery){
      const path=`${plantPath}/battery`,battery=plant.battery,nodeId=key('power-pack',controllerId,'battery');defaultSupply=nodeId;
      addNode({id:nodeId,kind:'power-pack',controllerId,entityId:'battery',label:tr('电池','Battery'),category:'power',path,source,parameterSource:battery.source,estimate:battery.source?.kind==='estimate',
        facts:[fact(tr('额定电压','Nominal voltage'),battery.nominalVoltageV,`${path}/nominalVoltageV`,'V'),fact(tr('容量','Capacity'),battery.capacityAh,`${path}/capacityAh`,'Ah')]});summary.packs++;
    }
    list(plant?.actuators).forEach((actuator,index)=>{
      const path=`${plantPath}/actuators/${index}`,nodeId=key('actuator',controllerId,actuator.id),drive=actuator.drive??actuator.pwm;
      addNode({id:nodeId,kind:'actuator',controllerId,entityId:actuator.id,label:actuator.id,category:'mechanical',path,source,jointId:actuator.jointId,railId:actuator.railId,
        parameterSource:actuator.source,estimate:actuator.source?.kind==='estimate',facts:[fact(tr('执行器类型','Actuator kind'),actuator.kind,`${path}/kind`),fact(tr('驱动实例','Driver instance'),drive?.instanceId,`${path}/${actuator.drive?'drive':'pwm'}/instanceId`),
          fact(tr('关节','Joint'),actuator.jointId,`${path}/jointId`),fact(tr('供电轨','Supply rail'),actuator.railId,`${path}/railId`)]});
      if(drive?.instanceId){
        const channels=actuator.pwm?[actuator.pwm.channel,...(actuator.reversePwm?[actuator.reversePwm.channel]:[])]:[];
        addEdge({from:ensureReference(deviceNodes,drive.instanceId,'device',`${path}/${actuator.drive?'drive':'pwm'}/instanceId`,'control'),to:nodeId,
          kind:'actuator-control',category:'mechanical',controllerId,label:actuator.drive?tr('总线速度指令','Bus velocity command'):`PWM ${channels.map(channel=>`CH${channel}`).join(' / ')}`,
          path:`${path}/${actuator.drive?'drive':'pwm'}`,provenance:provenance(`${path}/${actuator.drive?'drive':'pwm'}`,source,
            {paths:[`${path}/${actuator.drive?'drive':'pwm'}`,...(actuator.reversePwm?[`${path}/reversePwm`]:[])]}),channels});
      }
      addEdge({from:nodeId,to:ensureReference(jointNodes,actuator.jointId,'joint',`${path}/jointId`),kind:'actuator-joint',category:'mechanical',controllerId,label:tr('驱动关节','Driven joint'),path:`${path}/jointId`,provenance:provenance(`${path}/jointId`,source)});
      const supply=actuator.railId?ensureReference(railNodes,actuator.railId,'power-rail',`${path}/railId`,'power'):defaultSupply;
      if(supply){
        addEdge({from:supply,to:nodeId,kind:'actuator-supply',category:'power',controllerId,label:actuator.railId??tr('单电池模型默认供电','Single-battery model supply'),path:actuator.railId?`${path}/railId`:path,
          provenance:provenance(actuator.railId?`${path}/railId`:path,source,{basis:actuator.railId?'explicit railId':'single-battery actuator model'}),modelRule:!actuator.railId});
        byId.get(supply)?.consumers?.push({id:actuator.id,nodeId,path:`${path}/railId`});
      }
      summary.actuators++;
    });
    list(plant?.sensors).forEach((sensor,index)=>{
      const path=`${plantPath}/sensors/${index}`,nodeId=key('sensor',controllerId,sensor.instanceId??index);
      addNode({id:nodeId,kind:'sensor',controllerId,entityId:sensor.instanceId,instanceId:sensor.instanceId,label:`${sensor.kind??'sensor'} · ${sensor.instanceId}`,category:'mechanical',path,source,
        parameterSource:sensor.source,facts:[fact(tr('反馈关节','Feedback joint'),sensor.jointId,`${path}/jointId`),fact(tr('方向','Direction'),sensor.direction,`${path}/direction`),fact(tr('偏置','Offset'),sensor.offsetRad,`${path}/offsetRad`,'rad')]});
      addEdge({from:ensureReference(jointNodes,sensor.jointId,'joint',`${path}/jointId`),to:nodeId,kind:'sensor-joint',category:'mechanical',controllerId,label:tr('角度反馈','Angle feedback'),path:`${path}/jointId`,provenance:provenance(`${path}/jointId`,source)});
      addEdge({from:nodeId,to:ensureReference(deviceNodes,sensor.instanceId,'device',`${path}/instanceId`,'control'),kind:'sensor-device',category:'mechanical',controllerId,label:tr('外设样本绑定','Peripheral sample binding'),path:`${path}/instanceId`,provenance:provenance(`${path}/instanceId`,source)});summary.sensors++;
    });
    list(plant?.mounts).forEach((mount,index)=>{
      const path=`${plantPath}/mounts/${index}`,nodeId=key('mount',controllerId,mount.id),target=mount.target??{};
      const targetNode=target.kind==='controller'&&target.id===scene?.productId?controllerNode:
        target.kind==='accessory'?(deviceNodes.get(target.id)??ensureReference(accessoryNodes,target.id,'accessory',`${path}/target/id`,'control')):
          ensureReference(new Map(),target.id,target.kind??'mount-target',`${path}/target/id`,'control');
      addNode({id:nodeId,kind:'mount',controllerId,entityId:mount.id,label:mount.id,category:'mechanical',path,source,
        parameterSource:mount.source,estimate:mount.source?.kind==='estimate',facts:[fact(tr('电子对象','Electronic target'),`${target.kind??'—'} · ${target.id??'—'}`,`${path}/target`),
          fact(tr('安装刚体','Mounted body'),mount.bodyId,`${path}/bodyId`),fact(tr('位置','Position'),mount.positionM,`${path}/positionM`,'m')]});
      addEdge({from:targetNode,to:nodeId,kind:'mount-target',category:'mechanical',controllerId,label:tr('安装对象','Mounted target'),path:`${path}/target`,provenance:provenance(`${path}/target`,source)});
      addEdge({from:nodeId,to:ensureReference(bodyNodes,mount.bodyId,'body',`${path}/bodyId`),kind:'mount-body',category:'mechanical',controllerId,label:tr('附着刚体','Parent body'),path:`${path}/bodyId`,provenance:provenance(`${path}/bodyId`,source)});summary.mounts++;
    });
    if(!i2c.length&&!rs485.length&&!accessories.length)note(tr('此主控没有保存外设或总线配置。','This controller has no saved peripherals or bus configuration.'),systemPath,controllerId);
  }
  list(project.controllers?.links).forEach((link,index)=>{
    if(scopeControllerId!==undefined&&link.a!==scopeControllerId&&link.b!==scopeControllerId)return;
    const a=key('controller',link.a,link.a),b=key('controller',link.b,link.b);
    if(!byId.has(a)||!byId.has(b))return;
    const path=`/controllers/links/${index}`;
    addEdge({id:key('logical-link','project',link.id??index),from:a,to:b,kind:'logical-link',category:'control',controllerId:null,entityId:link.id,label:link.kind,
      path,provenance:provenance(path),modelRule:true,facts:[fact(tr('边界','Boundary'),tr('虚拟逻辑链路，不代表物理射频或已接通的线路','Virtual logical link; not physical RF or proof of connection'),path)]});summary.logicalLinks++;
  });
  note(tr('显示项目保存的配置关系，不表示固件已经执行或接线已经实测。未声明的引脚与供电消费者不会自动补齐。','Authored project topology only; this does not verify guest execution or physical wiring. Undeclared pins and supply consumers are not inferred.'),'',null);
  return {schemaVersion:1,projectId:project.projectId??null,projectName:project.name??'',nodes,edges,groups,summary,notes};
}

function diagramLayout(graph,view,docked) {
  const nodes=graph.nodes.filter(node=>view==='power'?node.category==='power':node.category==='control');
  const visible=new Set(nodes.map(node=>node.id)),edges=graph.edges.filter(edge=>edge.category===view&&visible.has(edge.from)&&visible.has(edge.to));
  const placed=new Map(),groups=[];
  const controlDock=docked&&view==='control';
  const width=docked?208:230,height=docked?59:86,gap=docked?9:18;
  let y=docked?8:18,maxX=docked?728:850,controllerY=y;
  // Give each branch a full row. Controllers with no peripherals only need
  // space in the first column, even when another controller has many leaves.
  const order=graph.groups.map(group=>({group,own:nodes.filter(node=>node.controllerId===group.id)}));
  if(controlDock)order.sort((a,b)=>b.own.length-a.own.length);
  for(const {group,own} of order){
    if(!own.length)continue;
    if(controlDock&&own.length>1)y=Math.max(y,controllerY);
    const top=y;
    if(view==='control'){
      const pending=own.filter(node=>!['controller','bus'].includes(node.kind)),leaves=[];
      // Keep each actual bus's children adjacent. Interleaved RS485 addresses
      // must not place two route cards at the same mean Y position.
      for(const bus of own.filter(node=>node.kind==='bus')){
        const children=new Set(edges.filter(edge=>edge.from===bus.id).map(edge=>edge.to));
        for(const leaf of pending)if(children.has(leaf.id)&&!leaves.includes(leaf))leaves.push(leaf);
      }
      for(const leaf of pending)if(!leaves.includes(leaf))leaves.push(leaf);
      const rowCount=Math.max(1,leaves.length),span=rowCount*(height+gap)+20;
      leaves.forEach((node,index)=>placed.set(node.id,{x:controlDock?524:590,y:top+(controlDock?0:18)+index*(height+gap),width,height}));
      for(const bus of own.filter(node=>node.kind==='bus')){
        const children=edges.filter(edge=>edge.from===bus.id).map(edge=>placed.get(edge.to)).filter(Boolean);
        const center=children.length?children.reduce((sum,node)=>sum+node.y+height/2,0)/children.length:top+18+height/2;
        // Align the bus with its first child so that a shallow dock shows a complete route.
        placed.set(bus.id,controlDock?{x:268,y:children[0]?.y??top,width:196,height}:{x:302,y:center-height/2,width:220,height});
      }
      if(controlDock){
        const row=own.length===1?controllerY:top;
        for(const controller of own.filter(node=>node.kind==='controller'))placed.set(controller.id,{x:12,y:row,width,height});
        controllerY=row+height+30;y=Math.max(y,controllerY,top+leaves.length*(height+gap)+gap);
        continue;
      }
      for(const controller of own.filter(node=>node.kind==='controller'))placed.set(controller.id,{x:22,y:top+span/2-height/2,width,height});
      y+=span+24;
    }else{
      const incoming=new Map(own.map(node=>[node.id,edges.filter(edge=>edge.to===node.id).map(edge=>edge.from)]));
      const depth=new Map(),visiting=new Set();
      const rank=id=>{
        if(depth.has(id))return depth.get(id);if(visiting.has(id))return 0;
        visiting.add(id);const value=Math.min(12,Math.max(-1,...(incoming.get(id)??[]).map(rank))+1);visiting.delete(id);depth.set(id,value);return value;
      };
      const columns=new Map();for(const node of own){const level=rank(node.id);if(!columns.has(level))columns.set(level,[]);columns.get(level).push(node);}
      let rows=1;
      for(const [column,values] of columns){
        rows=Math.max(rows,values.length);
        values.forEach((node,index)=>placed.set(node.id,{x:22+column*(width+80),y:top+32+index*(height+gap),width,height}));
        maxX=Math.max(maxX,22+(column+1)*(width+80));
      }
      y+=rows*(height+gap)+58;
    }
    groups.push({id:group.id,x:10,y:top,width:Math.max(docked?710:830,maxX-5),height:y-top-12});
  }
  return {nodes,edges,placed,groups,width:maxX+22,height:Math.max(145,y)};
}

/** A whole-project read-only view. Editing remains in the existing controller/system tools. */
export function mountProjectConnectionDiagram({container,getProject,getCatalog=()=>({}),subscribe,onSelect=()=>{},onInspect,onLocate,locale='zh-CN',
  scopeControllerId,getSystemOverride,compact=false,summaryHost,onViewChange}={}) {
  if(!container||typeof getProject!=='function')throw new TypeError('The connection diagram needs a container and project reader.');
  const doc=container.ownerDocument,win=doc.defaultView,tr=words(locale);
  const make=(tag,cls,content)=>{const el=doc.createElement(tag);if(cls)el.className=cls;if(content!==undefined)el.textContent=content;return el;};
  const button=(label,action,cls='pd-button')=>{const el=make('button',cls,label);el.type='button';el.addEventListener('click',action);return el;};
  const svg=(tag,attributes={})=>{const el=doc.createElementNS('http://www.w3.org/2000/svg',tag);for(const [name,value]of Object.entries(attributes))el.setAttribute(name,String(value));return el;};
  const href=new URL('./project-diagram.css',import.meta.url).href;
  if(![...doc.head.querySelectorAll('link[rel="stylesheet"]')].some(link=>link.href===href)){
    const css=make('link');css.rel='stylesheet';css.href=href;doc.head.append(css);
  }
  const shell=make('section',`project-diagram${compact?' pd-compact':''}`);shell.setAttribute('aria-label',tr('项目连接关系','Project connections'));
  const counts=make('div','pd-counts'),state=make('p','pd-config-state');
  const toolbar=make('div','pd-toolbar'),tabs=make('div','pd-tabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label',tr('连接类型','Connection type'));
  const views=[['control',tr('控制与总线','Control and buses')],['power',tr('供电','Power')],['mechanical',tr('安装与传动','Mounts and drive')]],viewButtons=new Map();
  for(const [id,label]of views){const entry=button(label,()=>setView(id),'pd-tab');entry.setAttribute('role','tab');entry.dataset.diagramView=id;tabs.append(entry);viewButtons.set(id,entry);}
  const scope=make('select','pd-scope');scope.setAttribute('aria-label',tr('连接图主控范围','Diagram controller scope'));
  scope.hidden=scopeControllerId!==undefined;
  const navigation=make('div','pd-navigation'),zoomValue=make('output','pd-zoom');
  const zoomOut=button('−',()=>setZoom(zoom-.15)),zoomIn=button('+',()=>setZoom(zoom+.15)),fit=button(tr('适配宽度','Fit width'),fitWidth);
  zoomOut.setAttribute('aria-label',tr('缩小连接图','Zoom out diagram'));zoomIn.setAttribute('aria-label',tr('放大连接图','Zoom in diagram'));
  navigation.append(zoomOut,zoomValue,zoomIn,fit);toolbar.append(tabs,scope,navigation);
  const viewport=make('div','pd-viewport');viewport.tabIndex=0;viewport.setAttribute('aria-label',tr('连接图，可滚动与缩放','Connection diagram, scroll and zoom'));
  const world=make('div','pd-world'),canvas=make('div','pd-canvas');world.append(canvas);viewport.append(world);
  const inspector=make('section','pd-inspector');inspector.hidden=true;inspector.setAttribute('aria-label',tr('连接详情','Connection details'));
  const note=make('p','pd-footer-note',tr('配置关系 ≠ 固件执行验证；点击对象或连线查看字段与来源。','Configured topology ≠ verified firmware execution. Select a node or edge for fields and provenance.'));
  const docked=Boolean(summaryHost)&&!compact;
  if(docked){
    shell.classList.add('pd-docked');
    summaryHost.append(counts);
    shell.append(state,toolbar,viewport,inspector,note);
  }else shell.append(counts,state,toolbar,viewport,inspector,note);
  container.append(shell);
  let graph,allGraph,view='control',filter=scopeControllerId,selected=null,layout=null,zoom=1,disposed=false,frame=0,lastSignature='';
  const selectionFor=item=>({kind:item.kind,controllerId:item.controllerId,id:item.entityId??item.id,instanceId:item.instanceId,nodeId:graph.nodes.includes(item)?item.id:undefined,
    edgeId:graph.edges.includes(item)?item.id:undefined,path:item.path,source:item.source??item.provenance?.source??'saved'});
  const labelFor=id=>graph.nodes.find(node=>node.id===id)?.label??id;
  const nodeKinds={
    actuator:tr('执行器','Actuator'),joint:tr('关节','Joint'),body:tr('刚体','Body'),
    mount:tr('安装点','Mount'),sensor:tr('反馈','Sensor'),unresolved:tr('缺失','Missing')
  };
  const caption=item=>docked&&nodeKinds[item.kind]?`${nodeKinds[item.kind]} · ${item.label}`:item.label;
  // Only follow an explicit signal path. More than one actuator may share a
  // joint, so keep separate, named actions for each driver.
  function driveRoutes(item){
    const from=(to,kind)=>graph.edges.filter(edge=>edge.to===to&&edge.kind===kind).map(edge=>graph.nodes.find(node=>node.id===edge.from));
    // A joint on which a body is mounted drives that body. A joint for
    // which it is the support does not establish such a drive route.
    const joints=item.kind==='body'?from(item.id,'joint-child').filter(node=>node?.kind==='joint'):[];
    const drivers=item.kind==='body'?joints.flatMap(node=>from(node.id,'actuator-joint')):
      item.kind==='joint'?from(item.id,'actuator-joint'):item.kind==='actuator'?[item]:[];
    const routes=[];
    const add=(node,jointId)=>{
      if(node?.kind!=='device'||node.source==='draft'||routes.some(route=>route.nodeId===node.id&&route.jointId===jointId))return;
      routes.push({...selectionFor(node),jointId});
    };
    if(item.kind==='device')add(item);
    for(const actuator of drivers)for(const node of from(actuator.id,'actuator-control'))add(node,actuator.jointId);
    if(item.kind==='sensor'){
      const joint=from(item.id,'sensor-joint').find(node=>node?.kind==='joint');
      for(const edge of graph.edges)if(edge.from===item.id&&edge.kind==='sensor-device')add(graph.nodes.find(node=>node.id===edge.to),joint?.entityId);
    }
    return routes;
  }
  let returnFocus=null,autoFit=docked;
  function closeInspector(){
    inspector.hidden=true;selected=null;markSelection();
    if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});
    returnFocus=null;
  }
  shell.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&!inspector.hidden){event.preventDefault();event.stopPropagation();closeInspector();}
  });
  function choose(item,{notify=true}={}){
    if(canvas.contains(doc.activeElement))returnFocus=doc.activeElement;
    else if(!inspector.contains(doc.activeElement))returnFocus=null;
    const anchor=layout?.placed.get(item.id);
    if(docked){
      const active=doc.activeElement?.getBoundingClientRect();
      const x=anchor?(anchor.x+anchor.width/2)*zoom-viewport.scrollLeft:
        active?active.left+active.width/2-viewport.getBoundingClientRect().left:0;
      inspector.classList.toggle('pd-left',x>viewport.clientWidth/2);
    }
    selected=item.id;inspector.hidden=false;inspector.replaceChildren();
    const heading=make('div','pd-inspector-heading');heading.append(make('strong','',caption(item)??item.entityId??item.id),button('×',closeInspector));
    heading.lastElementChild.setAttribute('aria-label',tr('关闭连接详情','Close connection details'));
    const facts=make('dl','pd-facts');
    const add=(label,value)=>{facts.append(make('dt','',label),make('dd','',value));};
    if(item.controllerId)add(tr('主控实例','Controller'),graph.groups.find(group=>group.id===item.controllerId)?.name??item.controllerId);
    if(item.from)add(tr('连接','Connection'),`${labelFor(item.from)} → ${labelFor(item.to)}`);
    for(const field of item.facts??[])add(field.label,field.value);
    if(item.estimate)add(tr('参数来源','Parameter source'),tr('估计参数，需实测校准','Estimated parameters; calibration required'));
    if(item.parameterSource?.kind&&!item.estimate)add(tr('参数来源','Parameter source'),item.parameterSource.kind);
    if(item.parameterSource?.reference)add(tr('参考资料','Reference'),item.parameterSource.reference);
    if(item.parameterSource?.note)add(tr('参数说明','Parameter note'),item.parameterSource.note);
    if(item.provenance?.basis)add(tr('关系依据','Relationship basis'),item.provenance.basis);
    add(tr('配置字段','Configuration field'),item.path||'/');
    add(tr('状态','State'),item.draft?tr('已保存的接线草稿，尚未应用','Saved wiring draft, not yet applied'):
      (item.source??item.provenance?.source)==='draft'?tr('未应用草稿','Unapplied draft'):tr('已保存配置；未核验执行','Saved configuration; execution not verified'));
    const related=graph.edges.filter(edge=>edge.from===item.id||edge.to===item.id);
    if(related.length){
      const links=make('div','pd-related');links.append(make('strong','',tr(`相关连接 ${related.length} 条`,`Related connections: ${related.length}`)));
      for(const edge of related){const other=edge.from===item.id?edge.to:edge.from;links.append(button(`${edge.label} · ${labelFor(other)}`,()=>choose(edge),'pd-related-link'));}
      inspector.append(heading,facts,links);
    }else inspector.append(heading,facts);
    if(onInspect){
      const routes=driveRoutes(item);
      for(const route of routes){
        const suffix=routes.length>1?` · ${route.instanceId}`:'';
        heading.after(button(tr('查看驱动与供电','Inspect drive and power')+suffix,()=>onInspect(route)));
      }
    }
    if(onLocate&&item.source==='saved'&&['body','joint'].includes(item.kind)){
      heading.after(button(tr('在机构运动中定位','Locate in mechanism'),()=>onLocate(selectionFor(item))));
    }
    if(docked&&item.from){
      const ends=[item.from,item.to].map(id=>graph.nodes.find(node=>node.id===id)).filter(Boolean);
      if(ends.length===2)heading.after(relationRow('',[ends[0],'→',ends[1]]));
    }
    inspector.scrollTop=0;
    if(docked&&notify)heading.lastElementChild.focus({preventScroll:true});
    markSelection();if(notify)onSelect(selectionFor(item));
  }
  function markSelection(){for(const node of canvas.querySelectorAll('[data-node-id],[data-edge-id]'))node.setAttribute('aria-pressed',String((node.dataset.nodeId??node.dataset.edgeId)===selected));}
  function applyZoom(){
    if(!layout)return;canvas.style.transform=`scale(${zoom})`;world.style.width=`${layout.width*zoom}px`;world.style.height=`${layout.height*zoom}px`;zoomValue.textContent=`${Math.round(zoom*100)}%`;
  }
  function setZoom(value){autoFit=false;zoom=Math.round(Math.min(1.8,Math.max(.5,value))*100)/100;applyZoom();}
  function fitWidth(){if(layout&&viewport.clientWidth>0){setZoom(Math.min(1,(viewport.clientWidth-4)/layout.width));viewport.scrollLeft=0;}}
  function resize(){if(layout&&autoFit&&viewport.clientWidth>0){zoom=Math.max(.78,Math.min(1,(viewport.clientWidth-4)/layout.width));applyZoom();}}
  const scales=new Map();
  function setView(value){
    if(docked){
      scales.set(view,{zoom,autoFit});
      ({zoom,autoFit}=scales.get(value)??{zoom:1,autoFit:true});
    }
    view=value;selected=null;inspector.hidden=true;draw();viewport.scrollTop=viewport.scrollLeft=0;
    onViewChange?.();
  }
  function nodeCard(node,box){
    const card=button('',()=>choose(node),'pd-node');card.dataset.nodeId=node.id;card.dataset.kind=node.kind;
    if(typeof node.connected==='boolean')card.dataset.connected=String(node.connected);
    card.style.cssText=`left:${box.x}px;top:${box.y}px;width:${box.width}px;height:${box.height}px`;
    card.setAttribute('aria-label',`${node.label} · ${node.controllerId}`);
    card.append(make('strong','pd-node-title',node.label));
    const shown=node.kind==='controller'?node.facts.filter(field=>field.label!==tr('主控实例','Controller instance')):node.facts;
    for(const field of shown.slice(0,['power-input','power-rail'].includes(node.kind)?1:2))card.append(make('span','pd-node-fact',`${field.label} · ${field.value}`));
    if(node.consumers?.length)card.append(make('span','pd-node-consumers',tr(`${node.consumers.length} 个显式执行器绑定`,`${node.consumers.length} explicit actuator consumers`)));
    else if(node.kind==='power-rail')card.append(make('span','pd-node-consumers',tr('未声明执行器消费者','No actuator consumer declared')));
    card.title=[node.label,...node.facts.map(field=>`${field.label}: ${field.value}`),...(node.consumers?.map(item=>item.id)??[])].join('\n');
    canvas.append(card);
  }
  function diagram(){
    layout=diagramLayout(graph,view,docked);canvas.style.width=`${layout.width}px`;canvas.style.height=`${layout.height}px`;
    const lines=svg('svg',{width:layout.width,height:layout.height,'aria-label':tr('连接线','Connection edges'),role:'group'});lines.classList.add('pd-lines');
    for(const group of layout.groups){
      const outline=make('div','pd-controller-group');outline.style.cssText=`left:${group.x}px;top:${group.y}px;width:${group.width}px;height:${group.height}px`;canvas.append(outline);
      if(view==='power'){
        const caption=make('span','pd-group-caption',graph.groups.find(item=>item.id===group.id)?.name??group.id);
        caption.style.cssText=`left:${group.x+12}px;top:${group.y+7}px`;canvas.append(caption);
      }
    }
    for(const edge of layout.edges){
      let a=layout.placed.get(edge.from),b=layout.placed.get(edge.to);if(!a||!b)continue;
      if(edge.kind==='logical-link'&&a.y>b.y)[a,b]=[b,a];
      const vertical=Math.abs(a.x-b.x)<5;
      const sx=vertical?a.x+a.width/2:a.x+a.width,sy=vertical?a.y+a.height:a.y+a.height/2,tx=vertical?b.x+b.width/2:b.x,ty=vertical?b.y:b.y+b.height/2;
      const bend=Math.max(20,Math.abs(tx-sx)*.5),d=vertical&&docked&&edge.kind==='logical-link'?
        (ty-sy<70?`M${sx},${sy} V${ty}`:`M${a.x},${sy-a.height/2} H5 V${ty+b.height/2} H${b.x}`):vertical?`M${sx},${sy} C${sx-55},${sy+20} ${tx-55},${ty-20} ${tx},${ty}`:`M${sx},${sy} C${sx+bend},${sy} ${tx-bend},${ty} ${tx},${ty}`;
      const path=svg('path',{d,tabindex:0,role:'button','aria-label':`${edge.label} · ${labelFor(edge.from)} → ${labelFor(edge.to)}`});
      path.dataset.edgeId=edge.id;path.dataset.kind=edge.kind;path.classList.add('pd-edge');if(edge.modelRule)path.classList.add('pd-model-edge');
      if(typeof edge.connected==='boolean')path.dataset.connected=String(edge.connected);
      path.addEventListener('click',()=>choose(edge));path.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();choose(edge);}});
      lines.append(path);
      if(edge.kind==='logical-link'){
        const label=make('span','pd-edge-label',edge.label==='esp-now-logical'?tr('ESP-NOW 逻辑链路','ESP-NOW logical link'):edge.label);
        label.style.cssText=`left:${Math.max(12,sx-130)}px;top:${docked?sy+3:(sy+ty)/2-12}px`;
        label.title=tr('虚拟逻辑链路；未模拟物理射频','Virtual logical link; physical RF is not simulated');canvas.append(label);
      }
    }
    canvas.append(lines);for(const node of layout.nodes){const box=layout.placed.get(node.id);if(box)nodeCard(node,box);}
    if(!layout.nodes.length)canvas.append(make('p','pd-empty',view==='power'?tr('此范围没有保存电池或电源轨配置。','This scope has no configured battery or supply rail.'):tr('此范围没有保存连接配置。','This scope has no saved connections.')));
    if(autoFit)resize();else applyZoom();
  }
  function relationRow(label,items){
    const row=make('div','pd-relation-row');if(label)row.append(make('span','pd-relation-label',label));
    for(const item of items){
      if(typeof item==='string'){row.append(make('span','pd-relation-arrow',item));continue;}
      const entry=button(caption(item),()=>choose(item),'pd-relation-node');
      entry.dataset.nodeId=item.id;entry.dataset.kind=item.kind;row.append(entry);
    }
    return row;
  }
  function mechanical(){
    layout=null;world.style.width='100%';world.style.height='auto';canvas.style.cssText='';
    const nodes=new Map(graph.nodes.map(node=>[node.id,node])),body=make('div','pd-relations');
    const sections=[['actuator',tr('驱动 → 执行器 → 关节','Driver → actuator → joint')],['sensor',tr('关节反馈与外设样本','Joint feedback and peripheral samples')],['mount',tr('电子对象 → 安装件 → 刚体','Electronic target → mount → body')]];
    for(const [kind,title]of sections){
      const items=graph.nodes.filter(node=>node.kind===kind);if(!items.length)continue;
      const section=make('section','pd-relation-section');section.append(make('h4','',`${title} · ${items.length}`));
      for(const node of items){
        const incoming=graph.edges.filter(edge=>edge.to===node.id&&edge.category==='mechanical'),outgoing=graph.edges.filter(edge=>edge.from===node.id&&edge.category==='mechanical');
        const from=incoming.map(edge=>nodes.get(edge.from)).filter(Boolean),to=outgoing.map(edge=>nodes.get(edge.to)).filter(Boolean);
        const relationships=[...from.flatMap(item=>[item,'→']),node,...to.flatMap(item=>['→',item])];
        if(docked&&kind==='actuator'){
          const child=graph.edges.find(edge=>edge.kind==='joint-child'&&edge.from===to[0]?.id);
          if(child&&nodes.has(child.to))relationships.push('→',nodes.get(child.to));
        }
        const controls=incoming.map(edge=>edge.label).join(' · ');
        section.append(relationRow(controls||graph.groups.find(group=>group.id===node.controllerId)?.name||'',relationships));
      }
      body.append(section);
    }
    const physical=graph.nodes.filter(node=>['joint','body'].includes(node.kind));
    if(physical.length){const details=make('details','pd-physical');details.append(make('summary','',tr(`全部刚体与关节 · ${physical.length}`,`All bodies and joints · ${physical.length}`)));for(const node of physical){
      const entry=button(caption(node),()=>choose(node),'pd-relation-node');entry.dataset.nodeId=node.id;entry.dataset.kind=node.kind;details.append(entry);
    }body.append(details);}
    if(!body.children.length)body.append(make('p','pd-empty',tr('此范围未保存机械安装、执行器或传感器绑定。','No mechanical mounts, actuator or sensor bindings are saved in this scope.')));
    canvas.append(body);
  }
  function draw(){
    canvas.replaceChildren();for(const [id,button]of viewButtons){button.setAttribute('aria-selected',String(id===view));button.tabIndex=id===view?0:-1;}
    navigation.hidden=view==='mechanical';if(view==='mechanical')mechanical();else diagram();markSelection();
  }
  function refresh(){
    if(disposed)return;
    const project=getProject()??{},catalog=getCatalog()??{},overrides={};
    const override=getSystemOverride?.();if(override&&scopeControllerId!==undefined)overrides[scopeControllerId]=override;
    allGraph=projectConnectionGraph(project,{catalog,locale,scopeControllerId,systemOverrides:overrides});
    if(filter!==undefined&&!allGraph.groups.some(group=>group.id===filter))filter=scopeControllerId;
    graph=filter===undefined?allGraph:projectConnectionGraph(project,{catalog,locale,scopeControllerId:filter,systemOverrides:overrides});
    const signature=JSON.stringify(graph);if(signature===lastSignature)return;lastSignature=signature;
    scope.replaceChildren(new win.Option(tr('整个项目','Whole project'),''),...allGraph.groups.map(group=>new win.Option(group.name,group.id)));scope.value=filter??'';
    counts.replaceChildren();for(const [count,label]of [[graph.summary.controllers,tr('主控','controllers')],[graph.summary.routedDevices,tr('系统外设','system peripherals')],
      [graph.summary.accessories,tr('目录配件','catalog accessories')],[graph.summary.packs,tr('电池','packs')],[graph.summary.rails,tr('电源轨','rails')]])if(!docked||count)counts.append(make('span','pd-count',`${count} ${label}`));
    state.textContent=graph.groups.some(group=>group.source==='draft')?tr('显示未应用的系统草稿','Showing an unapplied system draft'):
      graph.edges.some(edge=>edge.draft)?tr('包含尚未应用的接线草稿','Includes an unapplied wiring draft'):tr('已保存配置 · 可切换主控范围查看','Saved configuration · choose a controller scope to inspect');
    if(docked){
      state.hidden=!graph.groups.some(group=>group.source==='draft')&&!graph.edges.some(edge=>edge.draft);
      counts.title=state.textContent;viewport.title=note.textContent;
    }
    selected=null;inspector.hidden=true;draw();viewport.scrollTop=viewport.scrollLeft=0;
  }
  function focus(selection){
    const item=graph.nodes.find(node=>node.id===selection?.nodeId||node.kind===selection?.kind&&node.controllerId===selection?.controllerId&&[node.entityId,node.instanceId].includes(selection?.instanceId??selection?.id))??graph.edges.find(edge=>edge.id===selection?.edgeId);
    if(!item)return false;
    if(item.category!==view)setView(item.category==='mechanical'?'mechanical':item.category);
    choose(item,{notify:false});
    if(frame)win.cancelAnimationFrame(frame);frame=win.requestAnimationFrame(()=>{
      frame=0;
      const node=[...canvas.querySelectorAll('[data-node-id],[data-edge-id]')].find(el=>(el.dataset.nodeId??el.dataset.edgeId)===item.id);
      if(!node)return;
      const details=node.closest('details');if(details)details.open=true;
      const box=node.getBoundingClientRect(),bounds=viewport.getBoundingClientRect();
      viewport.scrollTop+=box.top+box.height/2-bounds.top-viewport.clientHeight/2;
      viewport.scrollLeft+=box.left+box.width/2-bounds.left-viewport.clientWidth/2;
      if(docked)inspector.classList.toggle('pd-left',node.getBoundingClientRect().left+box.width/2>bounds.left+viewport.clientWidth/2);
    });return true;
  }
  scope.addEventListener('change',()=>{filter=scope.value||undefined;lastSignature='';refresh();});
  tabs.addEventListener('keydown',event=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();
    const index=views.findIndex(([id])=>id===view),next=event.key==='Home'?0:event.key==='End'?views.length-1:(index+(event.key==='ArrowRight'?1:-1)+views.length)%views.length;
    setView(views[next][0]);viewButtons.get(view).focus();
  });
  const observer=docked&&win.ResizeObserver?new win.ResizeObserver(resize):null;
  observer?.observe(viewport);
  const stop=subscribe?.(()=>refresh());refresh();
  return {refresh,getGraph:()=>graph,focus,getView:()=>view,
    showView(value){if(viewButtons.has(value)&&value!==view)setView(value);},
    dispose(){if(disposed)return;disposed=true;if(frame)win.cancelAnimationFrame(frame);observer?.disconnect();stop?.();counts.remove();shell.remove();}};
}
