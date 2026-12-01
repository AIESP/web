import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {normalizeAssemblyPresentation,planAssemblySceneLayout,createAssemblyPreview} from '../web/platform/assembly-preview.js';
import {createSceneView} from '../web/platform/scene-view.js';
import {planPortCameraOrientation} from '../web/platform/viewer-camera.js';
import {currentLocale,setLocale} from '../web/platform/i18n.js';
const HOST='device:host',end=(nodeId,portId)=>({nodeId,portId}),port=(id,direction='out')=>({id,name:id,direction,connector:'HY2.0-4P'}),edge=(id,a,b,kind='cable')=>({id,a,b,kind});
const presentation=(links,ids=['hub','chain','direct','stack','copy'])=>normalizeAssemblyPresentation({graph:{devices:ids.map(id=>({id})),links},ports:[{id:HOST,host:true,ports:[port('grove'),port('grove-1'),port('direct'),port('stack')]},...ids.map(id=>({id,ports:[port('in','in'),port('out'),port('unknown')]}))]});
const model=(root,x,connectors={})=>{const part=new THREE.Group();part.add(new THREE.Mesh(new THREE.BoxGeometry(24,32,10),new THREE.MeshStandardMaterial()));part.position.set(x,0,0);root.add(part);return {root:part,ready:true,connectors,bounds:new THREE.Box3().setFromObject(part)};};
function socket(model,id){const anchor=new THREE.Object3D();anchor.position.set(10,0,6);model.root.add(anchor);return model.connectors[id]={type:'HY2.0-4P',anchor,normal:new THREE.Vector3(0,0,1),allowConnections:true,pinOrder:['gnd','vcc','signal1','signal2'],sourceIds:['fixture']};}

test('graph depth layout separates repeated instances and preserves measured CAD frames',()=>{
  const p=presentation([edge('a',end(HOST,'grove'),end('hub','in')),edge('b',end('hub','out'),end('chain','in'),'bridge'),edge('c',end('chain','out'),end('copy','in'),'stack')]);
  const items=['hub','chain','copy','direct','stack'].map((id,i)=>({id,bounds:{min:[100*i,-16,-5],max:[100*i+24,16,5]},position:[25,20,i]})),before=structuredClone(items),host={min:[-30,-20,-10],max:[30,20,10]},plan=planAssemblySceneLayout(p,items,host);
  assert.deepEqual(plan.map(item=>item.column),[1,2,3,1,1]);assert.deepEqual(items,before);
  const boxes=plan.map(item=>{const source=items.find(s=>s.id===item.id);return {min:source.bounds.min.map((v,i)=>v+item.position[i]),max:source.bounds.max.map((v,i)=>v+item.position[i])};});
  for(let i=0;i<boxes.length;i++){const a=boxes[i];assert.ok(a.min[0]>=host.max[0]+24);for(const b of boxes.slice(i+1))assert.ok(a.max[0]+24<=b.min[0]||b.max[0]+24<=a.min[0]||a.max[1]+24<=b.min[1]||b.max[1]+24<=a.min[1]);}
  assert.deepEqual(planAssemblySceneLayout(p,items.map(item=>({...item,position:plan.find(p=>p.id===item.id).position})),host),plan);
  assert.throws(()=>planAssemblySceneLayout(p,[items[0],items[0]],host));assert.equal(normalizeAssemblyPresentation({graph:{devices:[],links:[]},ports:Array(34).fill({})}),null);
});

