import {confirmObjectAction,mountObjectActions} from '../object-actions.js';
import {sourceBinding} from './source-navigation.js';

// Keep the recovery copy in this workbench only. Never attach it to a project,
// an exported archive, or another project that happens to use the same paths.
export function mountSourceActions({document,tr,project,editorState,isBusy,onDelete,onRestore,report,notify}){
  const locale=document.documentElement.lang;
  const recovery=document.createElement('div');
  recovery.className='v3-source-undo';recovery.hidden=true;
  const message=document.createElement('span'),undo=document.createElement('button');
  message.setAttribute('role','status');
  undo.type='button';undo.className='v3-button v3-quiet';
  undo.textContent=tr('撤销删除','Undo delete');
  recovery.append(message,undo);
  const menus={tree:[],search:[]};
  let removed,generation=0;
  const busy=tr('请先暂停或停止 AI 任务。','Pause or stop the AI task first.');
  function reset(){
    generation++;
    removed=null;
    recovery.hidden=true;
    message.textContent='';
  }
  function sameScope(value,record){
    const scope=sourceBinding(value,record.path);
    return generation===record.generation&&value.projectId===record.projectId&&
      scope.scopeId===record.scopeId&&scope.root===record.root&&
      scope.owners.length===record.owners.length&&scope.owners.every(id=>record.owners.includes(id));
  }
  function restore(){
    if(!removed)return;
    if(isBusy())return notify(busy,true);
    const service=project(),value=service.controller.get(),{path,content}=removed;
    if(!sameScope(value,removed))return notify(tr('项目或固件归属已变化，未恢复文件。','Project or firmware ownership changed. File not restored.'),true);
    if(Object.hasOwn(value.files,path)||Object.keys(value.files).some(name=>name.toLowerCase()===path.toLowerCase())){
      return notify(tr('已存在同名文件，未覆盖。','A file with this name exists. Nothing was overwritten.'),true);
    }
    service.controller.apply([{type:'writeFile',path,content,expectedContent:null}],{expected:service.controller.getContext()});
    reset();
    return onRestore(path);
  }
  undo.addEventListener('click',()=>Promise.resolve().then(restore).catch(report));

  async function remove(path){
    if(isBusy())return notify(busy,true);
    const service=project(),value=service.controller.get();
    if(!Object.hasOwn(value.files,path))return;
    const {scopeId,root,owners}=sourceBinding(value,path);
    const names=owners.map(id=>service.getControllerContext?.(id)?.name||value.controllers?.targets.find(t=>t.id===id)?.name||id);
    const previous=value.files[path],state=editorState(path);
    const content=state?.dirty?state.content:previous;
    const record={path,content,scopeId,root,owners,projectId:value.projectId,generation};
    const conflict=tr('文件或所属项目已经变化，请重新确认。','The file or its project changed. Review it again.');
    if(state?.dirty&&state.baseline!==previous)return notify(conflict,true);
    const confirmed=await confirmObjectAction({
      document,locale,title:tr('删除文件？','Delete file?'),
      description:owners.length>1
        ?tr('这是共享源码。删除会影响下列所有主控。刷新或切换项目前可撤销最近一次删除。','This file is shared by all controllers listed below. Undo the last deletion before reloading or switching projects.')
        :tr('只删除项目中的这个文件。刷新或切换项目前可撤销最近一次删除。','Only this project file will be deleted. Undo the last deletion before reloading or switching projects.'),
      details:[{label:tr('文件路径','File path'),items:[path]},
        {label:tr('关联主控','Controllers'),items:names.length?names:[tr('未关联主控','Unassigned')]},
        ...(state?.dirty?[{items:[tr('撤销时会恢复当前编辑内容。','Undo will restore your unsaved edits.')] }]:[])],
      confirmLabel:tr('删除文件','Delete file'),
    });
    if(!confirmed)return;
    if(isBusy())return notify(busy,true);
    const current=service.controller.get(),edit=editorState(path);
    // An autosave may have committed this exact edit while the dialog was open.
    if(service!==project()||current.epoch!==value.epoch||!sameScope(current,record)||
      (current.files[path]!==previous&&current.files[path]!==content)||
      (edit?.dirty&&edit.content!==content))return notify(conflict,true);
    service.controller.apply([{type:'deleteFile',path,expectedContent:current.files[path]}],{expected:service.controller.getContext()});
    removed=record;
    message.textContent=tr('已删除 ','Deleted ')+path;
    recovery.hidden=false;
    recovery.scrollIntoView({block:'nearest'});
    undo.focus({preventScroll:true});
    return onDelete(path);
  }
  function row(entry,path,group='tree'){
    const container=document.createElement('div');
    container.className='v3-source-row';
    container.append(entry);
    entry.addEventListener('keydown',event=>{
      if(event.key!=='Delete'||event.repeat||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
      event.preventDefault();
      void remove(path).catch(report);
    });
    entry.setAttribute('aria-keyshortcuts','Delete');
    menus[group].push(mountObjectActions({container,label:path,locale,onError:report,
      items:()=>[{id:'delete-file',label:tr('删除文件','Delete file'),danger:true,disabled:isBusy(),
        reason:isBusy()?busy:undefined,onSelect:()=>remove(path)}]}));
    return container;
  }
  function clear(group){for(const menu of menus[group].splice(0))menu.dispose();}
  return {row,clear,recovery,reset,dispose(){clear('tree');clear('search');reset();}};
}
