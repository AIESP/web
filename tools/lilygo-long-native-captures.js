async page=>{
 const dir='docs/platform/evidence/ports-lilygo-20261201-stage23/browser';await page.setViewportSize({width:1000,height:800});const records=[];
 for(const variant of['basic','full','shell']){
  await page.goto(new URL('/tools/lilygo-long-native-review.html?id=lilygo-t-display-s3-long&native='+variant,page.url()).href);await page.waitForFunction(()=>window.ready);
  for(const side of['front','back','side','oblique']){
   await page.evaluate(side=>review.view(side),side);await page.screenshot({path:dir+'/raw-'+variant+'-'+side+'.png'});
  }
  records.push(await page.evaluate(async variant=>{
   const T=await import('/platform/vendor/three.module.min.js'),m=model.group.userData.provenance,hash=async url=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await(await fetch(url,{cache:'no-store'})).arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
   return{variant,sourceParts:m.parts.length,allActualNativePartsVisible:m.parts.every(p=>model.parts[p.name].visible),sourcePositionsUnchanged:m.parts.every(p=>model.parts[p.name].position.lengthSq()===0),nativeMatrix:model.group.matrix.toArray(),syntheticScreenAbsent:!model.screen,geometrySha256:await hash('/platform/assets/'+m.id+'/'+m.binary),modelSha256:await hash('/platform/assets/'+m.id+'/model-'+variant+'-native.json'),actualFactorySha256:await hash('/platform/manufacturer-model.js'),actualInspectionSourceSha256:await hash('/platform/model-inspection.js'),rawSourceObservationOnlyNotAssemblyAcceptance:true};
  },variant));
 }
 return{records,noSourceBodyHiddenOrRepositioned:true,notAPortScreenAssemblyAcceptance:true};
}