test('whole graph renders verified Grove, Hub/Chain, direct/stack and loose endpoints truthfully',()=>{
  const root=new THREE.Group(),parent=new THREE.Group();root.add(parent);const models=new Map([[HOST,model(root,0)],...['hub','chain','direct','stack','copy'].map((id,i)=>[id,model(parent,80+i*55)])]);
  for(const id of [HOST,'hub','copy']){socket(models.get(id),'in');socket(models.get(id),'out');socket(models.get(id),'grove');}
  const links=[edge('verified',end(HOST,'grove'),end('hub','in')),edge('chain',end('hub','out'),end('chain','in'),'bridge'),edge('direct',end('chain','out'),end('direct','in'),'direct'),edge('stack',end('direct','out'),end('stack','in'),'stack'),edge('loose',end('copy','out'),null),edge('unknown',end(HOST,'grove-1'),end('copy','in'))],p=presentation(links),preview=createAssemblyPreview();
  let state=preview.update({parent,relativeTo:root,presentation:p,models,selected:end(HOST,'grove-1')});
  assert.deepEqual(state.links.map(l=>l.rendering),['verified-grove','schematic','schematic','schematic','loose-schematic','schematic']);
  assert.equal(preview.group.getObjectByName('grove-cable-visual-only').userData.assemblyLinkId,'verified');
  for(const kind of['bridge','direct','stack'])assert.ok(preview.group.getObjectByName(`assembly-mate-glyph:${kind}`));
  assert.equal(state.ports.find(port=>port.nodeId===HOST&&port.portId==='grove-1').positionStatus,'schematic-position','numeric port must never be aliased to a different source socket');
  assert.ok(preview.group.getObjectByName('assembly-preview-framing'));assert.ok(state.ports.some(port=>port.selected));
  preview.updateScreenLabels(new THREE.PerspectiveCamera(32,1,.1,2000),600);const sprite=preview.group.children.find(object=>object.isSprite);if(sprite){assert.equal(sprite.material.sizeAttenuation,false);}
  const old=preview.group;let disposed=0;old.traverse(object=>{object.geometry?.addEventListener('dispose',()=>disposed++);});
  models.get('hub').ready=false;state=preview.update({parent,relativeTo:root,presentation:p,models});assert.equal(old.parent,null);assert.ok(disposed>0);assert.equal(state.links[0].rendering,'pending-model');assert.equal(preview.group.getObjectByName('grove-cable-visual-only'),undefined);
  state=preview.update({parent,relativeTo:root,presentation:presentation([]),models,selected:end(HOST,'grove')});assert.equal(state.links.length,0);assert.equal(state.ports.length,1);assert.equal(state.ports[0].positionStatus,'source-anchor');
  preview.dispose();assert.equal(preview.group,null);assert.deepEqual(preview.getState(),{links:[],ports:[],selected:null});
});

