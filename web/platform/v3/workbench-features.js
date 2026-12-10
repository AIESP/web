import {createLocalModelProviderOptions, DEFAULT_FIRMWARE_HOST} from './firmware/client.js';
import {mountAccessoryTests} from './accessory-tests-panel.js';
import {mountProjectModels} from './models/model-preview.js';
import {createProjectStickerService} from './project-stickers.js';
import {mountActuatorCatalog} from './system/actuator-catalog-ui.js';

export function mountWorkbenchFeatures({workbench,services,api,sceneView,onError}) {
  const {project,execute,firmware,timeline} = services;
  const doc = workbench.mounts.buildOutput.ownerDocument;
  const english=doc.documentElement.lang.toLowerCase().startsWith('en');
  const tr=(zh,en)=>english ? en : zh;
  const cleanups = [];
  if (workbench.mounts.tests) cleanups.push(mountAccessoryTests({
    container:workbench.mounts.tests,api,project:project.controller,onError,
  }));
  const create = (tag,label,style) => {
    const element = doc.createElement(tag);
    if (label) element.textContent=label;
    if (style) element.className=style;
    return element;
  };
  const button = (label,callback,style='v3-button') => {
    const node=create('button',label,style);
    node.type='button';
    node.addEventListener('click',()=>void Promise.resolve().then(callback).catch(onError));
    return node;
  };
  const labelInput = (label,type,value='') => {
    const field=create('label',null,'v3-field');
    const input=create('input');
    input.type=type; input.value=value; input.required=true; input.autocomplete='off';
    field.append(create('span',label),input);
    return {field,input};
  };
  const status = create('output','编译宿主未连接','v3-muted');
  status.setAttribute('role','status');
  const host = create('details',null,'v3-model-connection');
  host.open=true;
  const form = create('form');
  const address=labelInput(tr('本机宿主地址','Local host address'),'url',DEFAULT_FIRMWARE_HOST);
  const pairing=labelInput(tr('当前配对令牌','Pairing token'),'password');
  pairing.input.setAttribute('data-private','true');
  const pairFile=create('input');
  pairFile.type='file'; pairFile.accept='.json,application/json';
  const uploadPair=create('label',null,'v3-field');
  uploadPair.append(create('span',tr('导入本机配对文件','Import local pairing file')),pairFile);
  const result=create('p',null,'v3-muted');
  const connect=button(tr('连接','Connect'),()=>{},'v3-button v3-primary');
  connect.type='submit';
  const hostActions=create('div',null,'v3-dialog-actions');
  hostActions.append(connect);
  form.append(address.field,pairing.field,uploadPair,create('p',
    tr('导入本机宿主生成的 pairing.json，可连接模型和 ESP-IDF。','Import pairing.json from the local host to connect the model and ESP-IDF.'),'helper'),result,hostActions);
  result.setAttribute('role','status');
  host.append(create('summary',tr('本机宿主','Local host')),form);
  workbench.mounts.modelSettings.prepend(host);
  async function connectLocal({baseUrl,token}) {
    const health=await firmware.connect({baseUrl,token});
    address.input.value=baseUrl;
    if (health.llm?.available && health.llm.model) {
      const [{createProvider},{createAgentSession}]=await Promise.all([import('./agent/provider.js'),import('./agent/session.js')]);
      const provider=createProvider({...createLocalModelProviderOptions({baseUrl,token,...health.llm}),apiKey:token});
      const agentSession=await createAgentSession({registry:services.registry,getContext:project.controller.getContext,
        provider,onEvent:workbench.onAgentEvent});
      workbench.setAgentSession(agentSession,health.llm.model);
      result.textContent=tr('模型与宿主已配置。','Model and host configured.');
    } else {
      result.textContent=tr('构建宿主已连接，未配置模型转发。','Compiler connected. No model relay is configured.');
    }
    return health;
  }
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    connect.disabled=true;
    try {
      const config={mode:'local',baseUrl:address.input.value.trim(),token:pairing.input.value.trim()};
      await connectLocal(config);
      workbench.closeSettings();
      await workbench.rememberModelConnection(config);
    } catch (error) { result.textContent=error.message; }
    finally { pairing.input.value=''; connect.disabled=false; }
  });
  pairFile.addEventListener('change',async()=>{
    const selected=pairFile.files?.[0];
    if (!selected) return;
    try {
      if (selected.size>16_384) throw new Error('配对文件太大。');
      const data=JSON.parse(await selected.text());
      if (typeof data.baseUrl!=='string' || !/^[a-f0-9]{64}$/.test(data.token || '')) throw new Error('配对文件格式有误。');
      address.input.value=data.baseUrl;
      pairing.input.value=data.token;
    } catch (error) { result.textContent=error.message; }
    finally { pairFile.value=''; }
  });
  const clearPairing=()=>{pairing.input.value='';pairFile.value='';};
  workbench.mounts.settings.addEventListener('close',clearPairing);
  cleanups.push(()=>workbench.mounts.settings.removeEventListener('close',clearPairing));
  void workbench.restoreModelConnection(connectLocal);
  const controls=create('div',null,'v3-code-toolbar');
  let activeBuild = null;
  let busy = false;
  const build=button('构建',async()=>{
    if (busy) return;
    await workbench.flushSource?.();
    const pending=new AbortController();
    activeBuild=pending;busy=true; stop.disabled=false; build.disabled=true;
    workbench.mounts.buildLog.textContent='';
    try {
      const receipt=await execute('firmware_build',{}, {signal:pending.signal});
      status.textContent=`构建完成 · ${receipt.target} · ${receipt.sourceSha256.slice(0,12)}`;
    } finally {
      if (activeBuild===pending) activeBuild=null;
      busy=false;stop.disabled=true;build.disabled=!firmware.attached();
    }
  },'v3-button v3-primary');
  build.disabled=!firmware.attached();
  const stop=button('停止构建',()=>activeBuild?.abort());
  stop.disabled=true;
  const load=button('装载并运行',async()=>{
    await workbench.flushSource?.();
    await execute('firmware_load',{source:'build'});
    await execute('run_start');
  });
  controls.append(button(tr('连接本机宿主','Connect local host'),()=>{
    host.open=true;
    workbench.openSettings('model');
    address.input.focus();
  }),build,stop,load,status);
  workbench.mounts.buildOutput.prepend(controls);
  cleanups.push(services.subscribe(event=>{
    if (event.type==='build-log') workbench.appendBuildLog(event.line.text ?? event.line.message ?? String(event.line));
    else if (event.type==='build-diagnostics') workbench.setBuildDiagnostics?.(event.diagnostics);
    else if (event.type==='build-progress') status.textContent={queued:'构建排队中',running:'正在本机编译',cancelling:'正在停止构建',cancelled:'构建已停止',failed:'构建失败',succeeded:'编译完成'}[event.value.phase] || event.value.phase;
    else if (event.type==='build-connection') {
      build.disabled=!event.connected||busy;
      status.textContent=event.connected ? 'ESP-IDF 宿主已连接' : '编译宿主未连接';
    } else if (event.type==='project-open') {
      activeBuild?.abort();
      workbench.mounts.buildLog.textContent='';
      workbench.setBuildDiagnostics?.([]);
    }
  }));

  if (workbench.mounts.timeline) {
    const bar=create('div',null,'v3-code-toolbar');
    const detail=create('output',null,'v3-muted');
    const run = (name,args={}) => async ()=>{
      const value=await execute(name,args);
      if (name==='timeline_replay') {
        detail.textContent=`重放 ${value.events} 项 · 时钟差异 ${value.discrepancies.length} 项`;
      } else if (name==='run_step') detail.textContent=`推进 ${value.advancedCycles} 周期`;
      else detail.textContent=timeline.read().recording?'记录受控步进与输入中':'已停止记录';
    };
    bar.append(button('单步 500 万周期',run('run_step',{cycles:5_000_000})),
      button('从初态记录',run('timeline_record')),button('停止记录',run('timeline_stop')),
      button('重放记录',run('timeline_replay')),detail);
    workbench.mounts.timeline.prepend(bar);
  }

  let systemPanel,systemPending,disposed=false;
  const systemMount=workbench.mounts.mechanics || workbench.mounts.environment;
  const modelResource=workbench.mounts.resources.models;
  const showPanel=id=>{workbench.openPanel(id); workbench.showWorkspace();};
  if (sceneView && modelResource) {
    const models=mountProjectModels({container:modelResource,controller:project.controller,sceneView,
      showPreview:()=>showPanel('device'),locale:doc.documentElement.lang});
    workbench.modelPresentation=models.getPresentation;
    const artwork=create('section',null,'v3-model-info');
    const artworkList=create('ul',null,'v3-object-list');
    artwork.hidden=true;
    artwork.append(create('h3',tr('项目贴纸','Project stickers')),artworkList);
    modelResource.append(artwork);
    const stickers=createProjectStickerService({sceneView,controller:project.controller,store:project.store,onChange(items){
      artwork.hidden=items.length===0;
      artworkList.replaceChildren(...items.map(item=>{
        const row=create('li');
        const state=item.error ? tr('素材读取失败','Artwork unavailable') : item.rendered
          ? tr('已贴上','Placed') : tr('等待模型','Waiting for the model');
        const name=create('span',`${item.name} · ${state}`);
        if (item.error) name.title=item.error;
        row.append(name,button(tr('移除','Remove'),()=>execute('sticker_remove',{id:item.id}),'v3-button v3-quiet'));
        return row;
      }));
    }});
    workbench.projectStickers=stickers;
    cleanups.push(()=>models.dispose(),()=>stickers.dispose());
  }
  if (systemMount) {
    const container=create('div',null,'v3-product-system-mount');
    const ensureSystemPanel=()=>{
      if (systemPanel) return Promise.resolve(systemPanel);
      systemPending??=import('./system/system-panel.js').then(module=>{
        if (disposed) return null;
        systemPanel=module.mountProductSystemPanel({container,api,project:project.controller,execute,onError,locale:doc.documentElement.lang});
        open.remove();
        return systemPanel;
      }).finally(()=>systemPending=null);
      return systemPending;
    };
    const open=button(tr('打开结构、供电与驱动配置','Open mechanics, power and actuator settings'),ensureSystemPanel);
    systemMount.prepend(open,container);
    if (modelResource) {
      const entry=button(tr('编辑机械结构','Edit mechanics'),async()=>{
        showPanel(workbench.mounts.mechanics?'mechanics':'environment');
        await ensureSystemPanel();
      },'v3-button v3-primary');
      modelResource.prepend(entry);
    }
    const accessoryResource=workbench.mounts.resources.accessories;
    if (accessoryResource) {
      const catalog=mountActuatorCatalog({container:accessoryResource,locale:doc.documentElement.lang,configure:async id=>{
        showPanel(workbench.mounts.mechanics?'mechanics':'environment');
        const panel=await ensureSystemPanel();
        return panel?.configureActuator(id);
      }});
      cleanups.push(()=>catalog.dispose());
    }
    if (typeof IntersectionObserver==='function') {
      const observer=new IntersectionObserver(entries=>{
        if (entries.some(entry=>entry.isIntersecting)) {
          observer.disconnect();
          void ensureSystemPanel().catch(onError);
        }
      });
      observer.observe(open);
      cleanups.push(()=>observer.disconnect());
    }
  }
  return () => {
    disposed=true;
    activeBuild?.abort();
    systemPanel?.dispose();
    firmware.disconnect();
    host.remove();
    for (const dispose of cleanups) dispose();
  };
}
