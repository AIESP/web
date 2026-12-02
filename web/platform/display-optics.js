import {visibleRaycastMaterial} from './scene-interaction.js';

// Optional source fact, separate from physical collision and input permissions.
// Rendering opacity is a visual estimate, not measured optical transmission.
export function readModelOpticalLayer(value, sources=[]) {
  if(value===undefined)return null;
  const known=new Set(sources.map(source=>source.id)),keys=['kind','sourceIds','notes','rendering'];
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!keys.includes(key))||!['transmissive-cover','opaque','unknown'].includes(value.kind)||!Array.isArray(value.sourceIds)||!value.sourceIds.length||value.sourceIds.length>32||new Set(value.sourceIds).size!==value.sourceIds.length||value.sourceIds.some(id=>typeof id!=='string'||!id||id.length>128||!known.has(id))||typeof value.notes!=='string'||!value.notes.trim()||value.notes.length>2000)throw Error('Invalid source-bound optical layer');
  if(value.kind==='transmissive-cover'){
    const r=value.rendering;
    if(!r||typeof r!=='object'||Array.isArray(r)||Object.keys(r).some(key=>!['opacity','basis'].includes(key))||!Number.isFinite(r.opacity)||r.opacity<=0||r.opacity>=1||r.basis!=='visual-estimate')throw Error('Invalid optical rendering estimate');
  }else if(value.rendering!==undefined)throw Error('Only transmissive covers accept optical rendering');
  return structuredClone(value);
}

// Finite optical observation only. All real intersections, including the target,
// remain in the report. This does not replace pickVisibleSurface or port rays.
export function traceDisplayOpticalPath(raycaster, root, target) {
  const origin=raycaster?.ray?.origin,direction=raycaster?.ray?.direction,axes=['x','y','z'];
  const finiteVector=value=>value&&axes.every(axis=>Number.isFinite(value[axis]));
  if(!finiteVector(origin)||!finiteVector(direction)||Math.abs(Math.hypot(direction.x,direction.y,direction.z)-1)>1e-10||!Number.isFinite(raycaster.near)||!Number.isFinite(raycaster.far)||raycaster.near<0||raycaster.far<=raycaster.near||!axes.every(axis=>[raycaster.near,raycaster.far].every(distance=>Number.isFinite(origin[axis]+direction[axis]*distance)))||!target?.isMesh)throw Error('Optical trace needs a finite segment, unit direction and mesh target');
  let parent=target;while(parent&&parent!==root)parent=parent.parent;
  if(!parent)throw Error('Optical target must belong to the traced assembly');
  root.updateWorldMatrix(true,true);
  const intersections=raycaster.intersectObject(root,true),complete=intersections.length<=4096;
  const hits=intersections.slice(0,4096).map(hit=>{
    const object=hit.object,material=Array.isArray(object.material)?object.material[hit.face?.materialIndex||0]:object.material,layer=object.userData.opticalLayer;
    let visible=true;for(let part=object;part;part=part.parent)if(!part.visible)visible=false;
    let status='unknown',reason='undeclared-transparency';
    if(!object.isMesh||!material||!visible||!material.visible){reason='non-rendered-or-unknown-surface';}
    else if(material.opacity===0){reason='zero-opacity-is-not-optical-evidence';}
    else if(layer?.kind==='opaque'&&(material.opacity!==1||material.transparent||(material.transmission??0)!==0||!material.depthWrite)){reason='opaque-rendering-mismatch';}
    else if(material.opacity===1&&material.alphaTest>0&&!visibleRaycastMaterial(hit)){status='transmitted';reason='alpha-cutout';}
    else if(object===target){status='target';reason='actual-target-intersection';}
    else if(layer?.kind==='transmissive-cover'){
      if(material.opacity>0&&material.opacity<1&&material.transparent&&!material.depthWrite&&material.alphaTest===0){status='transmitted';reason='source-declared-cover';}
      else reason='optical-rendering-mismatch';
    }
    else if(layer?.kind==='unknown'){reason='source-optics-unknown';}
    else if(layer?.kind==='opaque'||material.opacity===1&&!material.transparent&&!(material.transmission>0)){status='blocked';reason='opaque-surface';}
    return {object,part:object.name,distance:hit.distance,point:hit.point.toArray(),uv:hit.uv?.toArray()??null,status,reason,sourceIds:layer?.sourceIds?[...layer.sourceIds]:[],renderingBasis:layer?.rendering?.basis??null};
  });
  const targetIndex=hits.findIndex(hit=>hit.status==='target');
  let status='unknown',reason=complete?'target-not-reached':'intersection-limit',obstruction=null;
  if(complete&&targetIndex>=0){
    obstruction=hits.slice(0,targetIndex).find(hit=>hit.status!=='transmitted')??null;
    status=obstruction?.status??'transmitted';reason=obstruction?.reason??'target-through-declared-layers';
  }
  return {status,reason,reachedTarget:targetIndex>=0,complete,intersectionCount:intersections.length,renderingIsApproximate:hits.some(hit=>hit.renderingBasis==='visual-estimate'),hits:hits.map((hit,i)=>({...hit,beforeTarget:targetIndex>=0?i<targetIndex:null})),obstruction};
}
