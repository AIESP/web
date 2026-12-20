import {mountSerialCommands} from './serial-command-bar.js';
import {createSignalHistory,signalCsv,SIGNAL_TRACE_LIMIT,telemetryValues} from './signals.js';

const num=value=>Number.isFinite(value)?String(Number(value.toFixed(4))):'—';
const display=row=>[num(row?.value),row?.unit].filter(Boolean).join(' ');
const signalTarget=id=>id?.endsWith(':rpm')?id.slice(0,-4)+':target'
  :id?.endsWith(':angle')?id.slice(0,-6)+':target'
  :id?.startsWith('joint:')&&id.endsWith(':speed')?id.slice(0,-6)+':target-speed':null;

// Each panel follows the active controller until explicitly pinned. A pin
// never changes the project's build target or any other open instrument.
function sourcePicker({create,tr,label,runtimes,onError,bind}){
  const select=create('select',null,'v3-instrument-source');
  select.setAttribute('aria-label',label);
  let current=[],preferred,signature='',guest,activeKey,detach,projectId;
  function refresh(){
    const target=current.find(item=>item.id===select.value)??current.find(item=>item.id===preferred)??current[0];
    if(!target)return;
    const runtime=runtimes.get(target.id),key=JSON.stringify([projectId,target.id,target.productId]);
    if(activeKey===key&&guest===runtime)return;
    detach?.();
    activeKey=key;guest=runtime;select.dataset.controllerId=target.id;
    detach=bind(target,runtime,projectId);
  }
  select.addEventListener('change',()=>{try{refresh();}catch(error){onError(error);}});
  return {select,
    update(targets,selected,project){
      const id=projectId===project?select.value:'';
      const next=JSON.stringify([targets,selected,project]);
      current=targets;preferred=selected;projectId=project;
      if(signature!==next){
        signature=next;
        const following=current.find(item=>item.id===preferred)??current[0];
        const choose=(label,value)=>{const opt=create('option',label);opt.value=value;return opt;};
        select.replaceChildren(choose((current.length>1?tr('跟随 · ','Follow · '):'')+following.name,''),
          ...current.map(item=>choose(tr('固定 · ','Pin · ')+item.name,item.id)));
        select.value=current.some(item=>id===item.id)?id:'';
        select.disabled=current.length<2;
      }
      refresh();
    },
    pin(id){if(select.value!==id)select.value=id===preferred?'':id;refresh();},
    dispose(){detach?.();}
  };
}

