import * as THREE from './vendor/three.module.min.js';
import {createViewerReference,VIEWER_REFERENCES} from './viewer-reference.js';

// Model coordinates use millimetres. Perspective has no single global scale:
// measure on the plane through the current framed centre, normal to the camera.
export function measureViewerScale(camera,referencePoint,{width,height,targetPixels=100}={}){
  if(!camera?.isPerspectiveCamera||!referencePoint?.isVector3||!Number.isFinite(width)||!Number.isFinite(height)||width<1||height<1||!Number.isFinite(targetPixels)||targetPixels<10||targetPixels>500)return null;
  camera.updateMatrixWorld();
  const origin=camera.getWorldPosition(new THREE.Vector3()),normal=camera.getWorldDirection(new THREE.Vector3()),depth=referencePoint.clone().sub(origin).dot(normal);
  if(!Number.isFinite(depth)||depth<=camera.near)return null;
  const plane=new THREE.Plane().setFromNormalAndCoplanarPoint(normal,referencePoint);
  const at=x=>new THREE.Ray(origin,new THREE.Vector3(x,0,.5).unproject(camera).sub(origin).normalize()).intersectPlane(plane,new THREE.Vector3());
  const a=at(0),b=at(2/width);if(!a||!b)return null;
  const mmPerPixel=a.distanceTo(b);if(!Number.isFinite(mmPerPixel)||mmPerPixel<=0)return null;
  const raw=mmPerPixel*targetPixels,power=10**Math.floor(Math.log10(raw)),candidates=[.1,.2,.5,1,2,5,10,20,50].map(v=>v*power).filter(v=>Number.isFinite(v)&&v>0);
  const millimetres=candidates.reduce((best,value)=>Math.abs(Math.log(value/raw))<Math.abs(Math.log(best/raw))?value:best,candidates[0]);
  const pixels=millimetres/mmPerPixel,unit=millimetres>=10?'cm':'mm',value=millimetres/(unit==='cm'?10:1),label=`${Number(value.toPrecision(4))} ${unit}`;
  return {millimetres,pixels,mmPerPixel,label,referenceDepthMm:depth,referencePlane:'view-centre'};
}

export function viewerReferencePoint(root){
  if(!root)return null;root.updateWorldMatrix(true,true);const bounds=new THREE.Box3();
  root.traverseVisible(object=>{
    if(!object.isMesh||!object.geometry||object.userData.pickIgnore||object.userData.framingIgnore||![].concat(object.material||[]).some(material=>material.visible))return;
    object.geometry.computeBoundingBox();const box=object.geometry.boundingBox;if(box&&!box.isEmpty())bounds.union(box.clone().applyMatrix4(object.matrixWorld));
  });
  return bounds.isEmpty()?null:bounds.getCenter(new THREE.Vector3());
}

