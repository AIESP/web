import {shapeIntent,missingGeometry,requestedDimensions,missingDimension} from './part-intent.js';
import {SHAPE_FIELDS,localDimensions} from '../models/part-shapes.js';
import {partSelection,selectParts} from './part-selection.js';

// Review only explicit requests. A single swatch, a list of two differently
// coloured parts or a question about a binding is not a sequence of edits.
const colors={红:'#ff0000',red:'#ff0000',蓝:'#0000ff',blue:'#0000ff',绿:'#00ff00',green:'#00ff00',
  黄:'#ffff00',yellow:'#ffff00',黑:'#000000',black:'#000000',白:'#ffffff',white:'#ffffff'};
const newObject=/(?:创建|新建|建立|生成|建一个|建个|新增|添加|增加|做个|做一|制作|\b(?:create|make|add|build)\b)/i;
const order=/(?:然后|接着|再|随后|最后|后(?!腿|轮|臂|侧|门|方|面|柱)|→|->|\bthen\b|\bfinally\b)/i;
const direction=/(?:[左右](?:前|后)?(?:腿|轮|臂|侧|门|脚|柱)|\b(?:left|right)\b)/i;
function orderedColors(prompt){
  const steps=[];
  let end=0,selection=null;
  for(const match of prompt.matchAll(/#[a-f\d]{6}(?:[a-f\d]{2})?\b|[红蓝绿黄黑白]色?|\b(?:red|blue|green|yellow|black|white)\b/ig)){
    const between=prompt.slice(end,match.index);
    const literal=match[0].toLowerCase(),color=colors[literal.replace(/色$/,'')]??literal;
    if(steps.length===2&&selection&&color===steps[0]&&/(?:保持|保留|仍[为是]|remain|stay|keep)/i.test(between)){
      end=match.index+match[0].length;
      continue;
    }
    const changeAfterCreation=newObject.test(prompt.slice(0,end))&&/(?:修)?改[成为]|换[成为]/.test(between);
    if(steps.length&&(newObject.test(between)||direction.test(between)&&direction.test(prompt.slice(0,end))))return null;
    if(!steps.length||order.test(between)||changeAfterCreation){
      if(steps.length===1)selection=partSelection(prompt.slice(0,end),between);
      steps.push(color);
    }else if(literal.startsWith('#')&&/^[\s（(:：]*$/.test(between)){
      steps[steps.length-1]=literal; // e.g. 红色 (#DC143C)
    }else if(color!==steps.at(-1))return null;
    end=match.index+match[0].length;
  }
  if(steps.length<2)return null;
  if(selection&&steps.length>2)selection={ambiguous:true};
  return {sequence:steps,selection};
}

export function modelPlan(prompt){
  const {sequence=[],selection=null}=orderedColors(prompt)??{};
  const clauses=prompt.split(/[,，。；;!?？！\n]/);
  const readBack=clauses.some(s=>/(?:读回|回读|重新读取|读取(?:保存后|最终)|read(?:\s+(?:it|the (?:model|part)))?[ -]back|re-?read\b)/i.test(s)&&
    !/(?:不要|无需|不用|不必|不需要|不|skip |without )\s*(?:再)?(?:读回|回读|重新读取|read[ -]?back)/i.test(s));
  let binding=null;
  for(const clause of clauses){
    const request=clause.split(/是否|有没有|检查|查看|报告|说明|确认|\bwhether\b/i)[0];
    if(/(?:不要|无需|不必|不|取消)绑定(?:到)?(?:当前|所选)?(?:产品|设备|主控)|独立(?:的)?(?:模型|部件|支架)|\b(?:independent|unbound) (?:model|part)\b/i.test(request))binding='independent';
    else if(/(?<![未已])(?:绑定|挂到|安装到)(?:到)?(?:当前|所选)?(?:的)?(?:产品|设备|主控)|\b(?:attach|bind)\b.{0,20}\b(?:product|device|controller)\b/i.test(request))binding='product';
  }
  return {sequence,selection,readBack,binding};
}

function matchesColor(part,color){
  return (part.effectiveColor??part.color)?.toLowerCase()===color.slice(0,7)&&
    (color.length===7||Math.abs((part.effectiveOpacity??part.opacity??1)-parseInt(color.slice(7),16)/255)<1/255);
}

// Parametric receipts carry normalized, parent-local values. Validating an
// assembly again can change the last bits of a unit quaternion.
function sameProfile(a,b){
  if(a===b)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
  const keys=Object.keys(a);
  return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&sameProfile(a[k],b[k]));
}
function sameGeometry(a,b){
  return a.shape===b.shape&&a.parentId===b.parentId&&a.finish===b.finish&&
    SHAPE_FIELDS.every(k=>k==='profile'?sameProfile(a[k],b[k]):a[k]===b[k])&&['sizeM','positionM','rotation'].every(field=>{
    const v=a[field],w=b[field];
    return v===w||Array.isArray(v)&&v.length===w?.length&&v.every((n,i)=>Math.abs(n-w[i])<1e-12);
  });
}

// The only source of part identity and material is the successful tool
// receipt. A model's arguments or summary are never evidence of execution.
function receiptParts({name,stage,value:v}){
  if(!v)return;
  const read=stage==='executed';
  if(read&&name==='model_mesh_inspect')return {id:v.id,parts:v.nodes,mesh:true,read};
  if(!read&&name==='model_mesh_color')return {id:v.id,parts:v.parts,mesh:true,opacityOnly:v.opacityOnly};
  if(!read&&name==='model_mesh_edit'&&v.nodeId)return {id:v.id,parts:[v],mesh:true,opacityOnly:v.effectiveColor===undefined};
  const partResult=read?name==='model_part_read':['model_part_set','model_part_pattern','model_extrude'].includes(name);
  const model=partResult?v:!read&&['model_save','model_case_create'].includes(name)?v.model:null;
  if(!model)return;
  const mount=model.mount??model.frame?.mount;
  return {id:model.modelId??model.id,parts:model.part?[model.part]:model.parts,read,
    productId:model.productId??null,bodyId:mount?.bodyId??null,created:v.created===true};
}

export function partEvidence(result,tr){
  const rec=result?.ok&&['applied','executed'].includes(result.stage)&&receiptParts(result);
  if(!rec||rec.mesh||!rec.parts?.length)return '';
  const label=rec.parts.length===1?rec.parts[0].id:tr(rec.parts.length+' 个部件',rec.parts.length+' parts');
  const colors=new Map();
  for(const part of rec.parts){
    if(!/^#[a-f\d]{6}$/i.test(part.color)){colors.clear();break;}
    const color=part.color.toUpperCase();
    if(!colors.has(color))colors.set(color,[]);
    colors.get(color).push(part.id);
  }
  const swatch=colors.size===1?colors.keys().next().value:null;
  const groups=colors.size>1?[...colors].map(([color,ids])=>({color,ids})):[];
  const binding=rec.bodyId?tr('安装到刚体 ','Body mount ')+rec.bodyId:rec.productId?tr('绑定产品 ','Product ')+rec.productId:
    tr('独立模型，未绑定产品','Independent model, no product link');
  let dimensions='';
  if(rec.parts.length===1&&rec.parts[0].sizeM?.length===3&&['roundedBox','ring','extrusion'].includes(rec.parts[0].shape)){
    dimensions=localDimensions(rec.parts[0],tr);
  }else if(result.name==='model_case_create'){
    const wall=rec.parts.find(p=>p.id==='rear-band'),eye=rec.parts.find(p=>p.id==='eye');
    if(wall?.shape==='ring'&&eye?.shape==='ring'){
      const mm=n=>Number((n*1000).toFixed(5));
      dimensions=tr('外径 ','Outer Ø ')+mm(wall.sizeM[0])+' mm · '+tr('壁厚 ','Wall ')+mm(wall.wallM)+' mm · '+
        tr('挂绳孔径 ','Eye Ø ')+mm(eye.sizeM[0]-2*eye.wallM)+' mm';
    }
  }
  return {label:rec.id+' / '+label,swatch,groups,binding,dimensions};
}

// Require a read from an earlier model turn before overwriting existing
// data. A sibling call in the same reply could not have seen its result.
// Use core-issued task/turn IDs, including on resume. Never trust call IDs.
export function hasPartRead(checkpoint,requestId,modelId,partId){
  const prefix=checkpoint?.config?.taskId+':tool:';
  const turn=id=>typeof id==='string'&&id.startsWith(prefix)?Number(/^(\d+):/.exec(id.slice(prefix.length))?.[1]):NaN;
  const current=turn(requestId);
  return checkpoint?.toolReceipts?.some(({requestId:prior,result})=>{
    if(!(turn(prior)<current)||result?.name!=='model_part_read'||!result.ok||result.stage!=='executed')return false;
    const value=result.value;
    if(value?.id===modelId&&Array.isArray(value.parts))return !partId||value.parts.some(p=>p.id===partId);
    return !!partId&&value?.modelId===modelId&&value.part?.id===partId;
  })===true;
}

export function createModelSteps(prompt,controller,creating=false,resize=false){
  const dimensions=creating||resize?requestedDimensions(prompt):[];
  const goal=creating||resize?shapeIntent(prompt):null;
  const intent=creating?goal:goal?.extrusion?{...goal,edit:true}:null,patterns=[];
  let reference;
  function bodySize(v){
    const size=v?.selectedCatalogDimensionsMm??v?.dimensionsMm;
    if(!Array.isArray(size)||size.length!==3||!size.every(Number.isFinite))return;
    if(controller?.productId&&v.productId!==controller.productId||controller?.controllerId&&v.controllerId!==controller.controllerId)return;
    return size;
  }
  const {sequence,selection,readBack,binding}=modelPlan(prompt);
  const required=sequence.length>0||readBack||binding!==null||!!intent||dimensions.length>0;
  const targets=new Map(),createdModels=new Set(),before=new Map();
  let inventory;
  const key=(id,partId)=>JSON.stringify([id,partId]);
  function forget(id,partId){
    if(!partId)createdModels.delete(id);
    for(const [k,item] of targets)if(id===item.id&&(!partId||partId===item.partId))targets.delete(k);
  }
  function record(result){
    if(!result?.ok||!['applied','executed'].includes(result.stage))return;
    const {name,value:v}=result;
    if(name==='model_context'&&result.stage==='executed')reference=bodySize(v);
    if(result.stage==='applied'){
      if(name==='model_remove')return forget(v.id);
      if(name==='model_part_remove')return forget(v.modelId,v.removedModel?undefined:v.partId);
    }
    const rec=receiptParts(result);
    if(!rec?.id||!Array.isArray(rec.parts))return;
    const {id,productId,bodyId,mesh,read,created}=rec;
    if(name==='model_part_pattern'&&created)patterns.push({id,mode:v.mode,parts:rec.parts.map(p=>p.id)});
    if(!read&&selection&&readBack)for(const item of targets.values())if(item.id===id)item.read=false;
    if(name==='model_save'||name==='model_case_create'||name==='model_extrude'&&created){
      if(selection&&!inventory)inventory=rec.parts.map(p=>key(id,p.id));
      // A full replacement cannot inherit history from removed parts.
      if(created){forget(id);createdModels.add(id);}
      for(const item of targets.values())if(item.id===id&&!rec.parts.some(p=>p.id===item.partId))forget(id,item.partId);
    }
    for(const part of rec.parts){
      const partId=part.nodeId??part.id;
      if(!partId)continue;
      const k=key(id,partId),last=targets.get(k);
      const color=part.effectiveColor??part.color;
      const geometry=mesh?null:part;
      if(read){
        if(!last){
          if(intent?.edit&&geometry?.shape==='extrusion')before.set(k,geometry);
          continue;
        }
        last.read=last.mesh===mesh&&(mesh||sameGeometry(last.geometry,part))&&last.color===color&&last.productId===productId&&last.bodyId===bodyId&&
          last.opacity===(part.effectiveOpacity??part.opacity??1);
        continue;
      }
      const track={id,partId,mesh,productId,bodyId,color,geometry,original:before.get(k),reference:bodySize(v.reference)??last?.reference,opacity:part.effectiveOpacity??part.opacity??1,
        created:created||!!last?.created,step:last?.step??0,read:false};
      if(sequence.length){
        if(selection){
          track.firstMatches=last?.firstMatches??matchesColor(part,sequence[0]);
          track.unchanged=last?last.unchanged&&last.color===track.color&&last.opacity===track.opacity:true;
        }
        if(!rec.opacityOnly&&sequence[track.step]&&matchesColor(part,sequence[track.step]))track.step++;
        else if(!track.step||!matchesColor(part,sequence[track.step-1]))track.step=0;
      }
      targets.set(k,track);
    }
  }
  const bound=item=>!!item.productId&&!item.bodyId;
  function missing(item){
    if(binding==='product'&&(!bound(item)||controller?.productId&&item.productId!==controller.productId))return {bind:'product'};
    if(binding==='independent'&&(item.productId||item.bodyId||item.mesh))return {bind:'independent'};
    if(readBack&&!item.read)return {read:item.mesh?'model_mesh_inspect':'model_part_read'};
    return null;
  }
  function pending(){
    if(!required)return null;
    if(!targets.size)return {write:true};
    if(inventory&&(inventory.length!==targets.size||inventory.some(k=>!targets.has(k))))return {scope:true};
    const items=inventory?inventory.map(k=>targets.get(k)):[...targets.values()];
    const measure=missingDimension(dimensions,items,intent);
    if(measure)return measure;
    const shape=missingGeometry(intent,items,patterns,dimensions,reference);
    if(shape)return shape;
    const subset=selection&&selectParts(selection,items);
    if(selection&&!subset)return {scope:true};
    // Finish the requested colour changes before suggesting a final read.
    // A missing preservation check must never prompt a broader repaint.
    for(const item of items){
      const {id,partId}=item;
      if(subset&&!subset.chosen.has(item)){
        if(!item.unchanged||subset.group.has(item)&&!item.firstMatches)return {id,partId,preserve:true};
        continue;
      }
      if(item.step<sequence.length)return {id,partId,save:sequence[item.step]};
      if(subset&&!item.firstMatches)return {id,partId,initial:true};
    }
    for(const item of items){
      const next=missing(item);
      if(next?.read&&subset&&!item.mesh&&items.length>1)return {id:item.id,read:next.read};
      if(next)return {id:item.id,partId:item.partId,...next};
    }
    return null;
  }
  return {
    record,pending,ordered:sequence.length>0,
    createdHere:(id,partId)=>partId?targets.get(key(id,partId))?.created===true:createdModels.has(id),
    contradicts(output){
      const items=[...targets.values()].filter(t=>!t.mesh);
      if(!items.length)return false;
      if(items.every(bound)&&/(?:未|没(?:有)?|不)绑定(?:到)?(?:任何|当前)?(?:产品|设备|主控)|\b(?:unbound|not (?:bound|linked|attached) to (?:a |the )?(?:device|product))\b/i.test(output))return true;
      if(items.every(t=>!bound(t))&&/已(?:经)?(?:成功)?绑定(?:到)?(?:当前|所选)?(?:产品|设备|主控)/.test(output))return true;
      return items.some(t=>!t.read)&&/已(?:经)?(?:成功)?(?:读回|回读)/.test(output);
    },
    explain(tr){
      const next=pending();
      if(!next)return tr('回复与保存或读回记录不符，请核对上方回执。','The reply does not match the save or read-back receipts.');
      const label=next.id?[next.id,next.partId].filter(Boolean).join(' / ')+' · ':'';
      if(next.dimension){
        const target=next.dimension+' '+next.expected+' '+next.unit;
        return (next.partId?next.partId+' · ':'')+tr('未确认目标尺寸为 ','Unconfirmed target ')+target+
          (Number.isFinite(next.actual)?tr('，保存值为 ','. Saved value ')+next.actual+' '+next.unit:'');
      }
      if(next.pattern)return tr('未确认用指定方式创建了相应数量的副本。请核对原件和副本。','The saved copies do not confirm the requested pattern and count. Check the original and copies.');
      if(next.reference)return tr('未能按当前主控的目录尺寸核实草图。请检查机身宽、高、厚度和尺寸来源。','The body dimensions were not confirmed against the selected controller catalog.');
      if(next.cuts!==undefined)return tr('保存的开孔数量、形状或对称关系未能通过核对。请检查孔组。','The cut count, shape or symmetry was not confirmed. Check the saved cut groups.');
      if(next.shape)return tr('保存记录未确认所需形状，请核对部件和尺寸。','The saved parts do not confirm the requested shape. Check the part geometry and dimensions.');
      if(next.scope)return tr('无法确认要改色的部件范围，请核对部件 ID 和数量。','Check which part IDs and how many parts should change.');
      if(next.preserve)return label+tr('未确认其他部件保留了指定的初始颜色。','The other parts may not have kept their initial colors.');
      if(next.initial)return label+tr('初次保存的颜色与要求不符。','The first saved color differs from the request.');
      if(next.save){
        const readMissing=readBack&&!targets.get(key(next.id,next.partId))?.read;
        const shade=next.save.toUpperCase();
        return label+tr('缺少按顺序保存 '+shade+' 的记录。','Missing ordered save for '+shade+'.')+
          (readMissing?tr('尚未读回最终结果。',' No matching final read-back.'):'');
      }
      if(next.read)return label+tr('最后一次保存后未读回相同结果。','No matching read-back after the last save.');
      if(next.bind)return label+(next.bind==='product'?tr('未确认绑定到当前产品。','Link to the current product unconfirmed.'):tr('未确认是独立模型。','Independent placement unconfirmed.'));
      return tr('没有可核对的部件写入记录。','No part write receipt to verify.');
    },
    get verifiedRead(){return readBack&&targets.size>0&&!pending();},
  };
}
