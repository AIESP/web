import {createStageViewport,bindStageFullscreen} from './viewport.js';
import {mountRunEvents} from './run-events.js';
import {mountDownloadIndicator} from './examples/download-indicator.js';
import {openWorkflowGuide} from './workflow-guide.js';
import {stackomaDemoId,workbenchEntry} from '../shared-startup.js';
import {editionEntry,mountEditionSwitch} from '../editions.js';
import {createViewHistory,viewUrl} from './navigation.js';
import {forkProjectDocument,projectError} from './project.js';
import {createProductPlantExampleSpec,isOriginalWheelBench} from './system/product-plant-example.js';
import {chooseProjectStarter} from './project-starter-dialog.js';
import {sourceBinding,sourceFolders,sourceMatchLabels,firmwareEntry,newSourcePath,defaultSourcePath,findProjectSource} from './firmware/source-navigation.js';
import {mountSourceActions} from './firmware/source-actions.js';
import {mountDockPanels,workbenchBand,WORKBENCH_SPACES} from './panels.js';
import {mountThemeSetting} from './theme.js';
import {createProjectConversation,acceptsAgentEvent} from './agent/project-conversation.js';
import {createTaskCheckpointStore,saveTaskPause} from './agent/task-checkpoints.js';
import {GUEST_SERIAL_PORTS} from './serial-commands.js';
import {recordSourceStep,recordFirmwareStep,reviewFirmware,needsBuild,claimsBuild,needsSerialCheck,claimsSerialCheck,missingSourceEdit,editOnly} from './agent/firmware-review.js';
import {partEvidence} from './agent/model-steps.js';
import {createPartReview} from './agent/part-review.js';
import {mountTaskRecovery,isTaskConflict} from './agent/recovery.js';
import {createDeviceImages,explicitViewMode} from './agent/visual-tools.js';
import {checkEvidence,recordCheck,reviewChecks} from './agent/check-review.js';
import {roadScenarioIds} from './examples/stackoma-v6/road-run-ids.js';
import {confirmedLap,lapEvidence,lapReadings,lapTitle} from './playground/lap-result.js';
import {mountCompatibility,requestFeedback} from './agent/request-feedback.js';
import {mountConnectionGuide} from './agent/connection-guide.js';
import {mountThinkingSetting} from './agent/thinking.js';
import {mountUsageSetting} from './agent/usage.js';
import {mountObjectActions,confirmObjectAction} from './object-actions.js';
import {tracePeripheral,peripheralRoute} from './system/peripheral-context.js';
import {planPeripheralRemoval} from './system/peripheral-removal.js';
import {planAccessoryRemoval} from './accessory-removal.js';
import {mountAccessoryPanels} from './accessory-panels.js';
import {wiringReview} from './accessory-wiring.js';
import {mountProjectConnectionDiagram} from './system/project-diagram.js';

const LABELS={program:'编程',build:'搭建',simulate:'仿真'};
const RESOURCE_LABELS={controller:['主控','Controller'],accessories:['配件','Accessories'],project:['文件','Files'],firmware:['固件','Firmware'],models:['模型','Models'],playground:['场地','Playground']};
const AGENT_TOOL_LABELS = {
  tool_search: ['查找工具', 'Searching tools'],
  workbench_device_view: ['切换设备视图', 'Switching the device view'],
  workbench_open_panel: ['打开面板', 'Opening a panel'],
  workbench_space: ['切换工作区', 'Switching workspace'],
  catalog_search: ['搜索产品目录', 'Searching the catalog'],
  actuator_presets: ['查找通用舵机与电机','Finding generic servos and motors'],
  controller_select: ['选择主控', 'Selecting the controller'],
  firmware_status: ['检查固件与编译条件','Check firmware and compiler'],
  model_context: ['读取模型列表','Read model list'],
  model_extrude: ['创建或修改草图拉伸件','Create or edit extrusion'],
  model_part_stl: ['下载单件 STL','Download part STL'],
  model_case_create: ['创建圆形外壳与挂耳','Create round case and lugs'],
  model_part_pattern: ['复制与排列部件','Copy and pattern parts'],
  model_save: ['保存参数化模型','Save parametric model'],
  model_part_set: ['保存部件','Save part'],
  model_part_read: ['读取模型与部件','Read model and parts'],
  model_mesh_inspect: ['查看导入的部件','Inspect imported parts'],
  model_mesh_edit: ['修改导入的模型','Edit imported model'],
  model_mesh_color: ['修改部件外观','Change part appearance'],
  firmware_build: ['编译固件', 'Building firmware'],
  firmware_load: ['装载固件', 'Loading firmware'],
  knowledge_read: ['查阅设备资料', 'Reading device references'],
  project_apply_files: ['更新源码', 'Updating source'],
  project_context: ['检查当前项目', 'Inspecting the project'],
  project_list_files: ['查看项目文件', 'Listing project files'],
  project_read_file: ['读取源码', 'Reading source'],
  project_replace_text: ['局部修改源码', 'Editing source'],
  project_write_file: ['写入源码', 'Writing source'],
  run_assert_serial: ['核对串口输出', 'Checking serial output'],
  run_read: ['读取运行状态与串口', 'Reading runtime state and serial output'],
  run_capture: ['截取固件屏幕', 'Capturing the firmware display'],
  workbench_capture: ['截取设备视图', 'Capturing the device view'],
  accessory_test: ['测试配件与设备','Test accessory or device'],
  accessory_test_targets: ['查找可测试的配件','Find testable accessories'],
  playground_presets: ['查看场地与环境组合', 'List playgrounds and conditions'],
  playground_course: ['查找场地测试项目', 'Look up course tests'],
  playground_view: ['调整旁观视角', 'Move observer'],
  playground_configure: ['设置场地', 'Configure playground'],
  playground_status: ['核对起点与读数', 'Check start and readings'],
  playground_reset_start: ['载具回到起点', 'Reset vehicle to start'],
  playground_trial_start: ['开始记录', 'Start recording'],
  playground_trial_finish: ['结束记录', 'Finish recording'],
  playground_trial_read: ['查看试验记录', 'Read trial results'],
  playground_capture: ['拍摄场景照片', 'Photographing the scene'],
  playground_lap_run: ['运行路线测试并验证停车', 'Driving the route and verifying the stop'],
  playground_lap_status: ['检查路线测试条件与结果', 'Check route readiness and results'],
  playground_lap_stop: ['中止路线测试并停车', 'Stopping the driving test'],
  run_start: ['启动仿真', 'Starting simulation'],
  skill_read: ['读取工作台操作说明', 'Reading workbench instructions'],
};
const AGENT_ERRORS = {
  TURN_BUDGET: ['已用完本次任务的模型轮次。最后一轮只汇报结果，未执行新的工具调用。请查看已完成的步骤，再单独提交剩余任务。','The task reached its model turn limit. No new tools ran in the final reporting turn. Check completed steps and submit the remaining work separately.'],
  UNKNOWN_TOOL_CALL: ['模型请求了工作台未提供的工具。请指定要操作的对象和目标。','The model requested an unavailable tool. Specify the object and the intended action.'],
  MODEL_TOOL_FORMAT: ['模型把工具请求当成了普通文字。本轮没有执行工具。请核对上方记录，再重试或更换支持工具调用的模型。','The model returned a tool request as plain text. No tools ran for this reply. Review earlier steps, then retry or switch to a model with tool calling.'],
  INVALID_TOOL_CALL: ['模型返回的工具参数格式有误，本轮未执行。此前完成的操作可在日志中查看。','The tool arguments were malformed. No tools ran for this reply. See the log for earlier actions.'],
  INVALID_TOOL_NAME: ['模型返回的工具名称无效。','The model returned an invalid tool name.'],
  DUPLICATE_TOOL_CALL_ID: ['模型返回了重复的调用编号，这批操作未执行。','The model repeated a tool call ID. This batch did not run.'],
  TOO_MANY_TOOL_CALLS: ['模型单次请求了超过 16 个工具调用，这批操作未执行。','The model requested more than 16 tools in one reply. This batch did not run.'],
  EMPTY_MODEL_RESPONSE: ['模型没有返回正文或工具调用。请检查模型配置和输出上限。','The model returned no answer or tool call. Check the model and output limit.'],
  INVALID_MODEL_RESPONSE: ['模型回复格式与所选协议不符。请检查模型服务设置。','The response does not match the selected protocol. Check model settings.'],
  INVALID_MODEL_JSON: ['模型服务返回了无效的 JSON。请检查接口地址和协议。','The model returned invalid JSON. Check the endpoint and protocol.'],
  INVALID_MODEL_STREAM: ['模型返回了无法解析的流式数据。请检查模型协议。','The response stream was malformed. Check the selected model protocol.'],
  INCOMPLETE_MODEL_STREAM: ['模型回复提前中断。本轮未执行工具。','The model stream ended early. No tools ran for this reply.'],
  MODEL_RESPONSE_TOO_LARGE: ['单次模型回复超过 2 MiB。请分段处理。','This model response exceeded 2 MiB. Split the task into smaller steps.'],
  MODEL_TURN_REJECTED: ['模型回复无法推进任务。请检查最近一次工具调用。','The model reply could not advance the task. Check the last tool call.'],
  AGENT_RUN_ERROR: ['智能体处理模型回复时出错。请查看已执行的工具，再重试剩余步骤。','The agent could not process the model response. Check completed tools before retrying.'],
  AGENT_RUN_STATE: ['智能体的任务状态异常。请检查已有结果后重新发起任务。','The agent reached an invalid state. Review existing results before starting a new task.'],
  REPEATED_START_FAILURE: ['设备连续启动失败，已停止重试。请检查是否已装载目标固件和串口日志。','Stopped repeated start attempts. Check the loaded firmware and serial log.'],
  REPEATED_CAPTURE_FAILURE: ['已停止重复的截图请求。请先检查目标画面。','Stopped repeated capture attempts. Check the target view first.'],
  CONTEXT_BUDGET: ['本轮请求的资料超出工作台上限。请核对已完成的操作，再分段读取剩余文件或日志。', 'This request exceeded the workbench context limit. Check completed steps, then read the remaining files or logs in smaller sections.'],
  MODEL_FIRST_RESPONSE_TIMEOUT: ['模型服务超时，尚未收到回复。', 'The model service timed out before responding.'],
  MODEL_IDLE_TIMEOUT: ['模型响应中断，等待后续数据超时。', 'The model stream timed out while waiting for more data.'],
  MODEL_OVERLOADED: ['模型服务负载过高，请稍后再试。', 'The model service is overloaded. Try again shortly.'],
  MODEL_STREAM_INTERRUPTED: ['模型连接在回复过程中断开。', 'The model disconnected during its response.'],
  MODEL_STREAM_ERROR: ['模型服务返回了流式错误。', 'The model service reported a streaming error.'],
  MODEL_AUTH: ['模型服务拒绝了认证，请检查配对或 API Key。', 'The model service rejected authentication. Check the pairing or API key.'],
  MODEL_OUTPUT_TRUNCATED: ['本轮模型回复被截断，本轮工具未执行。请先核对已完成的步骤，再分段提交剩余任务。', 'The reply reached its output limit. No tools ran for this reply. Check completed steps and split up the remaining work.'],
  MODEL_CONTEXT_LIMIT: ['模型服务的上下文已满。请缩小所需文件范围，或减少单次处理的截图。','The service reached its context limit. Use fewer files or screenshots in one task.'],
  MODEL_REFUSED: ['模型没有接受本次请求。未执行这一轮的工具调用。','The model declined this request. No tools ran for this reply.'],
  MODEL_RATE_LIMIT: ['模型服务正忙，请稍后再试。', 'The model service is busy. Try again shortly.'],
  STALE_CONTEXT: ['项目已变化，任务已中断。请核对已执行的步骤。','Project changed. Review the steps already taken.'],
  STALE_TARGET_CONTEXT: ['主控或固件已变化，任务已中断。','Controller or firmware changed. Task interrupted.'],
  SOURCE_DRAFT: ['检测到未保存的源码，已停止任务并保留草稿。','Unsaved source detected. Task stopped and draft kept.'],
  FILE_CONFLICT: ['文件已变化，已停止写入。','File changed. Write stopped.'],
  TOKEN_BUDGET: ['这条任务使用了固定的累计用量上限，已停止。请核对日志中的已完成操作，再发起剩余任务。', 'This task had a hard cumulative token limit and stopped. Check the log before requesting the remaining steps.'],
};
const CAPTURE_ERRORS={
  NO_PLAYGROUND:['尚未选择场地。拍摄场景前请先选择场地。设备截图可以直接在「设备」中进行。','Select a playground before taking a scene photo. Device screenshots work in Device without a playground.'],
  INVALID_CAMERA:['找不到该机位。请在场地中检查相机列表。','Camera not found. Check the camera list in Playground.'],
  SENSOR_MOUNT_UNAVAILABLE:['请打开仿真中的「场景」或检查相机安装位置。','Open Scene in Simulation or check the camera mount.'],
  NO_FRAME:['当前主控还没有输出屏幕画面。请先运行有屏幕输出的固件。','This controller has not rendered a frame. Run firmware that draws to the display first.'],
  DEVICE_VIEW_UNAVAILABLE:['请打开「设备」或「模型」的 3D 视图，等模型加载后再截图。','Open a 3D device or model view and wait for the model to load.'],
  MODEL_DOWNLOADING:['整机模型正在下载。可先编辑源码和部件外观，模型就绪后再执行此操作。','The assembly is downloading. Edit code and part materials now, then retry when ready.'],
  MODEL_DOWNLOAD_FAILED:['请在右上角重新下载整机模型，再执行此操作。','Retry the model download in the header before this operation.'],
  CAPTURE_UNAVAILABLE:['无法截取该画面。请检查主控的屏幕支持和当前视图。','Could not capture the image. Check the display and view.'],
  CAMERA_UNAVAILABLE:['相机尚未就绪，请检查场景是否已经加载。','The camera is not ready. Check whether the scene has loaded.'],
};
const ICONS={viewportSave:'M12 3v12m-4-4 4 4 4-4M4 15v5h16v-5',split:'M3 4h18v16H3z M12 4v16',maximize:'M3 9V4h6m6 0h6v5m0 6v5h-6m-6 0H3v-5',reset:'M4 10a8 8 0 1 1 2 7.3M4 4v6h6',search:'M19 19l-4-4 M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0',file:'M6 3h8l4 4v14H6z M14 3v5h4 M9 12h6 M9 16h4',project:'M4 5h6l2 2h8v12H4z',controller:'M7 7h10v10H7z M4 9h3m-3 6h3m10-6h3m-3 6h3M9 4v3m6-3v3M9 17v3m6-3v3',accessories:'m12 3 8 5v9l-8 5-8-5V8z M4 8l8 5 8-5M12 13v9',models:'m12 3 9 5-9 5-9-5z M3 12l9 5 9-5M3 16l9 5 9-5',playground:'M3 18h18M4 15l5-7 4 5 3-8 5 10',firmware:'m8 6-6 6 6 6m8-12 6 6-6 6m-3-15-2 18',ai:'M8 8h8l3 3v7H5v-7zM12 3v5M8 13h1m6 0h1M9 17h6',menu:'M4 6h16M4 12h16M4 18h16',close:'m6 6 12 12M18 6 6 18',settings:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M9 3h6l1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1z',save:'M5 3h12l4 4v14H3V3z M7 3v6h10V3M7 21v-8h10v8',plus:'M12 4v16M4 12h16',help:'M9 8a3 3 0 0 1 6 1c0 2-3 2-3 5m0 3v1 M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20'};
const text=(tag,cls,value)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(value!==undefined)node.textContent=value;return node;};
function icon(name){const node=document.createElementNS('http://www.w3.org/2000/svg','svg');node.setAttribute('viewBox','0 0 24 24');node.setAttribute('fill','none');node.setAttribute('stroke','currentColor');node.setAttribute('stroke-width','1.7');node.setAttribute('stroke-linecap','round');node.setAttribute('stroke-linejoin','round');node.setAttribute('aria-hidden','true');const path=document.createElementNS(node.namespaceURI,'path');path.setAttribute('d',ICONS[name]||ICONS.project);node.append(path);return node;}
function button(label,cls='v3-button',symbol){const node=text('button',cls);node.type='button';if(symbol)node.append(icon(symbol));if(label)node.append(text('span','',label));return node;}
function labelledInput(label,{type='text',placeholder='',value=''}={}){const root=text('label','v3-field'),caption=text('span','',label),input=text('input');input.type=type;input.placeholder=placeholder;input.value=value;root.append(caption,input);return {root,input};}
const bounded=(value,max=4000)=>String(value??'').slice(0,max);
export function formatSimulationTime(seconds){if(!Number.isFinite(seconds)||seconds<0)return '00:00.000';const ms=Math.floor(seconds*1000);return `${String(Math.floor(ms/60000)).padStart(2,'0')}:${String(Math.floor(ms/1000)%60).padStart(2,'0')}.${String(ms%1000).padStart(3,'0')}`;}
export {telemetryValues} from './signals.js';

