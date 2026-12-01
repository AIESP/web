// Capture original model metadata/geometry using the same renderer and cameras.
async page => {
 const original=async route=>{
  const u=new URL(route.request().url());u.pathname='/original'+u.pathname;
  await route.fulfill({response:await page.request.get(u.href)});
 };await page.route('**/platform/assets/**',original);await page.route('**/platform/catalog/products.json',original);
 try{
  for(const id of ['metalio-ink4','metalio-ink4-plus','cloudzao-claw-154','cloudzao-claw4']){
   await page.goto(`http://127.0.0.1:8935/platform/review-lane-01.html?id=${id}`);
   await page.waitForFunction(()=>document.body.dataset.ready==='true',null,{timeout:30000});
   for(const view of ['front','side','oblique','bottom']){
    await page.evaluate(view=>{const r=window.laneReview,b=r.current.meta.presentation.bodySizeMm,span=Math.max(b[0],b[1])*1.35,d=span*3;const positions={front:[0,0,d],side:[d,0,0],oblique:[d,d*.65,d],bottom:[0,-d,0]};r.show(view,{position:positions[view],up:view==='bottom'?[0,0,1]:[0,1,0],span});},view);
    await page.locator('#render canvas').screenshot({path:`output/playwright/cloudzao/original-${id}-${view}.png`});
   }
  }
 }finally{await page.unroute('**/platform/assets/**');await page.unroute('**/platform/catalog/products.json');}
 return {originalAssetScreenshots:16,sameGenericCameraAsFinal:true,firmwareExecuted:false};
}
