import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {measureViewerScale,viewerReferencePoint,createViewerScaleRuler} from '../web/platform/viewer-scale.js';
import {VIEWER_REFERENCES,createViewerReferenceModel,createViewerReference} from '../web/platform/viewer-reference.js';
const near=(a,b,tol=1e-7)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`);
const camera=(distance=100,fov=60,width=800,height=600)=>{const c=new THREE.PerspectiveCamera(fov,width/height,.1,10000);c.position.set(0,0,distance);c.lookAt(0,0,0);c.updateProjectionMatrix();return c;};

test('ruler measures actual perspective pixel projection across FOV, depth, zoom, aspect and view offsets',()=>{
  for(const [distance,fov,w,h,zoom]of[[100,60,800,600,1],[400,32,1400,500,1],[10,90,500,1000,1],[250,45,900,700,2]]){
    const c=camera(distance,fov,w,h);c.zoom=zoom;c.setViewOffset(w,h,w*.12,-h*.09,w,h);c.updateProjectionMatrix();const s=measureViewerScale(c,new THREE.Vector3(),{width:w,height:h});
    near(s.mmPerPixel,2*distance*Math.tan(fov*Math.PI/360)/h/zoom);near(s.pixels*s.mmPerPixel,s.millimetres);assert.ok(s.pixels>=63&&s.pixels<=159,'nearest 1/2/5 mark stays near 100 pixels without stretching it');assert.equal(s.referencePlane,'view-centre');
    const a=new THREE.Vector3(0,0,0).project(c),b=new THREE.Vector3(s.millimetres,0,0).project(c);near((b.x-a.x)*w/2,s.pixels);
  }
  const c=camera(100);near(measureViewerScale(c,new THREE.Vector3(0,0,50),{width:800,height:600}).mmPerPixel,measureViewerScale(c,new THREE.Vector3(),{width:800,height:600}).mmPerPixel/2);
  for(const args of [[new THREE.OrthographicCamera(),new THREE.Vector3(),{width:800,height:600}],[c,new THREE.Vector3(0,0,110),{width:800,height:600}],[c,new THREE.Vector3(),{width:0,height:600}]])assert.equal(measureViewerScale(...args),null);
});

test('reference plane follows visible framed geometry, excluding input and hidden helpers',()=>{
  const root=new THREE.Group(),mesh=new THREE.Mesh(new THREE.BoxGeometry(20,40,10),new THREE.MeshBasicMaterial());mesh.position.set(50,-20,5);root.add(mesh);
  const ignored=mesh.clone();ignored.position.set(1000,1000,1000);ignored.userData.pickIgnore=true;root.add(ignored);const hidden=mesh.clone();hidden.visible=false;hidden.position.set(-1000,-1000,-1000);root.add(hidden);
  assert.deepEqual(viewerReferencePoint(root).toArray(),[50,-20,5]);root.position.set(1,2,3);assert.deepEqual(viewerReferencePoint(root).toArray(),[51,-18,8]);root.clear();assert.equal(viewerReferencePoint(root),null);
});

test('3D reference envelopes stay nominal and their projected physical size follows scene zoom',()=>{
  for(const id of Object.keys(VIEWER_REFERENCES)){
    const model=createViewerReferenceModel(id),size=new THREE.Box3().setFromObject(model.root).getSize(new THREE.Vector3());size.toArray().forEach((value,i)=>near(value,VIEWER_REFERENCES[id].size[i],1e-5));
    let geometry=0,materials=0;const unique=new Set();model.root.traverse(o=>{o.geometry?.addEventListener('dispose',()=>geometry++);if(o.material)unique.add(o.material);});for(const m of unique)m.addEventListener('dispose',()=>materials++);model.dispose();assert.ok(geometry>0);assert.equal(materials,unique.size);const count=geometry;model.dispose();assert.equal(geometry,count);
  }
  const reference=createViewerReference(),first=reference.update(.2,160,80),zoomed=reference.update(.1,160,80);near(zoomed.projectedWidthPixels,first.projectedWidthPixels*2);near(zoomed.projectedHeightPixels,first.projectedHeightPixels*2);assert.equal(reference.update(.005,160,80).clipped,true,'large reference is honestly cropped rather than rescaled');
  reference.select('usb-a');const a=reference.update(.1,160,80);assert.equal(a.id,'usb-a');assert.ok(a.projectedHeightPixels>0);reference.select('');assert.equal(reference.update(.1,160,80),null);reference.dispose();assert.equal(reference.model,undefined);
});

test('reference HUD restores renderer viewport, scissor, clear state after success and failure',()=>{
  const reference=createViewerReference();reference.update(.2,160,80);let viewport=new THREE.Vector4(0,0,800,600),scissor=viewport.clone(),scissorTest=false,color=new THREE.Color(0x123456),alpha=.4,calls=0;
  const renderer={autoClear:true,getViewport:v=>v.copy(viewport),getScissor:v=>v.copy(scissor),getScissorTest:()=>scissorTest,getClearColor:c=>c.copy(color),getClearAlpha:()=>alpha,setViewport:(...v)=>{viewport=v[0]?.isVector4?v[0].clone():new THREE.Vector4(...v);},setScissor:(...v)=>{scissor=v[0]?.isVector4?v[0].clone():new THREE.Vector4(...v);},setScissorTest:v=>{scissorTest=v;},setClearColor:(c,a)=>{color=new THREE.Color(c);alpha=a;},clear(c,d,s){assert.equal(c,false,'HUD must preserve the main model color buffer');assert.equal(d,true);assert.equal(s,false);},render(){calls++;}};
  const check=()=>{assert.deepEqual(viewport.toArray(),[0,0,800,600]);assert.deepEqual(scissor.toArray(),[0,0,800,600]);assert.equal(scissorTest,false);assert.equal(renderer.autoClear,true);assert.equal(color.getHexString(),'123456');assert.equal(alpha,.4);};
  reference.render(renderer,{x:10,y:20,width:160,height:80});check();assert.equal(calls,1);renderer.render=()=>{throw Error('GPU failure');};assert.throws(()=>reference.render(renderer,{x:10,y:20,width:160,height:80}));check();reference.dispose();reference.render(renderer,{x:10,y:20,width:160,height:80});
});

test('ruler DOM hides in 2D, changes reference without a second context, and disposes listeners',()=>{
  const saved=globalThis.document,listeners=new Map();let removed=0;const element=()=>({style:{},dataset:{},clientWidth:160,clientHeight:80,setAttribute(){},append(){},addEventListener(type,fn){listeners.set(this,fn);},removeEventListener(type,fn){assert.equal(listeners.get(this),fn);listeners.delete(this);},remove(){removed++;}});
  try{globalThis.document={createElement:element};const ruler=createViewerScaleRuler(element()),c=camera(),options={camera:c,reference:new THREE.Vector3(),width:800,height:600};ruler.update(options);assert.equal(ruler.element.hidden,false);assert.equal(ruler.getState().reference.id,'usb-c');ruler.update({...options,visible:false});assert.equal(ruler.element.hidden,true);assert.equal(ruler.element.style.display,'none');assert.equal(ruler.getState(),null);ruler.update({...options,immersive:true});assert.equal(ruler.element.style.bottom,'16px');for(const [width,height]of [[800,240],[390,844],[368,388]]){ruler.update({...options,width,height});assert.equal(ruler.element.dataset.compact,'true',`${width}×${height} must keep the scale HUD above the bottom startup copy`);assert.equal(ruler.element.style.top,'48px');assert.equal(ruler.element.style.bottom,'auto');}ruler.dispose();ruler.dispose();assert.equal(removed,1);assert.equal(listeners.size,0);}finally{if(saved===undefined)delete globalThis.document;else globalThis.document=saved;}
});

test('one DOM legend explains schematic guides without adding model labels',()=>{
  const saved=globalThis.document,nodes=[],element=()=>{const node={style:{},dataset:{},clientWidth:160,clientHeight:80,setAttribute(){},append(){},addEventListener(){},removeEventListener(){},remove(){}};nodes.push(node);return node;};let ruler;
  try{globalThis.document={createElement:element};ruler=createViewerScaleRuler(element());const legend=nodes.find(n=>n.className==='viewer-assembly-legend'),options={camera:camera(),reference:new THREE.Vector3(),width:444,height:238};ruler.update({...options,assemblyHint:true});assert.equal(legend.textContent,'虚线为位置／装配示意');assert.equal(legend.hidden,false);assert.equal(ruler.element.dataset.compact,'true');ruler.update({...options,assemblyHint:false});assert.equal(legend.hidden,true);}finally{ruler?.dispose();if(saved===undefined)delete globalThis.document;else globalThis.document=saved;}
});


test('size-reference identity stays explicit for every view and follows user hide/show choices',()=>{
  const saved=globalThis.document,nodes=[],element=()=>{const node={style:{},dataset:{},children:[],attributes:{},clientWidth:160,clientHeight:80,setAttribute(k,v){this.attributes[k]=v;},append(...children){this.children.push(...children);},addEventListener(k,f){this[k]=f;},removeEventListener(k){delete this[k];},remove(){}};nodes.push(node);return node;};let ruler;
  try{globalThis.document={createElement:element};ruler=createViewerScaleRuler(element());const select=nodes.find(n=>n.className==='viewer-scale-reference-select'),purpose=nodes.find(n=>n.className==='viewer-scale-reference-purpose'),stage=nodes.find(n=>n.className==='viewer-scale-reference-stage'),options={camera:camera(),reference:new THREE.Vector3()};
    assert.deepEqual(select.children.map(n=>[n.value,n.textContent]),[['usb-c','USB-C 尺寸参照'],['usb-a','USB-A 尺寸参照'],['','隐藏参照物']]);assert.equal(purpose.textContent,'仅比较尺寸，不表示接口或插合');assert.equal(stage.attributes['aria-label'],'独立尺寸参照物；与产品接口选择无关');
    for(const [width,height]of[[800,600],[444,238],[390,844]])for(const assemblyHint of[true,false]){ruler.update({...options,width,height,assemblyHint});assert.equal(purpose.hidden,false);assert.equal(ruler.getState().reference.id,'usb-c');}
    select.value='';select.change();assert.equal(purpose.hidden,true);assert.equal(stage.hidden,true);select.value='usb-a';select.change();assert.equal(purpose.hidden,false);assert.equal(ruler.getState().reference.id,'usb-a');
    ruler.update({...options,width:800,height:600,visible:false});assert.equal(ruler.element.hidden,true);ruler.update({...options,width:800,height:600});assert.equal(purpose.hidden,false);assert.equal(ruler.getState().reference.id,'usb-a');
  }finally{ruler?.dispose();if(saved===undefined)delete globalThis.document;else globalThis.document=saved;}
});

test('the narrow workbench keeps the size selector visible and respects the chosen reference across resizes',()=>{
  const prior=globalThis.document,nodes=[];
  const element=()=>{const node={style:{},dataset:{},clientWidth:90,clientHeight:32,options:[],append(...items){this.options.push(...items);},setAttribute(){},addEventListener(k,fn){this[k]=fn;},removeEventListener(k){delete this[k];}};nodes.push(node);return node;};
  let ruler;
  try {
    globalThis.document={createElement:element};
    ruler=createViewerScaleRuler(element(),{workbench:true});
    const select=nodes.find(node=>node.className==='viewer-scale-reference-select');
    const update=(width,height=350)=>ruler.update({width,height,camera:camera(),reference:new THREE.Vector3()});
    update(390);
    assert.equal(select.value,'');assert.equal(ruler.getState().reference,null);
    assert.equal(select.options[2].textContent,'尺寸参照');
    assert.equal(select.options[0].textContent,'USB-C 参照');
    update(860);assert.equal(select.value,'usb-c');
    assert.equal(select.options[0].textContent,'USB-C 参照');
    update(860,500);assert.equal(select.options[0].textContent,'USB-C 尺寸参照');
    select.value='usb-a';select.change();update(390);
    assert.equal(ruler.getState().reference.id,'usb-a');
    select.value='';select.change();update(860);
    assert.equal(ruler.getState().reference,null);
  } finally {
    ruler?.dispose();
    if(prior===undefined)delete globalThis.document;else globalThis.document=prior;
  }
});
