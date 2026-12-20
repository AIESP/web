// Only carry the language across editions. Projects, playback, endpoint
// options and one-shot demo links belong to the page that opened them.
export function editionEntry(pageUrl,edition) {
  if(!['basic','pro'].includes(edition))throw new TypeError('Unknown workbench edition.');
  const current=new URL(pageUrl),entry=new URL('./',current);
  entry.searchParams.set('workbench',edition);
  const lang=current.searchParams.get('lang');
  if(['zh-CN','en'].includes(lang))entry.searchParams.set('lang',lang);
  return entry.href;
}

export function mountEditionSwitch(host,current){
  const doc=host.ownerDocument,english=doc.documentElement.lang==='en';
  const nav=doc.createElement('nav');
  nav.className='edition-switch';
  nav.setAttribute('aria-label',english?'Workbench edition':'工作台版本');
  let link;
  for(const [id,label] of [['basic','Basic'],['pro','Pro']]){
    const item=doc.createElement(id===current?'span':'a');
    item.dataset.edition=id;
    item.textContent=label;
    if(id===current)item.setAttribute('aria-current','page');
    else {
      link=item;
      link.href=editionEntry(doc.location.href,id);
      link.title=english?'Switch to '+label:'切换到 '+label;
      link.setAttribute('aria-label',link.title);
    }
    nav.append(item);
  }
  host.append(nav);
  doc.title='AIESP '+(current==='pro'?'Pro':'Basic')+' · '+(english?'Workbench':'产品实验台');
  return link;
}