function mountScope(options){
  const {tr,create,button,workbench,onError}=options,root=workbench.mounts.sensors;
  const doc=root.ownerDocument,win=doc.defaultView;
  const top=create('div',null,'v3-instrument-bar');
  const group=create('select'),channel=create('select'),origin=create('span',null,'v3-muted');
  group.setAttribute('aria-label',tr('信号分组','Signal group'));
  channel.setAttribute('aria-label',tr('当前信号','Signal'));
  const download=button('CSV',exportTrace);
  const hint=create('p',tr(
    `面板可见时按仿真时间采样，每个信号保留最近 ${SIGNAL_TRACE_LIMIT} 个点。切换项目、主控或重启仿真会清空记录。`,
    `While this panel is visible, each signal keeps its latest ${SIGNAL_TRACE_LIMIT} samples in simulation time. Changing projects or controllers, or restarting the simulation, clears the history.`),'helper v3-muted');
  const title=create('div',null,'v3-scope-values'),reading=create('output'),targetReading=create('span'),stats=create('span');
  title.append(reading,targetReading,stats,origin);
  const graph=create('div',null,'v3-scope-graph'),plot=tag=>doc.createElementNS('http://www.w3.org/2000/svg',tag);
  const svg=plot('svg'),line=plot('polyline'),setpoint=plot('polyline');
  svg.setAttribute('role','img');svg.setAttribute('viewBox','0 0 480 80');svg.setAttribute('preserveAspectRatio','none');
  for(const item of [setpoint,line]){
    item.setAttribute('fill','none');item.setAttribute('stroke','currentColor');item.setAttribute('stroke-width','1.7');
    item.setAttribute('vector-effect','non-scaling-stroke');svg.append(item);
  }
  setpoint.setAttribute('stroke-dasharray','6 4');
  const high=create('span'),low=create('span'),start=create('span'),end=create('span');
  graph.append(high,low,svg,start,end);
  const rows=create('div',null,'v3-sensor-rows'),empty=create('p',null,'v3-muted');
  const groups={motion:tr('运动','Motion'),drive:tr('驱动','Drives'),device:tr('板载','Onboard'),
    sensor:tr('传感器','Sensors'),power:tr('供电','Power'),joint:tr('关节','Joints'),pwm:'PWM'};
  const history=createSignalHistory();
  let state=null,source='',frame=0,requested=null,displayed=null,desired=null,manual=false;
  const started=()=>state?.status==='running'||state?.status==='paused';
  const picker=sourcePicker({...options,label:tr('传感器主控','Signal controller'),bind(target,guest){
    let active=true,received=false;
    source=target.id;manual=false;
    state=displayed=desired=requested=null;
    history.reset();for(const list of [group,channel,rows]){list.replaceChildren();delete list.dataset.list;}
    render();
    const off=guest.subscribe(event=>{
      switch(event.type){
        case 'state':
          state=event.state;received=true;
          // A whole restart can fit between two animation frames.
          if(!started())history.reset();
          break;
        case 'product-system':state={...state,productSystem:event.system};break;
        case 'servos':case 'stats':case 'imu':case 'motors':
          state={...state,[event.type]:event[event.type]};break;
        case 'power-environment':state={...state,powerEnvironment:event.powerEnvironment};break;
        default:return;
      }
      schedule();
    });
    void guest.observe().then(sample=>{if(active&&!received){state={...sample,...state};schedule();}}).catch(error=>{if(active)onError(error);});
    return ()=>{active=false;off();};
  }});
  top.append(picker.select,group,channel,download);
  root.replaceChildren(top,empty,title,graph,hint,rows);
  function optionsFor(node,items){
    const signature=JSON.stringify(items);
    if(signature===node.dataset.list)return;
    const prior=node.value;
    node.replaceChildren(...items.map(([id,name])=>new win.Option(name,id)));
    if(items.some(([id])=>id===prior))node.value=prior;
    node.dataset.list=signature;
  }
  function selectSignal(id){
    channel.value=id;
    manual=true;requested={id};render();
  }
  group.addEventListener('change',()=>{manual=true;requested=null;channel.selectedIndex=-1;render();});
  channel.addEventListener('change',()=>{manual=true;requested={id:channel.value};render();});
  rows.addEventListener('click',event=>{
    const row=event.target.closest('[data-signal-id]');
    if(row)selectSignal(row.dataset.signalId);
  });
  function draw(){
    const list=history.read(displayed.id);
    download.disabled=!list.length;
    download.title=list.length?
      tr('导出当前曲线','Export this trace')+' · '+displayed.name+' · '+displayed.id+' ('+displayed.unit+') · '+
        num(list[0].timeS)+' – '+num(list.at(-1).timeS)+' s':
      tr('有带时间戳的采样后即可导出','CSV requires a timestamped sample');
    graph.hidden=list.length<2;
    if(list.length<2){
      stats.textContent=list.length?tr('已采样 1 个点，收到下一点后绘图','1 sample · waiting for another point to plot'):
        tr('暂无采样','No samples');
      line.removeAttribute('points');setpoint.removeAttribute('points');
      return;
    }
    const first=list[0].timeS,last=list.at(-1).timeS;
    const other=history.read(desired?.id).filter(p=>p.timeS>=first&&p.timeS<=last);
    const values=[...list,...other].map(p=>p.value);
    const min=Math.min(...values),max=Math.max(...values);
    const pointsOf=data=>data.map(p=>`${(p.timeS-first)/(last-first)*480},${max===min?40:77-(p.value-min)/(max-min)*74}`).join(' ');
    line.setAttribute('points',pointsOf(list));setpoint.setAttribute('points',pointsOf(other));
    high.textContent=num(max);low.textContent=min===max?'':num(min);
    graph.toggleAttribute('data-flat',min===max);
    start.textContent=num(first)+' s';end.textContent=num(last)+' s';
    const observed=list.map(p=>p.value);
    const a=Math.min(...observed),b=Math.max(...observed);
    const extent=a===b?tr('恒定','Constant')+' '+num(a)
      :tr('范围','Range')+' '+(num(a)===num(b)?a+' – '+b:num(a)+' – '+num(b));
    stats.textContent=extent+' '+displayed.unit+' · '+list.length+' '+tr('个采样','samples');
    svg.setAttribute('aria-label',displayed.name+' · '+stats.textContent);
  }
  function render(sample=false){
    const data=telemetryValues(state,doc.documentElement.lang);
    if(sample&&started())history.sample(data);
    empty.hidden=!!data.length;
    hint.hidden=!data.length;
    download.title='';
    empty.textContent=state?.productSystem?.plant?.fault?tr('物理计算异常，请检查机械结构。','Physics error. Check the mechanism.'):
      tr('还没有可用信号。装载设备固件后，启动仿真查看采样。','Load and run firmware to sample signals.');
    title.hidden=graph.hidden=rows.hidden=!data.length;
    group.disabled=channel.disabled=download.disabled=!data.length;
    const focus=requested&&data.find(row=>requested.id?row.id===requested.id:
      row.instanceId===requested.instanceId&&(!requested.group||row.group===requested.group));
    const groupOptions=[...new Set(data.map(row=>row.group))].map(id=>[id,groups[id]]);
    const waiting=requested&&!focus;
    if(waiting)groupOptions.unshift(['',tr('等待信号','Waiting for signal')]);
    else if(!data.length)groupOptions.push(['',tr('信号分组','Signal group')]);
    optionsFor(group,groupOptions);
    if(!data.length||waiting){
      displayed=desired=null;group.value='';
      delete reading.dataset.signalId;
      optionsFor(channel,[['',tr('暂无采样','No samples')]]);
      if(!waiting)return;
      // Do not substitute an unrelated first signal for a missing sensor.
      channel.disabled=download.disabled=true;
      empty.hidden=false;title.hidden=graph.hidden=rows.hidden=true;
      const label=requested.name??requested.id??requested.instanceId;
      const standby=['configured','loading','ready'].includes(state?.status);
      empty.textContent=label+' · '+(standby?tr('启动仿真后，在这里查看信号曲线。','Run the simulation to see the signal graph here.'):
        tr('暂未收到信号。请检查供电与固件，或选择其他分组。','No signal yet. Check power and firmware, or choose another group.'));
      return;
    }
    if(focus)group.value=focus.group;
    const visible=data.filter(row=>row.group===group.value);
    optionsFor(channel,visible.map(row=>[row.id,row.name]));
    if(focus){channel.value=focus.id;requested={id:focus.id,name:focus.name};}
    displayed=visible.find(row=>row.id===channel.value)??visible[0];
    desired=visible.find(row=>row.id===signalTarget(displayed.id));
    reading.textContent=display(displayed);reading.dataset.signalId=displayed.id;
    targetReading.hidden=!desired;
    targetReading.textContent=desired?tr('目标 ','Target ')+display(desired):'';
    const stamp=!started()?tr('预览值，启动仿真后采样','Preview · run to sample'):
      Number.isFinite(displayed.timeS)?num(displayed.timeS)+' s':tr('等待仿真时间戳','Waiting for simulation time');
    origin.textContent=[displayed.source,stamp].join(' · ');
    draw();
    if(rows.dataset.list!==channel.dataset.list){
      rows.dataset.list=channel.dataset.list;
      rows.replaceChildren(...visible.map(row=>{
        const item=create('button',null,'v3-sensor-row');
        item.type='button';item.dataset.signalId=row.id;
        item.append(create('span',row.name),create('strong'));item.title=row.source;return item;
      }));
    }
    visible.forEach((row,index)=>{
      const item=rows.children[index];
      item.lastChild.textContent=display(row);
      item.setAttribute('aria-pressed',String(row.id===displayed.id));
    });
  }
  function exportTrace(){
    if(!displayed)return;
    const file=signalCsv(source,history,displayed,desired);
    if(!file)return;
    const link=create('a'),url=win.URL.createObjectURL(new win.Blob([file.csv],{type:'text/csv;charset=utf-8'}));
    link.href=url;link.download=file.filename;link.click();
    win.setTimeout(()=>win.URL.revokeObjectURL(url),1000);
  }
  function schedule(){
    if(frame||!root.getClientRects().length)return;
    frame=win.requestAnimationFrame(()=>{frame=0;if(root.getClientRects().length)render(true);});
  }
  const size=new win.ResizeObserver(schedule);size.observe(root);
  return {update:picker.update,
    inspect(id,instanceId,group){picker.pin(id);manual=true;requested={instanceId,group};render();},
    followJoint(id,instanceId,{initial=false}={}){
      if(source!==id||picker.select.value||(initial&&manual)||!root.clientWidth||!root.clientHeight)return;
      requested={instanceId,group:'joint'};render();
    },
    dispose(){size.disconnect();picker.dispose();if(frame)win.cancelAnimationFrame(frame);}};
}

