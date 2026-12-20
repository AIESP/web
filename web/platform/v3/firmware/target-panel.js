import {firmwareEntry} from './source-navigation.js';
import {validateMergedImage} from '../../runtime.js';
import {isSramOnlyBoard,validateAppImage} from '../../app-image.js';
import {assembleLocalFirmware} from '../../local-firmware.js';
import {MAX_FIRMWARE_FILE_BYTES} from '../../firmware-limits.js';
import {firmwaresForProduct} from '../../firmware-target.js';
import {firmwareSourceMatches} from '../../catalog.js';
import {prepareBurnerSource} from '../../m5burner-download-ui.js';
import {firmwareRecoverySource,recoverFirmwareDownload} from '../../firmware-download-recovery.js';
import {confirmFirmwareRun} from '../../firmware-run-ui.js';

// Reject a wrong file before the project loses its previous bootable selection.
// Loading still verifies the stored bytes and checks the current target again.
export async function checkTargetImport(source,{board,flashMb}){
  const sram=isSramOnlyBoard(board),flashBytes=(flashMb??(sram?4:8))*1024*1024;
  if(source.format==='build'){
    if(sram)throw Object.assign(new Error('This board requires a single SRAM application.'),{code:'INVALID_BOOT_MODE'});
    const local=await assembleLocalFirmware(source,{board,flashBytes});
    return validateMergedImage(local.data,board,flashBytes,{partitionTableOffset:local.partitionTableOffset});
  }
  if(!source.file.size||source.file.size>MAX_FIRMWARE_FILE_BYTES)throw Object.assign(new Error('Select a nonempty BIN file up to 256 MiB.'),{code:'INVALID_FILE'});
  const bytes=new Uint8Array(await source.file.arrayBuffer());
  if(source.bootMode==='app-direct')return validateAppImage(bytes,board,flashBytes);
  return validateMergedImage(bytes,board,flashBytes);
}

