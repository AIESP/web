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

const posts=[1,2,3,4].map(n=>({id:'post-'+n,shape:'cylinder',sizeM:[.01,.03,.01],
  positionM:[n%2?-.02:.02,.015,n<3?-.02:.02],color:red}));
const bracket='创建一个托架，先将四根立柱全部保存为红色，再把 post-1、post-2 改成蓝色，最后读回整个托架';
const initial=save(null,{parts:posts});
const repaint=(n,color=blue)=>change(null,{part:{...posts[n-1],color},modelId:id});
const painted=posts.map((p,i)=>i<2?{...p,color:blue}:p);
const finalRead=read(null,{parts:painted});

test('a partial repaint verifies the named posts only, preserving red siblings and any unrelated base',()=>{
  for(const p of [bracket,
    '创建1个托架模型，先保存4根红色立柱，然后仅把前两根改为蓝色，再读回全部',
    '新建一个支架，先设置四根立柱为 #ff0000，保存后将 post-1 与 post-2 改为 #0000ff，另两根保持红色，最后读回',
    '创建一个模型。先四根全红，再仅将 post-1 和 post-2 改成蓝色，post-3、post-4 仍为红色。读回。',
    'Create a bracket with four red posts. Then change only post-1 and post-2 to blue, read it back.',
  ]){
    const parts=[{id:'base',color:'#999999'},...posts];
    const start=save(null,{parts});
    assert.equal(taskFocus(p).create,true,p);
    assert.deepEqual(modelPlan(p).sequence,[red,blue],p);
    assert.match(taskInstructions(p,null,false),/only to the requested subset/,p);
    const r=review([start],p);
    assert.deepEqual(r.hintFor(start.requestId)?.nextPartCheck,{id,partId:'post-1',save:blue},p);
    r.record(repaint(1));
    assert.deepEqual(r.hintFor('model_part_set')?.nextPartCheck,{id,partId:'post-2',save:blue},p);
    r.record(repaint(2));
    assert.deepEqual(r.hintFor('model_part_set')?.nextPartCheck,{id,read:'model_part_read'},p);
    assert.equal(r.unconfirmed,true,p);
    r.record(read(null,{parts:[parts[0],...painted]}));
    assert.equal(r.unconfirmed,false,p);
    assert.equal(r.verifiedRead,true,p);
  }
  const noRead=review([initial,repaint(1),repaint(2)],bracket.split('，最后')[0]);
  assert.equal(noRead.unconfirmed,false);
  assert.equal(noRead.verifiedRead,false);
  assert.equal(noRead.contradicts('已读回。'),true);
  assert.deepEqual(partEvidence(finalRead,zh=>zh).groups,[
    {color:'#0000FF',ids:['post-1','post-2']},{color:'#FF0000',ids:['post-3','post-4']},
  ]);
  assert.equal(partEvidence(initial,zh=>zh).swatch,'#FF0000');
  assert.equal(partEvidence({...initial,stage:'accepted'},zh=>zh),'');
});

test('a blue-only save, missing step, wrong sibling, geometry mismatch or unrelated read cannot certify a bracket',()=>{
  const complete=[initial,repaint(1),repaint(2)];
  for(const steps of [
    [save(null,{parts:painted}),finalRead],
    [initial,repaint(1),finalRead],
    [initial,repaint(1),{...repaint(2),ok:false},finalRead],
    [initial,repaint(1),{...repaint(2),stage:'accepted'},finalRead],
    [...complete,repaint(3),read(null,{parts:painted.map((p,i)=>i===2?{...p,color:blue}:p)})],
    [...complete,read(null,{parts:painted.slice(0,2)})],
    [...complete,read(null,{parts:painted,id:'other'})],
    [...complete,read(null,{parts:painted.map((p,i)=>i===2?{...p,sizeM:[.01,.01,.01]}:p)})],
    [...complete,read(null,{parts:painted.map((p,i)=>i===0?{...p,positionM:[0,0,0]}:p)})],
    [initial,repaint(1),finalRead,repaint(2)],
    [initial,repaint(1),read(null,{parts:[painted[0],...posts.slice(1)]}),repaint(2),read(null,{parts:[painted[1]]})],
    [initial,repaint(1),change(null,{modelId:'other',part:painted[1]}),finalRead],
    [save(null,{parts:posts.slice(0,3)}),repaint(1),repaint(2),read(null,{parts:painted.slice(0,3)})],
    [...complete,applied('model_part_remove',{modelId:id,partId:'post-4'}),finalRead],
  ]){
    const r=review(steps,bracket);
    assert.equal(r.unconfirmed,true);
    assert.equal(r.verifiedRead,false);
  }
  // The original one-part case must not gain credit from the four-post case.
  assert.equal(review([save(blue)],prompt).unconfirmed,true);
  for(const scope of ['其中两根','左侧两根','除 post-3、post-4 之外的两根','post-1、post-7']){
    const ambiguous=review([initial],bracket.replace('post-1、post-2',scope));
    assert.equal(ambiguous.unconfirmed,true);
    assert.equal(ambiguous.hintFor('model_save')?.nextPartCheck?.save,undefined);
    assert.match(ambiguous.explain(zh=>zh),/范围/);
  }
});

