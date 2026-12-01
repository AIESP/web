import test from 'node:test';
import assert from 'node:assert/strict';
import {planAssemblyPortLabel} from '../web/platform/assembly-preview.js';
const distance=(a,b)=>Math.hypot(Math.max(a[0]-b[2],b[0]-a[2],0),Math.max(a[1]-b[3],b[1]-a[3],0));
test('selected annotation stays inside each viewport and clear of projected mouth plus marker',()=>{
 for(const [width,height]of[[276,600],[600,600],[1320,600],[600,276],[320,240],[240,320]])for(const [x,y]of[[width/2,height/2],[12,12],[width-12,12],[12,height-12],[width-12,height-12],[width/2,8],[width/2,height-8]]){
  const protectedRect=[x-9,y-7,x+9,y+7],before=JSON.stringify(protectedRect),input={anchor:[x,y],protectedRect,size:[138,21],viewport:[width,height]},result=planAssemblyPortLabel(input);
  assert.equal(result.inViewport,true);assert.equal(result.clear,true);assert.ok(distance(result.rect,protectedRect)>=8-1e-7);assert.equal(JSON.stringify(protectedRect),before);assert.deepEqual(planAssemblyPortLabel(input),result,'Repeated camera/viewport input cannot accumulate label drift');
 }
});
test('an already clear preferred annotation retains its screen position',()=>{
 const result=planAssemblyPortLabel({anchor:[250,100],protectedRect:[200,180,300,200],size:[138,21],viewport:[600,400]});assert.deepEqual(result.rect,[181,89.5,319,110.5]);
});
test('invalid projection inputs are ignored without inventing a position',()=>{
 const input={anchor:[50,50],protectedRect:[40,40,60,60],size:[138,21],viewport:[300,200]};for(const patch of[{anchor:[NaN,1]},{protectedRect:[1,2,0,4]},{size:[0,21]},{viewport:[Infinity,200]},{gap:-1}])assert.equal(planAssemblyPortLabel({...input,...patch}),null);
});