test('scene full graph callbacks survive async order, unplug, reparent, product reset and disposal',async()=>{
  const saved=Object.fromEntries(['document','window','ResizeObserver','requestAnimationFrame','fetch'].map(key=>[key,globalThis[key]])),originalLoad=THREE.TextureLoader.prototype.loadAsync,originalAdd=THREE.Group.prototype.add;
  const element=()=>({style:{},dataset:{},classList:{toggle(){}},setAttribute(){},removeAttribute(){},addEventListener(){},removeEventListener(){},append(){},replaceChildren(){},getContext(){return {fillRect(){},fillText(){}};},clientWidth:800,clientHeight:600});
  const geometry=new THREE.BoxGeometry(30,40,10).toNonIndexed(),p=geometry.attributes.position,n=geometry.attributes.normal,raw=[];for(let i=0;i<p.count;i++)raw.push(p.getX(i),p.getY(i),p.getZ(i),n.getX(i),n.getY(i),n.getZ(i));const binary=new Float32Array(raw);
  const loads=new Map(),roots=[];let view;const flush=async()=>{for(let i=0;i<10;i++)await new Promise(resolve=>setImmediate(resolve));};
  const release=id=>{const callback=loads.get(id)?.shift();assert.ok(callback,`missing ${id}`);callback(new THREE.Texture());};
  const def=id=>({id:'same-sku',instanceId:id,assemblyManaged:true,connector:{type:'HY2.0-4P'},visual:{modelUrl:`./assets/test-preview-${id}/model.json`},wiring:{mode:'visual'}});
  const payload=links=>({graph:{devices:['hub','chain'].map(id=>({id,catalogId:'same-sku'})),links},ports:[{id:HOST,host:true,ports:[port('grove'),port('grove-1')]},...['hub','chain'].map(id=>({id,ports:[port('in','in'),port('grove')]}))]});
  try{
    globalThis.document={createElement:element,createElementNS(){throw Error('CPU fixture');}};globalThis.window={devicePixelRatio:1,addEventListener(){},removeEventListener(){}};globalThis.ResizeObserver=class{observe(){}disconnect(){}};globalThis.requestAnimationFrame=()=>1;
    globalThis.fetch=async url=>new Response(new URL(url).pathname.endsWith('model.json')?JSON.stringify({unit:'mm',strideFloats:6,binary:'geometry.bin',parts:[{name:'body',role:'shell',byteOffset:0,vertexCount:binary.length/6,color:'#bbbbbb'}],derivedParts:[{id:'paper',kind:'label',texture:'paper.png',geometry:{sizeMm:[2,2],centerMm:[0,0,5.01]}},{id:'grove',kind:'connector-visual',connectorType:'HY2.0-4P',housingColor:'#eeeeeb',allowConnections:true,pinOrder:['gnd','vcc','signal1','signal2'],sourceIds:['fixture'],geometry:{centerMm:[0,-15,0]}}]}):binary.buffer);
    THREE.TextureLoader.prototype.loadAsync=url=>{const id=new URL(url).pathname.split('/').at(-2).replace('test-preview-','');if(id==='host')return Promise.resolve(new THREE.Texture());return new Promise(resolve=>{const pending=loads.get(id)||[];pending.push(resolve);loads.set(id,pending);});};
    THREE.Group.prototype.add=function(...objects){for(const object of objects)if(object.name==='accessory-assembly')roots.push(object);return originalAdd.apply(this,objects);};
    const mount=element();view=createSceneView(mount);const product={id:'test-preview-host',model:{url:'./assets/test-preview-host/model.json'},runtime:{},controls:[]};view.setProduct(product);await flush();
    const links=[edge('host-hub',end(HOST,'grove'),end('hub','in')),edge('hub-chain',end('hub','grove'),end('chain','in'))];view.setAssemblyPresentation(payload(links));view.setAccessories([def('hub'),def('chain')]);await flush();release('chain');await flush();assert.equal(view.getAssemblyPreview().links[0].rendering,'pending-model');release('hub');await flush();assert.deepEqual(view.getAssemblyPreview().links.map(l=>l.rendering),['verified-grove','verified-grove']);
    const first=roots.at(-1),positions=first.children.filter(c=>c.name.startsWith('accessory:')).map(c=>c.position.toArray());assert.ok(positions[1][0]>positions[0][0]);
    const orientationBeforeUnknown=view.getOrientation();view.selectAssemblyPort(end(HOST,'grove-1'));assert.equal(view.getAssemblyPreview().ports.find(p=>p.portId==='grove-1').positionStatus,'schematic-position');assert.deepEqual(view.getOrientation(),orientationBeforeUnknown,'missing real port coordinates must not rotate toward a schematic rail');
    view.setAssemblyPresentation(payload([{...links[0],b:null},{...links[1],kind:'bridge'}]));assert.deepEqual(view.getAssemblyPreview().links.map(l=>l.rendering),['loose-schematic','schematic']);assert.equal(first.getObjectByName('grove-cable-visual-only'),undefined);
    view.setAssemblyPresentation(payload([edge('reparent',end(HOST,'grove'),end('chain','in'))]));assert.equal(view.getAssemblyPreview().links[0].rendering,'verified-grove');assert.ok(first.getObjectByName('grove-cable-visual-only'));
    const poses={'device:host':[25,10,0],hub:[140,40,3],chain:[210,-30,5]};view.setAssemblyPoses(poses);assert.deepEqual(view.getAssemblyPoses(),poses);const copy=view.getAssemblyPoses();copy.hub[0]=999;assert.equal(view.getAssemblyPoses().hub[0],140);assert.deepEqual(first.getObjectByName('accessory:hub').position.toArray(),poses.hub);assert.deepEqual(first.parent.children.find(o=>o.name==='test-preview-host').position.toArray(),poses['device:host']);
    view.setAssemblyPresentation(payload(links));assert.deepEqual(first.getObjectByName('accessory:chain').position.toArray(),poses.chain);view.setAccessories([def('hub'),def('chain')]);await flush();release('chain');release('hub');await flush();assert.deepEqual(roots.at(-1).getObjectByName('accessory:hub').position.toArray(),poses.hub);assert.deepEqual(roots.at(-1).getObjectByName('accessory:chain').position.toArray(),poses.chain);view.resetView();assert.deepEqual(view.getAssemblyPoses(),poses);assert.throws(()=>view.setAssemblyPoses({hub:[0,0,NaN]}));view.setAssemblyPoses({});assert.deepEqual(view.getAssemblyPoses(),{});
    view.setAssemblyPresentation(payload([]));view.setAccessories([]);assert.equal(view.getAssemblyPreview().links.length,0);assert.equal(view.getAssemblyPreview().ports.length,1,'selected empty host port stays visible without accessories');
    view.selectAssemblyPort(null);view.setAccessories([def('hub')]);await flush();view.setAccessories([]);release('hub');await flush();assert.equal(view.getAssemblyPreview().links.length,0);assert.equal(roots.at(-1).getObjectByName('grove-cable-visual-only'),undefined);
    view.setAccessories([def('hub')]);await flush();view.setProduct(product);release('hub');await flush();assert.deepEqual(view.getAssemblyPreview(),{links:[],ports:[],selected:null});assert.equal(view.getScaleRuler(),null,'2D/GPU fallback cannot claim physical scale');
    view.setAssemblyPresentation(payload(links));view.setAccessories([def('chain')]);await flush();view.dispose();release('chain');await flush();assert.deepEqual(view.getAssemblyPreview(),{links:[],ports:[],selected:null});view=null;
  }finally{view?.dispose();geometry.dispose();THREE.TextureLoader.prototype.loadAsync=originalLoad;THREE.Group.prototype.add=originalAdd;for(const[key,value]of Object.entries(saved))if(value===undefined)delete globalThis[key];else globalThis[key]=value;}
});

