import {publicRuntimeError,runFailure,runFailureMessage,downloadFailureMessage} from '../run-failure.js';

const names={
  idle:['未启动','Idle'], configured:['配置就绪','Configured'], loading:['加载固件','Loading'],
  ready:['固件就绪','Ready'], running:['运行中','Running'], paused:['已暂停','Paused'],
  error:['运行出错','Error'], disposed:['已结束','Stopped']
};
const ports=['uart0','uart1','usb'];

// The primary worker reports both an error and a state change. Do not infer
// a cause from unrelated browser notices, serial text, or a previous lastError.
export function createRunJournal({consoleView,onUpdate=()=>{},limit=120}){
  const rows=[],runs=consoleView?.runs;
  let projectId,batch,time,device,lastStatus,byPort={},recent={},sequence=0;
  function newEntry(entry){
    const row={id:++sequence,projectId,batch,device,time,...entry};
    rows.push(row);
    if(rows.length>limit)rows.shift();
    onUpdate();
    return row;
  }
  function remember(key,entry){
    const row=recent[key];
    if(row&&rows.lastIndexOf(row)>=Math.max(0,rows.length-60)){
      row.count++;
      row.last=time;
      onUpdate(true);
    }else recent[key]=newEntry({...entry,count:1});
  }
  function reset(){
    batch=time=undefined;
    lastStatus=null;
    byPort={};recent={};
  }
  // State and error events can arrive in either order. The error reference
  // is local to a runtime. Never use serial text or a previous lastError to
  // identify the cause of a stop.
  function noteFailure(ref,stopped,detail){
    const errorRef=Number.isSafeInteger(ref)&&ref>0?ref:null;
    const match=errorRef&&rows.findLast(row=>row.errorRef===errorRef&&row.kind==='fault'&&
      row.batch===batch&&row.projectId===projectId&&row.device===device);
    if(match){
      if(stopped){match.stopped=true;match.time=time;}
      if(detail)match.detail=detail;
      onUpdate();
    }else if(stopped||detail)newEntry({kind:'fault',errorRef,stopped,detail});
  }
  function noteState(state,errorRef){
    const status=state.status;
    const next=state.product?.name??state.scene?.productId;
    const changed=next&&device&&device!==next;
    if(changed || ['configured','idle','disposed'].includes(status)&&lastStatus!==status){
      runs?.finish();reset();
    }
    device=next??device;
    if(status==='loading'&&lastStatus!=='loading'){
      reset();batch=runs?.begin();
    }
    if(Number.isFinite(state.stats?.time))time=state.stats.time;
    if(lastStatus===status)return;
    lastStatus=status;
    if(status==='error'){
      noteFailure(errorRef,true,null);
      return;
    }
    if(Object.hasOwn(names,status))newEntry({kind:'state',status});
  }
  function noteSerial(port,data){
    if(!batch||!ports.includes(port)||!data)return;
    // Carry only a possible prefix of this diagnostic across chunks.
    // Never retain arbitrary guest lines, paths or credentials here.
    const line=(byPort[port]??'')+data;
    const pattern=/\[LGFX\]\s*i2c write error\s*:\s*ack wait/gi;
    let found,offset=0;
    while((found=pattern.exec(line))){
      offset=pattern.lastIndex;
      remember('ack-'+port,{kind:'i2c',port});
    }
    const suffix=line.slice(Math.max(offset,line.length-64)).toLowerCase();
    // Accept partial "[LGFX]" tags, and varying spaces before ':' and 'ack'.
    const start=suffix.lastIndexOf('['),tail=start<0?'':suffix.slice(start);
    const normalized=tail.replace(/^\[lgfx\]\s*/,'[lgfx]').replace(/\s*:\s*/,':');
    byPort[port]='[lgfx]i2c write error:ack wait'.startsWith(normalized.trimEnd())?tail:'';
  }
  return {
    activate(id){
      if(!id||projectId===id)return;
      projectId=id;device=undefined;reset();
      consoleView?.selectProject?.(id);
      onUpdate();
    },
    event(event){
      if(event.type==='state')noteState(event.state,event.errorRef);
      else if(event.type==='stats'&&Number.isFinite(event.stats?.time))time=event.stats.time;
      else if(event.type==='serial')noteSerial(event.source,event.data);
      else if(event.type==='error'){
        noteFailure(event.errorRef,false,publicRuntimeError(event.error));
      }
    },
    page(kind){
      if(kind==='resize')remember('resize',{kind:'resize'});
      else newEntry({kind:'page'});
    },
    read(){return rows.filter(item=>item.projectId===projectId).slice(-60).reverse();}
  };
}

