import * as THREE from './vendor/three.module.min.js';

// Nominal envelopes, not manufacturing CAD. USB-IF Type-C Compliance 2.1b
// (June 2021), table B-2: https://www.usb.org/sites/default/files/USB%20Type-C_Compliance%20Document_Rev_2_1b_June_2021.pdf
// USB-A Plug Form Factor 1.0 (2005), main body dimensions:
// https://www.usb.org/sites/default/files/CCWG_A_Plug_Form_Factor_Guideline_Revision_1.0_.pdf
// A is the *whole direct-plug example body*, not a cable plug's metal length.
export const VIEWER_REFERENCES=Object.freeze({
  'usb-c':Object.freeze({name:'USB-C 插头金属段',size:[8.25,2.4,6.65],caption:'8.25 × 2.4 × 6.65 mm · 外形近似'}),
  'usb-a':Object.freeze({name:'USB-A 直插外形示例',size:[12,4.5,31.75],caption:'12 × 4.5 × 31.75 mm · 外形近似'}),
});
function roundedShape(w,h,r){const s=new THREE.Shape(),x=-w/2,y=-h/2;s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.quadraticCurveTo(x+w,y,x+w,y+r);s.lineTo(x+w,y+h-r);s.quadraticCurveTo(x+w,y+h,x+w-r,y+h);s.lineTo(x+r,y+h);s.quadraticCurveTo(x,y+h,x,y+h-r);s.lineTo(x,y+r);s.quadraticCurveTo(x,y,x+r,y);return s;}
export function createViewerReferenceModel(id='usb-c'){
  const spec=VIEWER_REFERENCES[id];if(!spec)throw Error('Unknown scale reference');
  const root=new THREE.Group(),[w,h,d]=spec.size,metal=new THREE.MeshStandardMaterial({color:0xb7c2c3,metalness:.65,roughness:.3}),black=new THREE.MeshStandardMaterial({color:0x243632,roughness:.75}),gold=new THREE.MeshStandardMaterial({color:0xd8b765,metalness:.6,roughness:.3});
  const add=(geometry,material,position=[0,0,0])=>{const mesh=new THREE.Mesh(geometry,material);mesh.position.fromArray(position);root.add(mesh);return mesh;};
  if(id==='usb-c'){
    const shape=roundedShape(w,h,h/2),hole=roundedShape(w-.5,h-.5,(h-.5)/2);shape.holes.push(hole);
    add(new THREE.ExtrudeGeometry(shape,{depth:d,bevelEnabled:false,curveSegments:12}).translate(0,0,-d/2),metal);
    add(new THREE.BoxGeometry(w-.7,h-.7,.25),black,[0,0,-d/2+.2]);
    for(let i=0;i<12;i++)for(const side of[-1,1])add(new THREE.BoxGeometry(.14,.11,1.9),gold,[(i-5.5)*.5,side*.75,d/2-1]);
  }else{
    // The visible body divisions/contacts are illustrative; only its outer
    // envelope is sourced. No USB compliance or mating tolerance is claimed.
    add(new THREE.BoxGeometry(w,h,d-12),black,[0,0,-6]);
    for(const side of[-1,1]){add(new THREE.BoxGeometry(w,.25,12),metal,[0,side*(h/2-.125),(d-12)/2]);add(new THREE.BoxGeometry(.25,h-.5,12),metal,[side*(w/2-.125),0,(d-12)/2]);}
    add(new THREE.BoxGeometry(w-1,1.3,10),black,[0,-.8,d/2-5]);
    for(let i=0;i<4;i++)add(new THREE.BoxGeometry(.8,.1,7),gold,[(i-1.5)*2.5,-.1,d/2-4]);
  }
  root.name=`viewer-scale-reference:${id}`;root.userData={kind:'scale-reference',nominalSizeMm:[...spec.size],approximateGeometry:true};
  let disposed=false;return {root,spec,dispose(){if(disposed)return;disposed=true;const materials=new Set();root.traverse(object=>{object.geometry?.dispose();for(const material of[].concat(object.material||[]))materials.add(material);});for(const material of materials)material.dispose();root.removeFromParent();}};
}

// One orthographic scene using the main renderer. There is no second GPU
// context or normalized icon size: one HUD pixel has the same mm as one pixel
// on the main camera's explicitly labelled centre plane.
export function createViewerReference(){
  const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,200);
  camera.position.set(18,13,26);camera.lookAt(0,0,0);scene.add(new THREE.HemisphereLight(0xffffff,0x64775b,3));const light=new THREE.DirectionalLight(0xffffff,3);light.position.set(-10,25,20);scene.add(light);
  let model=null,id='',state=null,disposed=false;
  function select(value){if(disposed)return;if(value===id)return;model?.dispose();model=null;id=VIEWER_REFERENCES[value]?value:'';if(id){model=createViewerReferenceModel(id);scene.add(model.root);}}
  function update(mmPerPixel,width,height){
    if(disposed||!model||![mmPerPixel,width,height].every(n=>Number.isFinite(n)&&n>0)){state=null;return null;}
    camera.left=-width*mmPerPixel/2;camera.right=-camera.left;camera.top=height*mmPerPixel/2;camera.bottom=-camera.top;camera.updateProjectionMatrix();camera.updateMatrixWorld();model.root.updateWorldMatrix(true,true);
    const b=new THREE.Box3().setFromObject(model.root),projected=new THREE.Box2();for(const x of[b.min.x,b.max.x])for(const y of[b.min.y,b.max.y])for(const z of[b.min.z,b.max.z]){const p=new THREE.Vector3(x,y,z).project(camera);projected.expandByPoint(new THREE.Vector2(p.x,p.y));}
    state={id,mmPerPixel,width,height,projectedWidthPixels:(projected.max.x-projected.min.x)*width/2,projectedHeightPixels:(projected.max.y-projected.min.y)*height/2,clipped:projected.min.x< -1||projected.max.x>1||projected.min.y< -1||projected.max.y>1};return {...state};
  }
  function render(renderer,rect){
    if(disposed||!model||!state||!rect||rect.width<=0||rect.height<=0)return;
    const viewport=renderer.getViewport(new THREE.Vector4()),scissor=renderer.getScissor(new THREE.Vector4()),test=renderer.getScissorTest(),autoClear=renderer.autoClear,color=renderer.getClearColor(new THREE.Color()).clone(),alpha=renderer.getClearAlpha();
    try{renderer.autoClear=false;renderer.setViewport(rect.x,rect.y,rect.width,rect.height);renderer.setScissor(rect.x,rect.y,rect.width,rect.height);renderer.setScissorTest(true);renderer.setClearColor(0xf2f6f2,.9);renderer.clear(true,true,false);renderer.render(scene,camera);}
    finally{renderer.setViewport(viewport);renderer.setScissor(scissor);renderer.setScissorTest(test);renderer.setClearColor(color,alpha);renderer.autoClear=autoClear;}
  }
  select('usb-c');return {select,update,render,getState:()=>state&&{...state},get model(){return model?.root;},dispose(){if(disposed)return;disposed=true;model?.dispose();model=null;state=null;scene.clear();}};
}
