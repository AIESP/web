import {readSerialCommands,normalizeSerialCommands,MAX_SERIAL_COMMANDS} from './serial-commands.js';

const endings=['','\n','\r','\r\n'];
const endingOf=data=>data.match(/(?:\r\n?|\n)$/)?.[0]??'';
const textOf=data=>data.replace(/(?:\r\n?|\n)$/,'');
const showData=data=>JSON.stringify(data).slice(1,-1);

function editor({doc,create,tr,button,items,controllerName,submit}){
  const dialog=create('dialog',null,'v3-dialog v3-commands-dialog'),form=create('form');
  const heading=create('h2',tr('常用串口指令','Serial shortcuts')+' · '+controllerName);
  const help=create('p',tr('每条指令限一行，含行尾最多 128 字节。指令会随项目导出，请勿填写密钥。','Each command is one line, up to 128 bytes including its ending. Commands are exported with the project. Keep secrets out.'),'v3-muted');
  const list=create('div'),feedback=create('output');
  feedback.setAttribute('role','status');
  const append=({label='',labelEn,data='',port='uart0'}={})=>{
    const group=create('div',null,'v3-command-row');
    const input=(title,value,max)=>{
      const field=create('input');field.type='text';field.value=value;field.placeholder=title;
      field.required=true;field.maxLength=max;field.setAttribute('aria-label',title);return field;
    };
    const displayLabel=tr(label,labelEn??label);
    const title=input(tr('按钮名称','Button label'),displayLabel,24),payload=input(tr('指令内容','Command'),textOf(data),128);
    const choose=(title,entries,selected)=>{
      const field=create('select');
      for(const [value,name] of entries)field.append(new doc.defaultView.Option(name,value));
      field.value=selected;field.setAttribute('aria-label',title);return field;
    };
    const channel=choose(tr('指令端口','Command port'),['uart0','uart1','usb'].map(id=>[id,id.toUpperCase()]),port);
    const ending=choose(tr('指令行尾','Command ending'),[tr('无行尾','None'),'LF','CR','CRLF'].map((name,i)=>[String(i),name]),String(endings.indexOf(endingOf(data))));
    const remove=button('×',()=>{group.remove();add.disabled=false;});
    remove.setAttribute('aria-label',tr('删除指令','Remove command'));
    group.append(title,channel,payload,ending,remove);
    group.read=()=>({port:channel.value,data:payload.value+endings[Number(ending.value)],
      ...(labelEn&&title.value===displayLabel?{label,labelEn}:{label:title.value})});
    list.append(group);add.disabled=list.childElementCount>=MAX_SERIAL_COMMANDS;
    return title;
  };
  const add=button(tr('添加指令','Add command'),()=>append().focus());
  for(const item of items)append(item);
  if(!items.length)append();
  const save=button(tr('保存指令','Save commands'),()=>{},'v3-button v3-primary');save.type='submit';
  const cancel=button(tr('取消','Cancel'),()=>dialog.close());
  const actions=create('div',null,'v3-dialog-actions');actions.append(add,cancel,save);
  form.append(heading,help,list,feedback,actions);
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(save.disabled)return;
    save.disabled=true;
    try{
      const items=normalizeSerialCommands([...list.children].map(row=>row.read()));
      await submit(items);dialog.close();
    }catch(error){
      feedback.textContent=error.code==='INVALID_SERIAL_COMMANDS'?tr('请检查名称、内容和编码后的字节数。','Check the labels, command text and encoded length.'):error.message;
    }finally{save.disabled=false;}
  });
  dialog.append(form);doc.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  dialog.showModal();return dialog;
}

// Both the console and the mechanism view use the same saved buttons.
// Commands only run on a click, through the ordinary target-aware input tool.
export function mountSerialCommands({container,project,controllerId,guest,execute,create,tr,button,compact=false}){
  const doc=container.ownerDocument,controller=project.controller;
  const target=controller.getTarget(controllerId);
  const owner=controller.getContext().projectId;
  const productId=target.scene?.productId;
  const bar=create('div',null,'v3-command-bar'),commands=create('div'),message=create('output');
  let items=[],previous='',dialog,active=true,running=false,busy=false,revision=0;
  const current=()=>{
    if(!active||controller.getContext().projectId!==owner||controller.getTarget(controllerId).scene?.productId!==productId){
      throw Error(tr('主控已变更，请重新选择。','Controller changed. Select it again.'));
    }
  };
  const manage=button(tr('常用指令','Commands'),()=>{
    current();
    const expected=previous;
    dialog=editor({doc,create,tr,button,items,controllerName:project.getControllerContext(controllerId)?.name??target.name,
      submit:async values=>{
        current();
        if(expected!==previous)throw Error(tr('指令已变化，请重新打开。','Commands changed. Reopen the editor.'));
        await execute('serial_commands_set',{controllerId,items:values});
      }});
  },'v3-button v3-quiet');
  function enable(){
    for(const entry of commands.children)entry.disabled=!running||busy;
    if(!running)message.textContent=items.length?tr('启动后可发送','Run to send'):'';
  }
  async function send(item){
    if(!active||busy||!running)return;
    current();
    if(!items.includes(item))return;
    busy=true;enable();message.textContent='';
    try{
      await execute('run_send_serial',{controllerId,port:item.port,data:item.data});
      if(active)message.textContent=tr('已发送','Sent')+' · '+item.port.toUpperCase();
    }finally{busy=false;enable();}
  }
  function refresh(){
    if(!active||controller.getContext().projectId!==owner)return;
    const next=readSerialCommands(controller.get().workspace,target);
    const key=JSON.stringify(next);
    if(previous===key)return;
    items=next;previous=key;
    commands.replaceChildren(...items.map(item=>{
      const text=tr(item.label,item.labelEn??item.label),visible=showData(item.data);
      const entry=button(text+' · '+(visible.length>10?visible.slice(0,9)+'…':visible),()=>send(item));
      entry.title=tr('发送到 ','Send to ')+controllerId+' / '+item.port+'   '+visible;
      return entry;
    }));
    bar.hidden=compact&&!items.length;
    enable();
  }
  const update=status=>{
    if(running===(status==='running'))return;
    running=status==='running';message.textContent='';enable();
  };
  const unsubscribe=guest.subscribe(event=>{
    if(event.type==='state'){revision++;update(event.state?.status);}
  });
  void guest.observe().then(state=>{if(active&&!revision)update(state.status);}).catch(()=>{});
  bar.append(commands,manage,message);container.append(bar);refresh();
  const unbind=controller.subscribe(refresh);
  return {element:bar,dispose(){active=false;unsubscribe();unbind();dialog?.close();bar.remove();}};
}
