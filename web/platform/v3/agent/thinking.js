const key='aiesp.v3.modelThinking';
const choices=['default','off','effort','thinking','enable','template'];

// Only a small fixed set of opt-out parameters can reach a model. A connection
// URL, model ID or key never becomes part of this preference.
export function thinkingParameters({protocol,model,hostname,choice='default'}){
  if(!choices.includes(choice))throw Object.assign(Error('INVALID_THINKING_MODE'),{code:'INVALID_THINKING_MODE'});
  if(choice==='default')return {};
  let mode=choice;
  if(protocol==='anthropic')mode='thinking';
  else if(protocol==='openai')mode='effort';
  else if(mode==='off'){
    if(/(^|\.)dashscope(?:-[\w-]+)?\.aliyuncs\.com$/i.test(hostname))mode='enable';
    else if(/(^|\.)deepseek\.com$/i.test(hostname)||/deepseek/i.test(model))mode='thinking';
    else if(/qwen/i.test(model))mode='template';
    else mode='effort';
  }
  if(mode==='thinking')return {thinking:{type:'disabled'}};
  if(mode==='enable')return {enable_thinking:false};
  if(mode==='template')return {chat_template_kwargs:{enable_thinking:false}};
  return {reasoning_effort:'none'};
}

export function mountThinkingSetting({win,text,button,tr}){
  const root=text('section','v3-model-thinking');
  const title=text('strong','',tr('模型思考','Model thinking'));
  const actions=text('div','v3-thinking-choice');
  actions.setAttribute('role','group');
  actions.setAttribute('aria-label',title.textContent);
  const follow=button(tr('跟随服务','Service default'),'v3-button');
  const off=button(tr('关闭思考','Turn off'),'v3-button');
  actions.append(follow,off);
  const advanced=text('label','v3-field');
  const parameter=text('select');
  for(const [value,label] of [
    ['off',tr('自动选择','Automatic')],['effort','OpenAI · reasoning_effort'],
    ['thinking','DeepSeek · thinking.type'],['enable',tr('百炼 · enable_thinking','DashScope · enable_thinking')],
    ['template','vLLM · chat_template_kwargs'],
  ])parameter.append(new win.Option(label,value));
  advanced.append(text('span','',tr('OpenAI 兼容接口的关闭参数','Opt-out parameter for OpenAI-compatible APIs')),parameter);
  const help=text('p','helper');
  help.setAttribute('role','status');
  root.append(title,actions,advanced,help);
  let value='default';
  try{
    const saved=win.localStorage.getItem(key);
    if(choices.includes(saved))value=saved;
  }catch{/* A temporary preference still works without browser storage. */}
  function paint(saved=true){
    const isOff=value!=='default';
    follow.setAttribute('aria-pressed',String(!isOff));
    off.setAttribute('aria-pressed',String(isOff));
    advanced.hidden=!isOff;
    if(isOff)parameter.value=value;
    help.textContent=(isOff?tr('从下一次任务起请求模型关闭思考。部分服务可能忽略或拒绝此参数。','New tasks request thinking off. Some services may ignore or reject the parameter.'):
      tr('由模型服务决定是否思考。聊天只显示状态和用时。','The service decides whether to think. Chat shows status and elapsed time only.'))+
      (saved?'':tr(' 此选择只在本页有效。',' This choice lasts for this page only.'));
  }
  function set(next){
    value=next;
    try{
      if(next==='default')win.localStorage.removeItem(key);
      else win.localStorage.setItem(key,next);
      paint();
    }catch{paint(false);}
  }
  follow.addEventListener('click',()=>set('default'));
  off.addEventListener('click',()=>set(parameter.value));
  parameter.addEventListener('change',()=>set(parameter.value));
  paint();
  return {root,get value(){return value;},focus(){(value==='default'?follow:off).focus();root.scrollIntoView({block:'nearest'});}};
}
