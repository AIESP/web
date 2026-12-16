import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {mountAssemblyWorkbench} from '../web/platform/assembly-ui.js';
import {wiringReview} from '../web/platform/v3/accessory-wiring.js';

const load=async name=>JSON.parse(await readFile(new URL('../web/platform/catalog/'+name+'.json',import.meta.url)));
const productId='m5stack-stopwatch',buttonId='m5stack-unit-button-u027';
const catalog={products:(await load('products')).items.filter(item=>item.id===productId),
  accessories:(await load('accessories')).items.filter(item=>item.id===buttonId)};

// Only the element tree, button handlers and disabled states are needed.
class Element {
  children=[];dataset={};style={};classList={add(){}};offsetTop=20;offsetHeight=24;
  append(...children){this.children.push(...children);}
  replaceChildren(...children){this.children=children;}
  addEventListener(type,fn){this['on'+type]=fn;}
  removeEventListener(type){delete this['on'+type];}
  setAttribute(){}
  remove(){}
  querySelector(){return null;}
  find(label){return this.textContent===label?this:this.children.map(child=>child.find(label)).find(Boolean);}
  async click(){assert.equal(this.disabled,false);await this.onclick({currentTarget:this});}
}

async function fixture(t){
  const host=new Element(),apply=new Element(),messages=[],errors=[];
  const state={scene:{productId,accessories:[]},busy:false,accept:true,updates:0};
  const globals={document:{head:new Element(),body:new Element(),createElement:()=>new Element(),createElementNS:()=>new Element()},
    requestAnimationFrame:()=>{},fetch:async url=>new Response(await readFile(url))};
  for(const [key,value] of Object.entries(globals)){
    const original=Object.getOwnPropertyDescriptor(globalThis,key);
    t.after(()=>{if(original)Object.defineProperty(globalThis,key,original);else delete globalThis[key];});
    globalThis[key]=value;
  }
  const editor=mountAssemblyWorkbench({
    container:host,getScene:()=>state.scene,getCatalog:()=>catalog,getDefinitions:()=>catalog.accessories,canEdit:()=>!state.busy,
    onUpdate:async assembly=>{
      if(state.failEdit)throw Error('edit failed');
      state.scene={...state.scene,assembly};editor.render();
    },
    onApply:async next=>{
      if(state.failApply)throw Error('apply failed');
      state.updates++;state.scene=next;editor.render();
    },
    onError:error=>errors.push(error.message),onMessage:message=>messages.push(message),
  });
  await editor.ready;
  const unbind=editor.bindWiringReview(apply,async next=>{
    state.proposal=next;
    if(state.review)return state.review();
    return state.accept;
  });
  t.after(()=>{unbind();editor.dispose();});
  const find=label=>host.find(label);
  return {state,editor,find,apply,messages,errors};
}

test('unlocking after an outer Add re-enables only eligible wiring actions without zoom or repaint',async t=>{
  const {state,editor,find,apply,messages}=await fixture(t);
  state.busy=true;editor.refreshControls();
  await editor.add(buttonId);
  const undo=find('↶ 撤销'),arrange=find('整理'),clear=find('清空拼搭'),diagramApply=find('应用接线到运行设备');
  assert.ok([undo,arrange,clear,apply,diagramApply].every(button=>button.disabled));
  assert.match(messages.at(-1),/草稿.*尚未应用/);
  assert.deepEqual(state.scene.accessories,[]);
  state.busy=false;editor.refreshControls();
  assert.ok([undo,arrange,clear,apply,diagramApply].every(button=>!button.disabled));
  assert.equal(find('↷ 重做').disabled,true);
  state.failEdit=true;
  await assert.rejects(editor.undo(),/edit failed/);
  state.failEdit=false;
  await editor.undo();
  assert.equal(editor.observe().pending,false);
  assert.equal(find('↶ 撤销').disabled,true);
  assert.equal(find('↷ 重做').disabled,false);
  assert.equal(apply.disabled,true);
  assert.equal(state.updates,0);
});

test('both entry points require confirmation and keep the draft on cancel or failure',async t=>{
  const {state,editor,find,apply,messages,errors}=await fixture(t);
  await editor.add(buttonId);
  state.accept=false;await apply.click();
  assert.deepEqual(state.proposal.accessories[0].wiring,{mode:'physical',interfaceId:'grove'});
  assert.equal(state.scene.accessories.length,0);
  state.accept=true;state.failApply=true;
  await find('应用接线到运行设备').click();
  assert.deepEqual(errors,['apply failed']);assert.equal(state.updates,0);
  assert.equal(editor.observe().pending,true);assert.equal(state.scene.accessories.length,0);
  assert.equal(messages.length,1);
  state.failApply=false;await apply.click();
  assert.equal(state.updates,1);assert.equal(editor.observe().pending,false);
  assert.match(messages.at(-1),/选择程序/);assert.equal(apply.disabled,true);
  await editor.edit({type:'clear'});
  assert.equal(apply.disabled,false);assert.equal(state.scene.accessories.length,1);
  await editor.undo();
  assert.equal(editor.observe().pending,false);assert.equal(state.updates,1);
  editor.resetHistory();assert.equal(find('↷ 重做').disabled,true);
});

test('a changed draft invalidates an open review and cannot overwrite the newer revision',async t=>{
  const {state,editor,apply,messages}=await fixture(t);
  await editor.add(buttonId);
  state.review=async()=>{await editor.edit({type:'clear'});return true;};
  await apply.click();
  assert.equal(state.updates,0);
  assert.equal(editor.observe().graph.devices.length,0);
  assert.equal(editor.observe().pending,false);
  assert.match(messages.at(-1),/重新核对/);
});

test('clearing a restored draft cannot mark a running route removed without application',async t=>{
  const {state,editor,apply}=await fixture(t);
  await editor.add(buttonId);
  state.scene.accessories=[{...state.scene.assembly.devices[0],wiring:{mode:'physical',interfaceId:'grove'}}];
  editor.render();
  await editor.edit({type:'clear'});
  assert.equal(editor.observe().pending,true);
  assert.equal(state.scene.accessories.length,1);
  await apply.click();
  assert.equal(editor.observe().pending,false);
  assert.equal(state.scene.accessories.length,0);
});

test('the review distinguishes projected physical and logical routes, visual entries and removals',()=>{
  const item=(id,wiring)=>({id,catalogId:id,wiring});
  const current={accessories:[item('old')]},next={productId,accessories:[
    item(buttonId,{mode:'physical',interfaceId:'grove'}),item('gps',{mode:'logical',port:'uart1'}),item('display',{mode:'visual'}),
  ]};
  const review=wiringReview({current,next,catalog,hasFirmware:true,locale:'en'});
  assert.match(review.title,/StopWatch/);assert.match(review.description,/Restart/);
  assert.deepEqual(review.details.map(group=>group.label),['Connected to controller','Logical inputs','Visual only','Removed from runtime']);
  assert.deepEqual(review.details.map(group=>group.items[0]),['M5Stack Unit Button · U027 · Port A','gps · UART1','display','old']);
  assert.match(wiringReview({current,next,catalog,hasFirmware:false,locale:'zh-CN'}).description,/尚未选择固件/);
});