test('native mating input never borrows an unrelated primary Grove socket',()=>{
  const root=new THREE.Group(),parent=new THREE.Group();root.add(parent);const host=model(root,0),base=model(parent,70),grove=socket(base,'grove');base.connector=grove;
  const p=presentation([edge('mate',end(HOST,'direct'),end('direct','in'),'direct')]);p.nodes.get('direct').ports.find(p=>p.id==='in').connector='M5-ATOMIC';
  const preview=createAssemblyPreview(),state=preview.update({parent,relativeTo:root,presentation:p,models:new Map([[HOST,host],['direct',base]])});
  assert.equal(state.links[0].rendering,'schematic');assert.equal(state.ports.find(p=>p.nodeId==='direct').positionStatus,'schematic-position');assert.equal(preview.group.getObjectByName('grove-cable-visual-only'),undefined);preview.dispose();
});

test('position-only anchors infer camera facing in model space without inventing connector normals or mating',()=>{
  const root=new THREE.Group(),parent=new THREE.Group();root.add(parent);
  const modelRoot=new THREE.Group(),body=new THREE.Mesh(new THREE.BoxGeometry(80,128,12),new THREE.MeshStandardMaterial());body.position.set(90,-30,7);modelRoot.add(body);root.add(modelRoot);
  const anchor=new THREE.Object3D();anchor.name='connector:position-only:mouth';anchor.userData.kind='connector-anchor';anchor.position.set(90,-29.4,1.15);modelRoot.add(anchor);
  const host={root:modelRoot,ready:true,connectors:{'position-only':{type:'USB-C',anchor,sourceIds:['fixture']}},bounds:null};
  const p=normalizeAssemblyPresentation({graph:{devices:[],links:[]},ports:[{id:HOST,host:true,ports:[{id:'position-only',name:'USB-C',direction:'unknown',connector:'USB-C'}]}]});
  const preview=createAssemblyPreview();
  try{
    for(const angles of [[0,0,0],[.7,-1.1,.4],[Math.PI/2,0,0]]){
      modelRoot.position.set(130,25,-40);modelRoot.rotation.set(...angles);root.updateMatrixWorld(true);host.bounds=new THREE.Box3().setFromObject(modelRoot);
      const state=preview.update({parent,relativeTo:root,presentation:p,models:new Map([[HOST,host]]),selected:end(HOST,'position-only')}),selected=state.ports[0];
      assert.equal(selected.positionStatus,'source-anchor');assert.equal(selected.normal,undefined,'a viewing estimate is not a physical connector normal');
      assert.ok(new THREE.Vector3(...selected.position).distanceTo(anchor.getWorldPosition(new THREE.Vector3()))<1e-6,'marker stays at the actual port');
      const q=planPortCameraOrientation(selected.focusDirection,{up:selected.focusUp,front:selected.focusFront}),rear=new THREE.Vector3(0,0,-1).applyQuaternion(modelRoot.quaternion);
      assert.ok(rear.applyQuaternion(q).z>.9,'translated, off-origin and rotated CAD keeps its rear port facing the camera');
      assert.equal(host.connectors['position-only'].allowConnections,undefined);assert.equal(host.connectors['position-only'].normal,undefined);assert.equal(state.links.length,0);
    }
    const input=model(parent,240);socket(input,'in');
    Object.assign(host.connectors['position-only'],{type:'HY2.0-4P',allowConnections:true,pinOrder:['gnd','vcc','signal1','signal2']});
    const linked=normalizeAssemblyPresentation({graph:{devices:[{id:'input'}],links:[edge('no-normal',end(HOST,'position-only'),end('input','in'))]},ports:[{id:HOST,host:true,ports:[port('position-only')]},{id:'input',ports:[port('in','in')]}]});
    const state=preview.update({parent,relativeTo:root,presentation:linked,models:new Map([[HOST,host],['input',input]])});
    assert.equal(state.links[0].rendering,'schematic','a position estimate never replaces the missing mating normal');
  }finally{preview.dispose();body.geometry.dispose();body.material.dispose();}
});

