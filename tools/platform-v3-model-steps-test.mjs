import test from 'node:test';
import assert from 'node:assert/strict';
import {createPartReview,partAdvice} from '../web/platform/v3/agent/part-review.js';
import {modelPlan,partEvidence} from '../web/platform/v3/agent/model-steps.js';
import {taskFocus} from '../web/platform/v3/agent/tool-discovery.js';
import {taskInstructions} from '../web/platform/v3/agent/task-instructions.js';

const id='frame',partId='front',productId='test-device',red='#ff0000',blue='#0000ff';
const target={productId};
const prompt='创建一个绑定当前产品的立方体模型，先红后蓝并读回';
const part=(color,id=partId)=>({id,color});
const model=(color,extra={})=>({id,productId,parts:[part(color)],...extra});
const applied=(name,value,requestId=name)=>({ok:true,name,stage:'applied',value,requestId});
const save=(color,extra)=>applied('model_save',{created:true,model:model(color,extra)});
const change=(color,extra)=>applied('model_part_set',{created:false,modelId:id,part:part(color),productId,...extra});
const read=(color,extra)=>({name:'model_part_read',ok:true,stage:'executed',value:model(color,extra)});
const review=(steps,p=prompt)=>{
  const r=createPartReview(p,target);
  for(const step of steps)r.record(step);
  return r;
};

