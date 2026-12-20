import {projectError} from './project.js';

export const MAX_SERIAL_COMMANDS=8;
const bytes=new TextEncoder();
export const GUEST_SERIAL_PORTS=Object.freeze(['uart0','uart1','usb']);
const labelOk=s=>typeof s==='string'&&s.trim()&&s.length<=24&&!/[\u0000-\u001f\u007f]/.test(s);

export function normalizeSerialCommands(items){
  if(!Array.isArray(items)||items.length>MAX_SERIAL_COMMANDS)throw projectError('INVALID_SERIAL_COMMANDS','Up to eight serial commands per controller.');
  return items.map(item=>{
    if(!labelOk(item?.label)||item.labelEn!==undefined&&!labelOk(item.labelEn)||!GUEST_SERIAL_PORTS.includes(item.port)
      ||typeof item.data!=='string'||!item.data.trim()||bytes.encode(item.data).length>128||
      !/^[^\u0000-\u001f\u007f]+(?:\r\n?|\n)?$/u.test(item.data)){
      throw projectError('INVALID_SERIAL_COMMANDS','Supply a label and one line up to 128 UTF-8 bytes including its line ending.');
    }
    return {label:item.label.trim(),...(item.labelEn?{labelEn:item.labelEn.trim()}:{}),port:item.port,data:item.data};
  });
}

export function readSerialCommands(workspace,target){
  const saved=workspace?.serialCommands;
  if(!Array.isArray(saved))return [];
  const row=saved.find(item=>item?.controllerId===target.id&&item.productId===target.scene?.productId);
  if(!row)return [];
  // A foreign workspace can have older or malformed presentation metadata.
  // It must never cause commands to be executed on import or during rendering.
  try{return normalizeSerialCommands(row.items);}catch{return [];}
}

export function updateSerialCommands(workspace,target,items){
  const saved=Array.isArray(workspace.serialCommands)?workspace.serialCommands:[];
  const serialCommands=saved.filter(row=>row?.controllerId!==target.id);
  const normalized=normalizeSerialCommands(items);
  if(normalized.length)serialCommands.push({controllerId:target.id,productId:target.scene.productId,items:normalized});
  return {...workspace,serialCommands};
}
