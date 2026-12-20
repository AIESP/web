import {firmwareFiles,matchesBuild,needsBuild} from './firmware-review.js';

const conflictCodes=new Set(['STALE_CONTEXT','STALE_TARGET_CONTEXT','SOURCE_DRAFT','FILE_CONFLICT']);
export const isTaskConflict=code=>conflictCodes.has(code);

function explanation(reason,tr){
  switch(reason){
    case 'source':return tr('源码在任务期间被编辑过。已保留当前文件，旧请求已停止。','Source changed. Current files were kept and the previous request stopped.');
    case 'draft':return tr('编辑器有未保存的修改。请核对并保存，再继续。','The editor has unsaved changes. Review and save them before continuing.');
    case 'models':return tr('任务涉及模型，编辑期间装配已变化。请核对当前部件再继续。','This task depends on the edited model. Review the current parts before continuing.');
    case 'project':return tr('项目已切换。请回到原项目，核对已执行的操作。','Project changed. Review the previous steps in the original project.');
    case 'session':return tr('运行会话已变化。请确认当前主控和运行状态。','The running session changed. Check the controller and runtime.');
    case 'unverified':return tr('当前源码缺少本次任务的有效编译结果。可单独编译，无需重做修改。','No confirmed build for the current source in this task. Build separately without repeating edits.');
    case 'assertion_missing':return tr('尚未确认目标主控的串口输出。请核对端口和要匹配的文字。','Target serial output unconfirmed. Check the requested port and text.');
    case 'assertion_failed':return tr('串口输出未匹配，或无法确认运行的是本次编译的固件。请核对主控、固件和串口。','Serial output did not match or the running build could not be confirmed. Review the controller, firmware and port.');
    case 'parts_unconfirmed':return tr('已保存的修改会保留。请先核对模型，再决定是否补做。','Saved changes are kept. Review the model before taking further action.');
    case 'write_unconfirmed':return tr('至少有一项写入未确认。请检查已保存的源码。可先让 AI 读取文件，再只修改剩余部分。','Some writes are unconfirmed. Review the saved source. Ask AI to read the file and edit only what remains.');
    default:return tr('主控或项目配置已改变。请核对目标和已执行的操作。','Controller or project settings changed. Review the target and completed steps.');
  }
}