test('short and explicit ordered color tasks require separate saves and a matching subsequent read',()=>{
  for(const question of [prompt,'新建一个名为 Skydive 的模型，先红色再蓝色并读回',
    '创建红色长方体，修改成蓝色并读回',
    '给这个部件先红后蓝并读回','Create a cube. First red then blue, read it back.',
    '先 #FF0000，然后 #0000ff，回读核对','先保存红色 (#FF0000)，后改蓝色 (#0000FF) 并重新读取']){
    assert.deepEqual(modelPlan(question).sequence,[red,blue],question);
    assert.equal(modelPlan(question).readBack,true,question);
    assert.equal(review([],question).unconfirmed,true,question);
    assert.equal(review([save(blue),read(blue)],question).unconfirmed,true,question);
    assert.equal(review([save(red),change(blue)],question).unconfirmed,true,question);
    assert.equal(review([save(red),change(blue),read(blue)],question).unconfirmed,false,question);
  }
  assert.deepEqual(modelPlan('前腿红色，后腿蓝色').sequence,[]);
  assert.deepEqual(modelPlan('红色和蓝色各一个方块').sequence,[]);
  assert.equal(modelPlan('新增红色立方体，不用读回').readBack,false);
  assert.equal(modelPlan('确认是否绑定产品').binding,null);
  assert.equal(taskFocus('为设备新建模型连接').create,false);
  assert.equal(taskFocus('添加贴纸到外壳上').create,false);
  assert.match(taskInstructions(prompt,null,false),/separate saves.*#ff0000 then #0000ff/);
  assert.match(taskInstructions(prompt,null,false),/After the last save call model_part_read/);
});

test('bad, stale, unrelated and partial receipts cannot verify or reattribute the sequence',()=>{
  for(const steps of [
    [save(red),{...change(blue),stage:'accepted'},read(blue)],
    [save(red),{...change(blue),ok:false},read(blue)],
    [save(red),read(blue),change(blue)],
    [save(red),change(blue),read(red)],
    [save(red),change(blue),{...read(blue),stage:'applied'}],
    [save(red),change(blue),{...read(blue),ok:false}],
    [save(red),change(blue),read(blue,{id:'different'})],
    [save(red),change(blue),read(blue,{parts:[part(blue,'different')]})],
    [save(red),change(blue,{modelId:'different'}),read(blue)],
    [save(red),change(blue,{part:part(blue,'other')}),read(blue)],
    [save(red),change(blue),read(blue),change(red)],
    [save(red),change(blue),read(blue),applied('model_part_remove',{modelId:id,partId})],
    [save(red),change(blue),read(blue),applied('model_remove',{id})],
    [save(red),applied('model_remove',{id}),save(blue),read(blue)],
  ])assert.equal(review(steps).unconfirmed,true);
  const all=review([save(red),change(blue),read(blue)]);
  assert.equal(all.verifiedRead,true);
  assert.equal(all.contradicts('已先后保存并读回，部件未绑定产品。'),true);
  assert.equal(all.contradicts('已读回，已绑定产品。'),false);
});

test('only saved parametric product links count, independently of anchors and assembly mounts',()=>{
  for(const attributes of [{productId:null},{productId:'another'},{mount:{bodyId:'body'}}]){
    const steps=[save(red,attributes),change(blue,attributes),read(blue,attributes)];
    assert.equal(review(steps).unconfirmed,true);
  }
  const independent=[save(red,{productId:undefined,anchor:'top'}),change(blue,{productId:null}),read(blue,{productId:undefined})];
  const r=review(independent,'新增一个独立模型，先红后蓝并回读');
  assert.equal(r.unconfirmed,false);
  assert.equal(r.contradicts('已经绑定到当前产品。'),true);
  assert.match(partEvidence(independent[0],zh=>zh).binding,/未绑定产品/);
  assert.match(partEvidence(read(blue),zh=>zh).binding,/test-device/);
  assert.equal(review([save(red),change(blue),read(blue,{productId:null})]).unconfirmed,true);
  assert.equal(review([save(red),change(blue),{...read(blue),value:{modelId:id,part:part(blue),productId}}]).unconfirmed,false);
  assert.equal(review([save(red)],'创建红色模型并读回').unconfirmed,true);
  assert.equal(review([save(red),read(red)],'创建红色模型并读回').unconfirmed,false);
});

test('per-step follow-up hints are stable and cannot authorize replacing a prior record',()=>{
  const r=review([]),first=save(red);
  const withReceipt=v=>({messages:[{role:'tool',name:v.name,content:JSON.stringify(v)}]});
  const input=withReceipt(first);
  r.record(first);
  const sent=partAdvice(input,r);
  assert.deepEqual(JSON.parse(sent.messages[0].content).nextPartCheck,{id,partId,save:blue});
  const second=change(blue);r.record(second);
  assert.equal(JSON.parse(partAdvice(withReceipt(second),r).messages[0].content).nextPartCheck.read,'model_part_read');
  r.record(read(blue));
  assert.deepEqual(partAdvice(input,r),sent);
  assert(!input.messages[0].content.includes('nextPartCheck'));
  assert.equal(r.createdHere(id,partId),true);
  assert.equal(r.createdHere('another',partId),false);
  assert.equal(r.createdHere(id,'another'),false);
  assert.equal(review([read(blue)]).createdHere(id,partId),false);
  assert.equal(review([{...first,value:{model:model(red)}}]).createdHere(id,partId),false);
  r.record(applied('model_remove',{id}));
  assert.equal(r.createdHere(id,partId),false);
});

test('a mesh read-back matches the exact changed node and final effective color',()=>{
  const paint=color=>applied('model_mesh_color',{id,parts:[{nodeId:'leg',effectiveColor:color}]});
  const inspect=node=>({ok:true,stage:'executed',name:'model_mesh_inspect',value:{id,nodes:[{id:node,effectiveColor:blue}]}});
  const r=review([paint(red),paint(blue),inspect('another')],'前腿先红后蓝并读回');
  assert.equal(r.unconfirmed,true);
  r.record(inspect('leg'));
  assert.equal(r.unconfirmed,false);
});

test('preservation clauses do not erase creation guards, ordered edits or an explicit product link',()=>{
  for(const text of [
    '先不要改固件，创建一个绑定当前产品的 Skydive 模型，先红后蓝并读回',
    '不要改代码，新增一个长方体，先红后蓝并读回',
    '创建一个 Skydive 模型，保留现有固件，先红后蓝并读回',
    '创建模型，保留现有源码，先红后蓝并读回',
  ]){
    const r=review([save(blue)],text);
    assert.equal(r.creating,true,text);
    assert.equal(r.unconfirmed,true,text);
  }
  const p='新增一个绑定当前产品的支架，先红色再蓝色，最后读回确认是否绑定到当前产品';
  const independent=[save(red,{productId:undefined}),change(blue,{productId:null}),read(blue,{productId:undefined})];
  assert.equal(review(independent,p).unconfirmed,true);
  assert.equal(review([save(red),change(blue),read(blue)],p).unconfirmed,false);
  assert.equal(review(independent,'新增一个支架，先红后蓝并读回，报告是否绑定产品').unconfirmed,false);
});

test('one literal is checked on creation and does not replace the final step of a sequence',()=>{
  const p='为设备新建颜色为 #FF0000 的模型并读回';
  const wrong=review([save(blue),read(blue)],p);
  assert.equal(wrong.unconfirmed,true);
  assert.equal(wrong.verifiedRead,false);
  assert.equal(review([save(red),read(red)],p).unconfirmed,false);
  assert.equal(review([save(red),change(blue),read(blue)],'给这个部件先 #FF0000 再改成蓝色，读回确认').unconfirmed,false);
});

test('existing color descriptions and separate parts do not invent an additional paint operation',()=>{
  for(const text of ['把红色车轮改为蓝色并读回','左腿改为红色，右腿改为蓝色并读回',
    '新增一个红色方块，再新增一个蓝色方块，读回两个模型','新增一个模型，左腿改为红色，右腿改为蓝色并读回'])
    assert.deepEqual(modelPlan(text).sequence,[],text);
  assert.equal(review([change(blue),read(blue)],'把红色车轮改为蓝色并读回').unconfirmed,false);
  const both={parts:[part(red,'left'),part(blue,'right')]};
  assert.equal(review([save(null,both),read(null,both)],'新增一个模型，左腿改为红色，右腿改为蓝色并读回').unconfirmed,false);
});