// A target is an independent guest, not a selection that replaces the primary.
// Source drafts are kept by controller; only Load mutates that guest's runtime.
export function mountTargetFirmware({container,project,firmware,runtimes,api,execute,getProduct,getFirmwares,
  workbench,selected=()=> 'primary',onError=()=>{},onBuild=()=>{}}) {
  const doc=container.ownerDocument,win=doc.defaultView;
  const en=doc.documentElement.lang.toLowerCase().startsWith('en'),tr=(zh,english)=>en?english:zh;
  const make=(tag,text,cls)=>{const el=doc.createElement(tag);if(text)el.textContent=text;if(cls)el.className=cls;return el;};
  const button=(text,action,cls='v3-button')=>{const el=make('button',text,cls);el.type='button';el.addEventListener('click',()=>void Promise.resolve().then(action).catch(report));return el;};
  const field=(text,input)=>{const el=make('label',null,'v3-field');el.append(make('span',text),input);input.setAttribute('aria-label',text);return el;};
  const select=options=>{const el=make('select');for(const [value,text] of options)el.append(new win.Option(text,value));return el;};
  const input=(type,placeholder)=>{const el=make('input');el.type=type;el.autocomplete='off';if(placeholder)el.placeholder=placeholder;return el;};
  const style=make('link');style.rel='stylesheet';style.href=new URL('./target-panel.css',import.meta.url).href;doc.head.append(style);
  const panel=make('section',null,'v3-target-firmware'),heading=make('div',null,'v3-target-firmware-heading');
  panel.setAttribute('aria-label',tr('所选主控固件','Selected controller firmware'));
  const identity=make('strong'),runtimeStatus=make('output',null,'v3-target-runtime-status');runtimeStatus.setAttribute('role','status');
  heading.append(identity,runtimeStatus);
  const scope=make('p',null,'helper v3-target-source-scope'),artifact=make('p',null,'helper v3-target-artifact');
  const mode=select([['project',tr('项目中的固件','Project firmware')],['import',tr('项目保留的导入固件','Saved import')],['build',tr('最近构建产物','Latest build')],['catalog',tr('固件库','Firmware library')],['remote',tr('远程地址','Remote URL')],['local',tr('本地文件','Local files')]]);
  const catalog=select([]),catalogField=field(tr('适用于此主控的固件','Firmware for this controller'),catalog);
  const catalogNote=make('p',null,'helper');catalogField.append(catalogNote);
  const remote=make('div'),kind=select([['merged',tr('BIN 镜像','BIN image')],['manifest',tr('固件清单','Firmware manifest')]]);
  const remoteBoot=select([['auto',tr('按镜像识别','Detect from image')],['rom',tr('完整 Flash','Full Flash')],['app-direct',tr('应用直启（需固件支持）','Direct app boot (firmware dependent)')]]);
  const url=input('url','https://…'),hash=input('text',tr('可选，64 位 SHA-256','Optional 64-character SHA-256'));
  url.maxLength=2048;hash.maxLength=64;remote.append(field(tr('格式','Format'),kind),field(tr('固件地址','Firmware URL'),url),field('SHA-256',hash),field(tr('远程镜像启动方式','Remote image boot mode'),remoteBoot));
  const local=make('div'),image=input('file'),folder=input('file');
  image.accept='.bin';folder.webkitdirectory=true;folder.multiple=true;
  const boot=select([['rom',tr('完整 Flash / 构建目录','Full Flash / build directory')],['app-direct',tr('应用直启（需固件支持）','Direct app boot (firmware dependent)')]]);
  const importNote=make('p',tr('文件按此主控保存。导入不会停止正在运行的其他实例。','Files belong to this controller. Importing preserves other running guests.'),'helper');
  local.append(field(tr('启动方式','Boot mode'),boot),field(tr('导入 BIN','Import BIN'),image),field(tr('导入构建目录','Import build directory'),folder),importNote);
  const sourceNote=make('p',null,'helper'),feedback=make('output',null,'v3-target-feedback');feedback.setAttribute('role','status');
  const load=button(tr('装载此主控','Load this controller'),loadSelected,'v3-button v3-primary');
  const cancel=button(tr('取消下载','Cancel download'),()=>pending?.abort());cancel.hidden=true;
  const edit=button(tr('编辑源码','Edit source'),async()=>{
    const path=firmwareEntry(project.controller.getTarget(selected()));
    if(!path)return;
    await workbench.setSpace('program');
    workbench.showResource('project',{reveal:false});
    await workbench.openProjectFile?.(path);
  });
  const build=button(tr('编译此主控','Build this controller'),onBuild);
  const actions=make('div',null,'v3-target-firmware-actions');actions.append(load,cancel,edit,build);
  const runtimeActions=make('div',null,'v3-target-runtime-actions');
  const start=button(tr('启动此主控','Start this controller'),()=>run('run_start'));
  const pause=button(tr('暂停此主控','Pause this controller'),()=>run('run_pause'));
  const restart=button(tr('重启此主控','Restart this controller'),()=>run('run_restart'));
  runtimeActions.append(start,pause,restart);
  const logs=make('details',null,'v3-target-serial'),logSummary=make('summary',tr('此主控的运行输出','Runtime output for this controller'));
  logs.open=true;
  const port=select([['uart0','UART0'],['uart1','UART1'],['usb','USB']]),serial=make('pre',null,'v3-target-serial-output');
  serial.tabIndex=0;serial.setAttribute('aria-label',tr('此主控的串口输出','Serial output for this controller'));logs.append(logSummary,field(tr('串口','Port'),port),serial);
  panel.append(heading,scope,artifact,field(tr('固件来源','Firmware source'),mode),catalogField,remote,local,sourceNote,actions,feedback,runtimeActions,logs);
  container.append(panel);
  let activeId=null,activeProject=null,pending=null,disposed=false,refreshing=false,generation=0,runContext;
  const drafts=new Map();
  function report(error){
    const cancelled=['FETCH_ABORTED','RECOVERY_CANCELLED'].includes(error.code)||error.name==='AbortError';
    feedback.textContent=cancelled?tr('已取消下载，当前运行实例保持不变。','Download cancelled; the running guest was preserved.'):
      error.code==='INCOMPLETE_IMAGE'?tr('请选择完整 Flash 镜像或导入整个构建目录。','Choose a merged flash image or the full build directory.'):error.message;
    feedback.dataset.error=String(!cancelled);if(!cancelled)onError(error);
  }
  function saveDraft(){if(activeId)drafts.set(activeId,{mode:mode.value,firmwareId:catalog.value,url:url.value,hash:hash.value,kind:kind.value,boot:boot.value,remoteBoot:remoteBoot.value});}
  function choices(){const target=project.controller.getTarget(selected());return firmwaresForProduct(getFirmwares(),getProduct(target.scene.productId));}
  function paintMode(){catalogField.hidden=mode.value!=='catalog';remote.hidden=mode.value!=='remote';local.hidden=mode.value!=='local';sourceNote.hidden=mode.value!=='project';saveDraft();}
  function sourceDescription(target){
    if(target.build.unavailableBuild&&target.build.selection?.type==='build')return target.build.imported
      ?tr('已选的构建文件缺失，请重新构建，或从上方选择「项目保留的导入固件」。','This build is missing. Rebuild or select Saved import.')
      :tr('已选的构建文件缺失，请重新构建或导入固件。','This build is missing. Rebuild or import firmware.');
    if(runContext)return runContext.selection+' · '+runContext.hint;
    if(target.build.selection?.type==='build')return tr('已选择此主控的构建产物；装载前会检查源码与产物是否一致。','This controller’s build is selected; source freshness is checked before loading.');
    if(target.build.selection?.type==='import')return tr('已选择此主控导入的本地固件。','This controller’s imported binary is selected.');
    if(target.scene.firmware)return tr('使用此主控项目中保存的远程固件。','Use the remote firmware saved for this controller.');
    return tr('尚未选择固件，可选择固件库、远程地址、导入文件或编译源码。','Choose a library entry, remote URL, local file, or build the source.');
  }
  function paintCatalog(){const entry=choices().find(item=>item.id===catalog.value);catalogNote.textContent=entry?.limitations?.[0]??entry?.description??'';saveDraft();}
  function paintSource(target){
    const selectedImport=target.build.imported,selectedBuild=target.build.lastBuild;
    artifact.textContent=runContext?.active||(selectedBuild?`${tr('构建','Build')} · ${selectedBuild.receipt?.target??target.scene.productId} · ${selectedBuild.sourceFingerprint?.slice(0,12)??'—'}`:
      selectedImport?`${tr('导入记录','Saved import')} · ${selectedImport.fingerprint?.slice(0,12)??'—'}`:tr('尚无本地构建产物','No local build artifact'));
    sourceNote.textContent=sourceDescription(target);
  }
  function refresh(){
    if(disposed)return;
    const current=project.controller.get(),id=selected(),multiple=project.listTargets().length>1;
    panel.hidden=!multiple;
    const legacy=container.querySelector('.firmware-section');if(legacy)legacy.hidden=multiple;
    if(!multiple)return;
    if(current.projectId!==activeProject){pending?.abort();drafts.clear();activeId=null;activeProject=current.projectId;serial.textContent='';}
    const changed=activeId!==id;
    if(changed){saveDraft();activeId=id;generation++;serial.textContent='';feedback.textContent='';}
    const target=project.controller.getTarget(id),entries=choices();
    identity.textContent=getProduct(target.scene.productId)?.name ?? target.scene.productId;
    scope.textContent=`${tr('源码目录','Source folder')}: ${target.firmware.root||'./'} · ${Object.keys(target.files).length} ${tr('个文件','files')}`;
    const selectedImport=target.build.imported,selectedBuild=target.build.lastBuild;
    mode.querySelector('[value="import"]').disabled=!selectedImport;
    mode.querySelector('[value="build"]').disabled=!selectedBuild;
    paintSource(target);
    const previous=changed?null:catalog.value;
    catalog.replaceChildren(...entries.map(item=>{const option=new win.Option(item.name,item.id);option.disabled=!item.source||['unavailable','unverified'].includes(item.status);return option;}));
    if(!entries.length)catalog.append(new win.Option(tr('此主控暂无可用固件','No firmware published for this controller'),''));
    const draft=drafts.get(id),sram=isSramOnlyBoard(getProduct(target.scene.productId)?.runtime?.board);
    boot.querySelector('[value="rom"]').disabled=sram;
    if(changed){
      const known=entries.find(item=>firmwareSourceMatches(item.source,target.scene.firmware));
      mode.value=draft?.mode??(known?'catalog':'project');catalog.value=draft?.firmwareId??known?.id??catalog.options[0]?.value??'';
      url.value=draft?.url??target.scene.firmware?.url??target.scene.firmware?.manifestUrl??'';hash.value=draft?.hash??target.scene.firmware?.sha256??'';
      kind.value=draft?.kind??(target.scene.firmware?.manifestUrl?'manifest':'merged');boot.value=draft?.boot??'rom';
      remoteBoot.value=draft?.remoteBoot??target.scene.firmware?.bootMode??'auto';
    } else if(previous)catalog.value=previous;
    if(sram)boot.value='app-direct';
    if(mode.selectedOptions[0]?.disabled)mode.value='project';
    build.disabled=firmware.attached()&&!firmware.supportsProduct(getProduct(target.scene.productId),{controllerId:id});
    build.textContent=firmware.attached()?tr('编译此主控','Build this controller'):tr('连接编译宿主','Connect compiler');
    build.title=build.disabled?tr('宿主缺少此主控的编译配置','Host lacks a profile for this controller'):'';
    edit.disabled=!Object.keys(target.files).length;
    paintMode();paintCatalog();void refreshRuntime();
  }
  async function refreshRuntime(){
    if(disposed||panel.hidden||refreshing)return;
    refreshing=true;const id=selected(),version=generation;
    try {
      const state=await runtimes.get(id).observe();if(disposed||version!==generation||id!==selected())return;
      const labels={configured:tr('未装载','Not loaded'),loading:tr('下载 / 装载中','Downloading / loading'),ready:tr('已装载','Loaded'),running:tr('运行中','Running'),paused:tr('已暂停','Paused'),error:tr('运行错误','Runtime error')};
      runtimeStatus.textContent=labels[state.status]??state.status;runtimeStatus.dataset.status=state.status;
      const digest=state.firmware?.artifacts?.find(item=>['app','flash'].includes(item.kind))?.sha256??state.firmware?.artifacts?.[0]?.sha256;
      runtimeStatus.title=digest?`SHA-256: ${digest}`:'';
      const text=state.serialByPort?.[port.value]??'';serial.textContent=text.slice(-32768)||tr('此实例尚无串口输出。','This guest has no serial output yet.');
      const loaded=['ready','running','paused'].includes(state.status);
      start.disabled=!!pending||!loaded||state.status==='running';pause.disabled=!!pending||state.status!=='running';restart.disabled=!!pending||!loaded;
    }catch(error){if(!disposed&&id===selected())runtimeStatus.textContent=error.message;}finally{refreshing=false;}
  }
  async function loadSelected(){
    if(pending)return;
    const id=selected(),target=project.controller.getTarget(id),source=mode.value;
    if(source==='local')throw new Error(tr('请先选择 BIN 文件或构建目录。','Select a BIN file or build directory first.'));
    const args={controllerId:id,source};
    if(source==='catalog'){if(!catalog.value||catalog.selectedOptions[0]?.disabled)throw new Error(tr('请选择可运行的固件。','Choose runnable firmware.'));args.firmwareId=catalog.value;}
    if(source==='remote')args.remoteSource={[kind.value==='manifest'?'manifestUrl':'url']:url.value.trim(),...(hash.value.trim()?{sha256:hash.value.trim()}:{}),...(kind.value==='merged'&&remoteBoot.value!=='auto'?{bootMode:remoteBoot.value}:{})};
    const controller=new AbortController();pending=controller;load.disabled=true;cancel.hidden=false;feedback.dataset.error='false';feedback.textContent=tr('正在准备下载与装载…','Preparing download and load…');
    for(const node of [mode,catalog,kind,url,hash,boot,remoteBoot,image,folder])node.disabled=true;
    try {
      await workbench.flushSource?.();
      await project.loadTargetFirmware(args,{signal:controller.signal,
        prepareSource:(value,options)=>prepareBurnerSource(value,options),
        recoverSource:async(error,value)=>{
          if(!firmwareRecoverySource(error,value))return false;
          const accepted=await recoverFirmwareDownload({error,source:value,firmware:choices().find(item=>item.id===args.firmwareId)});
          if(!accepted)throw Object.assign(new Error(tr('已取消下载恢复。','Download recovery cancelled.')),{code:'RECOVERY_CANCELLED'});
          return true;
        }});
      if(id===selected())feedback.textContent=tr(`已装载 ${target.name}；点击“启动此主控”执行。`,`Loaded ${target.name}; choose Start this controller to execute.`);
    }finally{if(pending===controller)pending=null;load.disabled=false;cancel.hidden=true;for(const node of [mode,catalog,kind,url,hash,boot,remoteBoot,image,folder])node.disabled=false;void refreshRuntime();}
  }
  async function importFiles(files){
    const accepted=[...files].filter(file=>/\.bin$/i.test(file.name)||file.name==='flasher_args.json');
    if(!accepted.length)return;
    const id=selected();
    if(accepted.length>1&&!accepted.some(file=>file.name==='flasher_args.json'))throw new Error(tr('多个镜像需要同时导入 flasher_args.json。','Import flasher_args.json with multiple images.'));
    const source=accepted.some(file=>file.name==='flasher_args.json')?{format:'build',files:accepted}:accepted.length===1?{file:accepted[0],bootMode:boot.value}:null;
    if(!source)throw new Error(tr('请选择一个 BIN，或包含烧录清单的构建目录。','Choose one BIN or a build directory with a flash manifest.'));
    const version=generation,target=project.controller.getTarget(id);
    await checkTargetImport(source,getProduct(target.scene.productId).runtime);
    if(disposed||version!==generation||id!==selected()||target.scene.productId!==project.controller.getTarget(id).scene.productId)return;
    await project.importTargetFirmware(id,source);
    if(id===selected()){mode.value='project';paintMode();feedback.dataset.error='false';feedback.textContent=tr('文件已保存到此主控；点击装载后生效。','Files saved for this controller. Load to apply them.');refresh();}
  }
  async function run(command){
    const id=selected(),target=project.controller.getTarget(id);
    if(command!=='run_pause'){
      const state=await runtimes.get(id).observe(),product=getProduct(target.scene.productId);
      const known=firmwaresForProduct(getFirmwares(),product).find(item=>firmwareSourceMatches(item.source,state.scene?.firmware));
      if(!await confirmFirmwareRun({product,firmware:known}))return;
    }
    await execute(command,{controllerId:id});void refreshRuntime();
  }
  mode.addEventListener('change',paintMode);catalog.addEventListener('change',paintCatalog);
  for(const node of [url,hash,kind,boot,remoteBoot])node.addEventListener('input',saveDraft);
  image.addEventListener('change',()=>{const files=[...image.files];image.value='';void importFiles(files).catch(report);});
  folder.addEventListener('change',()=>{const files=[...folder.files];folder.value='';void importFiles(files).catch(report);});
  port.addEventListener('change',()=>void refreshRuntime());
  const off=project.controller.subscribe(refresh);
  const interval=win.setInterval(()=>{if(!doc.hidden&&panel.getClientRects().length)void refreshRuntime();},1000);
  refresh();
  return {refresh,setRunContext(context,target){
    runContext=context;
    if(!panel.hidden&&!disposed)paintSource(target);
  },dispose(){disposed=true;generation++;pending?.abort();off();win.clearInterval(interval);panel.remove();style.remove();}};
}
