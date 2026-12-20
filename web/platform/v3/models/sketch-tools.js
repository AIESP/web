import {OUTLINES,BUILDS,MAX_CUT_GROUPS,MAX_VERTICES,extrusionPart,extrusionSettings} from './sketch-profile.js';
import {profileContours,bodyEnvelope} from './sketch-outline.js';
import {sketchAssembly} from './sketch-placement.js';
import {deviceSettings,withMode,withReference} from './sketch-draft.js';
import {upsertParametricModel} from './parametric-model.js';
import {commandOutcome} from '../commands.js';
import {projectError} from '../project.js';

const num=(minimum=.5,maximum=1000)=>({type:'number',minimum,maximum});
const str=(maxLength=64)=>({type:'string',minLength:1,maxLength});
const choice=(...values)=>({type:'string',enum:values});
const obj=(properties,required)=>({type:'object',properties,required,additionalProperties:false});
const flag={type:'boolean'};
const cut=obj({xMm:num(-500,500),yMm:num(-500,500),diameterMm:num(.2),lengthMm:num(.2),
  vertical:flag,mirrorX:flag,mirrorY:flag,suppressed:flag},['xMm','yMm','diameterMm']);
const location={modelId:str(),partId:str()};
const input=obj({...location,action:choice('create','edit'),name:str(100),plane:choice('XY','XZ','YZ'),
  fromControllerId:str(),keepBodySize:flag,
  color:{type:'string',pattern:'^#[0-9a-fA-F]{6}$'},mode:choice(...BUILDS),outline:choice(...OUTLINES),
  widthMm:num(),heightMm:num(),depthMm:num(),wallMm:num(.1,500),floorMm:num(.1),cornerMm:num(0,500),clearanceMm:num(0,100),
  pointsMm:{type:'array',items:{type:'array',items:num(-1000),minItems:2,maxItems:2},minItems:3,maxItems:MAX_VERTICES},
  holes:{type:'array',items:cut,maxItems:MAX_CUT_GROUPS},replaceHoles:flag,
  holeChange:obj({op:choice('add','edit','remove'),group:{type:'integer',minimum:1,maximum:MAX_CUT_GROUPS},
    ...cut.properties,lengthMm:{...num(.2),type:['number','null']}},['op']),
},['modelId','action']);

export function sketchReadback(part){
  if(part.shape!=='extrusion')return {};
  const {outer,inner,holes,depth,floor}=profileContours(part);
  const round=n=>Number(n.toFixed(7));
  const [w,h]=part.sizeM.map(n=>n*1000),wall=part.profile.wallMm;
  return {extrusion:extrusionSettings(part),outsideMm:[w,h,depth].map(round),
    ...(inner?{insideMm:[w-2*wall,h-2*wall,depth-floor].map(round)}:{}),
    bodyEnvelope:bodyEnvelope(part),cutCount:holes.length,suppressedGroups:part.profile.holes?.filter(h=>h.suppressed).length??0,cutDepthMm:holes.length?round(floor):0,outlineVertices:outer.points.length,
    coordinates:'local XY, centre origin, +Z opening',printabilityVerified:false};
}

function requireRead(tx,modelId,partId){
  if(tx.presentedPart&&!tx.createdHere?.(modelId,partId)&&!tx.presentedPart(modelId,partId))
    throw projectError('PART_READ_REQUIRED','Call model_part_read for this saved part in a previous turn.');
}

function modifyGroups(profile,change){
  const {op,group,...fields}=change,holes=structuredClone(profile.holes??[]);
  function invalid(detail){throw projectError('INVALID_MODEL',detail);}
  if(op==='add'){
    if(group!==undefined||holes.length>=MAX_CUT_GROUPS||fields.lengthMm===null)
      invalid('Append without a group number. Allow four groups at most.');
    holes.push(fields);
  }else{
    if(!Number.isInteger(group)||!holes[group-1])invalid('Read the existing 1-based cut group number first.');
    if(op==='remove'){
      if(Object.keys(fields).length)invalid('Only give op and group to remove one cut group.');
      holes.splice(group-1,1);
    }else{
      if(!Object.keys(fields).length)invalid('Supply changed fields for this cut group.');
      const next=Object.assign(holes[group-1],fields);
      if(fields.lengthMm===null){delete next.lengthMm;delete next.vertical;}
    }
  }
  return holes;
}

function editSettings(saved,patch,keepBodySize){
  let next=extrusionSettings(saved);
  if(patch.mode&&patch.mode!==next.mode)next=withMode(next,patch.mode);
  if(keepBodySize!==undefined){
    if(next.mode!=='tray'||!keepBodySize&&patch.clearanceMm!==undefined)
      throw projectError('INVALID_MODEL','Use keepBodySize for a tray only. Unlocking a body cannot set its clearance.');
    if(keepBodySize!==(next.clearanceMm!==undefined))next=withReference(next,keepBodySize,true);
  }
  if(patch.outline&&patch.outline!==next.outline){
    delete next.cornerMm;delete next.pointsMm;
  }
  if(patch.pointsMm){
    // Caller-supplied points drive the bounding rectangle unless an
    // explicit width or height is also supplied to scale the drawing.
    delete next.widthMm;delete next.heightMm;
  }
  return {...next,...patch};
}

