import {reservedPinNames} from './external-pins.js';
import {createSceneImuLink, imuModelForBoard} from './imu.js';
import {hasPowerEnvironment} from './power-environment.js';
import {appendPowerEnvironmentControls} from './power-environment-controls.js';
import {mountThermalEnvironment} from './thermal-ui.js';
import {currentLocale,t} from './i18n.js';
import {editionEntry,mountEditionSwitch} from './editions.js';
import {firmwaresForProduct,firmwareTargetProduct} from './firmware-target.js';
import {createConsoleRuns} from './console-runs.js';
import {mountHardwareDiagnostics} from './hardware-diagnostics.js';
import {mountAudioControls} from './audio-controls.js';
import {mountCameraInput} from './camera-input-ui.js';
import {mountMotorOutputs} from './motor-output-ui.js';
import {mountStampflyDemoControls} from './stampfly-demo-controls.js';
import {mountNetworkControls} from './network-ui.js';
import {mountVirtualConfiguration} from './virtual-configuration-ui.js';
import {mountC5WifiDriverCompat} from './c5-wifi-driver-compat-ui.js';
import {C5_WIFI_DRIVER_COMPAT_NOTICE} from './c5-wifi-driver-compat.js';
import {illuminanceParameter} from './illuminance-input.js';
import {ENVIRONMENT_FIELDS,environmentParameters} from './environment-input.js';
import {motionParameter} from './motion-input.js';
import {unitButtonRoute,unitDualButtonRoute,buttonControls,unitButtonControl,physicalAccessoryRoute,accessoryPhysicalDestinations,insertPhysicalAccessory} from './accessory-routing.js';
import {accessoryDescendantIds} from './accessory-path.js';
import {MAX_FIRMWARE_FILE_BYTES} from './firmware-limits.js';
import {isPressControl,controlInput,shouldCaptureMappedKey} from './control-input.js';
import {loadCatalog, createDefaultScene, validateScene, encodeScene, decodeScene, createLocalAccessory, importLocalAccessory, exportLocalAccessory, saveLocalAccessory, listLocalAccessories, removeLocalAccessory, firmwareSourceMatches} from './catalog.js';
import {createPlatformRuntime, validateMergedImage} from './runtime.js';
import {createDeviceStorage} from './device-storage.js';
import {createSdCardStorage} from './sd-card-storage.js';
import {assertLapControl,lapAutomationApi,lapControlsLocked,startStackomaLap} from './stackoma-lap-entry.js';
import {inspectLocalBuild} from './local-firmware.js';
import {isC5Board,isSramOnlyBoard,isS2Board,isS31Board,validateAppImage} from './app-image.js';
import {installAutomation} from './automation.js';
import {createSceneView, createHumanButtonController} from './scene-view.js';
import {mountViewerLayout,visibleViewerOverlayRects,mountViewerHintLayout} from './viewer-layout.js';
import {deviceStartHint, isServoBenchFirmware} from './device-start-hint.js';
import {installEmbedBridge} from './embed.js';
import {createTransportUi, createKnowledgePanel, mountFirmwareUpdates, showFirmwareReferences} from './transport-ui.js';
import {firmwareRunPolicy} from './firmware-policy.js';
import {confirmFirmwareRun, buildRunIssueUrl, redactIssueText} from './firmware-run-ui.js';
import {recoverFirmwareDownload,firmwareRecoverySource} from './firmware-download-recovery.js';
import {prepareBurnerSource} from './m5burner-download-ui.js';
import {mountHeaderMenus} from './header-ui.js';
import {prepareConsoleCopy} from './console-log.js';
import {showErrorDialog,expectedCancellation,deferredResizeNotice,finishErrorTransition} from './error-ui.js';
import {downloadFailureMessage,runFailure,runFailureMessage} from './run-failure.js';
import {configureFirmwareRelay} from './firmware-relay.js';
import {burnerProjectUrl} from './firmware-download-access.js';
import {productOptionLabel, productIdentityLabel, productChronologyLabel, productFamilies, productFamilyGroups, manufacturerLabel, manufacturerNames, productsForManufacturer, firmwareGroups, firstFirmware} from './catalog-selection.js';
import {mountDeviceSearch, mountAccessorySearch} from './device-search.js';
import {accessorySelectionNote} from './accessory-search-ui.js';
import {ALL_ACCESSORY_BRANDS,ALL_ACCESSORY_INTERFACES,accessoryBrowserChoices,accessorySearchPreference} from './accessory-selection.js';
import {mountVisualVariantMenu} from './visual-variant-menu.js';
import {encodeRecording, decodeRecording, validateRecording} from './recording.js';
import {mountStickerControls} from './sticker-ui.js';
import {SHELL_DEFAULT, SHELL_PRESETS, SHELL_FINISHES, SHELL_PRESET_LABELS, shellPreset} from './appearance.js';
import {renderHintList, productHints, firmwareHints} from './hints.js';
import {lookupIpLocation, IP_LOCATION_PROVIDER} from './ip-geolocation.js';
import {sharedStartup, setSharedPlayback, shareFirmwareSource} from './shared-startup.js';
import {mountFirmwareHistory, firmwareHistoryName} from './firmware-history.js';
import {isM5Stack} from './m5burner.js';
import {mountM5Burner} from './m5burner-ui.js';
import {isLilygo} from './lilygo-spark.js';
import {mountLilygoSpark} from './lilygo-spark-ui.js';
import {mountAssemblyWorkbench} from './assembly-ui.js';
import {mountConnectionResize} from './connection-resize.js';
import {PAGE_STATE_KEY,pageStateIdentity,canRecoverPage,createPageStateStore,mountPageAutosave} from './page-state.js';
import {capturePageUi,restorePageUi} from './page-ui-state.js';
import {mountPageRecovery} from './page-recovery-ui.js';
import {createPageFileStore} from './page-files.js';

const $ = id => document.getElementById(id);
const clone = value => structuredClone(value);
const embedded = document.body.dataset.mode === 'embed';
let accessoryInputState = [], accessoryOutputState = [];
let catalog, scene, runtime, sceneView, humanButtons, api, detachBridge, localDefinitions = [], status = 'idle', firmwareTab = 'library';
let busy = false, frameCount = 0, renderedProduct = '', renderedScene = '', recordingControl = null, toastTimer, localFile = null, editingAccessoryId = null, uiConfiguring = false;
let transportUi, knowledgePanel, firmwareUpdates, recordingDocument = null, recordingState = {status: 'idle'};
let downloadView = null, loadProgress = null, runAfterLoad = false, loadedFirmware = null;
let firmwareHistory, burnerUi, sparkUi, pendingRemoteHistory, remoteModeSelection;
const remoteHub = () => ({m5burner:burnerUi,'lilygo-spark':sparkUi})[$('firmware-kind')?.value];
const matchingHubFirmware = source => [burnerUi?.current(),sparkUi?.current()].find(item=>item?.source&&firmwareSourceMatches(item.source,source));
let preserveUnspecifiedFirmware = false;
let productChoiceManufacturer = '', productFamilyFilter = '', productChoiceTarget = '';
let imuLink, imuSceneSession = 0;
let visualVariantMenu, lastRuntimeState, viewerLayout, c5WifiCompatUi;
let localFiles = [], localSource = null, localSelectionToken = 0;
const restoredBuilds = new WeakSet();
let assemblyWorkbench,pageAutosave,pendingViewerRestore,localFileReference=null;
let guidedLapStage=null;
let deviceHint,chooseFirmware;
let v3ProjectServices=null,v3LocalSave=Promise.resolve(),requestControllerCatalog;
const activeLapStage=()=>v3ProjectServices?.activeLapStage??guidedLapStage;
const checkPrimaryControl=(command,event)=>assertLapControl(activeLapStage(),command,{controllerId:'primary',event});
const pageFiles=createPageFileStore();
const gpsLookups = new Map(), gpsMessages = new Map();
const heldKeys = new Map();
const consoleBuffers = {usb: '', uart0: '', uart1: ''};
const primaryUnread = new Set();
const primaryRuns=createConsoleRuns(consoleBuffers);
// V3 can pin the console to a secondary guest without moving the legacy UI
// nodes. Primary events and saved page state always stay in their own buffer.
let consoleView=null;
const visibleBuffers=()=>consoleView?.buffers??consoleBuffers;
function visibleSerial(port){
  const data=visibleBuffers()[port]??'';
  return consoleView?.filter?consoleView.filter(data,port):data;
}
function refreshConsolePorts(){
  const select=$('serial-port');
  if(!select)return;
  const board=consoleView?.board??product()?.runtime?.board;
  const restricted=consoleView?.board?(isC5Board(board)||isSramOnlyBoard(board)):sramOption();
  for(const option of select.options)option.disabled=restricted&&option.value!=='uart0'||isS31Board(board)&&option.value==='uart1';
  if(select.selectedOptions[0]?.disabled)select.value='uart0';
  renderSerialActivity();
}
function setConsoleView(view){
  consoleView=view;
  refreshConsolePorts();
  appendConsole();
}
const statuses = {idle: '未启动', configured: '配置就绪', loading: '加载中', ready: '固件就绪', running: '运行中', paused: '已暂停', error: '运行失败', disposed: '已结束'};
const errorMessages = {
  LOCAL_FILES_MISSING: '构建清单中的部分文件未找到。请在「固件 → 本地文件」中补选缺少的 BIN，或选择包含 flasher_args.json 的整个构建目录。',
  AMBIGUOUS_BUILD_FILE: '不同目录下的固件文件重名。请选择整个构建目录，以便按路径匹配。',
  BUILD_CONFIG_REQUIRED: '请选择一份 flasher_args.json 和它列出的 BIN 文件。',
  MODEL_UNAVAILABLE: '此产品的板级模型尚未实现，可配置和预览外观。',
  UNSUPPORTED_PRODUCT: '此产品的板级模型尚未实现，可配置和预览外观。',
  NO_FIRMWARE: '请先选择固件。', FIRMWARE_MISSING: '请先选择固件。',
  NO_FRAME: '固件尚未输出真实屏幕帧。',
  HTTP_ERROR: '固件下载失败，请检查来源地址或稍后重试。',
  BOOT_FAILED: '固件已加载，但设备没有成功启动。请核对固件对应的主控型号和启动方式，并查看串口日志。',
  WORKER_TIMEOUT: '浏览器中的仿真进程未及时响应。请先检查运行状态，再决定是否重试。',
  FETCH_FAILED: '固件下载失败：网络或上游跨域限制。可下载原始文件后通过“本地文件”加载；本站无法修改上游 CORS 设置。',
  FIRMWARE_RELAY_FAILED: '固件下载中继暂时不可用，可稍后重试，或下载原文件后校验导入。',
  STALE_CONTEXT: '项目或运行状态已改变，原操作已停止。请确认当前项目后重试。',
  LAP_IN_PROGRESS: '路线测试中。请先点击「停车」或「取消」，再修改测试设置或重启。',
  EXAMPLE_UNAVAILABLE: '内置示例下载失败。请检查网络后重试，或返回工作台打开已有项目。',
  INVALID_EXAMPLE: '内置示例未通过完整性校验，已停止加载。请刷新后重试，或返回工作台打开已有项目。',
  INCOMPLETE_IMAGE: '请选择从地址 0 开始的合并镜像，或选择包含 flasher_args.json、引导程序、分区表和应用固件的构建目录。单独的 app.bin 无法从 ROM 启动。',
  AMBIGUOUS_FLASH_LAYOUT: '镜像中发现多个有效分区表，请提供带明确烧录地址的构建清单。',
  C5_SRAM_REQUIRED: '此直启入口仅接受 C5 SRAM 应用。完整出厂镜像请按 ROM/Flash 布局加载，并保留其原始字节。',
  C5_APP_DIRECT_REQUIRED: '此 C5 裸机镜像需要明确选择“SRAM 应用直启”地址类型，或在 API 中指定 bootMode:"app-direct"。',
  C5_FLASH_LAYOUT_REQUIRED: 'C5 ROM 应用需要完整合并镜像，或清单中明确的烧录地址；不能从 app.bin 名称推断应用分区。',
  C5_SRAM_SEGMENT_INVALID: 'C5 应用段必须非空，地址和长度均须按 4 字节对齐。请重新生成 SRAM 应用镜像。',
  C5_SRAM_OVERLAP: 'C5 应用的 SRAM 段重叠，请检查链接脚本并重新生成镜像。',
  C5_SRAM_ENTRY_INVALID: 'C5 入口必须按 2 字节对齐，并位于已加载的 SRAM 段内。',
  C5_FEATURE_UNSUPPORTED: 'C5 不接受通用 WiFi 配置或 ROM stub；LCD2.73 的离线驱动兼容需在运行模式中明确选择。',
  C5_WIFI_DRIVER_COMPAT_PROFILE: '请选择已实现的 LCD2.73 离线驱动兼容模式；严格模式请不设兼容配置。',
  C5_WIFI_DRIVER_COMPAT_BOARD: '此离线兼容模式仅适用于 Waveshare ESP32-C5-LCD-2.73。',
  C5_WIFI_DRIVER_COMPAT_BOOT_MODE: '离线驱动兼容模式需要完整原厂镜像从 ROM 启动。',
  C5_DRIVER_COMPAT_UNSUPPORTED: '请使用 LCD2.73 的完整原厂 Flash 镜像从 ROM 启动。',
  C5_DRIVER_COMPAT_REJECTED: '当前 ROM 或固件不符合此离线兼容模式。请使用指定的 LCD2.73 FactoryOnly_20260724 原始镜像。',
  S2_SRAM_REQUIRED: 'S2 当前只支持 SRAM 应用直启。请选择为 S2 SRAM 编译的单个 .bin；ROM、Flash/MMU 和普通 ESP-IDF 启动尚未实现。',
  S2_APP_DIRECT_REQUIRED: '此 S2 裸机镜像需要选择“SRAM 应用直启”，或在 API 中指定 bootMode:"app-direct"。',
  S2_SRAM_SEGMENT_INVALID: 'S2 应用段必须非空，地址和长度均须按 4 字节对齐。',
  S2_SRAM_OVERLAP: 'S2 应用段使用了重叠的物理 SRAM，包括 IRAM 和 DRAM 别名重叠；请修正链接布局。',
  S2_SRAM_ENTRY_INVALID: 'S2 诊断入口必须按 4 字节对齐，并位于已加载的 IRAM 段内。',
  S2_FEATURE_UNSUPPORTED: 'S2 SRAM 运行暂不支持 WiFi 或 ROM stub，请从固件清单移除这些配置。',
  HASH_MISMATCH: '下载内容与 SHA-256 校验值不一致。',
  APP_IMAGE_CHECKSUM: '应用镜像校验失败，不能切换启动模式。',
  APP_IMAGE_DIGEST: '应用镜像内置 SHA-256 校验失败。',
  APP_IMAGE_INVALID: '这不是完整的应用镜像，请检查固件文件或提供烧录清单。',
};

