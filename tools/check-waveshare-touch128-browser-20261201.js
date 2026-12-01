async page => {
 await page.waitForFunction(() => window.ready === true);
 const result=await page.evaluate(()=>{
  const {model,metadata,THREE:T,selectPort,preview,state}=window.review,initial=state(),rows=[];
  if(initial.anchorCount!==1||initial.inspectionError)throw Error('Missing final anchors');
  const sample=()=>Object.fromEntries(metadata.connectorAnchors.map(a=>{const o=model.group.getObjectByName('connector:'+a.id+':mouth');return [a.id,{local:o.position.toArray(),world:o.getWorldPosition(new T.Vector3()).toArray(),parent:o.parent.name}]}));
  const baseline=sample();
  const mesh=model.parts['cad-093'],position=mesh.geometry.getAttribute('position'),normals=mesh.geometry.getAttribute('normal'),counts=new Map();
  for(let i=0;i<normals.count;i++){const n=[normals.getX(i),normals.getY(i),normals.getZ(i)];if(n[1]<-.999){const k=n.map(v=>v.toFixed(6)).join(',');counts.set(k,(counts.get(k)||0)+1)}}
  const normalKey=[...counts].sort((a,b)=>b[1]-a[1])[0][0],sourceNormal=new T.Vector3(...normalKey.split(',').map(Number)).normalize(),sourceTangent=new T.Vector3(-sourceNormal.y,sourceNormal.x,0),inward=sourceNormal.clone().negate();
  const verts=[];let minD=Infinity;
  for(let i=0;i<position.count;i++){const v=new T.Vector3().fromBufferAttribute(position,i);verts.push(v);minD=Math.min(minD,v.dot(inward))}
  const face=verts.filter(v=>Math.abs(v.dot(inward)-minD)<.003),u=face.map(v=>v.dot(sourceTangent)),zs=face.map(v=>v.z),sourceCenter=sourceTangent.clone().multiplyScalar((Math.min(...u)+Math.max(...u))/2).addScaledVector(inward,minD);sourceCenter.z=(Math.min(...zs)+Math.max(...zs))/2;
  const anchor=metadata.connectorAnchors[0];if(sourceCenter.distanceTo(new T.Vector3(...anchor.positionMm))>1e-6||sourceNormal.distanceTo(new T.Vector3(...anchor.normal))>1e-7)throw Error('Native rotated source lip/frame disagrees');
  const rayMesh=new T.Mesh(mesh.geometry,new T.MeshBasicMaterial({side:T.DoubleSide})),sectionPosition=sourceCenter.clone().addScaledVector(inward,.02);sectionPosition.z=-20;rayMesh.updateMatrixWorld(true);
  const hits=new T.Raycaster(sectionPosition,new T.Vector3(0,0,1),0,40).intersectObject(rayMesh).map(h=>h.point.z).sort((a,b)=>a-b),unique=hits.filter((z,i)=>i===0||Math.abs(z-hits[i-1])>1e-5);
  if(unique.length!==4||Math.abs((unique[1]+unique[2])/2-sourceCenter.z)>1e-5)throw Error('Inner mouth section disagrees');rayMesh.material.dispose();
  const cover=new T.Mesh(model.parts['touch-cover'].geometry,new T.MeshBasicMaterial({side:T.DoubleSide}));cover.updateMatrixWorld(true);const opticalSamples=[];
  for(const [radius,z] of [[16.15,2],[16.85,2.025]])for(let i=0;i<64;i++){const angle=i*Math.PI*2/64,x=radius*Math.cos(angle),y=radius*Math.sin(angle),hits=new T.Raycaster(new T.Vector3(x,y,10),new T.Vector3(0,0,-1),0,20).intersectObject(cover);if(!hits.length||Math.abs(hits[0].point.z-z)>2e-6)throw Error('Cover optical support mismatch');opticalSamples.push({radiusMm:radius,angleDegrees:i*360/64,sourceZmm:hits[0].point.z})}cover.material.dispose();
  const viewerGeometry={normal:sourceNormal.toArray(),tangent:sourceTangent.toArray(),lipVertexCount:face.length,lipPlaneInwardMm:minD,mouthMm:sourceCenter.toArray(),sectionSolidZBoundariesMm:unique,opticalSamples};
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
    const opticalOffset=model.screen.position.z-model.parts['touch-cover'].position.z;if(Math.abs(opticalOffset-2.008)>1e-9)throw Error('Optical carrier drift');
    rows.push({progress,rotation,screenZMm:model.screen.position.z,opticalCarrierOffsetMm:opticalOffset,ports});
   }
  }
  model.group.rotation.set(0,0,0);model.group.userData.inspection.setProgress(0);model.group.updateMatrixWorld(true);
  const reset=sample();if(JSON.stringify(reset)!==JSON.stringify(baseline))throw Error('Reset mismatch');
  preview.clear();window.review.update();
  return {modelId:metadata.id,initial,viewerGeometry,poseChecks:rows,resetExact:true,physicalMatingRegistryCount:Object.keys(model.connectors).length,guestFirmwareRun:false};
 });
 for(const name of ['front','back','side','oblique']){
  await page.evaluate(name=>{window.review.view(name);window.review.update()},name);
  await page.screenshot({path:'docs/platform/evidence/ports-waveshare-20261201/touch128/browser-'+name+'.png'});
 }
 await page.evaluate(()=>{window.review.model.group.userData.inspection.setProgress(1);window.review.view('oblique');window.review.update()});
 await page.screenshot({path:'docs/platform/evidence/ports-waveshare-20261201/touch128/browser-expanded.png'});
 await page.evaluate(()=>{window.review.model.group.userData.inspection.setProgress(0);window.review.view('front');window.review.update()});
 return result;
}
