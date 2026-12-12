// This preference belongs to the browser, never to a project, device or agent.
// index.html reads the same key before the first paint.
const key = 'aiesp.v3.theme';

export function mountThemeSetting({row,tr,text,onThemeChange}) {
  const doc=row.ownerDocument, root=doc.documentElement, win=doc.defaultView;
  const media=win.matchMedia('(prefers-color-scheme: dark)');
  const chrome=doc.querySelector('meta[name=theme-color]');
  const label=text('span','v3-setting-label',tr('界面主题','Appearance'));
  label.id='v3-theme-label';
  const choices=text('div','v3-theme-choices');
  choices.setAttribute('role','radiogroup');
  choices.setAttribute('aria-labelledby',label.id);
  const inputs=new Map();
  let preference='system';
  for(const [value,caption,path] of [
    ['system',tr('跟随系统','System'),'M3 4h18v13H3z M12 17v4m-5 0h10'],
    ['light',tr('浅色','Light'),'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5'],
    ['dark',tr('深色','Dark'),'M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11Z'],
  ]) {
    const option=text('label'), input=text('input');
    input.type='radio';input.name='v3-theme';input.value=value;
    const icon=doc.createElementNS('http://www.w3.org/2000/svg','svg');
    icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('aria-hidden','true');
    const line=doc.createElementNS(icon.namespaceURI,'path');
    line.setAttribute('d',path);icon.append(line);
    option.append(input,icon,text('span','',caption));
    inputs.set(value,input);choices.append(option);
  }
  row.append(label,choices);
  function apply(value) {
    preference=inputs.has(value)?value:'system';
    inputs.get(preference).checked=true;
    const next=preference==='system'?(media.matches?'dark':'light'):preference;
    if(root.dataset.theme===next)return;
    root.dataset.theme=next;
    if(chrome)chrome.content=next==='dark'?'#181f22':'#f4f5f4';
    onThemeChange();
  }
  function read() {
    let value;
    try { value=win.localStorage.getItem(key); } catch {}
    apply(value);
  }
  function change(event) {
    apply(event.target.value);
    try { win.localStorage.setItem(key,preference); } catch { /* Apply for this page when storage is blocked. */ }
  }
  function systemChange() { if(preference==='system')apply(preference); }
  function storage(event) { if(event.key===key || event.key===null)read(); }
  read();
  choices.addEventListener('change',change);
  media.addEventListener('change',systemChange);
  win.addEventListener('storage',storage);
  return ()=>{
    choices.removeEventListener('change',change);
    media.removeEventListener('change',systemChange);
    win.removeEventListener('storage',storage);
  };
}
