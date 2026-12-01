async page => {
 await page.waitForFunction(()=>window.ready===true);
 const result=await page.evaluate(()=>{
  const {model,metadata,THREE:T,selectPort,preview}=window.review,sourceGeometry=[];
  for(const a of metadata.connectorAnchors){
   const o=model.group.getObjectByName('connector:'+a.id+':mouth'),mesh=o.parent,p=mesh.geometry.getAttribute('position'),axis=a.id==='usb-c'?1:2,positive=a.id==='usb-c';let plane=positive?-Infinity:Infinity;
   const value=(i,k)=>k===0?p.getX(i):k===1?p.getY(i):p.getZ(i);for(let i=0;i<p.count;i++)plane=positive?Math.max(plane,value(i,axis)):Math.min(plane,value(i,axis));const face=[],lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
   for(let i=0;i<p.count;i++)if(Math.abs(value(i,axis)-plane)<.003){const v=[p.getX(i),p.getY(i),p.getZ(i)];face.push(v);for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],v[k]);hi[k]=Math.max(hi[k],v[k])}}
   const center=lo.map((x,k)=>(x+hi[k])/2);center[axis]=plane;if(center.some((x,k)=>Math.abs(x-o.position.getComponent(k))>1e-6))throw Error('Anchor differs from actual CAD face');const row={id:a.id,parent:mesh.name,axis,planeMm:plane,faceVertices:face.length,boundsMm:[lo,hi],centerMm:center};
   if(a.id==='usb-c'){const side=mesh.material.side;mesh.material.side=T.DoubleSide;const crossings=[...new Set(new T.Raycaster(new T.Vector3(center[0],plane-.02,-100),new T.Vector3(0,0,1)).intersectObject(mesh,false).map(h=>Math.round(h.point.z*1e5)/1e5))].sort((a,b)=>a-b);mesh.material.side=side;if(crossings.length!==4||Math.abs((crossings[1]+crossings[2])/2-center[2])>1e-5)throw Error('USB aperture section mismatch');row.sectionZBoundariesMm=crossings}
   else{const groups=[];for(const v of face.sort((a,b)=>a[1]-b[1])){if(!groups.length||v[1]-groups.at(-1).at(-1)[1]>.5)groups.push([]);groups.at(-1).push(v)}if(groups.length!==9)throw Error('Header tip count mismatch');row.tipCount=groups.length;row.tipCentersMm=groups.map(g=>[0,1,2].map(k=>(Math.min(...g.map(p=>p[k]))+Math.max(...g.map(p=>p[k])))/2))}
   sourceGeometry.push(row);
  }
  const poseChecks=[];
  for(const rotation of [[0,0,0],[.25,.6,.4],[-.6,.3,-.5],[0,0,0]]){model.group.rotation.set(...rotation);model.group.updateMatrixWorld(true);const ports=[];for(const a of metadata.connectorAnchors){const o=model.group.getObjectByName('connector:'+a.id+':mouth'),point=o.getWorldPosition(new T.Vector3()),n=new T.Vector3(...a.normal).transformDirection(o.matrixWorld),selected=selectPort(a.id).ports.find(p=>p.portId===a.id);if(selected.positionStatus!=='source-anchor'||new T.Vector3(...selected.position).distanceTo(point)>1e-9||new T.Vector3(...selected.normal).distanceTo(n)>1e-9)throw Error('Preview transformed frame mismatch');ports.push({id:a.id,position:selected.position,normal:selected.normal,status:selected.positionStatus,parent:o.parent.name})}poseChecks.push({rotation,ports})}
  preview.clear();window.review.update();return {catalogProductId:model.group.name,modelId:metadata.id,sourceGeometry,poseChecks,resetExact:true,physicalRegistryCount:Object.keys(model.connectors).length,noExplosionDefined:!model.group.userData.inspection,guestFirmwareRun:false};
 });
 if(result.catalogProductId===result.modelId){
  const tag=result.modelId.endsWith('-m')?'M':'base';for(const name of ['front','back','side','oblique']){await page.evaluate(name=>{window.review.view(name);window.review.update()},name);await page.screenshot({path:'docs/platform/evidence/ports-waveshare-20261201/c6zero/'+tag+'-'+name+'.png'})}
  await page.evaluate(()=>{const {model,camera,THREE:T}=window.review,o=model.group.getObjectByName('connector:usb-c:mouth'),p=o.getWorldPosition(new T.Vector3()),n=new T.Vector3(...o.userData.normal).transformDirection(o.matrixWorld);camera.left=-8;camera.right=8;camera.top=8*760/1100;camera.bottom=-camera.top;camera.position.copy(p).addScaledVector(n,100);camera.up.set(0,0,1);camera.lookAt(p);camera.updateProjectionMatrix();window.review.update()});await page.screenshot({path:'docs/platform/evidence/ports-waveshare-20261201/c6zero/'+tag+'-usb-mouth.png'});
 }
 return result;
}
