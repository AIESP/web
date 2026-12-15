import {ROUND_DEVICE,CASE_LIMITS,caseSettings} from './round-case.js';

// Opening this panel has no storage effect. Only Create makes a new
// assembly, using the same guarded transaction as a hand-added part.
export function createCaseBuilder({el,button,tr,en,options,field,number,models,controller,showPreview,report,created}){
  const root=el('details','','v3-case-builder');
  const title=el('summary',tr('圆形外壳与挂耳','Round case and lugs'));
  const destination=el('select'),inputs={},grid=el('div','','v3-part-controls');
  const labels={diameterMm:tr('机身直径','Body Ø'),depthMm:tr('机身厚度','Body depth'),
    clearanceMm:tr('单侧间隙','Clearance'),wallMm:tr('壁厚','Wall'),boreMm:tr('挂绳孔径','Eye Ø')};
  for(const [key,[min,max,initial]] of Object.entries(CASE_LIMITS)){
    const control=number();inputs[key]=control;
    control.min=min;control.max=max;control.value=initial;control.required=true;
    grid.append(field(labels[key]+' · mm',control));
  }
  const note=el('p','','helper'),measure=el('p','','v3-case-dimensions'),error=el('p','','helper v3-case-error');
  const create=button('创建外壳','Create case'),cancel=button('取消','Cancel'),row=el('div','','v3-mesh-actions');
  const inspect=button('查看预览','Inspect preview');
  create.classList.add('v3-primary');row.append(create,inspect,cancel);
  error.setAttribute('role','status');
  root.append(title,field(tr('装配方式','Placement'),destination),note,grid,measure,error,row,
    el('p',tr('创建后可逐件编辑。各件尚未合并，实际配合与承重需另行验证。','Edit individual parts after creation. Parts remain separate. Fit and strength have not been tested.'),'helper'));
  let context=null,lastHost=null,disabled=false,hasDraft=false;
  const read=()=>({...Object.fromEntries(Object.entries(inputs).filter(([,node])=>!node.disabled).map(([key,node])=>[key,node.valueAsNumber])),
    ...(destination.value==='host'?{productId:ROUND_DEVICE}:{})});
  function update(fit=false){
    if(!root.open){models.clearCasePreview();context=null;return;}
    context??=controller.getContext();
    const watch=destination.value==='host';
    for(const key of ['diameterMm','depthMm'])inputs[key].closest('label').hidden=inputs[key].disabled=watch;
    note.textContent=watch?tr('按 Ø52 × 15.6 mm 预留机身，侧壁避开按键和底部接口。','Ø52 × 15.6 mm body. Side walls leave openings at buttons and ports.')
      :tr('独立圆壳按整圈生成，未预留设备接口。','Detached circular wall with no port cutouts.');
    let problem='',shown=false;
    if(hasDraft)problem=tr('请先保存或撤销部件输入。','Save or revert part inputs first.');
    else if(!controller.canKeepModelDraft(context))problem=tr('项目已更新。请收起并重新打开模板，核对后再创建。','Project updated. Close and reopen this template before creating.');
    else try{
      const input=read(),{diameterMm,clearanceMm,wallMm}=caseSettings(input,en);
      shown=models.previewCase(input,fit);
      measure.textContent=tr('外径 ','Outer Ø ')+Number((diameterMm+2*(clearanceMm+wallMm)).toFixed(3))+' mm · '+
        (shown?tr('预览中，未保存','Preview, not saved'):tr('预览不可用','Preview unavailable'));
    }catch(cause){problem=cause.message;}
    if(problem)models.clearCasePreview();
    measure.hidden=!!problem;error.hidden=!problem;error.textContent=problem;
    inspect.disabled=!shown;
    create.disabled=disabled||!!problem;
  }
  root.addEventListener('toggle',()=>{
    if(root.open&&!hasDraft)showPreview?.('models',{reveal:false});
    update(true);
  });
  root.addEventListener('input',event=>update([destination,inputs.diameterMm,inputs.depthMm].includes(event.target)));
  inspect.addEventListener('click',()=>{
    showPreview?.('models');
    update(true);
  });
  cancel.addEventListener('click',()=>{root.open=false;update();});
  create.addEventListener('click',()=>{
    update();
    if(create.disabled||!root.open)return;
    const input=read();
    try{
      root.open=false;update();
      const model=models.addCase(input);
      created(model);
    }catch(cause){report(cause);}
  });
  return {root,refresh(project,{busy,draft,visible}){
    const watch=project.scene?.productId===ROUND_DEVICE;
    if(watch!==lastHost){
      options(destination,[...(watch?[['host',tr('装到 StopWatch','Fit StopWatch')]]:[]),
        ['free',tr('新建独立装配','New assembly')]],watch?'host':'free');
      destination.closest('label').hidden=!watch;
      lastHost=watch;
    }
    disabled=busy;hasDraft=draft;
    if(!visible){models.clearCasePreview();return;}
    update();
  }};
}
