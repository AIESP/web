import {primitiveSizeMm,allowedParents} from './part-placement.js';
import {validateParametricModel} from './parametric-model.js';
import {openSketchEditor} from './sketch-editor.js';
import {profileSummary} from './sketch-profile.js';
import {createCaseBuilder} from './case-builder.js';
import {createPartInspector,shapeChoices} from './part-inspector.js';
import {createPositionGuide} from './position-guide.js';
import {kitMountOptions,mountKitController,prepareKitRestore} from './kit-mounts.js';
import {prepareImportedMesh} from './imported-mesh.js';
import {bodyPeripheralLinks,peripheralRoute} from '../system/peripheral-context.js';
import {identityMeshPose} from './imported-mesh-schema.js';
import {describeMechanicalModels,describeMechanicalRemoval,findMechanicalSelection,flattenMechanicalParts,mechanicalSelectionKey,mechanicalSystems} from './mechanical-models.js';
import {confirmObjectAction,mountObjectActions,renameObject} from '../object-actions.js';
import {mechanicalAxisChoice,mechanicalDisplayName,mechanicalPoseFrame,mechanicalSearchMatch,measureMechanicalSelection} from './mechanical-model-ui.js';

const styleDocuments=new WeakSet();
let panelSequence=0;
function installStyle(document) {
  if (styleDocuments.has(document)) return;
  for(const href of ['./imported-mesh-panel.css','./sketch-editor.css']){
    const style=document.createElement('link');style.rel='stylesheet';
    style.href=new URL(href,import.meta.url).href;document.head.append(style);
  }
  styleDocuments.add(document);
}

