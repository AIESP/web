import {createModelSteps} from './model-steps.js';
import {taskFocus,modelObjective,requestsSketchStl} from './tool-discovery.js';

// Suggest groups using *authored* labels on the current mesh. A hint never
// adds a node to a call. Narrow, ambiguous or negative requests get no group.
function groupFor(prompt,models){
  const request=prompt.toLowerCase();
  if(!Array.isArray(models)||/不要|除外|除了|仅|只|左|右|不改|保留|以及|分别|[和与、]|[?？]|\b(left|right|except|only|not|and|how|can)\b/.test(request))return null;
  const groups=[];
  for(const model of models){
    if(!Array.isArray(model.colorParts)||model.nextOffset!=null)continue;
    const parts=model.colorParts.map(part=>({id:part.nodeId,label:String(part.name??'').toLowerCase().replace(/^(?:[左右]|(?:left|right) +)/,'')}));
    // A longer exact label in the request wins over a shorter prefix.
    const literal=parts.filter(p=>request.includes(p.id.toLowerCase()));
    if(literal.length)return null;
    const labels=[...new Set(parts.map(p=>p.label).filter(s=>s.length>=2&&request.includes(s)))];
    const names=labels.filter(s=>!labels.some(other=>other!==s&&other.startsWith(s)));
    if(names.length>1)return null;
    if(names.length)groups.push({id:model.id,nodeIds:parts.filter(p=>p.label.startsWith(names[0])).map(p=>p.id)});
  }
  return groups.length===1?groups[0]:null;
}

