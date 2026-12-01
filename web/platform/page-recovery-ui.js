import {t} from './i18n.js';

// Shown only for a real rejected saved page, never a general confirmation flow.
export function mountPageRecovery({statusNode,menu,store,snapshot,download,onStatus=()=>{},onContinue=()=>{},window:win=globalThis.window}={}) {
  if(!statusNode||!menu||!store)return {refresh(){},dispose(){}};
  const doc=statusNode.ownerDocument,region=doc.createElement('section'),message=doc.createElement('p'),actions=doc.createElement('div'),exportButton=doc.createElement('button'),continueButton=doc.createElement('button'),error=doc.createElement('p'),archivedButton=doc.createElement('button');
  region.id='page-recovery';region.className='notice';region.hidden=true;message.setAttribute('role','status');actions.className='input-row';actions.style.display='flex';actions.style.flexWrap='wrap';actions.style.gap='6px';
  for(const button of [exportButton,continueButton]){button.type='button';button.className='button quiet tiny';button.style.fontSize='11px';button.style.whiteSpace='normal';button.style.maxWidth='100%';}
  exportButton.id='export-original-page';continueButton.id='use-current-page';error.className='helper';error.setAttribute('role','alert');error.hidden=true;actions.append(exportButton,continueButton);region.append(message,actions,error);statusNode.after(region);
  archivedButton.id='export-retained-pages';archivedButton.type='button';archivedButton.setAttribute('role','menuitem');archivedButton.hidden=true;menu.append(archivedButton);
  const unique=records=>records.filter((record,index)=>records.findIndex(other=>other.raw===record.raw)===index);
  const archived=()=>{try{return store.readArchived();}catch{return [];}};
  function refresh(){
    const pending=store.readRejected(),retained=archived();region.hidden=!pending.length;archivedButton.hidden=!pending.length&&!retained.length;
    message.textContent=t('上次配置需要核对，原稿已保留。可先导出；继续后也会保留备份。');exportButton.textContent=t('导出原配置');continueButton.textContent=t('使用当前配置继续');archivedButton.textContent=t('导出保留的配置');
    return {pending:pending.length,archived:retained.length};
  }
  function exportRecords(records){
    const values=unique(records);if(!values.length)return;
    // A single original is exported byte-for-byte. Multiple conflicting drafts
    // share one backup file whose raw strings preserve each original exactly.
    const content=values.length===1?values[0].raw:JSON.stringify({format:'aiesp-original-pages-v1',pages:values.map(({raw})=>({raw}))},null,2)+'\n';
    download(values.length===1?'aiesp-original-page.json':'aiesp-original-pages.json',content);
    onStatus(t('原配置已导出。'));
  }
  exportButton.onclick=()=>exportRecords(store.readRejected());archivedButton.onclick=()=>exportRecords([...store.readRejected(),...archived()]);
  continueButton.onclick=async()=>{
    error.hidden=true;continueButton.disabled=true;
    try{await store.replaceRejected(snapshot());refresh();onStatus(t('已使用当前配置；原稿仍可从“配置”菜单导出。'));onContinue();}
    catch(failure){error.textContent=t(failure?.code==='PAGE_STATE_CONFLICT'?'保存的配置刚有变化，尚未替换。请重新查看后再试。':'原稿已保留，当前配置暂未保存完成。可先导出备份后重试。');error.hidden=false;refresh();}
    finally{continueButton.disabled=false;}
  };
  const update=()=>refresh();win?.addEventListener('storage',update);refresh();
  return {refresh,dispose(){win?.removeEventListener('storage',update);region.remove();archivedButton.remove();}};
}
