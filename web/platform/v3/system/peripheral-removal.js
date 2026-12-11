import {validateSystemSpec} from './system-spec.js';

const INSTANCE_ID=/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/;
const copy=value=>structuredClone(value);
const fail=(code,message,cause)=>{throw Object.assign(new Error(message,{cause}),{code});};

function contextFor(system,context) {
  const board=context.board??system?.electronics?.board;
  // This fallback checks internal references only. A project caller supplies
  // its actual controller/product and scene accessory IDs for full validation.
  const productId=context.productId??system?.plant?.mounts?.find(mount=>mount?.target?.kind==='controller')?.target.id;
  const accessoryIds=context.accessoryIds??[];
  return {board,productId,accessoryIds};
}

function routes(electronics) {
  return [
    ...electronics.devices.map(({instanceId,address})=>({instanceId,protocol:'i2c',port:electronics.port,address})),
    ...(electronics.rs485??[]).map(({instanceId,port,address})=>({instanceId,protocol:'rs485',port,address})),
  ];
}

/** Plan one removal without changing the project or running guest.
 * Reapplying spec reconfigures the guest through the normal fresh-worker path.
 * Meshes, source files, Flash and TF are outside this helper's scope.
 */
export function planPeripheralRemoval(system,instanceId,context={}) {
  if(typeof instanceId!=='string'||!INSTANCE_ID.test(instanceId))fail('INVALID_PERIPHERAL_ID','Choose an exact configured peripheral instance ID.');
  const {board,productId,accessoryIds}=contextFor(system,context);
  let before;
  try { before=validateSystemSpec(system,board,{productId,accessoryIds}); }
  catch(error){fail('PERIPHERAL_SYSTEM_INVALID','The current system must be valid before removing a peripheral: '+error.message,error);}
  const device=[...before.electronics.devices,...(before.electronics.rs485??[])].find(value=>value.instanceId===instanceId);
  if(!device)fail('PERIPHERAL_NOT_FOUND','The selected system has no peripheral instance '+instanceId+'.');
  const spec=copy(before),plant=spec.plant;
  const removed={
    devices:[copy(device)],
    routes:routes(before.electronics).filter(route=>route.instanceId===instanceId),
    actuators:[],sensors:[],mounts:[],
  };
  spec.electronics.devices=spec.electronics.devices.filter(value=>value.instanceId!==instanceId);
  if(spec.electronics.rs485)spec.electronics.rs485=spec.electronics.rs485.filter(value=>value.instanceId!==instanceId);
  if(plant){
    const drivenBy=actuator=>[actuator.pwm,actuator.reversePwm,actuator.drive].some(binding=>binding?.instanceId===instanceId);
    removed.actuators=plant.actuators.filter(drivenBy);
    removed.sensors=plant.sensors.filter(sensor=>sensor.instanceId===instanceId);
    removed.mounts=plant.mounts.filter(mount=>mount.target.kind==='accessory'&&mount.target.id===instanceId);
    plant.actuators=plant.actuators.filter(actuator=>!drivenBy(actuator));
    plant.sensors=plant.sensors.filter(sensor=>sensor.instanceId!==instanceId);
    plant.mounts=plant.mounts.filter(mount=>!(mount.target.kind==='accessory'&&mount.target.id===instanceId));
  }
  let normalized;
  try { normalized=validateSystemSpec(spec,board,{productId,accessoryIds}); }
  catch(error){fail('PERIPHERAL_REMOVAL_BLOCKED','This removal would leave an unsupported system dependency: '+error.message,error);}
  const retainedPlant=normalized.plant;
  const activeJoints=new Set(retainedPlant?.actuators.map(actuator=>actuator.jointId));
  const passiveJointIds=[...new Set(removed.actuators.map(actuator=>actuator.jointId))].filter(id=>!activeJoints.has(id));
  const passiveBodyIds=(retainedPlant?.joints??[]).filter(joint=>passiveJointIds.includes(joint.id)).map(joint=>joint.childId);
  return {
    spec:normalized,
    removed:copy(removed),
    preserved:copy({
      devices:[...normalized.electronics.devices,...(normalized.electronics.rs485??[])],
      routes:routes(normalized.electronics),
      bodies:retainedPlant?.bodies??[],joints:retainedPlant?.joints??[],
      actuators:retainedPlant?.actuators??[],sensors:retainedPlant?.sensors??[],mounts:retainedPlant?.mounts??[],
      battery:retainedPlant?.battery??null,powerNetwork:retainedPlant?.powerNetwork??null,
      passiveJointIds,passiveBodyIds,
    }),
    validation:{board,productId:productId??null,projectContextProvided:context.board!==undefined&&context.productId!==undefined},
    requiresReload:true,
  };
}
