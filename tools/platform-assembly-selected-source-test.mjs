import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createAssemblyPreview,normalizeAssemblyPresentation} from '../web/platform/assembly-preview.js';

const end=(nodeId,portId)=>({nodeId,portId});
function fixture(){
  const root=new THREE.Group(),parent=new THREE.Group();root.add(parent);
  const make=(id,x)=>{const group=new THREE.Group(),carrier=new THREE.Group();group.name=id;group.position.x=x;parent.add(group);group.add(new THREE.Mesh(new THREE.BoxGeometry(24,32,10),new THREE.MeshBasicMaterial()),carrier);
    const anchor=new THREE.Object3D();anchor.name='connector:source:mouth';anchor.position.set(0,-16,3);anchor.userData={kind:'connector-anchor',normal:[0,-1,0],sourceIds:['own-source']};carrier.add(anchor);
    const connector={type:'HY2.0-4P',anchor,normal:new THREE.Vector3(0,-1,0),sourceIds:['own-source'],allowConnections:false};
    return{root:group,carrier,anchor,connectors:{source:connector},ready:true,bounds:new THREE.Box3().setFromObject(group)};};
  const models=new Map([['a',make('a',0)],['b',make('b',70)]]),links=[{id:'saved',kind:'cable',a:end('a','source'),b:end('b','source'),electrical:{pins:['black','red','yellow','white'],protocols:['i2c'],bridge:'unchanged'},notes:'saved exact identity'}];
  const graph={devices:[{id:'a',catalogId:'same-sku'},{id:'b',catalogId:'same-sku'}],links};
  const presentation=normalizeAssemblyPresentation({graph,ports:['a','b'].map(id=>({id,ports:[{id:'source',name:'Own source mouth',direction:id==='a'?'out':'in',connector:'HY2.0-4P'},{id:'old',name:'Saved legacy',direction:'out',connector:'HY2.0-4P',legacyUnmapped:true}]}))});
  return{root,parent,models,graph,presentation};
}
const registry=models=>[...models].map(([id,m])=>[id,Object.fromEntries(Object.entries(m.connectors).map(([k,v])=>[k,{type:v.type,normal:v.normal.toArray(),sourceIds:v.sourceIds,allowConnections:v.allowConnections,pinOrder:v.pinOrder}]))]);

for(const selectedId of ['a','b'])test(`selected linked source ${selectedId} stays at actual mouth while cable guide stays schematic through transforms`,()=>{
  const originalDocument=globalThis.document,drawn=[];let preview;
  try{
    globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},fillText(text){drawn.push(text);}})})};
    const f=fixture(),graphBefore=structuredClone(f.graph),registryBefore=registry(f.models);preview=createAssemblyPreview();
    for(const [translation,rotation,inspection]of [[[0,0,0],[0,0,0],0],[[13,-8,6],[.4,-.8,.25],.5],[[-22,9,15],[-.3,.9,-.2],1],[[0,0,0],[0,0,0],0]]){
      for(const [id,m]of f.models){m.root.position.set((id==='a'?0:70)+translation[0],translation[1],translation[2]);m.root.rotation.set(...rotation);m.carrier.position.set(5*inspection,0,12*inspection);}
      f.root.updateMatrixWorld(true);for(const m of f.models.values())m.bounds=new THREE.Box3().setFromObject(m.root);
      const baseline=preview.update({parent:f.parent,relativeTo:f.root,presentation:f.presentation,models:f.models});
      const route=structuredClone(preview.group.getObjectByName('assembly-preview-link:saved').userData.routePoints),baselineEnd=baseline.ports.find(p=>p.nodeId===selectedId);
      assert.equal(baselineEnd.positionStatus,'schematic-position');
      const state=preview.update({parent:f.parent,relativeTo:f.root,presentation:f.presentation,models:f.models,selected:end(selectedId,'source')}),selected=state.ports.find(p=>p.selected),m=f.models.get(selectedId),world=m.anchor.getWorldPosition(new THREE.Vector3()),normal=new THREE.Vector3(0,-1,0).transformDirection(m.anchor.matrixWorld);
      assert.equal(selected.positionStatus,'source-anchor','selected mouth must not be taken by schematic link deduplication');
      assert.ok(new THREE.Vector3(...selected.position).distanceTo(world)<1e-10);
      assert.ok(new THREE.Vector3(...selected.normal).distanceTo(normal)<1e-10);
      assert.ok(new THREE.Vector3(...selected.position).distanceTo(new THREE.Vector3(...baselineEnd.position))>1);
      assert.equal(drawn.at(-1),'Own source mouth','source label must not say position schematic');
      assert.deepEqual(state.links,[{id:'saved',kind:'cable',rendering:'schematic'}]);
      assert.deepEqual(preview.group.getObjectByName('assembly-preview-link:saved').userData.routePoints,route,'visual selection cannot relocate the schematic electrical guide');
      assert.equal(preview.group.getObjectByName('grove-cable-visual-only'),undefined);
      assert.deepEqual(f.graph,graphBefore,'all saved endpoint/electrical fields remain exact');assert.deepEqual(registry(f.models),registryBefore,'visual observation never grants physical permissions');
    }
  }finally{preview?.dispose();if(originalDocument===undefined)delete globalThis.document;else globalThis.document=originalDocument;}
});

test('selected legacy remains schematic even if a same-named source anchor exists, and a display source never becomes a verified cable',()=>{
  const originalDocument=globalThis.document,drawn=[];let preview;
  try{
    globalThis.document={createElement:()=>({getContext:()=>({fillRect(){},fillText(t){drawn.push(t);}})})};
    const f=fixture(),m=f.models.get('a'),old=m.anchor.clone();old.name='connector:old:mouth';m.carrier.add(old);m.connectors.old={...m.connectors.source,anchor:old};
    f.presentation.links[0].a=end('a','old');preview=createAssemblyPreview();
    let state=preview.update({parent:f.parent,relativeTo:f.root,presentation:f.presentation,models:f.models,selected:end('a','old')}),s=state.ports.find(p=>p.selected);
    assert.equal(s.positionStatus,'schematic-position');assert.equal(s.normal,undefined);assert.equal(s.focusNormal,undefined);assert.deepEqual(s.focusSamples,[]);assert.match(drawn.at(-1),/位置示意|Position schematic/);assert.equal(state.links[0].rendering,'schematic');
    const only={id:'source',name:'Source observation',direction:'unknown',connector:'HY2.0-4P',displayOnly:true};f.presentation.nodes.get('a').ports[0]=only;f.presentation.links[0].a=end('a','source');
    state=preview.update({parent:f.parent,relativeTo:f.root,presentation:f.presentation,models:f.models,selected:end('a','source')});s=state.ports.find(p=>p.selected);
    assert.equal(s.positionStatus,'source-anchor');assert.equal(drawn.at(-1),'Source observation');assert.equal(state.links[0].rendering,'schematic');assert.equal(preview.group.getObjectByName('grove-cable-visual-only'),undefined);assert.equal(m.connectors.source.allowConnections,false);
  }finally{preview?.dispose();if(originalDocument===undefined)delete globalThis.document;else globalThis.document=originalDocument;}
});
