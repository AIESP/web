const documents=new WeakMap();
let sequence=0;

function environment(document) {
  let state=documents.get(document);
  if (state) return state;
  const stylesheet=document.createElement('link');stylesheet.rel='stylesheet';
  stylesheet.href=new URL('./object-actions.css',import.meta.url).href;document.head.append(stylesheet);
  state={active:null};documents.set(document,state);return state;
}

/** A sibling to the object's selection button. Its popup is portalled outside scrollable lists. */
export function mountObjectActions({container,label,items,locale='zh-CN',disabled=false,onError=()=>{}}) {
  const document=container.ownerDocument,state=environment(document),en=/^en\b/i.test(locale);
  const button=document.createElement('button');button.type='button';button.className='v3-object-actions-trigger';button.textContent='⋯';
  button.setAttribute('aria-label',(en?'More actions: ':'更多操作：')+label);button.setAttribute('aria-haspopup','menu');button.setAttribute('aria-expanded','false');
  container.append(button);
  let popup=null,disposed=false;
  const isDisabled=()=>typeof disabled==='function'?disabled():disabled;
  function close({restoreFocus=false}={}) {
    if (!popup) return;
    popup.remove();popup=null;button.setAttribute('aria-expanded','false');button.removeAttribute('aria-controls');
    document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',key,true);
    document.removeEventListener('scroll',position,true);document.defaultView?.removeEventListener('resize',position);
    if (state.active===api) state.active=null;
    if (restoreFocus && button.isConnected) button.focus();
  }
  function position() {
    if (!popup) return;if (!button.isConnected) {close();return;}
    const rect=button.getBoundingClientRect(),view=document.defaultView;
    const width=popup.offsetWidth,height=popup.offsetHeight,margin=8;
    const left=Math.max(margin,Math.min(rect.right-width,(view?.innerWidth ?? document.documentElement.clientWidth)-width-margin));
    const below=rect.bottom+4,viewportHeight=view?.innerHeight ?? document.documentElement.clientHeight;
    const top=below+height<=viewportHeight-margin ? below : Math.max(margin,rect.top-height-4);
    popup.style.left=left+'px';popup.style.top=top+'px';
  }
  function outside(event) {if (!popup?.contains(event.target) && !button.contains(event.target)) close();}
  function key(event) {
    if (!popup) return;
    if (event.key==='Escape') {event.preventDefault();event.stopPropagation();close({restoreFocus:true});return;}
    if (event.key==='Tab') {close({restoreFocus:true});return;}
    if (!['ArrowDown','ArrowUp','Home','End'].includes(event.key)) return;
    const enabled=[...popup.querySelectorAll('[role=menuitem]:not(:disabled)')];if (!enabled.length) return;
    event.preventDefault();const index=enabled.indexOf(document.activeElement);
    const next=event.key==='Home'?0:event.key==='End'?enabled.length-1:event.key==='ArrowDown'?(index+1)%enabled.length:(index+enabled.length-1)%enabled.length;
    enabled[next].focus();
  }
  function open({last=false}={}) {
    if (disposed || isDisabled()) return;
    state.active?.close();
    const entries=typeof items==='function'?items():items;
    popup=document.createElement('div');popup.className='v3-object-actions-menu';popup.id='v3-object-actions-'+(++sequence);
    popup.setAttribute('role','menu');popup.setAttribute('aria-label',(en?'Actions for ':'操作：')+label);
    for (const item of entries ?? []) {
      const control=document.createElement('button');control.type='button';control.className='v3-object-action';
      control.setAttribute('role','menuitem');control.dataset.objectAction=item.id;control.disabled=!!item.disabled;
      if (item.danger) control.classList.add('is-danger');
      const name=document.createElement('span');name.textContent=item.label;control.append(name);
      if (item.reason) {const reason=document.createElement('small');reason.textContent=item.reason;control.append(reason);}
      control.addEventListener('click',()=>{
        close({restoreFocus:true});
        try {Promise.resolve(item.onSelect?.()).catch(onError);} catch(error) {onError(error);}
      });popup.append(control);
    }
    document.body.append(popup);state.active=api;button.setAttribute('aria-expanded','true');button.setAttribute('aria-controls',popup.id);position();
    document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',key,true);
    document.addEventListener('scroll',position,true);document.defaultView?.addEventListener('resize',position);
    const enabled=popup.querySelectorAll('[role=menuitem]:not(:disabled)');(last?enabled[enabled.length-1]:enabled[0])?.focus();
  }
  button.addEventListener('click',event=>{event.stopPropagation();if (popup) close({restoreFocus:true});else open();});
  button.addEventListener('keydown',event=>{if (event.key==='ArrowDown'||event.key==='ArrowUp') {event.preventDefault();event.stopPropagation();open({last:event.key==='ArrowUp'});}});
  const api={button,close,refresh(){button.disabled=!!isDisabled();if (button.disabled) close();},dispose(){disposed=true;close();button.remove();}};
  api.refresh();return api;
}

