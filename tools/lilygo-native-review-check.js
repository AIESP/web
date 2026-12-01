async (page) => {
  const out = 'docs/platform/evidence/ports-lilygo-20261201/browser';
  await page.waitForFunction(()=>window.ready===true);
  const results=[],errors=[];page.on('pageerror',error=>errors.push(error.message));
  for(const id of ['lilygo-t-qt-pro','lilygo-t-display-s3','lilygo-t-display-s3-amoled-1-64','lilygo-t-display-s3-amoled']) {
    await page.evaluate(id=>window.review.load(id),id);
    const result=await page.evaluate(async()=>{
      const root=window.model.group,metadata=root.userData.provenance,rows=[];
      for(const a of metadata.connectorAnchors||[]) {
        const anchor=root.getObjectByName(`connector:${a.id}:mouth`),carrier=root.getObjectByName(a.parentPart);
        if(!anchor||anchor.parent!==carrier)throw Error(`Unresolved anchor ${a.id}`);
        rows.push({id:a.id,parent:carrier.name,positionMm:anchor.position.toArray(),normal:anchor.userData.normal,visualOnly:anchor.userData.visualOnly});
      }
      const bytes=await(await fetch('/platform/assets/'+window.product.id+'/model.json',{cache:'no-store'})).arrayBuffer(),hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
      return {id:window.product.id,modelSha256:hash,geometrySha256:metadata.artifacts[metadata.binary],inspectionError:root.userData.inspectionError||null,anchors:rows,sourceModel:metadata.id,display:metadata.presentation.screen};
    });
    if(result.inspectionError)throw Error(result.inspectionError);
    for(const view of ['front','back','side','oblique']) {
      await page.evaluate(view=>window.review.view(view),view);
      await page.screenshot({path:`${out}/${id}-${view}.png`,fullPage:false});
    }
    result.rigidTransforms=await page.evaluate(()=>{
      const root=window.model.group,meta=root.userData.provenance,inspection=root.userData.inspection;
      const before=root.matrix.clone(),samples=[];
      for(const progress of [0,.5,1,0]) {
        inspection?.setProgress(progress);root.rotation.set(.31,-.49,.21);root.updateMatrixWorld(true);
        const anchors=(meta.connectorAnchors||[]).map(a=>{const p=root.getObjectByName(`connector:${a.id}:mouth`);return {id:a.id,localPosition:p.position.toArray(),worldPosition:p.getWorldPosition(p.position.clone()).toArray()};});
        for(const a of anchors) {const expected=meta.connectorAnchors.find(x=>x.id===a.id).positionMm;if(a.localPosition.some((v,i)=>Math.abs(v-expected[i])>1e-6))throw Error('Anchor drift');}
        samples.push({progress,anchors});
      }
      root.rotation.set(0,0,0);root.updateMatrixWorld(true);window.review.render();return {samples,carrierPositionToleranceMm:1e-6,resetPassed:true,mechanicalMating:'not-tested',runtime:'not-tested'};
    });
    await page.evaluate(()=>{window.model.group.userData.inspection?.setProgress(1);window.review.view('oblique');});
    await page.screenshot({path:`${out}/${id}-expanded.png`});
    await page.evaluate(()=>{window.model.group.userData.inspection?.setProgress(0);window.review.view('oblique');});
    await page.screenshot({path:`${out}/${id}-reset.png`});
    results.push(result);
  }
  if(errors.length)throw Error(errors.join(';'));
  return {pageErrors:errors,status:'render-transform-checks-only',liveTexture:'synthetic diagnostic pattern; no firmware claim',products:results};
}