function text(id, value) { const node = $(id); if (node) node.textContent = value; }
function bind(id, event, handler) { $(id)?.addEventListener(event, handler); }
function product() { return catalog?.products.find(item => item.id === scene?.productId); }
function definition(id) { return scene?.localAccessories?.find(item => item.id === id) || localDefinitions.find(item => item.id === id) || catalog.accessories.find(item => item.id === id); }
function element(tag, className, content) { const node = document.createElement(tag); if (className) node.className = className; if (content !== undefined) node.textContent = content; return node; }
function toast(message, isError = false) {
  const node = $('toast'); clearTimeout(toastTimer); node.textContent = message; node.classList.toggle('error', isError); node.hidden = false;
  toastTimer = setTimeout(() => { node.hidden = true; }, isError ? 7000 : 3500);
}
function renderSerialActivity() {
  const select=$('serial-port'),button=$('serial-port-activity');if(!select||!button)return;
  const unreadSerialPorts=consoleView?.unread??primaryUnread;
  unreadSerialPorts.delete(select.value);
  for(const option of select.options){if(option.disabled)unreadSerialPorts.delete(option.value);option.textContent=option.value.toUpperCase()+(unreadSerialPorts.has(option.value)?' •':'');}
  const target=[...unreadSerialPorts][0];button.hidden=!target;
  if(target){button.dataset.port=target;button.textContent=t(`${target.toUpperCase()} 有新输出`);button.title=t(`切换到 ${target.toUpperCase()}，查看新输出`);}
}
let consoleRenderPending = false;
function appendConsole() {
  if (consoleRenderPending) return;
  consoleRenderPending = true;
  requestAnimationFrame(() => {
    consoleRenderPending = false;
    const output = $('serial-output'); if (!output) return;
    const atBottom = output.scrollTop + output.clientHeight >= output.scrollHeight - 30;
    output.textContent = visibleSerial($('serial-port')?.value || 'uart0');
    if (atBottom) output.scrollTop = output.scrollHeight;
  });
}
function log(message) { for (const port of Object.keys(consoleBuffers)) primaryRuns.append(port,message); appendConsole(); }
// A controller can appear in several saved projects. Keep the displayed
// project separate from the runtime device, which may switch first.
let projectTransition=null;
function activeProjectIdentity(){
  return v3ProjectServices?.project?.controller?.getIdentity?.()??null;
}
function beginProjectSwitch(name){
  const pending={name};
  projectTransition=pending;
  return ()=>{
    if(projectTransition!==pending)return;
    projectTransition=null;
    finishErrorTransition(pending,activeProjectIdentity);
  };
}
function errorContext(error) {
  let source=scene?.firmware,firmware=null;
  if(catalog&&scene){try{source=sourceFromInputs();firmware=currentCatalogFirmware();}catch{}}
  if(!embedded&&firmwareTab==='local'&&localFile){source={local:true};firmware=null;}
  if(source?.file||source?.files)source={local:true};
  return {product:product(),firmware,source,state:{status,version:api?.version,scene,firmware:loadedFirmware,serialByPort:{...consoleBuffers},lastError:error}};
}
function describeFailure(error) {
  return runFailureMessage(runFailure(error)) || downloadFailureMessage(error) || errorMessages[error?.code] || error?.message;
}
function report(error,{kind='operation',event,explanation,retryOpen}={}) {
  error=error&&typeof error==='object'?error:{message:String(error||'未知错误')};
  if(expectedCancellation(error))return;
  if(kind==='page')window.aiespWorkbench?.notePageIssue?.('exception');
  const failure = runFailure(error);
  const recovery = failure ? window.aiespWorkbench?.prepareRunRecovery?.(failure) : null;
  const message = explanation || describeFailure(error) || String(error);
  text('load-status', message);
  showFirmwareIssue(error);
  log('\n'+redactIssueText(`[${error.code || (kind==='page'?'PAGE_ERROR':'ERROR')}] ${error.message || message}`)+'\n');
  showErrorDialog({error,message,context:errorContext(error),kind,failure,recovery,
    project:activeProjectIdentity(),transition:projectTransition,event,retryOpen});
}
function showFirmwareIssue(error) {
  const issueLink = $('firmware-issue');
  if (!issueLink) return;
  const officialUrl=burnerProjectUrl(error.details?.url);
  if (officialUrl&&['FIRMWARE_AUTH_REQUIRED','FIRMWARE_DOWNLOAD_RESPONSE','FIRMWARE_VERSION_NOT_FOUND'].includes(error.code)) {
    issueLink.href=officialUrl;issueLink.textContent=error.code==='FIRMWARE_VERSION_NOT_FOUND'?'查看 M5Burner 当前可用版本 ↗':'前往 M5Burner 验证并下载，再导入本地文件 ↗';issueLink.hidden=false;return;
  }
  issueLink.hidden = true;
}
async function action(work,{kind='operation'}={}) {
  if (busy) return;
  busy = true; renderTransport();
  try { return await work(); } catch (error) { report(error,{kind}); }
  finally { busy = false; renderTransport(); }
}
function download(name, value, type = 'application/json') {
  const blob = value instanceof Blob ? value : new Blob([value], {type});
  const url = URL.createObjectURL(blob), link = element('a'); link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function copy(value, confirmation, failureMessage = '浏览器不允许复制，请导出场景 JSON。') {
  try { await navigator.clipboard.writeText(value); toast(confirmation); }
  catch {
    const focus=document.activeElement,area = element('textarea'); area.value = value; area.style.position = 'fixed'; area.style.opacity = '0'; document.body.append(area); area.select();
    let copied;try { copied = document.execCommand('copy'); } finally { area.remove(); focus?.focus({preventScroll:true}); }
    if (copied) toast(confirmation); else throw new Error(failureMessage);
  }
}

function formatDownloadBytes(value) {
  if (value < 1024) return `${Math.round(value)} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}
function renderDownloadProgress() {
  const active = status === 'loading' || (runAfterLoad && status === 'ready');
  if (!downloadView && active) {
    const region = element('div', 'download-progress'); region.id = 'firmware-progress';
    const label = element('span', 'download-progress-label'), value = element('span', 'download-progress-value'), bar = element('progress');
    label.setAttribute('aria-live', 'polite'); label.setAttribute('aria-atomic', 'true'); bar.max = 1; bar.setAttribute('aria-label', '固件下载进度');
    region.append(label, value, bar); downloadView = {region, label, value, bar};
    if ($('load-status')) $('load-status').before(region);
    else document.querySelector('.workspace > .transport')?.before(region);
  }
  if (!downloadView) return;
  const {region, label, value, bar} = downloadView; region.hidden = !active; if (!active) return;
  let message = '正在准备下载', detail = '', fraction = null;
  if (status === 'ready' && runAfterLoad) message = '正在启动设备';
  else if (loadProgress?.phase === 'cache') {
    message = loadProgress.storage === 'memory' ? '使用本页缓存' : '使用浏览器缓存';
    detail = Number.isFinite(loadProgress.loadedBytes) ? formatDownloadBytes(loadProgress.loadedBytes) : '';
  } else if (loadProgress?.phase === 'download') {
    const names = {manifest: '固件清单', flash: '固件镜像', rom: '启动 ROM', wasm: '模拟引擎', bootloader: '启动镜像', ptable: '分区表', app: '应用镜像', flash_at: '固件分段'};
    message = `正在下载${names[loadProgress.kind] || '设备资源'}`;
    const loaded = loadProgress.loadedBytes, total = loadProgress.totalBytes;
    if (Number.isFinite(loaded) && Number.isFinite(total) && total > 0) {
      fraction = Math.max(0, Math.min(1, loaded / total));
      detail = `${Math.floor(fraction * 100)}% · ${formatDownloadBytes(loaded)} / ${formatDownloadBytes(total)}`;
    } else if (Number.isFinite(loaded)) detail = `${formatDownloadBytes(loaded)} · 总大小未知`;
  } else if (loadProgress?.phase === 'prepare') {
    message = {extract: '正在解压并核对固件', verify: '正在校验文件', local: '正在读取本地固件', worker: '正在准备设备'}[loadProgress.stage] || '正在准备设备';
  }
  if (label.textContent !== message) label.textContent = message;
  value.textContent = detail;
  if (fraction === null) bar.removeAttribute('value'); else bar.value = fraction;
}
async function downloadAndRun() {
  if (!await confirmSelectedRun()) return false;
  runAfterLoad = true;
  pendingRemoteHistory=null;
  try { await loadSelected(); checkPrimaryControl('run_start'); await runtime.start(); if(pendingRemoteHistory)firmwareHistory?.remember({...pendingRemoteHistory,lastUsedAt:Date.now()}); }
  catch(error) { if(!expectedCancellation(error))throw error; text('load-status','已取消启动，可重新开始。');return false; }
  finally { pendingRemoteHistory=null;runAfterLoad = false; renderDownloadProgress(); }
  return true;
}
const scopedFirmwares=()=>firmwaresForProduct(catalog.firmwares,product());
function currentCatalogFirmware() {
  if (!embedded && firmwareTab === 'local') return null;
  if (!embedded && firmwareTab === 'library') return scopedFirmwares().find(item=>item.id===$('firmware-select')?.value);
  if (!embedded && firmwareTab === 'remote' && remoteHub()) return remoteHub().current();
  let source=scene.firmware;
  if (!embedded && firmwareTab === 'remote') { try { source=sourceFromInputs(); } catch { return null; } }
  return scopedFirmwares().find(item=>firmwareSourceMatches(item.source,source))
    || (source?.url || source?.manifestUrl ? {name:'远程固件',source,simulationVerified:false,status:'trial'} : null);
}
const confirmSelectedRun = () => confirmFirmwareRun({product:product(),firmware:currentCatalogFirmware()});
const sramProduct=()=>isSramOnlyBoard(product()?.runtime?.board||product()?.chip);
const c5Product=()=>isC5Board(product()?.runtime?.board||product()?.chip);
const sramOption=()=>sramProduct()||c5Product();
const localFileHint=()=>sramProduct()?'选择单个 SRAM 应用 .bin。采用 SRAM 直接启动；官方 ROM/普通 IDF 镜像尚不支持。':c5Product()?'可选择完整 Flash 镜像、flasher_args.json 构建目录，或单个 SRAM 诊断应用；加载时会校验对应启动方式。':'完整镜像可直接加载；应用镜像需要 flasher_args.json 和其中列出的文件。';
function clearLocalFiles() { localFileReference=null;localSelectionToken++; localFiles=[];localSource=null;localFile=null;for(const id of ['firmware-file','firmware-folder'])if($(id))$(id).value='';text('local-file-name',sramProduct()?'SRAM 应用 .bin':'merged .bin、应用 .bin 或 flasher_args.json');text('local-build-status',localFileHint());renderTransport(); }
async function selectLocalFiles(incoming, {replace=false,recovering=false}={}) {
  if(!recovering)localFileReference=null;
  const token=++localSelectionToken, accepted=[...incoming].filter(file=>/\.bin$/i.test(file.name)||file.name==='flasher_args.json');
  const seen=new Set();for(const file of accepted){const path=file.webkitRelativePath||file.name;if(seen.has(path)){toast('所选文件存在重名，请选择整个构建目录以保留路径。',true);return;}seen.add(path);}
  const existing=new Map((replace||sramProduct()?[]:localFiles).map(file=>[file.webkitRelativePath||file.name,file]));for(const file of accepted)existing.set(file.webkitRelativePath||file.name,file);
  localFiles=[...existing.values()];localFile=localFiles[0]||null;localSource=null;
  text('local-file-name',localFiles.length?`已选择 ${localFiles.length} 个文件`:'未选择固件文件');text('local-build-status','正在检查本地文件…');renderTransport();
  try {
    if(!localFiles.length)throw Error('请选择 .bin 或 flasher_args.json 文件。');
    if(sramProduct()&&(localFiles.length!==1||localFiles[0].name==='flasher_args.json'))throw Object.assign(new Error(errorMessages[isS2Board(product()?.runtime?.board)?'S2_SRAM_REQUIRED':'C5_SRAM_REQUIRED']),{code:isS2Board(product()?.runtime?.board)?'S2_SRAM_REQUIRED':'C5_SRAM_REQUIRED'});
    if(localFiles.some(file=>file.name==='flasher_args.json')) {
      const layout=await inspectLocalBuild(localFiles);if(token!==localSelectionToken)return;
      if(layout.missingFiles.length){text('local-build-status',`还需要：${layout.missingFiles.join('、')}。可继续选择文件，或直接选择整个构建目录。`);return;}
      localSource={format:'build',files:[...localFiles]};text('local-build-status',`${layout.chip || '芯片待校验'} · ${layout.segments.length} 个镜像：${layout.segments.map(s=>`0x${s.offset.toString(16)} ${s.file.name}`).join('；')}。启动前还会校验芯片、分区及完整性。`);
    } else if(localFiles.length===1) {
      const file=localFiles[0];if(file.size>MAX_FIRMWARE_FILE_BYTES)throw Error('固件文件不能超过 256 MiB。');const data=new Uint8Array(await file.arrayBuffer());if(token!==localSelectionToken)return;
      try {
        let sram=sramProduct();
        if(c5Product()) {
          try{validateMergedImage(data,product().runtime.board||product().chip,(product().runtime.flashMb||4)*1024*1024);}
          catch(error){if(error.code!=='INCOMPLETE_IMAGE')throw error;sram=true;}
        }
        if(sram) {
          await validateAppImage(data,product().runtime.board||product().chip,(product().runtime.flashMb||4)*1024*1024);if(token!==localSelectionToken)return;
          localSource={file,bootMode:'app-direct'};text('local-build-status',`已校验 SRAM 应用：${file.name}。直接启动，重启会重新加载同一镜像；不使用 ROM/IDF 启动。`);
        } else {validateMergedImage(data,product().runtime.board || product().chip,(product().runtime.flashMb || 32)*1024*1024);localSource={format:'merged',file};text('local-build-status',`已识别完整合并镜像：${file.name}，可直接加载。`);}
      }
      catch(error){if(error.code!=='INCOMPLETE_IMAGE')throw error;text('local-build-status',`这不是完整合并镜像。请继续选择 flasher_args.json，再补齐其中列出的启动镜像和分区表；也可直接选择构建目录。`);}
    } else text('local-build-status','已选择多个镜像，请补选对应的 flasher_args.json，以读取实际烧录偏移。');
  } catch(error){if(token===localSelectionToken){text('local-build-status',errorMessages[error.code]||error.message);localSource=null;report(error);}}
  finally {if(token===localSelectionToken){renderTransport();if(!recovering&&localSource)void rememberLocalFiles(token);}}
}

function onRuntimeEvent(event) {
  if(event.type==='accessory-outputs'){accessoryOutputState=event.accessoryOutputs;sceneView?.updateAccessoryOutputs(accessoryOutputState);updateAccessoryOutputsPanel(accessoryOutputState);}
  if(event.type==='power-environment'){lastRuntimeState={...lastRuntimeState,powerEnvironment:event.powerEnvironment};renderAccessories();}
  if(event.type==='thermal-environment')lastRuntimeState={...lastRuntimeState,thermalEnvironment:event.thermalEnvironment};
  if(event.type==='accessories'){accessoryInputState=event.accessoryInputs;renderAccessories();}
  if(event.type==='accessory-positions'){accessoryInputState=event.accessoryInputs;updateAccessoryPositionsPanel();}

  if (event.type === 'state') {
    const previousStatus = status; status = event.state.status; loadedFirmware=event.state.firmware;
    if ((['configured','loading','error','disposed'].includes(status) && status !== previousStatus) || (event.state.scene && scene?.productId !== event.state.scene.productId)) { imuSceneSession++; renderImuLink({reset:true}); }
    lastRuntimeState=event.state;
    visualVariantMenu?.update({product:catalog.products.find(item=>item.id===event.state.scene?.productId),status,mode:event.state.scene?.view?.deviceView,busy});
    sceneView?.setMotorsRunning(status==='running');sceneView?.updateMotors(event.state.motors,event.state.motorOutput);
    accessoryInputState=event.state.accessoryInputs || [];accessoryOutputState=event.state.accessoryOutputs || [];sceneView?.updateAccessoryOutputs(accessoryOutputState);
    if (['configured', 'loading', 'error', 'disposed'].includes(status)) humanButtons?.invalidate();
    else if (status === 'paused') humanButtons?.suspend();
    else if (status === 'running' && previousStatus === 'paused') void humanButtons?.releaseAll();
    if (event.state.scene) {
      const previousFirmware = JSON.stringify(scene?.firmware);
      if (!uiConfiguring && (scene?.productId !== event.state.scene.productId || previousFirmware !== JSON.stringify(event.state.scene.firmware))) preserveUnspecifiedFirmware = !event.state.scene.firmware;
      scene = clone(event.state.scene);
      const signature = JSON.stringify(scene);
      if (signature !== renderedScene) { renderedScene = signature; renderScene(); }
      if (previousFirmware !== JSON.stringify(scene.firmware)) reflectFirmwareSource({preserveLocal: uiConfiguring});
    }
    sceneView?.updateFlight(event.state.flight);
    if (status === 'loading' && previousStatus !== 'loading') loadProgress = null;
    if (['configured', 'loading'].includes(status) && status !== previousStatus) {
      sceneView?.setInspection(false);
      sceneView?.updateLeds([]);sceneView?.updateServos([]);
      frameCount = 0; sceneView?.clearDisplay(); text('frame-count', '0 帧');
    }
    if (['configured', 'loading', 'error', 'disposed'].includes(status)) text('runtime-speed', '');
    if(previousStatus!==status&&hasPowerEnvironment(product()))renderAccessories();
    renderTransport(); renderDownloadProgress();pageAutosave?.schedule();
    if (status === 'ready') text('load-status', event.state.firmware?.sramApp?'SRAM 应用已校验，可直接启动；重启将重新加载同一镜像。':event.state.firmware?.appDirect?'应用镜像已校验，将跳过 bootloader 直接启动。':'固件已加载并校验，可以启动。');
    else if (status === 'running') text('load-status', event.state.firmware?.sramApp?'SRAM 应用正在本地 WebAssembly 解释执行。':event.state.firmware?.appDirect?'应用直启运行中；未提供 bootloader 和分区表，存储初始化与重启可能失败。':'固件正在本地 WebAssembly 中执行。');
    else if (status === 'loading') text('load-status', '正在读取固件并初始化 WebAssembly…');
    else if (status === 'paused') text('load-status', '固件已暂停，可以继续运行。');
    else if (status === 'configured') text('load-status', configurationMessage('设备已配置；加载固件后可以启动。'));
    else if (status === 'error') text('load-status', describeFailure(event.state.lastError) || event.state.error?.message || '操作未完成');
    else if (status === 'disposed' || status === 'idle') text('load-status', '尚未加载固件。');
  } else if (event.type === 'leds') {
    sceneView?.updateLeds(event.leds);
  } else if (event.type === 'servos') {
    sceneView?.updateServos(event.servos);
  } else if (event.type === 'motors') {
    sceneView?.updateMotors(event.motors,event.motorOutput);
  } else if (event.type === 'flight') {
    sceneView?.updateFlight(event.flight);
  } else if (event.type === 'imu') {
    if (event.imu?.source === 'agent') { imuLink?.invalidate(); renderImuLink(); if (!sceneView?.previewOnly) sceneView?.setOrientation?.(event.imu.quaternion, {notify: false}); }
  } else if (event.type === 'load-progress') {
    if (status === 'loading' && (!loadProgress || event.loadId >= loadProgress.loadId)) { loadProgress = event; renderDownloadProgress(); }
  } else if (event.type === 'frame') {
    frameCount = event.frameNumber || frameCount + 1; sceneView?.updateFrame(event);
    text('frame-count', `${frameCount} 帧 · ${event.width} × ${event.height}`);
    if (deviceHint && !deviceHint.hidden) deviceHint.hidden = true;
    if ($('capture-frame')) $('capture-frame').disabled = false;
  } else if (event.type === 'serial') {
    if (Object.hasOwn(consoleBuffers, event.source)) {
      primaryRuns.append(event.source,event.data);
      if (event.source === ($('serial-port')?.value || 'uart0')) appendConsole();
      else if(event.data&&!primaryUnread.has(event.source)){primaryUnread.add(event.source);if(!consoleView?.buffers)renderSerialActivity();}
    } else log(event.data);
  }
  else if (event.type === 'error') { text('load-status', describeFailure(event.error)); if(!busy)report(event.error); }
  else if (event.type === 'stats') {
    text('runtime-speed', sramProduct() ? `SRAM 直启${Number.isFinite(event.stats.time)?` · 虚拟时间 ${event.stats.time.toFixed(2)} s`:''}` : Number.isFinite(event.stats.mips) ? `${event.stats.mips.toFixed(2)} MIPS${event.stats.speed == null ? '' : ` · ${Math.round(event.stats.speed * 100)}% 实时`}` : '');
  }
}

function renderTransport() {
  renderImuLink();
  const executable = Boolean(product()?.runtime.board);
  const canLoad = Boolean(scene?.firmware || localSource);
  const sessionBusy = ['preparing', 'recording', 'playing'].includes(recordingState.status);
  const configurationBusy = busy || status === 'loading';
  assemblyWorkbench?.refreshControls();
  c5WifiCompatUi?.setDisabled(configurationBusy || sessionBusy);
  visualVariantMenu?.update({product:product(),status,mode:scene?.view?.deviceView,busy});
  for (const id of ['manufacturer-select','product-family-select','product-select','search-devices','firmware-select','browse-spark','firmware-kind','firmware-url','firmware-sha','firmware-history-select','accessory-brand','accessory-interface','accessory-select','search-accessories']) if ($(id)) $(id).disabled = configurationBusy;
  for (const id of ['accessory-brand','accessory-select']) if ($(id)&&!$(id).value) $(id).disabled=true;
  burnerUi?.setDisabled(configurationBusy);sparkUi?.setDisabled(configurationBusy);
  if ($('add-accessory')) $('add-accessory').disabled = configurationBusy || !$('accessory-select')?.value;
  const clearableAccessories = scene?.assembly?.devices ?? scene?.accessories;
  if ($('clear-accessories')) $('clear-accessories').disabled = configurationBusy || !clearableAccessories?.length;
  const selected = currentCatalogFirmware();
  const lapLocked = lapControlsLocked(guidedLapStage,'run_start');
  const benchProject = !frameCount && scene?.productId === 'm5stack-stopwatch' && !scene.firmware &&
    v3ProjectServices?.project.controller.get();
  const hint = deviceStartHint({product:product(),status,canLoad,busy,sessionBusy,lapLocked,runAfterLoad,
    servoBench:benchProject && isServoBenchFirmware({project:benchProject,status,firmware:loadedFirmware,restoredBuild:restoredBuilds.has(localSource)}),
    referenceOnly:selected && !selected.source,
    officialStopwatch:selected?.id === 'm5stack-stopwatch-official' && firmwareSourceMatches(selected.source,scene.firmware)});
  const start = $('start-runtime');
  if (start) {
    start.hidden = !executable;
    start.disabled = Boolean(hint.disabled);
    start.textContent = lapLocked ? (guidedLapStage==='braking'?'停车中…':'准备中…') : status === 'paused' ? '▶ 继续' : status === 'loading' ? '加载中…' : '▶ 启动';
    if (start.disabled) {
      start.title = t(hint.title);
      start.setAttribute('aria-description',start.title);
    } else {
      start.removeAttribute('title');
      start.removeAttribute('aria-description');
    }
  }
  if ($('pause-runtime')) $('pause-runtime').disabled = lapControlsLocked(guidedLapStage,'run_pause') || busy || sessionBusy || status !== 'running';
  if ($('reset-runtime')) {
    $('reset-runtime').disabled = lapControlsLocked(guidedLapStage,'run_restart') || busy || sessionBusy || !['running', 'paused', 'ready'].includes(status);
    if(v3ProjectServices)$('reset-runtime').title=t(guidedLapStage?'请先结束路线测试，再重启仿真':'重启仿真');
  }
  if ($('load-firmware')) $('load-firmware').disabled = lapControlsLocked(activeLapStage(),'firmware_load') || busy || sessionBusy || status === 'loading' || !executable || (firmwareTab === 'library' && !scopedFirmwares().find(item => item.id === $('firmware-select')?.value)?.source);
  if ($('load-firmware')) {
    $('load-firmware').hidden = !executable;
    $('load-firmware').textContent = firmwareTab === 'local' ? '加载并运行' : '下载并运行';
    if (firmwareTab === 'library' && firmwareRunPolicy(product(), scopedFirmwares().find(item => item.id === $('firmware-select')?.value)).trial) $('load-firmware').textContent = '下载并尝试运行';
    if (firmwareTab === 'local' && !localSource) $('load-firmware').disabled = true;
    if (firmwareTab === 'remote' && remoteHub()) {
      $('load-firmware').textContent='下载并尝试运行';
      if(!remoteHub().current()?.source)$('load-firmware').disabled=true;
    }
  }
  const boundary = $('firmware-run-boundary');
  if (boundary) {
    const unavailable = !executable || (selected && !selected.source);
    boundary.hidden = !unavailable;
    boundary.classList.toggle('unavailable',!executable);boundary.classList.toggle('notice',executable);
    boundary.replaceChildren();
    if (!executable) {
      boundary.append(element('strong', '', '尚未完成适配'));
    } else if (unavailable) {
      boundary.append(element('strong', '', '所选条目暂不可加载'), document.createTextNode((selected?.sourceNote||'此条目未提供可加载的固件文件。请选择其他固件，或导入本地文件。')+(['running','paused'].includes(status)?' 右侧仍是此前加载的固件。':'')));
    }
    for (const id of ['load-firmware', 'start-runtime']) {
      if (!boundary.hidden) $(id)?.setAttribute('aria-describedby', boundary.id);
      else $(id)?.removeAttribute('aria-describedby');
    }
  }
  if ($('capture-frame')) $('capture-frame').disabled = frameCount === 0;
  if ($('clear-firmware-cache')) $('clear-firmware-cache').disabled = busy || status === 'loading';
  document.querySelectorAll('[data-gps-action]').forEach(button => { button.disabled = busy; });
  const badge = $('runtime-badge');
  if (badge) {
    const label = status === 'configured' && (!executable || hint.chooseFirmware) ? hint.title : statuses[status] || status;
    badge.className = `runtime-badge ${status}`; badge.replaceChildren(element('span'), document.createTextNode(label));
  }
  renderEmpty(hint,benchProject);
  document.querySelectorAll('.device-button').forEach(button => { button.disabled = status !== 'running' || !!sceneView?.previewOnly; });
  transportUi?.refresh();
}
function renderEmpty(hint,benchProject) {
  if (!deviceHint || !product()) return;
  deviceHint.hidden = frameCount > 0;
  if (deviceHint.hidden) return;
  deviceHint.querySelector('#empty-title').textContent = hint.title;
  deviceHint.querySelector('#empty-description').textContent = hint.description;
  deviceHint.toggleAttribute('data-bench-output',!!hint.benchOutput);
  deviceHint.toggleAttribute('data-bench-motion',!!hint.benchOutput && !!benchProject.system?.plant?.joints?.some(joint=>joint.kind==='revolute'));
  if (chooseFirmware) chooseFirmware.hidden = !hint.chooseFirmware;
}
function mountDeviceHint(workbench) {
  // The viewer moves between the device, model and playground tabs. Keep
  // device instructions with its buttons, outside the shared 3D viewport.
  const copy = element('div');
  copy.append(...deviceHint.children);
  chooseFirmware = element('button','v3-button v3-primary','选择固件');
  chooseFirmware.type = 'button';
  chooseFirmware.setAttribute('aria-controls','v3-resources');
  chooseFirmware.addEventListener('click',()=>{
    workbench.showResource('firmware');
    const panel = workbench.mounts.resources.firmware;
    const focus = panel.querySelector('.v3-target-firmware:not([hidden]) select')
      || panel.querySelector('#firmware-library:not([hidden]) #firmware-select, #firmware-remote:not([hidden]) #firmware-kind')
      || panel.querySelector('[data-firmware-tab][aria-pressed=true]');
    focus?.focus();
  });
  deviceHint.append(copy,chooseFirmware);
  (workbench.mounts.transport??workbench.mounts.device).querySelector('#device-buttons').before(deviceHint);
  renderTransport();
}
function renderProductChoices(manufacturer, {familyId = '', selectedId} = {}) {
  const families = productFamilies(catalog.products, manufacturer);
  productChoiceManufacturer = manufacturer;
  productFamilyFilter = families.some(item=>item.id===familyId) ? familyId : '';
  if ($('product-family-field')) $('product-family-field').hidden = !families.length;
  if ($('product-family-select')) {
    $('product-family-select').replaceChildren(new Option('全部系列', ''), ...families.map(item=>new Option(`${item.name} · ${item.count} 款`,item.id)));
    $('product-family-select').value = productFamilyFilter;
  }
  const choices = productsForManufacturer(catalog.products, manufacturer, productFamilyFilter);
  // Keep an explicitly restored/API-selected assembly variant without listing it elsewhere.
  const current = catalog.products.find(item => item.id === selectedId && item.pickerVisible === false && item.manufacturer === manufacturer && (!productFamilyFilter || item.family?.id === productFamilyFilter));
  const selectable = current ? [...choices, current] : choices;
  if ($('product-select')) {
    const select = $('product-select'); select.replaceChildren();
    if (families.length && !productFamilyFilter && !(manufacturer==='LILYGO'&&choices.some(item=>item.chronology?.date))) {
      for (const family of productFamilyGroups(choices)) {
        const group = element('optgroup'); group.label = family.name;
        group.append(...family.products.map(item=>new Option(productOptionLabel(item),item.id))); select.append(group);
      }
    } else select.append(...choices.map(item=>new Option(productOptionLabel(item),item.id)));
    if (current) select.append(new Option(productOptionLabel(current), current.id));
    if (selectable.some(item=>item.id===selectedId)) select.value = selectedId;
    select.disabled = !selectable.length;
  }
  text('product-count', `${choices.filter(item=>item.runtime?.board).length} / ${choices.length} 款`);
  if ($('product-count')) $('product-count').title = `已有板级适配（含部分支持） / 当前${productFamilyFilter ? '系列' : '厂商'}设备总数`;
  return selectable;
}
function renderModelOrigin(selected,mode) {
  if (!selected) return;
  if (mode==='2d') { text('model-origin','2D 视图 · 固件屏幕'); return; }
  text('model-origin', selected.model?.provenance === 'official-cad' ? '官方 CAD 模型 · 适用版本见来源' : selected.model?.provenance === 'dimension-photo-reconstruction' ? '照片与尺寸重建 · 未知结构已标注' : selected.model?.mode === 'screen-only' ? '屏幕调试模型 · 支撑框尺寸不代表实物' : selected.model?.mode === 'debug-placeholder' ? '结构未知的调试占位 · 不代表实物外观' : selected.model?.type === 'source-derived' ? selected.model.basis === 'manufacturer-cad' ? '厂家 CAD 与派生部件 · 内部结构有未知项' : '照片与尺寸建模 · 内部结构有未知项' : selected.model || selected.id === 'm5stack-stopwatch' ? '3D 模型 · 外观来源可查' : '模型待建 · 来源资料可查');
}
function renderProduct() {
  const selected = product(); if (!selected) return;
  const kind=$('firmware-kind');
  if(kind){const option=kind.querySelector('[value="sram-app"]');if(sramOption()){if(!option)kind.append(new Option('SRAM 应用直启','sram-app'));}else{if(kind.value==='sram-app')kind.value='merged';option?.remove();}}
  refreshConsolePorts();
  if($('firmware-file')){$('firmware-file').multiple=!sramProduct();$('firmware-file').accept=sramProduct()?'.bin,application/octet-stream':'.bin,.json,application/octet-stream';}
  if($('firmware-folder'))$('firmware-folder').closest('label').hidden=sramProduct();
  const localTitle=document.querySelector('#firmware-local .upload-area strong');if(localTitle)localTitle.textContent=sramProduct()?'选择 SRAM 应用镜像':'选择镜像或构建文件';
  if(!localFiles.length){text('local-file-name',sramProduct()?'SRAM 应用 .bin':'merged .bin、应用 .bin 或 flasher_args.json');text('local-build-status',localFileHint());}
  if(kind){const option=kind.querySelector('[value="m5burner"]');if(isM5Stack(selected)){if(!option)kind.append(new Option('burner.m5stack.com','m5burner'));}else{if(kind.value==='m5burner')kind.value='merged';option?.remove();}}
  if(kind){const option=kind.querySelector('[value="lilygo-spark"]');if(isLilygo(selected)){if(!option)kind.append(new Option('LILYGO Spark','lilygo-spark'));}else{if(kind.value==='lilygo-spark')kind.value='merged';option?.remove();}}
  if ($('browse-spark')) $('browse-spark').hidden = !isLilygo(selected);
  burnerUi?.setProduct(selected,{firmwareProduct:firmwareTargetProduct(selected,catalog.products)});sparkUi?.setProduct(selected);updateRemoteMode();
  if ($('manufacturer-select')) {
    const manufacturers = manufacturerNames(catalog.products);
    if (!manufacturers.includes(selected.manufacturer)) manufacturers.push(selected.manufacturer);
    $('manufacturer-select').replaceChildren(...manufacturers.map(name => new Option(manufacturerLabel(name), name)));
    $('manufacturer-select').value = selected.manufacturer;
    const keepFilter = (renderedProduct === selected.id || productChoiceTarget === selected.id) && productChoiceManufacturer === selected.manufacturer && (!productFamilyFilter || productFamilyFilter === selected.family?.id);
    renderProductChoices(selected.manufacturer, {familyId:keepFilter ? productFamilyFilter : selected.family?.id || '',selectedId:selected.id});
  }
  text('stage-title', selected.name); text('product-name', selected.name.replace(/^M5Stack /, ''));
  renderModelOrigin(selected,sceneView?.mode);
  text('product-model', productIdentityLabel(selected));
  text('product-symbol', selected.displayStatus === 'unknown' ? '?' : selected.display?.shape === 'round' ? '◉' : selected.display ? '▤' : '▧');
  if ($('product-select')) $('product-select').value = selected.id;
  const specs = $('product-specs');
  if (specs) {
    specs.replaceChildren();
    if (selected.manufacturer === 'LILYGO') specs.append(element('dt', '', '排序日期'), element('dd', '', productChronologyLabel(selected) || '日期待核对 · 排在已知日期之后'));
    for (const [label, value] of [['芯片', selected.module || selected.chip.toUpperCase()], ['存储', `${selected.runtime.flashMb == null ? 'Flash 待核对' : `${selected.runtime.flashMb} MB Flash${selected.runtime.flashMbBasis==='simulation'?'（模拟配置）':selected.runtime.flashMbBasis==='manufacturer-build-configuration'?'（编译配置）':''}`} / ${selected.runtime.psramMb == null ? 'PSRAM 待核对' : `${selected.runtime.psramMb} MB PSRAM${selected.runtime.psramMbBasis==='simulation'?'（模拟配置）':''}`}`], ['屏幕', selected.displayStatus === 'unknown' ? '屏幕资料待核对' : selected.display ? selected.display.debugLayout==='horizontal-composite'?`${selected.display.physicalPanels.length} × ${selected.display.physicalPanels[0].width} × ${selected.display.physicalPanels[0].height} 屏幕；调试画布 ${selected.display.width} × ${selected.display.height}`:`${selected.display.width} × ${selected.display.height} ${selected.display.type || selected.display.technology || selected.display.controller || ''}`.trim() : '串口输出 / 无屏幕'], ['接口', selected.interfaces.filter(item => item.external).map(item => item.name || item.type).join(' · ') || '详见产品元信息']]) {
      specs.append(element('dt', '', label), element('dd', '', value));
    }
  }
  if(specs)for(const port of selected.interfaces.filter(port=>port.external===true)){const names=reservedPinNames(port);if(names.length)specs.append(element('dt','','内部占用，不可外接'),element('dd','',`${t(port.name||port.type)} · ${names.join(' / ')}`));}
  const compatibility = $('compatibility');
  if (compatibility) renderHintList(compatibility, productHints(selected));
  const source = selected.sources?.[0];
  if ($('product-source')) { $('product-source').hidden = !source; if (source) $('product-source').href = source.url; }
  if ($('product-adaptation')) $('product-adaptation').href = `./adaptation.html?id=${encodeURIComponent(selected.id)}`;
  if (renderedProduct !== selected.id) {
    renderedProduct = selected.id; showVisualProduct(selected); frameCount = 0; text('frame-count', '0 帧'); renderFirmwareLibrary();
    void knowledgePanel?.show(selected);
  }
  renderControls();
  window.aiespWorkbench?.refreshControllerSelection?.();
}
function setFirmwareTab(tab) {
  firmwareTab = tab;
  document.querySelectorAll('[data-firmware-tab]').forEach(button => { const active = button.dataset.firmwareTab === tab; button.classList.toggle('active', active); button.setAttribute('aria-pressed', String(active)); });
  for (const name of ['library', 'remote', 'local']) if ($(`firmware-${name}`)) $(`firmware-${name}`).hidden = name !== tab;
  renderTransport();
  if (tab === 'remote') firmwareHistory?.render();
  updateRemoteMode();
}
function updateRemoteMode() {
  const burner=$('firmware-kind')?.value==='m5burner'&&isM5Stack(product());
  const spark=$('firmware-kind')?.value==='lilygo-spark'&&isLilygo(product());
  if($('firmware-url-fields'))$('firmware-url-fields').hidden=burner||spark;
  if($('firmware-burner'))$('firmware-burner').hidden=!burner;
  if($('firmware-spark'))$('firmware-spark').hidden=!spark;
  const hint=document.querySelector('#firmware-url-fields .helper');if(hint)hint.textContent=sramProduct()?'远程服务器需允许 CORS。裸机 BIN 请选择“SRAM 应用直启”；清单须指定 app_direct:true 与唯一 app 镜像。':c5Product()?'远程服务器需允许 CORS。完整 Flash 镜像采用 ROM 启动；裸机诊断 BIN 请选择“SRAM 应用直启”。':'远程服务器需允许 CORS。自动识别完整镜像或 app.bin；完整启动环境请提供烧录清单。';
  if(burner&&firmwareTab==='remote')burnerUi?.activate();else burnerUi?.deactivate();
  if(spark&&firmwareTab==='remote')sparkUi?.activate();else sparkUi?.deactivate();
}
function renderFirmwareLibrary() {
  const select = $('firmware-select'); if (!select) return;
  select.replaceChildren();
  for (const [label, firmwares] of firmwareGroups(catalog.firmwares, product(), product()?.defaultFirmwareId)) {
    const group = element('optgroup'); group.label = label;
    for (const firmware of firmwares) group.append(new Option(firmware.name, firmware.id));
    select.append(group);
  }
  const current = scopedFirmwares().find(item => firmwareSourceMatches(item.source, scene.firmware));
  if (current) select.value = current.id;
  else if (scene.firmware) { select.prepend(new Option('当前使用自定义固件', '')); select.value = ''; }
  else if (preserveUnspecifiedFirmware) { select.prepend(new Option('此配置未指定固件', '')); select.value = ''; }
  if (!select.options.length) select.append(new Option('暂无收录固件', ''));
  renderFirmwareNote(scopedFirmwares().find(item => item.id === select.value));
}
function renderFirmwareNote(firmware) {
  const node = $('firmware-note'); if (!node) return;
  renderHintList(node, firmwareHints(firmware));
  firmwareUpdates?.show(firmware);
}
function reflectFirmwareSource({preserveLocal = false} = {}) {
  if (!scene.firmware) {
    renderFirmwareLibrary();
    if ($('firmware-url')) $('firmware-url').value = '';
    if ($('firmware-sha')) $('firmware-sha').value = '';
    if (preserveLocal && localFile && firmwareTab === 'local') return;
    const active=v3ProjectServices?.project.controller.get(),selection=active?.build.selection?.type;
    if(localSource&&active?.scene?.productId===scene.productId&&['import','build'].includes(selection)){setFirmwareTab('local');return;}
    clearLocalFiles();
    if ($('firmware-file')) $('firmware-file').value = '';
    text('local-file-name', sramProduct()?'SRAM 应用 .bin · 文件留在本机':'merged .bin · 文件留在本机'); setFirmwareTab('library'); return;
  }
  const known = scopedFirmwares().find(item => firmwareSourceMatches(item.source, scene.firmware));
  if (known && $('firmware-select')) { $('firmware-select').value = known.id; renderFirmwareNote(known); setFirmwareTab('library'); }
  else if ($('firmware-url')) {
    remoteModeSelection=scene.firmware.bootMode||scene.firmware.archive?{url:scene.firmware.url,sha256:scene.firmware.sha256||'',bootMode:scene.firmware.bootMode,...(scene.firmware.archive?{archive:clone(scene.firmware.archive)}:{})}:null;
    $('firmware-url').value = scene.firmware.manifestUrl || scene.firmware.url || '';
    const provider=matchingHubFirmware(scene.firmware)?.provider;
    $('firmware-kind').value = provider|| (scene.firmware.manifestUrl ? 'manifest' : sramOption()&&scene.firmware.bootMode==='app-direct'?'sram-app':'merged'); $('firmware-sha').value = scene.firmware.sha256 || ''; setFirmwareTab('remote');
  }
}
function sourceFromInputs() {
  if (embedded) return scene.firmware;
  if (firmwareTab === 'local') {
    if (!localSource) throw new Error(sramProduct()?'请选择一个通过校验的 SRAM 应用 .bin。':'请补齐本地镜像与 flasher_args.json 所列文件。');
    return localSource;
  }
  if (firmwareTab === 'remote') {
    if(remoteHub()){
      const selected=remoteHub().current();if(!selected?.source)throw Error('请先选择可直接加载的固件和版本。');return clone(selected.source);
    }
    const url = $('firmware-url').value.trim(); if (!url) throw new Error('请输入固件地址。');
    const result = {[ $('firmware-kind').value === 'manifest' ? 'manifestUrl' : 'url' ]: url};
    if($('firmware-kind').value==='sram-app')result.bootMode='app-direct';
    const hash = $('firmware-sha').value.trim(); if (hash) result.sha256 = hash;
    if(result.url&&remoteModeSelection?.url===url&&remoteModeSelection.sha256===hash){if(remoteModeSelection.bootMode&&$('firmware-kind').value!=='sram-app')result.bootMode=remoteModeSelection.bootMode;if(remoteModeSelection.archive)result.archive=clone(remoteModeSelection.archive);}
    return result;
  }
  const selected = scopedFirmwares().find(item => item.id === $('firmware-select')?.value);
  if (!selected) throw new Error('请先选择固件。');
  if (!selected.source) throw new Error('当前条目仅收录资料链接，尚未配置固件文件。请选择其他固件，或通过远程地址、本地文件加载。');
  const source = clone(selected.source);
  if (firmwareSourceMatches(scene.firmware, source) && scene.firmware.sha256) source.sha256 = scene.firmware.sha256;
  return source;
}
function renderControls() {
  const controls = product()?.controls.filter(isPressControl) || [];
  const bindings = $('key-bindings'), buttons = $('device-buttons'); bindings?.replaceChildren(); buttons?.replaceChildren();
  const keyboardOpen = $('device-keyboard')?.open || false; $('device-keyboard')?.remove();
  let matrixBindings=null,matrixButtons=null,buttonTarget=buttons;
  if(buttons && controls.filter(control=>control.type==='button').length>3){
    const menu=element('details','device-button-menu');menu.append(element('summary','','按键'));
    buttonTarget=element('div','device-button-options');menu.append(buttonTarget);buttons.append(menu);
  }
  if(controls.some(control=>control.type==='matrix-key')) {
    if(bindings){const details=element('details','matrix-key-bindings'),summary=element('summary','','键盘映射');matrixBindings=element('div','matrix-bindings-grid');details.append(summary,matrixBindings);bindings.append(details);}
    if(buttons){const details=element('details','device-keyboard');details.id='device-keyboard';details.open=keyboardOpen;details.append(element('summary','','屏幕键盘'));matrixButtons=element('div','device-matrix');matrixButtons.style.gridTemplateColumns=`repeat(${Math.max(...controls.filter(c=>c.type==='matrix-key').map(c=>c.column))+1},minmax(0,1fr))`;details.append(matrixButtons);buttons.closest('.transport').after(details);}
  }
  if (!controls.length && bindings) bindings.append(element('span', 'helper', '此设备没有可映射的按键。'));
  for (const control of controls) {
    const name = (typeof control.name === 'string' && control.name.trim()) || control.id;
    const code = Object.keys(scene.keyMapping).find(key => scene.keyMapping[key] === control.id);
    if (bindings) {
      const row = element('div', 'key-binding'); row.append(element('span', '', control.type==='matrix-key'||!Number.isInteger(control.pin)?name:`${name} · GPIO ${control.pin}`));
      const binding = element('button', '', code ? code.replace(/^Key/, '') : '未映射'); binding.type = 'button'; binding.setAttribute('aria-label', `重新映射 ${name} 的键盘按键`);
      binding.addEventListener('click', () => {
        recordingControl = control.id; document.querySelectorAll('.key-binding button').forEach(node => node.classList.remove('recording'));
        binding.classList.add('recording'); binding.textContent = '请按键';
      }); row.append(binding); (control.type==='matrix-key'?matrixBindings:bindings).append(row);
    }
    if (buttons) {
      const button = element('button', 'device-button'); button.dataset.control = control.id; button.setAttribute('aria-label', `按住 ${name}`);
      const label=control.type==='matrix-key'?name.split(' / ')[0]:name.replace('Button ', '按键 ');
      button.append(document.createTextNode(({Backspace:'⌫',Enter:'↵',Space:'␣',Shift:'⇧'})[label]||label));button.title=name+(code?` · ${code}`:''); if (code) button.append(element('kbd', '', code.replace(/^Key/, '')));
      button.addEventListener('pointerdown', event => { if (event.button !== 0) return; event.preventDefault(); button.setPointerCapture(event.pointerId); sendInput({type: 'button', id: control.id, pressed: true}, `pointer:${event.pointerId}`); });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(type, event => sendInput({type: 'button', id: control.id, pressed: false}, `pointer:${event.pointerId}`));
      button.addEventListener('click', event => { if (event.detail === 0) { void sendInput({type: 'button', id: control.id, pressed: true}, 'activation'); void sendInput({type: 'button', id: control.id, pressed: false}, 'activation'); } }); if(control.type==='matrix-key'){button.classList.add('matrix-key');button.style.gridRow=control.row+1;button.style.gridColumn=control.column+1;matrixButtons.append(button);}else buttonTarget.append(button);
    }
  }
}
async function sendInput(event, source = 'scene') {
  if (sceneView?.previewOnly) return;
  await transportUi?.beforeHumanInput();
  if (status !== 'running' || sceneView?.previewOnly) return;
  if (event.type === 'button') return humanButtons.input(event, source);
  try { checkPrimaryControl('run_input',event); await runtime.input(event); } catch (error) { report(error); }
}
function imuLinkContext() {
  return {session:imuSceneSession, available:!!imuModelForBoard(product()?.runtime?.board), status, mode:sceneView?.mode,
    preview:sceneView?.previewOnly, flight:scene?.flight?.enabled === true,
    recording:['preparing','playing','recording'].includes(recordingState.status), hidden:document.hidden};
}
function renderImuLink({reset = false} = {}) {
  if (!imuLink) return;
  const state = imuLink.sync({reset}), button = $('imu-scene-link');
  sceneView?.setOrientationEnabled(state.enabled && !state.reason);
  if (!button) return;
  button.hidden = !state.available; button.disabled = !!state.reason;
  button.setAttribute('aria-pressed', String(state.enabled)); button.classList.toggle('active', state.enabled);
  button.textContent = state.enabled ? 'IMU 联动：开' : 'IMU 联动';
  button.title = ({flight:'飞行环境正在控制 IMU，请先关闭飞行环境。', preview:'外观预览不影响运行中的设备。', recording:'录制和回放不包含 IMU 联动，请结束后再开启。', '2d':'切换到 3D 后可开启 IMU 联动。', 'not-running':'启动固件后可开启 IMU 联动。'})[state.reason]
    || (state.enabled ? '拖动模型改变虚拟 IMU；关闭后保留当前姿态。虚拟轴不代表实物安装方向。' : '开启后拖动模型同步虚拟 IMU。默认关闭，虚拟轴未按实物校准。');
}
function sendOrientation(sample) { return imuLink?.offer(sample); }

function renderValidation() {
  const node = $('validation-notes'); if (!node) return;
  const validation = validateScene(scene, catalog); node.replaceChildren();
  const labels = {LOGICAL_UART: '逻辑 UART 输入不验证 GPIO 接线、波特率时序或外部供电。', PHYSICAL_WIRING_UNSUPPORTED: '物理接线已记录；当前适配器不会执行这条电气连接。', ACCESSORY_MODEL_UNAVAILABLE: 'DIY 配件仅保存设计，尚无可执行的外设模型。'};
  for (const warning of validation.warnings.filter(item => labels[item.code])) node.append(element('p', '', labels[warning.code]));
  for (const error of validation.errors) node.append(element('p', '', `${error.path}: ${error.message}`));
}
function renderScene() {
  if (!scene || !catalog) return;
  renderProduct(); renderAccessories(); renderValidation(); renderTransport();
  sceneView?.setMode(scene.view.deviceView);
  sceneView?.setAppearance(scene.view.appearance);
  renderAppearance();
  if (embedded) {
    showFirmwareReferences($('firmware-references'), scene.firmware ? [] : scopedFirmwares());
    text('edit-scene', scene.firmware ? '编辑 ↗' : '在工作台选择固件 ↗');
    $('edit-scene').href = shareUrl('studio', {strictRecording: false, autostart: false});
  }
}
function showVisualProduct(selected, {previewOnly=false} = {}) {
  renderImuLink({reset:true});
  sceneView?.setProduct(selected,{previewOnly});
  if ($('scene-mount')) $('scene-mount').dataset.visualProductId=selected.id;
  sceneView?.setAppearance(scene?.view?.appearance);
  if (!previewOnly && lastRuntimeState?.product?.id===selected.id) {
    sceneView?.updateLeds(lastRuntimeState.leds);sceneView?.updateServos(lastRuntimeState.servos);
    sceneView?.setMotorsRunning(status==='running');sceneView?.updateMotors(lastRuntimeState.motors,lastRuntimeState.motorOutput);
    sceneView?.updateFlight(lastRuntimeState.flight);renderAccessories();
  }
  renderAppearance(); renderImuLink();
}
function renderAppearance() {
  if ($('shell-settings')) $('shell-settings').hidden = scene.view.deviceView !== '3d' || sceneView?.hasShell === false || (!product()?.display && !product()?.model);
  const shell = scene.view.appearance?.shell || sceneView?.getAppearance()?.shell || SHELL_DEFAULT;
  if ($('shell-preset')) $('shell-preset').value = scene.view.appearance ? shellPreset(shell) : 'original';
  if ($('shell-color')) $('shell-color').value = shell.color;
  if ($('shell-opacity')) $('shell-opacity').value = Math.round(shell.opacity * 100);
  if ($('shell-finish')) $('shell-finish').value = shell.finish;
  text('shell-opacity-value', `${Math.round(shell.opacity * 100)}%`);
}
function renderInspection() {
  const control = $('inspection-control'), slider = $('inspect-model');
  if (!control || !slider) return;
  const state = sceneView?.getInspection();
  const value = Math.round((state?.progress ?? 0) * 100);
  control.hidden = !state?.available || sceneView.mode !== '3d';
  slider.disabled = !!state?.blockedByAccessories;
  control.title = t(slider.disabled ? '移除外接配件后，可调节爆炸图。' : '拖动滑块分开零件，移到 0% 恢复装配。');
  slider.value = value;
  slider.setAttribute('aria-valuetext', `${value}%`);
  text('inspection-percent', `${value}%`);
}
function appearanceFromInputs() {
  return {shell: {color: $('shell-color').value, opacity: Number($('shell-opacity').value) / 100, finish: $('shell-finish').value}};
}
function updateAppearance(appearance) {
  const view = clone(scene.view);
  if (appearance) view.appearance = appearance; else delete view.appearance;
  return runtime.updateSceneMetadata({view});
}
function mountAppearance() {
  const controls = $('model-appearance-controls'); if (!controls) return;
  const stylesheet=document.createElement('link');stylesheet.rel='stylesheet';stylesheet.href=new URL('./shell-design.css',import.meta.url).href;document.head.append(stylesheet);
  const details = element('details', 'shell-settings'); details.id = 'shell-settings';
  details.innerHTML = `<summary>外壳</summary><div class="shell-settings-body">
    <label for="shell-preset">展示预设</label><select id="shell-preset">${Object.entries(SHELL_PRESET_LABELS).map(([id,label])=>`<option value="${id}">${label}</option>`).join('')}<option value="custom" disabled>自定义</option></select>
    <label for="shell-color">外壳颜色</label><input id="shell-color" type="color" value="#080a0b">
    <label for="shell-opacity">不透明度 <output id="shell-opacity-value" for="shell-opacity">100%</output></label><input id="shell-opacity" type="range" min="0" max="100" step="1" value="100">
    <label for="shell-finish">表面效果</label><select id="shell-finish"></select>
    <p class="helper">自定义展示配色。未知内部结构以 UNKNOWN 占位。</p><button id="reset-shell" class="button quiet tiny" type="button">恢复原色</button>
  </div>`;
  controls.append(details);
  $('shell-finish').replaceChildren(...SHELL_FINISHES.map(({id, label}) => new Option(label, id)));
  bind('shell-preset', 'change', () => action(() => {
    const key = $('shell-preset').value;
    return updateAppearance(key === 'original' ? null : {shell: clone(SHELL_PRESETS[key])});
  }));
  for (const id of ['shell-color', 'shell-opacity', 'shell-finish']) {
    bind(id, 'input', () => {
      const appearance = appearanceFromInputs(); sceneView?.setAppearance(appearance);
      text('shell-opacity-value', `${Math.round(appearance.shell.opacity * 100)}%`);
      $('shell-preset').value = shellPreset(appearance.shell);
    });
    bind(id, 'change', () => action(() => updateAppearance(appearanceFromInputs())));
  }
  bind('reset-shell', 'click', () => action(() => updateAppearance(null)));
  const detachStickers=mountStickerControls({container:details.querySelector('.shell-settings-body'),view:sceneView,onError:report,onMessage:toast});
  window.addEventListener('pagehide',detachStickers,{once:true});
}
async function setDeviceMode(mode) {
  const actual=sceneView.setMode(mode);
  if (scene.view.deviceView!==actual) await runtime.updateSceneMetadata({view:{...scene.view,deviceView:actual}});
  return actual;
}
function reflectMode(mode, unavailable = false) {
  window.aiespWorkbench?.viewChanged?.();
  renderModelOrigin(product(),mode);
  renderImuLink();
  for (const candidate of ['2d', '3d']) { const button = $(`view-${candidate}`); if (button) { button.classList.toggle('active', mode === candidate); button.setAttribute('aria-pressed', String(mode === candidate)); } }
  if ($('view-3d')) $('view-3d').disabled = unavailable;
  const touch = product()?.runtime?.board && (product()?.runtime?.touch ?? product()?.display?.touch);
  text('stage-gesture', mode === '3d' ? `拖动对象移动 · 按住 Alt 显示三轴环，悬停箭头显示角度尺 · Shift＋拖动平移 · 滚轮缩放${touch ? ' · 点击或滑动触摸屏' : ''}` : touch ? '点击或滑动触摸屏 · 按键支持键盘映射' : '实际固件画面 · 按键支持键盘映射');
}
async function configure(next, {reflectSource = false,configureProject} = {}) {
  const validation = validateScene(next, catalog);
  if (!validation.valid) throw Object.assign(new Error(validation.errors.map(item => `${item.path}: ${item.message}`).join('\n')), {code: 'INVALID_SCENE'});
  if ($('firmware-issue')) $('firmware-issue').hidden = true;
  await transportUi?.settleForConfiguration();
  await releaseHumanInputs();
  uiConfiguring = true;
  try { if(configureProject)await configureProject(next);else if(v3ProjectServices)await v3ProjectServices.project.configureScene(next);else await runtime.configure(next); } finally { uiConfiguring = false; }
  if (reflectSource) reflectFirmwareSource();
  text('load-status', configurationMessage('配置已更新，启动时会重新加载固件。'));
}
function configurationMessage(message) {
  if (!product()?.runtime.board) return '尚未完成适配，当前只能预览设备。';
  return scene?.firmware || localSource ? message : '请先选择固件。';
}
async function loadSelected() {
  checkPrimaryControl('firmware_load');
  if(v3ProjectServices&&firmwareTab==='local'){
    const selected=localSource,selectedProduct=scene.productId;
    await v3LocalSave;
    if(!selected||selected!==localSource||selectedProduct!==scene.productId)throw new Error('设备或本地固件选择已改变，请重新点击运行。');
    await v3ProjectServices.execute('firmware_load',{source:'project'});
    return selected;
  }
  if ($('toast')?.classList.contains('error')) { clearTimeout(toastTimer); $('toast').hidden = true; }
  if ($('firmware-issue')) $('firmware-issue').hidden = true;
  const selectedProductId=scene.productId,selectedSource=sourceFromInputs();
  const source = await prepareBurnerSource(selectedSource);
  if(scene.productId!==selectedProductId||(source!==selectedSource&&!firmwareSourceMatches(sourceFromInputs(),selectedSource)))throw new Error('设备或固件选择已改变，请重新点击运行。');
  const known = currentCatalogFirmware();
  const history = !embedded && firmwareTab === 'remote' ? {
    url:source.manifestUrl || source.url, kind:source.manifestUrl ? 'manifest' : 'merged', sha256:source.sha256 || '',
    ...(source.bootMode?{bootMode:source.bootMode}:{}),...(source.archive?{archive:clone(source.archive)}:{}),
    productId:scene.productId, ...(known?.sharedTargetId?{firmwareTargetId:known.sharedTargetId}:{}), lastUsedAt:Date.now(), name:known?.name || firmwareHistoryName(source.manifestUrl || source.url), version:known?.version || known?.revision || '',
    ...(['m5burner','lilygo-spark'].includes(known?.provider)?{provider:known.provider,deviceId:known.deviceId,firmwareId:known.firmwareId}:{}),
  } : null;
  if (history && !history.provider) firmwareHistory?.remember(history);
  const next = clone(scene); next.firmware = source.file || source.files ? null : source;
  checkPrimaryControl('firmware_load');
  await configure(next);
  let state;
  const recovered=new Set();
  for(;;) {
    checkPrimaryControl('firmware_load');
    try {state=await runtime.loadFirmware(source);break;}
    catch(error) {
      const pinned=firmwareRecoverySource(error,source),key=JSON.stringify(pinned);
      if(!pinned||recovered.has(key)||recovered.size>=32)throw error;
      if(!await recoverFirmwareDownload({error,source,firmware:known,issueUrl:buildRunIssueUrl(errorContext(error))}))throw Object.assign(new Error('已取消下载恢复。'),{code:'RECOVERY_CANCELLED'});
      if(scene.productId!==next.productId||scene.runtimeConfigurationId!==next.runtimeConfigurationId||!firmwareSourceMatches(scene.firmware,source))throw new Error('设备或固件选择已改变，请重新点击运行。');
      recovered.add(key);
      if($('toast')?.classList.contains('error')){clearTimeout(toastTimer);$('toast').hidden=true;}
      if($('firmware-issue'))$('firmware-issue').hidden=true;
    }
  }
  if (history) {
    const metadata = state.firmware?.metadata;
    const digest = state.firmware?.manifestHash || state.firmware?.artifacts[0]?.sha256;
    if(!source.manifestUrl)history.bootMode=state.firmware?.appDirect?'app-direct':'rom';
    const catalogMatch = known?.source?.sha256 && known.source.sha256.toLowerCase() === digest;
    if(history.provider){
      pendingRemoteHistory={...history,sha256:digest};(history.provider==='m5burner'?burnerUi:sparkUi)?.pin(digest,history.bootMode);
    }else firmwareHistory?.remember({...history, name:catalogMatch ? history.name : metadata?.name || firmwareHistoryName(history.url), version:catalogMatch ? history.version || metadata?.version : metadata?.version || ''});
  }
  if(state.firmware?.sramApp)toast('SRAM 应用已加载；重启将重新加载同一镜像。');
  else if(state.firmware?.appDirect)toast('已识别为应用镜像，采用应用直启；未提供 bootloader 和分区表，部分功能可能不可用。');
  return source;
}
function defaultFirmware(next) {
  preserveUnspecifiedFirmware = false;
  const selected = catalog.products.find(item => item.id === next.productId);
  const firmware = firstFirmware(catalog.firmwares, selected);
  if (firmware?.source) next.firmware = clone(firmware.source); return next;
}

function allDefinitions() {
  const items = new Map([...catalog.accessories, ...localDefinitions, ...(scene.localAccessories || [])].map(item => [item.id, item])); return [...items.values()];
}
let accessoryChoiceProductId = '', inspectedAccessoryId = '', lastAccessoryNote;
function inspectAccessorySelection(id) {
  inspectedAccessoryId=id;
  const item=definition(id);
  if(!item||!assemblyWorkbench)return;
  // Sensor refreshes can repaint this panel many times per second.
  const prior=lastAccessoryNote;
  if(!prior||prior.item!==item||prior.productId!==scene.productId||prior.assembly!==scene.assembly||prior.applied!==scene.accessories){
    const preview=assemblyWorkbench.accessoryPreview();
    const note=accessorySelectionNote(item,preview.inspect(item));
    lastAccessoryNote=preview.pending?null:{item,productId:scene.productId,assembly:scene.assembly,applied:scene.accessories,note};
    text('accessory-filter-note',note);
  }else text('accessory-filter-note',prior.note);
}
function renderAccessoryChoices(preferred = {}) {
  if (!$('accessory-select')) return;
  const sameProduct=accessoryChoiceProductId===scene.productId;
  const previous=sameProduct?{group:$('accessory-interface')?.value,brand:$('accessory-brand')?.value,id:$('accessory-select')?.value}:{};
  const choices=accessoryBrowserChoices(allDefinitions(),{...previous,...(preferred.id?{group:ALL_ACCESSORY_INTERFACES}:{}),...preferred},assemblyWorkbench?.families());
  accessoryChoiceProductId=scene.productId;
  const interfaces=$('accessory-interface');
  if(interfaces){
    interfaces.replaceChildren(new Option(`不限${choices.groupLabel}`,ALL_ACCESSORY_INTERFACES),...choices.groups.map(group=>new Option(group.name,group.id)));interfaces.value=choices.group;
    const label=document.querySelector('label[for="accessory-interface"]');if(label?.firstChild?.nodeType===Node.TEXT_NODE)label.firstChild.textContent=choices.groupLabel;
  }
  const brands=$('accessory-brand');
  if(brands){brands.replaceChildren(new Option('不限',ALL_ACCESSORY_BRANDS),...choices.brands.map(brand=>new Option(manufacturerLabel(brand),brand)));if(!choices.brands.length)brands.append(new Option('暂无配件',''));brands.value=choices.brand;brands.disabled=busy||status==='loading'||!choices.brands.length;}
  const selector=$('accessory-select');selector.replaceChildren(...choices.choices.map(item=>{
    const prefix=`${choices.brand} `;
    return new Option(item.name.startsWith(prefix)?item.name.slice(prefix.length):item.name,item.id);
  }));
  if(!choices.choices.length)selector.append(new Option('此分组暂无收录配件',''));
  selector.value=choices.id;selector.disabled=busy||status==='loading'||!choices.choices.length;
  $('add-accessory').disabled=busy||status==='loading'||!choices.id;
  if(preferred.id || (sameProduct && inspectedAccessoryId && inspectedAccessoryId===choices.id))inspectAccessorySelection(choices.id);
  else {inspectedAccessoryId='';lastAccessoryNote=null;text('accessory-filter-note',choices.notice);}
}
function renderAccessories() {
  renderAccessoryChoices();
  assemblyWorkbench?.render();
  const draftGraph=assemblyWorkbench?.observe().graph,visualDevices=draftGraph?.devices||scene.accessories,assemblyPresentation=assemblyWorkbench?.presentation()||null;
  text('accessory-count', String(visualDevices.length));
  if ($('clear-accessories')) $('clear-accessories').disabled=busy||status==='loading'||!visualDevices.length;
  sceneView?.setAssemblyPoses?.(draftGraph?.positions3d||{});
  sceneView?.setAssemblyRotations?.(draftGraph?.rotations3d||{});
  sceneView?.setAssemblyPresentation?.(assemblyPresentation);
  // An imported kit supplies its own mechanical parts. Keep local electrical
  // entries in the wiring graph even when the user removes their 3D body.
  const previews=visualDevices.filter(item=>{
    const part=scene.accessories.find(applied=>applied.id===item.id);
    return !(part?.catalogId.startsWith('local:')&&part.wiring?.mode==='visual'&&
      part.parameters?.modelId&&part.parameters?.nodeId);
  });
  sceneView?.setAccessories(previews.map(item => { const value = definition(item.catalogId),applied=scene.accessories.find(d=>d.id===item.id),wiring=applied?.wiring||{mode:'visual'},assemblyConnection=draftGraph?.links.find(link=>link.kind==='cable'&&link.a&&link.b?.nodeId===item.id)||null;return value && {...value, instanceId: item.id, modelPorts:assemblyPresentation?.ports.find(node=>node.id===item.id)?.ports||[], wiring,assemblyManaged:!!assemblyWorkbench,assemblyConnection,physicalButtonSupported:!!(applied&&(unitButtonRoute(product(),applied,value,scene,catalog)||unitDualButtonRoute(product(),applied,value,scene,catalog))), physicalSupported:!!(applied&&physicalAccessoryRoute(product(),applied,value,scene,catalog)), connected:accessoryInputState.find(state=>state.accessoryId===item.id)?.connected ?? true,effectiveConnected:accessoryInputState.find(state=>state.accessoryId===item.id)?.effectiveConnected ?? true}; }).filter(Boolean));
  if (embedded && !$('accessory-list')) {
    const details = element('details', 'embed-accessories'); details.id = 'embed-accessories';
    const summary = element('summary', '', '配件与 GPS 数据'), content = element('div'); content.id = 'accessory-list'; details.append(summary, content); $('session-tools-mount').after(details);
  }
  const powerAvailable = hasPowerEnvironment(product()), embedAccessories = $('embed-accessories');
  if (embedAccessories) {
    embedAccessories.hidden = !scene.accessories.length && !powerAvailable;
    embedAccessories.querySelector('summary').textContent = powerAvailable ? '虚拟电源与配件' : '配件与 GPS 数据';
  }
  for (const [id, pending] of gpsLookups) if (!scene.accessories.some(item => item.id === id) || pending.productId !== scene.productId) { pending.aborter.abort(); gpsLookups.delete(id); }
  const list = $('accessory-list'); if (!list) return; list.replaceChildren();
  appendPowerEnvironmentControls(list, {
    product: product(),
    scene,
    state: lastRuntimeState?.powerEnvironment,
    status,
    onInput: event => sendInput(event, 'stickc-plus-power-panel'),
    onInitial: power => action(async () => {
      const next = clone(scene);
      next.environment = {power};
      await configure(next);
      toast('初始虚拟电源已保存，启动固件后生效。');
    }),
  });
  if (!scene.accessories.length && !v3ProjectServices) list.append(element('p', 'empty-list', visualDevices.length?'配件已在拼搭草稿中；应用接线后，已适配的运行控件会显示在这里。':'连接 GPS、传感器，或设计自己的配件。'));
  for (const instance of scene.accessories) {
    const item = definition(instance.catalogId); if (!item) continue;
    const route=physicalAccessoryRoute(product(),instance,item,scene,catalog),hub=route?.hub,rgb=route?.model==='sk6812-u003',angle=route?.control==='knob',environment=route?.control==='environment',light=route?.control==='illuminance',motion=route?.control==='motion';
    const card = element('article', 'accessory-card');
    const heading = element('div', 'accessory-card-header'), identity = element('div');
    identity.append(element('h3', '', item.name), element('span', 'small-label', route ? (hub?`四线并联分线 · ${product().name} Grove`:environment||light?`真实 I²C · ${product().name} · SDA G${route.pins[0]} / SCL G${route.pins[1]}`:rgb?'客体 RMT · StopWatch Port A · 黄线 G10':angle?'模拟电压 · StopWatch Port A · 白线 G11 / ADC2_CH0':route.controls?'物理 GPIO · 红 G10 / 蓝 G11':route.output==='relay-u023'?'客体 GPIO · 黄线 G10 · 高电平吸合':'物理 GPIO · StopWatch Port A · 白线 G11') : item.model.id === 'uart-nmea' ? `${item.controller || 'NMEA'} · ${instance.parameters.baudRate || item.parameters.baudRate} baud · 逻辑 UART1` : `${item.visual?.modelUrl ? '3D 外观与接线资料' : '仅元信息'} · 行为模型未实现`));
    const remove = element('button', 'icon-button', '×'); remove.setAttribute('aria-label', `移除 ${item.name}`);
    remove.addEventListener('click', () => action(async () => { if(assemblyWorkbench){await assemblyWorkbench.edit({type:'remove',id:instance.id});toast('已从拼搭草稿移除，可撤销；应用后更新运行设备。');return;}const next = clone(scene),descendants=new Set(accessoryDescendantIds(next.accessories,instance.id)); next.accessories = next.accessories.filter(other => other.id !== instance.id).map(other=>descendants.has(other.id)?{...other,wiring:{mode:'visual'}}:other); pruneDefinitions(next); await configure(next); }));
    heading.append(identity, remove); card.append(heading);
    card.append(element('p', 'helper', route ? (hub?'三个出口共用原来的两根信号线；不增加 GPIO，也不切换 I²C 地址。支持最多八层 U006 路径；同信号与重复地址争用会拒绝。未模拟线路阻抗、总负载和信号完整性。出口线缆暂未显示：逐针方位待核对。':motion?'模拟视场内持续的红外变化；需固件开启 Grove 5V。停止变化后保持高电平 2 个客体秒，期间可再次触发。采用 M5 标称时序，未模拟预热、锁定窗口或真实光学响应。':light?'设置传感器接收到的照度，由固件通过 BH1750 读取；需开启 Grove 5V。曝光时间、分辨率和饱和由客体命令决定；未模拟光谱或壳体遮光。':environment?'设置外界温湿度和气压，由固件通过 SHT40 / BMP280 协议读取；需开启 Grove 5V。加热、实物噪声和热响应尚未模拟。':rgb?'需固件开启 Grove 5V，通过 G10 RMT 发送 3 颗 GRB 数据；软件 GPIO 波形与串级出口尚未支持。':angle?'采用官方 10k 标称曲线，需固件开启 Grove 5V 并读取 ADC2_CH0；实物版次、方向和转角尚未校准。':route.output==='relay-u023'?'需固件开启 Grove 5V 并使 G10 输出高电平。仅理想线圈和 COM/NO/NC 状态；外接负载、电弧和机械延迟未模拟。':'需固件开启 Grove 5V；按下为低电平，释放电平由供电决定。') : item.model.id === 'uart-nmea' ? '向 UART1 注入 NMEA 数据；未模拟物理接线、供电或无线信号。' : '此配件可导出和分享；不会自动执行电路或协议行为。'));
    if(!assemblyWorkbench&&['passive-hub-u006','gpio-button-u027','gpio-dual-button-u025-v11','gpio-relay-u023','sk6812-u003','potentiometer-u005-10k-curve','sht40-bmp280-u001d','bh1750fvi-u136','pir-u004-m5-2s'].includes(item.model.id)) {
      const label=element('label','','连接位置'),select=element('select');select.setAttribute('aria-label',`${item.name} 连接位置`);
      const choices=[{label:'仅外观',wiring:{mode:'visual'}},...accessoryPhysicalDestinations(product(),instance,item,scene,catalog).map(wiring=>({label:wiring.interfaceId?product().interfaces.find(port=>port.id==='grove')?.name||'Grove':`Unit Hub ${wiring.viaAccessoryId} · ${wiring.portId}`,wiring}))];
      for(const choice of choices){const option=element('option','',choice.label);option.value=JSON.stringify(choice.wiring);select.append(option);}select.value=JSON.stringify(choices.find(choice=>Object.keys(choice.wiring).length===Object.keys(instance.wiring).length&&Object.entries(choice.wiring).every(([key,value])=>instance.wiring[key]===value))?.wiring||{mode:'visual'});
      select.addEventListener('change',()=>action(async()=>{const next=clone(scene);next.accessories.find(other=>other.id===instance.id).wiring=JSON.parse(select.value);await configure(next);}));label.append(select);card.append(label);
    }
    const details = element('details'); details.append(element('summary', '', '接线与参数'));
    const wiring = element('textarea'); wiring.rows = 3; wiring.readOnly=!!assemblyWorkbench; wiring.value = JSON.stringify(instance.wiring, null, 2); wiring.setAttribute('aria-label', `${item.name} 接线 JSON`);
    const parameters = element('textarea'); parameters.rows = 3; parameters.value = JSON.stringify(instance.parameters, null, 2); parameters.setAttribute('aria-label', `${item.name} 参数 JSON`);
    details.append(element('label', '', '接线定义（logical、physical 或 visual）'), wiring, element('label', '', '配件参数'), parameters);
    const save = element('button', 'button', '应用配置');
    save.addEventListener('click', () => action(async () => { const next = clone(scene), current = next.accessories.find(other => other.id === instance.id); current.wiring = JSON.parse(wiring.value); current.parameters = JSON.parse(parameters.value);if(next.assembly){const draft=next.assembly.devices.find(d=>d.id===instance.id);if(draft)draft.parameters=clone(current.parameters);const clean=next.assembly.revision===next.assembly.appliedRevision;next.assembly.revision++;if(clean)next.assembly.appliedRevision=next.assembly.revision;} await configure(next); toast('接线与参数已保存，需重新启动固件。'); }));
    details.append(save); card.append(details);
    if (item.model.id === 'uart-nmea') card.append(createGpsControls(instance, item));
    if(route) {
      const state=accessoryInputState.find(value=>value.accessoryId===instance.id),connected=state?.connected!==false;
      if(light) {
        const label=element('label','','照度（lx）'),input=element('input');input.type='number';input.min='0';input.max='100000';input.step='0.1';input.value=String(illuminanceParameter(state||instance.parameters));input.setAttribute('aria-label','Unit DLight 照度 lx');label.append(input);card.append(label);
        const apply=element('button','button secondary','设置照度');apply.addEventListener('click',()=>void sendInput({type:'accessory-illuminance',accessoryId:instance.id,lux:Number.parseFloat(input.value)},'unit-dlight-panel'));card.append(apply);
      } else if(environment) {
        const values=environmentParameters(state||instance.parameters),fields={};
        for(const [key,title,min,max] of ENVIRONMENT_FIELDS){const label=element('label','',title),input=element('input');input.type='number';input.min=String(min);input.max=String(max);input.step='0.01';input.value=String(values[key]);input.setAttribute('aria-label',`ENV-IV ${title}`);fields[key]=input;label.append(input);card.append(label);}
        const apply=element('button','button secondary','设置环境');apply.addEventListener('click',()=>void sendInput({type:'accessory-environment',accessoryId:instance.id,...Object.fromEntries(Object.entries(fields).map(([key,node])=>[key,Number.parseFloat(node.value)]))},'unit-env4-panel'));card.append(apply);
      } else if(motion) {
        const active=motionParameter(state||instance.parameters),toggle=element('button','button secondary',active?'停止模拟移动':'模拟持续移动');toggle.setAttribute('aria-label','Unit PIR 模拟移动');toggle.setAttribute('aria-pressed',String(active));toggle.addEventListener('click',()=>void sendInput({type:'accessory-motion',accessoryId:instance.id,motion:!active},'unit-pir-panel'));card.append(toggle,element('p','helper',active?'环境输入：持续移动。传感器输出请以固件读取为准。':'环境输入：无移动。传感器可能仍在保持高电平，请以固件读取为准。'));
      } else if(route.output==='relay-u023') {
        const output=element('output','helper');output.dataset.accessoryRelay=instance.id;card.append(output);
      } else if(route.control==='button') {for(const id of buttonControls(route)){
      const press=element('button','button device-button',id==='button'?'按住 Unit Button':id==='red'?'按住红色按钮':'按住蓝色按钮');press.dataset.control=unitButtonControl(instance.id,id);press.disabled=!connected||state?.effectiveConnected===false;
      press.addEventListener('pointerdown',event=>{if(event.button!==0)return;event.preventDefault();press.setPointerCapture(event.pointerId);void sendInput({type:'button',id:press.dataset.control,pressed:true},`unit:${event.pointerId}`);});
      for(const type of ['pointerup','pointercancel','lostpointercapture'])press.addEventListener(type,event=>void sendInput({type:'button',id:press.dataset.control,pressed:false},`unit:${event.pointerId}`));
      press.addEventListener('click',event=>{if(event.detail===0){void sendInput({type:'button',id:press.dataset.control,pressed:true},'unit-activation');void sendInput({type:'button',id:press.dataset.control,pressed:false},'unit-activation');}});
      card.append(press);}
      } else if(angle){
        const label=element('label','','旋钮位置（Rp/R2）'),slider=element('input'),value=element('output');slider.type='range';slider.min='0';slider.max='1';slider.step='0.01';slider.dataset.accessoryPosition=instance.id;slider.setAttribute('aria-label','Unit Angle 旋钮位置');value.dataset.accessoryPositionLabel=instance.id;label.append(slider,value);slider.addEventListener('input',()=>void sendInput({type:'accessory-angle',accessoryId:instance.id,id:'knob',value:Number(slider.value)},'unit-angle-slider'));card.append(label);
      } else if(rgb) {const colors=element('div','unit-rgb-output');colors.dataset.accessoryOutput=instance.id;colors.setAttribute('aria-label','客体输出的三颗 RGB 灯');card.append(colors);}
      const toggle=element('button','button secondary',assemblyWorkbench?(connected?'运行路由：暂停接入':'运行路由：恢复接入'):(connected?'拔出配件':'连接配件'));toggle.addEventListener('click',()=>action(async()=>{await releaseHumanInputs();await api.input({type:'accessory-connection',accessoryId:instance.id,connected:!connected});}));
      card.append(toggle);
    }
    list.append(card);
  }
  updateAccessoryOutputsPanel(accessoryOutputState);updateAccessoryPositionsPanel();
}
function updateAccessoryPositionsPanel(){
  sceneView?.updateAccessoryPositions(accessoryInputState);
  for(const node of document.querySelectorAll('[data-accessory-position]')){const state=accessoryInputState.find(item=>item.accessoryId===node.dataset.accessoryPosition),value=state?.value??scene.accessories.find(item=>item.id===node.dataset.accessoryPosition)?.parameters?.position??.5;node.value=String(value);const label=[...document.querySelectorAll('[data-accessory-position-label]')].find(item=>item.dataset.accessoryPositionLabel===node.dataset.accessoryPosition);if(label)label.textContent=`${Math.round(value*100)}% · 供电时标称 ${Math.round(5000*value/(1+value))} mV`; }
}
function updateAccessoryOutputsPanel(outputs) {
  for(const node of document.querySelectorAll('[data-accessory-relay]')) {
    const relay=outputs.find(item=>item.accessoryId===node.dataset.accessoryRelay)?.relay;
    node.textContent=relay?`客体输出：${relay.energized?'吸合 · COM–NO 接通':'释放 · COM–NC 接通'} · 5V ${relay.powered?'有电':'断电'}`:'等待客体 GPIO / 电源状态';
  }
  for(const node of document.querySelectorAll('[data-accessory-output]')) {
    const values=outputs.find(item=>item.accessoryId===node.dataset.accessoryOutput)?.leds||[[0,0,0],[0,0,0],[0,0,0]];
    node.replaceChildren(...values.map((rgb,i)=>{const value=element('span','small-label',`${i+1}: ${rgb.join(', ')}`);value.style.borderLeft=`12px solid rgb(${rgb.join(',')})`;value.style.paddingLeft='6px';value.style.marginRight='12px';return value;}));
  }
}
const GPS_FIELDS = [
  {key: 'latitude', label: '纬度 °', min: -90, max: 90, fallback: 0},
  {key: 'longitude', label: '经度 °', min: -180, max: 180, fallback: 0},
  {key: 'altitude', label: '海拔 m', min: -10000, max: 100000, fallback: 0},
  {key: 'speedKnots', label: '速度 kn', min: 0, max: 10000, fallback: 0},
  {key: 'course', label: '航向 °', min: 0, max: 359.999999, fallback: 0},
  {key: 'satellites', label: '模拟卫星数', min: 1, max: 99, fallback: 8, step: '1'},
];
function gpsFeedback(id, message, error = false) {
  const current = scene.accessories.find(item => item.id === id); if (!current) return;
  gpsMessages.set(id, {message, error, signature: JSON.stringify(current.parameters)});
  for (const node of document.querySelectorAll('[data-gps-feedback]')) if (node.dataset.gpsFeedback === id) { node.textContent = message; node.hidden = !message; node.classList.toggle('error', error); }
}
async function applyGpsFix(id, values) {
  await transportUi?.settleForConfiguration();
  await api.setGpsFix({accessoryId: id, ...values});
  if (status === 'running') {
    const current = scene.accessories.find(item => item.id === id);
    if (product()?.runtime.board === 'stopwatch' && current?.wiring.mode === 'logical' && current?.wiring.port === 'uart1') {
      const result = await api.injectGps({accessoryId: id});
      log(`\n[GPS → ${result.port}] ${result.data}`); gpsFeedback(id, '数值已保存，NMEA 已送入 UART1；响应以固件实际输出为准。'); return;
    }
    gpsFeedback(id, '数值已保存；当前产品或接线尚不支持 NMEA 注入。');
  } else gpsFeedback(id, '数值已保存到场景。启动设备后，再点“应用并注入”发送一帧。');
}
function createGpsControls(instance, item) {
  const root = element('section', 'gps-controls'), title = element('h4', '', 'GPS 数据 · 模拟输入'); root.append(title);
  const fields = element('div', 'gps-fields'), inputs = new Map(), values = {...item.parameters, ...instance.parameters};
  for (const field of GPS_FIELDS) {
    const input = element('input'); input.type = 'number'; input.required = true; input.step = field.step || 'any'; input.min = String(field.min); input.max = String(field.max); input.value = values[field.key] ?? field.fallback;
    input.setAttribute('aria-label', `${item.name} ${field.label}`); input.dataset.gpsField = field.key; inputs.set(field.key, input);
    const label = element('label', '', field.label); label.append(input); fields.append(label);
  }
  function readFields() {
    const result = {};
    for (const [key, input] of inputs) { if (!input.reportValidity() || input.value === '' || !Number.isFinite(Number(input.value))) throw new Error('请填写范围内的 GPS 数值。'); result[key] = Number(input.value); }
    return result;
  }
  const note = element('p', 'helper', '经纬度为 WGS84。海拔、速度和卫星数是可编辑的模拟值。');
  const apply = element('button', 'button wide', '应用并注入一帧'); apply.type = 'button'; apply.dataset.gpsAction = 'apply';
  apply.addEventListener('click', () => action(async () => { try { await applyGpsFix(instance.id, {...readFields(), positionSource: {kind: 'manual', fetchedAt: new Date().toISOString()}}); } catch (error) { gpsFeedback(instance.id, error.message, true); throw error; } }));
  const locate = element('button', 'button quiet wide gps-ip-button', '获取当前 IP 的 GPS（估算）'); locate.type = 'button'; locate.dataset.gpsAction = 'ip';
  locate.addEventListener('click', () => action(async () => {
    const initial = scene.accessories.find(value => value.id === instance.id); if (!initial) return;
    const before = JSON.stringify(initial.parameters), productId = scene.productId, aborter = new AbortController();
    gpsLookups.set(instance.id, {aborter, productId}); locate.disabled = true; locate.textContent = '正在获取城市级估算…'; gpsFeedback(instance.id, '正在查询 IP 位置；手填值仍保留。');
    try {
      const previousValues = readFields(), fix = await lookupIpLocation({signal: aborter.signal});
      const current = scene.accessories.find(value => value.id === instance.id);
      if (scene.productId !== productId || !current || current.catalogId !== initial.catalogId || JSON.stringify(current.parameters) !== before || JSON.stringify(readFields()) !== JSON.stringify(previousValues)) throw new Error('场景或 GPS 参数已变更，请重新获取位置。');
      await applyGpsFix(instance.id, {...previousValues, ...fix});
    } catch (error) { if (error.code !== 'IP_LOCATION_CANCELLED') { gpsFeedback(instance.id, error.message, true); throw error; } }
    finally { if (gpsLookups.get(instance.id)?.aborter === aborter) gpsLookups.delete(instance.id); if (locate.isConnected) { locate.disabled = false; locate.textContent = '获取当前 IP 的 GPS（估算）'; } }
  }));
  const ipNote = element('details', 'gps-ip-note'); ipNote.append(element('summary', '', '城市级估算，非卫星 GPS'));
  ipNote.append(element('p', 'helper', '仅点击时请求 ipwho.is；服务商会看到公网 IP。请求不含固件、场景或手填坐标。IP 位置可能是网络出口，不能代表设备的精确位置；失败时可手填。'));
  const docs = element('a', 'text-link', '定位服务说明 ↗'); docs.href = IP_LOCATION_PROVIDER.documentationUrl; docs.target = '_blank'; docs.rel = 'noopener noreferrer';
  ipNote.append(element('p', 'helper', '免费限额为每日 1000 次，浏览器请求按域共享；无可用性保证。IP 服务不提供海拔、速度、航向或卫星测量。'), docs);
  const source = values.positionSource, provenance = element('div', 'gps-provenance');
  provenance.append(element('p', '', source?.kind === 'ip-estimate' ? `来源：城市级 IP 估算 · ${source.provider || IP_LOCATION_PROVIDER.id}` : '来源：手动输入 / 默认模拟值'));
  if (source?.kind === 'ip-estimate') { const locality = [source.city, source.region, source.country].filter(Boolean); if (locality.length) provenance.append(element('p', '', [...new Set(locality)].join(' · '))); }
  if (source?.fetchedAt) { const time = element('time', '', `获取时间：${new Date(source.fetchedAt).toLocaleString(currentLocale())}`); time.dateTime = source.fetchedAt; time.title = source.fetchedAt; provenance.append(time); }
  const feedback = element('p', 'gps-feedback'); feedback.dataset.gpsFeedback = instance.id; feedback.setAttribute('role', 'status'); feedback.hidden = true;
  const saved = gpsMessages.get(instance.id); if (saved?.signature === JSON.stringify(instance.parameters)) { feedback.textContent = saved.message; feedback.hidden = false; feedback.classList.toggle('error', saved.error); }
  root.append(fields, note, apply, locate, ipNote, provenance, feedback); return root;
}
function pruneDefinitions(next) { if (next.localAccessories) next.localAccessories = next.localAccessories.filter(item => [...next.accessories,...(next.assembly?.devices||[])].some(instance => instance.catalogId === item.id)); }
async function addAccessory(id) {
  if(assemblyWorkbench)return assemblyWorkbench.add(id);
  const item = allDefinitions().find(entry => entry.id === id); if (!item) throw new Error('请先选择配件。');
  const instanceId=`accessory-${Date.now().toString(36)}`;
  const instance={id:instanceId,catalogId:id,parameters:clone(item.parameters||{}),wiring:item.model.id==='uart-nmea'?{mode:'logical',port:'uart1'}:{mode:'visual'}};
  const next=insertPhysicalAccessory(product(),instance,item,clone(scene),catalog);
  if (id.startsWith('local:') && !next.localAccessories?.some(entry => entry.id === id)) { next.localAccessories ||= []; next.localAccessories.push(clone(item)); }
  await configure(next); toast('配件已加入场景，启动时应用配置。');
}
function renderLocalAccessories() {
  const list = $('local-accessories'); if (!list) return; list.replaceChildren();
  for (const item of localDefinitions) {
    const row = element('div', 'local-accessory'); row.append(element('span', '', item.name));
    const add = element('button', '', '加入'); add.setAttribute('aria-label', `加入 ${item.name}`); add.addEventListener('click', () => action(() => addAccessory(item.id)));
    const edit = element('button', '', '编辑'); edit.setAttribute('aria-label', `编辑 ${item.name}`); edit.addEventListener('click', () => {
      editingAccessoryId = item.id; $('diy-name').value = item.name; $('diy-description').value = item.description || '';
      $('diy-protocol').value = item.connector.protocol || 'uart'; $('diy-pins').value = JSON.stringify(item.connector.pins || [], null, 2);
      text('diy-error', ''); $('diy-dialog').showModal();
    });
    const exp = element('button', '', '导出'); exp.setAttribute('aria-label', `导出 ${item.name}`); exp.addEventListener('click', () => download(`${item.id.replace(':', '-')}.json`, exportLocalAccessory(item)));
    const remove = element('button', '', '×'); remove.setAttribute('aria-label', `从本地库删除 ${item.name}`); remove.addEventListener('click', () => action(async () => { removeLocalAccessory(item.id); localDefinitions = listLocalAccessories(); renderLocalAccessories(); renderAccessories(); toast('已从本地库删除；当前场景中的定义仍保留。'); }));
    row.append(add, edit, exp, remove); list.append(row);
  }
}
function makeDiy() {
  const pins = JSON.parse($('diy-pins').value);
  const existing = localDefinitions.find(item => item.id === editingAccessoryId);
  const result = createLocalAccessory({id: editingAccessoryId || `local:accessory-${Date.now().toString(36)}`, name: $('diy-name').value.trim(), description: $('diy-description').value.trim(), modelId: existing?.model.id || 'metadata-only', parameters: existing?.parameters || {}, connector: {type: existing?.connector.type || 'custom', voltage: existing?.connector.voltage ?? 3.3, protocol: $('diy-protocol').value, pins}});
  if (existing) { result.sources = clone(existing.sources); result.limitations = clone(existing.limitations); }
  return result;
}

function portableScene({forSharing=false}={}) {
  const next = clone(scene); next.view.mode = embedded ? 'embed' : 'studio';
  if (!embedded) {
    if (firmwareTab === 'local') next.firmware = null;
    else if (firmwareTab === 'remote' && remoteHub()) next.firmware = clone(remoteHub().current()?.source || null);
    else if (firmwareTab === 'remote' && !$('firmware-url').value.trim()) next.firmware = null;
    else if (firmwareTab === 'library' && preserveUnspecifiedFirmware && !scene.firmware) next.firmware = null;
    else if (firmwareTab === 'library' && !scopedFirmwares().find(item => item.id === $('firmware-select').value)?.source) next.firmware = null;
    else next.firmware = sourceFromInputs();
  }
  if(forSharing)next.firmware=shareFirmwareSource({scene,status,firmware:loadedFirmware,selectedSource:next.firmware});
  if (lastRuntimeState?.thermalEnvironment && !recordingForScene(next, {strict:false})) {
    next.thermalEnvironment = clone(lastRuntimeState.thermalEnvironment);
  }
  return next;
}
function recordingForScene(candidate, {strict = true} = {}) {
  if (!recordingDocument) return null;
  if (['preparing', 'recording', 'playing'].includes(recordingState.status)) {
    if (strict) throw new Error('请先停止录制或接管回放，再分享完整操作。');
    return null;
  }
  const validation = validateRecording(recordingDocument, {scene: candidate});
  if (!validation.valid) {
    return null;
  }
  return recordingDocument;
}
function shareUrl(mode = 'studio', {strictRecording = true, autostart = true} = {}) {
  const shared = portableScene({forSharing:true}); shared.view.mode = mode;
  const url = new URL(mode === 'embed' ? './embed.html' : './index.html', import.meta.url);
  const params = setSharedPlayback(new URLSearchParams({scene: encodeScene(shared)}), {autostart:autostart&&!!shared.firmware}), recorded = recordingForScene(shared, {strict: strictRecording});
  if (recorded) params.set('recording', encodeRecording(recorded));
  url.hash = params.toString(); return url.href;
}
function shareNotice(url, confirmation) {
  const params=new URLSearchParams(new URL(url).hash.slice(1)),included=params.has('recording');
  const shared=decodeScene(params.get('scene')),source=shared.firmware;
  return [confirmation, !source ? '仅分享设备配置，未包含固件，不会自动启动' : '包含所加载的固件，打开后自动启动，未验证固件需确认一次', shared.c5WifiDriverCompat && `已明确选择 Wi-Fi 驱动兼容（${C5_WIFI_DRIVER_COMPAT_NOTICE.replace(/。$/,'')}）`, included ? '启动后自动回放，可随时接管' : recordingDocument && '旧录制与当前配置不匹配，未包含在链接中'].filter(Boolean).join('；')+'。';
}
function validatePortable(next) {
  const validation = validateScene(next, catalog); if (!validation.valid) throw new Error(validation.errors.map(item => item.message).join(' '));
}
async function releaseKeys() {
  const held = [...heldKeys.entries()]; heldKeys.clear();
  for (const [code, id] of held) await sendInput({type: 'button', id, pressed: false}, `key:${code}`);
}
async function releaseHumanInputs() {
  heldKeys.clear(); sceneView?.releaseInputs(); await imuLink?.stop(); await humanButtons?.releaseAll();
}

function setupEvents() {
  burnerUi=mountM5Burner({mount:$('firmware-burner'),onChange:renderTransport});burnerUi?.setProduct(product(),{firmwareProduct:firmwareTargetProduct(product(),catalog.products)});
  sparkUi=mountLilygoSpark({mount:$('firmware-spark'),catalog,onChange:renderTransport});sparkUi?.setProduct(product());
  firmwareHistory = mountFirmwareHistory({input:$('firmware-url'),kindInput:$('firmware-kind'),shaInput:$('firmware-sha'),mount:$('firmware-history-mount'),productId:()=>scene.productId,onSelect:entry=>{
    remoteModeSelection=entry.bootMode||entry.archive?{url:entry.url,sha256:entry.sha256,bootMode:entry.bootMode,...(entry.archive?{archive:clone(entry.archive)}:{})}:null;
    if(isM5Stack(product())&&burnerUi?.restore(entry))$('firmware-kind').value='m5burner';
    else if(isLilygo(product())&&sparkUi?.restore(entry))$('firmware-kind').value='lilygo-spark';
    else if(sramOption()&&entry.bootMode==='app-direct')$('firmware-kind').value='sram-app';
    updateRemoteMode();renderTransport();text('load-status','已选取历史地址，点击“下载并运行”加载。');
  }});
  bind('browse-spark','click',()=>{ $('firmware-kind').value='lilygo-spark'; setFirmwareTab('remote'); $('firmware-kind').focus(); });
  bind('firmware-kind','change',()=>{updateRemoteMode();renderTransport();});
  for (const id of ['firmware-url', 'firmware-sha']) bind(id, 'input', renderTransport);
  const chooseProduct = async (id, keepFamily = false,operation=null) => {
    const workbench=window.aiespWorkbench;
    const project=v3ProjectServices?.project;
    const multiple=(project?.listTargets().length ?? 1)>1;
    const active=project?.controller.get(),roster=multiple||!!active?.controllers||(active?.models?.length ?? 0)>0;
    if(roster && operation?.action==='legacy') {renderProduct();toast('请在项目主控列表中选择设备，或使用“添加主控”“更换主控”。');return;}
    if (id===scene.productId && (!workbench||keepFamily) && !operation) return;
    const currentId=scene.productId;
    const projectId=project?.controller.get().projectId;
    const selected=catalog.products.find(item=>item.id===id);
    const intent=operation?.action ?? (roster?'add':null);
    const targetId=operation?.controllerId ?? workbench?.selectedControllerId ?? 'primary';
    const plan=intent==='add' ? await (await import('./v3/controller-dialogs.js')).chooseControllerFirmware(document,selected?.name || id) :
      intent==='replace' ? 'replace' : workbench && selected?.runtime?.board ? await workbench.chooseControllerPlan(selected.name) : 'replace';
    if (!plan || plan==='replace' && id===(intent==='replace'?project.controller.getTarget(targetId).scene.productId:currentId)) { renderProduct();return; }
    if(intent==='replace' || multiple&&plan==='replace') {
      const target=project.controller.getTarget(targetId);
      const {controllerIdentity,projectControllerBindings}=await import('./v3/controller-identity.js');
      const {controllerDialog}=await import('./v3/controller-dialogs.js');
      const identity=controllerIdentity(target,id=>catalog.products.find(product=>product.id===id));
      if(projectControllerBindings(project.controller.get(),targetId).some(binding=>binding.productId!==id)) {
        await controllerDialog(document,{title:'主控已安装在机械结构中',description:'请先在模型或机械结构中解除安装关联，再更换主控。更换主控不会自动重接现有机械结构。',choices:[]});renderProduct();return;
      }
      const confirmed=await controllerDialog(document,{title:`将 ${identity.name} 更换为 ${selected?.name || id}？`,description:'只更换这个主控的硬件配置，源码目录和已导入固件会保留。该实例会停止，需要重新装载兼容固件；保存的 Flash / TF 数据不会清除。',choices:[{label:'更换主控',value:true,primary:true}]});
      if(!confirmed){renderProduct();return;}
      if(!await workbench.confirmTargetChange(selected?.name) || project.controller.get().projectId!==projectId)return;
      await workbench.flushSource();
      await project.configureTarget(targetId,{scene:defaultFirmware(createDefaultScene(catalog,id)),system:{},name:selected.name,
        expected:project.controller.getTargetContext(targetId)});
      workbench.selectController(targetId,{focus:true});renderProduct();return;
    }
    const confirm=workbench?.confirmTargetChange;
    if (confirm && !await confirm(selected?.name) || scene.productId!==currentId || project&&project.controller.get().projectId!==projectId) {
      renderProduct();
      return;
    }
    if (plan!=='replace') {
      await workbench.flushSource();
      const used=new Set(project.controller.get().controllers?.firmwareScopes.map(scope=>scope.id) ?? ['primary']);
      const base=id.slice(0,32);
      let targetId=base, count=2;
      while(used.has(targetId))targetId=`${base}-${count++}`;
      await project.addTarget({id:targetId,name:selected.name,productId:id,firmware:plan});
      workbench.selectController(targetId,{focus:true});
      renderProduct();
      return;
    }
    visualVariantMenu?.reset();
    clearLocalFiles();
    const next=defaultFirmware(createDefaultScene(catalog,id));
    productChoiceTarget=keepFamily ? id : '';
    try { await configure(next,{reflectSource:true}); }
    finally { productChoiceTarget=''; }
  };
  let requestedControllerOperation=null,currentControllerOperation=null;
  const searchButton=$('search-devices');
  searchButton?.addEventListener('click',()=>{currentControllerOperation=requestedControllerOperation;requestedControllerOperation=null;});
  requestControllerCatalog=(operation={action:'add'})=>{requestedControllerOperation=operation;searchButton?.click();};
  mountDeviceSearch({button:searchButton,products:catalog.products,onSelect:id=>{const operation=currentControllerOperation;currentControllerOperation=null;return action(()=>chooseProduct(id,false,operation));},onError:report});
  mountAccessorySearch({button:$('search-accessories'),getItems:allDefinitions,
    getActuators:()=>window.aiespWorkbench?.actuatorCatalog,getPreview:()=>assemblyWorkbench?.accessoryPreview(),
    onSelect:id=>{const item=definition(id);if(!item)return;renderAccessoryChoices(accessorySearchPreference(product(),item));$('add-accessory').focus();},onError:report});
  bind('manufacturer-select', 'change', () => action(async () => { const choices = renderProductChoices($('manufacturer-select').value); if (choices.length) await chooseProduct(choices[0].id, true,{action:'legacy'}); }));
  bind('product-family-select', 'change', () => action(async () => {
    const choices = renderProductChoices($('manufacturer-select').value, {familyId:$('product-family-select').value,selectedId:scene.productId});
    if (choices.length && !choices.some(item=>item.id===scene.productId)) await chooseProduct(choices[0].id,false,{action:'legacy'});
  }));
  bind('product-select', 'change', () => action(() => chooseProduct($('product-select').value, true,{action:'legacy'})));
  document.querySelectorAll('[data-firmware-tab]').forEach(button => button.addEventListener('click', () => setFirmwareTab(button.dataset.firmwareTab)));
  bind('firmware-select', 'change', () => action(async () => {
    const selected = scopedFirmwares().find(item => item.id === $('firmware-select').value);
    preserveUnspecifiedFirmware = !selected;
    const next = clone(scene); next.firmware = selected?.source ? clone(selected.source) : null;
    await configure(next); $('firmware-select').value = selected?.id || ''; renderFirmwareNote(selected);
  }));
  bind('firmware-file', 'change', () => { void selectLocalFiles($('firmware-file').files); });
  bind('firmware-folder', 'change', () => { void selectLocalFiles($('firmware-folder').files,{replace:true}); });
  bind('clear-local-files', 'click', clearLocalFiles);
  bind('load-firmware', 'click', () => action(downloadAndRun,{kind:'startup'}));
  bind('clear-firmware-cache', 'click', () => action(async () => { await runtime.clearFirmwareCache(); toast('已清除当前浏览器的固件缓存。'); }));
  bind('start-runtime', 'click', () => action(async () => { if (['ready', 'paused'].includes(status)) { if (await confirmSelectedRun()) { checkPrimaryControl('run_start'); await runtime.start(); } } else await downloadAndRun(); },{kind:'startup'}));
  bind('pause-runtime', 'click', () => action(async () => { await releaseHumanInputs(); checkPrimaryControl('run_pause'); await runtime.pause(); }));
  bind('reset-runtime', 'click', () => action(async () => { await releaseHumanInputs(); checkPrimaryControl('run_restart'); await runtime.reset(); }));
  for (const mode of ['2d', '3d']) bind(`view-${mode}`, 'click', () => action(()=>{
    const workbench=window.aiespWorkbench;
    // A 2D screen belongs to Device. The shared Model toolbar switches to
    // that pane explicitly instead of claiming a 3D canvas changed modes.
    if(mode==='2d'&&workbench?.stage==='models')return workbench.viewDevice({mode});
    return setDeviceMode(mode);
  }));
  bind('reset-view', 'click', () => action(async () => { await transportUi?.settleForConfiguration(); sceneView.resetView(); }));
  bind('imu-scene-link', 'click', () => { if (imuLink.toggle()) { renderImuLink(); void sendOrientation({quaternion:sceneView.getOrientation(),rotating:false}); } else renderImuLink(); });
  let releasingForInspection = false;
  bind('inspect-model', 'input', ({currentTarget: slider}) => {
    if (releasingForInspection) return;
    releasingForInspection = true;
    void releaseHumanInputs().then(() => {
      if (!slider.disabled && !$('inspection-control').hidden) sceneView.setInspectionProgress(slider.valueAsNumber / 100);
    }).catch(report).finally(() => { releasingForInspection = false; });
  });
  bind('fullscreen', 'click', () => action(() => viewerLayout?.toggle()));
  bind('capture-frame', 'click', () => action(async () => { const frame = await runtime.capture({format: 'png'}); const link = element('a'); link.href = frame.dataUrl; link.download = `${scene.productId}-frame-${frame.frameNumber}.png`; link.click(); }));
  bind('clear-console', 'click', () => { const buffers=visibleBuffers();if(buffers===consoleBuffers)primaryRuns.clear();else for(const port of Object.keys(buffers))buffers[port]='';(consoleView?.unread??primaryUnread).clear();renderSerialActivity();text('serial-output',''); });
  for(const button of document.querySelectorAll('[data-copy-log]'))button.addEventListener('click',async()=>{
    const port=$('serial-port')?.value||'uart0',limit=button.dataset.copyLog;
    const result=prepareConsoleCopy(visibleSerial(port),limit==='all'?'all':Number(limit));
    if(!result.count){toast('当前串口暂无可复制的日志。');return;}
    try { await copy(result.text,`已复制 ${result.count} 条日志（${port.toUpperCase()}）。`,'浏览器不允许复制，请选中串口日志后手动复制。'); }
    catch { toast('浏览器不允许复制，请选中串口日志后手动复制。',true); }
  });
  bind('serial-port', 'change', () => { text('serial-output', visibleSerial($('serial-port').value)); $('serial-output').scrollTop = $('serial-output').scrollHeight;renderSerialActivity(); });
  bind('serial-port-activity','click',()=>{const select=$('serial-port'),target=$('serial-port-activity').dataset.port;if(![...select.options].some(option=>option.value===target&&!option.disabled))return;select.value=target;select.dispatchEvent(new Event('change'));select.focus();});
  bind('serial-form','submit',event=>{
    event.preventDefault();
    const view=consoleView,input=$('serial-input'),message=input.value,port=$('serial-port').value;
    if(!message)return;
    action(async()=>{
      checkPrimaryControl('run_send_serial');
      if(view?.send)await view.send(port,message);
      else await runtime.input({type:'serial',port,data:message+'\n'});
      if(consoleView===view&&input.value===message&&$('serial-port').value===port)input.value='';
    });
  });
  bind('add-accessory', 'click', () => action(() => addAccessory($('accessory-select').value)));
  bind('accessory-brand','change',()=>renderAccessoryChoices({group:ALL_ACCESSORY_INTERFACES}));
  bind('accessory-interface','change',()=>renderAccessoryChoices());
  bind('accessory-select','change',()=>inspectAccessorySelection($('accessory-select').value));
  bind('clear-accessories','click',()=>action(async()=>{
    if(assemblyWorkbench){
      const {pending}=await assemblyWorkbench.edit({type:'clear'});
      toast(pending?'已清空草稿。应用接线后才会移除运行配件。':'已清空草稿，运行配置未变。');
      return;
    }
    const next=clone(scene);next.accessories=[];pruneDefinitions(next);await configure(next);toast('已移除当前场景的全部配件。');
  }));
  bind('open-diy', 'click', () => { editingAccessoryId = null; $('diy-form').reset(); text('diy-error', ''); $('diy-dialog').showModal(); });
  bind('close-diy', 'click', () => $('diy-dialog').close());
  bind('diy-form', 'submit', async event => {
    event.preventDefault();
    try {
      const item = makeDiy(); saveLocalAccessory(item); localDefinitions = listLocalAccessories();
      if (scene.localAccessories?.some(entry => entry.id === item.id)) {
        const next = clone(scene); next.localAccessories = next.localAccessories.map(entry => entry.id === item.id ? clone(item) : entry); await configure(next);
      }
      renderLocalAccessories(); renderAccessories(); $('diy-dialog').close(); toast('DIY 配件已保存在本机。');
    } catch (error) { text('diy-error', error.message); }
  });
  bind('export-diy-draft', 'click', () => { try { const item = makeDiy(); download(`${item.id.replace(':', '-')}.json`, exportLocalAccessory(item)); } catch (error) { text('diy-error', error.message); } });
  bind('import-diy', 'change', () => action(async () => { const input = $('import-diy'), file = input.files[0]; if (!file) return; if (file.size > 16384) throw new Error('配件定义不能超过 16 KiB。'); const item = importLocalAccessory(await file.text()); saveLocalAccessory(item); localDefinitions = listLocalAccessories(); renderLocalAccessories(); renderAccessories(); input.value = ''; toast('配件定义已导入本地库。'); }));
  bind('export-scene', 'click', () => action(async () => {
    await transportUi?.syncRecording(); const shared = portableScene(); validatePortable(shared); const recorded = recordingForScene(shared);
    const document = recorded ? {schemaVersion: '1', scene: shared, recording: recorded} : shared;
    download(`${scene.productId}-${recorded ? 'session' : 'scene'}.json`, JSON.stringify(document, null, 2) + '\n');
    if (localFile || (recordingDocument && !recorded)) toast(['配置已导出',localFile && '本地固件文件需单独提供',recordingDocument && !recorded && '旧录制与当前配置不匹配，未包含在文件中'].filter(Boolean).join('；')+'。');
  }));
  bind('import-scene', 'change', () => action(async () => {
    const input = $('import-scene'), file = input.files[0]; if (!file) return;
    if (file.size > 131072) throw new Error('场景与录制包不能超过 128 KiB。');
    const document = JSON.parse(await file.text()), bundle = document.scene !== undefined;
    if (bundle && (document.schemaVersion !== '1' || Object.keys(document).some(key => !['schemaVersion', 'scene', 'recording'].includes(key)))) throw new Error('录制包格式无效。');
    const imported = bundle ? document.scene : document, recorded = bundle ? document.recording || null : null; validatePortable(imported);
    if (recorded) { const validation = validateRecording(recorded, {scene: imported}); if (!validation.valid) throw new Error(validation.errors.map(item => item.message).join(' ')); }
    clearLocalFiles(); preserveUnspecifiedFirmware = !imported.firmware; await configure(imported, {reflectSource: true}); transportUi?.setRecording(recorded); input.value = ''; toast(recorded ? '场景与录制已导入，点击回放即可重现操作。' : '场景已导入。');
  }));
  bind('share-scene', 'click', () => action(async () => { await transportUi?.syncRecording(); validatePortable(portableScene({forSharing:true})); const url = shareUrl('studio'); await copy(url, shareNotice(url,'场景链接已复制')); history.replaceState(null, '', url); }));
  bind('copy-embed', 'click', () => action(async () => { await transportUi?.syncRecording(); validatePortable(portableScene({forSharing:true})); const url = shareUrl('embed'); await copy(`<iframe src="${url}" title="${product().name.replaceAll('"', '&quot;')} · ESP Player" width="800" height="640" allow="serial; fullscreen; microphone; autoplay" loading="lazy"></iframe>`, shareNotice(url,'iframe 代码已复制')); }));
  bind('open-player', 'click', () => { try { validatePortable(portableScene({forSharing:true})); const url=shareUrl('embed');window.open(url, '_blank', 'noopener');if(!decodeScene(new URLSearchParams(new URL(url).hash.slice(1)).get('scene')).firmware)toast(shareNotice(url,'已打开设备预览'));else if(recordingDocument&&!new URLSearchParams(new URL(url).hash.slice(1)).has('recording'))toast('已打开当前场景；旧录制未包含在独立窗口中。'); } catch (error) { report(error); } });
  bind('keyboard-enabled', 'change', () => { if (!$('keyboard-enabled').checked) releaseKeys(); });
  document.addEventListener('keydown', event => {
    if (document.querySelector('dialog[open]')) return;
    if (recordingControl) {
      event.preventDefault();
      if (!event.code || (/^(Control|Alt|Meta)/.test(event.code)&&product()?.controls.find(item=>item.id===recordingControl)?.type!=='matrix-key')) { toast('请选择普通按键，例如 A、空格或方向键。'); return; }
      const control = recordingControl; recordingControl = null;
      if (event.code === 'Escape') { renderControls(); return; }
      action(async () => { const keyMapping = Object.fromEntries(Object.entries(scene.keyMapping).filter(([, value]) => value !== control)); keyMapping[event.code] = control; try { await runtime.updateSceneMetadata({keyMapping}); } finally { renderControls(); } }); return;
    }
    if (event.repeat || !shouldCaptureMappedKey(event,product(),scene?.keyMapping) || event.target.closest('input,select,textarea,[contenteditable="true"]') || ($('keyboard-enabled') && !$('keyboard-enabled').checked)) return;
    const id = scene?.keyMapping[event.code]; if (!id || status !== 'running' || sceneView?.previewOnly) return;
    event.preventDefault(); heldKeys.set(event.code, id); sendInput({type: 'button', id, pressed: true}, `key:${event.code}`);
  });
  document.addEventListener('keyup', event => { const id = heldKeys.get(event.code); if (!id) return; event.preventDefault(); heldKeys.delete(event.code); sendInput({type: 'button', id, pressed: false}, `key:${event.code}`); });
  window.addEventListener('blur', releaseHumanInputs);
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseHumanInputs(); });
  window.addEventListener('pagehide', () => { for (const pending of gpsLookups.values()) pending.aborter.abort(); humanButtons?.invalidate(); transportUi?.dispose(); knowledgePanel?.dispose(); firmwareUpdates?.dispose(); detachBridge?.(); sceneView?.dispose(); runtime?.dispose(); }, {once: true});
}

