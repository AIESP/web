async page=>{await page.waitForFunction(()=>window.ready);return await page.evaluate(async()=>{
 const T=await import('/platform/vendor/three.module.min.js'),root=model.group,m=root.userData.provenance,proof=await(await fetch('/docs/platform/evidence/ports-lilygo-20261201-stage22/native-header-pad-profiles.json')).json(),frame=new T.Matrix4().fromArray(m.sourceTransform.matrixRows.flat().map((_,i,a)=>a[(i%4)*4+Math.floor(i/4)])),ray=new T.Raycaster(),records=[];
 root.quaternion.identity();root.userData.inspection.setProgress(0);root.updateMatrixWorld(true);const targets=['pcb-native-front-face','pcb-native-back-face','pcb-native-core','gpio-header-native-13p-copper'].map(n=>model.parts[n]);
 for(const q of proof.rows.find(x=>x.side==='back').physicalPads){const p=new T.Vector3(...q.nativeRawCentreMm,0).applyMatrix4(frame),rings=[];
  for(const d of[-1,1]){const z=d<0?.05:-.6726048;ray.set(new T.Vector3(p.x,p.y,z),new T.Vector3(0,0,d));ray.far=.7226048;const hit=ray.intersectObjects(targets,false)[0];if(hit)throw Error('Native drill blocked '+q.sourceRowOrder+' by '+hit.object.name);}
  const sample=new T.Vector3(q.nativeRawCentreMm[0],q.nativeRawCentreMm[1]+.60,0).applyMatrix4(frame);
  for(const[z,d]of[[0,-1],[-.6226048,1]]){ray.set(new T.Vector3(sample.x,sample.y,z-d*.01),new T.Vector3(0,0,d));ray.far=.02;const h=ray.intersectObject(model.parts['gpio-header-native-13p-copper'],false)[0];if(!h||Math.abs(h.point.z-z)>1e-5)throw Error('Real copper ring missing '+q.sourceRowOrder);rings.push({side:d<0?'front':'back',actualSurfaceMm:h.point.toArray()});}
  records.push({sourceRowOrder:q.sourceRowOrder,nativeCentreRawMm:q.nativeRawCentreMm,nativeRadiusMm:.45,bothDirectionsThroughRealBoardAndCopper:true,ringSurfaces:rings});
 }
 return{geometrySha256:m.artifacts[m.binary],physicalBarePads:13,ringSurfaces:26,records,scope:'Actual native PCB three partitions+real copper only; not a claim of unobstructed whole-assembly rays through LCD/native other parts, pin1 or plug mating.',allActualSourcePartsVisible:m.parts.every(q=>model.parts[q.name].visible)};
});}
