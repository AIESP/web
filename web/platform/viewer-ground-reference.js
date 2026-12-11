import * as THREE from './vendor/three.module.min.js';

const emptyRaycast=()=>{};
const point=value=>Array.isArray(value)&&value.length===3&&value.every(n=>Number.isFinite(n)&&Math.abs(n)<=1e8);
const validBounds=value=>value&&point(value.min)&&point(value.max)&&value.min.every((n,i)=>n<=value.max[i]);
const niceStep=value=>{
  const power=10**Math.floor(Math.log10(value));
  return [1,2,5,10].reduce((best,n)=>Math.abs(Math.log(n*power/value))<Math.abs(Math.log(best*power/value))?n:best,1)*power;
};

/** Millimetre-based presentation only. The fixed datum must come from the
 * assembly/world, never the lowest point of the current, possibly rolled body. */
export function planDeviceGroundReference({boundsMm,upAxis='y',groundMm=0,extentMm}={}) {
  if(!validBounds(boundsMm)||!['y','z'].includes(upAxis)||!Number.isFinite(groundMm)||Math.abs(groundMm)>1e8||
      extentMm!==undefined&&(!Number.isFinite(extentMm)||extentMm<1||extentMm>1e8))throw Error('Invalid device ground reference.');
  const up=upAxis==='y'?1:2,horizontal=upAxis==='y'?[0,2]:[0,1];
  const width=Math.max(...horizontal.map(axis=>boundsMm.max[axis]-boundsMm.min[axis]),20);
  const stepMm=niceStep((extentMm??width*2.2)/14),sizeMm=stepMm*16;
  const centerMm=[0,0,0];
  centerMm[up]=groundMm;
  for(const axis of horizontal)centerMm[axis]=Math.round((boundsMm.min[axis]+boundsMm.max[axis])/2/stepMm)*stepMm;
  return {upAxis,groundMm,centerMm,sizeMm,stepMm,
    up:upAxis==='y'?[0,1,0]:[0,0,1],forward:upAxis==='y'?[0,0,-1]:[0,1,0],
    forwardLabel:upAxis==='y'?'前 −Z':'前 +Y',upLabel:upAxis==='y'?'上 +Y':'上 +Z'};
}

function assemblyBounds(root,frame) {
  root.updateWorldMatrix(true,true);frame.updateWorldMatrix(true,false);
  const inverse=frame.matrixWorld.clone().invert(),bounds=new THREE.Box3(),matrix=new THREE.Matrix4();
  root.traverseVisible(object=>{
    if(!object.isMesh||!object.geometry||object.userData.pickIgnore||object.userData.framingIgnore||
        ![].concat(object.material??[]).some(material=>material.visible&&material.opacity!==0))return;
    if(!object.geometry.boundingBox)object.geometry.computeBoundingBox();
    if(object.geometry.boundingBox)bounds.union(object.geometry.boundingBox.clone().applyMatrix4(matrix.multiplyMatrices(inverse,object.matrixWorld)));
  });
  return bounds.isEmpty()?null:{min:bounds.min.toArray(),max:bounds.max.toArray()};
}

function label(value,color) {
  const canvas=globalThis.document?.createElement?.('canvas'),context=canvas?.getContext?.('2d');
  if(!context)return null;
  canvas.width=256;canvas.height=80;
  context.clearRect(0,0,256,80);context.fillStyle='rgba(245,250,247,.9)';context.fillRect(4,6,248,68);
  context.fillStyle=color;context.font='600 34px sans-serif';context.textAlign='center';context.textBaseline='middle';context.fillText(value,128,42);
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
  const result=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,transparent:true,depthTest:true,depthWrite:false,sizeAttenuation:false}));
  result.scale.set(.06,.01875,1);return result;
}

/** Add beside the vehicle/body transform (normally to displayAssembly). Its
 * parent may carry the observer's orbit, but must not carry vehicle attitude.
 * The module does not create physics, handle input, or participate in framing. */