async function rememberLocalFiles(token){
  const files=localFiles,source=localSource,productId=scene.productId;
  try{
    if(v3ProjectServices){
      const context=v3ProjectServices.project.controller.getContext();
      const pending=v3ProjectServices.project.recordLocalFirmware(source,{productId,context,isCurrent:()=>token===localSelectionToken&&productId===scene.productId&&files===localFiles});
      v3LocalSave=pending;await pending;
    }else{const reference=await pageFiles.save(files,productId);if(token===localSelectionToken&&productId===scene.productId&&files===localFiles){localFileReference=reference;pageAutosave?.flush();}}
  }
  catch{if(token===localSelectionToken)toast('本地固件文件未能自动保存，请保留原文件以便重新选择。',true);}
}
function reflectProjectFirmware(source,{productId}={}){
  if(productId&&productId!==scene.productId)return;
  v3LocalSave=Promise.resolve();
  localFileReference=null;
  if(!source){clearLocalFiles();reflectFirmwareSource();return;}
  localSelectionToken++;
  localSource=source;localFiles=source.files?[...source.files]:[source.file];localFile=localFiles[0]||null;
  if (source.format==='build') restoredBuilds.add(source);
  for(const id of ['firmware-file','firmware-folder'])if($(id))$(id).value='';
  text('local-file-name',localFiles.length===1?localFiles[0].name:`已恢复 ${localFiles.length} 个项目固件文件`);
  text('local-build-status','已按项目内容摘要恢复本地固件；运行时仍会校验目标芯片、烧录布局与镜像。');
  setFirmwareTab('local');renderTransport();
}
function restoreViewerPage(){
  const saved=pendingViewerRestore;if(!saved||$('scene-mount')?.dataset.modelStatus!=='ready')return;
  if($('scene-mount').dataset.visualProductId!==saved.productId)return;
  pendingViewerRestore=null;
  try{sceneView.setPageView(saved.state);renderInspection();}catch{log('[PAGE] 上次视角无法恢复，设备配置已保留。\n');}
}
function recoverySnapshot(){
  const known=remoteHub()?.current(),source=known?.source;
  const hub=source&&['m5burner','lilygo-spark'].includes(known.provider)?{url:source.manifestUrl||source.url,kind:source.manifestUrl?'manifest':'merged',sha256:source.sha256||'',productId:scene.productId,firmwareTargetId:known.sharedTargetId||scene.productId,lastUsedAt:Number.isFinite(known.lastUsedAt)?known.lastUsedAt:0,name:known.name||'',version:known.version||known.revision||'',provider:known.provider,deviceId:known.deviceId||'',firmwareId:known.firmwareId||'',...(source.bootMode?{bootMode:source.bootMode}:{}),...(source.archive?{archive:clone(source.archive)}:{})}:null;
  return {scene:clone(scene),ui:{dom:capturePageUi(document,window),firmwareTab,hub,remoteModeSelection:remoteModeSelection||null,manufacturer:productChoiceManufacturer,family:productFamilyFilter,viewer:pendingViewerRestore||{productId:$('scene-mount')?.dataset.visualProductId||scene.productId,state:sceneView.getPageView()},layout:viewerLayout?.getPageState(),assembly:assemblyWorkbench?.getViewState(),recording:recordingDocument,logs:Object.fromEntries(Object.entries(consoleBuffers).map(([port,value])=>[port,value.slice(-16384)])),files:localFileReference,localFileNames:localFiles.map(file=>file.name),wasRunning:status==='running'}};
}
function restorePageLog(ui){
  for(const port of Object.keys(consoleBuffers))if(typeof ui.logs?.[port]==='string')consoleBuffers[port]=ui.logs[port].slice(-65536);
  log('[PAGE] 已恢复上次页面配置；固件保持未启动，串口内容为上次记录。\n');
}
async function restorePage(saved,{deferConsole=false}={}){
  const ui=deferConsole?structuredClone(saved.ui):saved.ui;
  if(deferConsole&&ui.dom?.inputs){
    delete ui.dom.inputs['serial-port'];
    delete ui.dom.inputs['serial-input'];
  }
  if(ui.manufacturer===product().manufacturer){$('manufacturer-select').value=ui.manufacturer;renderProductChoices(ui.manufacturer,{familyId:ui.family===product().family?.id||!ui.family?ui.family:'',selectedId:scene.productId});}
  restorePageUi(document,window,ui.dom,{scroll:false});
  if(ui.hub){if(ui.hub.provider==='m5burner')burnerUi?.restore(ui.hub);else if(ui.hub.provider==='lilygo-spark')sparkUi?.restore(ui.hub);}
  remoteModeSelection=ui.remoteModeSelection||null;
  if(ui.files){try{const files=await pageFiles.load(ui.files,scene.productId);localFileReference=ui.files;await selectLocalFiles(files,{replace:true,recovering:true});}catch{localFileReference=null;toast('上次的本地固件文件无法恢复，请重新选择文件；设备和配件配置已保留。',true);}}
  else if(ui.localFileNames?.length)text('local-build-status','上次的本地固件尚未保存，请重新选择文件。');
  if(['library','remote','local'].includes(ui.firmwareTab))setFirmwareTab(ui.firmwareTab);
  renderFirmwareNote(scopedFirmwares().find(item=>item.id===$('firmware-select')?.value));
  renderAccessoryChoices({brand:ui.dom?.inputs?.['accessory-brand'],group:ui.dom?.inputs?.['accessory-interface'],id:ui.dom?.inputs?.['accessory-select']});
  if(ui.viewer?.productId&&ui.viewer.state){pendingViewerRestore=ui.viewer;if(ui.viewer.productId!==scene.productId&&!visualVariantMenu?.select(ui.viewer.productId))pendingViewerRestore={productId:scene.productId,state:ui.viewer.state};restoreViewerPage();}
  viewerLayout?.restorePageState(ui.layout);
  if(ui.assembly)await assemblyWorkbench.restoreViewState(ui.assembly);
  if(!deferConsole)restorePageLog(ui);
  appendConsole();restorePageUi(document,window,ui.dom);sceneView.resize();
  text('load-status',configurationMessage('已恢复上次页面，点击启动以重新运行固件。'));
}
function pageStoreFor(params){
  if(embedded)return null;let storage,session;
  try{storage=window.localStorage;}catch{}try{session=window.sessionStorage;}catch{}
  return createPageStateStore({storage,sessionStorage:session,key:PAGE_STATE_KEY+':'+new URL('.',location.href).pathname,identity:pageStateIdentity(params.toString()),validateScene:next=>validateScene(next,catalog).valid});
}
async function init(workbenchModules) {
  if(!embedded&&!workbenchModules)mountEditionSwitch(document.querySelector('.edition-home'),'basic');
  const loading=workbenchModules && document.querySelector('#v3-startup [role=status]');
  const track=workbenchModules && document.querySelector('#v3-startup [role=progressbar]');
  function phase(message){
    if(!loading)return;
    track?.removeAttribute('aria-valuenow');
    loading.textContent=t(message);
  }
  function onStartupProgress({phase:step,loaded,total,attempt}) {
    if(!loading?.isConnected)return;
    if(step==='configure')return phase('正在准备模拟器…');
    if(step==='verify')return phase('正在校验项目文件…');
    const value=Math.floor(100*loaded/total);
    track?.setAttribute('aria-valuenow',String(value));
    track?.style.setProperty('--loaded',value+'%');
    const label=attempt>1?t('正在重试下载…'):t('正在下载示例…');
    loading.textContent=label+' '+value+'% · '+(loaded/1e6).toFixed(1)+' / '+(total/1e6).toFixed(1)+' MB';
  }
  if(!embedded)text('serial-output',t('ESP Workbench 已准备好。固件在当前浏览器中执行。\n'));
  phase('正在加载设备目录…');
  catalog = await loadCatalog();
  try { localDefinitions = listLocalAccessories(); } catch (error) { report(error); }
  let restored, invalidRecording = false;
  const params = new URLSearchParams(location.hash.slice(1));
  const demo=workbenchModules&&!embedded?workbenchModules.readProLocation(location.href).demo:null;
  const pageStore=demo||workbenchModules&&(params.has('project')||params.has('projectId'))?null:pageStoreFor(params),navigationType=performance.getEntriesByType('navigation')[0]?.type||(performance.navigation?.type===1?'reload':'navigate'),savedPage=canRecoverPage(location.hash,navigationType)?pageStore?.read():null;
  // Register before component teardown: pagehide listeners on Window run in registration order.
  let pageRecoveryReady=false;
  if(pageStore&&!workbenchModules)pageAutosave=mountPageAutosave({window,snapshot:recoverySnapshot,store:pageStore,enabled:()=>pageRecoveryReady,onError:error=>{if(error?.code!=='PAGE_STATE_REVIEW_REQUIRED')toast('浏览器未能自动保存页面，请导出配置备份。',true);}});
  if (!savedPage&&params.has('scene')) {
    try { restored = decodeScene(params.get('scene')); validatePortable(restored); }
    catch (error) { restored = null; report(error); log('[SCENE] 无法加载共享配置，已回到默认设备。\n'); }
  }
  scene = demo ? createDefaultScene(catalog,demo.productId) : savedPage?.scene || restored || defaultFirmware(createDefaultScene(catalog));
  if (savedPage||restored) preserveUnspecifiedFirmware = !scene.firmware;
  if(savedPage?.ui.recording&&validateRecording(savedPage.ui.recording).valid)recordingDocument=clone(savedPage.ui.recording);
  if (!savedPage&&params.has('recording')) {
    try {
      const recorded = decodeRecording(params.get('recording')), validation = validateRecording(recorded, {scene});
      if (!validation.valid) throw new Error(validation.errors.map(item => item.message).join(' ')); recordingDocument = recorded;
    } catch (error) { invalidRecording = true; report(error); log('[RECORDING] 共享录制无效，设备仍可手动操作。\n'); }
  }
  deviceHint=$('screen-empty');
  const hintLayout=mountViewerHintLayout({mount:$('scene-mount'),element:workbenchModules?null:deviceHint,obstacles:()=>[document.querySelector('#device-stage .stage-topline'),document.querySelector('#device-stage .stage-caption')],onChange:()=>sceneView?.refreshOverlayLayout()});
  window.addEventListener('pagehide',event=>{if(!event.persisted)hintLayout.dispose();});
  sceneView = createSceneView($('scene-mount'), {frontByDefault:!!workbenchModules,onSourcePortProjection:projection=>hintLayout.update(projection),getLabelObstacles:()=>visibleViewerOverlayRects($('scene-mount'),[$('screen-empty'),document.querySelector('#device-stage .stage-caption')]),onInput: sendInput, onModeChange: reflectMode, onUnsupported: message => toast(message), onOrientation: sendOrientation, onModelReady:()=>{renderAppearance();restoreViewerPage();}, onInspectionChange: renderInspection,onViewChange:()=>pageAutosave?.schedule(),isRunning:()=>status==='running',onAssemblyPoseChange:({nodeId,positionMm,rotation,phase})=>{if(phase!=='commit')return;if(!assemblyWorkbench||busy||status==='loading')throw Error('当前状态不能变更对象。');return assemblyWorkbench.edit(rotation?{type:'rotation3d',id:nodeId,rotation}:{type:'position3d',id:nodeId,position:positionMm});}});
  let copyNetworkPassword;
  // All demo controllers use fresh, page-local Flash and TF. Do not even
  // open the last device's storage while the shell is being constructed.
  const createRuntime=options=>createPlatformRuntime({catalog,...options,...(demo?{
    deviceStorage:createDeviceStorage({indexedDB:null,dbName:'aiesp-demo-device'}),
    sdStorage:createSdCardStorage({indexedDB:null,dbName:'aiesp-demo-tf'}),
  }:{})});
  runtime = createRuntime({onEvent:onRuntimeEvent,bindNetworkPasswordCopy:copy=>{copyNetworkPassword=copy;}});
  imuLink = createSceneImuLink({getContext:imuLinkContext, send:sample => runtime.setImu(sample), onError:report});
  humanButtons = createHumanButtonController({send: event => runtime.input(controlInput(event,product())), isRunning: () => status === 'running' && !sceneView?.previewOnly, onError: report,
    onVisual: (id, pressed) => document.querySelectorAll('.device-button').forEach(button => { if (button.dataset.control === id) button.classList.toggle('pressed', pressed); }),
  });
  api = installAutomation(runtime, {target: window,assembly:{observe:()=>assemblyWorkbench?.observe(),edit:command=>assemblyWorkbench.edit(command),add:(id,options)=>assemblyWorkbench.add(id,options),undo:()=>assemblyWorkbench.undo(),apply:()=>assemblyWorkbench.apply()}});
  // The trusted controller group keeps the automation instance that owns
  // the recorder and linked clock. External and UI calls share its guard.
  const controllerApi=api;
  if(workbenchModules){
    api=lapAutomationApi(controllerApi,activeLapStage);
    Object.defineProperty(window,'espTester',{value:api});
  }
  const assemblyMount=$('connection-workbench-mount')||element('div');
  if(!assemblyMount.isConnected){if($('accessory-list'))$('accessory-list').before(assemblyMount);else $('session-tools-mount')?.after(assemblyMount);}
  assemblyWorkbench=mountAssemblyWorkbench({container:assemblyMount,getScene:()=>scene,getCatalog:()=>catalog,getDefinitions:allDefinitions,
    hasFirmware:()=>Boolean(scene?.firmware||localSource),
    onUpdate:(assembly,definition)=>runtime.updateSceneMetadata({assembly,...(definition?{assemblyDefinitions:[definition]}:{})}),onApply:next=>configure(next),onError:report,onMessage:toast,onSelectionChange:(end,options)=>sceneView?.selectAssemblyPort?.(end,options),onViewChange:()=>pageAutosave?.schedule(),canEdit:()=>!busy&&status!=='loading'});
  const connectionResize=mountConnectionResize({container:document.querySelector('.workbench'),panel:document.querySelector('.inspector'),onResize:()=>sceneView?.resize()});
  window.addEventListener('pagehide',()=>connectionResize?.dispose(),{once:true});
  void assemblyWorkbench.ready.then(()=>renderAccessoryChoices());
  window.addEventListener('pagehide',()=>assemblyWorkbench?.dispose(),{once:true});
  c5WifiCompatUi=mountC5WifiDriverCompat({firmwareContainer:document.querySelector('.firmware-section'),stage:$('device-stage'),runtime:api,onChange:next=>action(async()=>{
    await configure(next);
    toast('模式已更新，当前运行已停止；请重新加载固件后启动。');
  }),onError:report});
  window.addEventListener('pagehide',()=>c5WifiCompatUi.dispose(),{once:true});
  const browserAudio=mountAudioControls({container:$('browser-audio-controls'),runtime:api});
  window.addEventListener('pagehide',()=>browserAudio.dispose(),{once:true});
  const motorMount=document.createElement('div');document.querySelector('.transport')?.after(motorMount);
  const motorOutputs=mountMotorOutputs({container:motorMount,runtime:api});
  window.addEventListener('pagehide',()=>motorOutputs.dispose(),{once:true});
  const demoMount=document.createElement('div');motorMount.before(demoMount);
  const stampflyDemo=mountStampflyDemoControls({container:demoMount,runtime:api});
  window.addEventListener('pagehide',()=>stampflyDemo.dispose(),{once:true});
  const cameraMount=document.createElement('section');
  document.querySelector('.console-panel, .embed-console')?.before(cameraMount);
  const cameraPanel=mountCameraInput({container:cameraMount,runtime:api,onError:report});
  window.addEventListener('pagehide',()=>cameraPanel.dispose(),{once:true});
  const thermalMount = document.createElement('section');
  document.querySelector('.console-panel, .embed-console')?.before(thermalMount);
  const thermalPanel = mountThermalEnvironment({
    container:thermalMount,runtime:api,beforeInput:()=>transportUi?.beforeHumanInput(),onError:report,
  });
  window.addEventListener('pagehide',()=>thermalPanel.dispose(),{once:true});
  const checksMount=document.createElement('section');
  document.querySelector('.console-panel, .embed-console')?.before(checksMount);
  const hardwareChecks=mountHardwareDiagnostics({container:checksMount,runtime:api});
  window.addEventListener('pagehide',()=>hardwareChecks.dispose(),{once:true});
  const networkMount=document.createElement('section');
  document.querySelector('.console-panel, .embed-console')?.before(networkMount);
  const networkUi=mountNetworkControls({container:networkMount,runtime:api,copyPassword:copyNetworkPassword,onError:report});
  window.addEventListener('pagehide',()=>networkUi.dispose(),{once:true});
  try{const response=await fetch(new URL('./network-config.json',import.meta.url),{cache:'no-store'});if(response.ok){const defaults=await response.json();configureFirmwareRelay(defaults.firmwareRelayUrl??defaults.publicRelayUrl??'');if(defaults.publicRelayUrl)await api.configureNetwork({mode:'public-relay',relayUrl:defaults.publicRelayUrl});}}catch{/* A static checkout can preview SoftAP without any relay deployment. */}
  const networkEndpoint=params.get('network');
  if(networkEndpoint){try{await api.configureNetwork({endpoint:networkEndpoint});}catch(error){report(error);}params.delete('network');history.replaceState(null,'',`${location.pathname}${location.search}${params.size?'#'+params.toString():''}`);}
  else if(params.get('localNetwork')==='1'&&['127.0.0.1','localhost','[::1]'].includes(location.hostname)) {
    try{const response=await fetch('/network-info',{signal:AbortSignal.timeout(1500)});if(response.ok){const helper=await response.json();if(helper.endpoint)await api.configureNetwork({endpoint:helper.endpoint});}}catch{/* Ordinary static local servers have no network helper. */}
  }

  detachBridge = installEmbedBridge(api);
  knowledgePanel = createKnowledgePanel($('product-knowledge'));
  transportUi = createTransportUi({mount: $('session-tools-mount'), flashMount:document.querySelector(embedded ? '.transport-main' : '.firmware-actions'), catalog, getScene: () => clone(scene), getSource: sourceFromInputs, getApi: () => api, getFirmware:currentCatalogFirmware,
    prepareRecording: async () => { await releaseHumanInputs(); if (!['ready', 'running', 'paused'].includes(status)) await loadSelected(); },
    releaseInputs: releaseHumanInputs,
    recordingMatchesScene: recorded => validateRecording(recorded, {scene}).valid,
    onRecordingState: state => { recordingState = state; renderTransport(); },
    onRecordingChange: value => { recordingDocument = value;pageAutosave?.schedule(); if ($('edit-scene')) $('edit-scene').href = shareUrl('studio', {strictRecording: false, autostart: false}); },
    onError: report, onLog: log,
  });
  const virtualConfigMount=document.createElement('section');
  if(embedded)$('session-tools-mount')?.after(virtualConfigMount);else $('clear-firmware-cache')?.after(virtualConfigMount);
  const virtualConfig=mountVirtualConfiguration({container:virtualConfigMount,runtime:api,run:async callback=>{
    if(busy)throw new Error('请等待当前操作完成。');busy=true;renderTransport();
    try{await transportUi.settleForConfiguration();await releaseHumanInputs();return await callback();}
    finally{busy=false;renderTransport();}
  },onError:report});
  window.addEventListener('pagehide',()=>virtualConfig.dispose(),{once:true});
  if ($('manufacturer-select')) { $('manufacturer-select').replaceChildren(...manufacturerNames(catalog.products).map(name => new Option(manufacturerLabel(name),name))); $('manufacturer-select').disabled = false; }
  mountAppearance();
  viewerLayout=mountViewerLayout({workspace:$('device-stage').closest('.workspace'),button:$('fullscreen'),onChange:()=>{sceneView?.resize();pageAutosave?.schedule();}});
  window.addEventListener('pagehide',()=>viewerLayout.dispose(),{once:true});
  visualVariantMenu=mountVisualVariantMenu({container:document.querySelector('.view-controls'),products:catalog.products,onSelect:showVisualProduct});
  window.addEventListener('pagehide',()=>visualVariantMenu?.dispose(),{once:true});
  setupEvents(); await runtime.configure(scene); renderLocalAccessories(); reflectFirmwareSource(); transportUi.setRecording(recordingDocument);
  firmwareUpdates = await mountFirmwareUpdates($('firmware-updates'), {getProductId: () => scene.productId, onError: report});
  firmwareUpdates.show(scopedFirmwares().find(item => item.id === $('firmware-select')?.value));
  if (embedded) {
    if (product().runtime.status !== 'unavailable') text('empty-description', scene.firmware ? '点击启动，执行此场景中的固件。' : '可在工作台为此设备选择固件。');
  }
  if(savedPage)await restorePage(savedPage,{deferConsole:!!workbenchModules});
  if(pageStore){
    const recovery=mountPageRecovery({statusNode:$('load-status'),menu:$('config-menu'),store:pageStore,snapshot:recoverySnapshot,download,onStatus:message=>{text('load-status',message);toast(message);},onContinue:()=>pageAutosave?.schedule()});
    window.addEventListener('pagehide',()=>recovery.dispose(),{once:true});
    if(!workbenchModules)window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
    // A project has its own store. Do not write it over a legacy page while
    // the V3 services are still establishing which project to activate.
    pageRecoveryReady=!workbenchModules;pageAutosave?.schedule();
  }
  if(workbenchModules){
    // Pro tears its workers and panels down on pagehide, including local
    // deep links which bypass Basic's page recovery store.
    window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
    connectionResize?.dispose();
    const {mountV3Workbench,createWorkbenchServices,mountWorkbenchFeatures,usePulseBrand}=workbenchModules;
    phase(demo?.runLap?'正在加载测试路线和双主控固件…':'正在打开项目…');
    const getScene=()=>{
      const current=portableScene();
      if (loadedFirmware?.source==='local') current.firmware=null;
      return current;
    };
    const releaseViewInputs=async()=>{sceneView.releaseInputs();await releaseHumanInputs();};
    const services=await createWorkbenchServices({api:controllerApi,catalog,getScene,replacePageUrl:null,getAccessoryPreview:()=>assemblyWorkbench?.accessoryPreview(),onStartupProgress,deferDemoModel:true,legacyFirmware:localSource,releaseInputs:releaseViewInputs,onProjectFirmware:reflectProjectFirmware,
      prepareFirmwareSource:(source,options)=>prepareBurnerSource(source,options),
      recoverFirmwareSource:async(error,source)=>{
        if(!firmwareRecoverySource(error,source))return false;
        if(await recoverFirmwareDownload({error,source}))return true;
        throw Object.assign(new Error('已取消下载恢复。'),{code:'RECOVERY_CANCELLED'});
      },
      createTargetRuntime:()=>installAutomation(createRuntime(),{target:Object.create(null)}),
      defaultExample:!savedPage&&!restored&&!recordingDocument&&new URLSearchParams(location.search).get('example')!=='none',
      applyAssemblyGraph:apply=>assemblyWorkbench.apply({onApply:next=>configure(next,{configureProject:apply})}),
      viewportWidth:()=>document.documentElement.clientWidth,onError:report});
    if(savedPage&&services.importingPage)restorePageLog(savedPage.ui);
    v3ProjectServices=services;
    renderTransport();
    const oldOverrides=window.aiespV3Services||{};
    const doRun=async()=>{
      const current=await api.observe();
      if (!['ready','paused','running'].includes(current.status)) {
        const active=services.project.controller.get();
        if (!getScene().firmware && (active.build.imported || active.build.lastBuild)) {
          await services.execute('firmware_load',{source:'project'});
        } else {
          if (!await confirmSelectedRun()) return;
          await loadSelected();
        }
      }
      return services.execute('run_start');
    };
    phase('正在准备工作台…');
    const workbench=await mountV3Workbench({api,sceneView,networkMount,getScene,getCatalog:()=>({...catalog,accessories:allDefinitions()}),
      actions:{beginProjectSwitch,setDeviceMode,consoleView:{set:setConsoleView,render:()=>{renderSerialActivity();appendConsole();},runs:primaryRuns,selectProject(id){primaryRuns.select(id);primaryUnread.clear();renderSerialActivity();appendConsole();}},configure:next=>configure(next,{reflectSource:true}),validateScene:next=>validateScene(next,catalog),releaseViewInputs,
        bindWiringReview:assemblyWorkbench.bindWiringReview,resetWiringHistory:assemblyWorkbench.resetHistory,
        setGuidedLapStage:stage=>{guidedLapStage=stage;renderTransport();},
        start:doRun,
        pause:async()=>{await releaseViewInputs();return services.execute('run_pause');},
        restart:async()=>{await releaseViewInputs();return services.execute('run_restart');},
        share:async()=>{const url=services.project.share();await copy(url,demo?.runLap?'演示链接已复制，打开后会从起点重新发车。':demo?'已复制示例链接，不包含本页修改。':'项目链接已复制。','浏览器未允许复制，请使用“导出项目”保存项目包。');},
      },
      services:{...services,firmware:{...services.firmware,mountFirmwareEditor:async options=>(await import('./v3/firmware/editor.js')).mountFirmwareEditor(options)},...oldOverrides},onError:report});
    services.setWorkbench(workbench);
    mountDeviceHint(workbench);
    workbench.openControllerCatalog=requestControllerCatalog;
    usePulseBrand(document.querySelector('.v3-header'));
    const unmountFeatures=mountWorkbenchFeatures({workbench,services,api,sceneView,
      getProduct:id=>catalog.products.find(product=>product.id===id),getFirmwares:()=>catalog.firmwares,onError:report});
    workbench.execute=services.execute;
    workbench.getProject=services.project.controller.get;
    pageRecoveryReady=false;
    pageAutosave?.dispose();
    pageAutosave=null;
    window.addEventListener('pagehide',()=>{unmountFeatures();workbench.dispose();services.dispose();},{once:true});
    // A staged demo has verified electronics and part metadata. Let the
    // actual workbench open before fetching its large presentation asset.
    const download=services.project.modelDownload;
    if(!download)await workbench.projectModels?.initialViewReady;
    if(demo?.runLap)await workbench.setSpace('simulate');
    else if(demo)await workbench.showKitAssembly();
    await workbench.startNavigation();
    Object.defineProperty(window,'aiespWorkbench',{value:workbench,configurable:true});
    delete document.documentElement.dataset.v3Startup;
    document.getElementById('v3-startup')?.remove();
    if(download)void download.start();
    if(demo){
      try { if(demo.runLap&&!demo.viewOnly)await startStackomaLap(services,workbench.guidedLap); }
      catch(error) { report(error,{kind:'startup'}); }
      return;
    }
  }
  const startup = sharedStartup(params, {restored:savedPage?null:restored, product: product(), recording: recordingDocument, invalidRecording});
  let startupDescription;
  const describeStartup = message => { startupDescription = message; text('load-status', message); };
  if (startup === 'unavailable') describeStartup('尚未完成适配，当前只能预览设备。');
  else if (startup === 'missing-firmware') describeStartup('分享链接未包含可加载的固件，请选择远程固件或本地文件。');
  else if (startup === 'invalid-recording') describeStartup('共享录制无效，自动启动已停止。可手动启动设备或重新获取链接。');
  else if (startup === 'run' || startup === 'replay') await action(async () => {
    try {
      if (startup === 'replay') {
        if (!await confirmSelectedRun()) { describeStartup('已取消自动回放，可点击“回放操作”重新开始。'); return; }
        runAfterLoad = true;
        try { await transportUi.playRecording(); }
        finally { runAfterLoad = false; renderDownloadProgress(); }
      } else if (!await downloadAndRun()) describeStartup('已取消自动启动，可点击“启动”重新开始。');
    } catch (error) {
      if(expectedCancellation(error)){describeStartup(`已取消自动${startup === 'replay' ? '回放' : '启动'}，可重新开始。`);return;}
      describeStartup(`自动${startup === 'replay' ? '回放' : '启动'}失败：${errorMessages[error.code] || error.message}。可重试或报告问题。`);
      throw error;
    }
  },{kind:'startup'});
  // The final transport refresh releases the busy state. Preserve any more
  // specific feedback from a cancelled or failed shared startup afterward.
  if (startupDescription) text('empty-description', startupDescription);
}
mountHeaderMenus();
window.addEventListener('error',event=>{
  // Keep browser diagnostics and other listeners intact. This only controls
  // the workbench modal and the device log.
  if(deferredResizeNotice(event,window)){
    window.aiespWorkbench?.notePageIssue?.('resize');
    return;
  }
  if(event.error||event.message)report(event.error||{code:'PAGE_ERROR',message:event.message},{kind:'page',event});
});
window.addEventListener('unhandledrejection',event=>{report(event.reason,{kind:'page'});});
export function start(workbenchModules) {
  init(workbenchModules).catch(error=>{
    if(document.documentElement.hasAttribute('data-v3-startup'))document.documentElement.dataset.v3Startup='failed';
    if(workbenchModules&&['LOCAL_PROJECT_NOT_FOUND','INVALID_PROJECT_LINK'].includes(error?.code)){
      const root=document.getElementById('v3-startup'),english=currentLocale()==='en';
      const notice=root.querySelector('[data-failed]');
      notice.textContent=error.code==='LOCAL_PROJECT_NOT_FOUND'
        ?(english?'This project is saved only in its original browser. Open it there, or import its ZIP from the Pro project menu.':'本浏览器中找不到这个项目。请在原浏览器打开，或进入 Pro 后从项目菜单导入项目 ZIP。')
        :(english?'Invalid local project link. Copy the view link again from the project menu.':'本地项目链接无效，请从原项目菜单重新复制视图链接。');
      const home=document.createElement('a');
      home.href=editionEntry(location.href,'pro');
      home.textContent=english?'Open Pro':'进入 Pro 工作台';
      root.querySelector('button').textContent=english?'Reload':'重新加载';
      root.insertBefore(home,root.querySelector('button'));
      return;
    }
    report(error,{kind:'page'});text('empty-title','工作台初始化失败');text('empty-description',error.message);
  });
}