export function createViewerScaleRuler(mount,{workbench=false,onChange=()=>{}}={}){
  const root=document.createElement('div'),bar=document.createElement('span'),text=document.createElement('span'),select=document.createElement('select'),controls=document.createElement('div'),stage=document.createElement('div'),caption=document.createElement('span'),purpose=document.createElement('span'),notice=document.createElement('span'),legend=document.createElement('span'),reference=createViewerReference();
  root.className='viewer-scale-ruler';root.hidden=true;root.title='透视视图：以当前视图中心平面为参考；不同深度的物体比例会变化。';
  Object.assign(root.style,{position:'absolute',left:'16px',bottom:'48px',zIndex:'3',pointerEvents:'none',display:'none',gap:'4px',justifyItems:'center',color:'var(--ruler-ink,#567465)',fontSize:'10px',lineHeight:'1.2',fontVariantNumeric:'tabular-nums',textShadow:'0 1px 2px var(--ruler-shadow,#fff)',maxWidth:'180px'});
  Object.assign(bar.style,{display:'block',height:'6px',borderLeft:'1px solid currentColor',borderRight:'1px solid currentColor',borderBottom:'1px solid currentColor'});bar.className='viewer-scale-bar';text.className='viewer-scale-label';
  select.className='viewer-scale-reference-select';select.setAttribute('aria-label','三维尺寸参照物');Object.assign(select.style,{pointerEvents:'auto',font:'inherit',color:'inherit',paddingBlock:'2px',paddingInlineStart:'6px',border:'1px solid var(--ruler-line,#c6d3ca)',borderRadius:'5px',backgroundColor:'var(--ruler-bg,#f2f6f2)',maxWidth:'180px',minHeight:'22px',height:'22px',lineHeight:'1.2',boxSizing:'border-box'});
  const referenceOptions=[];
  for(const [value,name,short]of [['usb-c','USB-C 尺寸参照','USB-C 参照'],['usb-a','USB-A 尺寸参照','USB-A 参照'],['','隐藏参照物']]){
    const option=document.createElement('option');option.value=value;option.textContent=name;select.append(option);
    if(short)referenceOptions.push({option,name,short});
  }
  select.value='usb-c';
  stage.className='viewer-scale-reference-stage';Object.assign(stage.style,{width:'160px',height:'80px',borderRadius:'7px',overflow:'hidden'});stage.setAttribute('role','img');stage.setAttribute('aria-label','独立尺寸参照物；与产品接口选择无关');caption.style.textAlign='center';purpose.className='viewer-scale-reference-purpose';purpose.textContent='仅比较尺寸，不表示接口或插合';Object.assign(purpose.style,{textAlign:'center',color:'var(--ruler-ink,#18352a)',background:'var(--ruler-bg,#f4f7f4)',textShadow:'none',fontSize:'10px',lineHeight:'1.4',padding:'3px 6px',borderRadius:'4px',boxSizing:'border-box',maxWidth:'170px',minWidth:'0',whiteSpace:'normal',overflowWrap:'anywhere'});notice.style.textAlign='center';notice.style.maxWidth='170px';
  legend.className='viewer-assembly-legend';legend.textContent='虚线为位置／装配示意';legend.hidden=true;Object.assign(legend.style,{fontSize:'9px',textAlign:'center'});
  controls.className='viewer-scale-reference-controls';Object.assign(controls.style,{display:'flex',flexDirection:'column',alignItems:'center',gap:'4px'});controls.append(select,stage);root.append(controls,caption,purpose,notice,bar,text,legend);mount.append(root);let current=null,disposed=false;
  function refreshReference(){
    const spec=VIEWER_REFERENCES[select.value];stage.hidden=caption.hidden=purpose.hidden=!spec;stage.style.display=spec?'block':'none';caption.textContent=spec?spec.caption:'';
    const result=current&&spec?reference.update(current.mmPerPixel,stage.clientWidth||160,stage.clientHeight||80):null;
    notice.textContent=result?.clipped?'参照物超出视窗；缩小主视图可看全':'';notice.hidden=!notice.textContent;return result;
  }
  let chosen=false;
  function changed(){chosen=true;reference.select(select.value);refreshReference();onChange();}select.addEventListener('change',changed);
  function update(options){
    if(disposed)return null;const{camera,reference:point,width,height,visible=true,immersive=false,assemblyHint=false}=options;
    // On narrow workbenches the full reference covers the vehicle. Keep the
    // selector above the ruler, and respect a choice made at any width.
    const narrow=workbench&&(width<620||height<245);
    if(!chosen&&workbench){
      const preferred=narrow?'':'usb-c';
      if(select.value!==preferred){select.value=preferred;reference.select(preferred);}
    }
    const empty=select.options?.[2];
    if(empty&&workbench){
      const label=select.value?'隐藏参照物':'尺寸参照';
      if(empty.dataset.label!==label){empty.dataset.label=label;empty.textContent=label;}
    }
    current=visible&&point?measureViewerScale(camera,point,{width,height,targetPixels:narrow?55:100}):null;root.hidden=!current;root.style.display=current?'grid':'none';
    // A shallow workbench must keep its status/empty-state/footer legible.
    // Compact only the surrounding HUD, never the physical reference model.
    legend.hidden=!assemblyHint;const compact=narrow||height<360||width<520;
    if(root.dataset.compact!==String(compact)){
      for(const {option,name,short}of referenceOptions)option.textContent=compact?short:name;
      root.dataset.compact=String(compact);
    }
    root.style.top=compact?'48px':'auto';root.style.bottom=compact?'auto':immersive?'16px':'48px';root.style.gap=compact?'2px':'4px';
    controls.style.flexDirection=compact?'row':'column';controls.style.gap=compact?'6px':'4px';select.style.width=compact?'88px':'160px';stage.style.width=compact?'76px':'160px';stage.style.height=compact?'32px':'80px';caption.style.fontSize=notice.style.fontSize=compact?'8px':'10px';
    if(workbench){
      root.style.left=narrow?'8px':'16px';
      if(narrow){root.style.top='auto';root.style.bottom='8px';}
    }
    if(!current){for(const key of ['scaleMm','scalePixels','scaleReference'])delete root.dataset[key];return null;}
    bar.style.width=`${current.pixels}px`;text.textContent=`${current.label} · 中心平面`;
    root.dataset.scaleMm=String(current.millimetres);root.dataset.scalePixels=String(current.pixels);root.dataset.scaleReference='view-centre';root.setAttribute('aria-label',`比例尺 ${current.label}，视图中心参考平面`);refreshReference();return {...current};
  }
  function render(renderer){
    if(disposed||!current||!select.value||root.hidden)return;const r=stage.getBoundingClientRect?.(),m=mount.getBoundingClientRect?.();if(!r||!m)return;
    reference.update(current.mmPerPixel,r.width,r.height);reference.render(renderer,{x:r.left-m.left,y:m.bottom-r.bottom,width:r.width,height:r.height});
  }
  return {update,render,getState:()=>current&&{...current,reference:select.value?reference.getState():null},element:root,dispose(){if(disposed)return;disposed=true;select.removeEventListener('change',changed);reference.dispose();root.remove?.();current=null;}};
}