export async function mountV3Workbench({api,sceneView,networkMount,getScene,getCatalog,actions={},services={},onError=console.error}={}){
  if(document.body.dataset.mode==='embed')return null;
  if(document.body.dataset.workbenchVersion==='3')return globalThis.aiespWorkbench||null;
  const win=document.defaultView,originalHeader=document.querySelector('.topbar'),main=document.querySelector('.workbench'),workspace=main?.querySelector('.workspace'),configuration=main?.querySelector('.configuration'),inspector=main?.querySelector('.inspector');
  if(!api||!main||!workspace||!configuration||!inspector)throw new Error('The existing workbench must be initialized before mounting version 3.');
  const existingApi=api,stage=document.getElementById('device-stage'),sceneMount=document.getElementById('scene-mount');
  const originalNodes={stage,sceneMount,console:workspace.querySelector('.console-panel'),connections:document.getElementById('connection-workbench-mount')};
  const aiLanguage = document.documentElement.lang.toLowerCase().startsWith('en') ? 1 : 0;
  const aiText = (zh,en) => aiLanguage ? en : zh;
  let disposed=false,space='build',band=workbenchBand(document.documentElement.clientWidth),resource='controller',overlay=null,aiPinned=true,resourcePinned=true,latestState=await api.observe(),serviceSet=services,projectStop,workspaceStop,agentSession,agentBusy=false,agentOutput,selectedFile=null,fileBaseline=null,dirtyFile=false,activeAiTab='chat',saveTimer=0,saving=false,savedRevision=null,projectStatus=aiText('项目服务未连接',"Project service unavailable"),lastContext=null,advancedEditor,editorLoading,advancedFile=null,advancedContent=null,syncingWorkspace=false;
  const sizes={left:248,right:336};
  const resourceForSpace={program:'project',build:'controller',simulate:'playground'};
  const pinnedResources=()=>band==='desktop'||band==='compact';
  let buildDiagnostics=[];
  const cleanups=[],resourceViews={},fileButtons=new Map();
  const responseText=new Map();
  const responseElements=new Map();
  let activeResponseId=null;
  let agentClock,agentStartedAt=0;
  let markdownRenderer,markdownLoad,markdownFrame,markdownReply;
  let projectSavePromise,navigation;
  let agentOperation,resumeRecord,closeRecovery,checkpointRead=0;
  const demo=services.project?.demo,modelDownload=services.project?.modelDownload;
  const checkpointStore=createTaskCheckpointStore({getContext:currentContext,maxBytes:2*1024*1024,...(demo?{indexedDB:null}:{})});
  const taskTime=new Intl.DateTimeFormat(aiLanguage?'en-GB':'zh-CN',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
  let connectionStorePromise,projectDiagram,serviceEventsStop,pendingSourceRecovery,agentDiscovery,agentTiming;
  const report=error=>{onError(error);announce(error?.message||String(error),true);};
  const header=text('header','v3-header');header.id='v3-header';
  const home=text('div','edition-home'),brand=text('span','v3-brand');
  brand.append(text('span','v3-brand-mark'),text('strong','','AIESP'));
  home.append(brand);
  const basicLink=mountEditionSwitch(home,'pro');
  if(demo||!services.project?.store?.info?.().persistent){
    basicLink.target='_blank';basicLink.rel='noopener';
    basicLink.title=aiText('在新标签页打开 Basic，保留本页的临时项目','Open Basic in a new tab and keep the temporary project here');
    basicLink.setAttribute('aria-label',basicLink.title);
  }
  basicLink.addEventListener('click',switchToBasic);
  const pulse=document.getElementById('v3-pulse')?.cloneNode(true);
  if(pulse){pulse.removeAttribute('id');brand.firstChild.append(pulse);}
  const projectArea=text('div','v3-project-area'),projectButton=button(aiText('未命名项目',"Untitled project"),'v3-project-button','project'),saveState=text('span','v3-save-state',aiText('场景自动保存',"Scene autosave"));projectButton.id='v3-project-menu-button';projectButton.setAttribute('aria-haspopup','menu');projectButton.setAttribute('aria-expanded','false');
  const projectMenu=text('div','v3-menu');projectMenu.id='v3-project-menu';projectMenu.hidden=true;projectMenu.setAttribute('role','menu');projectButton.setAttribute('aria-controls',projectMenu.id);projectArea.append(projectButton,saveState,projectMenu);
  const spaces=text('nav','v3-spaces');spaces.setAttribute('aria-label',aiText('工作空间','Workspaces'));
  for(const id of WORKBENCH_SPACES){const tab=button(aiText(LABELS[id],{program:'Code',build:'Build',simulate:'Simulate'}[id]),'v3-space-button');tab.dataset.workspace=id;tab.setAttribute('aria-pressed',String(id===space));tab.addEventListener('click',()=>void setSpace(id));spaces.append(tab);}
  const runtimeControls=text('div','v3-runtime-controls');runtimeControls.setAttribute('aria-label',aiText('项目运行控制',"Project runtime controls"));
  const start=document.getElementById('start-runtime'),pause=document.getElementById('pause-runtime'),restart=document.getElementById('reset-runtime'),clock=text('output','v3-clock',formatSimulationTime(latestState.stats?.time));clock.id='v3-simulation-time';clock.setAttribute('aria-label',aiText('仿真时间',"Simulation time"));runtimeControls.append(start,pause,restart,clock);
  const globalActions=text('div','v3-global-actions'),share=document.getElementById('share-scene'),help=button(aiText('帮助说明',"Help"),'v3-icon-button','help'),settings=button(aiText('设置','Settings'),'v3-icon-button','settings'),more=button(aiText('更多',"More"),'v3-icon-button v3-more','menu');help.setAttribute('aria-label',aiText('帮助与说明',"Help and documentation"));settings.setAttribute('aria-label',aiText('设置','Settings'));settings.title=aiText('设置','Settings');more.setAttribute('aria-label',aiText('更多操作与链接','More actions and links'));more.setAttribute('aria-expanded','false');
  const headerLinks=[...originalHeader.querySelectorAll('.header-secondary > .header-repositories,.header-secondary > .header-skills')];
  if(share?.firstChild?.nodeType===3)share.firstChild.nodeValue=aiText('分享 ','Share ');
  for(const [node,label]of [[pause,aiText('暂停仿真','Pause simulation')],[restart,aiText('重启仿真','Restart simulation')]]){node.setAttribute('aria-label',label);node.title=label;}
  const moreMenu=text('div','v3-menu v3-more-menu');moreMenu.id='v3-more-menu';moreMenu.hidden=true;moreMenu.setAttribute('role','menu');more.setAttribute('aria-controls',moreMenu.id);globalActions.append(share,help,settings,more,moreMenu);
  const headerLeft=text('div','v3-header-left'),headerCenter=text('div','v3-header-center'),headerRight=text('div','v3-header-right');headerLeft.append(home,projectArea);headerCenter.append(spaces);headerRight.append(runtimeControls,globalActions);header.append(headerLeft,headerCenter,headerRight);
  const rail=text('nav','v3-activity-rail');rail.setAttribute('aria-label',aiText('项目与资源',"Project and resources"));
  const sidebar=text('aside','v3-resources');sidebar.id='v3-resources';sidebar.setAttribute('aria-label',aiText('项目资源',"Project resources"));
  const sidebarHeading=text('div','v3-sidebar-heading'),sidebarTitle=text('h2','',aiText('主控',"Controller")),closeResource=button('','v3-icon-button','close');closeResource.setAttribute('aria-label',aiText('关闭资源栏',"Close resources"));closeResource.addEventListener('click',()=>{if(pinnedResources()){resourcePinned=false;paintLayout();persistLayout();}else setOverlay(null);});sidebarHeading.append(sidebarTitle,closeResource);sidebar.append(sidebarHeading);
  for(const [id,translation]of Object.entries(RESOURCE_LABELS)){const label=translation[aiLanguage],entry=button(label,'v3-activity',id);entry.dataset.resource=id;entry.setAttribute('aria-label',label);entry.addEventListener('click',()=>showResource(id));rail.append(entry);const view=text('section','v3-resource-view');view.dataset.resourceView=id;view.hidden=id!==resource;resourceViews[id]=view;sidebar.append(view);}
  const resourceSwitch=text('select','v3-resource-switch');
  resourceSwitch.setAttribute('aria-label',aiText('资源分类','Resource category'));
  resourceSwitch.hidden=band!=='mobile';
  sidebarTitle.hidden=band==='mobile';
  for(const [id,translation] of Object.entries(RESOURCE_LABELS)){
    resourceSwitch.append(new Option(translation[aiLanguage],id));
  }
  resourceSwitch.addEventListener('change',()=>showResource(resourceSwitch.value));
  sidebarHeading.insertBefore(resourceSwitch,closeResource);
  const collapse=button('','v3-activity v3-collapse','menu');collapse.setAttribute('aria-label',aiText('展开或收起资源栏',"Toggle resources"));collapse.addEventListener('click',()=>{if(pinnedResources()){resourcePinned=!resourcePinned;paintLayout();}else setOverlay(overlay==='resources'?null:'resources');});rail.append(collapse);
  let sourceTreeProject;
  const fileToolbar=text('div','v3-file-toolbar'),projectSummary=text('div','v3-file-summary');
  const newFile=button(aiText('新建文件','New file'),'v3-button v3-quiet v3-new-file','plus');
  newFile.title=aiText('新建文件','New file');
  newFile.setAttribute('aria-label',newFile.title);
  newFile.addEventListener('click',()=>void createSourceFile());
  fileToolbar.append(projectSummary,newFile);
  const searchBox=text('div','v3-source-search-box'),fileSearch=text('input','v3-source-search');
  const matches=text('div','v3-source-matches'),fileTree=text('div','v3-file-tree');
  searchBox.append(icon('search'),fileSearch);
  fileSearch.type='search';fileSearch.maxLength=120;
  fileSearch.placeholder=aiText('搜索文件名或源码','Search files and source');
  fileSearch.setAttribute('aria-label',fileSearch.placeholder);
  fileSearch.addEventListener('input',renderSourceMatches);
  fileSearch.addEventListener('keydown',event=>{
    // Enter and Escape belong to the input method while choosing or rejecting a candidate.
    if(event.isComposing||event.keyCode===229){event.stopPropagation();return;}
    if(event.key==='Escape'&&fileSearch.value){
      event.preventDefault(); // Clear the search before dismissing the resource drawer.
      fileSearch.value='';renderSourceMatches();
    }else if(event.key==='Enter')matches.querySelector('button')?.click();
  });
  const sourceActions=mountSourceActions({document,tr:aiText,project:projectService,isBusy:()=>!!agentBusy,report,notify:announce,
    editorState:path=>selectedFile===path?{dirty:dirtyFile,baseline:fileBaseline,content:advancedEditor?.getValue?.()??editor.value}:null,
    onDelete(path){
      if(selectedFile===path){dirtyFile=false;clearEditorFile();renderSourceMatches();}
      controller.refreshBuild?.();
      scheduleSave();
    },
    async onRestore(path){
      scheduleSave();
      const service=projectService(),id=service.getControllerContext?.()?.id??'primary';
      if(!selectedFile&&sourceBinding(service.controller.get(),path,id).owners.includes(id))await openFile(path,{reveal:false});
      controller.refreshBuild?.();
      if(!fileTree.hidden){
        const entry=fileButtons.get(path),folder=entry?.closest('details');
        if(folder)folder.open=true;
        entry?.focus();
      }else fileSearch.focus();
      announce(aiText('已恢复 ','Restored ')+path);
    }});
  cleanups.push(()=>sourceActions.dispose());
  resourceViews.project.append(fileToolbar,searchBox,sourceActions.recovery,matches,fileTree);
  const controllerSection=configuration.querySelector(':scope > .panel-section:not(.firmware-section):not(.keyboard-section)');if(controllerSection)resourceViews.controller.append(controllerSection);const keys=configuration.querySelector('.keyboard-section');if(keys)resourceViews.controller.append(keys);
  const deviceSearch=document.getElementById('search-devices');
  if(deviceSearch){const searchRow=text('div','v3-controller-search');deviceSearch.classList.add('v3-device-search');deviceSearch.append(text('span','',aiText('搜索所有设备','Search devices')));searchRow.append(deviceSearch);resourceViews.controller.prepend(searchRow);}
  const firmwareSection=configuration.querySelector('.firmware-section');
  if(firmwareSection){
    firmwareSection.querySelector(':scope > .section-label')?.remove();
    resourceViews.firmware.append(firmwareSection);
  }
  const detailSections=[...inspector.querySelectorAll(':scope > details.connection-tools')];
  const draftNotice=text('div','v3-wiring-notice'),reviewDraft=button(aiText('查看接线','View wiring')),applyDraft=button(aiText('应用接线','Apply wiring'),'v3-button v3-primary');
  draftNotice.hidden=true;
  const draftStatus=text('span','',aiText('接线待应用，运行配置未变。','Wiring pending. The runtime is unchanged.'));
  draftStatus.setAttribute('role','status');
  draftNotice.append(draftStatus,reviewDraft,applyDraft);
  const objectSection=text('section','v3-accessory-objects'),objectList=text('div','v3-project-objects');
  const objectHeading=text('div','v3-accessory-heading'),objectTitle=text('h3','',aiText('项目配件','Project accessories'));
  const objectActions=text('div','v3-accessory-actions'),objectCount=text('span','v3-object-count','0');
  objectCount.title=aiText('当前项目中所有主控的配件及系统外设','Accessories and system peripherals on all controllers');
  objectCount.id='v3-project-accessory-count';
  objectActions.append(objectCount);
  objectTitle.id='v3-accessory-objects-title';
  objectSection.setAttribute('aria-labelledby',objectTitle.id);
  objectHeading.append(objectTitle,objectActions);
  objectSection.append(objectHeading,objectList);
  let objectMenus=[],objectStamp='';
  cleanups.push(()=>{for(const menu of objectMenus)menu.dispose();});
  for(const details of detailSections){
    if(details.querySelector('#open-diy,#copy-embed')){
      details.querySelector(':scope > .panel-section > .section-label > h2')?.remove();
    }
    if(details.querySelector('#accessory-select')){
      const library=details.querySelector(':scope > .panel-section');
      const heading=text('div','v3-accessory-heading');
      library.classList.add('v3-accessory-library');
      library.setAttribute('aria-label',aiText('可添加的配件','Available accessories'));
      const search=library.querySelector('#search-accessories');
      search.classList.add('v3-accessory-search');
      search.append(text('span','',aiText('搜索所有配件','Search accessories')));
      heading.append(search);
      const badge=library.querySelector('#accessory-count'),clear=library.querySelector('#clear-accessories');
      badge.title=aiText('端口草稿中的配件','Accessories in port draft');
      clear.textContent=aiText('清空草稿','Clear draft');
      const draftActions=text('div','v3-accessory-actions v3-draft-actions');
      draftActions.append(text('span','',aiText('端口草稿','Port draft')),badge,clear);
      library.append(draftActions,draftNotice);
      const draftOwner=text('div','helper v3-draft-owner');
      library.prepend(draftOwner);
      const add=library.querySelector('#add-accessory'),notice=library.querySelector('#accessory-filter-note');
      add.textContent=aiText('添加','Add');
      add.parentElement.after(notice);
      const planner=library.querySelector('a[href="./accessory-planner.html"]');
      if(planner){
        planner.textContent=aiText('配件兼容与接线规划 ↗','Compatibility and wiring ↗');
        notice.after(planner.parentElement);
      }
      library.querySelector(':scope > .section-label')?.replaceWith(heading);
      resourceViews.accessories.append(library);
      details.remove();
    }else if(details.querySelector('#open-diy')){
      resourceViews.accessories.append(details);
    }
  }
  resourceViews.accessories.append(objectSection);
  // A disclosure already names its contents. Keep descriptions and action labels,
  // but remove the same heading inherited from the older standalone sections.
  for(const details of document.querySelectorAll('details.connection-tools')){
    const summary=details.querySelector(':scope > summary');
    const heading=details.querySelector(':scope > .panel-section > .section-label > :is(h2,h3)');
    if(summary&&heading&&summary.textContent.trim()===heading.textContent.trim())heading.remove();
  }
  const modelInfo=text('details','v3-model-info v3-model-appearance'),modelName=text('summary','',aiText('外观与贴纸','Appearance and stickers')),modelNote=text('p','helper',aiText('设备外壳和贴纸可从设备视图的“外壳”入口编辑。',"Edit device shells and stickers through Shell in the device view.")),modelAppearance=button(aiText('编辑外壳与贴纸',"Edit shell and stickers"),'v3-button');modelAppearance.addEventListener('click',()=>{void dockPanels.open('device');const details=document.getElementById('shell-settings');if(details)details.open=true;setOverlay(null);});modelInfo.append(modelName,modelNote,modelAppearance);
  const stageContent=text('div','v3-device-panel'),sceneContent=text('div','v3-device-panel v3-scene-panel'),modelsContent=text('div','v3-device-panel v3-models-panel');
  const stageToolbar=workspace.querySelector('.workspace-toolbar'),viewer=workspace.querySelector('.viewer-area')||stage,transport=workspace.querySelector('.transport');
  const stageActions=text('div','v3-stage-actions'),sceneActions=text('div','v3-scene-actions');
  const stageListeners=new Set();
  let activeStage='device';
  const deviceImages=createDeviceImages({document,sceneView,stage:()=>activeStage});
  const getImage=id=>deviceImages.image(id)??controller.playground?.image(id);
  cleanups.push(deviceImages.clear);
  const sceneEmpty=text('section','v3-scene-empty');
  sceneEmpty.append(text('strong','',aiText('为项目选择一个仿真场地','Choose a simulation playground')),
    text('p','helper',aiText('地面、空中与水下场地各有测试区域、环境条件，以及可自行安装的摄像头和雷达。','Land, air and underwater playgrounds provide test areas, environmental controls, and custom camera and lidar placements.')));
  const choosePlayground=button(aiText('选择场地','Choose playground'),'v3-button v3-primary');choosePlayground.addEventListener('click',()=>showResource('playground'));sceneEmpty.append(choosePlayground);sceneContent.append(sceneEmpty);
  const stageHosts={device:stageContent,scene:sceneContent,models:modelsContent};
  const viewport=createStageViewport({hosts:stageHosts,viewer,toolbar:stageToolbar,transport,stageActions,sceneActions,
    sceneView,button,text,tr:aiText,report,openParts:()=>showResource('models')});
  viewport.attach(activeStage);
  for(const [id,element] of Object.entries(stageHosts)){
    const focus=button(aiText('在这里显示 3D 视图','Show 3D view here'),'v3-button v3-stage-focus');
    focus.addEventListener('click',()=>{dockPanels.open(id);showStage(id);});
    element.append(focus);
  }
  function reconcileStage(focused,visible){
    navigation?.changed();
    const ids=visible.filter(id=>Object.hasOwn(stageHosts,id));
    const next=ids.includes(focused)?focused:ids.includes(activeStage)?activeStage:ids[0];
    if(next)showStage(next);
  }
  function showStage(id){
    if(!['device','scene','models'].includes(id)||id===activeStage)return;
    sceneView.releaseInputs();
    activeStage=id;
    viewport.attach(id);
    for(const listener of stageListeners)listener(id);
    sceneView.setEditorStage?.(id,getScene()?.view?.deviceView);
    sceneView.resize();
  }
  const properties=text('div','v3-properties-panel'),accessoryList=document.getElementById('accessory-list');
  const accessoryPanels=accessoryList&&mountAccessoryPanels({list:accessoryList,properties,text,button,tr:aiText,
    openProperties:()=>{dockPanels.open('properties');setOverlay(null);properties.scrollTop=0;},
    openAccessories:()=>showResource('accessories'),openWiring,inspect:selection=>void inspectObject(selection).catch(report)});
  const extras=text('div','v3-environment-panel'),viewerChrome=workspace.querySelector(':scope > .viewer-chrome-toggle'),workspaceDialogs=[...workspace.querySelectorAll(':scope > dialog')];extras.append(text('p','helper',aiText('仅显示当前设备已实现的输入与环境能力。',"Only inputs and environment capabilities implemented for this device are shown.")));
  for(const child of [...workspace.children])if(![stageContent,stageToolbar,viewer,transport,originalNodes.console,viewerChrome,networkMount].includes(child)&&child.id!=='connection-workbench-mount'&&child.tagName!=='DIALOG')extras.append(child);
  for(const details of detailSections)if(details.parentElement===inspector)extras.append(details);extras.append(modelInfo);
  const validation=document.getElementById('validation-notes');if(validation)extras.append(validation);
  const trialMount=text('section','v3-trials-panel');
  const sensors=text('div','v3-sensors-panel');
  const timeline=text('div','v3-timeline-panel'),timelineList=text('ol','v3-event-list');
  timeline.append(text('p','helper',aiText(
    '项目主控每次装载或重启记为一批，暂停后继续仍属同一批。时间取自最近的仿真采样，页面通知与固件日志分开记录。当前不提供任意时刻的 MCU 现场倒带。',
    'Each load or reset of the primary controller starts a new run. Resume keeps it. Times use the last simulation sample. Page notices and firmware logs are distinct. Rewinding the MCU to arbitrary points is unavailable.')),timelineList);
  const journal=mountRunEvents({list:timelineList,consoleView:actions.consoleView,tr:aiText,text,formatTime:formatSimulationTime,
    openSerial:(port,batch)=>controller.inspectRunSerial?.(port,batch)});
  const code=text('section','v3-code-panel'),codeToolbar=text('div','v3-code-toolbar'),fileName=text('strong','',aiText('未打开源文件',"No source file open")),saveCode=button(aiText('保存源码',"Save source"),'v3-button','save'),sourceStatus=text('span','v3-muted',aiText('从文件中选择源码','Open source in Files')),editor=text('textarea','v3-source-editor'),editorMount=text('div','v3-editor-host');editorMount.id='v3-code-editor-mount';editor.spellcheck=false;editor.setAttribute('aria-label',aiText('固件源码',"Firmware source"));editor.placeholder=aiText('在左侧「文件」中创建或打开源文件。',"Create or open a source file in Files.");editor.disabled=true;editor.maxLength=1024*1024;editor.addEventListener('input',()=>{const changed=!dirtyFile;dirtyFile=true;if(changed)controller.refreshBuild?.();sourceStatus.textContent=aiText('源码尚未保存',"Unsaved source");scheduleSave();});editor.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s'){event.preventDefault();void saveSource();}});saveCode.addEventListener('click',()=>void saveSource());
  const showBuild=button(aiText('构建输出','Build output'),'v3-button v3-quiet');
  showBuild.addEventListener('click',()=>{dockPanels.open('build-output');setOverlay(null);});
  codeToolbar.append(fileName,sourceStatus,saveCode,showBuild);editorMount.append(editor);code.append(codeToolbar,editorMount);
  const buildOutput=text('div','v3-build-output'),buildLog=text('pre','',aiText('编译环境未连接。源码编辑与导入已有固件仍可使用。',"Compiler not connected. You can still edit source and import existing firmware."));buildLog.id='v3-build-log';buildLog.setAttribute('aria-label',aiText('真实构建输出',"Compiler output"));buildOutput.append(buildLog);
  const testsPanel=text('section','v3-tests-panel'),testText=labelledInput(aiText('期望当前 UART0 包含',"Expected text in current UART0 output"),{placeholder:aiText('输入固件实际输出中的文字',"Enter text from the firmware output")}),testRun=button(aiText('检查运行输出',"Check runtime output"),'v3-button'),testResult=text('pre','v3-test-result',aiText('尚未执行断言。',"No assertion has run."));testRun.addEventListener('click',async()=>{if(!testText.input.value.trim())return;testRun.disabled=true;const context=currentContext();try{const state=await api.waitFor({port:'uart0',serialIncludes:testText.input.value.slice(0,1000),timeoutMs:10000});if(!sameContext(context,currentContext()))throw new Error(aiText('项目已更换，请重新检查。',"The project changed. Run the check again."));testResult.textContent=`${aiText('断言通过','Assertion passed')} · ${state.product?.id||state.scene?.productId}\n${aiText('固件','Firmware')}: ${state.firmware?.artifacts?.[0]?.sha256||state.firmware?.sha256||aiText('以当前运行产物为准',"Current runtime artifact")}\n${aiText('匹配内容','Matched text')}: ${testText.input.value.slice(0,1000)}`;}catch(error){testResult.textContent=`${aiText('断言失败','Assertion failed')}: ${error.message}`;}finally{testRun.disabled=false;}});testsPanel.append(text('p','helper',aiText('读取当前真实固件日志；此检查不会生成或替换测试固件。',"Checks the current firmware log. It does not create or replace firmware.")),testText.root,testRun,testResult);
  const panelHeader=text('div','v3-dock-toolbar v3-tab-actions'),panelSelect=text('select','v3-panel-select');
  const panelLabel=aiText('面板操作','Panel actions');
  panelHeader.id='v3-panel-actions';panelHeader.setAttribute('role','toolbar');panelHeader.setAttribute('aria-label',aiText('中央面板操作','Panel actions'));
  panelSelect.setAttribute('aria-label',aiText('选择功能面板','Select a panel'));
  const addPanel=button(aiText('添加面板','Add panel'),'v3-button v3-quiet','plus');
  const splitPanel=button(aiText('分组','Split'),'v3-button v3-quiet','split');
  const maximize=button(aiText('最大化','Maximize'),'v3-button v3-quiet','maximize');
  const resetPanels=button(aiText('恢复布局','Reset layout'),'v3-button v3-quiet','reset');
  for(const [node,id,label]of [
    [addPanel,'add',aiText('打开所选面板','Open selected panel')],
    [splitPanel,'split',aiText('分组显示所选面板','Open selected panel in a new group')],
    [maximize,'maximize',aiText('最大化或还原当前组','Maximize or restore the current group')],
    [resetPanels,'reset',aiText('恢复当前空间布局','Reset the current workspace layout')],
  ]){node.dataset.dockAction=id;node.setAttribute('aria-label',label);node.title=label;}
  // In a very narrow split, lend the existing controls to a dialog so the
  // selected tab, its Close action and the panel picker all remain reachable.
  const panelTools=[panelSelect,addPanel,splitPanel,maximize,resetPanels];
  const panelMore=button('','v3-button v3-quiet v3-dock-more','menu');
  panelMore.title=panelLabel;panelMore.setAttribute('aria-label',panelLabel);panelMore.setAttribute('aria-haspopup','dialog');
  panelHeader.append(...panelTools,panelMore);
  const panelDialog=text('dialog','v3-dialog v3-panel-dialog'),panelTitle=text('div','v3-dialog-heading');
  const closePanels=button(aiText('关闭','Close'),'v3-button');
  panelTitle.append(text('h2','',panelLabel),closePanels);
  panelDialog.setAttribute('aria-label',panelLabel);
  panelDialog.append(panelTitle);
  panelMore.addEventListener('click',()=>{
    document.body.append(panelDialog);
    panelDialog.append(...panelTools);
    panelDialog.showModal();
    panelSelect.focus();
  });
  panelDialog.addEventListener('click',event=>{if(event.target.closest('button'))panelDialog.close();});
  panelDialog.addEventListener('close',()=>{panelHeader.prepend(...panelTools);panelDialog.remove();});
  cleanups.push(()=>panelDialog.remove());
  const dockMount=text('div','v3-dock-mount');dockMount.id='v3-dock';workspace.replaceChildren(dockMount,...workspaceDialogs,...(viewerChrome?[viewerChrome]:[]));workspace.classList.add('v3-workspace');
  const motionMount=text('section','v3-motion-panel');
  const mechanicsMount=text('section','v3-mechanics-panel');mechanicsMount.id='v3-mechanics-mount';
  const connectionsPanel=text('section','v3-connections-panel'),connectionTabs=text('div','v3-connection-tabs'),wholeConnections=text('div','v3-whole-connections'),wiringDraft=text('div','v3-wiring-draft');
  connectionTabs.setAttribute('role','group');connectionTabs.setAttribute('aria-label',aiText('连接图范围','Connection scope'));
  const wholeButton=button(aiText('整机连接','Whole project'),'v3-button'),draftButton=button(aiText('主控配件接线','Controller accessory wiring'),'v3-button');
  wholeButton.setAttribute('aria-pressed','true');draftButton.setAttribute('aria-pressed','false');wiringDraft.hidden=true;
  const wiringScope=text('p','helper v3-wiring-scope');
  wiringDraft.append(wiringScope);if(originalNodes.connections)wiringDraft.append(originalNodes.connections);
  const showConnections=whole=>{navigation?.changed();wholeConnections.hidden=!whole;wiringDraft.hidden=whole;wholeButton.setAttribute('aria-pressed',String(whole));draftButton.setAttribute('aria-pressed',String(!whole));if(whole)projectDiagram?.refresh();};
  wholeButton.addEventListener('click',()=>showConnections(true));draftButton.addEventListener('click',()=>showConnections(false));
  function openWiring(){
    dockPanels.open('connections');showConnections(false);setOverlay(null);
    wiringDraft.scrollTop=0;
    const body=wiringDraft.querySelector('.assembly-body');if(body)body.scrollTop=0;
  }
  reviewDraft.addEventListener('click',openWiring);
  if(actions.bindWiringReview)cleanups.push(actions.bindWiringReview(applyDraft,async(next,hasFirmware,onMessage)=>{
    const expected=currentContext();
    const review=wiringReview({current:getScene(),next,catalog:getCatalog(),hasFirmware,locale:document.documentElement.lang});
    const stillCurrent=()=>{
      if(disposed)return false;
      if(sameContext(expected,currentContext()))return true;
      onMessage(aiText('项目已变化，请重新核对接线。','The project changed. Review the wiring again.'),true);
      return false;
    };
    return await confirmObjectAction({document,...review})&&stillCurrent()&&await confirmTargetChange()&&stillCurrent();
  }));
  else applyDraft.hidden=true;
  connectionTabs.append(wholeButton,draftButton);connectionsPanel.append(connectionTabs,wholeConnections,wiringDraft);
  if(networkMount)networkMount.querySelector('details').open=true;
  const definitions=[{id:'device',title:aiText('设备',"Device"),element:stageContent},{id:'scene',title:aiText('场景',"Scene"),element:sceneContent},{id:'models',title:aiText('模型',"Models"),element:modelsContent},{id:'code',title:aiText('固件源码',"Firmware source"),element:code},{id:'connections',title:aiText('系统连接图',"Connections"),element:connectionsPanel},{id:'serial',title:aiText('串口与事件',"Serial and events"),element:originalNodes.console},{id:'sensors',title:aiText('传感器',"Sensors"),element:sensors},{id:'course-trials',title:aiText('场地测试','Course tests'),element:trialMount},{id:'properties',title:aiText('对象属性',"Properties"),element:properties},{id:'motion',title:aiText('机构运动','Mechanism'),element:motionMount},{id:'mechanics',title:aiText('机械结构','Mechanics'),element:mechanicsMount},{id:'environment',title:aiText('环境与设备工具',"Environment and tools"),element:extras},{id:'network',title:aiText('固件网页',"Firmware web page"),element:networkMount},{id:'timeline',title:aiText('事件时间轴',"Event timeline"),element:timeline},{id:'build-output',title:aiText('构建输出',"Build output"),element:buildOutput},{id:'tests',title:aiText('运行断言',"Runtime checks"),element:testsPanel}].filter(item=>item.element);
  for(const definition of definitions)panelSelect.append(new Option(definition.title,definition.id));
  const ai=text('aside','v3-ai');ai.id='v3-ai';ai.setAttribute('aria-label',aiText('AI 智能体',"AI agent"));const aiHeading=text('div','v3-sidebar-heading'),aiTitle=text('h2','',aiText('AI 智能体',"AI agent")),closeAi=button('','v3-icon-button','close');closeAi.setAttribute('aria-label',aiText('关闭 AI 区域',"Close AI"));closeAi.addEventListener('click',()=>{if(band==='desktop'){aiPinned=false;paintLayout();}else setOverlay(null);});aiHeading.append(aiTitle,closeAi);
  const aiTabs=text('div','v3-ai-tabs');aiTabs.setAttribute('role','tablist');const aiViews={chat:text('div','v3-ai-chat'),tasks:text('div','v3-ai-task-list'),changes:text('div','v3-ai-changes')};
  for(const [id,label]of Object.entries({chat:aiText('聊天',"Chat"),tasks:aiText('日志',"Log"),changes:aiText('变更',"Changes")})){const tab=button(label,'v3-ai-tab');tab.id=`v3-ai-tab-${id}`;tab.dataset.aiTab=id;tab.setAttribute('role','tab');tab.setAttribute('aria-selected',String(id==='chat'));tab.setAttribute('aria-controls',`v3-ai-${id}`);tab.addEventListener('click',()=>{activeAiTab=id;paintAiTab();});aiTabs.append(tab);aiViews[id].id=`v3-ai-${id}`;aiViews[id].hidden=id!=='chat';aiViews[id].setAttribute('role','tabpanel');aiViews[id].setAttribute('aria-labelledby',tab.id);}
  const logScope=text('p','v3-log-scope'),timingNote=text('span','v3-agent-timing');
  logScope.append(text('span','',aiText('记录对话中的 AI 工具调用和本地快捷指令。','Tool calls and local shortcuts issued through chat.')),timingNote);
  aiViews.tasks.append(logScope);
  const elapsedLabel=ms=>ms>=1000?(ms/1000).toFixed(1)+' s':ms+' ms';
  function paintAgentTiming(){
    const {requests,modelMs,tools,toolMs}=agentTiming;
    timingNote.textContent=aiText('本次执行','This run')+' · '+
      aiText('模型请求 '+requests+' 次（含网络）',requests+' model request(s) incl. network')+' '+elapsedLabel(modelMs)+' · '+
      aiText('工具调用 '+tools+' 次',tools+' tool call(s)')+' '+elapsedLabel(toolMs);
  }
  const toolsEmpty=text('p','v3-log-empty',aiText('还没有工具调用。AI 开始操作后，会在聊天中显示，并同步记录到这里。','No tool calls yet. AI operations appear in the chat and are recorded here.'));
  aiViews.tasks.append(toolsEmpty);
  const providerButton=button(aiText('连接模型','Connect model'),'v3-provider-button','settings'),aiBody=text('div','v3-ai-body'),aiWelcome=text('div','v3-ai-welcome');aiWelcome.append(icon('ai'),text('h3','',aiText('让 AI 参与设备开发',"Develop devices with AI")),text('p','',aiText('连接自己的模型服务后，使用项目工具编程、搭建和验证设备。',"Connect your model service to program, assemble and verify devices with project tools.")));aiViews.chat.append(aiWelcome);aiBody.append(...Object.values(aiViews));
  const aiContext=text('div','v3-ai-context',aiText('当前项目 · 当前设备',"Current project · Current device")),composer=text('form','v3-ai-composer'),prompt=text('textarea');
  prompt.placeholder=aiText('让 AI 编程、搭建或验证设备…','Ask AI to program, assemble or test a device…');
  prompt.setAttribute('aria-label',aiText('向 AI 发送项目任务','Send a project task to AI'));
  prompt.rows=3;
  const conversation=createProjectConversation({views:aiViews,welcome:aiWelcome,empty:toolsEmpty,scope:logScope,timing:timingNote,prompt,tr:aiText,text});
  let conversationProject=null,lastSessionTicket=null;
  const aiProgress=text('div','v3-ai-progress'),composerActions=text('div','v3-composer-actions');
  const progressLabel=text('span'),progressTime=text('span','v3-progress-time');
  const progressBody=text('div'),connectionHelp=button(aiText('查看连接要求','View connection requirements'),'v3-model-help-link');
  progressLabel.setAttribute('role','status');
  progressTime.setAttribute('aria-hidden','true');
  connectionHelp.hidden=true;
  progressBody.append(progressLabel,connectionHelp);
  aiProgress.append(progressBody,progressTime);
  aiProgress.hidden=true;
  const usage=mountUsageSetting({win,text,button,tr:aiText,open:()=>openSettings('model')});
  const usagePauseMessage=pause=>usage.pauseMessage(pause,AGENT_TOOL_LABELS[pause.nextTool]?.[aiLanguage]||pause.nextTool);
  const stop=button(aiText('停止任务','Stop task'),'v3-button v3-quiet');
  const pauseTask=button(aiText('暂停任务','Pause task'),'v3-button v3-quiet');
  const send=button(aiText('发送','Send'),'v3-button v3-primary');
  send.type='submit';
  stop.disabled=true;
  pauseTask.disabled=true;
  stop.addEventListener('click',()=>void stopAgent('user').catch(report));
  pauseTask.addEventListener('click',()=>{
    if (agentBusy && agentOperation?.canPause) {
      agentOperation.canPause=false;
      pauseTask.disabled=true;
      setAiProgress('pausing',aiText('正在暂停，等待已开始的操作结束…','Pausing after the current operation settles…'));
      void agentSession.suspend().catch(error=>showAgentError(error.code,error.message));
    } else if (!agentBusy && resumeRecord?.resumable) {
      void runAgent(resumeRecord);
    }
  });
  prompt.addEventListener('keydown',event=>{
    if (event.key!=='Enter' || event.shiftKey || event.isComposing || event.keyCode===229) return;
    event.preventDefault();
    if (!agentBusy) composer.requestSubmit();
  });
  composerActions.append(usage.meter,pauseTask,stop,send);
  composer.append(prompt,composerActions);
  composer.addEventListener('submit',event=>{event.preventDefault();void runAgent();});
  const modelTip=text('span','v3-provider-tip');
  modelTip.setAttribute('aria-hidden','true');
  function paintModelButton(model){
    const name=model?bounded(model,96):'';
    providerButton.querySelector('span').textContent=name||(agentSession?aiText('已配置模型','Configured'):aiText('连接模型','Connect model'));
    const info=name?aiText('已配置模型 · ','Model configured · ')+name:providerButton.textContent;
    modelTip.textContent=providerButton.title=info+aiText(' · 打开模型设置',' · Open model settings');
    providerButton.setAttribute('aria-label',providerButton.title);
    providerButton.setAttribute('aria-haspopup','dialog');
  }
  paintModelButton();
  aiHeading.insertBefore(providerButton,closeAi);
  aiHeading.append(modelTip);
  ai.append(aiHeading,aiTabs,aiBody,aiContext,aiProgress,composer);
  const scrim=button(aiText('关闭面板',"Close panel"),'v3-scrim');scrim.tabIndex=-1;scrim.hidden=true;scrim.addEventListener('click',()=>setOverlay(null));
  const mobileNav=text('nav','v3-mobile-nav');mobileNav.setAttribute('aria-label',aiText('移动工作区',"Mobile workspace"));for(const [id,label,symbol]of [['resources',aiText('资源',"Resources"),'project'],['workbench',aiText('工作台',"Workbench"),'accessories'],['ai','AI','ai']]){const entry=button(label,'v3-mobile-entry',symbol);entry.dataset.mobileView=id;entry.addEventListener('click',()=>id==='workbench'?setOverlay(null):setOverlay(overlay===id?null:id));mobileNav.append(entry);}
  const footer=text('footer','v3-statusbar'),saveFooter=text('span','',aiText('场景自动保存',"Scene autosave")),runtimeFooter=text('span'),toolsFooter=text('span','',aiText('项目工具未连接',"Project tools unavailable")),notice=text('div','v3-notice');notice.id='v3-workbench-notice';notice.hidden=true;notice.setAttribute('role','status');footer.append(saveFooter,runtimeFooter,toolsFooter);
  const legacyDialog=text('dialog','v3-dialog v3-settings-dialog'),legacyTitle=text('div','v3-dialog-heading');
  const settingsTitle=text('h2','',aiText('设置','Settings')),legacyClose=button(aiText('关闭','Close'),'v3-button');
  settingsTitle.id='v3-settings-title';
  legacyDialog.setAttribute('aria-labelledby',settingsTitle.id);
  legacyTitle.append(settingsTitle,legacyClose);
  const settingsTabs=text('div','v3-settings-tabs');
  settingsTabs.setAttribute('role','tablist');
  settingsTabs.setAttribute('aria-label',aiText('设置分类','Settings categories'));
  const settingsPages={general:text('section','v3-settings-panel'),model:text('section','v3-settings-panel')};
  const settingsButtons={};
  for (const [id,label] of Object.entries({general:aiText('常规','General'),model:aiText('模型服务','Model service')})) {
    const tab=button(label,'v3-ai-tab');
    const page=settingsPages[id];
    tab.id='v3-settings-tab-'+id;
    tab.setAttribute('role','tab');
    page.id='v3-settings-panel-'+id;
    page.setAttribute('role','tabpanel');
    page.setAttribute('aria-labelledby',tab.id);
    tab.setAttribute('aria-controls',page.id);
    tab.addEventListener('click',()=>selectSettings(id));
    tab.addEventListener('keydown',event=>{
      if (!['ArrowLeft','ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      const next=id==='general'?'model':'general';
      selectSettings(next);
      settingsButtons[next].focus();
    });
    settingsButtons[id]=tab;
    settingsTabs.append(tab);
  }
  function selectSettings(section) {
    navigation?.changed();
    const current=Object.hasOwn(settingsPages,section)?section:'general';
    for (const [id,page] of Object.entries(settingsPages)) {
      page.hidden=id!==current;
      settingsButtons[id].setAttribute('aria-selected',String(id===current));
      settingsButtons[id].tabIndex=id===current?0:-1;
    }
  }
  function openSettings(section='general') {
    selectSettings(section);
    if (!legacyDialog.open) legacyDialog.showModal();
    settingsButtons[section]?.focus();
  }
  const legacyActions=originalHeader.querySelector('.header-secondary');
  for(const link of headerLinks)globalActions.insertBefore(link,help);
  const generalList=text('div','v3-settings-list');
  const languageMount=legacyActions?.querySelector('[data-language-mount]');
  if(languageMount){const row=text('div','v3-setting-row'),label=text('label','v3-setting-label',aiText('语言','Language'));label.htmlFor='language-select';row.append(label,languageMount);generalList.append(row);}
  const themeRow=text('div','v3-setting-row v3-theme-row');
  generalList.append(themeRow);
  const sceneConfig=legacyActions?.querySelector('.header-config');
  if(sceneConfig){const row=text('div','v3-setting-row'),label=text('span','v3-setting-label',aiText('场景配置','Scene configuration')),toggle=sceneConfig.querySelector('[data-menu-toggle]');if(toggle?.firstChild?.nodeType===3)toggle.firstChild.nodeValue=aiText('导入 / 导出 ','Import / export ');row.append(label,sceneConfig);generalList.append(row);}
  if(legacyActions)for(const child of [...legacyActions.children])if(!headerLinks.includes(child)&&child!==languageMount&&child!==sceneConfig)generalList.append(child);
  settingsPages.general.append(generalList);
  configuration.querySelector(':scope > .panel-heading')?.remove();
  configuration.querySelector(':scope > .panel-footer > a[href*="github.com"]')?.remove();
  for(const child of [...configuration.children])settingsPages.general.append(child);
  let directConnection=false;
  const providerSettings=createProviderSettings();
  const thinking=mountThinkingSetting({win,text,button,tr:aiText});
  const compatibility=mountCompatibility({win,text,button,tr:aiText});
  const getCompatibility=()=>agentOperation?.compatibility??compatibility.value;
  const getThinkingMode=()=>agentOperation?.thinkingMode??thinking.value;
  const screenshotSetting=text('div','v3-model-screenshot');
  const shareLabel=text('label'),shareImage=text('input');
  shareImage.type='checkbox';
  const imageKey='aiesp.v3.summaryOnly';
  shareImage.checked=true;
  try{shareImage.checked=win.localStorage.getItem(imageKey)!=='true';}catch{/* Page preference only. */}
  shareImage.addEventListener('change',()=>{
    try{if(shareImage.checked)win.localStorage.removeItem(imageKey);else win.localStorage.setItem(imageKey,'true');}catch{/* Page preference only. */}
  });
  shareLabel.append(shareImage,text('span','',aiText('将仿真截图发送给模型','Send simulation screenshots to the model')));
  screenshotSetting.append(shareLabel,text('p','helper',aiText('纯文本模型可关闭此项。从下一次任务起只发送测量摘要，仍可在工具调用中查看截图。','Turn this off for text-only models. New tasks send measured summaries only. Screenshots remain visible in tool results.')));
  const modelImage=id=>(agentOperation?.shareImage??shareImage.checked)?getImage(id):undefined;
  const connectionPrivacy=text('div','v3-model-privacy');
  const connectionStatus=text('p','helper');
  connectionStatus.setAttribute('role','status');
  const forgetConnection=button(aiText('清除保存的连接','Forget saved connection'),'v3-button v3-quiet');
  forgetConnection.hidden=true;
  forgetConnection.addEventListener('click',async()=>{
    try {
      await (await connectionStore()).clear();
      forgetConnection.hidden=true;
      connectionStatus.textContent=aiText('已清除本机保存的连接。','Saved connection cleared.');
    } catch (error) {
      connectionStatus.textContent=bounded(error.message,250);
    }
  });
  connectionPrivacy.append(connectionStatus,forgetConnection);
  const connectionGuide=mountConnectionGuide({win,text,button,tr:aiText});
  settingsPages.model.append(thinking.root,compatibility.root,screenshotSetting,usage.root,providerSettings.details,connectionGuide.root,connectionPrivacy);
  connectionHelp.addEventListener('click',()=>{
    openSettings('model');
    if(connectionHelp.dataset.target==='model'){
      if(!directConnection)return;
      providerSettings.details.open=true;
      providerSettings.details.querySelector('summary').focus();
      providerSettings.details.scrollIntoView({block:'nearest'});
      return;
    }
    if(connectionHelp.dataset.target==='compatibility'){compatibility.focus(connectionHelp.dataset.field);return;}
    if(connectionHelp.dataset.target==='compiler'){
      const host=settingsPages.model.querySelector('details.v3-model-connection');
      if(host){host.open=true;host.querySelector('summary').focus();host.scrollIntoView({block:'nearest'});}
      return;
    }
    if(connectionHelp.dataset.target==='usage'){usage.focus();return;}
    if(connectionHelp.dataset.target==='thinking'){thinking.focus();return;}
    if(connectionHelp.dataset.target==='image'){shareImage.focus();shareImage.scrollIntoView({block:'nearest'});return;}
    connectionGuide.focus();
  });
  legacyDialog.append(legacyTitle,settingsTabs,settingsPages.general,settingsPages.model);
  selectSettings('general');
  legacyClose.addEventListener('click',()=>legacyDialog.close());
  legacyDialog.addEventListener('close',providerSettings.clear);
  legacyDialog.addEventListener('close',()=>navigation?.changed());
  let guide;
  async function navigateGuide({step,projectId,controllerId,instanceId,jointId,path}){
    const project=projectService();
    const guard=()=>{
      if(project.controller.get().projectId!==projectId)throw Error(aiText('项目已切换，请重新打开操作指南。','The project changed. Open the guide again.'));
    };
    guard();
    if(step==='source'){
      if(dirtyFile&&path!==selectedFile)await saveSource({quiet:true});
      guard();
      project.selectController(controllerId,{focus:false,active:false});
      await setSpace('program');guard();
      showResource('project',{reveal:band==='desktop'||!path});
      if(band!=='mobile')dockPanels.open('build-output');
      if(path&&!await openFile(path))throw Error(aiText('无法打开这个源文件，请在文件栏确认路径。','Check the source path in Files.'));
      return;
    }
    if(['scene','trials','camera','environment'].includes(step)){
      await setSpace('simulate');guard();
      if(step==='trials')dockPanels.open('course-trials');
      if(step==='camera'||step==='environment')controller.playground?.revealSettings(step);
      return;
    }
    await setSpace('build');guard();
    if(step==='models'){showResource('models');return;}
    if(step==='drive'){await inspectObject({controllerId,instanceId,jointId});return;}
    showConnections(true);dockPanels.open('connections');setOverlay(null);
  }
  help.setAttribute('aria-haspopup','dialog');
  help.title=aiText('操作指南','Workbench guide');
  help.addEventListener('click',()=>{
    closeMenus();
    if(guide?.open)return;
    try{
      guide=openWorkflowGuide({project:projectService(),document,text,button,tr:aiText,
        onNavigate:step=>void navigateGuide(step).catch(report)});
    }catch(error){report(error);}
  });
  cleanups.push(()=>guide?.remove());
  settings.addEventListener('click',()=>openSettings('general'));
  originalHeader.replaceWith(header);main.replaceChildren(rail,sidebar,workspace,ai,scrim);document.body.append(legacyDialog,notice,mobileNav,footer);document.body.dataset.workbenchVersion='3';main.classList.remove('connection-layout');main.style.removeProperty('--connection-panel-width');
  providerButton.addEventListener('click',()=>openSettings('model'));
  const menuActions=demo?{
    save:aiText('另存为项目并打开','Save and open a copy'),
    export:aiText('下载项目 ZIP','Download project ZIP'),manual:aiText('导出 HTML 说明书','Export HTML manual'),
    exit:aiText('退出演示，返回工作台','Exit demo and return'),
  }:{
    new:aiText('新建项目','New project'),open:aiText('打开项目','Open project'),
    copy:aiText('另存为副本','Save a copy'),
    link:aiText('复制视图链接（本浏览器）','Copy view link (this browser)'),
    example:aiText('打开 Stackoma V6 示例','Open Stackoma V6 example'),
    import:aiText('导入项目','Import project'),save:aiText('保存项目','Save project'),
    export:aiText('下载项目 ZIP','Download project ZIP'),manual:aiText('导出 HTML 说明书','Export HTML manual'),rename:aiText('重命名项目','Rename project'),
  };
  let openingProject=false,transportPending=false;
  function beginProjectSwitch(name){
    if(openingProject)throw Error(aiText('项目正在打开。','A project is already opening.'));
    openingProject=true;
    const resumeNavigation=navigation?.hold();
    const finishContext=actions.beginProjectSwitch?.(name);
    const progress=text('div','v3-project-progress',aiText('正在打开项目','Opening project')+' · '+name);
    progress.setAttribute('role','status');
    document.body.append(progress);
    // A newly activated project can have the same name, controller and
    // layout as the old one. Never send a click to the outgoing runtime.
    for(const region of [header,main,mobileNav])region.inert=true;
    return ()=>{
      progress.remove();
      for(const region of [header,main,mobileNav])region.inert=false;
      openingProject=false;
      journal.event({type:'state',state:latestState});
      finishContext?.();
      resumeNavigation?.();
      if(document.activeElement===document.body&&!document.querySelector('dialog[open]'))projectButton.focus({preventScroll:true});
    };
  }
  const projectEntries={};for(const [id,label]of Object.entries(menuActions)){const entry=button(label,'v3-menu-item');entry.dataset.projectAction=id;entry.setAttribute('role','menuitem');entry.addEventListener('click',()=>{closeMenus();void projectAction(id);});projectMenu.append(entry);projectEntries[id]=entry;}
  if(demo){
    if(modelDownload?.pending)cleanups.push(mountDownloadIndicator({
      download:modelDownload,actions:globalActions,projectMenu,entries:projectEntries,tr:aiText,text,button,
      onReady(){paintLayout();paintProject();scheduleSave();},
    }));
    share.title=demo.runLap?aiText('分享从起点发车的演示链接','Share a link to a fresh drive')
      :aiText('分享原始示例，不含当前修改','Share the original example without edits');
    projectButton.title=aiText('演示只保留到本页关闭。选择“另存为项目并打开”可保留修改。','Temporary demo. Save a copy to keep your edits.');
  }else{
    const driveLink=(scenarioId,css,label)=>{
      const link=text('a','v3-menu-item '+css,label+' ↗');
      link.setAttribute('role','menuitem');
      link.href=workbenchEntry(win.location.href,{demo:stackomaDemoId(scenarioId)});
      link.target='_blank';link.rel='noopener noreferrer';link.addEventListener('click',closeMenus);
      link.title=aiText('在新页面用内置双主控固件启动，保留当前项目。','Start with both built-in firmware images in a new tab. Keep this project open.');
      return link;
    };
    const practice=text('div','v3-practice-links');
    practice.setAttribute('role','group');practice.setAttribute('aria-label',aiText('基础练习','Practice'));
    practice.append(driveLink('circle-lap','v3-lap-demo-link',aiText('定圆练习','Circle')),
      driveLink('hairpin-turn','v3-hairpin-demo-link',aiText('平地发卡弯','Flat hairpin')));
    projectEntries.example.after(
      driveLink('road-series','v3-road-demo-link',aiText(`Stackoma 道路联测 · ${roadScenarioIds.length} 项`,`Stackoma · ${roadScenarioIds.length} road tests`)),
      driveLink('hairpin','v3-mountain-demo-link',aiText('山地发卡弯演示','Mountain hairpin')),practice);
  }
  const importInput=text('input','v3-project-import');
  importInput.type='file';
  importInput.accept='.zip,.json,application/zip,application/json';
  importInput.hidden=true;
  importInput.addEventListener('change',async()=>{
    const file=importInput.files?.[0];
    if (!file) return;
    if(pendingModelEdit()){importInput.value='';return;}
    const finish=beginProjectSwitch(file.name);
    try {
      await saveSource({quiet:true});
      const service=projectService();
      let project,revision=null;
      if (service.importArchive) {
        const receipt=await service.importArchive(file);
        project=receipt.project;
        revision=receipt.project.revision;
      } else {
        if (file.size>128*1024*1024) throw new Error(aiText('项目包超过 128 MiB。','The project package exceeds 128 MiB.'));
        const raw=await file.text();
        if (service.importBundle || service.store.importBundle) {
          const receipt=await (service.importBundle ? service.importBundle(raw) : service.store.importBundle(raw));
          project=receipt.project || receipt;
          revision=project.revision;
        } else {
          project=await service.importProject(raw,{validateScene:actions.validateScene});
        }
      }
      await activateProject(project,revision,'import');
      announce(aiText('项目已导入。','Project imported.'));
    } catch (error) {
      report(error);
    } finally {
      finish();importInput.value='';
    }
  });
  projectMenu.append(importInput);
  projectButton.addEventListener('click',()=>{const opening=projectMenu.hidden;closeMenus();projectMenu.hidden=!opening;projectButton.setAttribute('aria-expanded',String(opening));});more.addEventListener('click',()=>{const opening=moreMenu.hidden;closeMenus();moreMenu.hidden=!opening;more.setAttribute('aria-expanded',String(opening));});
  for(const [opener,menu]of [[projectButton,projectMenu],[more,moreMenu]]){
    const navigate=event=>{
      if(['Enter',' '].includes(event.key)){event.stopPropagation();return;}
      if(event.key==='Escape'&&!menu.hidden){event.preventDefault();event.stopPropagation();closeMenus();opener.focus();return;}
      if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
      event.preventDefault();event.stopPropagation();if(menu.hidden){closeMenus();menu.hidden=false;opener.setAttribute('aria-expanded','true');}
      const choices=[...menu.querySelectorAll('button:not(:disabled),[role=menuitem]:not(:disabled)')].filter(item=>item.getClientRects().length),index=choices.indexOf(document.activeElement);
      const next=event.key==='Home'?0:event.key==='End'?choices.length-1:event.key==='ArrowDown'?(index+1)%choices.length:index<=0?choices.length-1:index-1;choices[next]?.focus();
    };opener.addEventListener('keydown',navigate);menu.addEventListener('keydown',navigate);
  }
  const aiToggle=button('AI','v3-ai-toggle','ai');aiToggle.setAttribute('aria-label',aiText('打开 AI 智能体',"Open AI agent"));globalActions.prepend(aiToggle);aiToggle.addEventListener('click',()=>{if(band==='desktop'){aiPinned=!aiPinned;paintLayout();}else setOverlay(overlay==='ai'?null:'ai');});
  const keydown=event=>{
    if(event.key!=='Escape'||event.defaultPrevented||event.isComposing||event.target.closest?.('dialog[open]'))return;
    closeMenus();
    if(overlay)setOverlay(null);
  };
  const dismiss=event=>{if(!projectArea.contains(event.target)&&!globalActions.contains(event.target))closeMenus();};document.addEventListener('keydown',keydown);document.addEventListener('pointerdown',dismiss);cleanups.push(()=>document.removeEventListener('keydown',keydown),()=>document.removeEventListener('pointerdown',dismiss));
  const dockPanels=await mountDockPanels({container:dockMount,panels:definitions,headerActions:panelHeader,space,band,resize:()=>sceneView.resize(),onError:report,onChange:()=>{persistLayout();},onActive:reconcileStage,onVisibility:(id,visible)=>{if(!visible&&id==='device')sceneView.releaseInputs();}});
  addPanel.addEventListener('click',()=>dockPanels.open(panelSelect.value));splitPanel.addEventListener('click',()=>dockPanels.open(panelSelect.value,{split:true}));maximize.addEventListener('click',()=>dockPanels.maximize());resetPanels.addEventListener('click',()=>dockPanels.reset());
  cleanups.push(mountThemeSetting({row:themeRow,tr:aiText,text,onThemeChange:dockPanels.syncTheme}));
  for(const [node,name]of [[start,'start'],[pause,'pause'],[restart,'restart'],[share,'share']]){
    const run=event=>{
      if(typeof actions[name]!=='function')return;
      event.preventDefault();event.stopImmediatePropagation();
      if(openingProject||node.disabled)return;
      if(name==='share'){void Promise.resolve().then(actions.share).catch(report);return;}
      if(transportPending){
        announce(aiText('正在切换运行状态，请稍候。','Simulation controls are busy. Please wait.'));
        return;
      }
      transportPending=true;node.setAttribute('aria-busy','true');
      runtimeControls.setAttribute('aria-busy','true');
      void Promise.resolve().then(()=>actions[name]()).catch(report).finally(()=>{
        transportPending=false;node.removeAttribute('aria-busy');
        runtimeControls.removeAttribute('aria-busy');
      });
    };
    node.addEventListener('click',run,{capture:true});cleanups.push(()=>node.removeEventListener('click',run,{capture:true}));
  }
  for(const [parent,key,min,max,direction]of [[sidebar,'left',180,480,1],[ai,'right',240,640,-1]]){
    const sash=button('','v3-sidebar-sash');sash.setAttribute('role','separator');sash.setAttribute('aria-orientation','vertical');sash.setAttribute('aria-label',key==='left'?aiText('调整资源栏宽度',"Resize resources"):aiText('调整 AI 栏宽度',"Resize AI"));parent.append(sash);let drag;
    const adjust=value=>{const other=key==='left'?(band==='desktop'&&aiPinned?sizes.right:0):(resourcePinned?sizes.left:0),limit=Math.max(min,Math.min(max,document.documentElement.clientWidth-rail.offsetWidth-other-400));sizes[key]=Math.max(min,Math.min(limit,value));sash.setAttribute('aria-valuenow',String(sizes[key]));sash.setAttribute('aria-valuemin',String(min));sash.setAttribute('aria-valuemax',String(limit));paintLayout();dockPanels.layout();};
    sash.addEventListener('pointerdown',event=>{if(event.button!==0||band!=='desktop'&&!(key==='left'&&band==='compact'))return;event.preventDefault();drag={id:event.pointerId,x:event.clientX,width:sizes[key]};sash.setPointerCapture(event.pointerId);document.body.classList.add('v3-layout-resizing');});
    sash.addEventListener('pointermove',event=>{if(drag?.id===event.pointerId)adjust(drag.width+direction*(event.clientX-drag.x));});
    const finish=event=>{if(drag?.id!==event.pointerId)return;if(event.type==='pointercancel')adjust(drag.width);if(sash.hasPointerCapture(event.pointerId))sash.releasePointerCapture(event.pointerId);drag=null;document.body.classList.remove('v3-layout-resizing');persistLayout();};sash.addEventListener('pointerup',finish);sash.addEventListener('pointercancel',finish);
    sash.addEventListener('keydown',event=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){event.preventDefault();adjust(event.key==='Home'?min:event.key==='End'?max:sizes[key]+(event.key==='ArrowRight'?1:-1)*direction*(event.shiftKey?48:16));persistLayout();}});
  }
  cleanups.push(bindStageFullscreen({workspace,dockPanels,current:()=>activeStage}));
  const resize=()=>{const width=document.documentElement.clientWidth,next=workbenchBand(width);if(next!==band){navigation?.changed({replace:true});band=next;overlay=null;dockPanels.setBand(band);}serviceSet.workspace?.setWidth?.(width);paintLayout();win.requestAnimationFrame(()=>dockPanels.layout());};win.addEventListener('resize',resize);cleanups.push(()=>win.removeEventListener('resize',resize));
  const visualResize=()=>{const height=win.visualViewport?.height||win.innerHeight;document.documentElement.style.setProperty('--v3-visual-height',`${height}px`);document.body.dataset.softKeyboard=String(band==='mobile'&&height<win.innerHeight-140);};visualResize();win.visualViewport?.addEventListener('resize',visualResize);cleanups.push(()=>win.visualViewport?.removeEventListener('resize',visualResize));
  const unsubscribe=api.subscribe(event=>{
    if(!openingProject)journal.event(event);
    if(event.type==='state'){latestState=event.state;paintRuntime();renderObjects();}
    else if(event.type==='stats'){latestState={...latestState,stats:event.stats};paintRuntime();}
    else if(event.type==='servos'){latestState={...latestState,servos:event.servos};}
    else if(event.type==='motors'){latestState={...latestState,motors:event.motors};}
    else if(event.type==='imu'){latestState={...latestState,imu:event.imu};}
    else if(event.type==='power-environment'){latestState={...latestState,powerEnvironment:event.powerEnvironment};}
  });cleanups.push(unsubscribe);

  function announce(message,error=false){notice.textContent=bounded(message);notice.classList.toggle('is-error',error);notice.hidden=false;win.clearTimeout(announce.timer);announce.timer=win.setTimeout(()=>notice.hidden=true,error?8000:3500);}
  function closeMenus(){projectMenu.hidden=moreMenu.hidden=true;projectButton.setAttribute('aria-expanded','false');more.setAttribute('aria-expanded','false');}
  function showResource(next,{reveal=true}={}){navigation?.changed();resource=next;resourceSwitch.value=next;for(const [id,view]of Object.entries(resourceViews))view.hidden=id!==next;sidebarTitle.textContent=RESOURCE_LABELS[next][aiLanguage];for(const entry of rail.querySelectorAll('[data-resource]'))entry.setAttribute('aria-pressed',String(entry.dataset.resource===next));if(!reveal)return;if(next==='models') {dockPanels.open('models');showStage('models');}if(pinnedResources()){resourcePinned=true;if(band!=='desktop'||overlay==='resources')overlay=null;paintLayout();}else setOverlay('resources');}
  function setOverlay(next){if(next)void actions.releaseViewInputs?.();if(next!=='ai')prompt.blur();overlay=next;serviceSet.workspace?.show?.(next||'workbench');paintLayout();if(next==='ai')win.requestAnimationFrame(()=>prompt.focus({preventScroll:true}));}
  function paintLayout(){
    navigation?.changed();
    resourceSwitch.hidden=band!=='mobile';
    sidebarTitle.hidden=band==='mobile';
    document.body.dataset.responsiveBand=band;document.body.dataset.workbenchOverlay=overlay||'';main.style.setProperty('--v3-resource-width',`${sizes.left}px`);main.style.setProperty('--v3-ai-width',`${sizes.right}px`);workspace.inert=band!=='desktop'&&!!overlay;main.dataset.resourceOpen=String(pinnedResources()?resourcePinned&&overlay!=='ai':overlay==='resources');main.dataset.aiOpen=String(band==='desktop'?aiPinned:overlay==='ai');scrim.hidden=band==='desktop'||!overlay;
    sidebar.inert=pinnedResources()?!resourcePinned||overlay==='ai':overlay!=='resources';ai.inert=band==='desktop'?!aiPinned:overlay!=='ai';
    if(band==='mobile'){moreMenu.append(pause,restart,share,help,settings);}else{runtimeControls.insertBefore(pause,clock);runtimeControls.insertBefore(restart,clock);globalActions.insertBefore(share,more);globalActions.insertBefore(help,more);globalActions.insertBefore(settings,more);}
    // Use the existing overflow menu during the transfer, keeping space
    // for the mode tabs even with wider translated labels.
    if(modelDownload?.pending&&band!=='mobile')moreMenu.prepend(share);
    const overflow=band!=='desktop'||!!modelDownload?.pending;
    if(!overflow&&!moreMenu.hidden)closeMenus();
    header.dataset.linksOverflow=String(overflow);
    for(const link of headerLinks){const target=overflow?moreMenu:globalActions;if(link.parentElement!==target){const toggle=link.querySelector('[data-menu-toggle]'),menu=link.querySelector('[data-menu-panel]');if(menu)menu.hidden=true;if(toggle)toggle.setAttribute('aria-expanded','false');if(target===globalActions)target.insertBefore(link,share);else target.append(link);}}
    for(const entry of mobileNav.children)entry.setAttribute('aria-current',(entry.dataset.mobileView===(overlay||'workbench'))?'page':'false');
  }
  async function showKitAssembly(){
    await setSpace('build');
    showResource('models',{reveal:false});
    dockPanels.open('serial');
    dockPanels.open('models');
    showStage('models');
    if(pinnedResources())resourcePinned=true;
    setOverlay(null);
  }
  function showSimulation(){
    dockPanels.open('scene');showStage('scene');
    if(!serviceSet.project?.controller?.get?.().workspace?.playground)showResource('playground',{reveal:band==='desktop'});
    setOverlay(null);
  }
  async function setSpace(next){
    const resume=navigation?.hold();
    try{await switchSpace(next);}finally{resume?.();}
  }
  async function switchSpace(next){
    if(next===space){if(next==='simulate')showSimulation();if(next==='program')await openTargetSource({reveal:true});return;}
    try{await actions.releaseViewInputs?.();resourceForSpace[space]=resource;space=next;showResource(resourceForSpace[space],{reveal:false});if(space!=='simulate')showStage('device');for(const tab of spaces.children)tab.setAttribute('aria-pressed',String(tab.dataset.workspace===space));dockPanels.setSpace(space);serviceSet.workspace?.setSpace?.(space);setOverlay(null);if(space==='simulate')showSimulation();if(space==='program')await openTargetSource();persistLayout();}catch(error){report(error);}
  }
  function paintControllerContext(){
    const target=serviceSet.project?.getControllerContext?.(),task=agentOperation?.expired?null:agentOperation?.controllerContext;
    if(target)newFile.title=aiText('为以下主控新建源码','New source for')+' · '+target.name;
    const primary=serviceSet.project?.getControllerContext?.('primary');
    const owner=resourceViews.accessories.querySelector('.v3-draft-owner');
    if(owner){
      owner.hidden=!primary||primary.id===target?.id;
      owner.textContent=primary?aiText(`此处的配件将添加到 ${primary.name} 的端口草稿。`,`New accessories go to the port draft for ${primary.name}.`):'';
    }
    if(primary)wiringScope.textContent=aiText(`此处仅编辑 ${primary.name} 的配件端口。整机的控制总线、供电和机械关系请查看“整机连接”。`,`Edit accessory ports for ${primary.name} here. Use Whole project to inspect buses, power and mechanical relationships.`);
    const label=value=>[value?.name,value?.roleLabel].filter(Boolean).join(' · ');
    aiContext.textContent=task?aiText(`本次任务：${label(task)}`,`Task target: ${label(task)}`):aiText(`查看主控：${label(target)||latestState.product?.name||'未选择设备'}`,`Viewing: ${label(target)||latestState.product?.name||'No controller'}`);
    if(task&&target?.id!==task.id)aiContext.textContent+=aiText(`；当前查看 ${label(target)}`,`; viewing ${label(target)}`);
  }
  function showSourceRecovery(){
    const recovered=pendingSourceRecovery,current=serviceSet.project?.controller?.get?.();
    if(!recovered||recovered.projectId!==current?.projectId||!Number.isSafeInteger(recovered.assetCount)||recovered.assetCount<1)return;
    pendingSourceRecovery=null;
    announce(aiText(`已从内置项目包恢复 ${recovered.assetCount} 个源资源，项目中的修改已保留。`,`Recovered ${recovered.assetCount} source assets from the built-in archive. Your project edits were preserved.`));
  }
  function paintRuntime(){clock.textContent=formatSimulationTime(latestState.stats?.time);const names={idle:aiText('未启动',"Not started"),configured:aiText('配置就绪',"Configured"),loading:aiText('正在加载',"Loading"),ready:aiText('固件就绪',"Firmware ready"),running:aiText('仿真运行中',"Running"),paused:aiText('仿真已暂停',"Paused"),error:aiText('运行失败',"Runtime error"),disposed:aiText('运行已结束',"Stopped")};runtimeFooter.textContent=names[latestState.status]||latestState.status;runtimeFooter.dataset.status=latestState.status;modelName.textContent=aiText('外观与贴纸','Appearance and stickers');paintControllerContext();}
  function highlightObject(controllerId,instanceId){
    accessoryPanels?.select(controllerId,instanceId);
    for(const row of objectList.querySelectorAll('[data-object-id]')){
      const matches=row.dataset.objectId===instanceId&&row.dataset.ownerController===controllerId;
      row.querySelector('.v3-object')?.setAttribute('aria-pressed',String(matches));
    }
  }
  async function inspectObject({controllerId,instanceId,jointId}){
    const service=serviceSet.project;
    service.selectController?.(controllerId,{focus:false,active:false});
    serviceSet.workspace?.setSelection?.({objectId:instanceId});
    highlightObject(controllerId,instanceId);
    dockPanels.open('mechanics');setOverlay(null);
    return controller.focusPeripheral?.(controllerId,instanceId,jointId);
  }
  function renderObjects(){
    const service=serviceSet.project,project=service?.controller?.get?.(),catalog=getCatalog();
    const primaryScene=getScene(),graph=primaryScene?.assembly;
    draftNotice.hidden=!graph||graph.revision===graph.appliedRevision;
    const targets=service?.listTargets?.().map(target=>service.controller.getTarget(target.id))||[{id:'primary',scene:getScene(),system:{}}];
    const stamp=JSON.stringify([project?.projectId,targets.map(target=>[target.id,target.id==='primary'?primaryScene:target.scene,target.system])]);
    if(stamp===objectStamp)return;objectStamp=stamp;
    accessoryPanels?.update({id:project?.projectId,scene:primaryScene,product:catalog.products.find(item=>item.id===primaryScene.productId),targets});
    for(const menu of objectMenus)menu.dispose();objectMenus=[];objectList.replaceChildren();
    async function remove(target,accessory,kind){
      const expected=service.controller.getContext(),scene=target.id==='primary'?getScene():target.scene;
      const product=catalog.products.find(product=>product.id===scene.productId);
      const plan=kind==='system'?planPeripheralRemoval(target.system,accessory.instanceId,{board:product.runtime.board,productId:product.id,accessoryIds:scene.accessories.map(item=>item.id)}):planAccessoryRemoval({scene,system:target.system,catalog,accessoryId:accessory.id});
      const identify=item=>item.id||item.instanceId||item.protocol||String(item);
      const details=kind==='system'?[
        {label:aiText('同时解除','Also detached'),items:[...plan.removed.routes.map(route=>`${route.protocol} · ${route.instanceId}`),...plan.removed.actuators.map(item=>`${aiText('驱动','Actuator')} · ${identify(item)}`),...plan.removed.sensors.map(item=>`${aiText('传感器','Sensor')} · ${identify(item)}`),...plan.removed.mounts.map(item=>`${aiText('安装点','Mount')} · ${identify(item)}`)]},
        {label:aiText('保留','Retained'),items:[aiText(`${plan.preserved.bodies.length} 个刚体、${plan.preserved.joints.length} 个关节及电源；失去驱动的关节转为被动运动。`,`${plan.preserved.bodies.length} bodies, ${plan.preserved.joints.length} joints and power; affected joints become passive.`)]},
      ]:[{label:aiText('断开的连线','Disconnected cables'),items:plan.removed.links.map(link=>link.id)},
        {label:aiText('解除的安装点','Detached mounts'),items:plan.removed.mounts.map(mount=>mount.id)}];
      const label=accessory.name||accessory.instanceId||accessory.id;
      const accepted=await confirmObjectAction({document,title:aiText(`移除 ${label}？`,`Remove ${label}?`),
        description:aiText(`应用后停止 ${product.name} 的当前执行，需重新装载固件。保留源码、机械模型和保存的 Flash / TF 数据。`,`Applying stops ${product.name}; reload its firmware afterward. Source, mechanical models and saved Flash / TF data are retained.`),
        details,confirmLabel:aiText('移除并应用','Remove and apply'),locale:document.documentElement.lang});
      if(!accepted||!await confirmTargetChange(label))return;
      if(!sameContext(expected,service.controller.getContext()))throw Error(aiText('项目已变化，请重新核对移除内容。','The project changed. Review the removal again.'));
      await serviceSet.execute(kind==='system'?'system_remove_device':'accessory_remove',kind==='system'?{controllerId:target.id,instanceId:accessory.instanceId}:{controllerId:target.id,id:accessory.id});
      objectStamp='';renderObjects();announce(aiText('配件已移除；重新装载对应主控的固件后可继续运行。','Accessory removed. Reload that controller’s firmware to continue.'));
    }
    for(const target of targets){
      const scene=target.id==='primary'?primaryScene:target.scene;
      const product=catalog.products.find(product=>product.id===scene.productId);
      const accessories=(scene?.assembly?.devices||scene?.accessories||[]).map(accessory=>({...accessory,kind:'catalog',name:catalog.accessories.find(item=>item.id===accessory.catalogId)?.name||scene.localAccessories?.find(item=>item.id===accessory.catalogId)?.name||accessory.id}));
      const peripherals=[...(target.system?.electronics?.devices||[]),...(target.system?.electronics?.rs485||[])].filter(device=>!accessories.some(accessory=>accessory.id===device.instanceId))
        .map(device=>({...device,kind:'system',name:`${device.kind} · ${device.instanceId}`}));
      if(!accessories.length&&!peripherals.length)continue;
      if(targets.length>1)objectList.append(text('h4','v3-object-owner',product?.name||target.name));
      for(const accessory of [...accessories,...peripherals]){
        const row=text('div','v3-object-row'),entry=button(accessory.name,'v3-object','accessories');
        row.dataset.objectId=accessory.instanceId||accessory.id;row.dataset.ownerController=target.id;
        const instanceId=row.dataset.objectId,trace=tracePeripheral(target.system,instanceId);
        const draftOnly=target.id==='primary'&&accessory.kind==='catalog'&&!scene.accessories.some(item=>item.id===instanceId);
        if(draftOnly){
          entry.append(text('small','v3-object-draft',aiText('待应用','Pending')));
          entry.addEventListener('click',()=>{
            serviceSet.workspace?.setSelection?.({objectId:instanceId});
            highlightObject(target.id,instanceId);openWiring();
          });
        }else if(trace){
          const caption=text('span','v3-object-caption');
          caption.append(text('strong','',accessory.name),text('small','',peripheralRoute(trace)));
          entry.querySelector('span')?.remove();
          entry.append(caption);
          entry.addEventListener('click',()=>void inspectObject({controllerId:target.id,instanceId}).catch(report));
        }else entry.addEventListener('click',()=>{
          service.selectController?.(target.id,{focus:false});
          dockPanels.open(target.id==='primary'?'properties':'connections');setOverlay(null);
          serviceSet.workspace?.setSelection?.({objectId:instanceId});
          highlightObject(target.id,instanceId);
          if(target.id!=='primary')projectDiagram?.focus({kind:'accessory',controllerId:target.id,instanceId});
        });
        row.append(entry);objectList.append(row);
        const catalogItem=accessory.kind==='catalog';
        if(!draftOnly&&(catalogItem||['pca9685','as5600','roller485-lite'].includes(accessory.kind))){
          const check=button(aiText('测试','Test'),'v3-button v3-check-accessory');
          check.disabled=catalogItem&&target.id==='primary'&&!draftNotice.hidden;
          check.title=check.disabled?aiText('应用接线后再测试。','Apply wiring before testing.'):
            aiText('选择这个配件并打开运行断言','Open runtime checks for this accessory');
          check.setAttribute('aria-label',aiText('测试 ','Test ')+accessory.name);
          check.addEventListener('click',()=>{
            if(row.isConnected&&!check.disabled)void controller.openAccessoryTest?.(target.id,(catalogItem?'accessory:':'system:')+instanceId);
          });
          row.append(check);
        }
        objectMenus.push(mountObjectActions({container:row,label:accessory.name,locale:document.documentElement.lang,onError:report,
          items:[{id:'inspect',label:draftOnly?aiText('查看接线','View wiring'):aiText('查看属性','Inspect'),onSelect:()=>entry.click()},
            {id:'remove',label:aiText('移除','Remove'),danger:true,disabled:!serviceSet.execute,onSelect:()=>remove(target,accessory,accessory.kind==='system'?'system':'catalog')}]}));
      }
    }
    objectCount.textContent=String(objectList.querySelectorAll('[data-object-id]').length);
    if(accessoryPanels?.selected)highlightObject(accessoryPanels.selected.controllerId,accessoryPanels.selected.instanceId);
    if(!objectList.childElementCount)objectList.append(text('p','helper',!draftNotice.hidden&&primaryScene.accessories.length
      ?aiText('草稿中已无配件。应用接线后才会移除运行配件。','The draft is empty. Apply wiring to remove runtime accessories.')
      :aiText('项目尚无配件，可从上方配件库添加。','No project accessories. Add one from the library above.')));
  }
  function currentView(){
    const {panel,also}=dockPanels.visible(),visible=[panel,...also];
    const project=serviceSet.project;
    const local=!demo&&project?.store?.info?.().persistent;
    const target=project?.selectedControllerId?.();
    return {
      projectId:local?currentContext().projectId:undefined,
      space,resource:pinnedResources()&&!resourcePinned?'off':resource,panel,also,
      target:target==='primary'?undefined:target,
      file:local&&visible.includes('code')?selectedFile:undefined,
      mode:visible.includes('device')&&activeStage==='device'?deviceMode():undefined,
      diagram:visible.includes('connections')?(wiringDraft.hidden?projectDiagram?.getView():'wiring'):undefined,
      ...(resource==='models'||visible.includes('models')?controller.projectModels?.getPanelView():{}),
      ai:band==='desktop'&&!aiPinned?'off':activeAiTab,
      drawer:band==='desktop'?undefined:overlay,
      settings:legacyDialog.open?(settingsPages.model.hidden?'general':'model'):undefined,
    };
  }
  function deviceMode(){
    return document.getElementById('view-2d')?.getAttribute('aria-pressed')==='true'?'2d':'3d';
  }
  function startNavigation(){
    navigation=createViewHistory({win,snapshot:currentView,restore:restoreView,
      async reloadEntry(href){
        if(!await saveBeforeLeaving()||win.location.href!==href)return false;
        win.location.reload();
        return true;
      },
      onError:error=>announce(error?.code==='INVALID_PROJECT_LINK'
        ?aiText('本地项目链接无效，已保留当前项目。','This project link is invalid. Your current project has been kept.')
        :aiText('浏览器未能同步视图地址。请检查当前项目。','The browser could not sync this view link. Check the active project.'),true)});
    return navigation.start();
  }
  async function restoreView(view){
    const project=serviceSet.project;
    if(view.projectId&&view.projectId!==currentContext().projectId){
      if(demo||openingProject||transportPending||agentOperation||document.querySelector('dialog[open]:not(.v3-settings-dialog)')){
        announce(aiText('有操作尚未结束，已保留当前项目。完成后可从项目菜单切换。','A task or dialog is still open. Your current project has been kept. Use the project menu when ready.'),true);
        return;
      }
      // Use the same read, dirty-file guard and revision checks as the picker.
      await openSavedProject({projectId:view.projectId,name:aiText('本地项目','Local project'),fromLink:true});
      if(disposed||currentContext().projectId!==view.projectId)return;
    }
    if(legacyDialog.open&&!view.settings)legacyDialog.close();
    if(view.target||view.projectId){
      const id=view.target||'primary';
      if(id!==project.selectedControllerId?.()&&project.listTargets?.().some(target=>target.id===id))
        project.selectController(id,{focus:false,active:false});
    }
    if(view.space&&view.space!==space)await setSpace(view.space);
    // The most recent local dock can be newer than the saved project's
    // layout. Align the workspace controller before its next surface event.
    serviceSet.workspace?.setSpace?.(space);
    if(view.resource&&view.resource!=='off')showResource(view.resource,{reveal:false});
    if(view.panel||view.also)dockPanels.showTabs(view);
    else if(view.resource==='models')dockPanels.open('models');
    const visible=[view.panel,...(view.also||[])];
    if(view.diagram&&visible.includes('connections')){
      showConnections(view.diagram!=='wiring');
      if(view.diagram!=='wiring')projectDiagram?.showView(view.diagram);
    }
    if(view.modelTab&&(view.resource==='models'||visible.includes('models'))){
      if(controller.projectModels?.restorePanelView(view)===false)
        announce(aiText('部件已变化或有待保存的输入，请在模型列表中核对。','The part changed or has unsaved inputs. Check the model list.'),true);
    }
    if(view.file&&view.projectId&&visible.includes('code')){
      if(!await openFile(view.file,{reveal:false}))
        announce(aiText('未能打开链接中的文件。请在“文件”中重新选择。','The linked file could not be opened. Choose a file in Files.'),true);
    }
    if(view.mode&&activeStage==='device'&&view.mode!==deviceMode()){
      await actions.setDeviceMode?.(view.mode);
    }
    const drawer=(view.drawer==='ai'&&band!=='desktop')||(view.drawer==='resources'&&!pinnedResources())?view.drawer:null;
    setOverlay(drawer);
    if(view.resource&&pinnedResources())resourcePinned=view.resource!=='off';
    if(view.ai&&band==='desktop')aiPinned=view.ai!=='off';
    if(view.ai&&view.ai!=='off'){activeAiTab=view.ai;paintAiTab();}
    paintLayout();
    persistLayout();
    if(view.settings)openSettings(view.settings);
  }
  async function switchToBasic(event){
    if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey||basicLink.target==='_blank')return;
    event.preventDefault();
    if(await saveBeforeLeaving())win.location.assign(basicLink.href);
  }
  function pendingModelEdit(){
    if(!controller.projectModels?.hasDraft())return false;
    announce(aiText('模型里还有未保存的输入。请先在模型中保存或撤销，再切换。','Save or revert your pending model edits before switching.'),true);
    return true;
  }
  async function saveBeforeLeaving(){
    if(pendingModelEdit())return false;
    if(demo||openingProject||transportPending||agentOperation){
      announce(aiText('请先保存临时项目或完成当前操作，也可以在新标签页打开链接。','Save the temporary project or finish the current operation. You can also open the link in a new tab.'),true);
      return false;
    }
    try{
      const saved=await saveProject({wait:true}),active=currentContext();
      if(dirtyFile||!saved?.persistent||saved.project.projectId!==active.projectId||saved.project.revision!==active.revision){
        announce(aiText('仍有未保存的修改。请保存项目或下载 ZIP，或在新标签页打开链接。','There are unsaved changes. Save, download a ZIP, or open the link in a new tab.'),true);
        return false;
      }
      return true;
    }catch(error){report(error);return false;}
  }
  function layoutKey(){return `aiesp:v3:layout:${new URL('.',location.href).pathname}`;}
  function getLayout(){return {schemaVersion:1,space,band,resource,resourcePinned,aiPinned,sizes:{...sizes},dock:dockPanels.getState()};}
  function persistLayout(){if(disposed)return;try{const value=JSON.stringify(getLayout());if(!demo&&value.length<=192*1024)localStorage.setItem(layoutKey(),value);}catch{}const controller=serviceSet.workspace;if(!syncingWorkspace&&controller?.setLayout&&controller?.getLayout){try{syncingWorkspace=true;controller.setLayout({...controller.getLayout(),visibleResources:resourcePinned,visibleAi:aiPinned,sizes:{...controller.getLayout().sizes,leftWidth:sizes.left,rightWidth:sizes.right},dockview:dockPanels.getState().layouts[`${space}:${band}`]});}catch(error){report(error);}finally{syncingWorkspace=false;}}}
  function restoreLayout(value){if(value?.schemaVersion!==1)return false;try{if(value.dock)dockPanels.restore(value.dock);if(WORKBENCH_SPACES.includes(value.space)){space=value.space;dockPanels.setSpace(space);for(const tab of spaces.children)tab.setAttribute('aria-pressed',String(tab.dataset.workspace===space));}if(Object.hasOwn(RESOURCE_LABELS,value.resource))showResource(value.resource,{reveal:false});resourcePinned=value.resourcePinned!==false;aiPinned=value.aiPinned!==false;if(Number.isFinite(value.sizes?.left))sizes.left=Math.max(180,Math.min(480,value.sizes.left));if(Number.isFinite(value.sizes?.right))sizes.right=Math.max(240,Math.min(640,value.sizes.right));overlay=null;paintLayout();return true;}catch(error){report(error);return false;}}
  function projectService(){const value=serviceSet.project;if(!value?.controller||!value?.store||!value.createProject||!value.importProject||!value.exportProject)throw new Error(aiText('项目存储未连接。',"Project storage unavailable."));return value;}
  function currentContext(){return serviceSet.project?.controller?.getContext?.()||{projectId:getScene()?.productId,revision:0,epoch:0};}
  function sameContext(a,b){return a?.projectId===b?.projectId&&a?.revision===b?.revision&&a?.epoch===b?.epoch;}
  function scheduleSave(){win.clearTimeout(saveTimer);if(serviceSet.project?.controller)saveTimer=win.setTimeout(()=>void saveProject({background:true}).catch(report),700);}
  function syncProjectDocument(){
    const service=projectService();let value=service.controller.get();const actual=structuredClone(getScene()),preferences={...value.workspace,ui:getLayout()};
    if(JSON.stringify(value.scene)!==JSON.stringify(actual))service.controller.apply([{type:'set',field:'scene',value:actual}],{expected:service.controller.getContext()});
    if(JSON.stringify(value.workspace)!==JSON.stringify(preferences)){
      if(service.controller.setPresentation)service.controller.setPresentation(preferences,{expected:service.controller.getContext()});
      else service.controller.apply([{type:'set',field:'workspace',value:preferences}],{expected:service.controller.getContext()});
    }
    return service.controller.get();
  }
  async function saveProject({background=false,wait=!background}={}){
    if (projectSavePromise) {
      if (!wait) { scheduleSave(); return null; }
      const id=currentContext().projectId;
      await projectSavePromise;
      if(currentContext().projectId!==id)throw Error(aiText('保存期间项目已切换，请确认当前项目。','Project changed while saving.'));
      return saveProject({wait,background});
    }
    const service=projectService();
    saving=true;
    const pending=(async()=>{
      await saveSource({quiet:true});
      if(background&&modelDownload?.pending)return null;
      const value=service.controller.get(),receipt=service.saveProject
        ? await service.saveProject({scene:structuredClone(getScene()),layout:getLayout(),background})
        : await service.store.save(syncProjectDocument());
      if (!receipt) {
        if (background&&!disposed&&currentContext().projectId===value.projectId) scheduleSave();
        return null;
      }
      const stored=receipt.project || value,current=service.controller.get();
      if (current.projectId===stored.projectId) {
        savedRevision=stored.revision;
        projectStatus=receipt.persistent===false?aiText('仅保存到本次会话',"Saved for this session"):current.revision===stored.revision?aiText('已保存到浏览器',"Saved in this browser"):aiText('有未保存的修改',"Unsaved changes");
        paintProject();
        if (current.revision!==stored.revision || dirtyFile) scheduleSave();
      }
      return receipt;
    })();
    projectSavePromise=pending;
    try { return await pending; }
    finally { projectSavePromise=null;saving=false; }
  }

  function paintProject(){const service=serviceSet.project,value=service?.controller?.get?.();
    if(value&&conversationProject!==value.projectId)changeConversation(value);
    else conversation.identify(value);
    sceneContent.dataset.sceneConfigured=String(!!value?.workspace?.playground);projectButton.querySelector('span').textContent=value?.name||aiText('未命名项目',"Untitled project");saveState.textContent=saveFooter.textContent=demo?aiText('仅本页有效','Temporary demo'):value?projectStatus:aiText('场景自动保存',"Scene autosave");
    if(value){
      const count=Object.keys(value.files).length;
      projectSummary.replaceChildren(text('strong','',aiText(`${count} 个文件`,`${count} ${count===1?'file':'files'}`)),
        text('span','',aiText(`修订 ${value.revision}`,`Rev. ${value.revision}`)));
    }else projectSummary.textContent=aiText('项目服务未连接','Project unavailable');
    for(const entry of Object.values(projectEntries))entry.disabled=!value||entry.hasAttribute('data-waits-for-model');newFile.disabled=!value;saveCode.disabled=!value||!selectedFile;renderFiles();toolsFooter.textContent=serviceSet.registry?aiText('项目工具已连接',"Project tools connected"):aiText('项目工具未连接',"Project tools unavailable");showSourceRecovery();}
  function renderFiles(){
    const value=serviceSet.project?.controller?.get?.(),files=value?.files ?? {};
    const sameProject=sourceTreeProject===value?.projectId;
    sourceTreeProject=value?.projectId;
    if(!sameProject)fileSearch.value='';
    renderSourceMatches();
    const collapsed=new Set(sameProject?[...fileTree.querySelectorAll('details:not([open])')].map(folder=>folder.dataset.sourceDirectory):[]);
    const scrollTop=sameProject?fileTree.scrollTop:0;
    sourceActions.clear('tree');
    fileTree.replaceChildren();
    fileButtons.clear();
    const catalog=getCatalog();
    const folders=value?sourceFolders(value,id=>catalog.products.find(product=>product.id===id)):[];
    for(const {root,prefix,paths,owners} of folders){
      if(!paths.length&&!root)continue;
      const folder=text('details','v3-source-folder');
      folder.dataset.sourceDirectory=root;
      folder.open=!collapsed.has(root);
      const summary=text('summary'),identity=text('span','v3-source-identity');
      const name=owners.join(' · ')||aiText('已保留 · 无主控','Retained · unassigned');
      identity.append(text('strong','',name),text('small','',prefix));
      if(!owners.length)identity.append(text('small','v3-source-unassigned',aiText('仅编辑','Edit only')));
      summary.append(identity,text('span','v3-source-count',String(paths.length)));
      folder.append(summary);
      fileTree.append(folder);
      for(const path of paths){
        const entry=button(path.slice(prefix.length),'v3-file-entry',/\.h(pp)?$/i.test(path)?'file':'firmware');
        entry.dataset.sourceFile=path;
        entry.title=path;
        entry.setAttribute('aria-label',path);
        entry.setAttribute('aria-pressed',String(path===selectedFile));
        entry.addEventListener('click',()=>void openFile(path).catch(report));
        folder.append(sourceActions.row(entry,path));
        fileButtons.set(path,entry);
      }
    }
    fileTree.scrollTop=scrollTop;
    if(!Object.keys(files).length)fileTree.append(text('p','helper',aiText('尚无源文件。',"No source files yet.")));
    if (selectedFile && Object.hasOwn(files,selectedFile) && !dirtyFile) {
      fileBaseline=files[selectedFile];
      editor.value=fileBaseline;
      editor.disabled=false;
      if (advancedEditor&&(advancedFile!==selectedFile||advancedContent!==fileBaseline)) {
        advancedEditor.openFile(selectedFile,fileBaseline);
        advancedFile=selectedFile;
        advancedContent=fileBaseline;
      }
    } else if (selectedFile&&!Object.hasOwn(files,selectedFile)&&!dirtyFile) {
      clearEditorFile();
    }
  }
  function renderSourceMatches(){
    const query=fileSearch.value.trim();
    sourceActions.clear('search');
    matches.replaceChildren();
    const wasSearching=fileTree.hidden;
    fileTree.hidden=!!query;
    matches.hidden=!query;
    if(!query){
      if(wasSearching)fileButtons.get(selectedFile)?.scrollIntoView({block:'nearest'});
      return;
    }
    const value=serviceSet.project?.controller?.get?.();
    const files={...value?.files};
    if(dirtyFile&&selectedFile)files[selectedFile]=advancedEditor?.getValue?.()??editor.value;
    const result=findProjectSource(files,query);
    const count=String(result.results.length)+(result.truncated?'+':'');
    matches.append(text('p','helper',aiText(`找到 ${count} 处` ,`${count} results`)));
    if(!value||!result.results.length)return;
    const catalog=getCatalog();
    const ownership=sourceMatchLabels(value,id=>catalog.products.find(product=>product.id===id),aiText);
    for(const match of result.results){
      const entry=button(match.path+(match.excerpt?`:${match.line}`:''),'v3-file-entry v3-source-match');
      const {state,label}=ownership(match.path);
      const owner=text('small','v3-source-owner',label);
      owner.dataset.ownership=state;
      entry.append(owner);
      if(match.excerpt)entry.append(text('code','',match.excerpt));
      entry.addEventListener('click',()=>void goToSourceLocation(match).catch(report));
      matches.append(sourceActions.row(entry,match.path,'search'));
    }
  }
  function clearEditorFile(){
    selectedFile=null;fileBaseline=null;editor.value='';editor.disabled=true;
    advancedEditor?.clearFile?.();advancedFile=advancedContent=null;
    fileName.textContent=aiText('未打开源文件','No source file open');fileName.removeAttribute('title');
    sourceStatus.textContent=aiText('从文件列表选择或新建源码','Choose or create source in Files');
    saveCode.disabled=true;
    controller.refreshBuild?.();
  }
  async function openTargetSource({reveal=false}={}){
    const project=serviceSet.project;
    if(!project?.controller?.getTarget)return ensureEditor();
    const id=project.getControllerContext?.()?.id??'primary';
    const target=project.controller.getTarget(id);
    if(selectedFile&&sourceBinding(project.controller.get(),selectedFile,id).controllerId===id){
      if(reveal){dockPanels.open('code');setOverlay(null);}
      return ensureEditor();
    }
    const entry=firmwareEntry(target);
    if(entry)return openFile(entry,{reveal});
    if(dirtyFile)await saveSource({quiet:true});
    if(project.getControllerContext?.()?.id===id)clearEditorFile();
    return ensureEditor();
  }
  async function openFile(path,{reveal=true}={}){
    const project=serviceSet.project;
    if(!project)return false;
    const before=project.controller.get();
    if(!Object.hasOwn(before.files,path))return false;
    if(dirtyFile&&selectedFile!==path){
      try{await saveSource({quiet:true});}catch(error){report(error);return false;}
    }
    const value=project.controller.get();
    if(before.projectId!==value.projectId||!Object.hasOwn(value.files,path))return false;
    const active=project.getControllerContext?.()?.id??'primary';
    const binding=sourceBinding(value,path,active);
    if(!dirtyFile){
      selectedFile=path;fileBaseline=value.files[path];editor.value=fileBaseline;editor.disabled=false;
      if(advancedEditor){advancedEditor.openFile(path,fileBaseline);advancedFile=path;advancedContent=fileBaseline;}
      fileName.textContent=path;fileName.title=path;saveCode.disabled=false;
      sourceStatus.textContent=binding.controllerId
        ?binding.owners.length>1?aiText('共享源码','Shared source'):aiText('源码已载入','Source loaded')
        :aiText('无关联主控 · 仅编辑','Unassigned · edit only');
    }
    if(binding.controllerId&&active!==binding.controllerId)project.selectController?.(binding.controllerId,{focus:false,active:false});
    for(const [name,entry]of fileButtons){
      entry.setAttribute('aria-pressed',String(name===path));
      if(name===path&&entry.closest('details'))entry.closest('details').open=true;
    }
    controller.refreshBuild?.();
    navigation?.changed();
    if(reveal){dockPanels.open('code');setOverlay(null);}
    await ensureEditor();
    return selectedFile===path;
  }
  async function goToSourceLocation(location){
    if(!await openFile(location.path))return false;
    if(advancedEditor)return advancedEditor.goToLocation(location);
    const offset=editor.value.split('\n').slice(0,location.line-1).reduce((sum,line)=>sum+line.length+1,0)+(location.column||1)-1;
    editor.focus();editor.setSelectionRange(offset,offset);return true;
  }
  async function saveSource({quiet=false}={}){if(!dirtyFile||!selectedFile)return;try{const service=projectService();service.controller.apply([{type:'writeFile',path:selectedFile,content:advancedEditor?.getValue?.()??editor.value,expectedContent:fileBaseline}],{expected:service.controller.getContext()});fileBaseline=advancedEditor?.getValue?.()??editor.value;advancedContent=fileBaseline;dirtyFile=false;controller.refreshBuild?.();sourceStatus.textContent=aiText('源码已更新',"Source updated");paintProject();if(!quiet)scheduleSave();}catch(error){sourceStatus.textContent=aiText('保存冲突 · 内容已保留',"Save conflict · Your content is preserved");if(quiet)throw error;report(error);}}
  async function createSourceFile(){
    try{
      await saveSource({quiet:true});
      const service=projectService(),id=service.getControllerContext?.()?.id??'primary';
      const target=service.controller.getTarget(id),expected=service.controller.getContext();
      const identity=service.getControllerContext?.(id)?.name??target.name;
      const root=target.firmware.root||'./';
      const input=await ask(aiText('新建源文件','New source file')+' · '+identity,
        aiText(`相对路径（${root} 下的 main/ 目录）`,`Relative path in ${root} under main/`),defaultSourcePath(target));
      if(!input)return;
      const result=newSourcePath(target,input);
      if(result.error==='invalid')throw new Error(aiText('请在 main/ 下创建 .c、.cpp、.h 或 .hpp 文件，文件名使用英文、数字、下划线或短横线。','Use a .c, .cpp, .h or .hpp path under main/ with letters, numbers, underscores or dashes.'));
      if(result.error==='exists')throw new Error(aiText('该文件已经存在。','This file already exists.'));
      if(id!==(service.getControllerContext?.()?.id??'primary'))throw new Error(aiText('主控已切换，请重新新建文件。','Controller changed. Create the file again.'));
      service.controller.apply([{type:'writeFile',path:result.path,content:'',expectedContent:null}],{expected});
      await openFile(result.path);scheduleSave();
    }catch(error){report(error);}
  }
  async function activateProject(value,revision,reason='open') {
    await saveSource({quiet:true});
    if (agentOperation) await stopAgent('project-changed');
    const service=projectService();
    if (service.activateProject) {
      const before=conversation.version;
      const receipt=await service.activateProject(value,{savedRevision:revision,reason});
      if (receipt?.project) { value=receipt.project; revision=receipt.project.revision; }
      // Opening the current saved project intentionally keeps the live guest.
      // The service skips controller.activate in that case, but old change
      // actions and retry buttons still belong to the previous page visit.
      if(before===conversation.version&&service.controller.get().projectId===value.projectId){
        changeConversation(service.controller.get());
        void refreshCheckpoint();
      }
    } else {
      if (value.scene) await actions.configure?.(value.scene);
      service.controller.activate(value);
    }
    savedRevision=revision;
    selectedFile=null;dirtyFile=false;fileBaseline=null;editor.value='';editor.disabled=true;
    fileName.textContent=aiText('未打开源文件','No source file open');sourceStatus.textContent=aiText('从“文件”选择或新建源码','Open or create source in Files');saveCode.disabled=true;
    advancedEditor?.clearFile?.();advancedFile=advancedContent=null;
    projectStatus=revision===null?aiText('尚未保存',"Not saved"):aiText('已打开项目',"Project opened");
    if (value.workspace?.ui) restoreLayout(value.workspace.ui);
    else showResource({program:'project',build:'controller',simulate:'playground'}[space],{reveal:false});
    fileSearch.value='';
    paintProject();
    if(space==='program')await openTargetSource();
    setOverlay(null);
    void refreshCheckpoint();
  }
  function recoveryAvailable() {
    if (!disposed && !openingProject && !dirtyFile && !transportPending && !agentOperation &&
        ![latestState?.storage,latestState?.sdCard].some(item=>['conflict','error'].includes(item?.status))) return true;
    announce(aiText('未执行恢复。请先保存编辑，检查运行状态和设备存储。','Recovery skipped. Save edits and check the run state and device storage.'),true);
    return false;
  }
  async function copyGuardedBench(projectId) {
    if(pendingModelEdit())return;
    if (!recoveryAvailable() || demo) return;
    const source=projectService().controller.get();
    if (source.projectId!==projectId || source.controllers?.targets?.length>1 || !isOriginalWheelBench(source.system?.plant) ||
        !['configured','ready','error'].includes(latestState?.status)) {
      announce(aiText('实验台已变化，未创建副本。请重新检查项目。','The bench changed. Check the project before making a copy.'),true);
      return;
    }
    let finish;
    try {
      const name=source.name.slice(0,210)+aiText(' · 限位副本',' · Guarded copy');
      const copy=forkProjectDocument({...source,checkpoints:[],
        system:{...source.system,plant:createProductPlantExampleSpec()}},{name});
      finish=beginProjectSwitch(name);
      await activateProject(copy,null,'new');
      await setSpace('build');
      dockPanels.open('sensors');dockPanels.open('motion');setOverlay(null);
      announce(aiText('限位副本已打开。点击“启动”测试车轮。','Guarded copy opened. Press Start to test the wheel.'));
    } catch (error) { report(error); }
    finally { finish?.(); }
  }
  // A later project, edit or run must never inherit an old dialog's
  // permission to restart or switch. Use the normal project runtime path.
  function prepareRunRecovery(failure) {
    if (!failure || failure.code==='WORKER_ERROR' || !serviceSet.project?.controller || demo || openingProject || dirtyFile) return null;
    const origin=currentContext(), source=serviceSet.project.controller.get();
    if (source.controllers?.targets?.length>1) return null;
    const fork=failure.motionFault?.bodyId==='sled' && failure.motionFault.quantity==='speedMps' &&
      isOriginalWheelBench(source.system?.plant);
    if (!fork && !actions.restart) return null;
    return {fork, async run(){
      if (!sameContext(currentContext(),origin) || latestState?.status!=='error' ||
          latestState.lastError?.code!==failure.code || !latestState.firmware) {
        announce(aiText('项目或运行状态已变化。请核对当前项目后再启动。','The project or session changed. Check the current project before starting.'),true);
        return;
      }
      if (fork) return copyGuardedBench(origin.projectId);
      if (!recoveryAvailable()) return;
      transportPending=true;
      runtimeControls.setAttribute('aria-busy','true');
      try { await actions.restart(); }
      catch (error) { report(error); }
      finally { transportPending=false;runtimeControls.removeAttribute('aria-busy'); }
    }};
  }
  async function openSavedProject(item,retryContext=null){
    if(disposed||openingProject||pendingModelEdit())return;
    const service=projectService(),origin=retryContext||currentContext();
    const canRetry=()=>!disposed&&!dirtyFile&&!transportPending&&!agentOperation&&sameContext(currentContext(),origin);
    const changed=aiText('当前项目或编辑状态已变化，请核对后重新选择项目。','The project or editor changed. Review it and choose the project again.');
    if(retryContext&&!canRetry()){announce(changed,true);return;}
    const finish=beginProjectSwitch(item.name||item.projectId);
    let reading=true;
    try{
      const value=await service.store.load(item.projectId);
      if(!value)throw projectError('PROJECT_NOT_FOUND',aiText('项目列表已经变化，请重新选择项目。','The project list changed. Choose the project again.'));
      if(disposed)return;
      if(currentContext().projectId!==origin.projectId||retryContext&&!canRetry())throw projectError('STALE_CONTEXT',changed);
      reading=false;
      await activateProject(value,value.revision);
    }catch(error){
      // Only retry an initial read, before any activation side effects. The
      // button reads the latest stored value. Never replay a cached project.
      if(!reading){report(error);return;}
      const temporary=['STORAGE_FAILED','STORAGE_UNAVAILABLE'].includes(error?.code);
      const retryOpen=temporary&&canRetry()?()=>openSavedProject(item,origin):null;
      const explanation=temporary?aiText('浏览器未能读取目标项目。请检查当前项目，再重试打开。','The browser could not read the selected project. Check the active project and try opening it again.')
        :['STORAGE_CORRUPT','INVALID_PROJECT'].includes(error?.code)?aiText('项目数据未通过完整性检查。请保留现有数据，核对可用的项目备份。','The project failed its integrity check. Keep the stored data and check your backups.')
        :error?.code==='PROJECT_NOT_FOUND'&&item.fromLink?aiText('此浏览器中找不到链接指向的项目，已保留当前项目。请在原浏览器打开，或导入项目 ZIP。','The linked project was not found here. Your current project has been kept. Use the original browser or import a project ZIP.')
        :error?.code==='STALE_CONTEXT'?changed:null;
      onError(error,{kind:'project-read',explanation,retryOpen});
    }finally{finish();}
  }
  async function projectAction(action) {
    if((['new','copy','lap-example','example','exit'].includes(action)||demo&&action==='save')&&pendingModelEdit())return;
    let finish;
    try {
      const service=projectService();
      if(action==='exit'){
        win.location.assign(workbenchEntry(win.location.href));
      }else if(action==='link'){
        const receipt=await saveProject({wait:true});
        if(!receipt?.persistent){
          announce(aiText('当前项目仅本页有效，请下载项目 ZIP。','This project is temporary. Download a project ZIP instead.'),true);
          return;
        }
        const url=viewUrl(editionEntry(win.location.href,'pro'),currentView());
        try{
          await win.navigator.clipboard.writeText(url);
          announce(aiText('视图链接已复制，仅限此浏览器。跨设备请用“分享”或下载项目 ZIP。','View link copied for this browser. Use Share or download the ZIP for other devices.'));
        }catch{
          announce(aiText('浏览器未允许复制，请从地址栏复制当前链接。','Copy the current link from the address bar. Clipboard access was denied.'),true);
        }
      }else if(demo&&action==='save'){
        const project=service.controller.get();
        const route=controller.playground?.lap?.status().scenarioId??project.workspace.playground?.scenarioId??demo.scenarioId??'circle-lap';
        const suggestedName=demo.runLap?'Stackoma V6 · '+lapTitle({scenarioId:route},aiText):project.name;
        const name=await ask(aiText('另存为项目并打开','Save and open a copy'),aiText('项目名称','Project name'),suggestedName);
        if(!name)return;
        finish=beginProjectSwitch(name);
        if(agentOperation)await stopAgent('project-changed');
        await saveProject({wait:true});
        await service.saveDemoCopy(name);
        win.location.assign(workbenchEntry(win.location.href));
      }else if (action==='import') {
        importInput.click();
      } else if (action==='example') {
        finish=beginProjectSwitch('Stackoma V6');
        const value=await service.openExample();
        await activateProject(value,value.revision,'example');
      } else if (action==='new'||action==='copy'||action==='lap-example') {
        const project=service.controller.get(),context=service.getControllerContext?.();
        const request=action==='lap-example'?{starter:'stackoma-v6',name:aiText('Stackoma V6 道路测试','Stackoma V6 road tests')}:await chooseProjectStarter({text,button,labelledInput,tr:aiText,project,catalog:getCatalog(),
          productId:context?.productId??project.scene?.productId,copy:action==='copy'});
        if(!request)return;
        finish=beginProjectSwitch(request.name);
        if(service.controller.getContext().projectId!==project.projectId)throw Error(aiText('项目已切换，请重新新建。','Project changed. Start again.'));
        if(agentOperation)await stopAgent('project-changed');
        await saveSource({quiet:true});
        if(request.starter==='copy'||action==='lap-example')await saveProject({wait:true});
        const result=await service.createStarter(request);
        await activateProject(result.project,result.project.revision,'new');
        if(action==='lap-example')await setSpace('simulate');
        if(request.starter==='blank'){
          await setSpace('program');
          if(band!=='mobile')dockPanels.open('build-output');
          dockPanels.open('code');setOverlay(null);
        }
        if(request.starter==='seeed-xiao-robot-kit')await showKitAssembly();
        if(request.starter==='servo-bench'){
          await setSpace('build');
          showResource('accessories',{reveal:false});
          dockPanels.open('sensors');dockPanels.open('motion');setOverlay(null);
        }
      } else if (action==='open') {
        const projects=await service.store.list();
        if (!projects.length) {
          announce(aiText('当前浏览器尚无已保存项目。','This browser has no saved projects.'));
          return;
        }
        const dialog=text('dialog','v3-dialog');
        dialog.append(text('h2','',aiText('打开项目','Open project')));
        for (const item of projects) {
          const entry=service.store.info?.().persistent
            ?text('a','v3-project-choice',item.name||item.projectId)
            :button(item.name||item.projectId,'v3-project-choice');
          if(entry.tagName==='A')entry.href=viewUrl(editionEntry(win.location.href,'pro'),{projectId:item.projectId});
          entry.setAttribute('aria-label',item.name||item.projectId);
          if(item.projectId===service.controller.getContext().projectId)entry.setAttribute('aria-current','page');
          const metadata=[item.projectId===service.controller.getContext().projectId?aiText('当前项目','Active'):null,
            new Date(item.updatedAt).toLocaleString(aiLanguage?'en':'zh-CN'),aiText('修订 ','Revision ')+item.revision];
          entry.append(text('small','v3-muted',metadata.filter(Boolean).join(' · ')));
          entry.addEventListener('click',event=>{
            if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.button!==0)return;
            event.preventDefault();
            // Dismissing the picker cannot cancel an in-flight activation.
            if(openingProject||!dialog.open)return;
            dialog.close();
            void openSavedProject(item);
          });
          dialog.append(entry);
        }
        const close=button(aiText('关闭','Close'),'v3-button');
        close.addEventListener('click',()=>dialog.close());
        dialog.append(close);
        dialog.addEventListener('close',()=>dialog.remove(),{once:true});
        document.body.append(dialog);
        dialog.showModal();
      } else if (action==='save') {
        const receipt=await saveProject();
        if (receipt) {
          announce(receipt.persistent===false
            ? aiText('项目仅保存在本次会话。','The project was saved for this session.')
            : aiText('项目已保存。','Project saved.'));
        }
      } else if (action==='rename') {
        const name=await ask(aiText('重命名项目','Rename project'),aiText('项目名称','Project name'),service.controller.get().name);
        if (name) {
          service.controller.apply([{type:'rename',name}],{expected:service.controller.getContext()});
          scheduleSave();
        }
      } else if (action==='export') {
        await downloadProject({persist:true});
      } else if (action==='manual') {
        await downloadManual();
      }
    } catch (error) {
      report(error);
    }finally{finish?.();}
  }
  async function createManualFile({checkCurrent=()=>{},flushSource=true}={}){
    modelDownload?.assertReady();
    if(flushSource)await saveSource({quiet:true});checkCurrent();
    const service=projectService(),context=service.controller.getContext();
    const current=()=>{checkCurrent();if(!sameContext(context,service.controller.getContext()))throw new Error(aiText('项目在导出期间发生变化，请重新导出。','The project changed during export. Please export again.'));};
    const [{createProjectManual},threeModuleSource,threeCoreSource]=await Promise.all([
      import('./project-manual.js'),
      fetch(new URL('../vendor/three.module.min.js',import.meta.url)).then(response=>{if(!response.ok)throw Error('Three module unavailable');return response.text();}),
      fetch(new URL('../vendor/three.core.min.js',import.meta.url)).then(response=>{if(!response.ok)throw Error('Three core unavailable');return response.text();}),
    ]);
    current();const value=service.controller.get(),catalog=getCatalog(),parts={},controllers={};
    for(const model of value.models||[])for(const part of model.kind==='imported-mesh'?model.nodes:model.parts){
      const edited=model.placements?.find(entry=>entry.nodeId===part.id);
      parts[`${model.id}/${part.id}`]=edited?.name||part.name||part.id;
    }
    for(const target of service.listTargets())controllers[target.id]=catalog.products.find(product=>product.id===target.productId)?.name||target.name||target.id;
    const visual=sceneView.getManualVisual?.({parts,controllers})||null;
    current();return createProjectManual({project:value,catalog,visual,threeModuleSource,threeCoreSource,locale:document.documentElement.lang});
  }
  async function downloadManual({checkCurrent=()=>{},flushSource=true}={}){
    const file=await createManualFile({checkCurrent,flushSource});checkCurrent();
    const url=URL.createObjectURL(file.blob),link=text('a');link.href=url;link.download=file.filename;link.click();win.setTimeout(()=>URL.revokeObjectURL(url),1000);
    announce(aiText('HTML 说明书已导出，可离线打开。','HTML manual exported for offline use.'));
    return {filename:file.filename,bytes:file.blob.size,...file.summary};
  }
  async function downloadProject({persist=false,zipOnly=false,checkCurrent=()=>{}}={}) {
    const service=projectService();
    if (persist) {
      await saveSource({quiet:true});
      await saveProject();
    }
    checkCurrent();
    const value=service.controller.get();
    const zip=typeof service.exportZip==='function';
    if (zipOnly && !zip) throw new Error(aiText('项目 ZIP 导出尚未就绪。','Project ZIP export is unavailable.'));
    const payload=zip ? await service.exportZip(value)
      : await (service.exportBundle?.(value) ?? service.store.exportBundle?.(value) ?? service.exportProject(value));
    checkCurrent();
    const blob=payload instanceof Blob ? payload : new Blob([payload],{type:zip?'application/zip':'application/json'});
    const url=URL.createObjectURL(blob),link=text('a');
    const filename=(value.name.replace(/[^\p{L}\p{N}_.-]+/gu,'-')||'aiesp')+(zip?'.aiesp.zip':'.aiesp.json');
    link.href=url;
    link.download=filename;
    link.click();
    win.setTimeout(()=>URL.revokeObjectURL(url),1000);
    return {filename,bytes:blob.size,projectId:value.projectId,revision:value.revision};
  }
  async function viewDevice({mode,front=false}) {
    dockPanels.open('device');
    showStage('device');
    setOverlay(null);
    if (mode) {
      if(actions.setDeviceMode)await actions.setDeviceMode(mode);
      else sceneView.setMode(mode);
      // Commit the presentation before returning a successful tool receipt.
      // A reload immediately afterward must restore the same canvas.
      await saveProject({wait:true});
    }
    if (front) sceneView.resetView();
    // Moving the viewer out of a hidden dock updates its size on the next
    // layout pass. Never report success from the selected button alone.
    await new Promise(resolve=>win.setTimeout(resolve,0));
    sceneView.resize();
    const actual=sceneView.getRenderedMode();
    if(activeStage!=='device'||!actual||mode&&mode!==actual)throw projectError('DEVICE_VIEW_UNAVAILABLE',
      aiText('设备画面尚未显示。请检查模型是否已加载、设备是否有屏幕。','No device view is visible. Check that the model is loaded and the device has a display.'));
    return {space,panel:'device',mode:actual,verified:true,view:sceneView.getPageView()};
  }
  function ask(title,label,initial=''){return new Promise(resolve=>{const dialog=text('dialog','v3-dialog v3-input-dialog'),form=text('form'),field=labelledInput(label,{value:initial}),actionsRow=text('div','v3-dialog-actions'),cancel=button(aiText('取消',"Cancel"),'v3-button'),accept=button(aiText('确定',"Confirm"),'v3-button v3-primary');field.input.required=true;field.input.maxLength=240;accept.type='submit';actionsRow.append(cancel,accept);form.append(text('h2','',title),field.root,actionsRow);dialog.append(form);let result=null;cancel.addEventListener('click',()=>dialog.close());form.addEventListener('submit',event=>{event.preventDefault();if(field.input.reportValidity()){result=field.input.value.trim();dialog.close();}});dialog.addEventListener('close',()=>{dialog.remove();resolve(result);},{once:true});document.body.append(dialog);dialog.showModal();field.input.focus();field.input.select();});}
  function paintAiTab(){navigation?.changed();for(const tab of aiTabs.children)tab.setAttribute('aria-selected',String(tab.dataset.aiTab===activeAiTab));for(const [id,view]of Object.entries(aiViews))view.hidden=id!==activeAiTab;}
  function setAiProgress(status,message,code,feedback){
    aiProgress.dataset.aiStatus=status;
    if (code) aiProgress.dataset.errorCode=code;
    else delete aiProgress.dataset.errorCode;
    if (progressLabel.textContent!==message) progressLabel.textContent=message;
    if(feedback&&agentOperation&&!agentOperation.requestNotice){
      // Keep a separate safe diagnostic next to each rejected attempt. The
      // error event and the final session result may describe the same POST.
      const notice=text('details','v3-request-fields');
      const summary=text('summary','',[feedback.http,feedback.param,taskTime.format(Date.now())].filter(Boolean).join(' · '));
      notice.append(summary,text('div','',feedback.message));
      if(feedback.mode)notice.append(text('div','',aiText('响应方式 · ','Response mode · ')+feedback.mode));
      if(feedback.sent.length)notice.append(text('strong','',aiText('本次请求字段','Request fields')),text('code','',feedback.sent.join(' · ')));
      notice.addEventListener('toggle',()=>{if(notice.open)notice.scrollIntoView({block:'nearest'});});
      aiViews.chat.append(notice);
      agentOperation.requestNotice=true;
    }
    const thinkingHelp=feedback?.target==='thinking';
    const imageHelp=feedback?feedback.target==='image':/^MODEL_IMAGE_HTTP_/.test(code);
    const usageHelp=code==='TURN_BUDGET'||code==='TOKEN_BUDGET';
    const compilerHelp=status==='unverified'&&agentOperation&&!agentOperation.builds&&needsBuild(agentOperation)&&
      serviceSet.registry?.available?.('firmware_build')===false;
    connectionHelp.hidden=!compilerHelp&&(status!=='failed'||(!usageHelp&&!imageHelp&&!thinkingHelp&&code!=='MODEL_NETWORK_OR_CORS'&&code!=='MODEL_TOOL_FORMAT'));
    connectionHelp.dataset.target=usageHelp?'usage':imageHelp?'image':thinkingHelp?'thinking':'connection';
    connectionHelp.textContent=usageHelp?aiText('查看任务用量','View task usage'):imageHelp?aiText('调整截图发送设置','Screenshot settings'):thinkingHelp?aiText('检查思考设置','Check thinking settings'):aiText('排查连接与跨域','Troubleshoot connection and CORS');
    if(compilerHelp){
      connectionHelp.dataset.target='compiler';
      connectionHelp.textContent=aiText('连接编译宿主','Connect compiler');
    }else if(feedback?.target==='compatibility'){
      connectionHelp.hidden=false;
      connectionHelp.dataset.target='compatibility';
      connectionHelp.dataset.field=feedback.field;
      connectionHelp.textContent=aiText('调整兼容参数','Adjust compatibility options');
    }else if(feedback?.target==='model'||code==='MODEL_TOOL_FORMAT'){
      connectionHelp.hidden=false;
      connectionHelp.dataset.target='model';
      connectionHelp.textContent=aiText('模型设置','Model settings');
    }
    aiProgress.hidden=!message;
  }
  function paintAgentClock() {
    progressTime.textContent=agentStartedAt ? `${Math.max(0,Math.floor((Date.now()-agentStartedAt)/1000))} s` : '';
  }
  function showAgentError(code,message,diagnostic){
    const feedback=requestFeedback(code,diagnostic,aiText,getCompatibility());
    let detail=AGENT_ERRORS[code]?.[aiLanguage] || message || (code?.startsWith('MODEL_HTTP_')
      ? aiText('模型服务器请求失败。','The model server rejected the request.')
      : aiText('任务失败。','The task failed.'));
    if(code?.startsWith('MODEL_IMAGE_HTTP_'))detail=aiText('模型服务拒绝了带图片的请求。请检查模型是否支持图片、工具调用及当前图片大小。','The server rejected a request with images. Check vision support, tool support and image size.');
    if(code==='MODEL_NETWORK_OR_CORS')detail=connectionGuide.failure();
    if(feedback)detail=feedback.message;
    if(code==='EMPTY_MODEL_RESPONSE'&&agentOperation?.lapChecked)detail=aiText('已检查路线测试条件。模型未返回说明，请查看上方工具结果。','The readiness check finished. The model returned no summary. See the tool result above.');
    if(code==='EMPTY_MODEL_RESPONSE'&&agentOperation?.lap)detail=lapTitle(agentOperation.lap,aiText)+
      aiText('已通过并停稳。模型未返回说明，请查看上方实测结果。',' passed and the car stopped. The model returned no summary. See the measurements above.');
    if(code==='REPEATED_CAPTURE_FAILURE'&&agentOperation?.lastCaptureError)detail=aiText('已停止重复截图。','Stopped repeated captures. ')+agentOperation.lastCaptureError;
    setAiProgress('failed',code ? `${bounded(detail,300)} · ${code}` : bounded(detail,300),code,feedback);
  }
  function toolDetails(title,value) {
    const body=JSON.stringify(value,null,2) || '{}';
    const block=text('div','v3-task-detail');
    const short=body.length>6000 ? body.slice(0,6000)+'\n…' : body;
    const pre=text('pre','',short);
    block.append(text('strong','',title),pre);
    // Keep routine receipts inspectable even when escaped serial data or
    // source lines exceed the preview. Do not retain arbitrarily large dumps.
    if(body.length>6000&&body.length<=65536){
      const toggle=button(aiText('查看完整记录','Show full record'),'v3-button v3-quiet');
      toggle.setAttribute('aria-expanded','false');
      toggle.addEventListener('click',()=>{
        const full=toggle.getAttribute('aria-expanded')!=='true';
        pre.textContent=full?body:short;
        toggle.setAttribute('aria-expanded',String(full));
        toggle.textContent=full?aiText('收起记录','Show preview'):aiText('查看完整记录','Show full record');
      });
      block.append(toggle);
    }else if(body.length>65536)block.append(text('small','',aiText('记录较长，仅显示前 6000 个字符','Large record, showing the first 6000 characters')));
    return block;
  }
  // Keep the simulator's measurements next to the final reply even when the
  // model rounds a value incorrectly or returns no text. Never parse its prose.
  function showLapResult({lap,lapTask,lapPhoto}){
    if(!lap||!lapTask?.calls[0].row.isConnected)return;
    const image=lapPhoto&&getImage(lapPhoto);
    // A pause can show the measured lap before the requested course photo.
    // Update that same trial on resume, never a different lap in this chat.
    if(lapTask.receipt&&(!image||lapTask.receipt.querySelector('img')))return;
    const card=text('figure','v3-lap-receipt');
    const heading=text('figcaption');
    const trial=Number.isInteger(lap.trialId)?' #'+lap.trialId:'';
    card.dataset.scenario=lap.scenarioId??'circle-lap';
    heading.append(text('strong','',lapTitle(lap,aiText)+aiText('实测',' result')+trial),
      text('span','',aiText('四轮停稳','Wheels stopped')));
    const readings=text('dl');
    for(const [label,value] of lapReadings(lap,aiText)){
      const cell=text('div');
      cell.append(text('dt','',label),text('dd','',value));readings.append(cell);
    }
    card.append(heading,readings);
    if(image?.startsWith('data:image/jpeg;base64,')){
      const save=text('a'),thumb=text('img');
      const photographed=lap.scenarioId==='road-series'?lap.results.at(-1):lap;
      thumb.alt=lapTitle(photographed,aiText)+aiText('测试区',' course');thumb.src=image;
      save.href=image;save.download='aiesp-lap-'+photographed.trialId+'.jpg';
      save.append(thumb,text('span','',aiText('保存场地照片','Save course photo')));
      card.append(save);
    }
    lapTask.receipt?.remove();
    lapTask.receipt=card;
    aiViews.chat.append(card);
  }
  function sealAgentText(){
    if(markdownReply?.element.isConnected){
      if(markdownRenderer)markdownRenderer(markdownReply.element,markdownReply.text,{locale:document.documentElement.lang,streaming:false});
      else markdownReply.element.textContent=markdownReply.text;
    }
    markdownReply=null;
    agentOutput=null;
    activeResponseId=null;
  }
  function paintAgentText({streaming=true,output}={}){
    const transcript=bounded(output ?? responseText.get(activeResponseId) ?? '',32000);
    if (!transcript) {
      agentOutput?.remove();
      agentOutput=null;
      markdownReply=null;
      return;
    }
    if (!agentOutput) {
      agentOutput=text('div','v3-message v3-message-assistant');
      aiViews.chat.append(agentOutput);
      if(activeResponseId)responseElements.set(activeResponseId,agentOutput);
    }
    if(!markdownRenderer)agentOutput.textContent=transcript;
    markdownReply={element:agentOutput,text:transcript,streaming};
    if (!markdownFrame) markdownFrame=win.requestAnimationFrame(()=>{
      markdownFrame=0;
      const reply=markdownReply;
      if (disposed || !reply?.element.isConnected) return;
      if (markdownRenderer) markdownRenderer(reply.element,reply.text,{locale:document.documentElement.lang,streaming:reply.streaming});
      else reply.element.textContent=reply.text;
      aiBody.scrollTop=aiBody.scrollHeight;
    });
    if (!markdownLoad) {
      markdownLoad=import('./agent/chat-markdown.js').then(({renderChatMarkdown})=>{
        markdownRenderer=renderChatMarkdown;
        const reply=markdownReply;
        if (!disposed && reply?.element.isConnected) {
          renderChatMarkdown(reply.element,reply.text,{locale:document.documentElement.lang,streaming:reply.streaming});
        }
      },()=>{markdownLoad=null;});
    }
  }
  // Rebuild status and match live lap cards from prior receipts on resume.
  // Never execute an earlier tool or recreate a previous runtime from a receipt.
  function recordTaskWork(operation,result,task,check=checkEvidence(result,aiText)){
    const captureError=CAPTURE_ERRORS[result?.error?.code]?.[aiLanguage];
    if(!operation||!result)return captureError;
    if(task){
      operation.lastCaptureError=captureError;
      operation.lapChecked=result?.ok&&result.name==='playground_lap_status'&&result.value?.stage==='idle';
      // A rejected duplicate request cannot invalidate the preceding measured
      // result. A new run, including an interrupted one, always supersedes it.
      if(result?.name==='playground_lap_run'&&result.error?.code!=='DRIVE_NOT_REQUESTED'){
        operation.lap=result.ok&&confirmedLap(result.value)?result.value:null;
        operation.lapTask=task;
        operation.lapPhoto=null;
      }
      if(operation.lap&&result?.ok&&result.name==='playground_capture'){
        const frame=result.value,last=controller.playground?.lap?.status?.();
        const lastTrial=s=>s?.scenarioId==='road-series'?s.results?.at(-1):s;
        const expected=lastTrial(operation.lap),actual=lastTrial(last);
        if(frame?.id==='course'&&frame.framing==='active-test-area'&&frame.scenarioId===expected?.scenarioId&&
            confirmedLap(last)&&last.scenarioId===operation.lap.scenarioId&&Number.isInteger(expected?.trialId)&&
            actual?.scenarioId===expected.scenarioId&&actual.trialId===expected.trialId)operation.lapPhoto=frame.frameId;
      }
    }
    recordCheck(operation,result,check);
    operation.parts?.record(result);
    recordSourceStep(operation,result);
    recordFirmwareStep(operation,result);
    return captureError;
  }
  function changeConversation(project){
    if(agentOperation){
      agentOperation.expired=true;
      agentOperation.cancelled=true;
      markPendingTools();
    }
    closeRecovery?.();closeRecovery=null;
    sealAgentText();
    responseText.clear();
    responseElements.clear();
    journal.activate(project.projectId);
    if(!openingProject)journal.event({type:'state',state:latestState});
    conversationProject=project.projectId;
    conversation.activate(project);
    lastSessionTicket=agentDiscovery=agentTiming=resumeRecord=null;
    agentStartedAt=0;
    usage.update();
    pauseTask.disabled=stop.disabled=true;
    paintAgentClock();
    setAiProgress('idle','');
    aiBody.scrollTop=0;
  }
  function onAgentEvent(event){
    if(disposed||!agentBusy||!conversation.current(agentOperation?.ticket)||
        !acceptsAgentEvent(agentOperation,event,currentContext().projectId))return;
    if(event.type==='model_timing'&&agentBusy&&agentTiming){
      agentTiming.requests++;
      agentTiming.modelMs+=event.elapsedMs;
      paintAgentTiming();
      return;
    }
    if(event.type==='tool_discovery'){
      agentDiscovery={turn:event.turn,providerTools:event.providerTools,registeredTools:event.registeredTools,schemaBytes:event.schemaBytes,fullSchemaBytes:event.fullSchemaBytes};return;
    }
    if(event.type==='model_revision'&&agentBusy){
      aiViews.chat.append(text('div','v3-model-continued',aiText('已保留模型修改。源码未变，继续当前任务。','Model edits kept. Source unchanged, continuing this task.')));
    } else if (event.type==='state' && agentBusy) {
      if (event.state.phase==='model' && event.state.status==='running') setAiProgress('waiting',aiText('正在等待模型响应…','Waiting for the model…'));
    } else if (event.type==='model_activity' && agentBusy) {
      if (event.phase==='thinking') {
        const off=getThinkingMode()!=='default';
        if(off&&agentOperation)agentOperation.thinkingObserved=true;
        setAiProgress('thinking',off?aiText('已请求关闭思考，服务仍在返回思考状态…','Thinking was requested off. The service is still reporting thinking…'):aiText('模型正在思考…','The model is thinking…'));
      }
      else if (event.phase==='responding') setAiProgress('writing',aiText('正在接收回复…','Receiving a response…'));
      else if (event.phase==='waiting') setAiProgress('waiting',aiText('正在等待模型响应…','Waiting for the model…'));
    } else if (event.type==='text' && agentBusy) {
      setAiProgress('writing',aiText('正在回复…','Writing a response…'));
      const requestId=event.requestId || 'response';
      if(activeResponseId!==requestId){
        sealAgentText();
        activeResponseId=requestId;
        agentOutput=responseElements.get(requestId)||null;
      }
      responseText.set(requestId,bounded((responseText.get(requestId) || '')+(event.delta??event.text??''),32000));
      paintAgentText();
    } else if (event.type==='text_reset' && agentBusy) {
      const requestId=event.requestId || 'response';
      responseText.delete(requestId);
      responseElements.get(requestId)?.remove();
      responseElements.delete(requestId);
      if(activeResponseId===requestId){agentOutput=null;markdownReply=null;}
    } else if (event.type==='tool_start' && agentBusy) {
      const name=bounded(event.call?.name,100);
      const label=AGENT_TOOL_LABELS[name]?.[aiLanguage] || name;
      setAiProgress('tool',`${label}…`);
      const startedAt=Number.isFinite(event.at) ? event.at : Date.now();
      sealAgentText();
      const makeCall=inline=>{
        const row=text('details','v3-task-row'+(inline?' v3-inline-tool':''));
        const summary=text('summary','v3-task-summary');
        const title=text('span','v3-task-label',label);
        title.title=name;
        const source=text('span','v3-tool-source',event.local?aiText('本地','Local'):'AI');
        const state=text('span','v3-tool-state',aiText('执行中','Running'));
        const time=text('time','v3-task-time',taskTime.format(startedAt));
        time.dateTime=new Date(startedAt).toISOString();
        summary.append(source,title,state,time);
        row.append(summary,toolDetails(aiText('工具参数','Tool arguments'),event.call?.arguments));
        row.dataset.taskStatus='running';
        row.dataset.toolName=name;
        row.dataset.operationSource=event.local?'local':'ai';
        return {row,time,state};
      };
      const previous=conversation.get(event.requestId);
      if(previous?.ticket===agentOperation.ticket)return;
      const target=event.controllerContext??agentOperation.controllerContext;
      const inline=makeCall(true),log=makeCall(false);
      for(const call of [inline,log]){
        call.row.dataset.projectId=conversationProject;
        if(target?.name)call.time.after(text('span','v3-tool-target',
          aiText('任务主控','Task target')+' · '+[target.name,target.id].filter(Boolean).join(' · ')));
      }
      aiViews.chat.append(inline.row);
      aiViews.tasks.append(log.row);
      toolsEmpty.hidden=true;
      conversation.remember(event.requestId,{calls:[inline,log],startedAt,ticket:agentOperation.ticket,eventScope:event.eventScope});
    } else if (event.type==='tool_result') {
      const task=conversation.get(event.requestId);
      // A result without a scope cannot settle a scoped request with a reused ID.
      // Legacy integrations that emit both events unscoped still work.
      if (task?.ticket===agentOperation.ticket&&task.eventScope===event.eventScope&&!task.settled) {
        task.settled=true;
        const {result}=event;
        const observed=checkEvidence(result,aiText);
        const captureError=recordTaskWork(agentOperation,result,task,observed);
        const end=Number.isFinite(event.at) ? event.at : Date.now();
        const elapsed=Math.max(0,end-task.startedAt);
        if(agentBusy&&agentTiming){
          agentTiming.tools++;
          agentTiming.toolMs+=elapsed;
          paintAgentTiming();
        }
        for(const call of task.calls){
          call.row.dataset.taskStatus=result?.ok ? 'complete' : 'error';
          call.row.dataset.stage=result?.stage || '';
          call.state.textContent=result?.ok ? aiText('完成','Done') : aiText('失败','Failed');
          const toolName=call.row.dataset.toolName;
          if(result?.ok&&result.value?.files?.length&&result.value.files.every(file=>file.readBack===true)){
            call.time.after(text('span','v3-task-evidence',aiText('已读回项目文件，内容一致','Project files read back and matched')));
          }
          const evidence=partEvidence(result,aiText);
          if(evidence){
            const line=text('span','v3-task-evidence',evidence.label);
            const chip=color=>{
              const swatch=text('span','v3-part-swatch');
              swatch.style.backgroundColor=color;
              swatch.setAttribute('aria-hidden','true');
              return swatch;
            };
            if(evidence.dimensions)line.append(text('span','v3-part-link',evidence.dimensions));
            if(evidence.swatch)line.append(chip(evidence.swatch),evidence.swatch);
            for(const {color,ids} of evidence.groups.slice(0,4)){
              const row=text('span','v3-part-colors');
              const names=ids.slice(0,4).join(aiText('、',', '))+(ids.length>4?' …':'');
              row.append(chip(color),color+' · '+(names.length>64?bounded(names,63)+'…':names));
              line.append(row);
            }
            if(evidence.groups.length>4)line.append(text('span','v3-part-link',aiText('展开查看全部颜色','Expand for all colors')));
            line.append(text('span','v3-part-link',evidence.binding));
            call.time.after(line);
          }
          if(result?.ok&&toolName==='model_mesh_color'&&result.value?.parts?.length){
            const parts=result.value.parts,color=parts[0].color;
            const names=parts.slice(0,6).map(part=>bounded(part.name,60)).join(aiText('、',', '));
            call.state.textContent=aiText('已修改 '+parts.length+' 个部件',parts.length+' parts updated');
            const evidence=[names+(parts.length>6?'…':'')];
            if(!result.value.opacityOnly)evidence.push(color?.toUpperCase()||aiText('颜色随原材质','Color inherited'));
            const opacity=parts[0].opacity;
            if(opacity!==undefined&&parts.every(part=>part.opacity===opacity))
              evidence.push(opacity===null?aiText('不透明度随原材质','Opacity inherited'):
                aiText('不透明度 ','Opacity ')+Math.round(opacity*100)+'%');
            call.time.after(text('span','v3-task-evidence',evidence.join(' · ')));
          }
          if(observed?.status)call.row.dataset.taskStatus=observed.status;
          if(observed?.state)call.state.textContent=observed.state;
          if(observed?.note)call.time.after(text('span','v3-task-evidence',observed.note));
          if(result?.ok&&toolName==='playground_lap_run'){
            const lap=result.value;
            const interrupted=lap?.stage==='interrupted';
            call.row.dataset.taskStatus=confirmedLap(lap)?'complete':interrupted?'interrupted':'error';
            call.state.textContent=confirmedLap(lap)?aiText('通过','Passed'):interrupted?(lap.stopped?aiText('已中止并停稳','Stop confirmed'):aiText('已中止','Interrupted')):aiText('未通过','Not passed');
          }
          if(result?.ok&&['playground_lap_status','playground_lap_run'].includes(toolName)){
            call.time.after(...lapEvidence(result.value,aiText).map(note=>text('span','v3-task-evidence',note)));
          }
          call.time.textContent=taskTime.format(task.startedAt)+' · '+elapsedLabel(elapsed);
          if(result?.ok&&toolName==='run_read'){
            for(const port of GUEST_SERIAL_PORTS){
              const serial=result.value?.serial?.[port];
              if(typeof serial!=='string'||!serial.trim())continue;
              const recent=serial.trimEnd().split(/\r?\n/).slice(-3).join('\n').slice(-360);
              const sample=text('div','v3-task-detail v3-serial-sample');
              sample.append(text('strong','',aiText('最近采样 · ','Recent sample · ')+port.toUpperCase()),text('pre','',recent));
              call.row.append(sample);
            }
          }
          call.row.append(toolDetails(result?.ok ? aiText('工具结果','Tool result') : aiText('错误详情','Error details'),
            result?.ok ? {stage:result.stage,result:result.value} : result?.error));
          if(captureError)call.row.querySelector('summary').after(text('p','v3-capture-note',captureError));
          if(result?.ok&&['run_capture','workbench_capture','playground_capture'].includes(call.row.dataset.toolName)){
            const image=getImage(result.value?.frameId);
            if(image){
              const img=text('img','v3-tool-preview');
              img.alt=aiText('仿真截图','Simulation screenshot');
              img.loading='lazy';
              img.src=image;
              call.row.querySelector('summary').after(img);
            }
          }
        }
      }
    } else if (event.type==='usage') {
      usage.update(event);
    } else if (event.type==='error' && agentBusy) {
      if(event.retryable&&event.code==='INVALID_TOOL_CALL')setAiProgress('waiting',
        aiText('本轮参数格式有误，正在请模型重新生成…','Asking the model to correct the tool arguments…'),event.code);
      else if (event.retryable) setAiProgress('waiting',aiText('正在重试模型请求…','Retrying the model request…')+(event.code?' · '+event.code:''),event.code);
      else showAgentError(event.code,event.error?.message || event.message,event.diagnostic);
    }
    aiBody.scrollTop=aiBody.scrollHeight;
  }
  async function refreshCheckpoint(){
    const context=currentContext(),version=conversation.version,read=++checkpointRead;
    const current=()=>!disposed&&read===checkpointRead&&version===conversation.version&&sameContext(context,currentContext());
    try {
      const record=await checkpointStore.peek(context);
      if(current()){
        resumeRecord=record;
        if (!agentBusy) {
          const resumable=!!record?.resumable;
          pauseTask.querySelector('span').textContent=resumable ? aiText('继续任务','Resume task') : aiText('暂停任务','Pause task');
          pauseTask.disabled=stop.disabled=!resumable;
          if(record?.tokenPause&&aiProgress.hidden){
            usage.update(record.tokenPause);
            setAiProgress('paused',usagePauseMessage(record.tokenPause));
          }
        }
      }
    } catch {
      if(current())resumeRecord=null;
    }
  }
  function getAgentState(){
    const sessionState=lastSessionTicket&&conversation.current(lastSessionTicket)?agentSession?.state:null;
    const live=sessionState&&(!sessionState.context||sessionState.context.projectId===currentContext().projectId);
    const state={...(live?sessionState:{status:'idle',phase:'idle'}),timing:agentTiming?{...agentTiming}:null,toolDiscovery:agentDiscovery?structuredClone(agentDiscovery):null};
    const status=aiProgress.dataset.aiStatus;
    if(!live&&['cancelled','completed','error'].includes(status))state.status=status;
    if(agentBusy&&!agentOperation?.expired&&(!live||state.status==='completed'))state.status='running';
    if(!agentBusy&&['interrupted','unverified','edited','build_checked'].includes(status)){
      state.status=status;state.output=progressLabel.textContent;
      if(aiProgress.dataset.errorCode)state.error={code:aiProgress.dataset.errorCode};
    }
    if(!agentBusy&&resumeRecord?.resumable&&sameContext(resumeRecord.context,currentContext())){
      state.status='paused';state.phase='idle';state.context=structuredClone(resumeRecord.context);
      if(resumeRecord.tokenPause)state.usage=structuredClone(resumeRecord.tokenPause.usage);
    }
    return state;
  }
  async function stopAgent(reason) {
    const active=agentOperation,paused=active?null:resumeRecord,version=conversation.version;
    checkpointRead++;
    if (active) {
      active.cancelled=true;
      active.canPause=false;
      pauseTask.disabled=true;
      setAiProgress('cancelling',aiText('正在停止任务…','Stopping the task…'));
      await agentSession?.cancel(reason);
      await active.done;
    }
    if(paused){
      if(paused.resumable)await agentSession?.cancel(reason);
      await checkpointStore.clear(paused.context.projectId,{taskId:paused.taskId});
    }
    if(disposed||conversation.version!==version)return;
    lastSessionTicket=null;
    resumeRecord=null;
    pauseTask.disabled=stop.disabled=true;
    setAiProgress('cancelled',aiText('任务已停止','Task stopped'));
    await refreshCheckpoint();
  }
  function confirmTargetChange(name) {
    if (!agentOperation && !resumeRecord?.resumable) return Promise.resolve(true);
    return new Promise(resolve=>{
      const dialog=text('dialog','v3-dialog v3-input-dialog'),actions=text('div','v3-dialog-actions');
      const title=text('h2','',aiText('切换主控？','Switch controller?'));
      const explanation=text('p','helper',name
        ? aiText('切换到 '+name+' 会停止当前 AI 任务。已保存的源码会保留。','Switching to '+name+' will stop the current AI task. Saved source stays in the project.')
        : aiText('切换主控会停止当前 AI 任务。已保存的源码会保留。','Switching controllers will stop the current AI task. Saved source stays in the project.'));
      const stay=button(aiText('返回任务','Return to task'),'v3-button');
      const proceed=button(aiText('继续切换','Switch controller'),'v3-button v3-primary');
      let confirmed=false;
      stay.addEventListener('click',()=>dialog.close());
      proceed.addEventListener('click',()=>{confirmed=true;dialog.close();});
      actions.append(stay,proceed);
      dialog.append(title,explanation,actions);
      dialog.addEventListener('close',()=>{dialog.remove();resolve(confirmed);},{once:true});
      document.body.append(dialog);
      dialog.showModal();
      stay.focus();
    }).then(async confirmed=>{
      if (confirmed) await stopAgent('controller-changed');
      return confirmed;
    });
  }
  function chooseControllerPlan(name) {
    return new Promise(resolve=>{
      const dialog=text('dialog','v3-dialog v3-input-dialog');
      const actions=text('div','v3-dialog-actions');
      const add=button(aiText('添加主控','Add controller'),'v3-button');
      const replace=button(aiText('更换主控','Replace controller'),'v3-button v3-primary');
      const cancel=button(aiText('取消','Cancel'),'v3-button v3-quiet');
      const title=text('h2','',name||aiText('选择主控','Select controller'));
      const description=text('p','helper',aiText('可以更换当前主控，也可以让两块主控留在同一个项目。','Replace the current controller or keep both in this project.'));
      let choice=null;
      const finish=value=>{ choice=value;dialog.close(); };
      add.addEventListener('click',()=>{
        description.textContent=aiText('这两块主控要共用一套源码，还是分别开发固件？','Should these controllers share source or use separate firmware folders?');
        const shared=button(aiText('共用源码','Share source'),'v3-button');
        const separate=button(aiText('各自开发','Use separate folders'),'v3-button v3-primary');
        shared.addEventListener('click',()=>finish('shared'));
        separate.addEventListener('click',()=>finish('separate'));
        actions.replaceChildren(cancel,shared,separate);
        separate.focus();
      });
      replace.addEventListener('click',()=>finish('replace'));
      cancel.addEventListener('click',()=>finish(null));
      actions.append(cancel,add,replace);
      dialog.append(title,description,actions);
      dialog.addEventListener('close',()=>{dialog.remove();resolve(choice);},{once:true});
      document.body.append(dialog);
      dialog.showModal();
      replace.focus();
    });
  }
  let localViewSequence=0;
  async function runViewShortcut(mode,operation){
    const requestId='view-'+(++localViewSequence);
    const call={name:'workbench_device_view',arguments:{mode}};
    onAgentEvent({type:'tool_start',requestId,call,local:true});
    const result=await serviceSet.registry.execute(call.name,call.arguments,{requestId,context:currentContext()});
    onAgentEvent({type:'tool_result',requestId,result});
    if(operation.cancelled)return {status:'cancelled'};
    if(!result.ok)return {status:'failed',error:result.error};
    if(result.value?.mode!==mode||!result.value?.verified)throw projectError('DEVICE_VIEW_UNAVAILABLE',aiText('未能确认设备画面。','Unable to verify the device view.'));
    const label=mode.toUpperCase();
    return {status:'completed',output:aiText(`已切换到设备的 ${label} 视图。`,`Switched the device to ${label} view.`)};
  }
  function foldUncheckedReply(){
    // A final answer may have streamed before the host could check a receipt.
    if(agentOutput?.isConnected){
      const details=text('details','v3-unchecked-reply');
      agentOutput.before(details);
      details.append(text('summary','',aiText('模型回复（未经验证）','Model reply (unverified)')),agentOutput);
    }
    sealAgentText();
  }
  function recoverTask(operation,reason,code){
    const controller=serviceSet.project?.controller;
    if(!controller)return showAgentError(code);
    if(['unverified','assertion_failed','assertion_missing','parts_unconfirmed','write_unconfirmed'].includes(reason)){
      const message=reason==='unverified'?aiText('当前源码尚未通过编译验证','Current source not verified by a build')
        :reason==='parts_unconfirmed'&&operation.parts?.downloadMissing?aiText('STL 下载请求待确认','STL download request unverified')
        :reason==='parts_unconfirmed'?aiText('部件修改尚未全部确认','Part changes not fully confirmed')
        :reason==='write_unconfirmed'?aiText('文件修改尚未确认','File changes unverified')
        :reason==='assertion_missing'?aiText('尚未验证目标主控的串口输出','Target serial output unverified')
        :aiText('串口验证未通过','Serial verification failed');
      setAiProgress('unverified',message,code);
    }else{
      if(code==='SOURCE_DRAFT')reason='draft';
      if(code==='FILE_CONFLICT')reason='source';
      const message=needsBuild(operation)?aiText('任务中断，编译结果未确认','Interrupted. Build unconfirmed'):aiText('任务中断，请核对已执行的步骤','Interrupted. Review completed steps');
      setAiProgress('interrupted',message,code);
    }
    foldUncheckedReply();
    closeRecovery?.();
    closeRecovery=mountTaskRecovery({operation,reason,controller,registry:serviceSet.registry,tr:aiText,text,button,chat:aiViews.chat,prompt,
      dirty:()=>dirtyFile,progress:setAiProgress,
      models:()=>{showResource('models');dockPanels.open('models');},
      serial:()=>{dockPanels.open('serial');setOverlay(null);},
      review:(path,id)=>{
        if(dirtyFile&&selectedFile)path=selectedFile;
        else if(!path||!Object.hasOwn(controller.get().files,path)){
          try{path=firmwareEntry(controller.getTarget(id));}catch{path=null;}
        }
        if(path)void openFile(path).catch(report);
        else showResource('project');
      },
      compiler:()=>{connectionHelp.dataset.target='compiler';connectionHelp.click();}});
  }
  function markPendingTools(){
    for(const task of conversation.pending())for(const call of task.calls){
      if(call.row.dataset.taskStatus!=='running')continue;
      task.settled=true;
      call.row.dataset.taskStatus='unconfirmed';
      call.state.textContent=aiText('结果未确认','Result unconfirmed');
      call.row.append(text('p','v3-log-scope',aiText('任务已停止或暂停，未收到此调用的结果。请读取设备或项目状态确认。','The task stopped or paused without a result for this call. Read the device or project state to confirm its effect.')));
    }
  }
  async function runAgent(resume){
    if (agentBusy || !resume && !prompt.value.trim()) return;
    if(openingProject||transportPending){
      announce(aiText('项目或运行状态正在切换。已保留输入，请稍后发送。','The project or run is changing. Your draft is safe. Send it when ready.'));
      return;
    }
    if (!agentSession) { openSettings('model'); return; }
    const value=prompt.value.trim();
    const session=agentSession;
    closeRecovery?.();closeRecovery=null;
    agentBusy=true;
    let complete;
    agentDiscovery=null;
    agentTiming={requests:0,modelMs:0,tools:0,toolMs:0};
    paintAgentTiming();
    const operation={ticket:conversation.begin(),origin:currentContext(),prompt:resume?'':value,cancelled:false,canPause:false,thinkingMode:thinking.value,compatibility:compatibility.value,shareImage:shareImage.checked,filesChanged:new Set(),controllerContext:serviceSet.project?.getControllerContext?.(),done:new Promise(resolve=>complete=resolve)};
    usage.update();
    operation.usageOptions=usage.options;
    agentOperation=operation;
    lastSessionTicket=null;
    paintControllerContext();
    agentStartedAt=Date.now();
    paintAgentClock();
    agentClock=win.setInterval(paintAgentClock,1000);
    send.disabled=true;
    setAiProgress('starting',aiText('正在提交任务…','Submitting the task…'));
    try {
      await saveSource({quiet:true});
      if (agentSession!==session || operation.cancelled) return;
      const checkpoint=resume ? await checkpointStore.take(currentContext(),{taskId:resume.taskId}) : null;
      if(checkpoint)operation.prompt=checkpoint.checkpoint?.config?.prompt||'';
      operation.parts=createPartReview(operation.prompt,checkpoint?.checkpoint?.config?.controllerContext??operation.controllerContext);
      if (resume && !checkpoint) throw new Error(aiText('暂停的任务已失效，请重新发起。','The paused task is no longer available.'));
      if (!resume && resumeRecord) await checkpointStore.clear(resumeRecord.context.projectId,{taskId:resumeRecord.taskId});
      if (operation.cancelled) return;
      resumeRecord=null;
      if (!resume) prompt.value='';
      aiWelcome.hidden=true;
      aiViews.chat.append(text('div','v3-message v3-message-user',resume ? aiText('继续上一任务','Resume previous task') : value));
      agentOutput=null;
      responseText.clear();
      responseElements.clear();
      activeResponseId=null;
      activeAiTab='chat';
      paintAiTab();
      aiBody.scrollTop=aiBody.scrollHeight;
      stop.disabled=false;
      const localMode=!resume&&serviceSet.registry&&explicitViewMode(value);
      operation.canPause=!localMode&&typeof session.suspend==='function';
      pauseTask.disabled=!operation.canPause;
      pauseTask.querySelector('span').textContent=aiText('暂停任务','Pause task');
      for(const receipt of checkpoint?.checkpoint?.toolReceipts??[])recordTaskWork(operation,receipt.result,conversation.get(receipt.requestId));
      if(checkpoint?.checkpoint?.config?.controllerContext)operation.controllerContext=checkpoint.checkpoint.config.controllerContext;
      else if(operation.controllerContext&&serviceSet.project?.controller?.getTarget){
        const target=serviceSet.project.controller.getTarget(operation.controllerContext.id);
        const entryFile=firmwareEntry(target);
        const openFile=selectedFile&&Object.hasOwn(target.files,selectedFile.slice(target.firmware.root.length))&&selectedFile.startsWith(target.firmware.root)?selectedFile:null;
        operation.controllerContext={...operation.controllerContext,entryFile:entryFile??null,openFile};
      }
      paintControllerContext();
      const eventScope=operation.ticket.sequence;
      if(!localMode)lastSessionTicket=operation.ticket;
      const result=localMode ? await runViewShortcut(localMode,operation)
        : checkpoint ? await session.resume(checkpoint.checkpoint,{eventScope}) : await session.run(value,{...operation.usageOptions,controllerContext:operation.controllerContext,eventScope});
      if (agentSession!==session||operation.expired||disposed) return;
      if (result.status==='completed') {
        operation.buildClaim=claimsBuild(result.output);
        operation.serialClaim=claimsSerialCheck(result.output);
        const writeMissing=operation.unwritten?.size||missingSourceEdit(operation,result.output);
        if(operation.parts?.unconfirmed||operation.parts?.contradicts(result.output)||writeMissing){
          paintAgentText({streaming:false,output:result.output||undefined});
          recoverTask(operation,writeMissing?'write_unconfirmed':'parts_unconfirmed');
          return;
        }
        if(needsBuild(operation)||operation.serialChecks?.size||needsSerialCheck(operation)){
          const controller=serviceSet.project.controller,expected=currentContext();
          let reason;
          try{
            reason=await reviewFirmware(operation,{project:controller.get(),inspect:id=>serviceSet.firmware.inspect(id)});
          }catch(error){
            if(isTaskConflict(error.code))throw error;
            reason='unverified';
          }
          if(operation.cancelled||session!==agentSession||disposed)return;
          if(dirtyFile||!['models','current'].includes(controller.changeSince(expected))){
            recoverTask(operation,controller.changeSince(expected),dirtyFile?'SOURCE_DRAFT':'STALE_CONTEXT');
            return;
          }
          if(reason){
            paintAgentText({streaming:false,output:result.output||undefined});
            recoverTask(operation,reason,operation.buildError);
            return;
          }
        }
        const edited=editOnly(operation);
        const resultNotes=edited?[aiText('按要求未编译','Build skipped as requested')]:[aiText('任务已结束','Task finished')];
        if(operation.filesReviewed){
          const count=operation.filesChanged.size;
          resultNotes.push(count?aiText(`已改动 ${count} 个文件`,`Changed ${count} file${count===1?'':'s'}`):aiText('本次未改动文件','No files changed'));
        }
        if(edited&&operation.readBack?.size===operation.filesChanged.size)resultNotes.push(aiText('已读回','Read back'));
        if(operation.parts?.requestedFile)resultNotes.push(aiText('已请求下载 '+operation.parts.requestedFile+'，请在浏览器中确认','Download requested for '+operation.parts.requestedFile+'. Check your browser.'));
        if(operation.parts?.verifiedRead)resultNotes.push(aiText('已读回部件，结果一致','Part read-back matched'));
        if(operation.builds)resultNotes.push(aiText('当前源码已编译通过','Current source built successfully'));
        if(operation.assertions)resultNotes.push(aiText(`串口检查通过 ${operation.assertions} 次`,`${operation.assertions} serial check(s) passed`));
        if(operation.observedPorts?.size){
          const ports=[...operation.observedPorts].map(port=>port.toUpperCase()).join(', ');
          resultNotes.push(aiText('采样匹配 '+ports,'Observed on '+ports));
        }
        if(operation.lastCaptureError)resultNotes.push(operation.lastCaptureError);
        if(operation.thinkingObserved)resultNotes.push(aiText('服务仍返回了思考状态','The service still reported thinking'));
        const checks=reviewChecks(operation,result.output,aiText);
        if(checks)resultNotes.unshift(checks.label);
        setAiProgress(checks?.warning?'unverified':edited?'edited':'completed',resultNotes.join(' · '));
        paintAgentText({streaming:false,output:result.output || undefined});
        if(checks?.warning){
          foldUncheckedReply();
          const warning=text('div','v3-task-recovery v3-check-warning');
          warning.setAttribute('role','status');
          warning.append(text('strong','',checks.label),text('div','',checks.message??aiText(
            '请以上方工具的实测结果为准。展开测试可核对对象、预期值和返回结果。',
            'Use the measured results above. Expand each check to compare its target, expectation and actual readings.')));
          aiViews.chat.append(warning);aiBody.scrollTop=aiBody.scrollHeight;
        }
      } else if (result.status==='cancelled') {
        const kind=serviceSet.project?.controller?.changeSince?.(operation.origin);
        if(!operation.cancelled&&['project','session'].includes(kind))recoverTask(operation,kind,'STALE_CONTEXT');
        else setAiProgress('cancelled',aiText('任务已停止','Task stopped'));
      } else if (result.status==='paused' && !operation.cancelled) {
        const saved=await saveProject({wait:true});
        if (operation.cancelled) return;
        const receipt=await saveTaskPause(checkpointStore,result.checkpoint,operation);
        if(!receipt||operation.cancelled||operation.expired||disposed)return;
        const message=result.reason==='TOKEN_BUDGET'?usagePauseMessage(result)
          :aiText('任务已暂停，可以继续。','Task paused and ready to resume.');
        setAiProgress('paused',message+(receipt.persistent&&saved.persistent!==false?'':aiText(' 仅在本页有效。',' Available in this page only.')));
      } else if (result.error) {
        if(isTaskConflict(result.error.code))recoverTask(operation,result.error.kind,result.error.code);
        else showAgentError(result.error.code,result.error.message,result.error.diagnostic);
      }
    } catch (error) {
      if(operation.expired||disposed)return;
      if(isTaskConflict(error.code))recoverTask(operation,serviceSet.project?.controller?.changeSince?.(operation.origin),error.code);
      else showAgentError(error.code,error.message);
    } finally {
      if(!operation.expired)markPendingTools();
      agentBusy=false;
      agentOperation=null;
      paintControllerContext();
      complete();
      win.clearInterval(agentClock);
      paintAgentClock();
      stop.disabled=true;
      pauseTask.disabled=true;
      send.disabled=false;
      void refreshCheckpoint();
      if(!disposed&&agentSession===session&&!operation.cancelled)showLapResult(operation);
      aiBody.scrollTop=aiBody.scrollHeight;
    }
  }
  function connectAgentSession(session,model,protocol,connection=null) {
    if (disposed || agentBusy) {
      session.dispose();
      throw new Error(aiText('请在当前任务停止后切换模型。','Stop the current task before switching models.'));
    }
    agentSession?.dispose();
    agentSession=session;
    lastSessionTicket=null;
    directConnection=!!protocol;
    connectionGuide.connect(connection);
    compatibility.connect(protocol);
    if (!connectionHelp.hidden) setAiProgress('idle','');
    paintModelButton(model);
    void refreshCheckpoint();
  }
  function connectionStore() {
    connectionStorePromise ??= import('./agent/connection-store.js').then(module=>module.createModelConnectionStore());
    return connectionStorePromise;
  }
  function askToRememberConnection() {
    return new Promise(resolve=>{
      const dialog=text('dialog','v3-dialog v3-input-dialog'),actions=text('div','v3-dialog-actions');
      const title=text('h2','',aiText('这是你常用的电脑吗？','Is this a computer you use regularly?'));
      const help=text('p','helper',aiText(
        '你可以在此浏览器记住模型连接。选择仅本次使用时，刷新页面后需重新填写 API Key 或配对令牌。',
        'You can remember the model connection in this browser. If you use it for this session, reload will require the API key or pairing token again.'));
      const once=button(aiText('仅本次使用','Use for this session'),'v3-button');
      const remember=button(aiText('记住连接','Remember connection'),'v3-button v3-primary');
      let keep=false;
      once.addEventListener('click',()=>dialog.close());
      remember.addEventListener('click',()=>{keep=true;dialog.close();});
      actions.append(once,remember);
      dialog.append(title,help,actions);
      dialog.addEventListener('close',()=>{dialog.remove();resolve(keep);},{once:true});
      document.body.append(dialog);
      dialog.showModal();
      once.focus();
    });
  }
  async function rememberModelConnection(config) {
    const keep=await askToRememberConnection();
    try {
      const store=await connectionStore();
      if (keep) {
        await store.save(config,{confirmed:true});
        connectionStatus.textContent=aiText('此浏览器已记住模型连接。','This browser remembered the model connection.');
        forgetConnection.hidden=false;
      } else {
        await store.clear();
        forgetConnection.hidden=true;
        connectionStatus.textContent=aiText('仅本次使用。刷新后需重新连接。','This session only. Reconnect after reloading.');
      }
    } catch {
      connectionStatus.textContent=aiText('本机存储不可用，请在刷新后重新连接。','Browser storage is unavailable. Reconnect after reloading.');
    }
    announce(connectionStatus.textContent);
  }
  async function connectDirectModel(config) {
    if (!serviceSet.registry) throw new Error(aiText('项目工具尚未连接。','Project tools are unavailable.'));
    const module=serviceSet.agent || {...await import('./agent/provider.js'),...await import('./agent/session.js')};
    const {protocol,baseURL,model,apiKey}=config;
    const provider=module.createProvider({protocol,baseURL,model,apiKey,stream:true,allowBrowserDirect:true,
      getImage:modelImage,getThinkingMode,getCompatibility,
      ...(module.fetchImpl?{fetchImpl:module.fetchImpl}:{})});
    const session=await module.createAgentSession({toolDiscovery:true,registry:serviceSet.registry,getContext:currentContext,
      changeSince:context=>serviceSet.project?.controller?.changeSince?.(context),hasSourceDraft:()=>dirtyFile,getControllerContext:()=>serviceSet.project?.getControllerContext?.(),provider,onEvent:onAgentEvent});
    connectAgentSession(session,model,protocol,provider.browserConnection?.(win.origin));
  }
  async function restoreModelConnection(connectLocal) {
    try {
      const config=await (await connectionStore()).load();
      if (!config || disposed) return;
      forgetConnection.hidden=false;
      if (agentSession) return;
      if (config.mode==='local') await connectLocal(config);
      else await connectDirectModel(config);
      connectionStatus.textContent=aiText('已恢复此浏览器保存的连接。','Restored the connection saved in this browser.');
    } catch (error) {
      if (forgetConnection.hidden && error.code!=='MODEL_CONNECTION_CORRUPT') return;
      forgetConnection.hidden=false;
      connectionStatus.textContent=aiText('保存的连接需要重新配置。','The saved connection needs to be configured again.')
        +(error.code ? ' · '+bounded(error.code,100) : '');
    }
  }
  function createProviderSettings() {
    const details=text('details','v3-model-connection');
    const heading=text('summary','',aiText('浏览器直连','Direct browser connection'));
    const form=text('form');
    const protocolField=text('label','v3-field'),protocol=text('select');
    protocol.setAttribute('aria-label',aiText('模型协议','Model protocol'));
    for (const [value,label] of [['openai-compatible',aiText('OpenAI 兼容','OpenAI compatible')],['openai','OpenAI'],['anthropic','Anthropic']]) {
      protocol.append(new Option(label,value));
    }
    protocolField.append(text('span','',aiText('服务协议','Protocol')),protocol);
    const endpoint=labelledInput(aiText('服务地址','Service URL'),{type:'url',placeholder:'https://your-service.example/v1'});
    const model=labelledInput(aiText('模型名称','Model name'),{placeholder:aiText('服务中的实际模型 ID','Model ID exposed by the service')});
    const key=labelledInput('API Key',{type:'password'});
    endpoint.input.required=model.input.required=true;
    key.input.autocomplete='off';
    key.input.setAttribute('data-private','true');
    const direct=text('label','v3-direct-choice'),allowDirect=text('input');
    allowDirect.type='checkbox';
    allowDirect.required=true;
    direct.append(allowDirect,text('span','',aiText('允许浏览器直连此模型服务','Allow this browser to connect directly')));
    const message=text('p','helper',aiText('模型服务需要支持浏览器跨域请求。项目任务和相关资料会发送给你选中的服务。','The service must allow browser cross-origin requests. Tasks and relevant project context go to the selected provider.'));
    const status=text('p','v3-provider-status');
    status.setAttribute('role','status');
    const row=text('div','v3-dialog-actions'),connect=button(aiText('连接项目工具','Connect project tools'),'v3-button v3-primary');
    connect.type='submit';
    row.append(connect);
    form.append(protocolField,endpoint.root,model.root,key.root,direct,message,status,row);
    details.append(heading,form);
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      if (!form.reportValidity()) return;
      connect.disabled=true;
      try {
        const config={mode:'direct',protocol:protocol.value,baseURL:endpoint.input.value.trim(),
          model:model.input.value.trim(),apiKey:key.input.value};
        await connectDirectModel(config);
        status.dataset.state='configured';
        status.textContent=aiText('已配置 · ','Configured · ')+bounded(config.model,96);
        legacyDialog.close();
        await rememberModelConnection(config);
      } catch (error) {
        status.dataset.state='error';
        status.textContent=bounded(error.message,300);
      } finally {
        key.input.value='';
        connect.disabled=false;
      }
    });
    return {details,clear(){key.input.value='';}};
  }
  async function ensureEditor(){
    if(advancedEditor)return advancedEditor;if(editorLoading)return editorLoading;
    const mountEditor=serviceSet.firmware?.mountFirmwareEditor||serviceSet.firmware?.mountEditor;if(!mountEditor)return null;
    editorLoading=Promise.resolve(mountEditor({container:editorMount,locale:document.documentElement.lang||'zh-CN',onChange:()=>{const changed=!dirtyFile;dirtyFile=true;if(changed)controller.refreshBuild?.();sourceStatus.textContent=aiText('源码尚未保存',"Unsaved source");scheduleSave();},onSave:()=>saveSource({quiet:true}),onError:report,onOpenFile:openFile})).then(instance=>{
      if(disposed){instance.dispose();return null;}advancedEditor=instance;editor.hidden=true;
      instance.setDiagnostics?.(buildDiagnostics);
      if(selectedFile){instance.openFile(selectedFile,editor.value);advancedFile=selectedFile;advancedContent=editor.value;}else instance.clearFile?.();return instance;
    }).finally(()=>{editorLoading=null;});return editorLoading;
  }
  async function connectServices(next){
    win.clearTimeout(saveTimer);projectStop?.();workspaceStop?.();serviceEventsStop?.();serviceSet={...serviceSet,...next};
    serviceEventsStop=serviceSet.subscribe?.(event=>{
      if(event.type==='controller-selected'||event.type==='project-open')navigation?.changed();
      if(event.type==='controller-selected'&&accessoryPanels?.selected&&event.controllerId!==accessoryPanels.selected.controllerId)highlightObject(null,null);
      if(event.type==='controller-selected'&&space==='program')void openTargetSource().catch(report);
      if(event.type==='source-assets-recovered'){pendingSourceRecovery=event;showSourceRecovery();}});
    pendingSourceRecovery=next.sourceRecovery??pendingSourceRecovery;
    if(next.actions)actions={...actions,...next.actions};
    if (next.agentSession) connectAgentSession(next.agentSession,next.agentModel);
    const project=serviceSet.project;
    projectDiagram?.dispose();projectDiagram=null;
    if(project?.controller){
      projectDiagram=mountProjectConnectionDiagram({container:wholeConnections,summaryHost:connectionTabs,onViewChange:()=>navigation?.changed(),getProject:project.controller.get,getCatalog,subscribe:project.controller.subscribe,locale:document.documentElement.lang,
        onSelect:selection=>{
          if(selection.controllerId)project.selectController?.(selection.controllerId,{focus:false,active:false});
          if(selection.instanceId)highlightObject(selection.controllerId,selection.instanceId);
          if(['body','joint'].includes(selection.kind))void controller.focusMotionObject?.(selection).catch(report);
        },onInspect:selection=>void inspectObject(selection).catch(report),
        onLocate:selection=>void controller.focusMotionObject?.(selection,{locate:true}).catch(report)});
      savedRevision=project.savedRevision??savedRevision;lastContext=project.controller.getContext();projectStatus=savedRevision===null?aiText('尚未保存',"Not saved"):aiText('项目已载入',"Project loaded");
      projectStop=project.controller.subscribe(change=>{
        let cancelSession=change.type==='activate'||change.type==='epoch'&&change.external===true;
        if(change.type==='activate'||change.previousContext?.projectId!==change.context?.projectId){
          actions.resetWiringHistory?.();
          changeConversation(change.project??project.controller.get());
          sourceActions.reset();deviceImages.clear();
          if(!agentBusy)void refreshCheckpoint();
        }else if(!agentBusy&&resumeRecord?.resumable&&!sameContext(resumeRecord.context,change.context)){
          cancelSession=true;
          pauseTask.disabled=stop.disabled=true;
          setAiProgress('cancelled',aiText('暂停后项目已更改。请核对已完成的步骤，再发起剩余任务。','The project changed after pausing. Check completed steps and request the remaining work.'));
          void refreshCheckpoint();
        }
        if(cancelSession)void Promise.resolve(agentSession?.cancel('project-context-changed')).catch(report);
        lastContext=change.context;projectStatus=aiText('有未保存的修改',"Unsaved changes");
        if(change.files?.length){
          const changedProject=change.context.projectId;
          conversation.showChanges(change.files.map(file=>{const entry=button(`${file.path}  +${file.addedLines} −${file.removedLines}`,'v3-change-entry');entry.addEventListener('click',()=>{if(!entry.isConnected||currentContext().projectId!==changedProject)return;dockPanels.open('code');if(advancedEditor?.openDiff)advancedEditor.openDiff(file);else if(file.after!==null)openFile(file.path);});return entry;}));
        }
        paintProject();renderObjects();if(!saving)scheduleSave();
      });
      const value=project.controller.get();if(value.workspace?.ui)restoreLayout(value.workspace.ui);
    }
    if(space==='program')await openTargetSource();else if(selectedFile)await ensureEditor();
    const presentation=serviceSet.workspace;
    if(presentation?.subscribe){
      presentation.setWidth(document.documentElement.clientWidth);
      workspaceStop=presentation.subscribe(event=>{
        if(syncingWorkspace)return;syncingWorkspace=true;
        try{
          const state=event.state,layout=state.layouts?.[`${state.space}:${state.band}`];
          if(WORKBENCH_SPACES.includes(state.space)&&state.space!==space){void actions.releaseViewInputs?.();space=state.space;dockPanels.setSpace(space);for(const tab of spaces.children)tab.setAttribute('aria-pressed',String(tab.dataset.workspace===space));}
          if(layout){resourcePinned=layout.visibleResources;aiPinned=layout.visibleAi;sizes.left=layout.sizes.leftWidth;sizes.right=layout.sizes.rightWidth;if(layout.dockview&&event.type==='layout')dockPanels.restore({schemaVersion:1,layouts:{[`${space}:${band}`]:layout.dockview}});}
          overlay=state.overlay;paintLayout();
        }catch(error){report(error);}finally{syncingWorkspace=false;}
      });
    }
    paintProject();renderObjects();return controller;
  }

  try{const saved=!demo&&localStorage.getItem(layoutKey());if(saved&&saved.length<=192*1024)restoreLayout(JSON.parse(saved));}catch{}
  const controller={version:'3.0',getAgentState,setGuidedLapStage:actions.setGuidedLapStage,observerCamera:{get:()=>sceneView.getObserverView?.(),state:()=>({pageView:sceneView.getPageView(),ground:sceneView.getDeviceGround?.(),selection:sceneView.getSelectedObject?.(),object:sceneView.getObjectTransform?.(),editMode:sceneView.getObjectEditMode?.()}),setEditMode:value=>sceneView.setObjectEditMode?.(value),set:view=>sceneView.setObserverView?.(view),fit:options=>sceneView.fitObserverView?.(options),zoom:factor=>sceneView.zoomObserverCamera?.(factor)},originalNodes,consoleView:actions.consoleView,mounts:{motion:motionMount,trials:trialMount,device:stageContent,scene:sceneContent,sceneEmpty,models:modelsContent,stageActions,sceneActions,viewportTitle:viewport.title,transport,sensors,network:networkMount,editor:editorMount,buildOutput,buildLog,tests:testsPanel,environment:extras,timeline,mechanics:mechanicsMount,ai,modelSettings:settingsPages.model,settings:legacyDialog,resources:resourceViews},onAgentEvent,openSettings,closeSettings:()=>legacyDialog.close(),setAgentSession:connectAgentSession,captureDevice:deviceImages.capture,getImage:modelImage,getThinkingMode,refreshControllerContext:paintControllerContext,restoreModelConnection,rememberModelConnection,confirmTargetChange,chooseControllerPlan,releaseViewInputs:actions.releaseViewInputs,showWorkspace:()=>setOverlay(null),showKitAssembly,newLapProject:()=>projectAction('lap-example'),api:existingApi,get space(){return space;},get band(){return band;},get stage(){return activeStage;},subscribeStage(listener){stageListeners.add(listener);return()=>stageListeners.delete(listener);},setSpace,showResource,viewDevice,downloadProject,createManualFile,downloadManual,showAi(){if(band==='desktop'){aiPinned=true;paintLayout();}else setOverlay('ai');},openPanel:(id,options)=>{const panel=dockPanels.open(id,options);if(panel)showStage(id);return panel;},closePanel:id=>dockPanels.close(id),getLayout,restoreLayout,connectServices,flushSource:()=>saveSource({quiet:true}),saveProject,
    startNavigation,viewChanged:()=>navigation?.changed(),
    notePageIssue(kind){if(!disposed&&!openingProject)journal.page(kind);},
    setBuildDiagnostics(items){buildDiagnostics=items;advancedEditor?.setDiagnostics?.(items);},
    openProjectFile:openFile,openTargetSource,inspectObject,highlightObject,announce,
    focusMotionConnection:selection=>projectDiagram?.focus(selection),
    prepareRunRecovery,copyGuardedBench:demo?null:copyGuardedBench,
    get sourceSelection(){return {path:selectedFile,dirty:dirtyFile};},
    goToSourceLocation,
    appendBuildLog(line){buildLog.textContent=(buildLog.textContent===aiText('编译环境未连接。源码编辑与导入已有固件仍可使用。',"Compiler not connected. You can still edit source and import existing firmware.")?'':buildLog.textContent+'\n')+bounded(line,4000);if(buildLog.textContent.length>65536)buildLog.textContent=buildLog.textContent.slice(-65536);},
    dispose(){if(disposed)return;disposed=true;navigation?.dispose();closeRecovery?.();win.clearTimeout(saveTimer);win.clearInterval(agentClock);if(markdownFrame)win.cancelAnimationFrame(markdownFrame);checkpointStore.close();projectDiagram?.dispose();void connectionStorePromise?.then(store=>store.close(),()=>{});win.clearTimeout(announce.timer);projectStop?.();workspaceStop?.();serviceEventsStop?.();advancedEditor?.dispose();agentSession?.dispose();for(const cleanup of cleanups)cleanup();dockPanels.dispose();legacyDialog.remove();notice.remove();document.documentElement.style.removeProperty('--v3-visual-height');},
  };
  showResource(resource);overlay=null;paintRuntime();renderObjects();paintLayout();paintProject();await connectServices(services);win.requestAnimationFrame(()=>dockPanels.layout());return controller;
}
