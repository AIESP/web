// A deep link may run only the fixed, verified example. Never interpret a
// shared project, a recording, a controller ID or a tool name as demo input.
export function requestsStackomaLap(pageUrl) {
  const {hash,searchParams:params}=new URL(pageUrl);
  return !hash && params.getAll('workbench').length===1 && params.get('workbench')==='3' &&
    params.getAll('demo').length===1 && params.get('demo')==='stackoma-lap' &&
    [...params.keys()].every(key=>['workbench','lang','demo','v'].includes(key));
}

export function workbenchEntry(pageUrl,{lap=false}={}) {
  const current=new URL(pageUrl),entry=new URL('./',current);
  entry.searchParams.set('workbench','3');
  const lang=current.searchParams.get('lang');
  if(lang==='zh-CN'||lang==='en')entry.searchParams.set('lang',lang);
  if(lap)entry.searchParams.set('demo','stackoma-lap');
  return entry.href;
}
