import {reservedPins,routeUsesReservedPin} from './external-pins.js';
// Exact audited products only. A U006 is four-wire parallel copper, not a mux.
export const UNIT_DUAL_BUTTON_ID='m5stack-unit-dual-button-u025';
export const UNIT_RELAY_ID='m5stack-unit-relay-u023';
export const UNIT_BUTTON_ID='m5stack-unit-button-u027';
export const UNIT_RGB_ID='m5stack-unit-rgb-u003';
export const UNIT_ANGLE_ID='m5stack-unit-angle-u005';
export const UNIT_DLIGHT_ID='m5stack-unit-dlight-u136';
export const UNIT_ENV4_ID='m5stack-unit-env4-u001d';
export const UNIT_PIR_ID='m5stack-unit-pir-u004';
export const UNIT_HUB_ID='m5stack-unit-hub-u006';
export const HUB_PORTS=['port-1','port-2','port-3'];
export const MAX_HUB_DEPTH=8;
export const unitButtonControl=(id,control='button')=>`accessory:${id}:${control}`;
export const buttonControls=route=>route.control==='button'?(route.controls||['button']):[];
export const releasedButtons=route=>route.controls?Object.fromEntries(route.controls.map(id=>[id,false])):false;
const supportedHost=product=>product?.id==='m5stack-stopwatch'&&product.runtime?.board==='stopwatch';
const coreMatrix=product=>product?.id==='m5stack-c158'&&product.runtime?.board==='corematrix';
const supportedI2cHost=product=>supportedHost(product)||coreMatrix(product);
const i2cPins=product=>coreMatrix(product)?[0,1]:[10,11];
const direct=instance=>instance?.wiring?.mode==='physical'&&instance.wiring.interfaceId==='grove'&&instance.wiring.viaAccessoryId===undefined&&instance.wiring.portId===undefined;
const auditedHub=definition=>definition?.id===UNIT_HUB_ID&&definition.model?.id==='passive-hub-u006';
export function unitHubRoute(product,instance,definition,scene,catalog) {
  if(!auditedHub(definition)||reservedPins(product?.interfaces?.find(port=>port.id==='grove'&&port.external===true)).length)return null;
  const through=hostRoute(product,instance,scene,catalog,supportedI2cHost,MAX_HUB_DEPTH-1);
  return through?{model:'passive-hub-u006',port:'grove',hub:true,...through}:null;
}
function hostRoute(product,instance,scene,catalog,supported=supportedHost,maxDepth=MAX_HUB_DEPTH) {
  if(!supported(product))return null;
  if(direct(instance))return {};
  let current=instance;
  const seen=new Set([instance?.id]),ancestors=[];
  for(let depth=0;depth<maxDepth;depth++) {
    const wiring=current?.wiring;
    if(wiring?.mode!=='physical'||wiring.interfaceId!==undefined||!HUB_PORTS.includes(wiring.portId)||!wiring.viaAccessoryId||seen.has(wiring.viaAccessoryId))return null;
    const matches=scene?.accessories?.filter(item=>item.id===wiring.viaAccessoryId)||[];
    if(matches.length!==1)return null;
    const parent=matches[0],definition=catalog?.accessories?.find(item=>item.id===parent.catalogId);
    if(!auditedHub(definition)||reservedPins(product?.interfaces?.find(port=>port.id==='grove'&&port.external===true)).length)return null;
    seen.add(parent.id);ancestors.unshift(parent.id);
    if(direct(parent))return {viaAccessoryId:instance.wiring.viaAccessoryId,portId:instance.wiring.portId,...(ancestors.length>1?{viaAccessoryIds:ancestors}:{})};
    current=parent;
  }
  return null;
}
function leafRoute(product,instance,definition,scene,catalog,id,model,fields,supported=supportedHost) {
  if(definition?.id!==id||definition.model?.id!==model)return null;
  const through=hostRoute(product,instance,scene,catalog,supported);
  const route=through?{model,port:'grove',...fields,...through}:null;
  return route&&!routeUsesReservedPin(product,route)?route:null;
}
export const unitButtonRoute=(p,i,d,s,c)=>leafRoute(p,i,d,s,c,UNIT_BUTTON_ID,'gpio-button-u027',{pin:11,control:'button'});
export const unitDualButtonRoute=(p,i,d,s,c)=>leafRoute(p,i,d,s,c,UNIT_DUAL_BUTTON_ID,'gpio-dual-button-u025-v11',{pins:[10,11],control:'button',controls:['red','blue']});
export const unitRelayRoute=(p,i,d,s,c)=>leafRoute(p,i,d,s,c,UNIT_RELAY_ID,'gpio-relay-u023',{pin:10,output:'relay-u023'});
export const unitRgbRoute=(p,i,d,s,c)=>leafRoute(p,i,d,s,c,UNIT_RGB_ID,'sk6812-u003',{pin:10,output:'grove-u003'});
export const unitAngleRoute=(p,i,d,s,c)=>leafRoute(p,i,d,s,c,UNIT_ANGLE_ID,'potentiometer-u005-10k-curve',{pin:11,control:'knob'});
export const unitPirRoute=(p,i,d,s,c)=>leafRoute(p,i,d,s,c,UNIT_PIR_ID,'pir-u004-m5-2s',{pin:11,control:'motion'});
export const unitEnv4Route=(p,i,d,s,c)=>leafRoute(p,i,d,s,c,UNIT_ENV4_ID,'sht40-bmp280-u001d',{pins:i2cPins(p),addresses:[0x44,0x76],control:'environment'},supportedI2cHost);
export const unitDlightRoute=(p,i,d,s,c)=>leafRoute(p,i,d,s,c,UNIT_DLIGHT_ID,'bh1750fvi-u136',{pins:i2cPins(p),addresses:[0x23],control:'illuminance'},supportedI2cHost);
export const compatibleI2cRoutes=(a,b)=>Array.isArray(a.pins)&&Array.isArray(b.pins)&&a.pins.length===2&&a.pins.every((pin,index)=>pin===b.pins[index])&&Array.isArray(a.addresses)&&Array.isArray(b.addresses)&&!a.addresses.some(address=>b.addresses.includes(address));
export const physicalAccessoryRoute=(p,i,d,s,c)=>unitHubRoute(p,i,d,s,c)||unitButtonRoute(p,i,d,s,c)||unitDualButtonRoute(p,i,d,s,c)||unitRelayRoute(p,i,d,s,c)||unitRgbRoute(p,i,d,s,c)||unitAngleRoute(p,i,d,s,c)||unitEnv4Route(p,i,d,s,c)||unitDlightRoute(p,i,d,s,c)||unitPirRoute(p,i,d,s,c);
export function routedAccessories(scene,product,catalog) {
  return (scene?.accessories||[]).flatMap(instance=>{
    const definition=catalog?.accessories.find(item=>item.id===instance.catalogId),route=physicalAccessoryRoute(product,instance,definition,scene,catalog);
    return route?[{accessoryId:instance.id,...route}]:[];
  });
}
export const routedUnitButtons=(s,p,c)=>routedAccessories(s,p,c).filter(route=>route.control==='button');
export const accessoryPoweredPath=route=>route.connected!==false&&route.effectiveConnected!==false;

