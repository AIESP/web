// A download belongs to the current demo, not to an individual panel.
// Keep its progress and retry action available while users switch workspaces.
export function mountDownloadIndicator({download,actions,projectMenu,entries,tr,text,button,onReady}) {
  const doc=actions.ownerDocument;
  const container=text('details','v3-model-download');
  const toggle=text('summary'),label=text('span'),percent=text('b');
  const bar=text('progress');bar.max=100;bar.setAttribute('aria-label',tr('整机模型下载进度','Assembly download progress'));
  toggle.append(label,percent,bar);
  const panel=text('div','v3-download-panel');
  const title=text('strong'),bytes=text('span'),message=text('p'),retry=button(tr('重新下载','Retry download'));
  label.setAttribute('role','status');
  const notice=text('p','v3-download-note');
  const guards=[entries.save,entries.export,entries.manual];
  const hint=tr('模型就绪后可保存和导出','Save and export once the model is ready');
  projectMenu.prepend(notice);
  for(const entry of guards){entry.dataset.waitsForModel='';entry.disabled=true;entry.title=hint;}
  retry.addEventListener('click',()=>{toggle.focus();void download.start();});
  panel.append(title,bytes,message,retry);
  container.append(toggle,panel);
  actions.prepend(container);
  const outside=event=>{if(!container.contains(event.target))container.open=false;};
  const escape=event=>{if(event.key==='Escape'&&container.open){container.open=false;toggle.focus();}};
  doc.addEventListener('pointerdown',outside);
  doc.addEventListener('keydown',escape);
  const off=download.subscribe(({phase,loaded,total,attempt,code})=>{
    container.dataset.phase=phase;
    const failed=phase==='failed',checking=phase==='verify';
    if(phase==='ready'){
      for(const entry of guards){delete entry.dataset.waitsForModel;entry.removeAttribute('title');}
      clear();onReady();return;
    }
    const progress=Math.floor(100*loaded/total);
    const status=failed?tr('模型下载失败','Model failed'):checking?tr('校验模型','Verifying'):tr('模型','Model');
    if(label.textContent!==status)label.textContent=status;
    percent.textContent=failed?'':progress+'%';
    if(checking)bar.removeAttribute('value');else bar.value=progress;
    bytes.textContent=failed?'':(loaded/1e6).toFixed(1)+' / '+(total/1e6).toFixed(1)+' MB';
    bar.setAttribute('aria-valuetext',checking||failed?label.textContent:percent.textContent+' · '+bytes.textContent);
    title.textContent=failed?label.textContent:checking?tr('正在校验整机模型','Verifying assembly'):
      attempt>1?tr('正在重试下载','Retrying download'):tr('正在下载整机模型','Downloading assembly');
    message.textContent=failed?(code==='INVALID_EXAMPLE'?tr('模型校验未通过，请重新下载。','Model verification failed. Retry the download.'):
      tr('下载中断，本页的修改仍在。请检查网络后重试。','Download interrupted. Your edits are still here. Check your connection and retry.')):
      tr('可以先编辑源码和部件外观。模型就绪后会自动显示。','Edit code and part materials now. The assembly will appear when ready.');
    notice.textContent=failed?tr('请在右上角重试模型下载后保存','Retry the model download before saving'):hint;
    retry.hidden=!failed;
    toggle.title=failed?message.textContent:title.textContent+' · '+bytes.textContent;
    if(failed&&doc.activeElement===doc.body&&projectMenu.hidden)container.open=true;
  });
  function clear(){
    off();
    doc.removeEventListener('pointerdown',outside);
    doc.removeEventListener('keydown',escape);
    container.remove();notice.remove();
  }
  return clear;
}
