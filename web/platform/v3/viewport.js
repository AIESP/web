// Dockview can show several destinations at once. Move one WebGL surface,
// observer strip and set of controls. Never duplicate a renderer or its inputs.
const marks={
  observe:'M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  move:'M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3m14-6 3 3-3 3',
  rotate:'M3 12a9 5 0 1 1 9 5M14 14l-3 3 3 3M8 8V4m8 4V4M8 8l4 2 4-2v5l-4 2-4-2z',
  fly:'M21 3 3 11l7 3 3 7zM10 14 21 3',
  front:'M5 4h14v16H5zM9 8h6m-3 0v8',
  fit:'M3 9V4h5m8 0h5v5m0 6v5h-5M8 20H3v-5M8 9h8v6H8z',
};
function markCommands(viewer){
  for(const control of viewer.querySelectorAll('[data-view-action]')){
    const mark=marks[control.dataset.viewAction];
    if(!mark)continue;
    const svg=control.ownerDocument.createElementNS('http://www.w3.org/2000/svg','svg');
    const path=control.ownerDocument.createElementNS(svg.namespaceURI,'path');
    svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
    path.setAttribute('d',mark);svg.append(path);control.prepend(svg);
  }
}

export function createStageViewport({hosts,viewer,toolbar,transport,stageActions,sceneActions,sceneView,button,text,tr,report,openParts}){
  const doc=viewer.ownerDocument,win=doc.defaultView;
  markCommands(viewer);
  const title=toolbar?.querySelector('.workspace-title');
  const tools=toolbar?.querySelector('.view-controls');
  const full=toolbar?.querySelector('#fullscreen');
  const shell=toolbar?.querySelector('#shell-settings');
  const shared=text('div','v3-viewport-tools');
  const save=button('','icon-button v3-save-viewport','viewportSave');
  save.title=tr('保存当前 3D 画面 (PNG)','Save current 3D view (PNG)');
  save.setAttribute('aria-label',save.title);
  const parts=button(tr('部件列表','Parts'),'v3-button v3-viewport-parts','models');
  parts.title=tr('打开模型部件列表','Open model parts');
  parts.setAttribute('aria-label',parts.title);
  parts.addEventListener('click',openParts);
  shared.append(parts,save);
  if(full)shared.append(full);
  toolbar?.append(sceneActions,shared);
  toolbar?.classList.add('v3-viewport-header');
  let active;
  // Only the WebGL pixels are exported. The original firmware screen button
  // remains independent of the viewer and its camera.
  function downloadView(){
    const canvas=sceneView.captureViewport?.();
    if(!canvas)throw Error(tr('请等 3D 画面加载完成后再保存。','Wait for the 3D view to load before saving.'));
    const stage=active;
    canvas.toBlob(blob=>{
      if(!blob){report(Error(tr('无法生成画面文件。','Could not save the current view.')));return;}
      const url=win.URL.createObjectURL(blob);
      const file=doc.createElement('a');
      file.href=url;file.download='aiesp-'+stage+'-view.png';
      try{file.click();}finally{win.setTimeout(()=>win.URL.revokeObjectURL(url),1000);}
    },'image/png');
  }
  save.addEventListener('click',()=>{try{downloadView();}catch(error){report(error);}});
  function attach(id){
    if(active===id)return;
    active=id;
    const course=id==='scene';
    // Keep a hidden device (including its hardware key state) in the DOM
    // while the course owns the viewport.
    if(course&&transport)hosts.device.append(transport);
    if(course&&shell)shell.open=false;
    parts.hidden=course;
    if(title)title.hidden=course;
    if(tools)tools.hidden=course;
    sceneActions.hidden=!course;
    if(toolbar)hosts[id].append(toolbar);
    hosts[id].append(viewer);
    if(!course&&transport)hosts[id].append(transport);
    hosts[id].append(stageActions);
  }
  return {attach,title};
}

// Native or in-page fullscreen expands the current pane. Never open Device
// as a side effect, and leave a pane that was already maximized alone.
export function bindStageFullscreen({workspace,dockPanels,current}){
  let active=false,expanded=null;
  const chrome=workspace.querySelector('.viewer-chrome-toggle');
  const sync=()=>{
    const next=workspace.classList.contains('viewer-immersive');
    // Keep the toggle in the flow with the other controls. It must stay
    // reachable when the entire toolbar is hidden, including on a phone.
    if(chrome){
      const tools=next&&!workspace.classList.contains('viewer-chrome-hidden')&&workspace.querySelector('.v3-viewport-tools');
      const target=tools||workspace;
      if(chrome.parentNode!==target){
        const focused=chrome.ownerDocument.activeElement===chrome;
        if(tools)tools.prepend(chrome);else workspace.append(chrome);
        if(focused)chrome.focus({preventScroll:true});
      }
    }
    if(next===active)return;
    active=next;
    if(active){
      const group=dockPanels.open(current())?.group.api;
      if(group&&!group.isMaximized()){
        group.maximize();expanded=group;
      }
    }else{
      if(expanded?.isMaximized())expanded.exitMaximized();
      expanded=null;
    }
    dockPanels.layout();
  };
  const watcher=new MutationObserver(sync);
  watcher.observe(workspace,{attributes:true,attributeFilter:['class']});
  sync();
  return ()=>{
    watcher.disconnect();
    if(chrome&&chrome.parentNode!==workspace)workspace.append(chrome);
  };
}
