// Only explicit presentation/draft controls are retained; credentials and file inputs are excluded.
const fields=['firmware-select','firmware-kind','firmware-url','firmware-sha','serial-port','serial-input','accessory-brand','accessory-interface','accessory-select','keyboard-enabled'];
const extra={reference:'.viewer-scale-reference-select',burnerQuery:'#firmware-burner input[type="search"]',sparkQuery:'#firmware-spark input[type="search"]'};
const scrollAreas={configuration:'.configuration',inspector:'.inspector',console:'#serial-output',accessories:'#accessory-list'};
const point=value=>Array.isArray(value)&&value.length===2&&value.every(n=>Number.isFinite(n)&&n>=0&&n<=1000000);
function details(document){const seen=new Map();return [...document.querySelectorAll('details')].map(node=>{const parent=node.parentElement.closest('[id]')?.id||'body',title=node.querySelector(':scope > summary')?.textContent.trim().slice(0,200)||'',base=node.id?'id:'+node.id:parent+':'+title,index=seen.get(base)||0;seen.set(base,index+1);return [base+':'+index,node];});}
function controls(document){return [...fields.map(id=>[id,document.getElementById(id)]),...Object.entries(extra).map(([key,selector])=>[key,document.querySelector(selector)])].filter(([,node])=>node);}
export function capturePageUi(document,window){
  const inputs=Object.fromEntries(controls(document).map(([key,node])=>[key,node.type==='checkbox'?node.checked:node.value.slice(0,key==='firmware-url'?8192:4096)]));
  const focused=controls(document).find(([,node])=>node===document.activeElement);
  return {inputs,details:Object.fromEntries(details(document).map(([key,node])=>[key,node.open])),scroll:{window:[window.scrollX,window.scrollY],...Object.fromEntries(Object.entries(scrollAreas).map(([key,selector])=>{const node=document.querySelector(selector);return [key,node?[node.scrollLeft,node.scrollTop]:[0,0]];}))},focus:focused?{key:focused[0],start:focused[1].selectionStart??null,end:focused[1].selectionEnd??null}:null};
}
export function restorePageUi(document,window,value,{scroll=true}={}){
  if(!value||typeof value!=='object')return;
  for(const [key,node]of controls(document)){
    const saved=value.inputs?.[key];
    if(node.type==='checkbox'){if(typeof saved==='boolean')node.checked=saved;}
    else if(typeof saved==='string'&&saved.length<=8192&&(node.tagName!=='SELECT'||[...node.options].some(option=>option.value===saved)))node.value=saved;
  }
  for(const [key,node]of details(document))if(typeof value.details?.[key]==='boolean')node.open=value.details[key];
  if(scroll){for(const [key,selector]of Object.entries(scrollAreas)){const node=document.querySelector(selector),position=value.scroll?.[key];if(node&&point(position)){node.scrollLeft=position[0];node.scrollTop=position[1];}}if(point(value.scroll?.window))window.scrollTo(...value.scroll.window);}
  const focus=controls(document).find(([key])=>key===value.focus?.key)?.[1],modal=document.querySelector('dialog:modal');
  if(focus&&(!modal||modal.contains(focus))){focus.focus({preventScroll:true});const {start,end}=value.focus;if(Number.isInteger(start)&&Number.isInteger(end)&&start>=0&&end>=start&&end<=focus.value.length)try{focus.setSelectionRange(start,end);}catch{}}
  const reference=document.querySelector(extra.reference);if(reference)reference.dispatchEvent(new Event('change',{bubbles:true}));
}
