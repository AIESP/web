import {publicRuntimeError,runFailure} from '../run-failure.js';
import {assertLapControl} from '../stackoma-lap-entry.js';
import {commandOutcome} from './commands.js';
import {captureScene} from './agent/visual-tools.js';
import {diffProjectFiles, projectError, safeProjectPath} from './project.js';
import {createDefaultScene} from '../catalog.js';
import {accessoryIndex} from '../catalog-selection.js';
import {accessoryRole,actuatorQuery} from '../accessory-search.js';
import {firmwaresForProduct} from '../firmware-target.js';
import {MAX_STEP_CYCLES} from '../../wasm/guest-clock.mjs';
import {mechanicalPartsByBody} from './models/mechanical-models.js';
import {tracePeripheral} from './system/peripheral-context.js';
import {accessoryTestProject,accessoryTestStimuli,accessoryTestTargets,runAccessoryTest} from './accessory-tests.js';
import {instantiateActuatorPreset,listActuatorPresets} from './system/actuator-presets.js';
import {MAX_EXTERNAL_JOINT_TORQUE_NM} from './system/product-plant-spec.js';
import {roundCase,ROUND_DEVICE,caseFields} from './models/round-case.js';
import {PART_GEOMETRY_HELP,partShapeFields} from './models/part-shapes.js';
import {MODEL_SHAPES,upsertParametricModel} from './models/parametric-model.js';
import {telemetryValues} from './signals.js';
import {readSerialCommands,updateSerialCommands,MAX_SERIAL_COMMANDS,GUEST_SERIAL_PORTS} from './serial-commands.js';
import {PROJECT_STARTERS} from './project-starters.js';
import {TRIAL_METRICS} from './playground/trial.js';
import {roadScenarioIds} from './examples/stackoma-v6/road-run-ids.js';
import {lapEvidence} from './playground/lap-result.js';
import {PLAYGROUND_IDS,PLAYGROUND_FIELDS,plannedPlayground,playgroundPreset,conditionSetNames,conditionSetIds} from './playground/presets.js';
import {ownsControllerRoster,describeControllerContext} from './controller-identity.js';
import {materialFields} from './models/model-material.js';
import {projectModelProductBindings} from './model-electronics.js';

const string = (maxLength=240) => ({type:'string',minLength:1,maxLength});
const searchText = {type:'string',maxLength:240};
const integer = (minimum,maximum) => ({type:'integer',minimum,maximum});
const option = (...values) => ({type:'string',enum:values});
const fields = (properties={},required=[]) => ({type:'object',properties,required,additionalProperties:false});
const jsonObject = {type:'object',maxProperties:64};
const textFile = {type:'string',maxLength:160_000};
const vector=(length,low,high)=>({type:'array',items:{type:'number',minimum:low,maximum:high},minItems:length,maxItems:length});
const modelPart=fields({
  id:string(64),name:string(100),parentId:string(64),...partShapeFields(),sizeM:vector(3,.0005,1),
  positionM:vector(3,-1,1),rotation:vector(4,-1,1),...materialFields(),
},['id','shape','sizeM']);
const mountShape = extra => fields({
  shape:option('box','sphere','cylinder'),sizeM:vector(3,0.002,20),
  radiusM:{type:'number',minimum:0.001,maximum:10},heightM:{type:'number',minimum:0.001,maximum:10},
  positionM:vector(3,-10,10),rotation:vector(4,-1,1),...extra,
},['shape']);
const modelMount=fields({
  id:string(64),bodyId:string(64),target:fields({kind:option('controller','accessory'),id:string(80)},['kind','id']),
  positionM:vector(3,-5,5),rotation:vector(4,-1,1),
  appearance:mountShape({color:{type:'string',pattern:'^#[a-fA-F0-9]{6}$'}}),
  collision:{...mountShape({friction:{type:'number',minimum:0,maximum:2},
    restitution:{type:'number',minimum:0,maximum:1}}),type:['object','null']},
  massKg:{type:'number',minimum:0,maximum:5},
  source:fields({kind:option('estimate','datasheet','measurement','unknown'),reference:string(512),note:string(512)},['kind']),
},['id','bodyId','target','appearance']);
const enabledSignal = {type:'array',items:{type:'number'},minItems:3,maxItems:3};
const meshColor={...materialFields().color,type:['string','null']};
const meshOpacity={type:['number','null'],minimum:0,maximum:1,description:'0 invisible, 0.5 translucent, 1 opaque, null restores inherited material opacity.'};
// Use authored names (including renames) and the exact IDs accepted by
// model_mesh_color. Avoid loading the GLB and its numeric transforms.
function meshParts(model,nodes) {
  const placements=new Map(model.placements.map(part=>[part.nodeId,part]));
  return nodes.filter(node=>node.mesh).map(node=>{
    const part=placements.get(node.id);
    return {nodeId:node.id,name:part?.name??node.name,
      ...(part?.color?{color:part.color}:{}),...(part?.opacity!==undefined?{opacity:part.opacity}:{}),...(part?.visible===false?{visible:false}:{})};
  });
}
const meshPose=fields({positionM:vector(3,-100,100),rotationRad:vector(3,-2*Math.PI,2*Math.PI),scale:vector(3,.0001,1000)},
  ['positionM','rotationRad','scale']);

function notFound(message) { throw projectError('NOT_FOUND',message); }
function compactModelPresentation(value){
  if(!value)return null;
  const {productId,status,catalogDimensionsMm,anchors,models,importedMeshes,selection,assemblyBoundsM}=value;
  return {productId,status,catalogDimensionsMm,anchors,models,importedMeshes,selection,assemblyBoundsM,
    mechanicalModels:value.mechanicalModels?.map(model=>({id:model.id,name:model.name,kind:model.kind,parts:model.parts.length,
      bodyIds:[...new Set(model.parts.flatMap(part=>part.physics?[part.physics.body.id]:[]))],electronics:model.electronics}))};
}
function serialSummary(serialByPort={}) {
  return Object.fromEntries(Object.entries(serialByPort).map(([port,text]) => [port,text.slice(-2500)]));
}
function describeFirmware(firmware) {
  if (!firmware) return null;
  return {
    source:firmware.source, manifestHash:firmware.manifestHash ?? null,
    appDirect:firmware.appDirect ?? false,
    artifacts:(firmware.artifacts || []).map(({kind,sha256,bytes}) => ({kind,sha256,bytes})),
  };
}

function observedFirmware(firmware){
  if(!firmware)return null;
  return {...describeFirmware(firmware),segments:firmware.localLayout?.segments?.map(({offset,sha256})=>({offset,sha256}))};
}

export function summarizeRun(state) {
  const lastError=state.status==='error' ? runFailure(state.lastError) ?? publicRuntimeError(state.lastError) : null;
  return {
    ...(lastError ? {lastError} : {}),
    status:state.status, productId:state.scene?.productId ?? null, board:state.product?.runtime?.board ?? null,
    firmware:describeFirmware(state.firmware), time:state.stats?.time ?? null,
    cycles:state.stats?.cycles ?? null, frame:state.frame ?? null,
    serial:serialSummary(state.serialByPort), imu:state.imu ?? null,
    motors:state.motors ?? [], servos:state.servos ?? [],
    system:summarizeSystem(state.productSystem),
    ...(state.targets ? {targets:state.targets, logicalLinks:state.logicalLinks} : {}),
  };
}
function compactRunContext(state){
  const {system,motors,servos,imu,...summary}=summarizeRun(state);
  return {...summary,
    system:system?{cycle:system.cycle,clockHz:system.clockHz,time:system.time,
      devices:(system.devices??[]).map(({instanceId,kind,id})=>({instanceId,kind,id})),
      counts:Object.fromEntries(['joints','actuators','sensors','mounts','bodies','rails','packs','drives'].map(key=>[key,system[key]?.length??0])),
      detailsTool:'run_read'}:null};
}
function summarizeSystem(system) {
  if (!system) return null;
  return {
    cycle:system.cycle, clockHz:system.clockHz, time:system.time,
    devices:system.devices,
    pwm:(system.pwm ?? []).filter(channel => channel.signalEnabled || channel.enabled || channel.duty===1),
    battery:system.plant?.battery ?? null, joints:system.plant?.joints ?? [],
    environment:system.plant?.environment ?? null,
    actuators:system.plant?.actuators ?? [], sensors:system.plant?.sensors ?? [],
    mounts:system.plant?.mounts ?? [], bodies:system.plant?.bodies ?? [],
    rails:system.plant?.power?.rails ?? [], packs:system.plant?.power?.packs ?? [], drives:system.drive ?? [],
    coupling:system.coupling,
  };
}
function summarizeDevice(system,instanceId) {
  const device=system?.devices.find(item=>item.instanceId===instanceId || item.id===instanceId);
  if (!device) notFound('This peripheral is absent from the selected controller.');
  return {time:system.time,cycle:system.cycle,device};
}
function summarizeJoint(system,jointId) {
  const joint=system?.plant?.joints.find(item=>item.id===jointId);
  if (!joint) notFound('This joint is absent from the selected controller.');
  return {time:system.time,cycle:system.cycle,joint,
    externalTorqueNm:system.plant.environment.externalJointTorqueNm[jointId] ?? 0};
}
function relevance(needle, values) {
  if (!needle) return 1;
  const words = needle.toLowerCase().trim().split(/\s+/u).filter(Boolean);
  const haystack = values.filter(value => typeof value === 'string').join(' ').toLowerCase();
  return words.every(word => haystack.includes(word)) ? 1 : 0;
}

