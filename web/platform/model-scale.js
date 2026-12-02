// Physical millimetres and uncalibrated display coordinates are distinct contracts.
export const UNCALIBRATED_MODEL_NOTICE='未校准展示 · 实机尺寸与线长未知 · 仅独立外观预览';
const displayUnit='displayUnits',calibrationKeys=['status','scope','physicalDimensionsMm','leadLengthMm','normalization'];
const coordinateNames=['size','center','outline','holes','depth','radius','tube','labelSize','labelOffset','position','bounds','offset','bodySize','uvFrom','minNormal','normalRange','minZ','maxZ','zPlanes','zTolerance'];
const aliases=new Map(coordinateNames.map(name=>[name+'DisplayUnits',name+'Mm']));
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
export function validateDisplayCalibration(value){
  if(!object(value)||Object.keys(value).some(key=>!calibrationKeys.includes(key))||value.status!=='uncalibrated'||value.scope!=='isolated-preview-only'||value.physicalDimensionsMm!==null||value.leadLengthMm!==null||typeof value.normalization!=='string'||!value.normalization.trim()||value.normalization.length>1000)throw Error('Invalid uncalibrated display scale contract');
  return value;
}
function rendererCoordinates(value){
  if(Array.isArray(value))return value.map(rendererCoordinates);
  if(!object(value))return value;
  const result={};
  for(const[key,item]of Object.entries(value)){
    if(/Mm$/.test(key))throw Error('Display geometry must not declare millimetre coordinates');
    const mapped=aliases.get(key)||key;if(Object.hasOwn(result,mapped))throw Error('Ambiguous display coordinate');result[mapped]=rendererCoordinates(item);
  }
  return result;
}
export function manufacturerModelScale(metadata,{isolatedPreview=false,product={}}={}){
  // Preserve the established mm loader, including its metadata, without conversion.
  if(product.model?.unit!==undefined&&product.model.unit!==metadata?.unit)throw Error('Model coordinate unit differs from its catalog entry');
  if(metadata?.unit==='mm'){if(metadata.scaleCalibration!==undefined)throw Error('Millimetre models cannot masquerade as an uncalibrated display');return {metadata,calibration:null};}
  if(metadata?.unit!==displayUnit)throw Error('Invalid manufacturer model geometry contract');
  if(isolatedPreview!==true)throw Error('Uncalibrated models require an isolated appearance preview');
  const calibration=validateDisplayCalibration(metadata.scaleCalibration);
  if(product.model?.scaleCalibration!==undefined){const expected=validateDisplayCalibration(product.model.scaleCalibration);if(calibrationKeys.some(key=>expected[key]!==calibration[key]))throw Error('Display calibration differs from its catalog entry');}
  if((metadata.derivedParts||[]).some(part=>part.kind==='connector-visual'))throw Error('Display models require source-specific connector geometry');
  if(product.dimensions!==undefined&&product.dimensions!==null)throw Error('Uncalibrated product dimensions must remain unknown');
  if(metadata.dimensions!==null||!Array.isArray(metadata.presentation?.bodySizeDisplayUnits)||metadata.presentation.bodySizeDisplayUnits.length!==3||!metadata.presentation.bodySizeDisplayUnits.every(v=>Number.isFinite(v)&&v>0&&v<=5000))throw Error('Display models require unknown physical dimensions and explicit display bounds');
  if(product.display||(product.controls?.length||0)>0||Object.keys(product.runtime||{}).length)throw Error('Uncalibrated models cannot expose guest controls or displays');
  if(!Array.isArray(metadata.connectorAnchors)||metadata.connectorAnchors.some(anchor=>anchor.allowConnections!==false))throw Error('Uncalibrated models cannot enable connections');
  const presentation=metadata.presentation||{};
  if(presentation.screen||['buttons','potentiometers','servoJoints','rotors'].some(key=>(presentation[key]?.length||0)>0)||[...(metadata.parts||[]),...(metadata.derivedParts||[])].some(part=>part.control!==undefined||part.controlId!==undefined||part.encoderId!==undefined||part.encoderPress!==undefined||part.ledIndex!==undefined||part.servoId!==undefined||part.motorId!==undefined||part.allowConnections===true))throw Error('Uncalibrated models are appearance only');
  return {calibration,metadata:{...metadata,parts:rendererCoordinates(metadata.parts),derivedParts:rendererCoordinates(metadata.derivedParts||[]),connectorAnchors:rendererCoordinates(metadata.connectorAnchors),presentation:rendererCoordinates(presentation)}};
}
// A metric coordinate system can still describe a source-labelled visual estimate.
// This notice does not calibrate the model or change its connection permissions.
export function manufacturerModelEstimate(metadata){
  const estimate=metadata?.provenance?.estimation;
  if(metadata?.unit!=='mm'||estimate?.status!=='estimated-mm')return null;
  const text=value=>typeof value==='string'&&value.trim().length>0&&value.length<=4000;
  const triple=(value,min)=>Array.isArray(value)&&value.length===3&&value.every(n=>Number.isFinite(n)&&n>=min&&n<=1e7);
  if(!text(estimate.method)||!triple(estimate.bodySizeMm,Number.EPSILON)||!triple(estimate.bodyEstimatedUncertaintyMm,0)||!text(estimate.uncertaintyMeaning)||estimate.leadLengthMm!==null||estimate.electricalPermissions!=='none'||!text(estimate.warningZh)||estimate.warningZh.length>1000)throw Error('Invalid estimated appearance contract');
  return {status:'estimated-mm',text:estimate.warningZh.trim()};
}
export function createModelScaleNotice(mount){
  const notice=(mount.ownerDocument||document).createElement('p');notice.className='model-scale-notice';notice.setAttribute('role','note');notice.setAttribute('aria-live','polite');notice.hidden=true;
  // This label must remain visible in standalone, embedded and WebGL fallback views.
  Object.assign(notice.style,{position:'absolute',top:'8px',left:'8px',right:'8px',zIndex:'5',margin:'0',padding:'8px 10px',border:'1px solid #e9b75d',borderRadius:'5px',background:'#392b12',color:'#ffe1a3',font:'600 13px/1.5 system-ui,sans-serif',pointerEvents:'none'});mount.append(notice);
  let calibration=null,estimates=[];
  const update=()=>{const texts=[...(calibration?[UNCALIBRATED_MODEL_NOTICE]:[]),...estimates];notice.hidden=!texts.length;notice.textContent=texts.join('\n');notice.style.whiteSpace='pre-line';if(texts.length)mount.dataset.modelScale=calibration?'uncalibrated':'estimated';else delete mount.dataset.modelScale;};
  return {set(value){calibration=value;update();},setEstimates(values=[]){estimates=[...new Set(values.filter(value=>value?.status==='estimated-mm'&&typeof value.text==='string').map(value=>value.text))];update();},get element(){return notice;}};
}
