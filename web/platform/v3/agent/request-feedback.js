import {safeDiagnostic} from './request-diagnostic.js';

// Never render gateway prose. A field named in a validation error may be
// missing, have a wrong value or be unsupported. Only name what is known.
export function requestFeedback(code,diagnostic,tr,compatible){
  if(!/^MODEL_(?:IMAGE_)?HTTP_(400|422)$/.test(code))return null;
  const {issue,param,sent=[]}=safeDiagnostic(diagnostic)??{};
  const http='HTTP '+code.slice(-3);
  const prefix=param?tr('服务指出参数 '+param+' 有问题。','The service flagged '+param+'. '):'';
  const canAdjust=compatible&&['tokens','stream'].includes(issue);
  const thinking=issue==='thinking'&&sent.includes(param);
  let message;
  switch(issue){
    case 'tokens':message=canAdjust?
      tr('请核对服务接受的输出上限参数名，必要时切换。','Check the accepted output limit field in compatibility settings.'):
      tr('请核对输出上限和服务接受的参数名。','Check the output limit and the field name accepted by the service.');break;
    case 'stream':message=canAdjust?
      tr('请核对服务要求的响应方式和流式选项。','Check the response mode and streaming options accepted by the service.'):
      tr('请核对服务支持的流式选项。','Check supported streaming options.');break;
    case 'thinking':message=thinking?tr('可改回「跟随服务」，再手动重试。','Try Service default and retry manually.'):
      tr('本次未发送该字段，请核对服务的参数要求。','This field was not sent. Check service requirements.');break;
    case 'context':message=tr('服务报告上下文超限。请缩短任务或减少随附资料。','Context limit exceeded. Shorten the task or include fewer attachments.');break;
    case 'model':message=tr('请核对服务地址、模型名称和可用权限。','Check the endpoint, model name and access.');break;
    case 'tools':message=tr('请核对服务是否支持当前工具调用及参数格式。','Check support for tool calls and their schemas.');break;
    case 'messages':message=tr('请核对消息格式、工具回执或图片是否受支持。','Check support for the message format, tool results and images.');break;
    default:message=tr('服务拒绝了请求，未能提取可安全显示的原因。请核对模型和接口要求。','Request rejected. No safe details available. Check the model and API requirements.');
  }
  const target=thinking?'thinking':canAdjust?'compatibility':
    code.startsWith('MODEL_IMAGE_')&&(!issue||issue==='unknown'||issue==='messages')?'image':'model';
  const mode=({usage:tr('流式，含用量','Stream with usage'),plain:tr('流式，不请求用量','Stream without usage'),
    off:tr('非流式','Non-streaming')})[compatible?.stream];
  return {message:prefix+message,sent,http,param,mode,target,field:issue==='stream'?'stream':'tokens'};
}

// Only applies to the currently connected compatible Chat endpoint. Changing
// a control affects the next task, never one in flight or a different host.
export function mountCompatibility({win,text,button,tr}){
  const root=text('details','v3-compatibility');
  root.append(text('summary','',tr('OpenAI 兼容请求参数','OpenAI-compatible request options')));
  const field=(label,options)=>{
    const row=text('label','v3-field'),select=text('select');
    for(const [key,name] of options)select.append(new win.Option(name,key));
    row.append(text('span','',label),select);root.append(row);return select;
  };
  const tokens=field(tr('输出上限参数','Output limit parameter'),[
    ['max_tokens','max_tokens'],['max_completion_tokens','max_completion_tokens'],
  ]);
  const stream=field(tr('响应方式','Response mode'),[
    ['usage',tr('流式，包含用量（默认）','Stream with usage (default)')],
    ['plain',tr('流式，不请求用量','Stream without requesting usage')],
    ['off',tr('非流式','Non-streaming')],
  ]);
  const hint=text('p','helper',tr('下次任务生效，仅对本次连接有效。关闭流式用量后，服务可能不返回实际用量。','Applies to new tasks on this connection. Without streamed usage, actual counts may be unavailable.'));
  const reset=button(tr('恢复默认参数','Reset options'),'v3-button');
  function defaults(){tokens.value='max_tokens';stream.value='usage';}
  reset.addEventListener('click',defaults);root.append(hint,reset);root.hidden=true;
  return {root,
    connect(protocol){defaults();root.open=false;root.hidden=protocol!=='openai-compatible';},
    get value(){return root.hidden?null:{tokens:tokens.value,stream:stream.value};},
    focus(which){root.open=true;(which==='stream'?stream:tokens).focus({preventScroll:true});root.scrollIntoView({block:'start'});},
  };
}
