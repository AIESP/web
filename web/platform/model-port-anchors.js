import * as THREE from './vendor/three.module.min.js';

const id=value=>typeof value==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9:._-]{0,159}$/.test(value);
const point=value=>Array.isArray(value)&&value.length===3&&value.every(n=>Number.isFinite(n)&&Math.abs(n)<=1e7);
const sources=value=>Array.isArray(value)&&value.length>0&&value.length<=128&&value.every(id);

// Visual location only. These anchors never enter the physical socket registry.
// Older root-space review records without parentPart remain metadata until their
// coordinate frame and carrier have been independently established.
export function attachModelPortAnchors(group,metadata,interfaces=[]) {
  const declared=Array.isArray(metadata.connectorAnchors)?metadata.connectorAnchors:[];
  if(declared.length>256)throw Error('Too many model port anchors');
  for(const port of declared){
    if(!port||typeof port!=='object'||!Object.hasOwn(port,'parentPart'))continue;
    const parent=id(port.parentPart)?group.getObjectByName(port.parentPart):null;
    if(!id(port.id)||typeof port.type!=='string'||!port.type||port.type.length>160||!parent||!point(port.positionMm)||!sources(port.sourceIds)||port.allowConnections!==false||group.getObjectByName(`connector:${port.id}:mouth`))throw Error('Invalid source-bound model port anchor');
    for(const key of ['normal','tangent'])if(port[key]!==undefined&&(!point(port[key])||Math.abs(new THREE.Vector3(...port[key]).length()-1)>1e-6))throw Error('Invalid model port direction');
    if(port.normal&&port.tangent&&Math.abs(new THREE.Vector3(...port.normal).dot(new THREE.Vector3(...port.tangent)))>1e-6)throw Error('Model port frame must be orthogonal');
    if(port.mouthViewSamplesMm!==undefined&&(!Array.isArray(port.mouthViewSamplesMm)||port.mouthViewSamplesMm.length<1||port.mouthViewSamplesMm.length>640||!port.mouthViewSamplesMm.every(point)))throw Error('Invalid model port observation samples');
    const anchor=new THREE.Object3D();anchor.name=`connector:${port.id}:mouth`;anchor.position.fromArray(port.positionMm);
    anchor.userData={kind:'connector-anchor',type:port.type,visualOnly:true,sourceIds:[...port.sourceIds],parentPart:port.parentPart,...(port.normal?{normal:[...port.normal]}:{}),...(port.tangent?{tangent:[...port.tangent]}:{}),...(port.mouthViewSamplesMm?{mouthViewSamplesMm:port.mouthViewSamplesMm.map(p=>[...p])}:{})};parent.add(anchor);
  }
  for(const port of interfaces){
    if(port.modelAnchorId===undefined)continue;
    const target=id(port.modelAnchorId)?group.getObjectByName(`connector:${port.modelAnchorId}:mouth`):null;
    const type=port.modelAnchorType??port.type;
    if(!id(port.id)||typeof type!=='string'||!type||!target||target.userData.kind!=='connector-anchor'||target.userData.type!==type||!sources(port.sourceIds))throw Error('Invalid explicit catalog port anchor mapping');
    if(port.id===port.modelAnchorId)continue;
    if(group.getObjectByName(`connector:${port.id}:mouth`))throw Error('Conflicting catalog port anchor mapping');
    const alias=new THREE.Object3D();alias.name=`connector:${port.id}:mouth`;alias.position.copy(target.position);alias.quaternion.copy(target.quaternion);alias.scale.copy(target.scale);
    alias.userData={...structuredClone(target.userData),modelAnchorId:port.modelAnchorId,sourceIds:[...port.sourceIds],visualOnly:true};target.parent.add(alias);
  }
}

// Observation identities refer to the original source object, never new sockets.
// Explicit null is meaningful: a bad mapping cannot fall back to an exact id.
const displayPortMappings=new WeakMap();
function observationFrame(target) {
  const {normal,tangent}=target.userData;
  if(!point(target.position.toArray())||!target.quaternion.toArray().every(Number.isFinite)||Math.abs(target.quaternion.length()-1)>1e-6||!target.scale.toArray().every(n=>Number.isFinite(n)&&n!==0)||[normal,tangent].some(v=>v!==undefined&&(!point(v)||Math.abs(new THREE.Vector3(...v).length()-1)>1e-6))||normal&&tangent&&Math.abs(new THREE.Vector3(...normal).dot(new THREE.Vector3(...tangent)))>1e-6)return false;
  target.updateWorldMatrix(true,false);const determinant=target.matrixWorld.determinant();
  return target.matrixWorld.elements.every(Number.isFinite)&&Number.isFinite(determinant)&&determinant!==0;
}
export function attachModelDisplayPortMappings(group,ports,interfaces=[]) {
  const mapped=new Map(),reserved=new Set(interfaces.map(port=>port.id));
  for(const port of (Array.isArray(ports)?ports:[]).slice(0,128)){
    if(!id(port?.id)||reserved.has(port.id)||mapped.has(port.id)||port.modelAnchorId===undefined)continue;
    mapped.set(port.id,null);
    const target=id(port.modelAnchorId)?group.getObjectByName(`connector:${port.modelAnchorId}:mouth`):null,type=port.modelAnchorType??port.type??(typeof port.connector==='string'?port.connector:port.connector?.type),existing=group.getObjectByName(`connector:${port.id}:mouth`);
    if(!target||target.userData.kind!=='connector-anchor'||typeof type!=='string'||!type||target.userData.type!==type||!sources(port.sourceIds)||!sources(target.userData.sourceIds)&&!sources(target.parent?.userData.sourceIds)||existing&&existing!==target||!observationFrame(target))continue;
    mapped.set(port.id,target);
  }
  displayPortMappings.set(group,mapped);
}
export function modelPortViewAnchor(group,portId) {
  const mapped=displayPortMappings.get(group);
  if(mapped?.has(portId)){
    const target=mapped.get(portId);for(let part=target;part;part=part.parent)if(part===group)return observationFrame(target)?target:null;
    return null;
  }
  return group.getObjectByName(`connector:${portId}:mouth`);
}