export function describeRunEvent(row,tr){
  if(row.kind==='state')return {title:tr(...names[row.status])};
  if(row.kind==='resize')return {
    title:tr('页面布局通知','Page layout notice'),
    description:tr('浏览器推迟了部分尺寸通知。此记录不能说明固件停止。','The browser deferred resize notifications. This does not establish that the firmware stopped.'),
    code:'ResizeObserver'
  };
  if(row.kind==='page')return {
    title:tr('页面异常','Page exception'),
    description:tr('请查看页面报错详情和当前运行状态。发生时间接近的设备消息可能无关。','Check the page error details and the current run. Nearby device messages may be unrelated.'),
    code:'PAGE_ERROR'
  };
  if(row.kind==='i2c')return {
    title:tr('固件日志 · I²C 等待应答','Firmware log · I²C acknowledgement'),
    description:tr('设备库报告写入时等待应答。请检查总线、地址和供电。单凭这条日志无法判断模拟器是否停止。','A device library reported waiting for acknowledgement during a write. Check bus, address and power. This line alone cannot establish a simulator stop.'),
    code:'[LGFX] i2c write error : ack wait'
  };
  const info=row.detail,stop=runFailure(info),download=downloadFailureMessage(info);
  const title=download?tr('资源下载异常','Download issue')
    :row.stopped?tr('仿真中断','Simulation interrupted'):tr('运行诊断','Runtime diagnostic');
  const code=[info?.code,stop?.stopCode!==undefined?tr('停止码 ','Stop code ')+stop.stopCode:null,
    info?.details?.status?'HTTP '+info.details.status:null].filter(Boolean).join(' · ');
  const fault=stop?.motionFault;
  const rounded=fault?.value===undefined?null:Number(fault.value.toPrecision(5));
  const measured=fault?[fault.bodyId,fault.quantity,rounded!==null?
    (rounded>fault.limit?rounded:fault.value)+' > '+fault.limit+' '+fault.unit:''].filter(Boolean).join(' · '):'';
  return {title,code,measured,description:tr(
    runFailureMessage(stop)||download||'请检查本批串口和错误详情。现有记录无法确定原因。',
    [info?.message,stop?'Inspect the serial log for this run before retrying.':
      download?'Check the download and retry.':'Check this run and its error details before retrying.'].filter(Boolean).join(' '))};
}

export function mountRunEvents({list,consoleView,tr,text,formatTime,openSerial}){
  const expanded=new Set();
  // Aggregate repeated diagnostics without leaving the final count stale.
  let refresh;
  const journal=createRunJournal({consoleView,onUpdate(repeat){
    if(repeat){refresh??=setTimeout(render,200);return;}
    render();
  }});
  function render(){
    clearTimeout(refresh);refresh=undefined;
    const rows=journal.read(),visible=new Set(rows.map(row=>row.id));
    for(const id of expanded)if(!visible.has(id))expanded.delete(id);
    const focus=list.ownerDocument.activeElement;
    const focusId=list.contains(focus)?focus.closest('li')?.dataset.eventId:null;
    list.replaceChildren(...rows.map(row=>{
      const item=text('li','v3-run-event');
      item.dataset.eventId=String(row.id);
      item.dataset.eventKind=row.kind;
      const info=describeRunEvent(row,tr);
      let span=Number.isFinite(row.time)?formatTime(row.time):'—';
      if(Number.isFinite(row.last)&&row.last>row.time)span+=' – '+formatTime(row.last);
      const label=[span,
        row.batch?tr('第 '+row.batch+' 批','Run '+row.batch):tr('无批次','No run'),
        info.title,row.port?.toUpperCase(),row.count>1?'×'+row.count:null].filter(Boolean).join(' · ');
      if(row.kind==='state'){
        item.textContent=[label,row.device].filter(Boolean).join(' · ');
        return item;
      }
      const details=text('details'),summary=text('summary','',label);
      details.open=expanded.has(row.id);
      details.addEventListener('toggle',()=>{
        if(details.isConnected)details.open?expanded.add(row.id):expanded.delete(row.id);
      });
      details.append(summary);
      for(const value of [info.code,info.measured])if(value)details.append(text('code','',value));
      if(row.device)details.append(text('span','',tr('项目主控','Primary')+' · '+row.device));
      details.append(text('p','',info.description));
      if(row.batch&&row.kind!=='resize'&&row.kind!=='page'&&!downloadFailureMessage(row.detail)){
        const port=row.port??'uart0';
        const link=text('button','v3-button',tr('查看本批 ','Inspect run · ')+port.toUpperCase());
        link.type='button';
        link.addEventListener('click',()=>openSerial(port,row.batch));
        details.append(link);
      }
      item.append(details);
      return item;
    }));
    if(focusId)list.querySelector('li[data-event-id="'+focusId+'"] '+(focus.tagName==='BUTTON'?'button':'summary'))?.focus({preventScroll:true});
  }
  return journal;
}
