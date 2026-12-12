// Join only explicit IDs in one controller's applied system. A matching
// node name in an imported mesh does not establish a drive or power link.
export function tracePeripheral(spec, instanceId) {
  const circuit=spec?.electronics, plant=spec?.plant;
  if(!circuit||!instanceId)return null;
  const i2c=circuit.devices?.find(item=>item.instanceId===instanceId);
  const device=i2c??circuit.rs485?.find(item=>item.instanceId===instanceId);
  if(!device)return null;
  const rails=new Map(plant?.powerNetwork?.rails?.map(rail=>[rail.id,rail]));
  function supply(id) {
    const path=[],seen=new Set();
    while(id&&!seen.has(id)){
      seen.add(id);
      const rail=rails.get(id);
      if(!rail){path.unshift({id,missing:true});break;}
      path.unshift({id,voltageV:rail.voltageV});
      id=rail.inputRailId;
    }
    return path;
  }
  function relation(type,item) {
    const joint=plant.joints?.find(joint=>joint.id===item.jointId);
    const channels=[item.pwm,item.reversePwm].filter(pwm=>pwm?.instanceId===instanceId).map(pwm=>pwm.channel);
    return {type,id:item.id??item.instanceId,kind:item.kind,channels,jointId:item.jointId,
      parentId:joint?.parentId,childId:joint?.childId,rails:supply(item.railId)};
  }
  const actuators=(plant?.actuators??[]).filter(item=>[item.drive,item.pwm,item.reversePwm].some(ref=>ref?.instanceId===instanceId));
  const sensors=(plant?.sensors??[]).filter(item=>item.instanceId===instanceId);
  const mounts=(plant?.mounts??[]).filter(m=>m.target?.kind==='accessory'&&m.target.id===instanceId);
  return {instanceId,kind:device.kind,protocol:i2c?'I²C':'RS485',port:i2c?circuit.port:device.port,address:device.address,
    mounts:mounts.map(item=>({bodyId:item.bodyId,id:item.id,collision:!!item.collision})),
    links:[...actuators.map(item=>relation('actuator',item)),...sensors.map(item=>relation('sensor',item))]};
}

export function jointPeripheral(spec,jointId,activeId) {
  if(!jointId)return null;
  const candidates=[
    ...(spec?.plant?.actuators??[]).filter(item=>item.jointId===jointId).flatMap(item=>[item.drive,item.pwm,item.reversePwm].map(ref=>ref?.instanceId)),
    ...(spec?.plant?.sensors??[]).filter(item=>item.jointId===jointId).map(item=>item.instanceId),
  ].filter(Boolean);
  return candidates.includes(activeId)?activeId:candidates[0]??null;
}

export function relatedJoint(trace,activeId) {
  const linked=trace?.links.map(item=>item.jointId).filter(Boolean)??[];
  return linked.includes(activeId)?activeId:linked[0]??null;
}

export function peripheralRoute(trace) {
  if(!trace)return '';
  const address=trace.protocol==='I²C'&&Number.isInteger(trace.address)?'0x'+trace.address.toString(16).toUpperCase():trace.address;
  return [trace.protocol,trace.port,address].filter(value=>value!=null).join(' · ');
}

/** Tell a parent supporting an actuator apart from the body it moves.
 * Peripheral, body and joint IDs are local to this one controller. */
export function bodyPeripheralLinks(spec,bodyId) {
  if(!bodyId||!spec?.plant?.bodies?.some(body=>body.id===bodyId))return [];
  const circuit=spec.electronics,results=[];
  for(const device of [...(circuit?.devices??[]),...(circuit?.rs485??[])]){
    const trace=tracePeripheral(spec,device.instanceId);
    if(!trace)continue;
    const {instanceId,kind,protocol,port,address}=trace;
    const deviceInfo={instanceId,kind,protocol,port,address};
    for(const link of trace.links){
      if(link.childId!==bodyId&&link.parentId!==bodyId)continue;
      results.push({...deviceInfo,...link,deviceKind:kind,role:link.childId===bodyId?'child':'parent'});
    }
    for(const mount of trace.mounts){
      if(mount.bodyId===bodyId)results.push({...deviceInfo,role:'mount',type:'mount',id:mount.id,channels:[]});
    }
  }
  const order={child:0,parent:1,mount:2};
  return results.sort((a,b)=>order[a.role]-order[b.role]);
}
