import test from 'node:test';
import assert from 'node:assert/strict';
import {planAssemblyPortLabel} from '../web/platform/assembly-preview.js';
import * as viewerLayout from '../web/platform/viewer-layout.js';
const area=(a,b)=>Math.max(0,Math.min(a[2],b[2])-Math.max(a[0],b[0]))*Math.max(0,Math.min(a[3],b[3])-Math.max(a[1],b[1]));
const distance=(a,b)=>Math.hypot(Math.max(a[0]-b[2],b[0]-a[2],0),Math.max(a[1]-b[3],b[1]-a[3],0));

test('measured bottom HUD overlap is avoided while source-mouth gap remains protected',()=>{
 const hud=[25,565,1023,603],input={anchor:[414.6876624516698,520],protectedRect:[411.07920411087724,442.3774856339172,423.0339507277956,574.2479472766901],size:[138,21],viewport:[1048,651]};
 const before=planAssemblyPortLabel(input),after=planAssemblyPortLabel({...input,obstacles:[hud]});
 assert.ok(area(before.rect,hud)>0,'negative control must hit actual HUD band');
 assert.equal(after.clear,true);assert.equal(after.inViewport,true);assert.equal(area(after.rect,hud),0);assert.ok(distance(after.rect,hud)>=8-1e-7);assert.ok(distance(after.rect,input.protectedRect)>=8-1e-7);
 assert.deepEqual(planAssemblyPortLabel({...input,obstacles:[]}),before,'empty obstacles must preserve the complete previous result');
});

test('HUD avoidance handles multiple bands, edge mouths and bounded small viewports without mutating inputs',()=>{
 for(const [width,height]of[[1048,649],[600,400],[320,240],[240,320]])for(const [x,y]of[[12,12],[width-12,12],[12,height-12],[width-12,height-12],[width/2,height-40]]){
  const input={anchor:[x,y],protectedRect:[x-5,y-5,x+5,y+5],size:[138,21],viewport:[width,height],obstacles:[[8,height-55,width-8,height-20],[8,8,width-8,25]]},snapshot=structuredClone(input),result=planAssemblyPortLabel(input);
  assert.equal(result.inViewport,true);assert.equal(result.clear,true);for(const r of[input.protectedRect,...input.obstacles])assert.ok(distance(result.rect,r)>=8-1e-7);assert.deepEqual(input,snapshot);assert.deepEqual(planAssemblyPortLabel(input),result);
 }
});

test('an impossible HUD-filled viewport is reported uncleared; invalid rectangles are rejected',()=>{
 const input={anchor:[80,50],protectedRect:[70,40,90,60],size:[138,21],viewport:[160,100]};
 const result=planAssemblyPortLabel({...input,obstacles:[[0,0,160,100]]});assert.equal(result.clear,false);assert.equal(result.inViewport,true);assert.ok(area(result.rect,[0,0,160,100])>0);
 for(const obstacles of[null,[[0,0,NaN,2]],[[3,1,2,3]],Array(17).fill([0,0,1,1])])assert.equal(planAssemblyPortLabel({...input,obstacles}),null);
});

test('no-obstacle preferred and fallback layouts retain their previous exact coordinates',()=>{
 assert.deepEqual(planAssemblyPortLabel({anchor:[250,100],protectedRect:[200,180,300,200],size:[138,21],viewport:[600,400]}),{rect:[181,89.5,319,110.5],clearance:69.5,clear:true,inViewport:true});
 const input={anchor:[40,40],protectedRect:[31,33,49,47],size:[138,21],viewport:[240,320]};assert.deepEqual(planAssemblyPortLabel({...input,obstacles:[]}),planAssemblyPortLabel(input));
});

test('page overlay measurement accepts only visible actual HUD area and clips to the mount',()=>{
 const mount={getBoundingClientRect:()=>({left:100,top:200,width:300,height:240})},make=(r,options={})=>({hidden:false,getClientRects:()=>[r],getBoundingClientRect:()=>r,ownerDocument:{defaultView:{getComputedStyle:()=>({display:'block',visibility:'visible',opacity:'1',...options})}}});
 const rect={left:80,top:400,right:420,bottom:470,width:340,height:70},visible=make(rect),hidden={...visible,hidden:true},zero=make({...rect,width:0}),cssHidden=make(rect,{visibility:'hidden'}),transparent=make(rect,{opacity:'0'}),offscreen=make({left:0,top:0,right:10,bottom:10,width:10,height:10});
 assert.deepEqual(viewerLayout.visibleViewerOverlayRects(mount,[visible,hidden,zero,cssHidden,transparent,offscreen,null]),[[0,200,300,240]]);assert.deepEqual(viewerLayout.visibleViewerOverlayRects(mount,[]),[]);
});