export function createDeviceGroundReference(parent) {
  if(!parent?.isObject3D)throw Error('A device ground reference needs a scene parent.');
  const root=new THREE.Group(),planeRoot=new THREE.Group();
  root.name='device-ground-reference';root.visible=false;root.matrixAutoUpdate=false;root.add(planeRoot);parent.add(root);
  let disposed=false,state=null,signature='',owned=[];
  const mark=node=>node.traverse(object=>{
    object.userData.pickIgnore=true;object.userData.framingIgnore=true;object.userData.noShadow=true;object.userData.viewerGroundReference=true;
    object.raycast=emptyRaycast;object.castShadow=object.receiveShadow=false;
  });
  mark(root);
  function release() {
    const geometries=new Set(),materials=new Set(),textures=new Set();
    for(const node of owned)node.traverse(object=>{
      if(object.geometry)geometries.add(object.geometry);
      for(const material of [].concat(object.material??[])){materials.add(material);if(material.map)textures.add(material.map);}
    });
    for(const geometry of geometries)geometry.dispose();
    for(const texture of textures)texture.dispose();
    for(const material of materials)material.dispose();
    planeRoot.clear();owned=[];
  }
  function rebuild(plan) {
    release();
    const {sizeMm,stepMm,upAxis}=plan,half=sizeMm/2,up=new THREE.Vector3(...plan.up),forward=new THREE.Vector3(...plan.forward);
    const right=new THREE.Vector3(1,0,0),position=(x,z,height=0)=>right.clone().multiplyScalar(x).addScaledVector(forward,z).addScaledVector(up,height);
    const lift=Math.max(.03,stepMm*.001);
    const floor=new THREE.Mesh(new THREE.PlaneGeometry(sizeMm,sizeMm),new THREE.MeshBasicMaterial({color:'#71877a',transparent:true,opacity:.055,depthWrite:false,side:THREE.DoubleSide}));
    if(upAxis==='y')floor.rotation.x=-Math.PI/2;
    floor.position.addScaledVector(up,-lift);floor.renderOrder=-20;floor.name='device-ground-plane';
    const points=[];
    for(let i=-8;i<=8;i++) {
      const at=i*stepMm;
      points.push(position(at,-half),position(at,half),position(-half,at),position(half,at));
    }
    const grid=new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineBasicMaterial({color:'#728f7b',transparent:true,opacity:.28,depthWrite:false}));
    grid.name='device-ground-grid';
    const border=new THREE.Line(new THREE.BufferGeometry().setFromPoints([
      position(-half,-half),position(half,-half),position(half,half),position(-half,half),position(-half,-half),
    ]),new THREE.LineBasicMaterial({color:'#5e7d69',transparent:true,opacity:.38,depthWrite:false}));
    border.name='device-ground-boundary';
    const origin=position(sizeMm*.34,-sizeMm*.34,lift),length=sizeMm*.18;
    const ahead=new THREE.ArrowHelper(forward,origin,length,0x398b69,length*.19,length*.10);
    ahead.name='device-ground-forward';
    const upright=new THREE.ArrowHelper(up,origin,length*.78,0x6089ab,length*.17,length*.095);
    upright.name='device-ground-up';
    for(const arrow of [ahead,upright])for(const object of [arrow.line,arrow.cone]){
      // ArrowHelper shares its default geometry globally. Keep this layer's
      // disposal and resizing independent of other gizmos in the workbench.
      object.geometry=object.geometry.clone();
      object.material.transparent=true;object.material.opacity=.75;object.material.depthWrite=false;
    }
    owned.push(floor,grid,border,ahead,upright);
    for(const [value,color,at,name] of [
      [plan.forwardLabel,'#287350',origin.clone().addScaledVector(forward,length*1.35),'device-ground-forward-label'],
      [plan.upLabel,'#426d90',origin.clone().addScaledVector(up,length*1.08),'device-ground-up-label'],
      ['地面基准','#4d6d59',position(-sizeMm*.26,-sizeMm*.46,lift),'device-ground-label'],
    ]) {
      const sprite=label(value,color);if(sprite){sprite.name=name;sprite.position.copy(at);owned.push(sprite);}
    }
    planeRoot.add(...owned);mark(root);
  }
  function update({root:assembly,frame=parent,boundsMm,upAxis='y',groundMm=0,extentMm,visible=true}={}) {
    if(disposed)return null;
    root.visible=false;
    if(!visible)return state&&structuredClone({...state,visible:false});
    if(!frame?.isObject3D||!assembly?.isObject3D&&!boundsMm)return null;
    const bounds=boundsMm??assemblyBounds(assembly,frame);if(!bounds)return null;
    const plan=planDeviceGroundReference({boundsMm:bounds,upAxis,groundMm,extentMm});
    const nextSignature=JSON.stringify([plan.upAxis,plan.sizeMm,plan.stepMm]);
    if(nextSignature!==signature){rebuild(plan);signature=nextSignature;}
    frame.updateWorldMatrix(true,false);parent.updateWorldMatrix(true,false);
    root.matrix.multiplyMatrices(parent.matrixWorld.clone().invert(),frame.matrixWorld);root.matrixWorldNeedsUpdate=true;
    planeRoot.position.fromArray(plan.centerMm);root.visible=true;
    state={...plan,visible:true,units:'mm',physical:false};
    return structuredClone(state);
  }
  return {root,update,getState:()=>state&&structuredClone({...state,visible:root.visible}),dispose(){
    if(disposed)return;disposed=true;release();root.removeFromParent();state=null;signature='';
  }};
}