test('do not turn a narrow instruction into all, or narrow an explicit all-parts edit',()=>{
  const named='新建托架模型，先把四根立柱设为红色，再把 post-2、post-4 改成蓝色，读回';
  const changed=posts.map((p,i)=>i%2?{...p,color:blue}:p);
  const r=review([initial,repaint(2)],named);
  assert.deepEqual(r.hintFor('model_part_set')?.nextPartCheck,{id,partId:'post-4',save:blue});
  r.record(repaint(4));r.record(read(null,{parts:changed}));
  assert.equal(r.unconfirmed,false);
  const all=bracket.replace('post-1、post-2','所有立柱');
  assert.equal(review([initial,repaint(1),repaint(2),finalRead],all).unconfirmed,true);
  assert.equal(review([initial,...posts.map((p,i)=>repaint(i+1)),read(null,{parts:posts.map(p=>({...p,color:blue}))})],all).unconfirmed,false);
});

test('show measured dimensions from shape receipts and withhold confirmation for a missing housing',()=>{
  const eye={...part(red,'eye'),shape:'ring',sizeM:[.01,.01,.004],wallM:.002,startDeg:0,sweepDeg:360};
  const band={...eye,id:'rear-band',sizeM:[.0576,.0576,.002],wallM:.0024};
  const lug={...part(red,'lug'),shape:'roundedBox',sizeM:[.003,.008,.003],radiusM:.001};
  const p='新建挂绳外壳，绑定当前产品并读回';
  const fake={parts:[eye,lug]};
  assert.equal(review([save(red,fake),read(red,fake)],p).verifiedRead,false);
  const full={parts:[eye,band,lug]};
  const result=applied('model_case_create',{created:true,model:model(red,full)});
  assert.equal(review([result,read(red,full)],p).verifiedRead,true);
  assert.equal(partEvidence(result,zh=>zh).dimensions,'外径 57.6 mm · 壁厚 2.4 mm · 挂绳孔径 6 mm');
  assert.match(partEvidence(change(red,{part:eye}),zh=>zh).dimensions,/内径 6 mm · 壁厚 2 mm/);
  assert.match(partEvidence(read(red,{parts:[lug]}),(zh,en)=>en).dimensions,/Rounded box · 3 × 8 × 3 mm · R1 mm/);
  assert.equal(review([result,read(red,{parts:[{...eye,wallM:.001},band,lug]})],p).verifiedRead,false);
});

test('unit-bearing edits need a matching part write and a subsequent read when requested',()=>{
  const p='把挂绳外壳的左耳座 left-lug 的圆角半径改为 1.1 mm，保存后读回。';
  const lug={...part(red,'left-lug'),shape:'roundedBox',sizeM:[.003,.008,.003],radiusM:.0011};
  const write=part=>change(red,{part}),receipt=part=>read(red,{parts:[part]});
  assert.equal(review([receipt(lug)],p).unconfirmed,true);
  assert.equal(review([write(lug)],p).unconfirmed,true);
  for(const other of [{...lug,id:'right-lug'},{...lug,radiusM:.0012}]){
    const failed=review([write(other),receipt(other)],p);
    assert.equal(failed.verifiedRead,false);
    assert.match(failed.explain(zh=>zh),/left-lug.*1.1 mm/);
  }
  assert.equal(review([write(lug),receipt(lug)],p).verifiedRead,true);
  assert.equal(createPartReview('只读，查看外壳左耳座的圆角半径是否为 1.1 mm',target),null);
  assert.equal(taskFocus('修改固件，把屏幕圆角半径设为 1 mm').resize,false);
  const edge={...part(blue,'arc'),shape:'ring',sizeM:[.014,.014,.003],startDeg:15,sweepDeg:80,edgeRadiusM:.0004,wallM:.002};
  const edit='把圆弧的起始角设为 15°，圆弧角设为 80 度，边缘圆角改成 0.4 毫米，内径 10 mm，完成后读回';
  assert.equal(review([write(edge),receipt(edge)],edit).verifiedRead,true);
  for(const key of ['sweepDeg','startDeg','edgeRadiusM','wallM']){
    const wrong={...edge,[key]:edge[key]/2};
    assert.equal(review([write(wrong),receipt(wrong)],edit).verifiedRead,false,key);
  }
});

test('a correct read of an incorrect template parameter is still unverified',()=>{
  const eye={...part(red,'eye'),shape:'ring',sizeM:[.01,.01,.004],wallM:.002,startDeg:0,sweepDeg:360};
  const band={...eye,id:'rear-band',sizeM:[.0576,.0576,.002],wallM:.0024};
  const full={parts:[eye,band],productId:'m5stack-stopwatch'};
  const result=applied('model_case_create',{created:true,model:model(red,full)});
  const p='给 StopWatch 新建挂绳外壳，单侧间隙 0.4 mm，壁厚 2.4 mm，挂绳孔径 6 mm，读回';
  const steps=[result,read(red,full)];
  assert.equal(review(steps,p).verifiedRead,true);
  for(const [from,to] of [['0.4','0.8'],['2.4','2'],['6 mm','7 mm']]){
    const failed=review(steps,p.replace(from,to));
    assert.equal(failed.unconfirmed,true);
    assert.match(failed.explain(zh=>zh),/保存值为/);
  }
  const request='Create a lanyard case, wall thickness 2.4 mm, eye diameter 7 mm. Read back.';
  assert.equal(review(steps,request).verifiedRead,false);
  assert.equal(review(steps,request.replace('7 mm','6 mm')).verifiedRead,true);
});
