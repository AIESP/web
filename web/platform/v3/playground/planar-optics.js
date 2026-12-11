import * as THREE from '../../vendor/three.module.min.js';

// Reflection-camera and oblique-clipping maths are adapted from Three.js r180
// examples/jsm/objects/Reflector.js (MIT, Three.js authors). The local licence is
// ../../vendor/THREE-LICENSE. Source: https://github.com/mrdoob/three.js/blob/r180/examples/jsm/objects/Reflector.js
// Unlike onBeforeRender recursion, this manager renders an explicit bounded
// reflection tree. Every tree node has its own target and descendant samplers;
// an attachment is never sampled while it is being written.
const biasMatrix=new THREE.Matrix4().set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1);
const vector=(value)=>new THREE.Vector3().fromArray(value);
const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));

export function reflectedCamera(source,surface,{clipBias=.0001}={}) {
  if(!source.isPerspectiveCamera) return null;
  source.updateWorldMatrix(true,false);surface.updateWorldMatrix(true,false);
  const position=new THREE.Vector3().setFromMatrixPosition(surface.matrixWorld);
  const normal=new THREE.Vector3(0,0,1).transformDirection(surface.matrixWorld);
  const eye=source.getWorldPosition(new THREE.Vector3());
  const view=eye.clone().sub(position);
  if(view.dot(normal)<=1e-7)return null;
  const camera=new THREE.PerspectiveCamera();
  camera.copy(source,false);camera.parent=null;camera.matrixAutoUpdate=true;
  camera.position.copy(eye).sub(position).reflect(normal).add(position);
  const target=source.getWorldDirection(new THREE.Vector3()).add(eye).sub(position).reflect(normal).add(position);
  const rotation=new THREE.Matrix4().extractRotation(source.matrixWorld);
  camera.up.set(0,1,0).applyMatrix4(rotation).reflect(normal);
  camera.lookAt(target);camera.updateMatrixWorld(true);
  const base=source.userData.planarBaseProjection??source.projectionMatrix;
  camera.projectionMatrix.copy(base);
  camera.userData.planarBaseProjection=base.clone();
  const textureMatrix=biasMatrix.clone().multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse).multiply(surface.matrixWorld);
  const plane=new THREE.Plane().setFromNormalAndCoplanarPoint(normal,position).applyMatrix4(camera.matrixWorldInverse);
  const clip=new THREE.Vector4(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant);
  const projection=camera.projectionMatrix.elements;
  const q=new THREE.Vector4((Math.sign(clip.x)+projection[8])/projection[0],
    (Math.sign(clip.y)+projection[9])/projection[5],-1,(1+projection[10])/projection[14]);
  const denominator=clip.dot(q);
  if(!Number.isFinite(denominator)||Math.abs(denominator)<1e-12)return null;
  clip.multiplyScalar(2/denominator);
  projection[2]=clip.x;projection[6]=clip.y;projection[10]=clip.z+1-clipBias;projection[14]=clip.w;
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  return {camera,textureMatrix};
}