test('full graph keeps endpoints and guides visible but labels only the selected port',()=>{
  const saved=globalThis.document;let preview;
  try{
    globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},fillText(){}})})};
    const root=new THREE.Group(),parent=new THREE.Group();root.add(parent);const host=model(root,0),hub=model(parent,80);socket(host,'grove');socket(hub,'in');
    const p=presentation([edge('cable',end(HOST,'grove'),end('hub','in')),edge('loose',end('hub','out'),null)]),models=new Map([[HOST,host],['hub',hub]]);preview=createAssemblyPreview();
    let state=preview.update({parent,relativeTo:root,presentation:p,models});assert.equal(preview.group.children.filter(o=>o.isSprite).length,0);assert.equal(state.links.length,2);assert.equal(state.ports.length,3);assert.ok(preview.group.getObjectByName('assembly-preview-link:loose'));
    state=preview.update({parent,relativeTo:root,presentation:p,models,selected:end(HOST,'grove-1')});const sprites=preview.group.children.filter(o=>o.isSprite);assert.equal(sprites.length,1);assert.equal(sprites[0].name,'assembly-port-label:device:host:grove-1');assert.equal(state.ports.find(p=>p.selected).positionStatus,'schematic-position');
    let disposed=0;sprites[0].material.map.addEventListener('dispose',()=>disposed++);preview.update({parent,relativeTo:root,presentation:p,models});assert.equal(disposed,1);assert.equal(preview.group.children.filter(o=>o.isSprite).length,0);
  }finally{preview?.dispose();if(saved===undefined)delete globalThis.document;else globalThis.document=saved;}
});

