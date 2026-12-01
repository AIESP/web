async page => {
 const id=new URL(page.url()).searchParams.get('id')||'waveshare-esp32-c6-lcd-1-47',tag=id.endsWith('-m')?'M':'base',pattern='**/web/platform/assets/'+id+'/model.json';
 await page.unrouteAll();const planPattern='**/review-data/c6lcd147/catalog-change-plan.json';await page.route(planPattern,async route=>{const response=await page.request.get('http://127.0.0.1:8803/review-data/c6lcd147/before/catalog-plan.json');await route.fulfill({response})});
 await page.route(pattern,async route=>{const response=await page.request.get('http://127.0.0.1:8803/review-data/c6lcd147/before/'+id+'.json');await route.fulfill({response})});await page.reload();await page.waitForFunction(()=>window.ready===true);
 const before=await page.evaluate(async()=>{const{model,metadata,THREE:T}=window.review;const raw=await(await fetch('/web/platform/assets/'+metadata.id+'/model.json')).arrayBuffer(),modelSha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),b=>b.toString(16).padStart(2,'0')).join('');const hx=17.39/2,hy=32.35/2,r=2.3,e=.05,points=[];for(const[sx,sy]of[[-1,-1],[1,-1],[1,1],[-1,1]])for(let i=0;i<16;i++){const theta=(i+.5)*Math.PI/32;points.push([sx*(hx-r+(r-e)*Math.cos(theta)),sy*(hy-r+(r-e)*Math.sin(theta))])}for(const side of[-1,1])for(let i=0;i<16;i++){const f=(i+.5)/16;points.push([side*(hx-e),(2*f-1)*(hy-r)],[(2*f-1)*(hx-r),side*(hy-e)])}const mesh=new T.Mesh(model.screen.geometry,new T.MeshBasicMaterial({side:T.DoubleSide}));mesh.updateMatrixWorld(true);const covered=points.map(([x,y])=>new T.Raycaster(new T.Vector3(x,y,10),new T.Vector3(0,0,-1),0,20).intersectObject(mesh).length>0);mesh.material.dispose();return{modelSha256,screenPositionMm:model.screen.position.toArray(),cornerRadiusMm:metadata.presentation.screen.cornerRadiusMm,sourceSampleCount:points.length,actualLiveCoverageCount:covered.filter(Boolean).length,uncoveredSourceSamples:points.filter((p,i)=>!covered[i])}});
 if(before.screenPositionMm[2]!==1.458||before.cornerRadiusMm!==2.6||before.actualLiveCoverageCount===128)throw Error('Baseline defect not reproduced');await page.screenshot({path:'docs/platform/evidence/ports-waveshare-20261201/c6lcd147/'+tag+'-before-front.png'});await page.unroute(pattern);await page.unroute(planPattern);await page.reload();

 await page.waitForFunction(() => window.ready === true);
 const result=await page.evaluate(async()=>{
  const {model,metadata,THREE:T,selectPort,preview,state}=window.review,initial=state(),rows=[];const raw=await(await fetch('/web/platform/assets/'+metadata.id+'/model.json')).arrayBuffer(),modelSha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),b=>b.toString(16).padStart(2,'0')).join('');
  if(initial.anchorCount!==1||initial.inspectionError)throw Error('Missing final anchors');
  const sample=()=>Object.fromEntries(metadata.connectorAnchors.map(a=>{const o=model.group.getObjectByName('connector:'+a.id+':mouth');return [a.id,{local:o.position.toArray(),world:o.getWorldPosition(new T.Vector3()).toArray(),parent:o.parent.name}]}));
  const baseline=sample();
  const mesh=model.parts['usb-shell'],position=mesh.geometry.getAttribute('position'),normals=mesh.geometry.getAttribute('normal'),counts=new Map();
  for(let i=0;i<normals.count;i++){const n=[normals.getX(i),normals.getY(i),normals.getZ(i)];if(n[1]<-.999){const k=n.map(v=>v.toFixed(6)).join(',');counts.set(k,(counts.get(k)||0)+1)}}
  const normalKey=[...counts].sort((a,b)=>b[1]-a[1])[0][0],sourceNormal=new T.Vector3(...normalKey.split(',').map(Number)).normalize(),sourceTangent=new T.Vector3(-sourceNormal.y,sourceNormal.x,0),inward=sourceNormal.clone().negate();
  const verts=[];let minD=Infinity;
  for(let i=0;i<position.count;i++){const v=new T.Vector3().fromBufferAttribute(position,i);verts.push(v);minD=Math.min(minD,v.dot(inward))}
  const face=verts.filter(v=>Math.abs(v.dot(inward)-minD)<.003),u=face.map(v=>v.dot(sourceTangent)),zs=face.map(v=>v.z),sourceCenter=sourceTangent.clone().multiplyScalar((Math.min(...u)+Math.max(...u))/2).addScaledVector(inward,minD);sourceCenter.z=(Math.min(...zs)+Math.max(...zs))/2;
  const anchor=metadata.connectorAnchors[0];if(sourceCenter.distanceTo(new T.Vector3(...anchor.positionMm))>1e-6||sourceNormal.distanceTo(new T.Vector3(...anchor.normal))>1e-7)throw Error('Native rotated source lip/frame disagrees');
  const rayMesh=new T.Mesh(mesh.geometry,new T.MeshBasicMaterial({side:T.DoubleSide})),sectionPosition=sourceCenter.clone().addScaledVector(inward,.02);sectionPosition.z=-20;rayMesh.updateMatrixWorld(true);
  const hits=new T.Raycaster(sectionPosition,new T.Vector3(0,0,1),0,40).intersectObject(rayMesh).map(h=>h.point.z).sort((a,b)=>a-b),unique=hits.filter((z,i)=>i===0||Math.abs(z-hits[i-1])>1e-5);
  if(unique.length!==4||Math.abs((unique[1]+unique[2])/2-sourceCenter.z)>1e-5)throw Error('Inner mouth section disagrees');rayMesh.material.dispose();
  const cover=new T.Mesh(model.parts['native-lcd-glass'].geometry,new T.MeshBasicMaterial({side:T.DoubleSide}));cover.updateMatrixWorld(true);const opticalSamples=[],points=[],hx=17.39/2,hy=32.35/2,r=2.3,e=.05;
  for(const[sx,sy]of[[-1,-1],[1,-1],[1,1],[-1,1]])for(let i=0;i<16;i++){const theta=(i+.5)*Math.PI/32;points.push([sx*(hx-r+(r-e)*Math.cos(theta)),sy*(hy-r+(r-e)*Math.sin(theta))])}
  for(const side of[-1,1])for(let i=0;i<16;i++){const f=(i+.5)/16;points.push([side*(hx-e),(2*f-1)*(hy-r)],[(2*f-1)*(hx-r),side*(hy-e)])}
  for(const[x,y]of points){const hits=new T.Raycaster(new T.Vector3(x,y,10),new T.Vector3(0,0,-1),0,20).intersectObject(cover);if(!hits.length||Math.abs(hits[0].point.z-1.4)>1e-5)throw Error('Optical support mismatch');opticalSamples.push([x,y,hits[0].point.z])}cover.material.dispose();
  const nativePosition=model.parts['native-lcd-glass'].geometry.getAttribute('position'),nativeNormal=model.parts['native-lcd-glass'].geometry.getAttribute('normal'),cornerFits=[],activeCoordinates=[];for(let i=0;i<nativePosition.count;i++)if(Math.abs(nativePosition.getZ(i)-1.4)<1e-5&&nativeNormal.getZ(i)>.999)activeCoordinates.push([Math.abs(nativePosition.getX(i)),Math.abs(nativePosition.getY(i))]);const sourceHx=Math.max(...activeCoordinates.map(p=>p[0])),sourceHy=Math.max(...activeCoordinates.map(p=>p[1])),nominalFit=[];for(const[x,y]of activeCoordinates){const dx=sourceHx-x,dy=sourceHy-y;if(dx<3&&dy<3){const r=dx+dy+Math.sqrt(Math.max(0,2*dx*dy));if(Math.abs(r-2.3)>2e-5)throw Error('Native corner fit differs');cornerFits.push(r);const nx=hx-x,ny=hy-y;nominalFit.push(nx+ny+Math.sqrt(Math.max(0,2*nx*ny)))}}
  const display=new T.Mesh(model.screen.geometry,new T.MeshBasicMaterial({side:T.DoubleSide}));display.updateMatrixWorld(true);const liveCoverage=points.map(([x,y])=>new T.Raycaster(new T.Vector3(x,y,10),new T.Vector3(0,0,-1),0,20).intersectObject(display).length>0);display.material.dispose();if(liveCoverage.some(v=>!v))throw Error('Live image corner/edge gap');
  const viewerGeometry={normal:sourceNormal.toArray(),tangent:sourceTangent.toArray(),lipVertexCount:face.length,lipPlaneInwardMm:minD,mouthMm:sourceCenter.toArray(),sectionSolidZBoundariesMm:unique,opticalSamples,nativeCornerFitsMm:cornerFits,sourceNativeHalfExtentsMm:[sourceHx,sourceHy],nominalEnvelopeFitRangeMm:[Math.min(...nominalFit),Math.max(...nominalFit)],liveRoundedEdgeCoverageCount:liveCoverage.filter(Boolean).length};
  for(const progress of [0,.5,1,0]){
   model.group.userData.inspection.setProgress(progress);
   for(const rotation of [[0,0,0],[.25,.6,.4]]){
    model.group.rotation.set(...rotation);model.group.updateMatrixWorld(true);const ports=[];
    for(const a of metadata.connectorAnchors){
     const anchor=model.group.getObjectByName('connector:'+a.id+':mouth'),expected=new T.Vector3(...a.positionMm).applyMatrix4(anchor.parent.matrixWorld),actual=anchor.getWorldPosition(new T.Vector3());
     if(actual.distanceTo(expected)>1e-9)throw Error('Parent drift');
     const selected=selectPort(a.id).ports.find(p=>p.portId===a.id);
     if(selected.positionStatus!=='source-anchor'||new T.Vector3(...selected.position).distanceTo(actual)>1e-9)throw Error('Preview position failed');
     const normal=new T.Vector3(...a.normal).transformDirection(anchor.matrixWorld);
     if(new T.Vector3(...selected.normal).distanceTo(normal)>1e-9)throw Error('Preview normal failed');
     ports.push({id:a.id,status:selected.positionStatus,parent:anchor.parent.name,position:selected.position,normal:selected.normal});
    }
    const delta=model.screen.position.clone().sub(model.parts['native-lcd-glass'].position);if(delta.distanceTo(new T.Vector3(0,0,1.408))>1e-9)throw Error('Optical XYZ carrier drift');const opticalOffset=delta.z;
    rows.push({progress,rotation,screenZMm:model.screen.position.z,opticalCarrierOffsetMm:opticalOffset,ports});
   }
  }
  model.group.rotation.set(0,0,0);model.group.userData.inspection.setProgress(0);model.group.updateMatrixWorld(true);
  const reset=sample();if(JSON.stringify(reset)!==JSON.stringify(baseline))throw Error('Reset mismatch');
  preview.clear();window.review.update();
  return {modelId:metadata.id,modelSha256,initial,viewerGeometry,poseChecks:rows,resetExact:true,physicalMatingRegistryCount:Object.keys(model.connectors).length,guestFirmwareRun:false};
 });
 for(const name of ['front','back','side','oblique']){
  await page.evaluate(name=>{window.review.view(name);window.review.update()},name);
  await page.screenshot({path:'docs/platform/evidence/ports-waveshare-20261201/c6lcd147/'+tag+'-'+name+'.png'});
 }
 await page.evaluate(()=>{window.review.model.group.userData.inspection.setProgress(1);window.review.view('oblique');window.review.update()});
 await page.screenshot({path:'docs/platform/evidence/ports-waveshare-20261201/c6lcd147/'+tag+'-expanded.png'});
 await page.evaluate(()=>{window.review.model.group.userData.inspection.setProgress(0);window.review.view('front');window.review.update()});
 await page.evaluate(()=>{const{model,camera,THREE:T}=window.review,o=model.group.getObjectByName('connector:usb-c:mouth'),p=o.getWorldPosition(new T.Vector3()),n=new T.Vector3(...o.userData.normal).transformDirection(o.matrixWorld);camera.left=-8;camera.right=8;camera.top=8*760/1100;camera.bottom=-camera.top;camera.position.copy(p).addScaledVector(n,100);camera.up.set(0,0,1);camera.lookAt(p);camera.updateProjectionMatrix();window.review.update()});await page.screenshot({path:'docs/platform/evidence/ports-waveshare-20261201/c6lcd147/'+tag+'-usb-mouth.png'});
 return{before,after:result};
}