// Catch duplicated JSON escapes between C statements. Escapes inside
// comments, strings, chars and C++ raw strings are intentional.
function misplacedNewline(path,source){
  if(!/\.(?:[ch](?:pp|xx|c|h)?|ino)$/i.test(path)||typeof source!=='string'||!source.includes('\\n'))return false;
  for(let i=0;i<source.length;i++){
    const char=source[i];
    if(char==='/'&&source[i+1]==='/'){
      i=source.indexOf('\n',i+2);if(i<0)return false;
    }else if(char==='/'&&source[i+1]==='*'){
      const end=source.indexOf('*/',i+2);if(end<0)return false;i=end+1;
    }else if(char==='R'&&source[i+1]==='"'){
      const tag=/^R"([^\s()\\]{0,16})\(/.exec(source.slice(i,i+19));
      if(tag){
        const suffix=')'+tag[1]+'"',end=source.indexOf(suffix,i+tag[0].length);
        if(end<0)return false;
        i=end+suffix.length-1;
      }
    }else if(char==='"'||char==="'"){
      while(++i<source.length&&source[i]!==char)if(source[i]==='\\')i++;
    }else if(char==='\\'&&source[i+1]==='n')return true;
  }
  return false;
}

export function registerWorkbenchTools({
  registry, controller, api, catalog, runtimeAction, firmware, system, timeline, runtimes, targets, meshTools,
  openPanel,inspectObject,getSelection,getKnowledge,getSkill,getControllerContext,getModelPresentation=()=>null,independentPositionM,fitModelAssembly,getStickerService=()=>null,getPlayground=()=>null,
  setWorkbenchSpace,viewDevice,captureDevice,createStarter,saveLocalProject,downloadProject,downloadManual,applyAssembly,getAccessoryPreview,
}) {
  const tools = [];
  const add = (name, description, inputSchema, handler, options={}) => {
    const {mutates=false, advancesEpoch=false, capabilities=[]} = options;
    const invoke=mutates?(args,tx)=>{
      const checkLap=()=>assertLapControl(getPlayground()?.lap?.activeStage,name,args,projectError);
      checkLap();
      return handler(args,{...tx,checkLap});
    }:handler;
    tools.push(registry.register({name,description,inputSchema,mutates,advancesEpoch,capabilities},invoke));
  };
  const project = () => controller.get();
  const targetRuntime = targetId => runtimes?.get(targetId) ?? api;
  const systemRuntime = targetId => targetRuntime(targetId ?? system.targetId?.());
  const firmwareTarget = targetId => targetId ?? (project().controllers ? 'primary' : undefined);
  const inspectedController=id=>{
    if(getControllerContext)return getControllerContext(id);
    const value=project(),target=controller.getTarget?.(id??'primary') ?? {...value,id:'primary',primary:true,firmware:{root:'',scopeId:'primary'}};
    return describeControllerContext(value,target,id=>catalog.products.find(product=>product.id===id));
  };
  const apply = (operations, transaction) => transaction.commit(() => {
    for(const op of operations){
      if(op.type==='writeFile'&&misplacedNewline(op.path,op.content)&&!misplacedNewline(op.path,op.expectedContent))
        throw projectError('SOURCE_ESCAPED_NEWLINE','No files changed. A literal backslash-n was inserted outside a C/C++ string. Use an actual line break between statements, not a double-escaped newline. Preserve escapes inside strings.');
    }
    return controller.apply(operations,{expected:controller.getContext()});
  });
  const describeFiles = files => files.map(({path,addedLines,removedLines,startLine}) =>
    ({path,addedLines,removedLines,startLine}));
  // Compare the committed project text with the intended final state. Do
  // not send the file back to the model or imply a disk save or build.
  function writeReceipt(files,operations){
    const current=project().files;
    const expected=new Map(operations.map(op=>[op.path,op.type==='deleteFile'?null:op.content]));
    return describeFiles(files).map(file=>({...file,readBack:(current[file.path]??null)===expected.get(file.path)}));
  }
  // A lap can start or enter braking while a transport command is queued.
  // Recheck the original command here. A lap's own start, pause and load
  // are private operations of playground_lap_run, not user commands.
  const sceneChange = (transaction,action,options) => runtimeAction(transaction,()=>{
    transaction.checkLap();
    return action();
  },options);
  const playground = ()=>{
    const value=getPlayground();
    if (!value) throw projectError('PLAYGROUND_UNAVAILABLE','The workbench playground is unavailable.');
    return value;
  };

  add('project_context','Inspect the selected project controller, its source root, actual firmware/run state, and every project controller. Omit controllerId to inspect the current viewer selection.',fields({controllerId:string(64)}),async ({controllerId}) => {
    const value = project();
    const selected=inspectedController(controllerId),target=controller.getTarget?.(selected.id) ?? value;
    const guests = runtimes?.multiple ? await runtimes.observe() : {};
    const controllers=await Promise.all((targets?.list() ?? [{id:'primary'}]).map(async target=>{
      const context=inspectedController(target.id),state=await targetRuntime(target.id).observe();
      return {...target,...context,firmwareBuild:firmware.describe(firmwareTarget(target.id)),run:compactRunContext(state)};
    }));
    const state=await targetRuntime(selected.id).observe();
    return {
      name:value.name, ...controller.getContext(), selection:getSelection(),
      selectedTargetId:selected.id,selectedController:selected,
      files:Object.keys(value.files).sort(),selectedFiles:Object.keys(target.files??value.files).map(path=>selected.firmwareRoot+path).sort(),firmwareBuild:firmware.describe(firmwareTarget(selected.id)),
      system:{...system.describe(selected.id),active:!!state.productSystem},run:compactRunContext(state),...guests,controllers,
    };
  });
  add('project_list_files','Search project filenames and text using a short string.',fields({
    prefix:searchText, query:searchText, limit:integer(1,100),
  }),({prefix='',query='',limit=50}) => Object.entries(project().files)
    .filter(([path, text]) => path.startsWith(prefix) && relevance(query,[path,text]))
    .sort(([left],[right]) => left.localeCompare(right))
    .slice(0,limit).map(([path, text]) => ({path, lines:text.split('\n').length})));
  add('project_read_file','Read bounded source lines in the current project. Lines are 1-based.',fields({
    path:string(), startLine:integer(1,100_000), lines:integer(1,400),
  },['path']),({path,startLine=1,lines=160}) => {
    const value = project().files[safeProjectPath(path)];
    if (typeof value !== 'string') notFound('This source file is absent. Use the exact entryFile from the controller scope or project_context selectedFiles. Do not guess or prefix the path twice.');
    const source = value.split('\n');
    const content = source.slice(startLine-1,startLine-1+lines).join('\n');
    return {path,startLine,content:content.slice(0,24_000),totalLines:source.length,
      truncated:content.length>24_000 || startLine-1+lines<source.length};
  });
  add('project_replace_text','Edit a small part of an existing source file. Copy one short unique literal from project_read_file into oldText. newText replaces just that text, preserving the rest of the file. Include the original anchor in newText to insert beside it.',fields({
    path:string(),oldText:string(8192),newText:{type:'string',maxLength:24000},
  },['path','oldText','newText']),({path,oldText,newText},transaction)=>{
    const source=project().files[safeProjectPath(path)];
    if(typeof source!=='string')notFound('Read an existing project file before replacing text.');
    const index=source.indexOf(oldText);
    if(index<0)throw projectError('TEXT_NOT_FOUND','No exact match. Read the relevant lines again and copy a shorter unique anchor.');
    if(index!==source.lastIndexOf(oldText))throw projectError('TEXT_NOT_UNIQUE','Multiple matches. Include surrounding source lines to select one occurrence.');
    if(oldText===newText)throw projectError('NO_SOURCE_CHANGE','The replacement is identical. No file was changed.');
    const content=source.slice(0,index)+newText+source.slice(index+oldText.length);
    const operations=[{type:'writeFile',path,content,expectedContent:source}];
    const changes=apply(operations,transaction);
    return commandOutcome('applied',{files:writeReceipt(changes.files,operations),line:source.slice(0,index).split('\n').length});
  },{mutates:true});
  add('project_write_file','Create a complete UTF-8 source file or intentionally replace the entire file. For a small edit use project_replace_text. Read existing files before updating.',fields({
    path:string(), content:textFile, expectedContent:{type:['string','null'],maxLength:160_000},
  },['path','content']),(input,transaction) => {
    // Browser agents may create files without a preflight. An existing file
    // needs either explicit compare-and-swap or a complete read in this run.
    if(transaction.readSource){
      const path=safeProjectPath(input.path),observed=transaction.readSource(path);
      if(!Object.hasOwn(input,'expectedContent')){
        if(Object.hasOwn(project().files,path)&&observed===undefined)
          throw projectError('READ_BEFORE_WRITE','File unchanged. First read the complete file using project_read_file. For a partial read use project_replace_text on a short unique anchor.');
        input.expectedContent=observed??null;
      }else if(typeof observed==='string'&&observed===project().files[path]&&input.expectedContent!==observed){
        // Reject the call. Only an unchanged, fully observed file lets us
        // distinguish a bad precondition from an actual concurrent edit.
        throw projectError('EXPECTED_CONTENT_MISMATCH','No change. Your expectedContent differs from the file you read. null is create-only. Recheck the path and file, then use project_replace_text with a unique anchor or omit expectedContent for a full rewrite after reading.');
      }
    }
    const operations=[{type:'writeFile',...input}];
    const changes=apply(operations,transaction);
    return commandOutcome('applied',{files:writeReceipt(changes.files,operations)});
  },{mutates:true});
  add('project_apply_files','Apply an atomic set of source file writes or deletes. Each edit matches expectedContent.',fields({
    changes:{type:'array',minItems:1,maxItems:32,items:fields({
      type:option('writeFile','deleteFile'),path:string(),content:textFile,
      expectedContent:{type:['string','null'],maxLength:160_000},
    },['type','path','expectedContent'])},
  },['changes']),({changes},transaction) => {
    const result = apply(changes,transaction);
    return commandOutcome('applied',{files:writeReceipt(result.files,changes)});
  },{mutates:true});
  add('project_compare_source','Compare selected source text against the current file and return the changed line range.',fields({
    path:string(), previous:textFile,
  },['path','previous']),({path,previous}) => describeFiles(diffProjectFiles({files:{[safeProjectPath(path)]:previous}},project())));
  add('project_rename','Rename the current project.',fields({name:string(160)},['name']),({name},tx)=>{
    apply([{type:'rename',name}],tx);
    return commandOutcome('applied',{name:project().name});
  },{mutates:true});
  if (createStarter) add('project_create','Save a separate local project without switching away. Choose copy for the current project, stackoma-v6, servo-bench or seeed-xiao-robot-kit (editable robot and runnable XIAO Plus PWM test, no encoder feedback) for a fresh example, or blank with a productId for uncompiled source. Copies omit Flash/TF and task history. Open the new entry from the project menu.',fields({
    name:string(240),starter:option(...PROJECT_STARTERS),productId:string(128),
  },['name','starter']),async(args,tx)=>{
    const {project:value,persistent}=await createStarter(args,tx);
    return commandOutcome('applied',{projectId:value.projectId,name:value.name,persistent:persistent!==false,opened:false});
  },{mutates:true,capabilities:['workbench']});
  if (saveLocalProject) add('project_save','Save the current project and report whether browser persistence succeeded.',fields(),async(_args,tx)=>{
    tx.assertCurrent();
    const receipt=await saveLocalProject();
    tx.assertCurrent();
    if (!receipt) throw projectError('SAVE_IN_PROGRESS','Project autosave is already in progress.');
    return {projectId:receipt.project?.projectId,revision:receipt.project?.revision,persistent:receipt.persistent!==false};
  },{capabilities:['workbench']});
  if (downloadProject) add('project_download_zip','Download the current portable project ZIP on this device when requested.',fields(),async(_args,tx)=>{
    tx.assertCurrent();
    return commandOutcome('accepted',await downloadProject(tx.assertCurrent));
  },{capabilities:['workbench']});
  if (downloadManual) add('project_export_manual','Download an offline HTML manual for the current project, with its actual models, component list, wiring, power and controller source files. It is a read-only project snapshot, separate from the executable project ZIP.',fields(),async(_args,tx)=>{
    tx.assertCurrent();return commandOutcome('accepted',await downloadManual(tx.assertCurrent));
  },{capabilities:['workbench']});
  if (targets) {
    add('controller_list','List project controller IDs, the actual configured hardware and source scopes. A saved name is a project alias.',fields(),()=>targets.list().map(target=>({
      ...target,productName:catalog.products.find(item=>item.id===target.productId)?.name ?? target.productId,
    })));
    add('controller_add','Add a controller to the same project. Explicitly choose shared source or a separate firmware folder.',fields({
      id:string(48),name:string(100),productId:string(128),firmware:option('shared','separate'),
    },['id','productId','firmware']),async (input,tx)=>commandOutcome('applied',await targets.add(input,tx)),{mutates:true});
    add('controller_remove','Remove an additional controller and its communication links while keeping source, imported firmware and saved Flash/TF. detachBindings=true explicitly detaches its electronic model placements, preserves mechanical geometry at its current pose, and stops the physical system owned by this controller. The primary instance cannot be removed.',fields({
      id:string(48),detachBindings:{type:'boolean'},
    },['id']),async ({id,detachBindings=false},tx)=>commandOutcome('applied',await targets.remove(id,{detachBindings},tx)),{mutates:true,capabilities:['multicontroller']});
    if(targets.configure)add('controller_replace','Explicitly replace the hardware of one project controller. Mechanical bindings must be detached first; project source and saved media are retained.',fields({
      controllerId:string(64),productId:string(128),
    },['controllerId','productId']),async({controllerId,productId},tx)=>{
      const product=catalog.products.find(item=>item.id===productId);
      if(!product?.runtime?.board)notFound('Choose a controller with an implemented runtime from catalog_search.');
      const next=createDefaultScene(catalog,productId),entry=firmwaresForProduct(catalog.firmwares,product)[0];
      if(entry?.source)next.firmware=structuredClone(entry.source);
      const target=await targets.configure(controllerId,{scene:next,system:{},name:product.name},tx);
      return commandOutcome('applied',{controllerId:target.id,productId:target.scene.productId});
    },{mutates:true,advancesEpoch:true});
  }

  let findAccessories;
  add('catalog_search','Search the installed catalog in English or Chinese. Accessory roles describe hardware only. Check assembly_inspect before wiring. Use actuator_presets for generic simulated servos and motors.',fields({
    collection:option('controllers','accessories','models','firmware'),query:searchText, limit:integer(1,40),
  },['collection']),({collection,query='',limit=20}) => {
    const items = collection==='firmware' ? catalog.firmwares
      : collection==='accessories' ? catalog.accessories : catalog.products;
    const matches=collection==='accessories'
      ? (findAccessories??=accessoryIndex(items,{agent:true}))(query)
      : items.filter(item => relevance(query,[item.id,item.name,item.sku,item.manufacturer,item.description,item.runtime?.board]));
    return matches.slice(0,limit).map(item => ({id:item.id, name:item.name, revision:item.revision ?? null,
        ...(collection==='accessories'?{role:accessoryRole(item)??null,connector:item.connector?.type??null,simulation:item.model?.status??null}:{}),
        sku:item.sku ?? null, board:item.runtime?.board ?? null, support:item.runtime?.status ?? item.status ?? null,
        model:item.model?.id ?? item.model?.format ?? null, productIds:item.productIds ?? null,
        sources:(item.sources || []).slice(0,3).map(({title,url}) => ({title,url})),
        knowledge:!!item.knowledgeUrl,
      }));
  });
  add('knowledge_read','Read a bounded excerpt of catalog-backed hardware facts and source links. Search for the specific peripheral, pin, or fact ID you need. Omit id for the current controller.',fields({
    id:string(),controllerId:string(64),query:searchText,limit:integer(1,16),
  }),({id,controllerId,query='',limit=6},transaction) => getKnowledge(id||inspectedController(controllerId).productId,{query,limit,signal:transaction.signal}));
  add('skill_read','Read a versioned workflow for firmware, assembly, product modeling or verification.',fields({
    id:option('firmware','assembly','modeling','verification'),
  },['id']),({id},transaction) => getSkill(id,transaction.signal));
  add('controller_select','Select an existing project controller by controllerId for viewing, firmware and system tools, preserving all guests. productId is the legacy single-controller replacement only; use controller_add or controller_replace in multi-controller projects.',fields({
    productId:string(),controllerId:string(64),focus:{type:'boolean'},
  }),({productId,controllerId,focus=true},transaction) => {
    if(controllerId!==undefined){
      if(productId!==undefined)throw projectError('INVALID_ARGUMENTS','Select an existing controllerId, or explicitly replace its hardware with controller_replace.');
      if(!targets?.select)throw projectError('PROJECT_CONTROLLER_REQUIRED','This workbench cannot select a project controller.');
      return transaction.commit(()=>targets.select(controllerId,{focus}));
    }
    if(!productId)throw projectError('INVALID_ARGUMENTS','Provide an existing controllerId.');
    if(ownsControllerRoster(project()))throw projectError('PROJECT_CONTROLLER_REQUIRED','Select an existing controllerId in this assembled project; add hardware with controller_add or explicitly replace it with controller_replace.');
    const controller = catalog.products.find(item=>item.id===productId);
    if (!controller) notFound('Choose an exact controller ID from catalog_search.');
    const next = createDefaultScene(catalog, productId);
    const selected = firmwaresForProduct(catalog.firmwares,controller)[0];
    if (selected?.source) next.firmware = structuredClone(selected.source);
    return sceneChange(transaction,()=>system.selectScene(next),{
      advancesEpoch:true,operations:[{type:'set',field:'system',value:{}}],
    });
  },{mutates:true,advancesEpoch:true});
  add('assembly_inspect','Read the connection graph, or pass a catalogId to preview Add on the primary draft without writing. A matching port does not prove firmware support.',fields({catalogId:string()}),
    ({catalogId}) => {
      if(!catalogId)return api.assemblyObserve();
      const item=catalog.accessories.find(entry=>entry.id===catalogId);
      if(!item)notFound('Use a catalog accessory ID, not an actuator preset.');
      const preview=getAccessoryPreview?.();
      return {catalogId,controllerId:'primary',productId:preview?.product?.id??null,simulation:item.model?.status??null,
        proposedWiring:preview?.inspect(item)??{state:'unknown'}};
    },{capabilities:['assembly']});
  add('assembly_add','Add an exact accessory ID to the existing connection editor draft.',fields({
    catalogId:string(),target:fields({nodeId:string(),portId:string()},['nodeId','portId']),
  },['catalogId']),({catalogId,target},transaction) =>
    sceneChange(transaction,()=>api.assemblyAdd(catalogId,target ? {target} : {})),{mutates:true,capabilities:['assembly']});
  add('assembly_edit','Edit a connection draft or one object’s visual transform. position3d uses millimetres; rotation3d uses an xyzw quaternion and changes only the named object, independently of camera navigation and guest IMU.',fields({
    command:jsonObject,
  },['command']),({command},transaction) => {
    if (!['connect','unplug','delete-link','remove','parameters','position3d','rotation3d'].includes(command.type)) {
      throw projectError('INVALID_ARGUMENTS','Supported edits are connect, unplug, delete-link, remove, parameters, position3d and rotation3d.');
    }
    return sceneChange(transaction,()=>api.assemblyEdit(command));
  },{mutates:true,capabilities:['assembly']});
  add('assembly_apply','Apply the graph through the existing runtime route validator. This reconfigures the device and requires loading firmware again.',
    fields(),(_args,transaction) => applyAssembly ? applyAssembly(transaction) : sceneChange(transaction,()=>api.assemblyApply(),{advancesEpoch:true}),
    {mutates:true,advancesEpoch:true,capabilities:['assembly']});

  if(firmware.inspect)add('firmware_status','Inspect a controller’s source root, source hash, selected project firmware, verified build freshness and compiler availability. This does not indicate what is running. Use run_read for the guest.',fields({controllerId:string(64)}),
    ({controllerId})=>firmware.inspect(firmwareTarget(controllerId)));
  add('firmware_build','Compile the C/C++ source scope for one controller with the connected ESP-IDF host. Returns the device and actual artifacts.',fields({controllerId:string(64)}),
    ({controllerId},transaction) => firmware.build(transaction,{controllerId:firmwareTarget(controllerId)}),{mutates:true,capabilities:['builder']});
  add('firmware_load','Load the most recent verified build, the active project firmware source, a retained import or a compatible catalog image. No execution occurs until start or step.',fields({
    source:option('build','project','import','catalog','remote'),firmwareId:string(),controllerId:string(64),
    remoteSource:fields({url:string(2048),manifestUrl:string(2048),sha256:{type:'string',pattern:'^[a-fA-F0-9]{64}$'},bootMode:option('rom','app-direct')}),
  },['source']),({source,firmwareId,remoteSource,controllerId},transaction) => {
    const id=firmwareTarget(controllerId);
    return sceneChange(transaction,() => firmware.load({source,firmwareId,remoteSource,controllerId:id},transaction.signal),{advancesEpoch:true,firmwareControllerId:id});
  },
    {mutates:true,advancesEpoch:true});
  add('run_start','Start or resume loaded firmware. Omit controllerId to run every project controller.',fields({controllerId:string(64)}),({controllerId},transaction) =>
    sceneChange(transaction,() => runtimes ? controllerId===undefined?runtimes.start():runtimes.startTarget(controllerId) : api.start()),{mutates:true});
  add('run_pause','Pause firmware and preserve device storage. Omit controllerId to pause all project controllers.',fields({controllerId:string(64)}),({controllerId},transaction) =>
    sceneChange(transaction,() => runtimes ? controllerId===undefined?runtimes.pause():runtimes.pauseTarget(controllerId) : api.pause()),{mutates:true});
  add('run_restart','Reload and restart the project controllers. Use paused=true with a fixed rtcEpochMs for controlled steps.',fields({
    paused:{type:'boolean'},rtcEpochMs:integer(0,8_640_000_000_000_000),controllerId:string(64),
  }),({paused=false,rtcEpochMs,controllerId},transaction) => sceneChange(transaction,
    () => runtimes ? controllerId===undefined?runtimes.restart({paused,rtcEpochMs}):runtimes.restartTarget(controllerId,{paused,rtcEpochMs}) : paused ? api.resetPaused({rtcEpochMs}) : api.reset(),
    {advancesEpoch:true,...(controllerId===undefined?{resetControllers:true}:{firmwareControllerId:controllerId})}),{mutates:true,advancesEpoch:true});
  add('run_step','Advance each loaded paused guest by a bounded cycle budget. Each controller reports its own clock.',fields({
    cycles:integer(1,MAX_STEP_CYCLES),
  },['cycles']),({cycles},transaction) => sceneChange(transaction,() => (runtimes ?? api).step({cycles,signal:transaction.signal})),{mutates:true});
  add('run_signals','Read timestamped telemetry for one controller. Filter by instanceId or signal id. Feedback, targets and estimates have separate signal ids and units. These are samples, not assertions.',fields({
    controllerId:string(64),instanceId:string(128),id:string(160),offset:integer(0,4096),limit:integer(1,100),
  }),async({controllerId='primary',instanceId,id,offset=0,limit=24})=>{
    const state=await targetRuntime(controllerId).observe();
    const values=telemetryValues(state,'en').filter(row=>(!instanceId||instanceId===row.instanceId)&&(!id||row.id===id));
    return {controllerId,productId:state.scene?.productId??null,status:state.status,total:values.length,offset,signals:values.slice(offset,offset+limit)};
  });
  add('run_read','Observe guest serial output, exact firmware, clock and signals. Omit controllerId to read the primary controller.',fields({controllerId:string(64)}),async ({controllerId}) => {
    const state=await targetRuntime(controllerId).observe();
    return {controllerId:controllerId??'primary',...summarizeRun(state),firmware:observedFirmware(state.firmware)};
  });
  if (runtimes) {
    add('run_controllers','Read all controller identities, firmware digests, separate clocks and logical link counters.',fields(),()=>runtimes.observe());
    add('run_radio_link','Connect or disconnect a configured logical ESP-NOW link to test loss of communication.',fields({id:string(64),enabled:{type:'boolean'}},['id','enabled']),
      (input,transaction)=>sceneChange(transaction,()=>runtimes.setLinkEnabled(input)),{mutates:true,capabilities:['multicontroller']});
  }
  add('serial_commands_read','Read the reusable serial buttons saved for a controller. To transmit explicitly use run_send_serial with the exact port, data and controllerId and check guest output.',fields({controllerId:string(64)}),
    ({controllerId='primary'})=>({controllerId,items:readSerialCommands(project().workspace,controller.getTarget(controllerId))}));
  add('serial_commands_set','Replace the serial buttons for one controller in this project. This does not send data or start firmware. Commands are included in project exports. Omit secrets. Each data field is one line up to 128 bytes, including any desired line ending.',fields({
    controllerId:string(64),items:{type:'array',maxItems:MAX_SERIAL_COMMANDS,items:fields({
      label:string(24),labelEn:string(24),port:option('uart0','uart1','usb'),data:string(128),
    },['label','port','data'])},
  },['items']),({controllerId='primary',items},tx)=>{
    const value=updateSerialCommands(project().workspace,controller.getTarget(controllerId),items);
    apply([{type:'set',field:'workspace',value}],tx);
    return commandOutcome('applied',{controllerId,count:items.length});
  },{mutates:true});
  add('run_send_serial','Send exact text to one running guest. Include a newline only if its firmware expects one. Check guest output to verify consumption.',fields({
    port:option('uart0','uart1','usb'),data:string(4096),controllerId:string(64),
  },['port','data']),({port,data,controllerId},transaction) => sceneChange(transaction,()=>targetRuntime(controllerId).input({type:'serial',port,data})),{mutates:true});
  add('run_input','Send a supported semantic control or environmental input to the guest. Inspect subsequent firmware output to verify consumption.',fields({
    event:jsonObject,controllerId:string(64),
  },['event']),({event,controllerId},transaction) => {
    if (!['button','matrix-key','encoder','touch','serial','accessory-button','accessory-connection',
      'accessory-angle','accessory-motion','accessory-environment','accessory-illuminance','power-environment'].includes(event.type)) {
      throw projectError('INVALID_ARGUMENTS','This input type has no registered project tool.');
    }
    return sceneChange(transaction,()=>targetRuntime(controllerId).input(event));
  },{mutates:true});
  add('run_raw_imu','Supply raw accelerometer values in g and gyro in degrees/s on a supported board.',fields({
    accelG:enabledSignal,gyroDps:enabledSignal,
  },['accelG','gyroDps']),(input,transaction) => sceneChange(transaction,()=>api.setRawImu(input)),
    {mutates:true,capabilities:['imu']});
  add('run_assert_serial','Verify a literal substring in the actual guest serial stream. Use fromNow=false for boot messages already in the current run, or true to require fresh serial after starting this check.',fields({
    includes:string(300),port:option(...GUEST_SERIAL_PORTS),timeoutMs:integer(1,120_000),fromNow:{type:'boolean'},controllerId:string(64),
  },['includes']),async ({includes,port,timeoutMs=15_000,fromNow=false,controllerId},transaction) => {
    try {
      const result = await targetRuntime(controllerId).waitFor({serialIncludes:includes,port,serialPorts:GUEST_SERIAL_PORTS,
        currentRunOnly:true,timeoutMs,fromNow,signal:transaction.signal});
      return commandOutcome('asserted',{
        controllerId:controllerId??'primary',includes,port:port??'any',fromNow,status:result.status, productId:result.scene?.productId ?? null,
        firmware:observedFirmware(result.firmware),
        time:result.stats?.time ?? null,
      });
    } catch (error) {
      if (transaction.signal.aborted) throw projectError('CANCELLED','The serial check was cancelled.');
      if (error.code==='WAIT_TIMEOUT') {
        throw projectError('WAIT_TIMEOUT',`The text did not appear in ${port ?? 'the guest serial stream'} within ${timeoutMs} ms${fromNow?' after this check started':''}.`);
      }
      if (error.code==='WAIT_INTERRUPTED') throw projectError('WAIT_INTERRUPTED',error.details?.reason==='RUN_CHANGED'
        ? 'The selected controller was reconfigured or reloaded. Run the serial check again for the new session.'
        : 'The simulator stopped before the serial check matched.');
      throw error;
    }
  });
  if (api.readNetwork && api.requestNetworkHttp) {
    add('network_ap_status','Read the selected guest controller’s SoftAP association, address and declared services.',fields({
      controllerId:string(64),
    }),async ({controllerId})=>{
      const state = await targetRuntime(controllerId).readNetwork();
      return {supported:state.softApSupported,browserSoftAp:state.browserSoftAp,
        autoProvision:state.autoProvision,interface:state.interfaces?.[1] ?? null,
        services:state.services.filter(service=>service.interface===1)};
    });
    add('network_ap_http','Send an origin-relative HTTP request to the selected simulated controller’s SoftAP. Inspect the actual firmware response.',fields({
      controllerId:string(64),guestPort:integer(1,65535),path:string(1024),
      method:option('GET','POST','PUT','PATCH','DELETE','HEAD'),
      contentType:string(120),body:{type:'string',maxLength:8192},timeoutMs:integer(100,30_000),
    },['path']),async ({controllerId,contentType,timeoutMs=15_000,...request},transaction)=>{
      const runtime = targetRuntime(controllerId);
      const state = await runtime.readNetwork();
      if (!state.browserSoftAp || !state.interfaces?.[1]?.leaseReady) {
        throw projectError('SOFTAP_NOT_READY','Wait for a browser-local SoftAP DHCP lease on this controller.');
      }
      const response = await transaction.commit(()=>runtime.requestNetworkHttp({
        interface:1,...request,...(contentType?{headers:{'Content-Type':contentType}}:{}),timeoutMs,signal:transaction.signal,
      }));
      return {status:response.status,contentType:response.headers?.['content-type'] ?? null,
        body:response.body.slice(0,8192),truncated:response.body.length>8192};
    },{mutates:true});
  }
  // Only translate known catalogue and configuration failures. Do not
  // forward native exceptions or arbitrary caller-supplied values to the agent.
  function courseProblem(error){
    if(error instanceof TypeError){
      if(['INVALID_GROUND_SCENARIO','INVALID_PLAYGROUND_SCENARIO'].includes(error.code))
        return projectError('INVALID_PLAYGROUND_SCENARIO','Use playground_course to look up a test, category or zone in this venue.');
      if(error.code==='INVALID_PLAYGROUND_SENSOR')
        return projectError(error.code,'Check the sensor, mount and sensor ID against the current playground.');
      if(error.code==='INVALID_PLAYGROUND')
        return projectError(error.code,'Check playground_presets for venue-specific parameters and condition sets. Use keepConditions only within the same venue. Specify one of conditionSet, keepConditions or explicit weather and lights.');
    }
    return error;
  }
  add('playground_presets','List land, air and water venues, controls and condition sets. conditionSets specifies the overrides and automatically toggles the sun at 100 lx.',fields(),()=>
    PLAYGROUND_IDS.map(id=>{
      const {name,features,defaults}=playgroundPreset(id);
      return {id,name,features,defaults,conditionSets:conditionSetNames(id)};
    }),{capabilities:['workbench']});
  add('playground_configure','Apply a playground, start, environment, sensors or scale. A new scenario sets the starting pose and baseline conditions. To keep this venue’s weather and lights use keepConditions. Alternatively use a conditionSet from playground_presets while paused, or explicit parameters and lights. Use none to clear.',fields({
    id:option('none',...PLAYGROUND_IDS),conditionSet:option(...conditionSetIds),keepConditions:{type:'boolean'},
    parameters:fields(Object.fromEntries(Object.entries(PLAYGROUND_FIELDS).map(([key,{min,max}])=>
      [key,{type:'number',minimum:min,maximum:max}]))),
    lights:{type:'array',maxItems:8,items:jsonObject},sensors:{type:'array',maxItems:12,items:jsonObject},
    vehicleScale:{type:'number',minimum:1,maximum:30},scenarioId:{type:['string','null'],maxLength:64},
  },['id']),configurePlayground,{mutates:true,capabilities:['workbench']});
  function configurePlayground(changes,transaction){
    const workspace=project().workspace;
    let config;
    try{config=plannedPlayground(workspace.playground,changes);}
    catch(error){throw courseProblem(error);}
    if(changes.conditionSet!==undefined||changes.keepConditions){
      const vehicle=playground().vehicleSample();
      if(timeline?.recording||vehicle.recording)throw projectError('TRIAL_IN_PROGRESS','Finish recording before changing conditions.');
      if(['running','loading','disposed'].includes(vehicle.phase))
        throw projectError('PLAYGROUND_PAUSE_REQUIRED','Pause the vehicle before changing conditions.');
    }
    apply([{type:'set',field:'workspace',value:{...workspace,playground:config}}],transaction);
    return commandOutcome('applied',{playground:config});
  }
  const lapDriver=()=>{
    const driver=playground().lap;
    if(!driver)throw projectError('LAP_UNAVAILABLE','The guided lap driver is unavailable.');
    return driver;
  };
  const timelineBusy=()=>{
    const current=timeline?.read?.();
    return current?.recording||current?.replaying;
  };
  const guidedRoute=option('road-series',...roadScenarioIds,'circle-lap','hairpin-turn');
  add('playground_lap_run','Drive Stackoma V6 once, only on request. Use road-series for one lap (跑一圈, all configured road tests with separate starts), hairpin for a mountain hairpin (发卡弯). Only explicit flat hairpin or circle practice uses hairpin-turn or circle-lap. Automatically loads both firmwares, guides by simulated pose and checks each stop. Wait for the receipt, never relaunch.',fields({scenarioId:guidedRoute},['scenarioId']),({scenarioId},tx)=>{
    const driver=lapDriver();
    if(timelineBusy())throw projectError('LAP_RECORDING','Finish the active timeline recording or wait for replay to end first.');
    // All setup effects share the outer transaction. Each advance is checked
    // here so a later user edit cannot silently become part of an AI command.
    return tx.commit(()=>driver.run({
      scenarioId,requestId:tx.requestId,signal:tx.signal,check:tx.assertCurrent,
      configure:config=>configurePlayground(config,tx),
      load:id=>sceneChange(tx,()=>firmware.load({source:'project',controllerId:id},tx.signal),
        {advancesEpoch:true,firmwareControllerId:id}),
      start:()=>sceneChange(tx,()=>runtimes.start()),
      pause:()=>sceneChange(tx,()=>runtimes.pause()),
    }));
  },{mutates:true,advancesEpoch:true,capabilities:['workbench','multicontroller']});
  add('playground_lap_status','Check readiness, progress or results without driving. Use road-series for all configured cases, an individual scenarioId for one, or omit it for the current drive. During any active drive check the actual scenarioId. Check each result and the confirmed stop before reporting a pass.',fields({scenarioId:guidedRoute}),({scenarioId})=>{
    const status=lapDriver().status(scenarioId);
    if(!status.available)return status;
    if(!status.active&&timelineBusy()){status.canStart=false;status.block='timeline-recording';}
    const images=project().controllers.targets.map(({id})=>{
      const info=firmware.describe(firmwareTarget(id));
      const selected=info.selection?.type??null;
      return {controllerId:id,selected,prebuilt:selected==='import'&&info.localFirmware===true};
    });
    if(status.canStart&&status.stage==='idle'){
      status.nextStep=[...lapEvidence(status,zh=>zh),...lapEvidence(status,(_,en)=>en)].join(' ');
    }
    return {...status,firmware:{images,loadOnStart:true,requiresCompilation:images.every(item=>item.prebuilt)?false:null,
      verification:'The lap command checks the running firmware protocol and measures actual feedback.'}};
  },{capabilities:['workbench']});
  add('playground_lap_stop','Interrupt the current guided drive, including the remaining road tests, and request a confirmed stop. Manual driving is separate. Use scope="lap". Omit runRequestId unless targeting a specific request.',fields({scope:option('lap'),runRequestId:string(128)},['scope']),
    ({runRequestId},tx)=>tx.commit(()=>lapDriver().stop(runRequestId)),{mutates:true,capabilities:['workbench']});
  add('playground_reset_start','Return a paused or ready vehicle to the selected start, preserving environment, firmware, charge and guest time. Finish an active manual recording with playground_trial_finish or stop a guided lap with playground_lap_stop first. Pause running firmware with run_pause before resetting.',fields(),
    (_,transaction)=>transaction.commit(()=>playground().resetStart(transaction.assertCurrent)),{mutates:true,capabilities:['workbench']});
  add('playground_trial_start','Measure the simulated vehicle in native device metres, using simulated seconds. On ground use horizontalDisplacementM (default) to exclude suspension travel. Other courses default to distanceM (3D path). forwardDisplacementM measures signed travel along the initial heading. Bounds are inclusive. Omit bounds to record without grading. Optional durationS finishes on the first sample at or after that simulated time. Does not run or pause firmware.',fields({
    metric:option(...Object.keys(TRIAL_METRICS)),min:{type:'number'},max:{type:'number'},durationS:{type:'number',minimum:0.05,maximum:86400},
  }),(rule,transaction)=>transaction.commit(()=>playground().startTrial(rule,transaction.assertCurrent)),{mutates:true,capabilities:['workbench']});
  add('playground_trial_finish','Finish the active measurement. Finishing a timed trial early marks it interrupted. A pass requires valid timed samples and at least one requested bound. Project firmware continues unchanged.',fields(),
    (_,transaction)=>transaction.commit(()=>playground().finishTrial()),{mutates:true,capabilities:['workbench']});
  add('playground_trial_read','Read the current vehicle sample and recent trial summaries. Supply an id to read a retained trace in pages. Distances are native device metres. Multiply by vehicleScale for course distances.',fields({
    id:integer(1,Number.MAX_SAFE_INTEGER),offset:integer(0,2048),limit:integer(1,100),
  }),args=>playground().readTrial(args),{capabilities:['workbench']});
  add('playground_status','Read course, physics, cameras and environment. Use scope selection alone for a compact start, conditions, observer preview (presentation.selection) and measurement.readings (device speed and scaled course coordinates). Otherwise limit bounds moving targets.',fields({
    scope:option('selection','full'),positionM:vector(3,-5000,5000),targetId:string(64),limit:integer(1,24),
  }),({scope,positionM,targetId,limit})=>{
    if(scope==='selection'){
      if(positionM!==undefined||targetId!==undefined||limit!==undefined)
        throw projectError('INVALID_ARGUMENTS','Use scope selection alone. Omit scope for moving targets or position samples.');
      return playground().observe(undefined,{selectionOnly:true});
    }
    const state=playground().observe(positionM);
    const compact=value=>{
      if (!value?.movingTargets) return value;
      const targets=value.movingTargets;
      const selected=targetId?targets.filter(item=>item.id===targetId):targets.slice(0,limit??6);
      return {...value,movingTargets:selected,movingTargetCount:targets.length,omittedMovingTargets:targets.length-selected.length};
    };
    return {...state,course:compact(state.course),physics:state.physics.map(compact)};
  },{capabilities:['workbench']});
  add('playground_course','Inspect land, air or water test areas. Search by name or zoneId without changing the project, paginate, read a scenario with a bounded object-ID sample and total count, or use objectId to inspect one actual contact proxy and its sampled pose. Omitted playgroundId uses the active course.',fields({
    playgroundId:option(...PLAYGROUND_IDS),scenarioId:string(64),zoneId:string(64),objectId:string(128),category:string(64),query:searchText,offset:integer(0,2000),limit:integer(1,12),
  }),args=>{
    try{return playground().inspectCourse({...args,limit:args.limit??6});}
    catch(error){throw courseProblem(error);}
  },{capabilities:['workbench']});
  add('playground_view','Use scenarioId to preview with the observer only. Use chase to follow ground vehicle position and heading, or follow for position only. This keeps the actual start, conditions and vehicle unchanged. Choose mode course to see the applied route and observer-only gate labels, vehicle to locate, follow to track, or overview for the entire venue at map scale. Alternatively select a test area or supply both eyeM and targetM. observerFovDeg sets the observer field of view in degrees (15 to 110), without changing sensor cameras. observerClarity toggles a clear underwater observer presentation without changing water visibility or mounted sensor images; it can be used alone.',fields({
    mode:option('vehicle','follow','chase','overview','course'),scenarioId:string(64),zoneId:string(64),eyeM:vector(3,-5000,5000),targetM:vector(3,-5000,5000),
    observerFovDeg:{type:'number',minimum:15,maximum:110},observerClarity:{type:'boolean'},
  }),async args=>{
    try{return await playground().viewCourse(args);}
    catch(error){throw courseProblem(error);}
  },{capabilities:['workbench']});
  if(captureDevice){
    add('workbench_capture','Screenshot only the visible 3D device or model view, including the assembly. No playground or running firmware required. For firmware pixels use run_capture. For a scene use playground_capture.',fields(),
      ()=>captureDevice(),{capabilities:['workbench']});
    add('run_capture','Screenshot the actual firmware display of one controller. Requires a real guest frame. dominantColors are sampled before compression. Use run_read to check frame availability. A photo of the 3D assembly is a separate workbench_capture.',fields({controllerId:string(64)}),
      ({controllerId='primary'},transaction)=>captureDevice({runtime:targetRuntime(controllerId),controllerId,signal:transaction.signal}),{capabilities:['workbench']});
  }
  add('playground_capture','For a lap photo or current test area use cameraId="course" directly. Use overview only for the entire venue at map scale. Omit cameraId to use the visible scene view, otherwise overview. free/overview/course are observers, which may use clear underwater presentation. Vehicle and mounted cameras retain physical visibility. After playground_view, free captures that view. For the device use workbench_capture or run_capture.',fields({
    cameraId:string(64),
  }),({cameraId})=>captureScene(playground(),cameraId),{capabilities:['workbench']});
  add('playground_camera_input','Supply one rendered playground picture to a supported guest camera board.',fields({
    controllerId:string(64),cameraId:string(64),
  }),(args,transaction)=>transaction.commit(()=>playground().injectCamera(args)),{mutates:true,capabilities:['workbench']});
  add('playground_lidar_scan','Read actual geometric returns from a configured playground LiDAR, with a bounded sample of world-space points.',fields({
    sensorId:string(64),limit:integer(1,256),
  },['sensorId']),({sensorId,limit=96})=>{
    const {pointsM,rangesM,objectIds,...sample}=playground().scanLidar(sensorId);
    const hits=[];
    for(let i=0;i<rangesM.length;i++) {
      if(rangesM[i]!==null)hits.push({beam:i,distanceM:rangesM[i],positionM:pointsM[i],objectId:objectIds[i]});
    }
    return {...sample,hitCount:hits.length,beamCount:rangesM.length,
      nearestM:hits.length?Math.min(...hits.map(hit=>hit.distanceM)):null,
      returns:hits.filter((_hit,index)=>index%Math.max(1,Math.ceil(hits.length/limit))===0).slice(0,limit)};
  },{capabilities:['workbench']});

  add('accessory_test_targets','List a controller’s connected accessories, bus drives and actuators with testable metrics and stimuli.',fields({controllerId:string(64)}),async({controllerId})=>{
    const id=controllerId??inspectedController().id,guest=targetRuntime(id);
    const targets=accessoryTestTargets(await guest.observe(),await guest.capabilities());
    return targets.map(target=>({...target,controllerId:id,stimuli:accessoryTestStimuli(target)}));
  });
  add('accessory_test','Test a connected accessory with a measured output range or fresh guest UART after an optional stimulus. Use accessory_test_targets first.',fields({
    controllerId:string(64),targetId:string(),mode:option('range','serial','buffer'),metric:string(80),
    min:{type:'number'},max:{type:'number'},channel:integer(0,15),
    port:option('uart0','uart1','usb'),serialIncludes:string(256),timeoutMs:integer(100,120_000),
    stimulus:jsonObject,
  },['targetId','mode']),async({targetId,controllerId,...request},tx)=>{
    try {
      const id=controllerId??inspectedController().id;
      const receipt=await tx.commit(()=>runAccessoryTest({api:targetRuntime(id),project:accessoryTestProject(controller,id),
        targetId,request,signal:tx.signal,assertContext:tx.assertCurrent}));
      return commandOutcome(receipt.outcome==='passed' ? 'asserted' : 'executed',receipt);
    } catch (error) {
      if (typeof error.code==='string' && /^[A-Z_]+$/.test(error.code)) throw projectError(error.code,error.message);
      throw error;
    }
  },{mutates:true});
  add('actuator_presets','Find generic simulated servos or geared motors by Chinese or English name. Parameters are estimates. Use system_example or actuator_create, never assembly_add.',fields({query:searchText}),
    ({query=''})=>actuatorQuery(listActuatorPresets({locale:'en'}))(query));
  add('actuator_create','Create an editable actuator specification from a preset, without applying it. Use its output in a valid system draft. For a brushed DC motor provide a distinct reverseChannel. For a position servo use the limits of its chosen revolute joint.',fields({
    presetId:string(80),id:string(64),jointId:string(64),pwmInstanceId:string(64),channel:integer(0,15),
    reverseChannel:integer(0,15),direction:{type:'integer',enum:[-1,1]},limitsRad:vector(2,-Math.PI,Math.PI),
  },['presetId','id','jointId','pwmInstanceId','channel']),({presetId,...options})=>{
    try { return instantiateActuatorPreset(presetId,options); }
    catch (error) { throw projectError('INVALID_ACTUATOR',error.message); }
  });
  add('model_context','Read selected controller catalog dimensions and explicit assembly bindings. Measured anchors are available only for the displayed primary host and are never relabelled as another controller. List project models with exact colorParts names and nodeIds. While download is present you can edit colors and opacity, but defer mesh inspection, capture and export. If nextOffset is set use model_mesh_inspect for more.',fields({controllerId:string(64)}),({controllerId})=>{
    const value=project(),selected=inspectedController(controllerId),product=catalog.products.find(product=>product.id===selected.productId);
    let remainingNodes=50;
    const host=compactModelPresentation(getModelPresentation()),matches=selected.id==='primary'&&host?.productId===selected.productId;
    const size=product?.dimensions;
    const selectedCatalogDimensionsMm=size?.unit==='mm'&&[size.width,size.height,size.depth].every(Number.isFinite)?[size.width,size.height,size.depth]:null;
    return {productId:selected.productId,controllerId:selected.id,selectedController:selected,selectedCatalogDimensionsMm,
      geometry:{shapes:MODEL_SHAPES,dimensions:PART_GEOMETRY_HELP,roundCase:{tool:'model_case_create',units:'mm',canAttach:matches&&selected.productId===ROUND_DEVICE},extrusion:{tool:'model_extrude',units:'mm',profiles:['rectangle','capsule','ellipse','polygon'],modes:['solid','frame','tray'],cut:'through plate or tray floor',singlePartStl:'model_part_stl'},partFrame:'parent-local',cylinderAxis:'Y',booleanSubtract:false,printMeshExport:false},
      presentation:matches?host:null,presentationControllerId:'primary',
      ...(!matches?{displayedHostPresentation:host,presentationUnavailableReason:'SELECTED_CONTROLLER_IS_NOT_DISPLAYED_HOST'}:{}),
      bindings:projectModelProductBindings(value).filter(binding=>binding.controllerId===selected.id),models:(value.models||[]).map(model=>{
      const {id,name,productId,anchor,jointId}=model;
      if(model.kind!=='imported-mesh'){
        const sketches=model.parts.filter(p=>p.shape==='extrusion').map(p=>({partId:p.id,name:p.name,mode:p.profile.mode}));
        return {id,name,productId,anchor,jointId:jointId??null,...(sketches.length?{sketches}:{})};
      }
      const page=model.nodes.slice(0,remainingNodes);
      remainingNodes-=page.length;
      const download=meshTools?.download?.(id);
      return {id,name,kind:model.kind,...(download?{download}:{}),nodes:model.nodes.length,assemblyId:model.assemblyId,...(model.color?{color:model.color}:{}),
        ...(model.opacity===undefined?{}:{opacity:model.opacity}),
        colorParts:meshParts(model,page),nextOffset:page.length<model.nodes.length?page.length:null};
    })};
  });
  add('model_case_create','Create a NEW round housing and lanyard eye as editable parts. Use productId=m5stack-stopwatch only for a StopWatch host (fixed 52 × 15.6 mm with button and socket gaps). Omit productId for a detached case, default body 52 × 15.6 mm. Dimensions are mm including radial clearanceMm, wallMm, boreMm. Visual design only, no solid union or print verification.',fields({
    id:string(64),name:string(100),productId:option(ROUND_DEVICE),...caseFields(),
    color:{type:'string',pattern:'^#[0-9a-fA-F]{6}$'},
  },['id']),(input,tx)=>{
    const current=project();
    if(current.models?.some(m=>m.id===input.id))throw projectError('MODEL_ID_IN_USE','Choose a new assembly ID. No existing part was changed.');
    if(input.productId&&current.scene?.productId!==input.productId)throw projectError('INVALID_MODEL','The active host must be a StopWatch to use this fit.');
    let saved;
    try{
      const model=roundCase(input,{independentPositionM,en:!globalThis.document?.documentElement?.lang?.startsWith('zh')});
      saved=upsertParametricModel(current,model);
    }catch(error){throw projectError('INVALID_MODEL',error.message);}
    apply([{type:'set',field:'models',value:saved.models}],tx);
    openPanel('models');
    fitModelAssembly?.();
    return commandOutcome('applied',{created:true,model:saved.model,render:compactModelPresentation(getModelPresentation())});
  },{mutates:true});
  add('model_save','Create or replace a parametric mechanical assembly. Omit productId for an independent model in the assembly frame, or use the displayed product and an anchor for an attached part. Parts can name parentId within the model and use color #RRGGBB with optional opacity 0..1 or #RRGGBBAA. Dimensions/positions use metres, rotation uses xyzw quaternions; a body mount follows real physics, while unbound geometry has no collision until a body is explicitly created. '+PART_GEOMETRY_HELP,fields({
    id:string(64),name:string(100),productId:string(128),anchor:option('top','origin'),
    jointId:string(64),positionM:vector(3,-1,1),rotation:vector(4,-1,1),scale:vector(3,.001,1000),mount:fields({bodyId:string(64)},['bodyId']),
    parts:{type:'array',items:modelPart,minItems:1,maxItems:24},
  },['id','name','parts']),(model,tx)=>{
    const current=project();
    const exists=current.models?.some(entry=>entry.id===model.id)===true;
    if(tx.newAssembly&&exists)
      throw projectError('MODEL_ID_IN_USE','Nothing was overwritten. Use a new unique model ID to create an assembly. For a new part in an existing assembly use model_part_set with a new part ID.');
    if(exists&&tx.presentedPart&&!tx.presentedPart(model.id))
      throw projectError('MODEL_READ_REQUIRED','Nothing was overwritten. For an addition choose a new ID. Before replacing an existing assembly, read the entire model with model_part_read using just modelId in a previous turn. For a color change edit only the target part.');
    // For a new, unpositioned primitive, give the agent the same visible
    // starting point as the editor. Never change an explicit pose or binding.
    const [part]=model.parts;
    if(tx.newAssembly&&model.parts.length===1&&!model.productId&&!model.mount&&!model.jointId&&
        !model.anchor&&!model.positionM&&!model.rotation&&!model.scale&&!part.positionM&&!part.rotation&&!part.parentId){
      const position=independentPositionM?.(part.sizeM);
      if(position)model.positionM=position;
    }
    let saved;
    try { saved=upsertParametricModel(current,model); }
    catch (error) { throw projectError('INVALID_MODEL',error.message); }
    apply([{type:'set',field:'models',value:saved.models}],tx);
    openPanel('models');
    return commandOutcome('applied',{created:!exists,model:saved.model,render:compactModelPresentation(getModelPresentation())});
  },{mutates:true});
  if (meshTools) {
    add('model_mesh_inspect','Inspect GLB parts and transforms. effectiveColor and effectiveOpacity use the part override then the assembly setting. Null means original materials.',fields({
      id:string(64),nodeId:string(64),offset:integer(0,512),limit:integer(1,50),
    },['id']),(input,tx)=>meshTools.inspect(input,tx));
    add('model_mesh_color','Change imported parts in ONE atomic edit. Pass model id, exact nodeIds from colorParts and color #RRGGBB and/or opacity 0..1. Accepts #RRGGBBAA instead of separate opacity. Omit to preserve, null to inherit. Returns saved parts.',fields({
      id:string(64),nodeIds:{type:'array',items:string(64),minItems:1,maxItems:50,uniqueItems:true},color:meshColor,opacity:meshOpacity,
    },['id','nodeIds']),async (input,tx)=>{
      await meshTools.edit(input,tx);
      const model=project().models.find(entry=>entry.id===input.id);
      const ids=new Set(input.nodeIds);
      const parts=meshParts(model,model.nodes.filter(node=>ids.has(node.id))).map(part=>({
        ...part,color:part.color??null,effectiveColor:part.color??model.color??null,
        ...(input.opacity!==undefined||part.opacity!==undefined||model.opacity!==undefined?
          {opacity:part.opacity??null,effectiveOpacity:part.opacity??model.opacity??null}:{}),
      }));
      openPanel?.('models');
      return commandOutcome('applied',{id:input.id,parts,
        ...(input.color===undefined?{opacityOnly:true}:{})});
    },{mutates:true});
    add('model_mesh_edit','Prefer model_mesh_color for specific parts. Set assembly color #RRGGBB and/or opacity 0..1, or #RRGGBBAA. Null clears that setting. Pass id and a mesh nodeId for one part, omit nodeId for the assembly default. Part overrides take precedence. Use local metres/radians. Rename, reparent, mount or hide (visible=false) without changing source bytes or physics.',fields({
      id:string(64),nodeId:string(64),color:meshColor,opacity:meshOpacity,pose:meshPose,mount:{...fields({bodyId:string(64)},['bodyId']),type:['object','null']},
      name:{type:['string','null'],minLength:1,maxLength:160},visible:{type:'boolean'},parentId:{type:['string','null'],minLength:1,maxLength:64},
    },['id']),async (input,tx)=>{
      const result=await meshTools.edit(input,tx);
      const part=input.nodeId?result.placements.find(entry=>entry.nodeId===input.nodeId):result;
      const {color,opacity}=part??{};
      return commandOutcome('applied',{id:result.id,nodeId:input.nodeId??null,edited:true,
        ...(input.color!==undefined?{color:color??null,effectiveColor:color??result.color??null}:{}),
        ...(input.opacity!==undefined||opacity!==undefined?{opacity:opacity??null,effectiveOpacity:opacity??result.opacity??null}:{})});
    },{mutates:true});
  }
  add('model_remove','Remove a parametric model or imported mesh from the project by ID.',fields({id:string(64)},['id']),async ({id},tx)=>{
    const models=project().models ?? [];
    const model=models.find(model=>model.id===id);
    if (!model) notFound('This project has no model with that ID.');
    if(tx.newAssembly&&!tx.createdHere?.(id))throw projectError('MODEL_ID_IN_USE','A new assembly task cannot remove an existing model.');
    if (model.kind==='imported-mesh' && meshTools) await meshTools.remove(id,tx);
    else apply([{type:'set',field:'models',value:models.filter(model=>model.id!==id)}],tx);
    return commandOutcome('applied',{id});
  },{mutates:true});
  add('sticker_surfaces','List a small page of real shell surfaces for stickers, including a suggested placement when one can be verified. Use suggested part/face/u/v or specify a different placement when requested.',fields({
    query:{type:'string',maxLength:120},limit:integer(1,12),offset:integer(0,512),
  }),({query='',limit=4,offset=0})=>{
    const sticker=getStickerService();
    if (!sticker) throw projectError('VIEW_UNAVAILABLE','Open the 3D workbench first.');
    return sticker.listStickerSurfaces({query,limit,offset});
  },{capabilities:['workbench']});
  add('sticker_place_svg','Design and apply a static SVG sticker to a listed shell surface. Use only inline shapes, paths and text without external links. Face is local to the named part; u, v from 0 to 1. A rendered:true receipt means the SVG is saved as a project asset and drawn on the shell. Use sticker_status for verification.',fields({
    svg:{type:'string',minLength:10,maxLength:65536},name:string(120),part:string(240),face:option('+x','-x','+y','-y','+z','-z'),
    u:{type:'number',minimum:0,maximum:1},v:{type:'number',minimum:0,maximum:1},
    size:{type:'number',minimum:.02,maximum:1},rotation:{type:'number',minimum:-180,maximum:180},
  },['svg','name','part','face']),async(args,tx)=>{
    const sticker=getStickerService();
    if (!sticker) throw projectError('VIEW_UNAVAILABLE','Open the 3D workbench first.');
    openPanel('device');
    try { return commandOutcome('applied',await sticker.placeSvgSticker(args,tx)); }
    catch (error) {
      if (typeof error.code==='string' && /^[A-Z_]+$/.test(error.code)) throw projectError(error.code,error.message);
      throw error;
    }
  },{mutates:true,capabilities:['workbench']});
  add('sticker_status','List this product’s project SVG stickers with their real placement and rendering state.',fields(),()=>{
    const sticker=getStickerService();
    if (!sticker) throw projectError('VIEW_UNAVAILABLE','Open the 3D workbench first.');
    return sticker.state();
  },{capabilities:['workbench']});
  add('sticker_remove','Remove one project SVG sticker by its exact ID.',fields({id:string(80)},['id']),({id},tx)=>{
    const sticker=getStickerService();
    if (!sticker) throw projectError('VIEW_UNAVAILABLE','Open the 3D workbench first.');
    return commandOutcome('applied',sticker.removeSticker(id,tx));
  },{mutates:true,capabilities:['workbench']});
  add('system_mount_targets','List controller, accessory and body IDs, and the project’s applied mounts.',fields({controllerId:string(64)}),({controllerId})=>{
    const value=controller.getTarget?.(controllerId ?? system.targetId?.()) ?? project();
    return {
      controller:value.scene?.productId ?? null,
      accessories:(value.scene?.accessories ?? []).map(({id,catalogId})=>({id,catalogId})),
      systemDevices:(value.system?.electronics?.devices ?? []).map(({instanceId,kind})=>({instanceId,kind})),
      bodies:(value.system?.plant?.bodies ?? []).map(({id,kind})=>({id,kind})),
      mounts:value.system?.plant?.mounts ?? [],
    };
  });
  add('system_mount_set','Replace all mechanical mounts and apply the result. Project base preserves the applied bodies, joints and electronics. Use example base only to apply the selected controller’s example bench. Mount poses are body-local in meters and xyzw rotation. Applies the system and requires loading firmware again.',fields({
    base:option('project','example'),mounts:{type:'array',maxItems:24,items:modelMount},controllerId:string(64),
  },['mounts']),(input,transaction) => system.setMounts(input,transaction),{mutates:true,advancesEpoch:true});
  add('system_example','Create an editable PCA9685 + AS5600 example for the target controller. Pass an actuatorPreset from actuator_presets for a single servo arm or wheel. Does not modify the project.',fields({
    mechanics:{type:'boolean'}, controllerId:string(64), actuatorPreset:string(64),
  }),({mechanics=true,controllerId,actuatorPreset}) => system.example(mechanics,controllerId,actuatorPreset));
  if (system?.controlExample) {
    add('system_control_example','Preview ESP-IDF main.c and serial buttons for the applied single PCA9685 actuator. Read the actual pin, channel, direction and AS5600 mapping.',fields({
      controllerId:string(64),
    }),({controllerId})=>system.controlExample(controllerId));
    add('system_control_install','Initialize the untouched single-controller blank project with the control example and UART buttons. Preview with system_control_example first. Does not build or run.',fields({
      controllerId:string(64),
    },['controllerId']),({controllerId},tx)=>system.controlExample(controllerId,tx),{mutates:true});
  }
  add('system_validate','Check controller routing, electronics, geometry, joints and sensor bindings in a versioned system spec.',fields({
    spec:jsonObject,controllerId:string(64),
  },['spec']),({spec,controllerId}) => system.validate(spec,controllerId));
  add('system_apply','Apply a validated system including electronics and optional physics. Stops the previous device execution.',fields({
    spec:{type:['object','null'],maxProperties:16},controllerId:string(64),
  },['spec']),({spec,controllerId},transaction) => system.apply(spec,transaction,controllerId),{mutates:true,advancesEpoch:true});
  add('system_trace','Trace a saved peripheral from controller bus and address to drive channels, joints, bodies, mounts, model part selections and supply rails. Optionally select a linked jointId. Set focus=true to inspect it in the workbench. Use system_observe to verify runtime readings.',fields({
    controllerId:string(64),instanceId:string(64),jointId:string(64),focus:{type:'boolean'},
  },['instanceId']),async ({controllerId,instanceId,jointId,focus=false})=>{
    const id=controllerId??inspectedController().id,target=controller.getTarget?.(id)??project();
    const trace=tracePeripheral(target.system,instanceId);
    if(!trace)throw projectError('UNKNOWN_PERIPHERAL','No matching peripheral on this controller.');
    if(jointId&&!trace.links.some(link=>link.jointId===jointId))throw projectError('UNKNOWN_JOINT','That joint does not belong to this peripheral.');
    const value=project();
    const index=mechanicalPartsByBody(value,id,{bindings:projectModelProductBindings(value)});
    const bodies=new Set([...trace.links.map(link=>link.childId),...trace.mounts.map(m=>m.bodyId)]);
    const modelParts=Object.fromEntries([...index].filter(([bodyId])=>bodies.has(bodyId)));
    const focused=focus&&!!await inspectObject?.({controllerId:id,instanceId,...(jointId?{jointId}:{})});
    return {controllerId:id,source:'applied-configuration',...trace,modelParts,focused};
  });
  add('system_observe','Read controller state. Supply instanceId for one peripheral’s voltage and output state, or jointId for one joint’s motion and external load.',fields({
    controllerId:string(64),instanceId:string(64),jointId:string(64),
  }),async ({controllerId,instanceId,jointId})=>{
    if (instanceId && jointId) throw projectError('INVALID_ARGUMENTS','Select one peripheral or joint per reading.');
    const result=await systemRuntime(controllerId).readProductSystem();
    if (instanceId) return summarizeDevice(result,instanceId);
    if (jointId) return summarizeJoint(result,jointId);
    return summarizeSystem(result);
  },{capabilities:['system']});
  const torqueNm={type:'number',minimum:-MAX_EXTERNAL_JOINT_TORQUE_NM,maximum:MAX_EXTERNAL_JOINT_TORQUE_NM};
  add('system_environment','Switch global power, battery packs or regulated rails. Use jointLoad to update and read back one joint’s external load, with 0 clearing it. externalJointTorqueNm replaces the complete load map.',fields({
    powerEnabled:{type:'boolean'},controllerId:string(64),externalJointTorqueNm:{type:'object',additionalProperties:torqueNm,maxProperties:32},
    jointLoad:fields({jointId:string(64),torqueNm},['jointId','torqueNm']),
    packEnabled:{type:'object',additionalProperties:{type:'boolean'},maxProperties:8},
    railEnabled:{type:'object',additionalProperties:{type:'boolean'},maxProperties:32},
  }), ({controllerId,...patch},transaction) => sceneChange(transaction,async()=>{
    const result=await systemRuntime(controllerId).setProductEnvironment(patch);
    return patch.jointLoad && Object.keys(patch).length===1 ? summarizeJoint(result,patch.jointLoad.jointId) : result;
  }),{mutates:true,capabilities:['plant']});
  add('system_device_fault','Change a routed peripheral connection, voltage or output enable. VCC uses logicVoltageV. V+ uses servoVoltageV for a PCA9685 or supplyVoltageV for a Roller485 Lite. Read the device kind first if unknown. Use brief=true for a compact reading after the change.',fields({
    instanceId:string(),controllerId:string(64),brief:{type:'boolean'},patch:fields({connected:{type:'boolean'},logicVoltageV:{type:'number'},servoVoltageV:{type:'number'},supplyVoltageV:{type:'number'},outputEnabled:{type:'boolean'}}),
  },['instanceId','patch']), ({controllerId,brief=false,...input},transaction) => sceneChange(transaction,async ()=>{
    const result=await systemRuntime(controllerId).setProductDeviceState(input);
    return brief ? summarizeDevice(result,input.instanceId) : result;
  }),
    {mutates:true,capabilities:['system']});
  if(timeline){
    add('timeline_record','Start recording from the loaded firmware paused at a fixed RTC epoch.',fields(),
      (_,tx)=>sceneChange(tx,()=>timeline.start(tx.context),{advancesEpoch:true}),{mutates:true,advancesEpoch:true});
    add('timeline_stop','Stop recording controlled inputs and steps.',fields(),
      (_,tx)=>tx.commit(()=>timeline.stop()),{mutates:true});
    add('timeline_replay','Re-execute recorded input and steps from initial state with matching firmware and clean storage.',fields(),
      (_,tx)=>sceneChange(tx,()=>timeline.replay(tx.context,tx.signal),{advancesEpoch:true}),{mutates:true,advancesEpoch:true});
  }
  add('timeline_events','Read recent timestamped measurements, device transitions and input events.',fields({
    limit:integer(1,100),
  }),({limit=30}) => timeline.read(limit));
  add('workbench_open_panel','Open a workbench panel without changing guest execution.',fields({
    panel:option('device','scene','models','code','connections','serial','sensors','properties','environment','timeline','build-output','tests','mechanics','network','course-trials','motion'),
  },['panel']),({panel}) => commandOutcome('applied',{panel,opened:openPanel(panel)}),{capabilities:['workbench']});
  if (setWorkbenchSpace) add('workbench_space','Select the programming, assembly or simulation workspace. This does not switch 2D/3D. For display mode use workbench_device_view.',fields({
    space:option('program','build','simulate'),
  },['space']),async({space})=>commandOutcome('applied',await setWorkbenchSpace(space)),{capabilities:['workbench']});
  if (viewDevice) add('workbench_device_view','Change the live device to 3D model (mode="3d") or 2D firmware screen (mode="2d"). Returns the verified visible mode. Optional front resets the camera.',fields({
    mode:option('2d','3d'),front:{type:'boolean'},
  }),async options=>commandOutcome('applied',await viewDevice(options)),{capabilities:['workbench']});
  return () => { for (const dispose of tools) dispose(); };
}
