async (page) => {
  await page.waitForFunction(() => document.body.dataset.ready === 'true');
  const screenshots=[];
  const capture=async name=>{const file='docs/platform/evidence/ports-espressif-20261201/'+name+'.png';await page.locator('#render canvas').screenshot({path:file});screenshots.push(file);};
  for(const view of ['front','back','bottom','isometric']){await page.evaluate(id=>window.mosaicoReview.showView(id),view);await capture(view);}
  await page.evaluate(()=>{const r=window.mosaicoReview;r.camera.position.set(105,0,18);r.camera.lookAt(0,0,0);r.renderer.render(r.model.group.parent,r.camera);});await capture('right-side-seat');
  await page.evaluate(()=>{const r=window.mosaicoReview;r.camera.position.set(-105,0,18);r.camera.lookAt(0,0,0);r.renderer.render(r.model.group.parent,r.camera);});await capture('left-side-seat');
  for(const finish of ['gold','purple']){await page.evaluate(id=>{window.mosaicoReview.appearance(id);window.mosaicoReview.showView('isometric');},finish);await capture(finish);}
  const states=[];
  for(const progress of [0,.5,1,0]){
    const state=await page.evaluate(value=>{const r=window.mosaicoReview;r.model.group.userData.inspection.setProgress(value);r.showView('layers');return {progress:value,inspectionError:r.state().inspectionError,ports:['usb-c','module-left','module-right','back-pads'].map(id=>{const p=r.model.group.getObjectByName(`connector:${id}:mouth`);return {id,parent:p.parent.name,local:p.position.toArray(),world:p.getWorldPosition(p.position.clone()).toArray()};})};},progress);
    states.push(state);await capture('expanded-'+String(progress).replace('.','-'));
  }
  const final=await page.evaluate(()=>{const r=window.mosaicoReview;r.appearance('original');r.showView('front');return r.state();});
  return {states,final,screenshots};
}