function objectDialog({document,title,description,details=[],confirmLabel,cancelLabel,confirmDisabled=false,extraActions=[],danger=true,locale='zh-CN',input}) {
  environment(document);const en=/^en\b/i.test(locale),previous=document.activeElement;
  const dialog=document.createElement('dialog');dialog.className='v3-object-action-dialog';
  const form=document.createElement('form');form.method='dialog';
  const heading=document.createElement('h2');heading.id='v3-object-action-title-'+(++sequence);heading.textContent=title;dialog.setAttribute('aria-labelledby',heading.id);
  const body=document.createElement('div');body.className='v3-object-action-body';
  if (description) {const copy=document.createElement('p');copy.textContent=description;body.append(copy);}
  for (const group of details) {
    if (group.label) {const label=document.createElement('h3');label.textContent=group.label;body.append(label);}
    const list=document.createElement('ul');
    for (const value of group.items ?? []) {const item=document.createElement('li');item.textContent=value;list.append(item);}
    if (list.childElementCount) body.append(list);
  }
  let textInput=null;
  if (input) {
    const label=document.createElement('label');label.textContent=input.label ?? (en?'Name':'名称');
    textInput=document.createElement('input');textInput.type='text';textInput.value=input.value ?? '';textInput.maxLength=input.maxLength ?? 100;textInput.required=true;
    label.append(textInput);body.append(label);
    textInput.addEventListener('input',()=>textInput.setCustomValidity(''));
  }
  const footer=document.createElement('div');footer.className='v3-object-action-footer';
  const cancel=document.createElement('button');cancel.type='button';cancel.textContent=cancelLabel ?? (en?'Cancel':'取消');
  const confirm=document.createElement('button');confirm.type='submit';confirm.textContent=confirmLabel ?? (en?'Remove':'移除');confirm.disabled=confirmDisabled;
  if (danger) confirm.className='is-danger';
  form.append(heading,body,footer);dialog.append(form);document.body.append(dialog);
  return new Promise(resolve=>{
    let settled=false;
    function finish(accepted) {
      if (settled) return;settled=true;
      dialog.close();dialog.remove();if (previous?.isConnected) previous.focus();
      resolve(input ? (accepted?textInput.value.trim():null) : accepted);
    }
    for (const action of extraActions) {
      const control=document.createElement('button');control.type='button';control.textContent=action.label;
      control.addEventListener('click',()=>{finish(false);action.onSelect?.();});footer.append(control);
    }
    footer.append(cancel,confirm);cancel.addEventListener('click',()=>finish(false));
    dialog.addEventListener('cancel',event=>{event.preventDefault();finish(false);});dialog.addEventListener('close',()=>finish(false));
    form.addEventListener('submit',event=>{
      event.preventDefault();
      if (textInput && !textInput.value.trim()) textInput.setCustomValidity(en?'Enter a name.':'请输入名称。');
      if (!confirm.disabled && form.reportValidity()) finish(true);
    });
    dialog.showModal();if (textInput) {textInput.focus();textInput.select();} else cancel.focus();
  });
}

/** Details describe the exact proposed change. Referenced objects are not implicitly removed. */
export function confirmObjectAction(options) {return objectDialog(options);}

export function renameObject({document,title,value,maxLength=100,locale='zh-CN'}) {
  const en=/^en\b/i.test(locale);
  return objectDialog({document,title,locale,danger:false,confirmLabel:en?'Save':'保存',input:{value,maxLength}});
}
