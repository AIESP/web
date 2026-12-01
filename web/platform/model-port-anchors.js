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
