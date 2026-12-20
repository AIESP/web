import {searchProducts,productOptionLabel,productIdentityLabel} from './catalog-selection.js';
import {createAccessoryResults} from './accessory-search-ui.js';

export function mountDeviceSearch({button, products, onSelect, onError}) {
  return mountCatalogSearch({button,onSelect,onError,kind:'device',label:'设备',getItems:()=>products});
}
export function mountAccessorySearch({button, getItems, getActuators, getPreview, onSelect, onError}) {
  return mountCatalogSearch({button,onSelect,onError,kind:'accessory',label:'配件',getItems,getActuators,getPreview});
}

function mountCatalogSearch({button,onSelect,onError,kind,label,getItems,getActuators,getPreview}) {
  if (!button) return;
  const node = (tag, text) => { const item = document.createElement(tag); if (text) item.textContent=text; return item; };
  const dialog = node('dialog'); dialog.id=`${kind}-search-dialog`; dialog.className='device-search-dialog'; dialog.setAttribute('aria-labelledby',`${kind}-search-title`);
  const heading=node('div');heading.className='dialog-heading';
  const title=node('h2',`搜索所有${label}`);title.id=`${kind}-search-title`;
  const close=node('button','×');close.type='button';close.className='icon-button';close.setAttribute('aria-label',`关闭${label}搜索`);heading.append(title,close);
  const input=node('input');input.type='search';input.placeholder='品牌、系列、型号或 SKU';input.setAttribute('aria-label',`跨品牌搜索${label}`);
  const count=node('p');count.className='helper';count.setAttribute('role','status');
  const results=node('div');results.className='device-search-results';
  dialog.append(heading,input,count,results);document.body.append(dialog);
  function makeRow(id,select=onSelect) {
    const row=node('button');row.type='button';row.className='device-search-result';
    if(select===onSelect)row.dataset.productId=id;else row.dataset.presetId=id;
    row.addEventListener('click',async()=>{dialog.close();try{await select(id);}catch(error){onError(error);}});
    return row;
  }
  const accessories=kind==='accessory' ? createAccessoryResults({node,dialog,input,count,results,makeRow,getItems,getActuators,getPreview}) : null;
  function render(){
    if(accessories)return accessories.render();
    const matches=searchProducts(getItems(),input.value);count.textContent=`${matches.length} 款设备`;results.replaceChildren();
    for(const product of matches){
      const row=makeRow(product.id);
      const description=[productIdentityLabel(product),product.chip?.toUpperCase()].filter(Boolean).join(' · ');
      row.append(node('strong',productOptionLabel(product)),node('small',description));results.append(row);
    }
    if(!matches.length)results.append(node('p','没有匹配的型号，试试其他名称或 SKU。'));
  }
  const open=()=>{input.value='';accessories?.prepare();render();dialog.showModal();input.focus();};button.addEventListener('click',open);
  close.addEventListener('click',()=>dialog.close());input.addEventListener('input',render);
  const rows=()=>[...results.querySelectorAll('.device-search-result')];
  input.addEventListener('keydown',event=>{
    if(event.isComposing||event.keyCode===229)return;
    if(event.key==='ArrowDown'){event.preventDefault();rows()[0]?.focus();}
    else if(event.key==='Enter'&&rows().length===1){event.preventDefault();rows()[0].click();}
  });
  results.addEventListener('keydown',event=>{
    if(!['ArrowDown','ArrowUp'].includes(event.key))return;
    const choices=rows(),at=choices.indexOf(document.activeElement);
    if(at<0)return;
    event.preventDefault();choices[Math.max(0,Math.min(choices.length-1,at+(event.key==='ArrowDown'?1:-1)))]?.focus();
  });
  return ()=>{button.removeEventListener('click',open);accessories?.dispose();dialog.remove();};
}