function referenceBody(controller,catalog,id,patch){
  if(['widthMm','heightMm','depthMm','pointsMm'].some(k=>k in patch)||patch.outline==='polygon'||patch.mode&&patch.mode!=='tray')
    throw projectError('INVALID_MODEL','Use fromControllerId only for a tray. Omit the dimensions and points.');
  const target=controller.getTarget(id);
  const productId=target?.scene?.productId;
  const size=catalog.products.find(p=>p.id===productId)?.dimensions;
  const dimensionsMm=[size?.width,size?.height,size?.depth];
  if(size?.unit!=='mm'||!dimensionsMm.every(n=>Number.isFinite(n)&&n>=.5&&n<=1000))
    throw projectError('MODEL_DIMENSIONS_UNAVAILABLE','Read model_context or specify the measured dimensions yourself.');
  return {controllerId:id,productId,dimensionsMm};
}

export function registerSketchTools({add,controller,apply,openPanel,getModelEditor,catalog}){
  add('model_extrude','Create an independent named sketch part or edit one after model_part_read. mm only. Create needs new modelId, widthMm, heightMm, depthMm (or polygon pointsMm + depthMm). Defaults rectangle, solid, XY. tray needs wallMm and floorMm. frame needs wallMm. clearanceMm on tray means input sizes are the body. For device trays use fromControllerId from model_context on create, omit sizes. Copies catalog mm, no binding. On edit keepBodySize toggles this sizing rule. Holes cut plate or floor at centre-relative XY, lengthMm gives total slot length. mirrorX/Y reflect about x/y=0. Edit needs partId. Omit unchanged fields. Edit one group using holeChange with op=edit/remove and 1-based group or op=add and coordinates. lengthMm=null restores round. suppressed=true disables. Replacing existing holes needs replaceHoles=true. Plane only on creation.',input,(args,tx)=>{
    const {action,modelId,partId,name,color,plane,fromControllerId,keepBodySize,holeChange,replaceHoles,...patch}=args;
    const project=controller.get(),current=project.models?.find(model=>model.id===modelId);
    const created=action==='create',id=partId??'part-1',editor=getModelEditor();
    if(created&&keepBodySize!==undefined||!created&&fromControllerId!==undefined)
      throw projectError('INVALID_MODEL','fromControllerId is for creation. keepBodySize is for edits.');
    if(created&&(holeChange||replaceHoles!==undefined)||holeChange&&patch.holes||replaceHoles&&!patch.holes)
      throw projectError('INVALID_MODEL','Use holes on create. On edit choose holeChange or a full holes replacement.');
    let model,reference;
    if(created){
      if(current)throw projectError('MODEL_ID_IN_USE','Use a fresh modelId. No saved sketch was overwritten.');
      if(fromControllerId)reference=referenceBody(controller,catalog,fromControllerId,patch);
      const defaults=reference?deviceSettings(reference.dimensionsMm):{mode:'solid',outline:'rectangle'};
      if(patch.outline&&patch.outline!=='rectangle')delete defaults.cornerMm;
      const geometry=extrusionPart({...defaults,...patch});
      model=sketchAssembly({modelId,partId:id,name:name??modelId,geometry,plane,color,independentPositionM:editor?.independentPositionM});
    }else{
      const source=current?.parts?.find(p=>p.id===partId);
      if(!source||source.shape!=='extrusion')throw projectError('INVALID_MODEL','Read the saved extrusion first. Edit requires its modelId and partId.');
      if(tx.newAssembly&&!tx.createdHere?.(modelId,id))throw projectError('PART_ID_IN_USE','Use create with a new modelId. Existing parts are protected.');
      requireRead(tx,modelId,id);
      if(patch.holes&&source.profile.holes?.length&&!replaceHoles)
        throw projectError('CUT_GROUPS_PROTECTED','Use holeChange for a single group. Only replace the full list with replaceHoles=true.');
      if(holeChange)patch.holes=modifyGroups(source.profile,holeChange);
      if(plane||!name&&!color&&!Object.keys(patch).length&&keepBodySize===undefined)throw projectError('INVALID_MODEL','Provide changed dimensions, name or color. Edit the pose separately.');
      const geometry=extrusionPart(editSettings(source,patch,keepBodySize),true,source);
      const next={...source,...geometry,...(name?{name}:{}),...(color?{color}:{})};
      model={...current,parts:current.parts.map(part=>part===source?next:part)};
    }
    const saved=upsertParametricModel(project,model);
    const part=saved.model.parts.find(p=>p.id===id);
    const readback=sketchReadback(part);
    apply([{type:'set',field:'models',value:saved.models}],tx);
    openPanel('models');
    if(created)editor?.focusSelection?.({whole:true,reveal:false});
    return commandOutcome('applied',{created,modelId,part,productId:saved.model.productId??null,mount:saved.model.mount??null,...(reference?{reference}:{}),...readback});
  },{mutates:true});

  add('model_part_stl','Only on explicit request. Download one saved sketch extrusion as local binary STL, mm, Y up. Excludes children, assembly transforms and color. Checks paired edges and volume, not fabrication or fit.',obj(location,['modelId','partId']),({modelId,partId},tx)=>{
    const part=controller.get().models?.find(m=>m.id===modelId)?.parts?.find(p=>p.id===partId);
    if(part?.shape!=='extrusion')throw projectError('INVALID_MODEL','Choose a saved sketch extrusion.');
    if(tx.presentedPart&&!tx.presentedPart(modelId,partId))
      throw projectError('PART_READ_REQUIRED','Read the saved sketch using model_part_read before downloading.');
    const editor=getModelEditor();
    if(!editor?.downloadStl)throw projectError('VIEW_UNAVAILABLE','Open the model editor to download STL.');
    tx.assertCurrent();
    try{return commandOutcome('accepted',{...editor.downloadStl(part),modelId,partId});}
    catch(error){throw projectError('INVALID_STL',error.message);}
  },{capabilities:['workbench']});
}
