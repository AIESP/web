// Describe the projected runtime routes, including devices that stay visual.
// A line drawn in the draft alone says nothing about guest support.
export function wiringReview({current,next,catalog,hasFirmware,locale}){
  const tr=(zh,en)=>/^en\b/i.test(locale)?en:zh;
  const product=catalog.products.find(item=>item.id===next.productId);
  const names=new Map([...catalog.accessories,...(current.localAccessories||[])].map(item=>[item.id,item.name]));
  const label=item=>names.get(item?.catalogId)||item?.catalogId;
  const byId=new Map(next.accessories.map(item=>[item.id,item]));
  const physical=[],logical=[],visual=[];
  for(const item of next.accessories){
    const {wiring}=item;
    if(wiring.mode==='physical'){
      const port=wiring.viaAccessoryId
        ? [label(byId.get(wiring.viaAccessoryId))||wiring.viaAccessoryId,wiring.portId].join(' · ')
        : product?.interfaces?.find(port=>port.id===wiring.interfaceId)?.name||wiring.interfaceId;
      physical.push([label(item),port].join(' · '));
    }else if(wiring.mode==='logical')logical.push([label(item),wiring.port.toUpperCase()].join(' · '));
    else visual.push(label(item));
  }
  const removed=current.accessories.filter(item=>!byId.has(item.id)).map(label);
  const name=product?.name||next.productId;
  const restart=hasFirmware?tr('请随后重新启动固件。','Restart the firmware afterward.'):tr('此主控尚未选择固件。运行前请先选择程序或编译源码。','Choose firmware or build the source before starting this controller.');
  return {
    locale,danger:false,title:tr('将接线应用到 '+name+'？','Apply wiring to '+name+'?'),
    description:product?.runtime?.board?tr('应用会停止此主控的仿真，保留 Flash 和 TF 数据。','Applying stops this controller and keeps Flash and TF data. ')+restart:tr('当前主控仅支持预览。','This controller supports preview only.'),
    details:[
      {label:tr('接入主控','Connected to controller'),items:physical},
      {label:tr('逻辑输入','Logical inputs'),items:logical},
      {label:tr('仅显示外观','Visual only'),items:visual},
      {label:tr('从运行配置移除','Removed from runtime'),items:removed},
    ].filter(group=>group.items.length),
    confirmLabel:tr('应用接线','Apply wiring'),
  };
}