test('selecting a source-anchored non-Grove port highlights its mouth and rotates the scene camera toward its normal',async()=>{
  const saved=Object.fromEntries(['document','window','ResizeObserver','requestAnimationFrame','fetch'].map(key=>[key,globalThis[key]]));
  const element=()=>({style:{},dataset:{},classList:{toggle(){}},setAttribute(){},removeAttribute(){},addEventListener(){},removeEventListener(){},append(){},replaceChildren(){},getContext(){return {fillRect(){},fillText(){}};},clientWidth:800,clientHeight:600});
  const geometry=new THREE.BoxGeometry(80,128,12).toNonIndexed(),pos=geometry.attributes.position,nor=geometry.attributes.normal,raw=[];
  for(let i=0;i<pos.count;i++)raw.push(pos.getX(i),pos.getY(i),pos.getZ(i),nor.getX(i),nor.getY(i),nor.getZ(i));
  const binary=new Float32Array(raw);
  const flush=async()=>{for(let i=0;i<10;i++)await new Promise(resolve=>setImmediate(resolve));};
  let view;
  try{
    globalThis.document={createElement:element,createElementNS(){throw Error('CPU fixture');}};
    globalThis.window={devicePixelRatio:1,addEventListener(){},removeEventListener(){}};
    globalThis.ResizeObserver=class{observe(){}disconnect(){}};
    globalThis.requestAnimationFrame=()=>1;
    globalThis.fetch=async url=>new Response(new URL(url).pathname.endsWith('model.json')?JSON.stringify({
      unit:'mm',strideFloats:6,binary:'geometry.bin',
      parts:[{name:'body',role:'shell',byteOffset:0,vertexCount:binary.length/6,color:'#c6c8c3'}],
      derivedParts:[
        {id:'usb-c',kind:'connector-visual',connectorType:'USB-C',housingVariant:'recessed',sourceIds:['fixture'],geometry:{centerMm:[0,-63.82,-2.43],rotation:[Math.PI/2,0,0],depthMm:5.5}},
        {id:'rs485',kind:'connector-visual',connectorType:'RS485',sourceIds:['fixture'],geometry:{centerMm:[0,0.6,-5.85],rotation:[0,Math.PI,0],pins:6}},
        {id:'micro-sd',kind:'connector-visual',connectorType:'microSD',sourceIds:['fixture'],geometry:{centerMm:[39.65,-15.25,-1.7],rotation:[Math.PI/2,Math.PI/2,0]}},
      ],
    }):binary.buffer);
    const mount=element();view=createSceneView(mount);
    view.setProduct({id:'test-port-focus',model:{url:'./assets/test-port-focus/model.json'},runtime:{},controls:[]});
    await flush();
    view.setAssemblyPresentation({
      graph:{devices:[],links:[]},
      ports:[{id:HOST,host:true,ports:[
        {id:'usb-c',name:'USB2.0 OTG',direction:'unknown',connector:'USB-C',displayOnly:true},
        {id:'rs485',name:'Ext.Port2',direction:'unknown',connector:'RS485',displayOnly:true},
        {id:'micro-sd',name:'microSD',direction:'unknown',connector:'microSD',displayOnly:true},
      ]}],
    });
    const dotFor=(portId,expectedNormal)=>{
      const before=view.getOrientation();
      view.selectAssemblyPort(end(HOST,portId),{focus:false});
      assert.deepEqual(view.getOrientation(),before,'{focus:false} must preserve restored camera orientation');
      const stateNoFocus=view.getAssemblyPreview().ports.find(p=>p.portId===portId);
      assert.equal(stateNoFocus.positionStatus,'source-anchor',`${portId} highlights at source anchor`);
      assert.ok(new THREE.Vector3(...stateNoFocus.normal).distanceTo(new THREE.Vector3(...expectedNormal))<1e-4);
      view.selectAssemblyPort(end(HOST,portId),{focus:true});
      const q=new THREE.Quaternion(...view.getOrientation());
      return new THREE.Vector3(...expectedNormal).applyQuaternion(q).dot(new THREE.Vector3(0,0,1));
    };
    assert.ok(dotFor('rs485',[0,0,-1])>0.85,'back port rotates to face camera');
    assert.ok(dotFor('usb-c',[0,-1,0])>0.85,'bottom port rotates to face camera');
    assert.ok(dotFor('micro-sd',[1,0,0])>0.85,'right port rotates to face camera');
  }finally{
    view?.dispose();geometry.dispose();
    for(const[key,value]of Object.entries(saved))if(value===undefined)delete globalThis[key];else globalThis[key]=value;
  }
});


test('selected source-port canvas label follows the UI locale without changing source identity',()=>{
  const saved=globalThis.document,language=currentLocale(),drawn=[];let preview;
  try{
    globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},fillText:text=>drawn.push(text)})})};
    const root=new THREE.Group(),parent=new THREE.Group();root.add(parent);const host=model(root,0);socket(host,'grove');
    const p=presentation([]),sourceName='来源标号通道 0（观察）';p.nodes.get(HOST).ports.find(port=>port.id==='grove').name=sourceName;
    preview=createAssemblyPreview();
    for(const locale of ['zh-CN','en','zh-CN']){
      setLocale(locale);preview.update({parent,relativeTo:root,presentation:p,models:new Map([[HOST,host]]),selected:end(HOST,'grove')});
      assert.equal(preview.group.children.filter(object=>object.isSprite).length,1);
      const text=drawn.at(-1);if(locale==='en'){assert.equal(text,'Source-labelled channel 0 (view only)');assert.doesNotMatch(text,/[\u4e00-\u9fff]/);}else assert.equal(text,sourceName);
      assert.equal(p.nodes.get(HOST).ports.find(port=>port.id==='grove').name,sourceName);
    }
  }finally{preview?.dispose();setLocale(language);if(saved===undefined)delete globalThis.document;else globalThis.document=saved;}
});
