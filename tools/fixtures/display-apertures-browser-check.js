// Open tools/fixtures/display-apertures-review.html from a task-owned local server.
async page => {
 await page.waitForFunction(()=>document.body.dataset.ready==='true');
 const result=await page.evaluate(()=>({holePixel:fixture.holePixel,solidPixel:fixture.solidPixel}));
 if(result.holePixel.join(',')!=='255,0,85,255'||result.solidPixel[1]===0)throw Error('Display hole did not expose the independent rear plane in GPU readback');
 const circle=await page.evaluate(()=>{const r=fixture;r.setDisplay({sizeMm:[10,8],shape:'circle',holesMm:[[[.6,-.4],[1.4,-.4],[1.4,.4],[.6,.4]]]});const cut={top:r.pixel(0,4.5),bottom:r.pixel(0,-4.5),hole:r.pixel(1,0)};r.setDisplay({sizeMm:[10,8],shape:'circle'});const legacy={top:r.pixel(0,4.5),bottom:r.pixel(0,-4.5)};r.setDisplay({sizeMm:[10,8],shape:'circle',holesMm:[[[.6,-.4],[1.4,-.4],[1.4,.4],[.6,.4]]]});return {cut,legacy};});
 if(circle.cut.top.join(',')!==circle.legacy.top.join(',')||circle.cut.bottom.join(',')!==circle.legacy.bottom.join(',')||circle.cut.hole.join(',')!=='255,0,85,255')throw Error('Perforated circle changed the legacy full-height framebuffer texture');
 result.nonSquareCircle=circle;
 await page.locator('canvas').screenshot({path:'output/display-apertures-20261201/circle-gpu.png'});
 return result;
}
