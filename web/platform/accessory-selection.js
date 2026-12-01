import {accessoryBrand,accessoryBrands,accessoryInterface,filterAccessories} from './catalog-selection.js';

export const ALL_ACCESSORY_INTERFACES = '*';
export const ALL_ACCESSORY_BRANDS = '*';
const SIGNAL_ONLY_INTERFACES = new Set(['GPIO','I2C','I²C','SPI','QSPI','SDMMC','UART','I2S','I²S','CAN','RS485','USB']);

// Mechanical connector types only. Internal buses and unverified ports never
// become attachment choices; equal connector names do not imply pin compatibility.
export function productAccessoryInterfaces(product) {
  const types=new Map();
  for(const port of product?.interfaces||[]) {
    if(port.external!==true||typeof port.type!=='string'||!port.type.trim())continue;
    const type=port.type.trim();
    if(SIGNAL_ONLY_INTERFACES.has(type.toUpperCase()))continue;
    if(!types.has(type))types.set(type,{type,names:[]});
    const names=types.get(type).names;
    if(port.name&&port.name!==type&&!names.includes(port.name))names.push(port.name);
  }
  return [...types.values()].map(item=>({...item,label:item.names.length===1&&item.names[0].startsWith(item.type)?item.names[0]:item.names.length?`${item.type} · ${item.names.join(' / ')}`:item.type}));
}

export function accessoryChoicesForProduct(product,items,preferred={}) {
  const interfaces=productAccessoryInterfaces(product);
  const supported=type=>interfaces.some(item=>item.type===type);
  const connector=preferred.browseAll||preferred.connector===ALL_ACCESSORY_INTERFACES?ALL_ACCESSORY_INTERFACES:
    supported(preferred.connector)?preferred.connector:
    interfaces.find(port=>items.some(item=>accessoryInterface(item)===port.type))?.type||interfaces[0]?.type||'';
  const matching=connector===ALL_ACCESSORY_INTERFACES?items:connector?items.filter(item=>accessoryInterface(item)===connector):[];
  const brands=accessoryBrands(matching),brand=preferred.brand===ALL_ACCESSORY_BRANDS?ALL_ACCESSORY_BRANDS:brands.includes(preferred.brand)?preferred.brand:brands.includes(product?.manufacturer)?product.manufacturer:brands[0]||'';
  const choices=filterAccessories(matching,{brand:brand===ALL_ACCESSORY_BRANDS?'':brand}),id=choices.some(item=>item.id===preferred.id)?preferred.id:choices[0]?.id||'';
  let notice=connector===ALL_ACCESSORY_INTERFACES?'正在浏览全部配件，未按当前设备接口筛选。':
    !interfaces.length?'外部接口资料待核对；可选择“所有接口”浏览配件。':
    !matching.length?'此接口暂无收录配件。':'按当前设备的外部接口筛选；连接方式在加入后设置。';
  if(choices.find(item=>item.id===id)?.connector?.voltage===null)notice+=' 连接电压资料待核实；接口名称相同不表示允许接线。';
  return {interfaces,connector,brands,brand,choices,id,notice};
}

export function accessorySearchPreference(product,item) {
  const connector=accessoryInterface(item);
  return {brand:accessoryBrand(item),connector,id:item.id,browseAll:!productAccessoryInterfaces(product).some(port=>port.type===connector)};
}

// Browsing categories never establish electrical or mechanical compatibility.
// Collection membership is linked by exact catalogId from the official audit.
export function accessoryBrowserChoices(items,preferred={},listings=[]) {
  const brands=accessoryBrands(items),brand=preferred.brand===ALL_ACCESSORY_BRANDS?ALL_ACCESSORY_BRANDS:brands.includes(preferred.brand)?preferred.brand:brands.includes('M5Stack')?'M5Stack':brands[0]||ALL_ACCESSORY_BRANDS;
  const scoped=items.filter(item=>brand===ALL_ACCESSORY_BRANDS||accessoryBrand(item)===brand),families=new Map();
  const names={unit:'Unit','for-stick':'Stick HAT / 底座','for-atom':'Atom 底座','for-stack':'Stack 模块 / 底座','for-chain':'Chain'};
  for(const row of listings)if(names[row.collection])for(const catalogId of row.catalogIds||[])if(!families.has(catalogId))families.set(catalogId,{id:row.collection,name:names[row.collection]});
  const family=item=>families.get(item.id)||item.family,hasFamilies=brand!==ALL_ACCESSORY_BRANDS&&scoped.some(item=>family(item));
  const groups=hasFamilies?[...new Map(scoped.map(item=>{const f=family(item)||{id:'unclassified',name:'未分系列'};return [f.id,f];})).values()]:[...new Set(scoped.map(accessoryInterface))].map(type=>({id:type,name:type}));
  const requested=preferred.group??preferred.family??preferred.connector,group=groups.some(g=>g.id===requested)?requested:ALL_ACCESSORY_INTERFACES;
  const choices=filterAccessories(scoped.filter(item=>group===ALL_ACCESSORY_INTERFACES||(hasFamilies?(family(item)?.id||'unclassified')===group:accessoryInterface(item)===group)));
  return {brands,brand,groups,group,groupLabel:hasFamilies?'系列':'接口',choices,id:choices.some(item=>item.id===preferred.id)?preferred.id:choices[0]?.id||'',notice:hasFamilies?'按官方系列浏览；连接位置在添加后选择，系列不代表接口兼容。':'按接口浏览；品牌不限时保留完整配件名称。'};
}