/** One mechanical-parts sidebar; the complete assembly is rendered in the independent Models workspace. */
export function mountImportedMeshPanel({container,controller,store,modelDownload,layer,models,showPreview,onViewChange,onError=()=>{},
  importMesh,inspectPeripheral,controllerLabel,getBindings=()=>[],applySystem,locale='zh-CN'}) {
  const document=container.ownerDocument,en=/^en\b/i.test(locale),tr=(zh,english)=>en?english:zh;
  const el=(tag,text='',className='')=>{const node=document.createElement(tag);node.textContent=text;node.className=className;return node;};
  const button=(zh,english)=>{const node=el('button',tr(zh,english),'v3-button');node.type='button';return node;};
  function field(label,control) {const labelNode=el('label','','v3-mesh-field');control.setAttribute('aria-label',label);labelNode.append(el('span',label),control);return labelNode;}
  const number=(step='any')=>{const input=el('input');input.type='number';input.step=step;return input;};
  function vector(label,step='any') {
    const group=el('fieldset','','v3-mesh-vector');group.append(el('legend',label));
    const inputs=['X','Y','Z'].map(axis=>{const input=number(step);input.required=true;group.append(field(axis,input));return input;});
    // Imported poses and 3D drags need not land on the keyboard nudge grid.
    // Accept their precision so untouched axes cannot block an unrelated edit.
    return {group,inputs,read:()=>inputs.map(input=>input.valueAsNumber),set:values=>inputs.forEach((input,i)=>{
      input.step=step;
      input.value=String(Math.round(values[i]*1e6)/1e6);
      if(input.validity.stepMismatch)input.step='any';
    })};
  }
  function options(select,entries,value=select.value) {
    const signature=JSON.stringify(entries);
    if (signature!==select.dataset.options) {select.replaceChildren(...entries.map(([id,label])=>{const option=el('option',label);option.value=id;return option;}));select.dataset.options=signature;}
    select.value=entries.some(([id])=>id===value)?value:(entries[0]?.[0] ?? '');
  }
  installStyle(document);
  const section=el('section','','v3-model-info v3-mesh-panel');section.dataset.importedMeshes='';section.dataset.mechanicalModels='';
  const views=el('div','','v3-mesh-views');views.setAttribute('role','tablist');views.setAttribute('aria-label',tr('模型内容','Model content'));
  const partsTab=button('部件','Parts'),editTab=button('编辑','Edit');partsTab.setAttribute('role','tab');editTab.setAttribute('role','tab');views.append(partsTab,editTab);
  const partsView=el('div','','v3-mesh-parts-view'),editView=el('div','','v3-mesh-edit-view');
  partsView.setAttribute('role','tabpanel');editView.setAttribute('role','tabpanel');
  const panelId='mechanical-parts-'+(++panelSequence);
  partsTab.id=panelId+'-parts-tab';editTab.id=panelId+'-edit-tab';partsView.id=panelId+'-parts';editView.id=panelId+'-edit';
  partsTab.setAttribute('aria-controls',partsView.id);editTab.setAttribute('aria-controls',editView.id);partsView.setAttribute('aria-labelledby',partsTab.id);editView.setAttribute('aria-labelledby',editTab.id);
  const actions=el('div','','v3-mesh-actions'),shape=el('select');
  options(shape,shapeChoices(en));
  shape.setAttribute('aria-label',tr('新增部件形状','New part shape'));
  const add=button('添加部件','Add part'),openFile=button('导入','Import'),preview=button('查看模型','View models');
  const destination=el('select'),insertInto=field(tr('添加到','Add to'),destination),nextSize=el('p','','helper v3-part-defaults');
  const sketchAdd=button('草图拉伸','Sketch extrusion');
  sketchAdd.classList.add('v3-sketch-add');sketchAdd.setAttribute('aria-haspopup','dialog');sketchAdd.setAttribute('aria-label',sketchAdd.textContent);
  sketchAdd.append(el('span',tr('外壳、安装板、开孔','Trays, plates and holes')));
  const createRow=el('div','','v3-mesh-actions');createRow.append(shape,add);
  insertInto.classList.add('v3-mesh-destination');
  actions.append(openFile,preview);
  let destinationKey='';
  function showInsertion(model,part){
    const current=model?.parts?model:null;
    const entries=[];
    if(current&&part)entries.push(['child',tr('子部件 · ','Child of ')+mechanicalDisplayName(part,locale)]);
    if(current)entries.push(['root',tr('装配根级 · ','Root of ')+model.name]);
    entries.push(['new',tr('新建独立装配','New assembly')]);
    const key=mechanicalSelectionKey(selection());
    options(destination,entries,key===destinationKey?destination.value:entries[0][0]);
    destinationKey=key;insertInto.hidden=entries.length===1;
    destination.title=destination.selectedOptions[0]?.textContent||'';
    const parentSize=destination.value==='child'?part?.sizeM:null;
    const size=primitiveSizeMm(shape.value,models.getDeviceSizeMm(),parentSize);
    const placement=destination.value==='new'?tr('整机 +X 侧','Assembly +X side')
      :destination.value==='child'?tr('沿父级 +X 放置','Parent +X'):tr('沿装配 +X 放置','Model +X');
    nextSize.textContent=placement+' · '+size.join(' × ')+' mm';
  }
  const importSettings=el('details','','v3-mesh-import-settings'),importSummary=el('summary',tr('导入格式与坐标','Import formats and coordinates'));
  const unit=el('select'),upAxis=el('select');
  options(unit,[['mm','mm'],['cm','cm'],['m','m'],['in','inch'],['ft','foot']],'mm');
  options(upAxis,[['z-up',tr('Z 轴向上','Z up')],['y-up',tr('Y 轴向上','Y up')],['x-up',tr('X 轴向上','X up')]],'z-up');
  const importHelp=el('p',tr('支持 GLB/glTF、STL、OBJ。可同时选择 .bin / .mtl 资源。GLB/glTF 自动使用米和 Y 向上；STL/OBJ 使用下方设置。SketchUp 等软件请先导出这些格式。','Supports GLB/glTF, STL and OBJ. Select .bin / .mtl resources together. GLB/glTF use metres and Y up; STL/OBJ use the settings below. Export these formats from SketchUp or other CAD software.'),'helper');
  importSettings.append(importSummary,importHelp,field(tr('STL/OBJ 源单位','STL/OBJ source units'),unit),field(tr('STL/OBJ 向上轴','STL/OBJ up axis'),upAxis));
  importSettings.append(el('p',tr('圆环自带中心孔。在现有实体上开孔、合并实体或导出打印网格，请使用外部 CAD。项目 ZIP 保存可编辑部件和资源。','Rings have an open bore. Use external CAD to cut a solid, merge parts or export a printable mesh. Project ZIP preserves parts and assets.'),'helper'));
  const choose=el('input');choose.type='file';choose.multiple=true;choose.accept='.glb,.gltf,.stl,.obj,.bin,.mtl,model/gltf-binary,model/gltf+json';choose.hidden=true;
  const status=el('p','','helper v3-mesh-status');status.setAttribute('role','status');
  const count=el('p','','v3-mesh-count'),tree=el('div','','v3-mesh-tree');tree.setAttribute('role','tree');tree.setAttribute('aria-label',tr('机械部件','Mechanical parts'));
  const search=el('input','','v3-mesh-search');search.type='search';search.placeholder=tr('搜索名称、位置或 ID','Find a name, position or ID');search.setAttribute('aria-label',tr('查找机械部件','Find mechanical parts'));
  const form=el('form','','v3-mesh-placement');form.hidden=true;
  const selectedName=el('strong','','v3-mesh-selected-name'),partMeta=el('p','','helper');
  const selectedHeader=el('div','','v3-mesh-selected-header'),selectionLabel=el('div','','v3-mesh-selection-label');selectionLabel.append(selectedName,partMeta);selectedHeader.append(selectionLabel);
  const meshSize=el('p','','v3-mesh-size'),frameHelp=el('p','','helper v3-mesh-frame');
  const path=el('p','','v3-mesh-path'),viewActions=el('div','','v3-mesh-actions v3-mesh-locate');
  const focusPart=button('定位选中','Focus selection'),fitAll=button('查看整机','Fit assembly');
  viewActions.append(focusPart,fitAll);
  for(const [control,whole] of [[focusPart,false],[fitAll,true]])control.addEventListener('click',()=>{
    message=models.focusSelection({whole})?'':tr('当前部件不可见，请检查显示状态或等待模型加载。','Check visibility or wait for the model to load.');
    refresh();
  });
  const name=el('input');name.type='text';name.required=true;name.maxLength=100;
  const parent=el('select'),mount=el('select');
  const parentField=field(tr('几何父部件','Geometry parent'),parent),mountField=field(tr('安装刚体','Mount body'),mount);
  const translation=vector(tr('位置 · mm','Position · mm'),'.1'),rotation=vector(tr('转角 · °','Rotation · °'),'1'),scale=vector(tr('缩放 · 倍','Scale · factor'),'.01');
  const guide=createPositionGuide({el,tr,button,translation,rotation,scale});
  const inspector=createPartInspector({el,field,button,tr,en,number,options,vector});
  const primitiveFields=inspector.root;
  const sketchInfo=el('section','','v3-sketch-info'),sketchSize=el('p','','v3-case-dimensions');
  const sketchEdit=button('编辑草图与特征','Edit sketch and features'),exportStl=button('导出部件 STL','Export part STL');
  sketchEdit.setAttribute('aria-haspopup','dialog');
  const exportNote=el('details'),exportTitle=el('summary',tr('单件网格 · STL','Single part · STL'));
  exportNote.append(exportTitle,el('p',tr('按局部尺寸导出，单位 mm，Y 轴向上。不含装配变换、子件或材质。请另行验证可打印性。',
    'Local mm, Y up. Excludes assembly transforms, children and material. Check printability separately.'),'helper'),exportStl);
  const faceSketch=button('正对草图','Look at sketch');
  faceSketch.title=tr('从部件 +Z 方向定位，只移动观察相机。','Frame the sketch from local +Z. Only the observer moves.');
  faceSketch.addEventListener('click',()=>{
    message=models.focusSelection({normalToSketch:true})?'':tr('请等待部件显示后重试。','Wait for the part to load and try again.');
    refresh();
  });
  const sketchActions=el('div','','v3-mesh-actions v3-mesh-locate');
  sketchActions.append(sketchEdit,faceSketch);
  sketchInfo.append(sketchActions,sketchSize,exportNote);
  let sketch=null;
  const tint=el('input');tint.type='color';tint.setAttribute('aria-label',tr('模型颜色','Model color'));
  const original=button('恢复原色','Original color'),tintInfo=el('span');
  const tintField=el('div','','v3-mesh-tint');
  const opacity=el('input'),opacityInfo=el('output'),inherit=button('↺','↺');
  opacity.type='range';opacity.min='0';opacity.max='100';opacity.step='1';
  const opacityName=tr('不透明度','Opacity');
  opacity.setAttribute('aria-label',opacityName);
  inherit.title=tr('恢复继承的不透明度','Restore inherited opacity');
  inherit.setAttribute('aria-label',inherit.title);
  const alphaRow=el('div','','v3-mesh-opacity');
  alphaRow.append(el('span',opacityName),opacityInfo,opacity,inherit);
  tintField.append(tint,tintInfo,original);
  let tintValue=null,opacityValue=null,materialOrNameOnly=false,waitingForPose=false;
  function showOpacity(value,inherited){
    opacityValue=value??null;
    const percent=Math.round((opacityValue??inherited??1)*100);
    opacity.value=String(percent);
    opacityInfo.textContent=opacityValue!==null?percent+'%':
      inherited!=null?tr('随整机 ','Inherited ')+percent+'%':selection()?.partId?'100%':tr('原材质','Original');
    opacity.setAttribute('aria-valuetext',opacityInfo.textContent);
    inherit.disabled=opacityValue===null;
  }
  function showTint(value,inherited){
    tintValue=value??null;
    tint.value=tintValue??inherited??'#278464';
    tint.classList.toggle('v3-mesh-untinted',!tintValue&&!inherited);
    tintInfo.textContent=tintValue??(inherited?tr('随整机','Inherited'):tr('原始材质','Original'));
    original.textContent=inherited?tr('随整机','Inherit'):tr('恢复原色','Restore');
    original.disabled=!tintValue;
  }
  const align=el('div','','v3-part-centering');
  for(const axes of ['X','Y','XY']){
    const center=button(axes+' 居中','Center '+axes);
    center.title=tr('将当前坐标系中的 '+axes+' 位置设为 0。','Set '+axes+' to 0 in the active frame.');
    center.addEventListener('click',()=>{
      for(const axis of axes){
        const input=translation.inputs['XYZ'.indexOf(axis)];
        input.value='0';input.dispatchEvent(new Event('input',{bubbles:true}));
      }
    });
    align.append(center);
  }
  const poseDetails=el('details','','v3-mesh-pose');poseDetails.open=true;poseDetails.append(el('summary',tr('位置与转角','Transform')),frameHelp,guide.region,translation.group,align,rotation.group,scale.group);
  const apply=button('保存修改','Save changes');apply.type='submit';
  const reset=button('恢复位姿','Reset pose'),remove=button('移除','Remove'),restore=button('恢复部件','Restore part');
  const draftWarning=el('p',tr('项目已更新，输入已保留。请先复制所需数值，再点“撤销输入”载入最新值。',
    'Project changed. Your inputs are here. Copy what you need, then Revert inputs to reload.'),'helper v3-mesh-conflict');
  draftWarning.setAttribute('role','status');draftWarning.hidden=true;
  const previewNote=el('p','','helper v3-part-preview-note');previewNote.hidden=true;
  const commands=el('div','','v3-mesh-actions');commands.append(draftWarning,previewNote,apply,reset,remove,restore);
  commands.classList.add('v3-mesh-save');apply.classList.add('v3-primary');
  const relation=el('p','','helper v3-mesh-relation');
  const identifiers=el('details','','v3-mesh-identifiers');identifiers.append(el('summary',tr('名称与几何层级','Name and geometry hierarchy')),field(tr('名称','Name'),name),parentField);
  const assemblyMount=button('设置所属装配的安装与碰撞','Set assembly mounting and collision');assemblyMount.classList.add('v3-mesh-assembly-link');
  const routes=el('div','','v3-mesh-routes');routes.hidden=true;
  const copies=el('details','','v3-mesh-pose v3-part-copies');
  const duplicate=button('复制同级','Duplicate'),mirror=button('左右镜像','Mirror X');
  const radial=button('生成阵列','Make array'),instances=number('1');
  instances.min='2';instances.max='24';instances.value='4';
  const copyRow=el('div','','v3-mesh-actions'),arrayRow=el('div','','v3-part-array');
  copyRow.append(duplicate,mirror);
  arrayRow.append(field(tr('阵列总数','Total count'),instances),radial);
  copies.append(el('summary',tr('复制与排列','Copy and pattern')),copyRow,arrayRow,
    el('p',tr('只复制当前部件。镜像以父级 X=0 平面为准。阵列绕父级 Z 轴，数量含原件。位于中心的部件可能重叠。','Copy this part only. Mirror across parent X = 0 or repeat around parent Z, including the original. Centered parts can overlap.'),'helper'));
  const history=el('div','','v3-part-history'),undo=button('↶ 撤销','↶ Undo'),redo=button('↷ 重做','↷ Redo');
  undo.title=tr('撤销上一步已保存的参数部件编辑','Undo the last saved part edit');
  redo.title=tr('恢复撤销的参数部件编辑','Redo a part edit');
  history.append(undo,redo);
  form.append(selectedHeader,path,viewActions,meshSize,routes,mountField,sketchInfo,primitiveFields,tintField,alphaRow,poseDetails,identifiers,relation,assemblyMount,commands);
  function showRoutes(physics,systems) {
    const controllerId=physics?.controllerId;
    const system=systems.find(item=>item.controllerId===controllerId)?.system;
    const links=inspectPeripheral?bodyPeripheralLinks(system,physics?.body?.id):[];
    const owner=links.length?controllerLabel?.(controllerId)??controllerId:'';
    const key=JSON.stringify([controllerId,owner,links]);
    if(routes.dataset.links===key)return;
    routes.dataset.links=key;
    routes.replaceChildren();
    routes.hidden=!links.length;
    if(!links.length)return;
    const list=links.length>2?el('details'):routes;
    const title=tr('驱动与反馈','Actuation and feedback')+' · '+owner;
    if(list===routes)list.append(el('strong',title));
    else{list.append(el('summary',title+' ('+links.length+')'));routes.append(list);}
    for(const link of links){
      const {instanceId,jointId,role,channels,type}=link;
      const label=role==='mount'?tr('安装','Mount'):type==='sensor'?tr('反馈','Sensor'):
        role==='child'?tr('驱动','Drive'):tr('带动','Drives');
      const action=button('','');
      action.dataset.instanceId=instanceId;
      if(jointId)action.dataset.jointId=jointId;
      const caption=[label,jointId, ...channels.map(channel=>'CH'+channel)].filter(Boolean).join(' · ');
      action.append(el('span',caption),el('small',instanceId+' · '+peripheralRoute(link)));
      action.title=tr('查看驱动与供电','Inspect wiring and power');
      action.addEventListener('click',()=>void inspectPeripheral({controllerId,instanceId,jointId}).catch(onError));
      list.append(action);
    }
  }
  const physics=el('details','','v3-mesh-physics');physics.hidden=true;
  const physicsSummary=el('summary',tr('碰撞与装配','Collision and assembly')),physicsText=el('p','','helper');
  const collisionShape=el('select');options(collisionShape,[['box',tr('包围盒','Box')],['sphere',tr('球形','Sphere')],['cylinder',tr('圆柱','Cylinder')]]);
  const collisionSize=vector(tr('碰撞尺寸 · mm','Collision dimensions · mm'),'.1');
  function collisionDimensions() {
    const count=collisionShape.value==='sphere'?1:collisionShape.value==='cylinder'?2:3;
    const labels=count===3?['X','Y','Z']:[tr('直径','Diameter'),tr('高度','Height')];
    collisionSize.group.dataset.axes=String(count);
    collisionSize.inputs.forEach((input,index)=>{input.closest('label').hidden=index>=count;input.disabled=index>=count;
      if (index<count) {input.previousElementSibling.textContent=labels[index];input.setAttribute('aria-label',labels[index]);}});
  }
  const mass=number('.01'),friction=number('.05'),contact=el('input');contact.type='checkbox';mass.min='.002';mass.max='25';friction.min='0';friction.max='2';
  const physicalSave=button('应用物理参数','Apply physics'),physicalStatus=el('p','','helper');
  physics.append(physicsSummary,physicsText,field(tr('碰撞代理','Collision proxy'),collisionShape),collisionSize.group,
    field(tr('质量 · kg','Mass · kg'),mass),field(tr('摩擦系数','Friction'),friction),field(tr('参与接触碰撞','Enable contact collision'),contact),physicalSave,physicalStatus);
  const jointDetails=el('details','','v3-mesh-physics');jointDetails.hidden=true;
  const jointSelect=el('select'),jointParent=el('select'),jointKind=el('select'),jointAxis=el('select');
  options(jointKind,[['fixed',tr('固定连接','Fixed')],['revolute',tr('旋转关节','Revolute')]]);
  options(jointAxis,[['x','X'],['y','Y'],['z','Z']],'y');
  const jointSave=button('保存连接','Save connection'),jointInfo=el('p','','helper');
  jointDetails.append(el('summary',tr('刚体结构关联','Body connections')),field(tr('连接关节','Joint'),jointSelect),field(tr('父刚体','Parent body'),jointParent),
    field(tr('连接方式','Connection'),jointKind),field(tr('转轴 · 父刚体局部坐标','Axis · parent local frame'),jointAxis),jointSave,jointInfo);
  const createBodyDetails=el('details','','v3-mesh-physics');createBodyDetails.hidden=true;
  const bodyOwner=el('select'),bodyParent=el('select'),bodyKind=el('select'),bodyMass=number('.01'),bodyJoint=el('select');
  options(bodyKind,[['dynamic',tr('动态刚体','Dynamic')],['fixed',tr('固定刚体','Fixed')]]);
  options(bodyJoint,[['fixed',tr('固定连接','Fixed')],['revolute',tr('Y 轴旋转关节','Y-axis revolute')]]);
  bodyMass.value='.1';bodyMass.min='.002';bodyMass.max='25';
  const createBody=button('创建刚体并装配','Create body and attach'),createBodyInfo=el('p','','helper');
  createBodyDetails.append(el('summary',tr('为几何建立仿真刚体','Create a simulation body')),field(tr('控制系统','Control system'),bodyOwner),
    field(tr('刚体类型','Body type'),bodyKind),field(tr('质量 · kg','Mass · kg'),bodyMass),field(tr('连接父刚体','Connect to parent body'),bodyParent),field(tr('连接方式','Connection'),bodyJoint),createBody,createBodyInfo);
  const showRemoved=el('input');showRemoved.type='checkbox';
  const removedField=field(tr('显示已移除的源部件','Show removed source parts'),showRemoved);removedField.classList.add('v3-mesh-toggle');
  const kits=el('div','','v3-mesh-kits');
  const caseBuilder=createCaseBuilder({el,button,tr,en,options,field,number,models,controller,showPreview,report,created(model){
    message=tr('已新增 '+model.parts.length+' 个部件，当前选中挂绳环。','Added '+model.parts.length+' parts. Lanyard eye selected.');refresh({force:true});
  }});
  caseBuilder.root.addEventListener('toggle',()=>{preview.hidden=caseBuilder.root.open;});
  partsView.append(insertInto,createRow,nextSize,sketchAdd,actions,caseBuilder.root,importSettings,choose,kits,search,count,tree,removedField);editView.append(form,copies,physics,jointDetails,createBodyDetails);
  section.append(views,history,status,partsView,editView);container.append(section);
  let disposed=false,busy=false,draftContext=null,initialKey='',message='',treeKey='',viewMode='parts',lastSelectionKey='',inspectorActions=null,inspectorActionKey='';
  const rowActions=[];
  function selection() {return models.getSelection();}
  function selectedModel() {return controller.get().models?.find(model=>model.id===selection()?.modelId);}
  const {read:readPose,fill:fillPose}=guide;
  let draftParent='';
  let poseChanged=false;
  function refreshHistory(){
    const {undo:canUndo,redo:canRedo}=models.historyState();
    history.hidden=!canUndo&&!canRedo;
    undo.disabled=busy||!!draftContext||!canUndo;
    redo.disabled=busy||!!draftContext||!canRedo;
  }
  function stepHistory(repeat){
    if(busy||draftContext)return;
    models.stepHistory(repeat);
    message=repeat?tr('已重做部件编辑。','Part edit restored.'):tr('已撤销部件编辑。','Part edit undone.');
    refresh({force:true});
  }
  undo.addEventListener('click',()=>stepHistory(false));
  redo.addEventListener('click',()=>stepHistory(true));
  function copyAt(target,mode){
    if(busy)return;
    if(draftContext){showView('edit');message=tr('请先保存或撤销输入。','Save or revert inputs first.');refresh();return;}
    try{
      const added=models.copyPart(target,{mode,count:mode==='radial'?instances.valueAsNumber:2});
      message=tr('已新增 '+added.length+' 个同级部件。','Added '+added.length+' sibling parts.');
      refresh({force:true});
    }catch(error){
      if(!(error instanceof RangeError))return report(error);
      message=error.message;refresh();
    }
  }
  for(const [control,mode] of [[duplicate,'copy'],[mirror,'mirror'],[radial,'radial']])
    control.addEventListener('click',()=>copyAt(selection(),mode));
  function previewDraft(){
    refreshHistory();
    sketchEdit.disabled=exportStl.disabled=busy||!!draftContext;
    previewNote.hidden=true;
    if(primitiveFields.hidden||!selection()?.partId){
      for(const control of primitiveFields.querySelectorAll('input,select,button'))control.disabled=true;
      models.clearPreview();return;
    }
    const issue=inspector.update(busy);
    const conflict=!!draftContext&&controller.canKeepModelDraft?.(draftContext)===false;
    apply.disabled=!!issue||busy||conflict;
    if(!draftContext||issue||conflict||busy){
      models.clearPreview();return;
    }
    const pose=poseChanged?readPose():null;
    const validPose=pose&&pose.positionM.every(n=>Number.isFinite(n)&&Math.abs(n)<=1)&&pose.rotationRad.every(Number.isFinite);
    const shown=models.previewPart({...inspector.read(),...inspector.material(),opacity:opacityValue},
      validPose&&!isParentChanged(selection(),selectedModel()?.parts.find(p=>p.id===selection().partId))?pose:null);
    previewNote.hidden=false;
    previewNote.textContent=shown?tr('正在预览 · 尚未保存','Preview · not saved'):tr('尚未保存 · 当前视图不可预览','Not saved · preview unavailable');
  }
  function renderPath(model,parts,partId){
    const names=[],seen=new Set(),byId=new Map(parts.map(item=>[item.id,item]));
    let id=partId;
    while(id&&!seen.has(id)){
      const part=byId.get(id);if(!part)break;
      names.unshift(mechanicalDisplayName(part,locale));seen.add(id);
      id=part.id===partId&&draftContext&&model.parts?parent.value:part.parentId;
    }
    path.hidden=!partId;
    path.title=[model.name,...names].join(' › ');
    path.textContent=names.length>3?[model.name,'…',...names.slice(-2)].join(' › '):path.title;
  }
  function draft(event){
    const simple=event?.target===name||inspector.materialOnly(event?.target);
    if(event?.target===parent||poseDetails.contains(event?.target??null))poseChanged=true;
    materialOrNameOnly=simple&&(!draftContext||materialOrNameOnly);
    draftContext??=controller.getContext();
    previewDraft();
  }
  function draftMaterial(value,alpha=false){
    if(!draftContext)materialOrNameOnly=true;
    draftContext??=controller.getContext();
    const inherited=selection()?.nodeId?selectedModel():null;
    if(alpha)showOpacity(value,inherited?.opacity);
    else showTint(value,inherited?.color);
    previewDraft();
  }
  tint.addEventListener('input',()=>draftMaterial(tint.value));
  original.addEventListener('click',()=>draftMaterial(null));
  opacity.addEventListener('input',()=>draftMaterial(opacity.valueAsNumber/100,true));
  inherit.addEventListener('click',()=>draftMaterial(null,true));
  function report(error) {message=error.message;onError(error);refresh();}
  async function run(action) {if (busy) return;busy=true;message='';refresh();try {await action();draftContext=null;refresh({force:true});} catch(error) {report(error);} finally {busy=false;refresh();}}
  function guardDraft(){
    if(sketch?.active())return false;
    if(!draftContext||busy)return true;
    showView('edit');message=tr('请先保存或撤销当前输入，再切换部件。','Save or revert the current inputs before switching parts.');
    refresh();
    return false;
  }
  function selectPart(value) {
    if(!guardDraft())return;
    message='';models.select(value);showPreview?.('models');refresh({force:true});
  }
  let partsScrollTop=0;
  function showView(mode) {
    const previous=section.dataset.modelView;
    viewMode=mode==='edit' && selection()?'edit':'parts';section.dataset.modelView=viewMode;
    if(previous==='parts' && viewMode==='edit')partsScrollTop=container.scrollTop;
    partsView.hidden=viewMode!=='parts';editView.hidden=viewMode!=='edit';partsTab.setAttribute('aria-selected',String(viewMode==='parts'));editTab.setAttribute('aria-selected',String(viewMode==='edit'));
    partsTab.textContent=viewMode==='edit'?tr('← 部件列表','← Parts'):tr('部件','Parts');editTab.disabled=!selection();
    if(previous==='parts'&&viewMode==='edit'){caseBuilder.root.open=false;models.clearCasePreview();}
    if(previous && previous!==viewMode){
      container.scrollTop=viewMode==='parts'?partsScrollTop:0;
      onViewChange?.();
    }
  }
  async function requestRename(target) {
    if(!guardDraft())return;
    const descriptor=findMechanicalSelection(controller.get(),target,{bindings:getBindings()});if (!descriptor || busy) return;
    const expected=controller.getContext(),value=await renameObject({document,locale,title:tr('重命名 '+descriptor.name,'Rename '+descriptor.name),value:descriptor.name,maxLength:target.kind==='imported'?160:100});
    if (value===null || value===descriptor.name) return;
    await run(async()=>{await models.editSelection({name:value},{selection:target,expected});message=tr('已重命名。','Renamed.');});
  }
  async function requestRemoval(target) {
    if(!guardDraft())return;
    const impact=describeMechanicalRemoval(controller.get(),target,{bindings:getBindings()});if (!impact || busy) return;
    const expected=controller.getContext(),details=[{label:tr('移除范围','Removal scope'),items:[
      'modelId: '+impact.modelId,...(impact.partId?[(target.nodeId?'nodeId: ':'partId: ')+impact.partId]:[]),
      tr(`${impact.affectedPartIds.length} 个几何部件受到影响；主控、固件和电子连线保留。`,`${impact.affectedPartIds.length} geometry parts affected; controllers, firmware and electronic wiring stay.`),
    ]}];
    if (impact.bodies.length) details.push({label:tr('保留的机械刚体与安装关系','Mechanical bodies and mounts retained'),items:impact.bodies.map(body=>
      body.controllerId+' / bodyId: '+body.bodyId+(body.jointIds.length?' · joints: '+body.jointIds.join(', '):'')+
      (body.mounts.length?' · mounts: '+body.mounts.map(mount=>mount.id+' ('+mount.target.kind+': '+mount.target.id+')').join(', '):''))});
    if (impact.electronics.length) details.push({label:tr('保留的电子设备','Electronic devices retained'),items:impact.electronics.map(binding=>
      binding.controllerId+' / '+binding.productId+' · nodeId: '+binding.nodeId)});
    if (impact.retainedLinks.length) details.push({label:tr('保留的连线','Connections retained'),items:impact.retainedLinks.map(link=>
      (link.controllerId?link.controllerId+' / ':'')+link.id)});
    if (impact.removedResources.length) details.push({label:tr('将移出的项目资源引用','Project resource references removed'),items:impact.removedResources.map(resource=>resource.id+' ('+resource.type+')')});
    if (impact.retainedResources.length) details.push({label:tr('保留的模型与源文件资源','Model and source resources retained'),items:impact.retainedResources.map(resource=>resource.id+' ('+resource.type+')')});
    const confirmed=await confirmObjectAction({document,locale,title:tr('移除 '+impact.name+'？','Remove '+impact.name+'?'),
      description:impact.sourcePart
        ? tr('这个源部件将从装配中隐藏，可在“显示已移除的源部件”中恢复。不会删除任何仿真刚体、关节或电子设备。','This source part will be hidden from the assembly and can be restored using “Show removed source parts”. No simulation bodies, joints or electronic devices will be deleted.')
        : tr('将移除所列模型几何与项目引用。实际刚体和关节保留，原始磁盘文件不受影响。','Removes the listed model geometry and project references. Simulation bodies and joints remain; original disk files are unaffected.'),
      details,confirmLabel:tr('从装配移除','Remove from assembly')});
    if (confirmed) await run(async()=>{await models.removeSelection({selection:target,expected});message=impact.sourcePart
      ? tr('已从装配移除，可在已移除的源部件中恢复。刚体、关节和电子连接保留。','Removed from the assembly. Restore it in the removed source parts list. Bodies, joints and electronic connections remain.')
      : tr('已移除模型几何；刚体、关节和电子连接保留。','Model geometry removed; bodies, joints and electronic connections remain.');});
  }
  function objectActions(row,descriptor) {
    const target=structuredClone(descriptor.selection);
    const displayName=mechanicalDisplayName(descriptor,locale),part=target.nodeId ?? target.partId;
    return mountObjectActions({container:row,label:part && displayName!==part?displayName+'（'+part+'）':displayName,locale,disabled:()=>busy,onError:report,items:()=>[
      ...(target.partId?[
        {id:'duplicate',label:tr('复制同级','Duplicate part'),onSelect:()=>copyAt(target,'copy')},
        {id:'mirror',label:tr('左右镜像复制','Mirror across X = 0'),onSelect:()=>copyAt(target,'mirror')},
      ]:[]),
      {id:'rename',label:tr('重命名','Rename'),onSelect:()=>requestRename(target)},
      descriptor.visible===false ? {id:'restore',label:tr('恢复到装配','Restore to assembly'),onSelect:()=>run(()=>models.editSelection({visible:true},{selection:target}))}
        : {id:'remove',label:tr('从装配移除','Remove from assembly'),danger:true,onSelect:()=>requestRemoval(target)},
    ]});
  }
  function addRowActions(row,descriptor) {rowActions.push(objectActions(row,descriptor));}
  function renderTree(descriptions) {
    const query=search.value.trim(),signature=JSON.stringify([descriptions.map(model=>[model.id,model.name,model.parts.map(part=>[part.id,part.name,part.parentId,part.visible,part.physics?.body?.id])]),selection(),showRemoved.checked,query]);
    if (signature===treeKey) return;treeKey=signature;
    for (const action of rowActions.splice(0)) action.dispose();tree.replaceChildren();
    let matches=0;
    for (const model of descriptions) {
      const available=model.parts.filter(part=>(part.visible || showRemoved.checked) && !(part.mesh===false && !part.sourceParentId && !part.physics));
      const modelMatch=query && mechanicalSearchMatch(model,query,locale);
      const matched=new Set(available.filter(part=>!query || modelMatch || mechanicalSearchMatch(part,query,locale)).map(part=>part.id));
      if (query && !modelMatch && !matched.size) continue;
      matches+=[...matched].filter(id=>available.find(part=>part.id===id)?.mesh!==false).length;
      const included=new Set(matched),byId=new Map(model.parts.map(part=>[part.id,part]));
      for (const id of matched) {let parent=byId.get(id)?.parentId;const seen=new Set();while (parent && !seen.has(parent)) {seen.add(parent);included.add(parent);parent=byId.get(parent)?.parentId;}}
      const group=el('div','','v3-mesh-tree-group');group.setAttribute('role','group');
      const headerRow=el('div','','v3-mesh-tree-row');headerRow.dataset.modelId=model.id;
      const header=el('button',model.name,'v3-mesh-tree-item v3-mesh-tree-assembly');header.type='button';header.dataset.modelId=model.id;
      header.setAttribute('role','treeitem');header.setAttribute('aria-level','1');header.setAttribute('aria-selected',String(mechanicalSelectionKey(selection())===mechanicalSelectionKey(model.selection)));
      header.addEventListener('click',()=>selectPart(model.selection));headerRow.append(header);addRowActions(headerRow,model);group.append(headerRow);
      const sourceRoot=model.parts.some(part=>part.mesh===false && !part.sourceParentId && !part.physics);
      for (const part of flattenMechanicalParts(model.parts)) {
        if (!available.some(item=>item.id===part.id) || (query && !included.has(part.id))) continue;
        const row=el('div','','v3-mesh-tree-row');row.dataset.modelId=model.id;row.dataset.modelPartId=part.id;
        const item=el('button','','v3-mesh-tree-item');item.type='button';item.dataset.modelId=model.id;item.dataset.modelPartId=part.id;
        const depth=part.depth+(sourceRoot?0:1),displayName=mechanicalDisplayName(part,locale);
        item.style.setProperty('--part-depth',String(Math.min(depth,2)));item.setAttribute('role','treeitem');item.setAttribute('aria-level',String(depth+1));
        item.setAttribute('aria-selected',String(mechanicalSelectionKey(selection())===mechanicalSelectionKey(part.selection)));
        item.classList.toggle('v3-mesh-tree-removed',!part.visible);
        const label=el('span','','v3-mesh-tree-label');label.append(el('span',displayName,'v3-mesh-tree-name'));
        if (displayName!==part.id) label.append(el('small',part.id,'v3-mesh-tree-id'));
        item.append(el('span',part.mesh===false?'◇':'▣','v3-mesh-tree-icon'),label);
        if (part.physics?.body) {
          const badge=el('span',tr('随动','Bound'),'v3-mesh-tree-badge');
          badge.title=badge.textContent+' · '+part.physics.body.id;item.append(badge);
        }
        item.title=displayName+' · '+part.id+(part.physics?.body ? ' · '+part.physics.body.id : '');item.addEventListener('click',()=>selectPart(part.selection));row.append(item);addRowActions(row,part);group.append(row);
      }
      tree.append(group);
    }
    if (!descriptions.length) tree.append(el('p',tr('添加机械部件，或导入已有装配。主控和电子配件在各自菜单中管理。','Add mechanical parts or import an assembly. Manage controllers and electronics in their own menus.'),'helper'));
    else if (query && !matches) tree.append(el('p',tr('没有匹配的部件。可搜索中文名称、方位或原始 ID。','No matching parts. Search a name, position or original ID.'),'helper'));
    count.dataset.matches=String(matches);
  }
  let kitKey='';
  function renderKits(project) {
    const {seats,available}=kitMountOptions(project),key=JSON.stringify([busy,seats,available]);
    if(key===kitKey)return;
    kitKey=key;
    kits.replaceChildren();kits.hidden=!seats.length&&!available.length;
    for(const {id,name} of available){
      const restore=button('装回 '+name,'Restore '+name);
      restore.disabled=busy;
      restore.addEventListener('click',()=>run(async()=>{
        const expected=controller.getContext();
        message=tr('正在读取机身模型…','Loading chassis…');refresh();
        const prepared=await prepareKitRestore({project:controller.get(),store,id});
        controller.apply(prepared.operations,{expected});
        showPreview?.('models');
        message=tr('已装回机身，原有固件和接线保持不变。','Chassis restored. Firmware and wiring preserved.');
      }));
      kits.append(restore);
    }
    for(const {modelId,label,preset,binding,candidates} of seats) {
      const card=el('div','','v3-mesh-kit'),pick=el('select');
      const name=id=>controllerLabel?.(id)||id;
      const heading=el('strong',mechanicalDisplayName({id:preset.nodeId,name:label,selection:{modelId}},locale));
      heading.title=modelId+' / '+preset.nodeId;
      const title=el('div','','v3-mesh-kit-title');
      title.append(heading,el('span',binding?tr('已安装','Mounted'):tr('空位','Empty')));
      card.append(title);
      if(!binding&&candidates.length>1){
        options(pick,candidates.map(item=>[item.id,name(item.id)]),preset.controllerId);
        pick.setAttribute('aria-label',tr('选择装配主控','Choose controller to mount'));
        card.append(pick);
      }else card.append(el('small',binding?name(binding.controllerId):candidates.length?name(candidates[0].id):
        tr('需要可用的主控 ','Needs an available controller ')+preset.productId));
      const action=binding?button('拆下主控','Unmount controller'):button('装上主控','Mount controller');
      action.disabled=busy||(!binding&&!candidates.length);
      action.title=tr('仅调整模型装配，保留主控、固件和接线。','Changes visual mounting only. Keep the controller, firmware and wiring.');
      action.addEventListener('click',()=>run(()=>{
        const controllerId=binding?null:pick.value||candidates[0].id;
        const next=mountKitController(controller.get(),{modelId,nodeId:preset.nodeId,controllerId});
        controller.apply(next.operations,{expected:controller.getContext()});
        showPreview?.('models');
        message=binding?tr('已拆下主控模型，固件和接线保留。','Unmounted. Firmware and wiring preserved.'):tr('已装上主控。','Controller mounted.');
      }));
      const focus=button('查看安装位','Inspect socket'),buttons=el('div','','v3-mesh-kit-actions');
      focus.disabled=busy||!layer.getMeshNode({modelId,nodeId:preset.nodeId});
      focus.title=tr('近看主控插座。点击观察栏的「正面」可返回整机视角。','Inspect the socket. Use Front in the camera bar to see the entire assembly again.');
      focus.addEventListener('click',()=>run(()=>{
        models.focusKitMount({modelId,nodeId:preset.nodeId});
        message=tr('点击观察栏的「正面」可返回整机视角。','Use Front in the camera bar to see the entire assembly again.');
      }));
      buttons.append(focus,action);card.append(buttons);kits.append(card);
    }
  }
  function refresh({force=false}={}) {
    if (disposed) return;
    const project=controller.get(),descriptions=describeMechanicalModels(project,{bindings:getBindings()}),current=selection(),selected=models.describeSelection(),model=selectedModel();
    const currentKey=mechanicalSelectionKey(current);
    if (currentKey!==lastSelectionKey) {lastSelectionKey=currentKey;draftContext=null;initialKey='';viewMode=current?'edit':'parts';identifiers.open=false;}
    showView(viewMode);
    const partId=current?.nodeId ?? current?.partId,part=partId ? (model?.nodes ?? model?.parts ?? []).find(part=>part.id===partId) : null;
    const placement=current?.kind==='imported' ? model?.placements.find(entry=>entry.nodeId===current.nodeId) : null;
    const systems=mechanicalSystems(project),bodies=systems.flatMap(({controllerId,system})=>system.plant.bodies.filter(body=>body.id!=='ground').map(body=>({controllerId,body})));
    showInsertion(model,part);
    sketch?.refresh();
    sketchAdd.disabled=busy;
    sketchInfo.hidden=part?.shape!=='extrusion';
    if(!sketchInfo.hidden)sketchSize.textContent=profileSummary(part,en);
    caseBuilder.refresh(project,{busy,draft:!!draftContext,visible:viewMode==='parts'});
    renderKits(project);
    renderTree(descriptions);
    for (const action of rowActions) action.refresh();
    const partCount=descriptions.reduce((n,model)=>n+model.parts.filter(part=>part.visible && part.mesh!==false).length,0);
    count.textContent=search.value.trim()?tr(`找到 ${count.dataset.matches} / ${partCount} 个部件`,`${count.dataset.matches} / ${partCount} parts found`):tr(`${partCount} 个机械部件 · ${descriptions.length} 个装配`,`${partCount} mechanical parts · ${descriptions.length} assemblies`);
    const info=layer.presentation().find(entry=>entry.id===model?.id);
    const awaitingMesh=current?.kind==='imported'&&info?.status!=='ready';
    const failed=modelDownload?.modelId===current?.modelId&&modelDownload?.state.phase==='failed';
    status.textContent=message || (failed?tr('模型下载中断，可在右上角重试。','Download interrupted. Retry in the header.'):
      info?.error ?? (info?.status==='loading'?tr('正在读取模型…','Reading model…'):''));
    const draftConflict=!busy&&!!draftContext&&controller.canKeepModelDraft?.(draftContext)===false;
    draftWarning.hidden=!draftConflict;
    status.hidden=!status.textContent;
    form.hidden=!selected;physics.hidden=!selected?.physics?.body;
    jointDetails.hidden=!selected?.physics?.body;createBodyDetails.hidden=!selected || !!selected.physics?.body || !!selected.independentBodies || awaitingMesh;
    preview.disabled=!descriptions.length;add.disabled=busy;openFile.disabled=busy;
    refreshHistory();
    if (!selected || !model) {models.clearPreview();inspectorActions?.dispose();inspectorActions=null;inspectorActionKey='';return;}
    const key=JSON.stringify([current,model,info?.status]);
    selectedName.textContent=mechanicalDisplayName(selected,locale);
    showRoutes(selected.physics,systems);
    partMeta.textContent='ID: '+(partId ?? model.id);
    partMeta.hidden=selectedName.textContent===(partId ?? model.id);
    const actionKey=JSON.stringify([currentKey,selected.name,selected.visible]);
    if (actionKey!==inspectorActionKey) {inspectorActions?.dispose();inspectorActions=objectActions(selectedHeader,{...selected,selection:current});inspectorActionKey=actionKey;}
    inspectorActions?.refresh();
    const measured=measureMechanicalSelection(models,current);
    meshSize.textContent=measured?tr('网格包围尺寸 · ','Mesh bounds · ')+measured.sizeMm.map(value=>Number(value.toFixed(2))).join(' × ')+' mm':'';meshSize.hidden=!measured||!!current.partId;
    const savedMount=(current.nodeId?placement?.mount:model.mount)?.bodyId ?? '';
    const pendingMount=!!draftContext && !current.partId && mount.value!==savedMount;
    let frame=mechanicalPoseFrame(project,current);
    if (pendingMount) {
      if (mount.value) frame={kind:'body',id:mount.value,name:mount.value};
      else {
        const unmounted={...model};
        if (current.nodeId) unmounted.placements=model.placements.map(item=>item.nodeId===current.nodeId?{...item,mount:undefined}:item);
        else delete unmounted.mount;
        frame=mechanicalPoseFrame({models:[unmounted]},current);
      }
    }
    const treeParts=descriptions.find(item=>item.id===model.id)?.parts??[];
    const parentId=(!force&&draftContext)?parent.value:part?.parentId??'';
    const pendingParent=!force&&draftContext&&isParentChanged(current,part,placement);
    if(pendingParent&&!pendingMount){
      const next=treeParts.find(item=>item.id===parentId);
      frame=next?{kind:'part',...next}:{kind:'model',id:model.id,name:model.name};
    }
    renderPath(model,treeParts,partId);
    const frameName=frame?mechanicalDisplayName(frame,locale):'';
    translation.group.querySelector('legend').textContent=frame?.kind==='body'?tr('外观安装偏移 · mm','Visual mounting offset · mm'):tr('相对位置 · mm','Relative position · mm');
    rotation.group.querySelector('legend').textContent=frame?.kind==='body'?tr('外观安装转角 · °','Visual mounting rotation · °'):tr('相对转角 · °','Relative rotation · °');
    poseDetails.querySelector('summary').textContent=tr('位置与转角','Position and rotation');
    const resetFields=force||(!draftContext&&key!==initialKey);
    guide.configure({frame:pendingMount||awaitingMesh||selected.independentBodies||pendingParent&&current.nodeId
      ?null:models.getPositionFrame(current,parentId),
      label:translation.group.querySelector('legend').textContent,enabled:!!current.partId,reset:resetFields});
    frameHelp.textContent=frame?.kind==='body'
      ? tr(`以下偏移相对“${frameName}”刚体（${frame.id}）。只调整外观，不会移动碰撞体或关节锚点。`,`Offsets are local to body “${frameName}” (${frame.id}). They change appearance, not collision shapes or joint anchors.`)
      : frame?.kind==='part' || frame?.kind==='model'
      ? tr(`父级 · ${frameName}。局部原点和轴向跟随父级。`,`Parent · ${frameName}. Local origin and axes follow the parent.`)
      : frame?.kind==='product' ? tr(`以下数值相对主控安装点“${frameName}”（${frame.id}）。`,`Values are local to controller anchor “${frameName}” (${frame.id}).`)
      : tr('以下数值相对装配原点；外观缩放不会自动改变物理碰撞代理。','Values use the assembly origin. Scaling appearance does not automatically resize the collision proxy.');
    frameHelp.hidden=!!selected.independentBodies||awaitingMesh;
    assemblyMount.hidden=!current.partId;
    const isImported=current.kind==='imported',isPart=!!partId,canMount=!current.partId;
    const mountLabel=tr('外观随动刚体','Body followed by appearance');mountField.firstElementChild.textContent=mountLabel;mount.setAttribute('aria-label',mountLabel);
    parentField.hidden=!isPart||awaitingMesh;mountField.hidden=!canMount || !!selected.independentBodies||awaitingMesh;primitiveFields.hidden=isImported || !current.partId;
    tintField.hidden=!isImported||!!partId&&!part?.mesh;
    alphaRow.hidden=tintField.hidden&&!current.partId;
    poseDetails.hidden=!!selected.independentBodies||awaitingMesh;reset.hidden=!!selected.independentBodies&&tintField.hidden;
    copies.hidden=align.hidden=!current.partId;
    scale.group.hidden=!isImported && !!current.partId;
    const possibleParents=allowedParents(isImported?treeParts:model.parts,partId);
    options(parent,[['',tr('装配根级 · ','Assembly root · ')+model.name],...possibleParents.map(candidate=>[candidate.id,mechanicalDisplayName(candidate,locale)+(mechanicalDisplayName(candidate,locale)!==candidate.id?' · '+candidate.id:'')])]);
    options(mount,[['',tr('未绑定 · 仅几何','Unbound · geometry only')],...bodies.map(({controllerId,body})=>[body.id,mechanicalDisplayName({id:body.id},locale)+' · '+body.id+' ('+controllerId+')'])]);
    // A name or material draft can outlive the download. Populate the
    // newly available transform without replacing those unsaved inputs.
    if(waitingForPose&&!awaitingMesh&&draftContext)fillPose(models.getTransform(current)??identityMeshPose());
    waitingForPose=awaitingMesh;
    if (resetFields) {
      name.value=selected.name;parent.value=isImported ? (placement?.parentId===null ? '' : placement?.parentId ?? part?.parentId ?? '') : part?.parentId ?? '';
      draftParent=parent.value;
      mount.value=(isPart ? placement?.mount : model.mount)?.bodyId ?? '';
      fillPose(models.getTransform(current) ?? identityMeshPose());
      if (current.partId && part) {const saved=validateParametricModel(model).parts.find(p=>p.id===current.partId);inspector.fill(saved);showOpacity(saved.opacity);}
      if(!tintField.hidden){
        showTint(isPart?placement?.color:model.color,isPart?model.color:null);
        showOpacity(isPart?placement?.opacity:model.opacity,isPart?model.opacity:null);
      }
      initialKey=key;draftContext=null;materialOrNameOnly=false;poseChanged=false;
    }
    parent.disabled=busy || !!(isImported && placement?.mount);
    restore.hidden=selected.visible!==false;remove.hidden=selected.visible===false;
    remove.textContent=tr('移除','Remove');remove.setAttribute('aria-label',tr('从装配移除','Remove from assembly'));
    remove.title=isImported && isPart ? tr('可从“显示已移除的源部件”中恢复；不会删除刚体或关节。','Restore using “Show removed source parts”. Simulation bodies and joints are preserved.') : '';
    const physical=selected.physics;
    relation.textContent=selected.independentBodies
      ? tr('本装配的部件随各自的仿真刚体运动。请选择具体部件编辑；整机运动由刚体连接和执行器控制。','Parts in this assembly follow separate simulation bodies. Select a part to edit it; body connections and actuators control whole-device motion.')
      : physical?.body
      ? tr(`随刚体 ${physical.body.id} 运动；${physical.joints.length} 个真实关节、${physical.mounts.length} 个电子安装点。`, `Follows body ${physical.body.id}; ${physical.joints.length} real joints and ${physical.mounts.length} electronic mounts.`)
      : physical?.bodyId ? tr('等待挂载刚体 '+physical.bodyId+' 的位姿。','Waiting for mounted body '+physical.bodyId+'.')
      : tr('当前为几何部件，尚未绑定仿真刚体。','This is geometry only, with no simulation body bound.');
    if (physical?.body) {
      const body=physical.body,collision=body.collision;
      physicsText.textContent=tr(`使用 ${physical.controllerId} / ${body.id} 的真实碰撞代理。修改将作用于这个刚体及其所有挂载部件。`,`Uses the real collision proxy of ${physical.controllerId} / ${body.id}. Changes affect this body and all mounted parts.`);
      if (force || !draftContext) {
        collisionShape.value=collision.shape;
        collisionSize.set((collision.shape==='box' ? collision.sizeM : collision.shape==='sphere' ? [collision.radiusM*2,collision.radiusM*2,collision.radiusM*2] : [collision.radiusM*2,collision.heightM,collision.radiusM*2]).map(value=>value*1000));
        mass.value=String(body.massKg ?? 0);friction.value=String(collision.friction ?? .7);contact.checked=body.contactEnabled!==false;
      }
      mass.disabled=body.kind!=='dynamic';physicalSave.disabled=busy || !applySystem || pendingMount;
      collisionDimensions();
      physicalStatus.textContent=applySystem ? tr('这些是刚体的真实碰撞参数，不是外观尺寸。应用时会暂停并重新配置对应控制系统。','These are real body collision parameters, not appearance dimensions. Applying them pauses and reconfigures the owning control system.') : tr('此预览未连接仿真系统，物理参数只读。','This preview has no simulation service; physics is read-only.');
      if (pendingMount) physicalStatus.textContent=tr('请先保存或撤销随动目标的修改。这里仍显示上次保存的刚体碰撞参数。','Save or revert the body binding first. These collision parameters still belong to the saved body.');
      const ownSystem=systems.find(entry=>entry.controllerId===physical.controllerId)?.system;
      const inbound=ownSystem.plant.joints.filter(joint=>joint.childId===body.id && !joint.closure);
      options(jointSelect,[['',tr('新增连接','New connection')],...inbound.map(joint=>[joint.id,joint.id])],jointSelect.value || inbound[0]?.id || '');
      options(jointParent,ownSystem.plant.bodies.filter(candidate=>candidate.id!==body.id).map(candidate=>[candidate.id,candidate.id]));
      const joint=inbound.find(joint=>joint.id===jointSelect.value);
      const axisChoice=mechanicalAxisChoice(joint?.axis);
      options(jointAxis,[['x','+X'],['-x','−X'],['y','+Y'],['-y','−Y'],['z','+Z'],['-z','−Z'],
        ...(axisChoice==='custom'?[['custom',tr('自定义 ','Custom ')+joint.axis.map(value=>Number(value.toFixed(3))).join(', ')]]:[])]);
      if (force || !draftContext) {
        if (joint) {jointParent.value=joint.parentId;jointKind.value=joint.kind;}
        jointAxis.value=axisChoice;
      }
      const driven=joint && ownSystem.plant.actuators.some(actuator=>actuator.jointId===joint.id);
      jointKind.disabled=!!driven;jointSave.disabled=busy || !applySystem || body.kind!=='dynamic' || pendingMount;
      jointInfo.textContent=driven ? tr('该关节已接执行器，保留旋转关节类型。保存将以当前子刚体初始原点对齐连接锚点。','This joint drives an actuator and retains its revolute type. Saving aligns both anchors at the child body’s initial origin.') : tr('这里修改真实物理连接；几何父部件只影响外观层级。保存将以子刚体初始原点对齐连接锚点。','This edits a real physical connection. Geometry parents affect visual hierarchy. Saving aligns both anchors at the child body’s initial origin.');
    } else {
      options(bodyOwner,systems.map(({controllerId})=>[controllerId,(project.controllers?.targets.find(target=>target.id===controllerId)?.name || controllerId)+' ('+controllerId+')']));
      const owner=systems.find(entry=>entry.controllerId===bodyOwner.value);
      options(bodyParent,[['',tr('自由刚体','Free body')],...(owner?.system.plant.bodies ?? []).map(body=>[body.id,mechanicalDisplayName({id:body.id},locale)+' · '+body.id])]);
      createBody.disabled=busy || !applySystem || !owner || !!current.partId || pendingMount;
      createBodyInfo.textContent=current.partId
        ? tr('参数部件共同组成一套模型。请在列表中选择装配名称，为整套模型绑定刚体。','Parametric parts share an assembly. Select its assembly name to bind a body.')
        : !owner ? tr('先在机械结构面板或通过 AI 建立带电源的控制系统。','Create a powered mechanical system from Mechanics or AI first.')
        : tr('将按可见几何的包围盒创建真实碰撞体，质量由你指定。新刚体随后可通过关节和执行器控制。','Creates a real box collider around the visible geometry, using the mass you specify. Joints and actuators can then control the new body.');
      if (pendingMount) createBodyInfo.textContent=tr('请先保存或撤销随动目标的修改，再创建独立刚体。','Save or revert the body binding before creating an independent body.');
    }
    for (const control of form.elements) if (control!==parent) control.disabled=busy;
    apply.disabled=busy||draftConflict;
    original.disabled=busy||!tintValue;
    inherit.disabled=busy||opacityValue===null;
    for(const control of [instances,duplicate,mirror,radial])control.disabled=busy||copies.hidden;
    previewDraft();
    for (const control of scale.inputs) control.disabled=busy || scale.group.hidden;
    if (selected.independentBodies) for (const control of [...translation.inputs,...rotation.inputs,...scale.inputs,mount]) control.disabled=true;
  }
  primitiveFields.addEventListener('input',draft);
  for (const control of [...translation.inputs,...rotation.inputs,...scale.inputs,name,parent]) control.addEventListener('input',draft);
  for (const control of [...collisionSize.inputs,mass,friction,collisionShape,contact]) control.addEventListener('input',draft);
  function isParentChanged(current,part,placement){
    if(current.partId)return (part?.parentId??'')!==parent.value;
    if(!current.nodeId||placement?.mount)return false;
    return (placement?.parentId===null?'':placement?.parentId??part?.parentId??'')!==parent.value;
  }
  parent.addEventListener('change',()=>{
    const current=selection();
    if(current?.partId){
      if(!guide.reparent(models.getPositionFrame(current,parent.value))){
        parent.value=draftParent;message=tr('请先填写有效的位置和转角。','Enter valid position and rotation values first.');refresh();return;
      }
      message=tr('已换算到新父级，保存后保持整机位置和朝向。','Converted to the new parent while keeping assembly position and orientation.');
    }else message=tr('原偏移将相对新父级应用，保存前请核对位置。','Offsets will use the new parent. Check position before saving.');
    poseChanged=true;draftParent=parent.value;draft();refresh();
  });
  mount.addEventListener('change',()=>{draft();fillPose(models.poseForMount(mount.value) ?? identityMeshPose());message=tr('随动目标已变更，下面显示新目标的局部偏移。保存后生效。','Body binding changed. The values below are local to the new target. Save to apply.');refresh();});
  form.addEventListener('submit',event=>{
    event.preventDefault();if (apply.disabled||!form.reportValidity()) return;
    const selected=selection(),model=selectedModel();if (!selected || !model) return;
    const descriptor=models.describeSelection(),update={name:name.value,...(descriptor?.independentBodies?{}:{pose:readPose()})};
    if (selected.partId || (selected.nodeId && !mount.value && !model.placements.find(placement=>placement.nodeId===selected.nodeId)?.mount)) update.parentId=parent.value || null;
    if (!selected.partId && !descriptor?.independentBodies) update.mount=mount.value?{bodyId:mount.value}:null;
    if (selected.partId) {
      if(!poseChanged)delete update.pose;
      if(name.value===descriptor.name)delete update.name;
      Object.assign(update,inspector.read());
    }
    const material=alphaRow.hidden?{}:{...(selected.partId?inspector.material():{color:tintValue}),opacity:opacityValue};
    // Preserve source precision. A name or material edit must never save
    // the rounded pose fields or a loading mesh's identity fallback.
    const simple=materialOrNameOnly||(selected.kind==='imported'&&poseDetails.hidden);
    const changes=simple?{...(name.value===descriptor?.name?{}:{name:name.value}),...material}:{...update,...material};
    if(!Object.keys(changes).length)return;
    const expected=draftContext&&!controller.canKeepModelDraft?.(draftContext)?draftContext:controller.getContext();
    void run(async()=>{await models.editSelection(changes,{selection:selected,expected});message=tr('已保存部件。','Part saved.');});
  });
  reset.textContent=tr('撤销输入','Revert inputs');reset.title=tr('恢复上次保存的值，不改动项目。','Restore saved values without changing the project.');
  reset.addEventListener('click',()=>{draftContext=null;message=tr('已恢复上次保存的值。','Restored saved values.');refresh({force:true});});
  remove.addEventListener('click',()=>void requestRemoval(selection()));
  restore.addEventListener('click',()=>void run(()=>models.editSelection({visible:true})));
  showRemoved.addEventListener('change',()=>refresh());
  partsTab.addEventListener('click',()=>{showView('parts');refresh();});
  editTab.addEventListener('click',()=>showView('edit'));
  search.addEventListener('input',()=>refresh());
  assemblyMount.addEventListener('click',()=>{const current=selection();if(current)selectPart({kind:current.kind,modelId:current.modelId});});
  collisionShape.addEventListener('change',collisionDimensions);
  for(const control of [destination,shape])control.addEventListener('change',()=>refresh());
  add.addEventListener('click',()=>{
    if(draftContext){showView('edit');message=tr('请先保存或撤销当前输入，再添加部件。','Save or revert these inputs before adding a part.');refresh();return;}
    try {
      models.addPrimitive(shape.value,{destination:destination.value});viewMode='edit';message='';refresh({force:true});
    } catch(error) {report(error);}
  });
  function showSketch(edit){
    if(busy||!guardDraft())return;
    caseBuilder.root.open=false;models.clearCasePreview();
    const target=selection(),part=edit?selectedModel()?.parts?.find(p=>p.id===target?.partId):null;
    if(edit&&part?.shape!=='extrusion')return;
    const placement=edit?part.name??part.id:destination.selectedOptions[0]?.textContent;
    sketch=openSketchEditor({document,tr,en,controller,models,target,part,placement,deviceName:controllerLabel?.('primary'),
      destination:edit?'edit':destination.value,onSaved(saved){
        viewMode='edit';message=tr('已保存 ','Saved ')+(saved.name??saved.id);refresh({force:true});
      }});
  }
  sketchAdd.addEventListener('click',()=>showSketch(false));
  sketchEdit.addEventListener('click',()=>showSketch(true));
  exportStl.addEventListener('click',()=>{
    if(busy||!guardDraft())return;
    try{
      const part=selectedModel()?.parts?.find(p=>p.id===selection()?.partId);
      const result=models.downloadStl(part);
      message=tr('已请求下载 ','Download requested ')+result.filename+' · '+result.triangleCount+tr(' 个三角面',' triangles');
    }catch(error){message=error.message;}
    refresh();
  });
  openFile.addEventListener('click',()=>{if(guardDraft())choose.click();});
  preview.addEventListener('click',()=>showPreview?.('models'));
  choose.addEventListener('change',()=>{
    const files=[...choose.files],file=files.find(file=>/\.(?:glb|gltf|stl|obj)$/i.test(file.name));choose.value='';
    if (!file || busy) return;
    const expected=controller.getContext(),project=controller.get(),conversion=/\.(?:stl|obj)$/i.test(file.name) ? {unit:unit.value,upAxis:upAxis.value} : {};
    void run(async()=>{
      message=tr('正在导入模型…','Importing model…');refresh();
      const result=importMesh ? await importMesh(file,{expected,files,...conversion}) : await prepareImportedMesh({file,project,store,files,...conversion});
      if (disposed) return;if (result.operations) controller.apply(result.operations,{expected});
      const model=result.model ?? result;selectPart({kind:'imported',modelId:model.id});message=tr('已导入模型。','Model imported.');
    });
  });
  physicalSave.addEventListener('click',()=>void run(async()=>{
    const selected=models.describeSelection(),physical=selected?.physics;if (!physical?.body || !applySystem) return;
    const {editMechanicalAssembly}=await import('./mechanical-assembly.js');
    const body=physical.body,shape=collisionShape.value,size=collisionSize.read().map(value=>value/1000);
    const collision={shape,positionM:body.collision.positionM,rotation:body.collision.rotation,
      friction:friction.valueAsNumber,restitution:body.collision.restitution,
      ...(shape==='box' ? {sizeM:size} : shape==='sphere' ? {radiusM:size[0]/2} : {radiusM:size[0]/2,heightM:size[1]})};
    const system=mechanicalSystems(controller.get()).find(entry=>entry.controllerId===physical.controllerId).system;
    const spec=editMechanicalAssembly(system,{type:'body.patch',id:body.id,patch:{collision,contactEnabled:contact.checked,...(body.kind==='dynamic'?{massKg:mass.valueAsNumber}:{})}});
    await applySystem(spec,{controllerId:physical.controllerId,expected:draftContext ?? controller.getContext()});message=tr('已应用真实刚体的物理参数。','Simulation body physics applied.');
  }));
  bodyOwner.addEventListener('change',()=>refresh());
  bodyKind.addEventListener('change',()=>{bodyMass.disabled=bodyKind.value==='fixed';bodyParent.disabled=bodyKind.value==='fixed';bodyJoint.disabled=bodyKind.value==='fixed';});
  jointSelect.addEventListener('change',()=>refresh({force:true}));
  for (const control of [jointParent,jointKind,jointAxis]) control.addEventListener('change',draft);
  jointSave.addEventListener('click',()=>void run(async()=>{
    const physical=models.describeSelection()?.physics;if (!physical?.body || !applySystem) return;
    const {editMechanicalAssembly}=await import('./mechanical-assembly.js');
    const system=mechanicalSystems(controller.get()).find(entry=>entry.controllerId===physical.controllerId).system;
    const current=system.plant.joints.find(joint=>joint.id===jointSelect.value);
    let id=current?.id ?? ('join-'+physical.body.id).slice(0,60),n=1;
    if (!current) while (system.plant.joints.some(joint=>joint.id===id)) id=('join-'+physical.body.id).slice(0,58)+'-'+(++n);
    const kind=jointKind.value,axis=jointAxis.value==='custom'?current?.axis:{x:[1,0,0],'-x':[-1,0,0],y:[0,1,0],'-y':[0,-1,0],z:[0,0,1],'-z':[0,0,-1]}[jointAxis.value];
    const joint={...(current?.kind===kind ? current : {}),id,kind,parentId:jointParent.value,childId:physical.body.id,...(kind==='revolute'?{axis}:{})};
    const spec=editMechanicalAssembly(system,{type:'joint.upsert',joint,worldAnchorM:physical.body.positionM});
    await applySystem(spec,{controllerId:physical.controllerId,expected:draftContext ?? controller.getContext()});message=tr('已更新真实关节连接。','Physical joint connection updated.');
  }));
  createBody.addEventListener('click',()=>void run(async()=>{
    const current=selection(),bounds=models.getBounds(current),entry=mechanicalSystems(controller.get()).find(entry=>entry.controllerId===bodyOwner.value);
    if (!current || current.partId || !bounds || !entry || !applySystem) return;
    const {createMechanicalBody,editMechanicalAssembly}=await import('./mechanical-assembly.js');
    let id=('model-'+(current.nodeId ?? current.modelId)).replace(/[^a-zA-Z0-9._-]/g,'-').slice(0,58),n=1;
    const stem=id;while (entry.system.plant.bodies.some(body=>body.id===id)) id=stem+'-'+(++n);
    const body=createMechanicalBody({id,kind:bodyKind.value,...(bodyKind.value==='dynamic'?{massKg:bodyMass.valueAsNumber}:{}),bounds,shape:'box'});
    let spec=editMechanicalAssembly(entry.system,{type:'body.upsert',body});
    if (body.kind==='dynamic' && bodyParent.value) spec=editMechanicalAssembly(spec,{type:'joint.upsert',
      joint:{id:('join-'+id).slice(0,64),kind:bodyJoint.value,parentId:bodyParent.value,childId:id,...(bodyJoint.value==='revolute'?{axis:[0,1,0]}:{})},worldAnchorM:body.positionM});
    const pose=models.poseForMount(id,current,body);
    await applySystem(spec,{controllerId:entry.controllerId,expected:controller.getContext()});
    await models.editSelection({mount:{bodyId:id},pose},{selection:current,expected:controller.getContext()});
    message=tr('已创建带包围盒碰撞的刚体，并保持部件原有位置。','Created a body with a box collider and retained the part position.');
  }));
  let lastPhase;
  const unsubscribe=modelDownload?.subscribe(({phase})=>{
    if(phase!==lastPhase)refresh();
    lastPhase=phase;
  });
  if(!modelDownload)refresh();
  return {refresh,guardDraft,getView:()=>viewMode,showView,hasDraft:()=>!!draftContext||!!sketch?.active(),projectAxes:guide.project,dispose(){disposed=true;sketch?.dispose();unsubscribe?.();inspectorActions?.dispose();for (const action of rowActions.splice(0)) action.dispose();section.remove();}};
}