export function accessoryPhysicalDestinations(product,instance,definition,scene,catalog) {
  const result=[],items=scene?.accessories||[];
  const free=wiring=>!items.some(other=>other.id!==instance.id&&other.wiring?.mode==='physical'&&(wiring.interfaceId?other.wiring.interfaceId===wiring.interfaceId:other.wiring.viaAccessoryId===wiring.viaAccessoryId&&other.wiring.portId===wiring.portId));
  const offer=wiring=>{if(free(wiring)&&physicalAccessoryRoute(product,{...instance,wiring},definition,scene,catalog))result.push(wiring);};
  offer({mode:'physical',interfaceId:'grove'});
  for(const parent of items)if(parent.id!==instance.id&&unitHubRoute(product,parent,catalog?.accessories?.find(item=>item.id===parent.catalogId),scene,catalog))for(const portId of HUB_PORTS)offer({mode:'physical',viaAccessoryId:parent.id,portId});
  return result;
}

export function insertPhysicalAccessory(product,instance,definition,scene,catalog) {
  const items=scene.accessories.map(item=>({...item,wiring:{...item.wiring}})),next={...scene,accessories:items};
  const directRoute=physicalAccessoryRoute(product,{...instance,wiring:{mode:'physical',interfaceId:'grove'}},definition);
  if(!directRoute)return {...next,accessories:[...items,instance]};
  // Inserting the first passive hub retains a single previously direct leaf.
  if(directRoute.hub&&!items.some(item=>unitHubRoute(product,item,catalog?.accessories?.find(d=>d.id===item.catalogId),scene,catalog))) {
    let port=0;
    for(const item of items)if(item.wiring.mode==='physical'&&item.wiring.interfaceId==='grove'&&physicalAccessoryRoute(product,item,catalog?.accessories?.find(d=>d.id===item.catalogId),scene,catalog))item.wiring={mode:'physical',viaAccessoryId:instance.id,portId:HUB_PORTS[port++]};
  }
  const wiring=accessoryPhysicalDestinations(product,instance,definition,next,catalog)[0];
  if(!wiring)throw Error('受支持的物理插口已占用，或超出八层 U006 路径限制。请先调整接线，或以仅外观方式加入。');
  return {...next,accessories:[...items,{...instance,wiring}]};
}

// Read-only diagnosis for explicit assembly apply; never returns an executable route.
export function physicalAccessoryReservation(product,instance,definition,scene,catalog){
  const interfaces=(product?.interfaces||[]).map(port=>({...port,pins:(port.pins||[]).map(pin=>pin?.reserved===true?{...pin,reserved:false}:pin)}));
  const route=physicalAccessoryRoute({...product,interfaces},instance,definition,scene,catalog);
  if(!route)return false;
  return routeUsesReservedPin(product,route)||route.hub&&reservedPins(product?.interfaces?.find(port=>port.id===route.port&&port.external===true)).length>0;
}
