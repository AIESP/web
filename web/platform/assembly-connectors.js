// Physical-family aliases and manufacturer-specific editing rules. These rules
// do not authorize pin maps, power flow, exact 3D mating or guest transport.
// Grove: https://wiki.seeedstudio.com/Grove_System/
// M5 explicitly supplies a "HY2.0-4P Grove Cable":
// https://docs.m5stack.com/en/unit/Unit_Hub
export const connectorFamily=type=>type==='Grove'?'HY2.0-4P':type;
const mateKinds=new Map([['ATOMIC-9P','direct'],['M5Stick-HAT-8P','direct'],['M-BUS','stack']]);
export const isMechanicalConnector=type=>mateKinds.has(type);
export const unknownRoleConnector=type=>/usb|header|terminal|fpc|3\.5mm|mmcx|ipex|1\.25mm|gh1\.25/i.test(type||'');
export const draftPortDirection=(type,host)=>unknownRoleConnector(type)?'unknown':host?'out':'in';
export function connectorForms(from,to){return mateKinds.has(from.connector)?[mateKinds.get(from.connector)]:(from.protocols||[]).includes('chain')&&(to.protocols||[]).includes('chain')?['bridge','cable']:['cable'];}

export function additionalAssemblyPorts(definition){
  // Catalog evidence: https://docs.m5stack.com/en/products/sku/M024
  // Stock through-header only; the loose right-angle header is not installed.
  if(definition?.id==='m5stack-module-bus-m024'&&definition.connector?.ports?.stock==='M-BUS pass-through plus breakout pads; loose 2x15 90degree header not preinstalled')return [{id:'stack-top',name:'上层 M-BUS（针序待核对）',direction:'out',connector:'M-BUS',protocols:[],pins:[],draft:true}];
  return [];
}

export function manufacturerAssemblyRestriction(node,host){
  // https://docs.m5stack.com/en/products/sku/M123
  // Exact host identities, never a name/family match against any Core board.
  if(node.definition?.id==='m5stack-module-extport-core2-m123'&&!['m5stack-k010','m5stack-k010-v11','m5stack-k010-aws','m5stack-k010-aws-v13'].includes(host?.id))return 'M123 资料明确限定 Core2；不能套用其他 Core 主机。';
  return null;
}
