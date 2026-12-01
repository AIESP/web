async page => {
 await page.waitForFunction(()=>window.ready===true);
 const result=await page.evaluate(()=>{
  const {model,metadata,THREE:T,selectPort,preview}=window.review,anchor=model.group.getObjectByName('connector:usb-c:mouth'),mesh=anchor.parent,position=mesh.geometry.getAttribute('position'),lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
  let front=Infinity;for(let i=0;i<position.count;i++)front=Math.min(front,position.getY(i));let count=0;
  for(let i=0;i<position.count;i++)if(Math.abs(position.getY(i)-front)<.003){count++;const v=[position.getX(i),position.getY(i),position.getZ(i)];for(let j=0;j<3;j++){lo[j]=Math.min(lo[j],v[j]);hi[j]=Math.max(hi[j],v[j])}}
  const derived=lo.map((x,i)=>(x+hi[i])/2);derived[1]=front;if(derived.some((x,i)=>Math.abs(x-anchor.position.getComponent(i))>1e-6))throw Error('Anchor is not at viewer-derived lip center');
  const oldSide=mesh.material.side;mesh.material.side=T.DoubleSide;const sectionRay=new T.Raycaster(new T.Vector3(derived[0],front+.02,-100),new T.Vector3(0,0,1)),crossings=[...new Set(sectionRay.intersectObject(mesh,false).map(h=>Math.round(h.point.z*1e5)/1e5))].sort((a,b)=>a-b);mesh.material.side=oldSide;
  if(crossings.length!==4||Math.abs((crossings[1]+crossings[2])/2-derived[2])>1e-5)throw Error('Viewer actual aperture section disagrees with lip center');
  const original=anchor.getWorldPosition(new T.Vector3()).toArray(),poses=[];
  const optical=metadata.presentation.inspectionGroups.find(g=>g.parts.includes('live-display')).parts.find(name=>name!=='live-display'&&/lcd-stack/.test(name));
  for(const progress of [0,.5,1,0])for(const rotation of [[0,0,0],[.25,.6,.4]]){
   model.group.userData.inspection.setProgress(progress);model.group.rotation.set(...rotation);model.group.updateMatrixWorld(true);const ports=[];
   for(const a of metadata.connectorAnchors){const o=model.group.getObjectByName('connector:'+a.id+':mouth'),actual=o.getWorldPosition(new T.Vector3()),expected=new T.Vector3(...a.positionMm).applyMatrix4(o.parent.matrixWorld);if(actual.distanceTo(expected)>1e-9)throw Error('Carrier drift');const selected=selectPort(a.id).ports.find(p=>p.portId===a.id),normal=new T.Vector3(...a.normal).transformDirection(o.matrixWorld);if(selected.positionStatus!=='source-anchor'||new T.Vector3(...selected.position).distanceTo(actual)>1e-9||new T.Vector3(...selected.normal).distanceTo(normal)>1e-9)throw Error('Preview port frame disagrees');ports.push({id:a.id,parent:o.parent.name,position:selected.position,normal:selected.normal,status:selected.positionStatus})}
   if(Math.abs(model.screen.position.z-model.parts[optical].position.z+.042)>1e-9)throw Error('Screen/optical drift');poses.push({progress,rotation,ports});
  }
  model.group.rotation.set(0,0,0);model.group.userData.inspection.setProgress(0);model.group.updateMatrixWorld(true);if(JSON.stringify(anchor.getWorldPosition(new T.Vector3()).toArray())!==JSON.stringify(original))throw Error('Reset mismatch');preview.clear();window.review.update();
  return {id:metadata.id,viewerGeometry:{parentPart:mesh.name,verticesAtLip:count,lipPlaneYmm:front,lipBoundsMm:[lo,hi],lipCenterMm:derived,innerSectionYmm:front+.02,sectionSolidZCrossingsMm:crossings},actualAnchorLocalMm:anchor.position.toArray(),normal:anchor.userData.normal,tangent:anchor.userData.tangent,poseChecks:poses,resetExact:true,physicalRegistryCount:Object.keys(model.connectors).length,guestFirmwareRun:false};
 });
 const tag=result.id.endsWith('-b')?'lcd128b':'lcd128';
 for(const name of ['front','back','side','oblique']){await page.evaluate(name=>{window.review.view(name);window.review.update()},name);await page.screenshot({path:'docs/platform/evidence/ports-waveshare-20261201/corrections/mouth-slice/'+tag+'-'+name+'.png'})}
 await page.evaluate(()=>{
  const {model,camera,THREE:T,preview}=window.review,o=model.group.getObjectByName('connector:usb-c:mouth'),mouth=o.getWorldPosition(new T.Vector3()),normal=new T.Vector3(...o.userData.normal).transformDirection(o.matrixWorld);preview.clear();camera.left=-10;camera.right=10;camera.top=10*760/1100;camera.bottom=-camera.top;camera.position.copy(mouth).addScaledVector(normal,100);camera.up.set(0,0,1);camera.lookAt(mouth);camera.updateProjectionMatrix();window.review.update();
 });
 await page.screenshot({path:'docs/platform/evidence/ports-waveshare-20261201/corrections/mouth-slice/'+tag+'-mouth.png'});
 return result;
}
