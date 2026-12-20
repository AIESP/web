import {assertProjectContext,projectError} from '../project.js';

// History is deliberately scoped to local parametric editor operations.
// A record contains just the affected assembly, never firmware, imported
// assets or a whole-project snapshot. Use the same fence as input drafts.
export function createPartHistory(controller){
  const back=[],forward=[];
  let fence=null,writing=false;
  function check(){
    if(!writing&&fence&&!controller.canKeepModelDraft(fence)){
      back.length=forward.length=0;fence=null;
    }
  }
  function apply(models,expected){
    writing=true;
    try{
      const result=controller.apply([{type:'set',field:'models',value:models}],{expected});
      fence=result.context;
    }finally{writing=false;}
  }
  function edit(modelId,models,expected){
    check();
    assertProjectContext(controller.getContext(),expected);
    const previous=controller.get().models??[],index=previous.findIndex(m=>m.id===modelId);
    const before=previous[index],after=models.find(m=>m.id===modelId);
    apply(models,expected);
    if(JSON.stringify(before)===JSON.stringify(after))return;
    back.push({modelId,before,after,index:index<0?models.length-1:index});
    if(back.length>20)back.shift();
    forward.length=0;
  }
  function step(redo=false){
    check();
    const from=redo?forward:back,to=redo?back:forward,entry=from.at(-1);
    if(!entry||writing)throw projectError('MODEL_HISTORY_UNAVAILABLE','There is no matching model edit to restore.');
    const {modelId,index}=entry,next=redo?entry.after:entry.before;
    const expected=controller.getContext(),models=controller.get().models.filter(m=>m.id!==modelId);
    if(next)models.splice(index,0,next);
    apply(models,expected);
    from.pop();to.push(entry);
    return next?.id;
  }
  return {edit,step,state(){
    check();
    return {undo:!writing&&back.length>0,redo:!writing&&forward.length>0};
  }};
}