// Check unambiguous literals, not subjective names like "warm yellow".
function materialCheck(prompt){
  const colors=prompt.match(/#[0-9a-f]{6}(?:[0-9a-f]{2})?\b/ig)??[];
  const hex=colors.length===1?colors[0].toLowerCase():null;
  const color=!!hex||/配色|上色|改色|换色|颜色|[蓝绿红黄黑白灰青橙紫粉]色|colou?r|paint/i.test(prompt);
  const number=/(?:不透明度|opacity)\s*(?:设为|设置为|改为|设成|to|=|:|：)?\s*(0?\.\d+|\d+)(%?)/i.exec(prompt);
  const opacity=hex?.length===9?parseInt(hex.slice(7),16)/255:/半透明/.test(prompt) ? .5 :
    number?Number(number[1])/(number[2]?100:1):null;
  return (part,opacityOnly)=>{
    if(!part||color&&opacityOnly)return false;
    if(hex&&(part.effectiveColor??part.color)?.toLowerCase()!==hex.slice(0,7))return false;
    const alpha=part.effectiveOpacity??part.opacity;
    return opacity==null||Number.isFinite(alpha)&&Math.abs(alpha-opacity)<1/255;
  };
}

// Validate the browser request, never claim that the OS wrote a file.
// Reconstruct this evidence from the same receipts when resuming a task.
function stlReview(prompt){
  const seen=new Set();
  const key=(model,part)=>JSON.stringify([model,part]);
  const explicitId=prompt.match(/\bpartId\s*[:=]\s*["']?([\w.-]+)|\b(part-\d+)\b/i);
  const wanted=explicitId?.[1]??explicitId?.[2];
  const model=prompt.match(/\bmodelId\s*[:=]\s*["']?([\w.-]+)/i)?.[1];
  let accepted;
  return {
    get file(){return accepted;},
    record({name,ok,stage,value:v}){
      if(!ok||!v)return;
      if(name==='model_part_read'&&stage==='executed'){
        for(const p of v.part?[v.part]:v.parts??[])
          if(p.shape==='extrusion')seen.add(key(v.modelId??v.id,p.id));
      }
      if(name?.startsWith('model_')&&stage==='applied'){
        // A later edit invalidates evidence about the previous mesh.
        accepted=undefined;
        seen.clear();
      }
      if(name==='model_part_stl'&&stage==='accepted'&&v.modelId&&v.partId&&
          seen.has(key(v.modelId,v.partId))&&(!wanted||wanted===v.partId)&&(!model||model===v.modelId)&&
          v.units==='mm'&&v.filename==='aiesp-'+v.partId+'-mm.stl'&&Number.isSafeInteger(v.triangleCount)&&
          v.triangleCount>0&&v.bytes===84+50*v.triangleCount)accepted=v.filename;
    },
  };
}

export function createPartReview(prompt,controller){
  const focus=taskFocus(prompt);
  prompt=modelObjective(prompt);
  const stl=!focus.readOnly&&!focus.source&&requestsSketchStl(prompt)?stlReview(prompt):null;
  if(!focus.color&&!focus.create&&!focus.resize&&!stl)return null;
  const explicit=!/[?？]|如何|怎么|不要|不改|先别|只读|只看|\b(how|can|could|without|don't|not)\b/i.test(prompt)&&
    (focus.create||focus.resize||/改成|改为|换成|改色|上色|涂成|设为|设置为|\b(recolou?r|repaint|change|paint|set)\b/i.test(prompt));
  const steps=createModelSteps(prompt,controller,focus.create,focus.resize);
  const matches=materialCheck(prompt);
  const literal=!steps.ordered&&(prompt.match(/#[0-9a-f]{6}(?:[0-9a-f]{2})?\b/ig)??[]).length===1;
  let group,attempted=false,applied=false;
  const saved=new Set(),hints=new Map();
  return {
    // “Do not overwrite existing parts” must never turn an addition
    // into an upsert. Presentation hints are not an authorization check.
    creating:focus.create,
    createdHere:steps.createdHere,
    contradicts:steps.contradicts,
    get downloadMissing(){return !!stl&&!stl.file;},
    get requestedFile(){return stl?.file;},
    get verifiedRead(){return !this.unconfirmed&&steps.verifiedRead;},
    explain(tr){
      if(this.downloadMissing)return tr('没有核对到读回后发起的单件 STL 下载。请在“模型”中选择已保存的草图拉伸件，再点“导出部件 STL”。','No confirmed STL request after reading this part. Select the saved extrusion in Models and choose Export part STL.');
      if(literal&&!applied)return tr('保存回执未确认指定色值，请核对部件。','The save receipt did not confirm the requested color.');
      return steps.explain(tr);
    },
    record(result){
      if(!result)return;
      stl?.record(result);
      steps.record(result);
      this.observe(result);
      // Keep previously sent messages stable for prefix caching.
      const groupHint=result.ok&&['model_context','model_mesh_color'].includes(result.name)&&this.missing;
      const next=result.ok&&result.stage==='applied'&&result.name?.startsWith('model_')&&steps.pending();
      if(groupHint||next)hints.set(result.requestId,{
        ...(groupHint?{matchingPartsWithoutReceipt:groupHint}:{}),...(next?{nextPartCheck:next}:{})});
    },
    hintFor(requestId){return hints.get(requestId);},
    observe(result){
      if(result.name==='model_context'&&result.ok&&focus.color&&!group)group=groupFor(prompt,result.value?.models);
      if(!['model_part_set','model_save','model_case_create','model_extrude','model_part_pattern','model_mesh_edit','model_mesh_color'].includes(result.name))return;
      attempted=true;
      if(!result.ok||result.stage!=='applied')return;
      if(focus.create&&!['model_save','model_part_set','model_case_create','model_extrude','model_part_pattern'].includes(result.name))return;
      if(!focus.color&&!literal){applied=true;return;}
      const value=result.value;
      const parts=['model_mesh_color','model_part_pattern'].includes(result.name)?value?.parts:result.name==='model_mesh_edit'?[value]:
        ['model_part_set','model_extrude'].includes(result.name)?[value?.part]:value?.model?.parts;
      if(!Array.isArray(parts)||!parts.length)return;
      // Ordered steps are checked against their own per-step swatches.
      const match=part=>steps.ordered||matches(part,value?.opacityOnly);
      applied=parts.every(match);
      if(group&&group.id===value?.id){
        for(const part of parts){
          if(match(part))saved.add(part.nodeId);
          else saved.delete(part.nodeId);
        }
      }
    },
    get missing(){
      if(!group)return null;
      const nodeIds=group.nodeIds.filter(id=>!saved.has(id));
      return nodeIds.length?{id:group.id,nodeIds}:null;
    },
    get unconfirmed(){return this.downloadMissing||(explicit||attempted||steps.ordered&&!focus.readOnly)&&(!applied||!!this.missing||!!steps.pending());},
  };
}

// Only enrich the outgoing request. Keep the authoritative receipt, arguments,
// persisted conversation and UI intact. No inferred values become actions.
export function partAdvice(request,review){
  if(!review)return request;
  const messages=request.messages.map(message=>{
    if(message.role!=='tool'||message.isError||!message.name?.startsWith('model_'))return message;
    let receipt;
    try{receipt=JSON.parse(message.content);}catch{return message;}
    const hints=review.hintFor(receipt?.requestId);
    if(!hints||!receipt||typeof receipt!=='object'||Array.isArray(receipt))return message;
    return {...message,content:JSON.stringify({...receipt,...hints})};
  });
  return {...request,messages};
}
