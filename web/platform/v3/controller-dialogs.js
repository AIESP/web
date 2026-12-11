export function controllerDialog(doc,{title,description,choices}) {
  const en=doc.documentElement.lang.toLowerCase().startsWith('en');
  return new Promise(resolve=>{
    const dialog=doc.createElement('dialog');dialog.className='v3-dialog v3-input-dialog';
    const heading=doc.createElement('h2');heading.textContent=title;
    const note=doc.createElement('p');note.className='helper';note.textContent=description;
    const actions=doc.createElement('div');actions.className='v3-dialog-actions';
    let result=null;
    const cancel=doc.createElement('button');cancel.type='button';cancel.className='v3-button v3-quiet';cancel.textContent=en?'Cancel':'取消';cancel.addEventListener('click',()=>dialog.close());actions.append(cancel);
    for(const choice of choices){
      const button=doc.createElement('button');button.type='button';button.className=`v3-button${choice.primary?' v3-primary':''}`;button.textContent=choice.label;
      button.addEventListener('click',()=>{result=choice.value;dialog.close();});actions.append(button);
    }
    dialog.append(heading,note,actions);
    dialog.addEventListener('close',()=>{dialog.remove();resolve(result);},{once:true});
    doc.body.append(dialog);dialog.showModal();cancel.focus();
  });
}

export function chooseControllerFirmware(doc,name) {
  const en=doc.documentElement.lang.toLowerCase().startsWith('en');
  return controllerDialog(doc,{title:en?`Add ${name}`:`添加 ${name}`,
    description:en?'Choose whether the new controller shares the primary source or has its own firmware folder. Each controller keeps its own running instance and storage.':'新增主控使用共用源码，还是单独的固件目录？每个主控都有独立的运行实例和存储。',
    choices:[{value:'shared',label:en?'Share source':'共用源码'},{value:'separate',label:en?'Separate firmware folder':'独立固件目录',primary:true}]});
}