// Display filters never change retained guest output, assertions or link data.
export function filterSerial(text,query='',showFrames=false){
  const needle=query.trim().toLowerCase();
  if(!needle&&showFrames)return text;
  return text.split('\n').filter(line=>(showFrames||!line.startsWith('~AIESP_RADIO:'))&&
    (!needle||line.toLowerCase().includes(needle))).join('\n');
}

function mountConsole(options){
  const {workbench,create,tr,execute,onError}=options,api=workbench.consoleView;
  if(!api)return null;
  const root=workbench.originalNodes.console,doc=root.ownerDocument;
  const input=doc.getElementById('serial-input'),port=doc.getElementById('serial-port'),output=doc.getElementById('serial-output');
  const frames=doc.getElementById('frame-count'),bar=create('div',null,'v3-instrument-bar v3-console-instruments');
  const query=create('input'),raw=create('input'),label=create('label'),ending=create('select');
  const runs=api.runs,batch=create('select',null,'v3-run-filter');
  batch.setAttribute('aria-label',tr('串口运行批次','Serial run'));
  batch.title=tr('本页项目主控最近 60 批，各端口保留最近 65536 个字符。选择批次只筛选显示，不改变断言范围。','Up to 60 primary runs in this tab and 65,536 characters per port. Filtering does not affect assertions.');
  const clear=doc.getElementById('clear-console'),back=create('button',tr('历史日志 · 返回实时串口','History · Back to live serial'),'v3-button v3-run-current');
  const info=create('div',null,'v3-run-info'),hint=create('span',null,'v3-run-hint');
  hint.setAttribute('role','status');
  info.append(back,hint);
  back.type='button';
  back.hidden=true;
  back.addEventListener('click',()=>{batch.value='';chooseBatch();batch.focus();});
  const historical=()=>!!batch.value&&Number(batch.value)!==runs?.active;
  function syncBatch(){
    const history=historical();
    if(clear){
      clear.disabled=!!batch.value;
      clear.title=batch.value?tr('选择全部批次后可清空日志。','Select All runs to clear the log.'):'';
    }
    back.hidden=!history;
    root.toggleAttribute('data-readonly-log',history);
    input.readOnly=history;
    input.form.querySelector('button[type="submit"]').disabled=history;
  }
  const setBatches=(preserve=false)=>{
    const items=runs?.list()??[];
    const selected=preserve?batch.value:'';
    batch.hidden=root.dataset.controllerId!=='primary'||!items.length;
    const option=(id,label)=>{
      const node=create('option',label);
      node.value=id;
      return node;
    };
    const run=id=>tr('第 '+id+' 批','Run '+id);
    batch.replaceChildren(option('',tr('全部批次','All runs')),
      ...items.map(id=>option(String(id),run(id)+(id===runs.active?tr(' · 当前',' · Current'):tr(' · 历史',' · History')))));
    if(runs?.active)batch.options[0].textContent=tr('全部 · 当前第 '+runs.active+' 批','All · Current '+runs.active);
    if(selected&&!items.includes(Number(selected))){
      const expired=option(selected,run(selected)+tr(' · 已超出范围',' · No longer retained'));
      expired.disabled=true;
      batch.append(expired);
    }
    batch.value=selected;
    chooseBatch();
  };
  // Stay read-only even if a new run evicts the selected history entry.
  // A different controller, project or explicit clear resets the selection.
  const offRuns=runs?.subscribe(change=>setBatches(change==='begin'||change==='finish'));
  function chooseBatch(){
    // Never show the preceding run under the new selection while the
    // animation-frame console renderer is pending.
    output.textContent='';
    hint.textContent='';
    syncBatch();
    api.render();
  }
  batch.addEventListener('change',chooseBatch);
  query.type='search';query.maxLength=128;query.placeholder=tr('筛选日志','Filter logs');
  query.setAttribute('aria-label',query.placeholder);
  raw.type='checkbox';label.append(raw,tr('链路帧','Link frames'));
  label.title=tr('显示模拟无线链路的原始数据帧','Include simulated radio transport frames');
  ending.setAttribute('aria-label',tr('串口行尾','Serial line ending'));
  const endings={lf:'\n',crlf:'\r\n',cr:'\r',none:''};
  for(const [value,name] of [['lf','LF'],['crlf','CRLF'],['cr','CR'],['none',tr('无行尾','None')]]){
    const opt=create('option',name);opt.value=value;ending.append(opt);
  }
  input.after(ending);
  const stores=new Map();
  let active=null;
  function createStore(target,guest,key){
    const secondary=target.id!=='primary';
    const item={guest,key,drafts:{},port:'uart0',ending:'lf',query:'',raw:false};
    if(!secondary)return item;
    const buffers={usb:'',uart0:'',uart1:''},unread=new Set();
    item.buffers=buffers;item.unread=unread;
    const append=({source,data})=>{
      if(!Object.hasOwn(buffers,source)||!data)return;
      buffers[source]=(buffers[source]+data).slice(-65536);
      if(active!==item||port.value!==source)unread.add(source);
      if(active===item)api.render();
    };
    let initialized=false;
    const seed=state=>{
      if(initialized)return;
      initialized=true;
      for(const k of Object.keys(buffers))buffers[k]=(state?.serialByPort?.[k]??'').slice(-65536);
      if(active===item)api.render();
    };
    item.off=guest.subscribe(event=>{
      if(event.type==='state'){
        seed(event.state);
        if(event.state.status==='loading'){
          unread.clear();
          for(const k of Object.keys(buffers))buffers[k]='';
          if(active===item)api.render();
        }
      }else if(event.type==='serial'){initialized=true;append(event);}
    });
    void guest.observe().then(seed).catch(error=>{if(active===item)onError(error);});
    return item;
  }
  function save(){
    if(!active)return;
    active.drafts[active.port]=input.value;
    active.ending=ending.value;active.query=query.value;active.raw=raw.checked;
  }
  const picker=sourcePicker({...options,label:tr('串口主控','Serial controller'),bind(target,guest,projectId){
    const key=JSON.stringify([projectId,target.productId,target.id]);
    let item=stores.get(key);
    if(!item||item.guest!==guest){
      item?.off?.();item=createStore(target,guest,key);stores.set(key,item);
    }
    active=item;
    port.value=item.port;ending.value=item.ending;query.value=item.query;raw.checked=item.raw;
    frames.hidden=target.id!=='primary';
    frames.style.display=frames.hidden?'none':'';
    input.placeholder=tr('发送到 ','Send to ')+target.name;
    root.dataset.controllerId=target.id;
    setBatches();
    output.textContent='';
    const view={buffers:item.buffers,unread:item.unread,board:target.board,
      filter(text,address){
        const id=target.id==='primary'&&Number(batch.value);
        const span=id?runs.range(id,address):null;
        const retained=id?(span?text.slice(span.start,span.end):''):text;
        const filtered=filterSerial(retained,query.value,raw.checked);
        let message='';
        if(id&&!span)message=tr('此批次已超出最近 60 批的范围。','This run is outside the last 60 runs.');
        else if(id&&!retained&&span.partial)message=tr('此批次的输出已超出此端口的缓存范围。','This run is outside the retained buffer for this port.');
        else if(id&&!retained&&historical())message=tr('本批次在此端口没有保留的输出。','No output retained on this port for this run.');
        else if(!filtered&&retained&&query.value.trim())message=tr('筛选后没有可见的日志行。','No visible log lines match this filter.');
        else if(span?.partial)message=tr('缓存有限，仅显示本批次后段的输出。','Only the end of this run is still in the buffer.');
        if(hint.textContent!==message)hint.textContent=message;
        return filtered;
      },
      async send(address,message){
        if(historical())throw Error(tr('请先返回实时串口。','Return to the live console first.'));
        if(item!==active||item.port!==address)throw Error(tr('串口目标已变化，请重新确认。','The serial target changed. Check the destination.'));
        const data=message+endings[ending.value],limit=address==='usb'?4096:128;
        if(new TextEncoder().encode(data).length>limit)throw Error(tr(`含行尾最多 ${limit} 字节。`,`Maximum ${limit} bytes including the line ending.`));
        await execute('run_send_serial',{controllerId:target.id,port:address,data});
        if(item.drafts[address]===message)delete item.drafts[address];
      }};
    api.set(view);
    item.port=port.value;input.value=item.drafts[item.port]??'';
    const controls=mountSerialCommands({...options,container:root,controllerId:target.id,guest});
    root.insertBefore(controls.element,output);
    return ()=>{controls.dispose();save();active=null;};
  }});
  function changePort(){
    if(!active||active.port===port.value)return;
    save();active.port=port.value;input.value=active.drafts[active.port]??'';
  }
  const refresh=()=>api.render();
  query.addEventListener('input',refresh);raw.addEventListener('change',refresh);
  port.addEventListener('change',changePort);
  bar.append(picker.select,batch,query,label);
  root.insertBefore(bar,output);
  root.insertBefore(info,output);
  return {
    update(targets,selected,projectId){
      for(const [key,item] of stores){
        if(targets.some(target=>key===JSON.stringify([projectId,target.productId,target.id])))continue;
        item.off?.();stores.delete(key);
      }
      picker.update(targets,selected,projectId);
    },
    inspectSerial(id,address,run){
      if(run){
        const span=runs?.range(run,address);
        if(id!=='primary'||!span||span.start===span.end)return false;
      }
      if(![...picker.select.options].some(option=>option.value===id))return false;
      if(root.dataset.controllerId!==id)picker.pin(id);
      if(root.dataset.controllerId!==id||![...port.options].some(option=>option.value===address&&!option.disabled))return false;
      // Reuse the console's regular port-change path. It preserves unsent
      // text per port and source, log filters and line endings.
      if(port.value!==address){
        port.value=address;
        port.dispatchEvent(new doc.defaultView.Event('change',{bubbles:true}));
      }
      batch.value=run?String(run):'';
      chooseBatch();
      if(query.value)workbench.announce(tr('沿用当前日志筛选条件。清空筛选框可查看保留的全部内容。','The current text filter is still active. Clear it to see all retained output.'));
      return active?.port===address;
    },
    dispose(){
      offRuns?.();
      batch.value='';syncBatch();info.remove();
      picker.dispose();
      for(const item of stores.values())item.off?.();
      stores.clear();
      port.removeEventListener('change',changePort);
      bar.remove();ending.remove();frames.hidden=false;frames.style.display='';
      input.value='';delete root.dataset.controllerId;api.set(null);
    },
  };
}

export function mountInstruments(options){
  const scope=mountScope(options),serial=mountConsole(options);
  return {
    update(targets,selected,projectId){
      scope.update(targets,selected,projectId);
      serial?.update(targets,selected,projectId);
    },
    inspect:scope.inspect,followJoint:scope.followJoint,inspectSerial:serial?.inspectSerial,
    dispose(){scope.dispose();serial?.dispose();},
  };
}