const vertexShader=`
uniform mat4 reflectionMatrix;
varying vec4 reflectionUv;
#include <common>
#include <logdepthbuf_pars_vertex>
void main(){
  reflectionUv=reflectionMatrix*vec4(position,1.0);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
  #include <logdepthbuf_vertex>
}`;
const fragmentShader=`
uniform sampler2D reflectionMap;
uniform float reflectionValid;
uniform vec3 mirrorTint;
varying vec4 reflectionUv;
#include <common>
#include <logdepthbuf_pars_fragment>
void main(){
  #include <logdepthbuf_fragment>
  vec3 fallback=vec3(.18,.21,.21);
  vec3 uv=reflectionUv.xyz/max(reflectionUv.w,.00001);
  float inside=step(0.0,uv.x)*step(uv.x,1.0)*step(0.0,uv.y)*step(uv.y,1.0);
  vec3 image=texture2D(reflectionMap,uv.xy).rgb*mirrorTint;
  gl_FragColor=vec4(mix(fallback,image,reflectionValid*inside),1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function paneDimensions(item) {
  if(!item.sizeM||item.shape!=='box')return null;
  const optics=item.optics??{};
  return {width:optics.widthM??item.sizeM[0],height:optics.heightM??item.sizeM[1],
    thickness:optics.thicknessM??item.sizeM[2],normal:optics.normalLocal??[0,0,1]};
}

export function createPlanarOptics({root,meshes,objects,maxBounces=2,maxPasses=12,
  maxRootMirrors=6,maxChildMirrors=1,textureSize=512,minProjectedPixels=12,maxDistanceM=90}={}) {
  maxBounces=clamp(Math.floor(maxBounces),1,3);maxPasses=clamp(Math.floor(maxPasses),1,24);
  maxRootMirrors=clamp(Math.floor(maxRootMirrors),1,6);maxChildMirrors=clamp(Math.floor(maxChildMirrors),1,3);
  textureSize=clamp(Math.floor(textureSize),128,1024);
  const mirrors=[],glass=[],resources=[],targets=new Map();
  const environmentFallback=new THREE.MeshStandardMaterial({color:'#e8eeeb',metalness:1,roughness:.075});
  resources.push(environmentFallback);
  const fallback=new THREE.DataTexture(new Uint8Array([46,54,54,255]),1,1);
  fallback.needsUpdate=true;resources.push(fallback);
  let disposed=false,rendering=false,frame=0,last={passes:0,bounces:0,mirrors:0,targets:0};
  for(const item of objects??[]) {
    const mesh=meshes?.get(item.id),dimensions=paneDimensions(item);
    if(!mesh||!dimensions||!item.optical)continue;
    mesh.userData.playgroundOptical=true;
    if(item.optical==='glass') {
      const oldMaterial=mesh.material;
      // Three r180 scales its local-space thickness by modelMatrix in
      // getVolumeTransmissionRay; attenuationDistance uses that world ray.
      const scale=new THREE.Vector3();mesh.updateWorldMatrix(true,false);mesh.getWorldScale(scale);
      const material=new THREE.MeshPhysicalMaterial({color:'#f5fcfa',metalness:0,
        roughness:item.optics?.roughness??.02,transmission:.96,opacity:1,transparent:false,
        ior:item.optics?.ior??1.5,thickness:dimensions.thickness,
        attenuationColor:new THREE.Color('#acd2c3'),attenuationDistance:Math.max(1,24*Math.abs(scale.z)),
        side:THREE.DoubleSide,depthWrite:true});
      mesh.material=material;mesh.castShadow=false;
      glass.push({mesh,oldMaterial,material});resources.push(material);
      continue;
    }
    if(item.optical!=='mirror')continue;
    const oldMaterial=mesh.material;
    const backing=new THREE.MeshStandardMaterial({color:'#535e5d',metalness:.7,roughness:.14});
    const missingFront=new THREE.MeshBasicMaterial({visible:false});
    const normal=vector(dimensions.normal).normalize();
    const normalArray=normal.toArray(),axis=normalArray.map(Math.abs).indexOf(Math.max(...normalArray.map(Math.abs)));
    const face=axis*2+(normalArray[axis]<0?1:0);
    mesh.material=Array.from({length:6},(_,index)=>index===face?missingFront:backing);
    // A near plane of 5 mm cannot separate co-planar box and mirror fronts at
    // room-scale distances in a 24-bit depth buffer. Leave that box face out;
    // the optical plane is the sole visible front, while contact stays a box.
    resources.push(backing,missingFront);
    const geometry=new THREE.PlaneGeometry(dimensions.width,dimensions.height);
    const uniforms={reflectionMap:{value:fallback},reflectionMatrix:{value:new THREE.Matrix4()},
      reflectionValid:{value:0},mirrorTint:{value:new THREE.Color('#f4f6f3')}};
    const material=new THREE.ShaderMaterial({name:'BoundedPlanarMirror',uniforms,vertexShader,fragmentShader,
      side:THREE.FrontSide,toneMapped:true});
    const surface=new THREE.Mesh(geometry,environmentFallback);
    surface.name=item.id+'-reflection';
    surface.position.copy(normal).multiplyScalar(dimensions.thickness/2+.0005);
    surface.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),normal);
    surface.raycast=()=>{};surface.userData.pickIgnore=true;surface.userData.framingIgnore=true;
    surface.userData.playgroundOptical=true;surface.castShadow=false;surface.receiveShadow=false;
    mesh.add(surface);resources.push(geometry,material);
    mirrors.push({id:item.id,mesh,surface,oldMaterial,reflectionMaterial:material,uniforms,dimensions});
  }
  function candidates(camera,exclude=null,count=maxRootMirrors) {
    camera.updateWorldMatrix(true,false);root?.updateWorldMatrix(true,true);
    const eye=camera.getWorldPosition(new THREE.Vector3());
    const frustum=new THREE.Frustum().setFromProjectionMatrix(
      new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    const ranked=[];
    for(const entry of mirrors) {
      if(entry===exclude||!entry.mesh.visible)continue;
      entry.surface.updateWorldMatrix(true,false);
      const point=new THREE.Vector3().setFromMatrixPosition(entry.surface.matrixWorld);
      const normal=new THREE.Vector3(0,0,1).transformDirection(entry.surface.matrixWorld);
      if(eye.clone().sub(point).dot(normal)<=1e-7)continue;
      const scale=entry.surface.getWorldScale(new THREE.Vector3());
      const radius=Math.hypot(entry.dimensions.width*scale.x,entry.dimensions.height*scale.y)/2;
      const distance=eye.distanceTo(point),metreScale=Math.max(Math.abs(scale.x),Math.abs(scale.y),Math.abs(scale.z));
      if(distance>maxDistanceM*metreScale+radius)continue;
      const pixels=radius/Math.max(distance,1e-4)*Math.abs(camera.projectionMatrix.elements[5])*512;
      // A sphere around a wide wall overlaps the view even when its entire
      // plane is behind the camera. Test its transformed planar bounds too.
      const bounds=new THREE.Box3().setFromObject(entry.surface);
      if(pixels<minProjectedPixels||!frustum.intersectsSphere(new THREE.Sphere(point,radius))||!frustum.intersectsBox(bounds))continue;
      ranked.push({entry,score:pixels});
    }
    return ranked.sort((a,b)=>b.score-a.score).slice(0,count).map(item=>item.entry);
  }
  function targetFor(key,depth) {
    let state=targets.get(key);
    const size=Math.max(128,Math.floor(textureSize/Math.pow(2,depth-1)));
    if(!state) {
      const target=new THREE.WebGLRenderTarget(size,size,{type:THREE.HalfFloatType,
        minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,depthBuffer:true});
      target.texture.generateMipmaps=false;target.texture.name='planar-reflection:'+key;
      state={target,last:frame};targets.set(key,state);
    }
    state.last=frame;return state.target;
  }
  function withBindings(bindings,draw) {
    const saved=mirrors.map(entry=>({entry,map:entry.uniforms.reflectionMap.value,
      matrix:entry.uniforms.reflectionMatrix.value.clone(),valid:entry.uniforms.reflectionValid.value,material:entry.surface.material}));
    for(const entry of mirrors) {
      const output=bindings.get(entry);
      entry.surface.material=output?entry.reflectionMaterial:environmentFallback;
      entry.uniforms.reflectionMap.value=output?.target.texture??fallback;
      entry.uniforms.reflectionValid.value=output?1:0;
      if(output)entry.uniforms.reflectionMatrix.value.copy(output.textureMatrix);
    }
    try{return draw();}
    finally{for(const {entry,map,matrix,valid,material} of saved){entry.surface.material=material;entry.uniforms.reflectionMap.value=map;
      entry.uniforms.reflectionMatrix.value.copy(matrix);entry.uniforms.reflectionValid.value=valid;}}
  }
  function render({renderer,scene,camera,draw}={}) {
    if(typeof draw!=='function')throw new TypeError('A planar optics render requires its final draw callback.');
    if(disposed||rendering||!mirrors.length||!camera?.isPerspectiveCamera)return draw();
    rendering=true;frame++;
    const saved={target:renderer.getRenderTarget(),cubeFace:renderer.getActiveCubeFace?.()??0,
      mip:renderer.getActiveMipmapLevel?.()??0,viewport:renderer.getViewport(new THREE.Vector4()),
      scissor:renderer.getScissor(new THREE.Vector4()),scissorTest:renderer.getScissorTest(),
      xr:renderer.xr.enabled,shadowAuto:renderer.shadowMap.autoUpdate,shadowNeeds:renderer.shadowMap.needsUpdate,
      autoClear:renderer.autoClear};
    let passes=0,deepest=0,reservedRoots=0;const bindings=new Map();
    function reflect(entry,source,depth,path) {
      if(passes>=maxPasses-(depth>1?reservedRoots:0))return null;
      const reflected=reflectedCamera(source,entry.surface);
      if(!reflected)return null;
      passes++;deepest=Math.max(deepest,depth);
      const key=[...path,entry.id].join('>'),target=targetFor(key,depth),children=new Map();
      if(depth<maxBounces)for(const child of candidates(reflected.camera,entry,maxChildMirrors)) {
        const output=reflect(child,reflected.camera,depth+1,[...path,entry.id]);
        if(output)children.set(child,output);
      }
      const visible=entry.surface.visible;
      try {
        entry.surface.visible=false;
        renderer.setRenderTarget(target);renderer.setScissorTest(false);
        renderer.setViewport(0,0,target.width,target.height);
        renderer.state?.buffers?.depth?.setMask(true);
        renderer.clear();
        withBindings(children,()=>renderer.render(scene,reflected.camera));
      } finally {entry.surface.visible=visible;}
      return {target,textureMatrix:reflected.textureMatrix};
    }
    function restoreTarget() {
      renderer.setRenderTarget(saved.target,saved.cubeFace,saved.mip);
      renderer.setViewport(saved.viewport);renderer.setScissor(saved.scissor);renderer.setScissorTest(saved.scissorTest);
    }
    try {
      renderer.xr.enabled=false;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=false;
      renderer.autoClear=true;
      const roots=candidates(camera);reservedRoots=Math.min(roots.length,maxPasses);
      for(const entry of roots) {
        reservedRoots--;
        const output=reflect(entry,camera,1,[]);if(output)bindings.set(entry,output);
      }
      restoreTarget();renderer.xr.enabled=saved.xr;renderer.shadowMap.autoUpdate=saved.shadowAuto;
      renderer.shadowMap.needsUpdate=saved.shadowNeeds;renderer.autoClear=saved.autoClear;
      return withBindings(bindings,draw);
    } finally {
      restoreTarget();renderer.xr.enabled=saved.xr;renderer.shadowMap.autoUpdate=saved.shadowAuto;
      renderer.shadowMap.needsUpdate=saved.shadowNeeds;renderer.autoClear=saved.autoClear;
      last={passes,bounces:deepest,mirrors:bindings.size,targets:targets.size};rendering=false;
      // Camera movement can change the chosen tree. Keep a small bounded cache
      // and only evict nodes not referenced by this frame's outputs.
      if(targets.size>24)for(const [key,state] of targets)if(state.last<frame&&targets.size>24) {
        state.target.dispose();targets.delete(key);
      }
    }
  }
  return {render,get status(){return {...last,targets:targets.size,mirrorCount:mirrors.length,glassCount:glass.length,
    maxBounces,maxPasses};},dispose(){
    if(disposed)return;disposed=true;
    for(const entry of mirrors){entry.surface.removeFromParent();entry.mesh.material=entry.oldMaterial;}
    for(const entry of glass)entry.mesh.material=entry.oldMaterial;
    for(const state of targets.values())state.target.dispose();targets.clear();
    for(const resource of resources)resource.dispose();
  }};
}
