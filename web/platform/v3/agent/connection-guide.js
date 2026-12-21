// The browser deliberately gives fetch the same failure for many network and
// policy errors. No probes or automatic retries: the POST may have arrived.
export function networkFailureMessage(profile, online, tr) {
  if(!profile)return tr('无法读取模型回复。请检查宿主和网关，确认请求是否送达。','Could not read the model reply. Check the host and gateway to see whether the request arrived.');
  const hint = !online
    ? tr('浏览器报告离线，请先检查网络。','The browser reports it is offline. Check your connection.')
    : profile?.mixedContent
      ? tr('当前页面使用 HTTPS，浏览器可能拦截了 HTTP 模型请求。','This HTTPS page may be blocking an HTTP model request.')
      : profile?.crossOrigin
        ? tr('无法读取模型回复，可能与网络、证书或跨域设置（CORS）有关。','Could not read the model reply. Check the network, TLS certificate and CORS settings.')
        : tr('无法读取模型回复，请检查服务地址、网络和网关。','Could not read the model reply. Check the URL, network and gateway.');
  return hint + tr('请求可能已送达，未自动重发。',' The request may have arrived. It was not resent.');
}

// This text can be sent to a gateway administrator. Never include a model
// endpoint, request body, raw exception or header values.
export function gatewayChecklist(origin, profile, tr) {
  return [
    tr('请检查模型接口的跨域配置。','Please check CORS on the model endpoint.'),
    tr('请让 OPTIONS 预检直接返回成功，并包含以下响应头。','Allow the OPTIONS preflight without a redirect and include these response headers.'),
    'Access-Control-Allow-Origin: '+origin,
    'Access-Control-Allow-Methods: POST',
    'Access-Control-Allow-Headers: '+profile.headerNames.join(', '),
    tr('POST 的普通回复、流式回复和错误响应也需返回上述 Access-Control-Allow-Origin。','Return the same Access-Control-Allow-Origin on regular, streamed and error responses to POST.'),
  ].join('\n');
}

export function mountConnectionGuide({win, text, button, tr}) {
  const root=text('details','v3-model-connection v3-model-cors');
  const origin=win.origin;
  const summary=text('summary','',tr('连接要求与跨域设置（CORS）','Connection requirements and CORS'));
  const content=text('div');
  root.append(summary,content);
  let profile=null;
  function paragraph(zh,en) {return text('p','',tr(zh,en));}
  function copyButton(label,value,feedback){
    const copy=button(label,'v3-model-help-link');
    copy.addEventListener('click',async()=>{
      try{
        await win.navigator.clipboard.writeText(value);
        feedback.textContent=tr('已复制','Copied');
      }catch{
        feedback.textContent=tr('请选中文字手动复制。','Select the text and copy it manually.');
      }
    });
    return copy;
  }
  function render(){
    content.replaceChildren();
    if(!/^https?:\/\//.test(origin)){
      content.append(paragraph('请用 HTTP 或 HTTPS 打开工作台，再确认页面来源。','Open the workbench over HTTP or HTTPS to identify its origin.'));
      return;
    }
    if(win.navigator.onLine===false)content.append(paragraph('浏览器报告离线，请先恢复网络。','The browser reports it is offline. Check your connection first.'));
    if(profile?.mixedContent)content.append(paragraph('HTTPS 页面访问 HTTP 服务可能被浏览器拦截。请先使用服务的 HTTPS 地址，或通过已配对的本机宿主转发。','This HTTPS page may block an HTTP service. Try its HTTPS URL or use a paired local host.'));
    if(profile&&!profile.crossOrigin){
      content.append(paragraph('当前模型与工作台同源，通常无需设置 CORS。请先检查服务是否可用，地址是否正确，以及网关是否返回了重定向。','The model and workbench share an origin. CORS is usually unnecessary. Check availability, the service URL and gateway redirects first.'));
    }else{
      content.append(paragraph('先核对服务地址、协议和证书。网页无法确认是否被 CORS 拦截，可在浏览器开发者工具的控制台查看具体提示。','Check the URL, protocol and certificate first. The browser does not tell this page whether CORS blocked the request. Look for a CORS warning in the developer console.'));
    }
    const row=text('div','v3-model-origin'),feedback=text('span');
    feedback.setAttribute('role','status');
    row.append(text('code','',origin),copyButton(tr('复制来源','Copy origin'),origin,feedback),feedback);
    content.append(paragraph('工作台来源','Workbench origin'),row);
    if(profile?.crossOrigin){
      const protocol=profile.protocol==='anthropic'?'Anthropic':profile.protocol==='openai'?'OpenAI':tr('OpenAI 兼容','OpenAI compatible');
      const steps=text('ol');
      for(const step of [
        tr('打开开发者工具的“网络”，查看模型请求。OPTIONS 返回 204 也要核对允许的来源、方法和请求头。','Inspect the model request in the Network tab. Even an OPTIONS 204 needs matching origin, method and header permissions.'),
        tr('如果已有 POST，先向服务端确认请求是否送达，再决定是否重试。','If you see a POST, check whether it reached the server before retrying.'),
      ])steps.append(text('li','',step));
      const checklist=gatewayChecklist(origin,profile,tr);
      const panel=text('div','v3-gateway-checklist'),status=text('span');
      status.setAttribute('role','status');
      panel.append(text('strong','',protocol+' · '+tr('给服务管理员','For the service administrator')),
        text('pre','',checklist),copyButton(tr('复制排查说明','Copy checklist'),checklist,status),status);
      content.append(steps,panel);
    }else{
      const headers=text('dl');
      for(const [name,fields] of [
        [tr('OpenAI 及兼容服务','OpenAI and compatible services'),'Authorization, Content-Type'],
        ['Anthropic','x-api-key, Content-Type, anthropic-version, anthropic-dangerous-direct-browser-access'],
      ])headers.append(text('dt','',name),text('dd','',fields));
      content.append(paragraph('跨域直连时，OPTIONS 预检需允许 POST 和实际发送的请求头。未使用密钥时不发送认证头。','For cross-origin connections, allow POST and the actual request headers on OPTIONS. No authentication header is sent without a key.'),
        headers,paragraph('预检、普通回复、流式回复和错误响应都需返回 Access-Control-Allow-Origin。','Return Access-Control-Allow-Origin for preflights, regular replies, streams and errors.'));
    }
    content.append(paragraph('如果服务不支持浏览器直连，可使用本机宿主。启动时将 --origin 设为上面的来源，再导入配对文件。','If direct access is unavailable, start the local host with --origin set to the origin above, then import its pairing file.'));
  }
  root.addEventListener('toggle',()=>{
    if(!root.open)content.replaceChildren();
    else if(!content.firstChild)render();
  });
  return {
    root,
    connect(next){profile=next;if(root.open)render();},
    failure:()=>networkFailureMessage(profile,win.navigator.onLine!==false,tr),
    focus(){
      render();
      root.open=true;
      summary.focus({preventScroll:true});
      root.scrollIntoView({block:'start'});
    },
  };
}
