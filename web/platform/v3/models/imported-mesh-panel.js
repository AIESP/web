import {editImportedMesh, listImportedMeshes, prepareImportedMesh, removeImportedMesh} from './imported-mesh.js';
import {identityMeshPose} from './imported-mesh-schema.js';

const styleDocuments = new WeakSet();

function installStyle(document) {
  if (styleDocuments.has(document)) return;
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = new URL('./imported-mesh-panel.css',import.meta.url).href;
  document.head.append(style);
  styleDocuments.add(document);
}

export function mountImportedMeshPanel({
  container, controller, store, layer, sceneView, showPreview, onError=()=>{},
  importMesh, editMesh, removeMesh, locale='zh-CN',
}) {
  const document = container.ownerDocument;
  const en = /^en\b/i.test(locale);
  const tr = (zh,english) => en ? english : zh;
  const el = (tag,text='',className='') => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const button = (zh,english) => {
    const node = el('button',tr(zh,english),'v3-button');
    node.type = 'button';
    return node;
  };
  function field(label, control) {
    const element = el('label','','v3-mesh-field');
    control.setAttribute('aria-label',label);
    element.append(el('span',label),control);
    return element;
  }
  function triplet(label) {
    const group = el('fieldset','','v3-mesh-vector');
    group.append(el('legend',label));
    const inputs = ['X','Y','Z'].map(axis=>{
      const input = el('input');
      input.type = 'number';
      input.step = 'any';
      input.required = true;
      group.append(field(axis,input));
      return input;
    });
    return {group,inputs};
  }

  installStyle(document);
  const section = el('section','','v3-model-info v3-mesh-panel');
  section.dataset.importedMeshes = '';
  const openFile = button('导入 GLB','Import GLB');
  const preview = button('查看装配','View assembly');
  const returnToDevice = button('返回设备','Return to device');
  returnToDevice.hidden = true;
  const choose = el('input');
  choose.type = 'file';
  choose.accept = '.glb,model/gltf-binary';
  choose.hidden = true;
  const actions = el('div','','v3-mesh-actions');
  actions.append(openFile,preview,returnToDevice);
  const status = el('p','','helper');
  status.setAttribute('role','status');
  const form = el('form','','v3-mesh-placement');
  const modelSelect = el('select');
  const nodeSelect = el('select');
  const mountSelect = el('select');
  const translation = triplet(tr('位置 (m)','Position (m)'));
  const rotation = triplet(tr('转角 (rad)','Rotation (rad)'));
  const scale = triplet(tr('缩放','Scale'));
  const apply = button('保存位姿','Save pose');
  apply.type = 'submit';
  const reset = button('恢复原位','Reset pose');
  const remove = button('从项目移除','Remove from project');
  const commands = el('div','','v3-mesh-actions');
  commands.append(apply,reset,remove);
  form.append(field(tr('已导入模型','Imported model'),modelSelect),field(tr('部件','Part'),nodeSelect),
    field(tr('挂载到','Mount to'),mountSelect),translation.group,rotation.group,scale.group,commands);
  section.append(el('h3',tr('导入模型','Imported models')),actions,choose,status,form);
  container.append(section);
  let disposed = false;
  let busy = false;
  let draftContext = null;
  let initialKey = '';
  let message = '';

  function selectOptions(select, entries, preferred=select.value) {
    const signature = JSON.stringify(entries);
    if (select.dataset.options !== signature) {
      select.replaceChildren(...entries.map(([id,name])=>{
        const option = el('option',name);
        option.value = id;
        return option;
      }));
      select.dataset.options = signature;
    }
    if (entries.some(([id])=>id===preferred)) select.value = preferred;
  }

  function selection() {
    const model = listImportedMeshes(controller.get()).find(model=>model.id===modelSelect.value);
    const nodeId = nodeSelect.value || undefined;
    return {model,nodeId,placement:nodeId ? model?.placements.find(entry=>entry.nodeId===nodeId) : model};
  }

  function fillPose(pose) {
    for (const [field,values] of [[translation,pose.positionM],[rotation,pose.rotationRad],[scale,pose.scale]]) {
      field.inputs.forEach((input,index)=>{input.value = String(values[index]);});
    }
  }

  function presetPose(model,nodeId,mount=false) {
    return !mount && nodeId ? layer.sourcePose(model.id,nodeId) ?? identityMeshPose() : identityMeshPose();
  }

  function refresh({force=false}={}) {
    if (disposed) return;
    const project = controller.get();
    const models = listImportedMeshes(project);
    selectOptions(modelSelect,models.map(model=>[model.id,model.name]));
    const {model} = selection();
    selectOptions(nodeSelect,[['',tr('整个模型','Whole model')],...(model?.nodes ?? []).map(node=>[node.id,node.name])]);
    const {nodeId,placement} = selection();
    const info = layer.presentation().find(entry=>entry.id===model?.id);
    const configuredBodies = new Set([
      ...layer.bodyIds(),...(project.system?.plant?.bodies ?? []).map(body=>body.id),
      ...(placement?.mount ? [placement.mount.bodyId] : []),
    ]);
    selectOptions(mountSelect,[['',tr('不挂载','Unmounted')],...[...configuredBodies].map(id=>[id,id])]);
    const key = JSON.stringify([model?.id,nodeId,placement,info?.status]);
    if (force || (!draftContext && key !== initialKey)) {
      mountSelect.value = placement?.mount?.bodyId ?? '';
      if (model) fillPose(placement?.pose ?? presetPose(model,nodeId,!!placement?.mount));
      draftContext = null;
      initialKey = key;
    }
    const placed = layer.presentation().some(entry=>entry.placed);
    openFile.disabled = busy;
    form.hidden = !model;
    preview.disabled = !placed;
    returnToDevice.hidden = !sceneView.importedMeshPreview;
    for (const control of form.elements) control.disabled = busy;
    const waitingForBody = placement?.mount && !layer.bodyIds().includes(placement.mount.bodyId);
    status.textContent = message || (info?.error ?? (waitingForBody
      ? tr('等待挂载刚体的位姿。','Waiting for the mounted body pose.')
      : info?.status==='ready'
      ? tr(info.statistics.nodeCount+' 个命名部件',info.statistics.nodeCount+' named parts')
      : info?.status==='loading' ? tr('正在读取模型…','Reading mesh…')
      : !model ? tr('选择本地 GLB 文件添加到项目。','Choose a local GLB file to add to the project.') : ''));
  }

  function useDraft() { draftContext ??= controller.getContext(); }
  function report(error) { message = error.message;onError(error);refresh(); }
  const onSelect = () => {message='';draftContext=null;refresh({force:true});};

  choose.addEventListener('change',async()=>{
    const file = choose.files[0];
    choose.value = '';
    if (!file || busy) return;
    const expected = controller.getContext();
    const project = controller.get();
    message = tr('正在导入模型…','Importing mesh…');
    busy = true;
    refresh();
    try {
      const result = importMesh
        ? await importMesh(file,{expected})
        : await prepareImportedMesh({file,project,store});
      if (disposed) return;
      if (result.operations) controller.apply(result.operations,{expected});
      modelSelect.value = result.model.id;
      nodeSelect.value = '';
      draftContext = null;
      message = '';
      refresh({force:true});
    } catch (error) {
      if (!disposed) report(error);
    } finally {
      busy = false;
      refresh();
    }
  });

  async function edit(update) {
    const expected = draftContext ?? controller.getContext();
    try {
      const result = editMesh
        ? await editMesh(update,{expected})
        : editImportedMesh(controller.get(),update);
      if (result.operations) controller.apply(result.operations,{expected});
      message = tr('已更新模型位姿。','Model pose saved.');
      draftContext = null;
      refresh({force:true});
    } catch (error) { report(error); }
  }

  form.addEventListener('submit',event=>{
    event.preventDefault();
    const {model,nodeId} = selection();
    if (!model || !form.reportValidity()) return;
    const values = group => group.inputs.map(input=>input.valueAsNumber);
    void edit({id:model.id,nodeId,pose:{positionM:values(translation),rotationRad:values(rotation),scale:values(scale)},
      mount:mountSelect.value ? {bodyId:mountSelect.value} : null});
  });
  for (const {inputs} of [translation,rotation,scale]) {
    for (const input of inputs) input.addEventListener('input',useDraft);
  }
  mountSelect.addEventListener('change',()=>{
    const {model,nodeId} = selection();
    if (!model) return;
    useDraft();
    fillPose(presetPose(model,nodeId,!!mountSelect.value));
  });
  modelSelect.addEventListener('change',()=>{nodeSelect.value='';onSelect();});
  nodeSelect.addEventListener('change',onSelect);
  reset.addEventListener('click',()=>{
    const {model,nodeId} = selection();
    if (model) void edit({id:model.id,nodeId,pose:null,mount:null});
  });
  remove.addEventListener('click',async()=>{
    const {model} = selection();
    if (!model) return;
    const expected = controller.getContext();
    try {
      const result = removeMesh ? await removeMesh(model.id,{expected}) : removeImportedMesh(controller.get(),model.id);
      if (result.operations) controller.apply(result.operations,{expected});
      message = '';
      draftContext = null;
      refresh({force:true});
    } catch (error) { report(error); }
  });
  openFile.addEventListener('click',()=>choose.click());
  preview.addEventListener('click',()=>{
    sceneView.setImportedMeshPreview(true);
    showPreview?.('imported');
    refresh();
  });
  returnToDevice.addEventListener('click',()=>{
    sceneView.setImportedMeshPreview(false);
    showPreview?.('device');
    refresh();
  });
  refresh();
  return {refresh,dispose(){disposed=true;section.remove();}};
}