// No captured tool calls or project snapshots are retained by the actions.
// A retry is either a draft for human review or one new guarded build.
export function mountTaskRecovery({operation,reason,controller,registry,tr,text,button,chat,prompt,
  dirty,review,models,serial,compiler,progress}){
  const card=text('div','v3-task-recovery'),actions=text('div','v3-recovery-actions'),note=text('div','v3-recovery-note');
  note.setAttribute('role','status');
  card.dataset.reason=reason;
  const target=operation.controllerContext,id=target?.id??'primary';
  const request=operation.prompt,files=firmwareFiles(operation),count=operation.filesChanged.size;
  const runtime=reason==='assertion_missing'||reason==='assertion_failed';
  const label=reason==='unverified'?tr('编译待验证','Build unverified')
    :runtime?tr('运行结果待确认','Runtime unverified')
    :reason==='parts_unconfirmed'&&operation.parts?.downloadMissing?tr('STL 下载请求待确认','STL download request unverified')
    :reason==='parts_unconfirmed'?tr('部件修改待确认','Part changes unverified')
    :reason==='write_unconfirmed'?tr('文件修改待确认','File changes unverified'):tr('任务已中断','Task interrupted');
  card.append(text('strong','',label+(reason!=='parts_unconfirmed'&&target?.name?' · '+target.name:'')),text('div','',explanation(reason,tr)));
  if(reason==='parts_unconfirmed'&&operation.parts?.missing)card.append(text('div','v3-recovery-files',
    tr('待核对的部件 ID ','Review part IDs ')+operation.parts.missing.nodeIds.join(', ')));
  else if(reason==='parts_unconfirmed'&&operation.parts)card.append(text('div','v3-recovery-files',operation.parts.explain(tr)));
  if(count)card.append(text('div','v3-recovery-files',tr('AI 已改动 ','AI changed ')+[...operation.filesChanged].slice(0,2).join(', ')+
    (count>2?tr(' 等 '+count+' 个文件',' ('+count+' files)'):'')));
  card.append(note,actions);
  const action=(label,fn)=>{
    const control=button(label,'v3-button');
    control.addEventListener('click',fn);
    actions.append(control);
    return control;
  };
  let anchor=controller.getContext(),pending,disposed=false;
  const sameSession=()=>controller.getContext().projectId===anchor.projectId&&controller.getContext().epoch===anchor.epoch;
  const currentTarget=()=>{
    if(!sameSession())return false;
    try{
      const current=controller.getTarget(id);
      return (!target?.productId||current.scene.productId===target.productId)&&
        (!target?.firmwareScopeId||current.firmware.scopeId===target.firmwareScopeId)&&
        (target?.firmwareRoot==null||target.firmwareRoot===current.firmware.root);
    }catch{return false;}
  };
  if(reason!=='project'&&(count||operation.filesReviewed||needsBuild(operation))){
    action(tr('查看源码','Review source'),()=>review(files[0]||target?.entryFile,id));
  }
  if(reason==='parts_unconfirmed'&&models)action(tr('查看模型','Review model'),models);
  if(runtime&&serial){
    if(operation.builds)card.append(text('div','',tr('当前源码已编译通过。','Current source built successfully.')));
    action(tr('查看串口','Review serial output'),serial);
  }
  if(request&&reason!=='project')action(tr('取回原请求','Restore request'),()=>{
    if(!prompt.value){
      prompt.value=request;
      note.textContent=tr('已填回输入框，请核对后再发送。','Review the restored request before sending.');
    }else if(prompt.value!==request)note.textContent=tr('输入框已有草稿，未替换。','Your existing draft was kept.');
    prompt.focus();
  });
  if(needsBuild(operation)&&!operation.builds&&currentTarget()&&reason!=='project'&&reason!=='session'){
    const build=action(tr('仅编译当前源码','Build current source only'),async()=>{
      if(disposed||pending)return;
      if(!currentTarget()){note.textContent=tr('主控或会话已变，请从编程页检查。','Target or session changed. Check the Code panel.');return;}
      if(dirty()){note.textContent=explanation('draft',tr);return;}
      if(!['current','models'].includes(controller.changeSince(anchor))){
        anchor=controller.getContext();
        note.textContent=tr('文件或配置又有变化，请核对后再次点击编译。','Files or settings changed again. Review them and click Build again.');
        return;
      }
      if(!registry.available('firmware_build')){
        note.textContent=tr('需连接支持此主控的编译宿主。连接后可回到这里重试。','Connect a compatible compiler and retry here.');
        compiler();return;
      }
      pending=new AbortController();
      build.disabled=true;
      note.textContent=tr('正在编译当前源码…','Building current source…');
      try{
        const execute=name=>registry.execute(name,{controllerId:id},{context:controller.getContext(),signal:pending.signal,hasSourceDraft:dirty});
        const start=await execute('firmware_status');
        if(disposed)return;
        if(!start.ok)throw start.error;
        if(!start.value.canBuild){compiler();note.textContent=tr('宿主不支持此主控。','Compiler does not support this controller.');return;}
        if(!currentTarget()||dirty()||!['current','models'].includes(controller.changeSince(anchor)))throw {code:'STALE_CONTEXT'};
        const result=await execute('firmware_build');
        if(disposed)return;
        if(!result.ok)throw result.error;
        const check=await execute('firmware_status');
        if(disposed)return;
        if(!check.ok||result.stage!=='executed'||dirty()||!currentTarget()||
          !['current','models'].includes(controller.changeSince(check.context))||
          result.value?.sourceFingerprint!==start.value.sourceFingerprint||!matchesBuild(result.value,check.value))throw {code:'BUILD_UNCONFIRMED'};
        const message=tr('当前源码单独编译通过，未装载或运行。','Current source built separately. Not loaded or run.');
        card.dataset.build='verified';
        note.textContent=message;
        progress('build_checked',message);
        build.hidden=true;
      }catch(error){
        if(disposed)return;
        const message=dirty()?explanation('draft',tr):isTaskConflict(error?.code)
          ?tr('编译期间项目已变化，结果未确认。','Project changed while compiling. Result unconfirmed.')
          :tr('编译未通过，请查看构建日志。','Build unverified. See the build log.');
        note.textContent=message+(error?.code?' · '+error.code:'');
        progress('unverified',message,error?.code);
      }finally{pending=null;build.disabled=false;}
    });
  }
  chat.append(card);
  return ()=>{disposed=true;pending?.abort();actions.remove();};
}
