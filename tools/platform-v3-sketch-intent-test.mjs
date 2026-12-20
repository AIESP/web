import test from 'node:test';
import assert from 'node:assert/strict';
import {createPartReview} from '../web/platform/v3/agent/part-review.js';
import {taskFocus,requestsSketchStl} from '../web/platform/v3/agent/tool-discovery.js';
import {extrusionPart} from '../web/platform/v3/models/sketch-profile.js';

const holes=[{xMm:20,yMm:10,mirrorX:true,mirrorY:true,diameterMm:3.2}];
const base={outline:'rectangle',mode:'tray',widthMm:70,heightMm:46,depthMm:12,wallMm:2,clearanceMm:.5,floorMm:1.5,holes};
const prompt='新建独立矩形带底盒，四个对称孔，孔径 3.2 mm，壁厚 2 mm，底厚 1.5 mm，保存后读回。';
const target={productId:'device',controllerId:'primary'};
const receipt=(name,value)=>({name,value,stage:name==='model_extrude'?'applied':'executed',ok:true});
function review(text,params={},options={}){
  const r=createPartReview(text,target);
  assert.ok(r,text);
  if(options.reference)r.record(receipt('model_context',options.reference));
  if(options.original)r.record(receipt('model_part_read',{modelId:'m',part:{id:'p',...extrusionPart({...base,holes:options.original})}}));
  const part={id:'p',...extrusionPart({...base,...params})};
  r.record(receipt('model_extrude',{modelId:'m',created:!options.edit,part,...options.write}));
  const copy=structuredClone(part);
  if(options.change)options.change(copy);
  r.record(receipt('model_part_read',{modelId:'m',part:copy}));
  return r;
}

test('check the actual pattern, including explicitly enumerated symmetric centres, diameter and pitch',()=>{
  const four=[-10,10].flatMap(yMm=>[-20,20].map(xMm=>({xMm,yMm,diameterMm:3.2})));
  const expect=prompt.replace('保存后','水平孔距 40 mm，垂直孔距 20 mm，保存后');
  assert.equal(review(expect).verifiedRead,true);
  assert.equal(review(expect,{holes:four}).verifiedRead,true);
  const wrong=structuredClone(four);wrong[0].diameterMm=4;
  assert.equal(review(prompt.replace('四个对称孔','四个孔'),{holes:wrong}).unconfirmed,true);
  wrong[0]={...four[0],xMm:-15};
  assert.equal(review(prompt,{holes:wrong}).unconfirmed,true);
  assert.equal(review(expect,{holes:[{...holes[0],yMm:9}]}).unconfirmed,true);
  assert.equal(review(prompt,{floorMm:1}).unconfirmed,true);
  assert.equal(review('Create a mounting plate with 4 mirrored holes, hole diameter 3.2 mm and pitch X 41 mm. Read back.').unconfirmed,true);
});

test('changing cuts on an existing sketch is an edit and requires the final count and shape',()=>{
  const text='把这块安装板改成两个左右对称的长圆槽，槽总长 9 mm，槽宽 3.2 mm，读回。';
  const options={edit:true};
  const slot={diameterMm:3.2,lengthMm:9,xMm:12,yMm:0,mirrorX:true};
  assert.equal(taskFocus(text).create,false);
  assert.equal(review(text,{holes:[slot]},options).verifiedRead,true);
  assert.equal(review(text,{holes:[{...slot,mirrorX:false}]},options).unconfirmed,true);
  assert.equal(review(text,{holes:[{...slot,lengthMm:8}]},options).unconfirmed,true);
  const add='给这块安装板打两个对称孔并读回。';
  assert.equal(taskFocus(add).create,false);assert.equal(taskFocus(add).resize,true);
  assert.equal(review(add,{holes:[]},options).unconfirmed,true);
  assert.equal(review(add,{holes:[{xMm:8,yMm:0,diameterMm:3.2,mirrorX:true}]},options).verifiedRead,true);
});

test('a catalog envelope needs matching evidence from the selected device, independent from mounting',()=>{
  const text=prompt.replace('四个','按当前设备尺寸，四个');
  const reference={...target,selectedCatalogDimensionsMm:[70,46,12]};
  assert.equal(review(text,{}, {reference}).verifiedRead,true);
  assert.equal(review(text,{}, {write:{reference:{...target,dimensionsMm:[70,46,12]}}}).verifiedRead,true);
  assert.equal(review(text).unconfirmed,true);
  assert.equal(review(text,{}, {reference:{...reference,productId:'other'}}).unconfirmed,true);
  assert.equal(review(text,{widthMm:68},{reference}).unconfirmed,true);
  assert.equal(review(text,{clearanceMm:.8},{reference}).verifiedRead,true);
  assert.equal(review(prompt,{}, {change:p=>p.profile=Object.fromEntries(Object.entries(p.profile).reverse())}).verifiedRead,true);
  assert.equal(review(prompt,{}, {change:p=>p.profile.holes[0].yMm=11}).unconfirmed,true);
});

