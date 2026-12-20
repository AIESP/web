// Page-local, keyed by project identity (never its editable name or the viewed
// board). These are view nodes, not chat history for the provider or the ZIP.
export function createProjectConversation({views,welcome,empty,scope,timing,prompt,tr,text}){
  const pages=new Map(),recent=[];
  const owner=text('strong','v3-log-owner');
  const hint=text('span','v3-log-owner-note',tr(
    '本页按项目保留最近 60 次工具调用，切回原项目即可查看。',
    'The last 60 calls in this tab are grouped by project. Reopen a project to see its records.'));
  const changesOwner=text('strong','v3-log-owner');
  const noChanges=text('p','v3-log-empty',tr('本次打开后还没有文件变更。','No files have changed since opening.'));
  scope.prepend(owner);
  scope.append(hint);
  let page,sequence=0;

  function identify(project){
    if(!project?.projectId)return;
    const label=tr('当前项目','Current project')+' · '+project.name;
    for(const node of [owner,changesOwner]){
      if(node.textContent!==label)node.textContent=label;
      node.title=project.projectId;
    }
  }

  function activate(project){
    if(!project?.projectId)return;
    identify(project);
    sequence++;
    if(page){
      // Moving nodes detaches them from navigation, accessibility and search.
      // Recovery controls are disposed by the caller before stashing the view.
      for(const node of [...views.chat.children])if(node!==welcome)page.chat.append(node);
      for(const node of [...views.tasks.children])if(node!==scope&&node!==empty)page.log.append(node);
      page.draft=prompt.value;
    }
    const id=project.projectId;
    page=pages.get(id);
    if(!page){
      const fragment=()=>views.chat.ownerDocument.createDocumentFragment();
      page={id,chat:fragment(),log:fragment(),draft:'',tasks:new Map()};
      pages.set(id,page);
    }
    // No file action or diff from a previous activation is actionable here.
    views.changes.replaceChildren(changesOwner,noChanges);
    prompt.value=page.draft;
    page.draft='';
    timing.textContent='';
    welcome.hidden=!!page.chat.childElementCount;
    empty.hidden=!!page.log.childElementCount;
    views.chat.append(page.chat);
    views.tasks.append(page.log);
    if(welcome.hidden&&!views.chat.lastElementChild?.classList.contains('v3-chat-boundary')){
      views.chat.append(text('p','v3-chat-boundary',tr(
        '以上是此项目的历史消息。请重新核对运行状态。',
        'Earlier messages for this project. Check the current run before continuing.')));
    }
  }
  return {
    activate,identify,
    showChanges(entries){views.changes.replaceChildren(changesOwner,...entries);},
    get version(){return sequence;},
    begin(){return {page,sequence:++sequence};},
    current(ticket){return ticket?.page===page&&ticket?.sequence===sequence;},
    get(id){return page?.tasks.get(id);},
    // Keep the existing limit across *all* projects. Duplicate provider IDs
    // from independent requests must not overwrite an earlier visible receipt.
    remember(id,task){
      if(!page)return;
      page.tasks.set(id,task);
      recent.push({id,page,task});
      if(recent.length>60){
        const old=recent.shift();
        if(old.page.tasks.get(old.id)===old.task)old.page.tasks.delete(old.id);
        for(const call of old.task.calls)call.row.remove();
        old.task.receipt?.remove();
      }
    },
    pending(){return page?.tasks.values()??[];}
  };
}

// An activation invalidates the old ticket even when reopening the same ID.
// Revisions and runtime epochs may legitimately advance during a tool call.
// Safety of mutations is still checked in the registry, not by this UI filter.
export function acceptsAgentEvent(operation,event,projectId){
  if(!operation||operation.expired||operation.origin.projectId!==projectId)return false;
  if(event.eventScope!==undefined&&operation.ticket.sequence!==event.eventScope)return false;
  for(const context of [event.context,event.state?.context,event.result?.context]){
    if(context?.projectId!==undefined&&context.projectId!==projectId)return false;
  }
  return true;
}
