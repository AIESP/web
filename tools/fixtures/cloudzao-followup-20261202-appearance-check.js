async page=>{
 await page.goto('http://127.0.0.1:8936/platform/review-lane-01.html?id=cloudzao-claw4');
 await page.waitForFunction(()=>document.body.dataset.ready==='true');
 for(const [name,value]of [['gold',{shell:{color:'#d4af37',opacity:1,finish:'metal'}}],['purple',{shell:{color:'#8e55bd',opacity:.45,finish:'plastic'}}]]){
  await page.evaluate(({value})=>{
   const r=window.laneReview;r.appearance(value);r.show('bottom-oblique',{position:[-160,-250,85],up:[0,0,1],span:105});
  },{value});
  await page.locator('#render canvas').screenshot({path:`output/playwright/cloudzao-followup-20261202/cloudzao-claw4-${name}.png`});
 }
 return {id:'cloudzao-claw4',goldAndTransparentPurpleRendered:true,firmwareExecuted:false};
}