test('negative cut clauses and dimensions are never interpreted as positive hole counts',()=>{
  assert.equal(review('创建一个安装板，无需开孔，读回。',{holes:[]}).verifiedRead,true);
  assert.equal(review('新建安装板，不要开孔，读回。',{holes}).unconfirmed,true);
  assert.equal(review('创建一个安装板，孔径 3.2 mm，读回。').verifiedRead,true);
  assert.equal(taskFocus('只读，查看安装板的四个孔是否对称。').resize,false);
  assert.equal(taskFocus('编写传感器的固件，不要修改安装板，不要打孔。').resize,false);
});

test('an additional hole must be new, match the requested size and preserve existing groups',()=>{
  const extra={diameterMm:6,xMm:0,yMm:0},options={edit:true,original:holes};
  const add='给这块安装板再加一个孔，孔径 6 mm，保存后读回。';
  assert.equal(taskFocus(add).resize,true);
  assert.equal(review(add,{holes:[...holes,extra]},options).verifiedRead,true);
  assert.equal(review(add,{holes:[extra]},options).unconfirmed,true);
  assert.equal(review(add,{holes:[...holes,{...extra,diameterMm:7}]},options).unconfirmed,true);
  assert.equal(review(add,{holes:[{...holes[0],xMm:21},extra]},options).unconfirmed,true);
  assert.equal(review(add,{holes:[...holes,extra]},{edit:true}).unconfirmed,true);
});

test('verify the specified group independently including suppression, restoration and removal',()=>{
  const centre={diameterMm:6,xMm:0,yMm:0},original=[...holes,centre],options={edit:true,original};
  const edit='把草图拉伸件 shell 第 2 组孔的孔径改成 7 mm，保存后读回。';
  const changed={...centre,diameterMm:7},off={...centre,suppressed:true};
  assert.equal(review(edit,{holes:[...holes,changed]},options).verifiedRead,true);
  assert.equal(review(edit,{holes:original},options).unconfirmed,true);
  assert.equal(review(edit,{holes:[{...holes[0],diameterMm:7},changed]},options).unconfirmed,true);
  const pause='停用第二组孔，保存后读回。';
  assert.equal(review(pause,{holes:[...holes,off]},options).verifiedRead,true);
  assert.equal(review(pause,{holes:original},options).unconfirmed,true);
  assert.equal(review(pause,{holes},options).unconfirmed,true);
  assert.equal(review('恢复第 2 组孔，保存后读回。',{holes:original},{edit:true,original:[...holes,off]}).verifiedRead,true);
  const remove='删除第 1 组孔，保存后读回。';
  assert.equal(review(remove,{holes:[centre]},options).verifiedRead,true);
  assert.equal(review(remove,{holes},options).unconfirmed,true);
});

test('STL help, imports and negative clauses do not request a local download',()=>{
  for(const prompt of ['导出草图拉伸件为 STL','STL 请直接下载','把底壳下载为 .stl','Export the mounting plate to STL.','Download the STL file'])
    assert.equal(requestsSketchStl(prompt),true,prompt);
  for(const prompt of ['导入 STL 做支架','如何导出 STL','有没有导出 STL 的入口？','查看 STL 尺寸，不要下载','暂不导出 STL','不要自动下载 STL',
    'How to download an STL?', 'Do not export to STL', 'Explain STL export', 'Import the STL'])
    assert.equal(requestsSketchStl(prompt),false,prompt);
  assert.equal(createPartReview('只读，查看是否支持导出 STL。',target),null);
});

test('STL status requires a matching accepted request after a saved part read, still current at task end',()=>{
  const prompt='把 modelId=tray 中的 part-1 导出成 STL。';
  const review=createPartReview(prompt,target);
  const read=receipt('model_part_read',{modelId:'tray',part:{id:'part-1',...extrusionPart(base)}});
  const file={modelId:'tray',partId:'part-1',units:'mm',bytes:684,filename:'aiesp-part-1-mm.stl',triangleCount:12};
  const accept=(change={},ok=true)=>({name:'model_part_stl',ok,stage:'accepted',value:{...file,...change}});
  review.record(accept());
  assert.equal(review.unconfirmed,true);
  review.record(read);
  assert.equal(review.unconfirmed,true);
  assert.match(review.explain(zh=>zh),/STL/);
  for(const result of [accept({},false),accept({bytes:84}),accept({modelId:'other'}),accept({partId:'part-2'}),
    {...accept(),stage:'executed'},accept({units:'m'})]){
    review.record(result);
    assert.equal(review.unconfirmed,true);
  }
  review.record(accept());
  assert.equal(review.unconfirmed,false);
  assert.equal(review.requestedFile,file.filename);
  review.record(receipt('model_extrude',{...read.value,created:false}));
  assert.equal(review.downloadMissing,true);
  review.record(accept());
  assert.equal(review.downloadMissing,true);
  review.record(read);
  review.record(accept());
  assert.equal(review.unconfirmed,false);
});
