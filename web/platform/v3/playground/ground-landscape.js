import {sampleRoadAlignment} from './road-geometry.js';

const randomSequence=seed=>()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
const offsetPoint=(pose,offset,height=0)=>pose.positionM.map((value,axis)=>value+pose.right[axis]*offset+(axis===1?height:0));
const box=(id,sizeM,positionM,role,extra={})=>({id,shape:'box',sizeM,positionM,role,color:'#55704b',solid:true,...extra});
const cylinder=(id,radiusM,heightM,positionM,role,extra={})=>({id,shape:'cylinder',radiusM,heightM,positionM,role,
  color:'#55704b',solid:true,...extra});

function roadDistance(road,point) {
  let closest={distanceM:Infinity,heightM:0,stationM:0},stationM=0;
  for(let index=1;index<road.pointsM.length;index++) {
    const a=road.pointsM[index-1],b=road.pointsM[index],dx=b[0]-a[0],dz=b[2]-a[2];
    const squared=dx*dx+dz*dz;
    if(squared===0) continue;
    const t=Math.max(0,Math.min(1,((point[0]-a[0])*dx+(point[2]-a[2])*dz)/squared));
    const distanceM=Math.hypot(point[0]-a[0]-dx*t,point[2]-a[2]-dz*t)-road.widthM/2;
    const length=Math.hypot(dx,b[1]-a[1],dz);
    if(distanceM<closest.distanceM) closest={distanceM,heightM:a[1]+(b[1]-a[1])*t,stationM:stationM+length*t};
    stationM+=length;
  }
  return closest;
}

function clearOfRoads(roads,positionM,radiusM) {
  return roads.every(road=>{
    const nearest=roadDistance(road,positionM);
    return Math.abs(nearest.heightM-positionM[1])>8 || nearest.distanceM>radiusM+.75;
  });
}

function openSpace(network,positionM,radiusM) {
  return clearOfRoads(network.roads,positionM,radiusM)&&!network.objects.some(item=>
    item.solid&&item.role!=='road-surface'&&item.role!=='paint'&&item.sizeM&&
    Math.abs(item.positionM[0]-positionM[0])<item.sizeM[0]/2+radiusM&&
    Math.abs(item.positionM[2]-positionM[2])<item.sizeM[2]/2+radiusM&&
    Math.abs(item.positionM[1]-positionM[1])<item.sizeM[1]/2+3);
}

export function createGroundLandscapeObjects(network) {
  const objects=[],mountainIds=network.landscapes?.mountain?.roadIds??[];
  const bridgeIds=new Set((network.bridges??[]).map(bridge=>bridge.roadId).filter(Boolean));
  const exclusion={...network,roads:[...network.roads,...(network.railways??[]).map(railway=>
    ({...railway,widthM:5.5}))]};
  const roads=[...network.roads].sort((a,b)=>Number(mountainIds.includes(b.id))-Number(mountainIds.includes(a.id)));
  const random=randomSequence(1195403);
  let trees=0,hedges=0;
  for(const road of roads) {
    if(road.id===network.landscapes?.mountain?.tunnelRoadId||road.id==='tunnel-road'||road.role==='ramp'||bridgeIds.has(road.id)) continue;
    const mountain=mountainIds.includes(road.id);
    for(let at=20;at<road.lengthM-18;at+=mountain?24:32) {
      const pose=sampleRoadAlignment(road,at);
      if(pose.positionM[1]>2&&!mountain) continue;
      for(const side of [-1,1]) {
        const radius=1.8+random()*.55;
        const position=offsetPoint(pose,side*(road.widthM/2+5.2+random()*1.7),-.21);
        if(trees<(mountain?210:360)&&openSpace(exclusion,position,radius)) {
          const height=5.2+random()*2.0,trunkHeight=height*.56,crownHeight=height*.52;
          objects.push(cylinder('landscape-tree-trunk-'+trees,.15+random()*.07,trunkHeight,
            [position[0],position[1]+trunkHeight/2,position[2]],'landscape-tree-trunk',{color:'#72624b'}));
          objects.push(cylinder('landscape-tree-crown-'+trees,radius,crownHeight,
            [position[0],position[1]+height-crownHeight/2,position[2]],'landscape-tree-crown',
            {plantSeed:Math.floor(random()*10000)}));
          trees++;
        }
        if(road.role!=='urban'||hedges>=180) continue;
        const hedge=offsetPoint(pose,side*(road.widthM/2+3.35),.62);
        const direction=pose.right;
        const clear=[-4.6,0,4.6].every(along=>clearOfRoads(exclusion.roads,
          [hedge[0]+direction[2]*along,hedge[1]-.62,hedge[2]-direction[0]*along],.7));
        if(!clear) continue;
        objects.push(box('landscape-roadside-hedge-'+hedges,[1.3,1.66,9.0],hedge,'landscape-hedge',
          {rotationRad:[0,pose.yaw,0],plantSeed:hedges}));
        hedges++;
      }
    }
  }
  for(const item of network.objects.filter(item=>item.role==='median'&&item.sizeM[0]>=1.4)) {
    objects.push(box(item.id+'-planting',[item.sizeM[0]-.35,.65,Math.max(1,item.sizeM[2]-.4)],
      [item.positionM[0],item.positionM[1]+item.sizeM[1]/2+.325,item.positionM[2]],'landscape-hedge',
      {rotationRad:item.rotationRad,plantSeed:objects.length}));
  }
  const occlusion=network.landscapes?.greenOcclusion;
  if(occlusion) {
    const [width,height,depth]=occlusion.hedgeSizeM;
    const section=(depth-occlusion.openingWidthM)/2;
    for(const side of [-1,1]) objects.push(box('landscape-occlusion-hedge-'+side,[width,height,section],
      [occlusion.hedgeCentreM[0],occlusion.hedgeCentreM[1],occlusion.openingCentreM[2]+side*(section/2+occlusion.openingWidthM/2)],
      'landscape-hedge',{plantSeed:191+side}));
  }
  return {objects};
}

export function mountainHeightM(mountain,roads,[x,,z]) {
  let height=-.23;
  for(const peak of mountain.peaks) {
    const distance=Math.hypot(x-peak.positionM[0],z-peak.positionM[2]);
    height=Math.max(height,peak.positionM[1]+peak.heightM*Math.exp(-distance*distance/(peak.radiusM*peak.radiusM*.68)));
  }
  height+=Math.max(0,height)*.055*Math.sin(x*.047+z*.031)*Math.sin(z*.027);
  for(const valley of mountain.valleys??[]) {
    const distance=Math.hypot(x-valley.positionM[0],z-valley.positionM[2]);
    if(distance<valley.radiusM) height=Math.min(height,valley.bottomY+
      (Math.max(height,valley.bottomY)-valley.bottomY)*(distance/valley.radiusM)**2);
  }
  let nearest={distanceM:Infinity,heightM:height};
  for(const road of roads) {
    if(road.id===mountain.tunnelRoadId) continue;
    const sample=roadDistance(road,[x,0,z]);
    if(sample.distanceM<nearest.distanceM) nearest=sample;
  }
  if(nearest.distanceM<13) {
    const blend=Math.max(0,Math.min(1,(nearest.distanceM-7)/6));
    height=(nearest.heightM-.23)*(1-blend)+height*blend;
  }
  const tunnel=roads.find(road=>road.id===mountain.tunnelRoadId);
  if(tunnel) {
    const sample=roadDistance(tunnel,[x,0,z]);
    if(sample.distanceM<4&&sample.stationM>12&&sample.stationM<tunnel.lengthM-12) {
      height=Math.max(height,sample.heightM+7.3);
    }
  }
  return height;
}

function bufferGeometry(THREE,data) {
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(data.positions,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(data.uvs,2));
  geometry.setIndex(data.indices);geometry.computeVertexNormals();
  return geometry;
}

function mountainTerrain(THREE,root,preset,materials) {
  const mountain=preset.landscapes?.mountain;
  if(!mountain) return;
  const bridgeIds=new Set((preset.bridges??[]).map(bridge=>bridge.roadId).filter(Boolean));
  const roads=preset.roads.filter(road=>mountain.roadIds.includes(road.id)&&!bridgeIds.has(road.id));
  const {minM,maxM}=mountain.boundsM,width=maxM[0]-minM[0],depth=maxM[2]-minM[2];
  const columns=Math.ceil(width/6),rows=Math.ceil(depth/6),positions=[],uvs=[],indices=[];
  const tunnel=roads.find(road=>road.id===mountain.tunnelRoadId);
  const clearTriangle=vertices=>{
    if(!tunnel) return true;
    const minimumY=Math.min(...vertices.map(vertex=>positions[vertex*3+1]));
    const points=vertices.map(vertex=>positions.slice(vertex*3,vertex*3+3));
    const centroid=[0,1,2].map(axis=>points.reduce((sum,point)=>sum+point[axis],0)/3);
    return [...points,centroid].every(point=>{
      const sample=roadDistance(tunnel,point);
      return sample.distanceM>3||sample.stationM<1||sample.stationM>tunnel.lengthM-1||minimumY>sample.heightM+7.0;
    });
  };
  for(let row=0;row<=rows;row++) for(let column=0;column<=columns;column++) {
    const x=minM[0]+width*column/columns,z=minM[2]+depth*row/rows;
    positions.push(x,mountainHeightM(mountain,roads,[x,0,z]),z);uvs.push(x/12,z/12);
  }
  for(let row=0;row<rows;row++) for(let column=0;column<columns;column++) {
    const a=row*(columns+1)+column,b=a+1,c=a+columns+1,d=c+1;
    if(clearTriangle([a,c,b])) indices.push(a,c,b);
    if(clearTriangle([b,c,d])) indices.push(b,c,d);
  }
  const material=materials.meadow.clone();material.color.set('#839579');
  const mesh=new THREE.Mesh(bufferGeometry(THREE,{positions,uvs,indices}),material);
  mesh.name='Mountain-ridges-and-carved-road-benches';mesh.receiveShadow=true;mesh.userData.noShadow=true;root.add(mesh);
  // Exposed rock faces use the same metric normal-mapped concrete photograph
  // as tunnel portals, with a cooler tint and a coarser mineral scale.
  const rockMaterial=materials.concrete.clone();rockMaterial.color.set('#8c9281');
  for(const [index,peak] of mountain.peaks.entries()) {
    const geometry=new THREE.DodecahedronGeometry(1,1);
    const random=randomSequence(2941+index);
    const attribute=geometry.attributes.position;
    for(let vertex=0;vertex<attribute.count;vertex++) {
      const scale=.86+random()*.14;
      attribute.setXYZ(vertex,attribute.getX(vertex)*scale,attribute.getY(vertex)*scale,attribute.getZ(vertex)*scale);
    }
    geometry.computeVertexNormals();
    const outcrop=new THREE.Mesh(geometry,rockMaterial);
    outcrop.name='Weathered-mountain-outcrop-'+index;
    outcrop.scale.set(peak.radiusM*.14,peak.heightM*.17,peak.radiusM*.12);
    outcrop.position.set(peak.positionM[0],peak.positionM[1]+peak.heightM*.80,peak.positionM[2]);
    outcrop.castShadow=outcrop.receiveShadow=true;root.add(outcrop);
  }
}

function coastalWater(THREE,root,preset) {
  const sea=preset.landscapes?.sea;
  if(!sea) return ()=>{};
  const {minM,maxM}=sea.boundsM,width=maxM[0]-minM[0],depth=maxM[2]-minM[2];
  const geometry=new THREE.PlaneGeometry(width,depth,48,64).rotateX(-Math.PI/2);
  geometry.translate((minM[0]+maxM[0])/2,sea.surfaceY,(minM[2]+maxM[2])/2);
  const material=new THREE.MeshPhysicalMaterial({color:'#256874',roughness:.24,metalness:.19,
    clearcoat:.95,clearcoatRoughness:.18,side:THREE.DoubleSide});
  const mesh=new THREE.Mesh(geometry,material);mesh.name='Coastal-water-beneath-sea-bridges';
  mesh.userData.noShadow=true;mesh.receiveShadow=true;root.add(mesh);
  const positions=geometry.attributes.position;
  return ({timeS=0,parameters})=>{
    const amplitude=.09+Math.min(10,parameters.windSpeedMps??0)*.025;
    for(let index=0;index<positions.count;index++) {
      const x=positions.getX(index),z=positions.getZ(index);
      positions.setY(index,sea.surfaceY+amplitude*(Math.sin(x*.17+timeS*1.2)+.6*Math.sin(z*.23-timeS*.88)));
    }
    positions.needsUpdate=true;geometry.computeVertexNormals();
  };
}

function coastalBanks(THREE,root,preset,material) {
  const sea=preset.landscapes?.sea;
  if(!sea) return;
  const {minM,maxM}=sea.boundsM;
  const corners=[[minM[0],0,minM[2]],[maxM[0],0,minM[2]],[maxM[0],0,maxM[2]],[minM[0],0,maxM[2]]];
  const positions=[],uvs=[],indices=[];
  for(let index=0;index<corners.length;index++) {
    const a=corners[index],b=corners[(index+1)%corners.length],dx=b[0]-a[0],dz=b[2]-a[2],length=Math.hypot(dx,dz);
    const outward=[dz/length,0,-dx/length],at=positions.length/3;
    for(const point of [a,b]) {
      positions.push(point[0]+outward[0]*18,-.24,point[2]+outward[2]*18,
        point[0],sea.surfaceY-1,point[2]);
    }
    uvs.push(0,0,0,4,length/3,0,length/3,4);indices.push(at,at+1,at+2,at+2,at+1,at+3);
  }
  for(let index=0;index<corners.length;index++) {
    const point=corners[index],previous=corners[(index+3)%4],next=corners[(index+1)%4];
    const incoming=new THREE.Vector3(point[2]-previous[2],0,previous[0]-point[0]).normalize().multiplyScalar(18);
    const outgoing=new THREE.Vector3(next[2]-point[2],0,point[0]-next[0]).normalize().multiplyScalar(18);
    const at=positions.length/3;
    positions.push(point[0]+incoming.x+outgoing.x,-.24,point[2]+incoming.z+outgoing.z,
      point[0]+outgoing.x,-.24,point[2]+outgoing.z,point[0],sea.surfaceY-1,point[2],
      point[0]+incoming.x,-.24,point[2]+incoming.z);
    uvs.push(0,0,6,0,6,4,0,4);indices.push(at,at+1,at+2,at,at+2,at+3);
  }
  const bankMaterial=material.clone();bankMaterial.color.set('#a1a38c');bankMaterial.side=THREE.DoubleSide;
  const mesh=new THREE.Mesh(bufferGeometry(THREE,{positions,uvs,indices}),bankMaterial);
  mesh.name='Sloped-coastal-banks';mesh.receiveShadow=true;mesh.userData.noShadow=true;root.add(mesh);
}

export function createGroundFoliageMaterial(THREE) {
  const random=randomSequence(21451),data=new Uint8Array(64*64*4);
  for(let index=0;index<64*64;index++) {
    const light=.70+random()*.46;
    data.set([47*light,76*light,38*light,255],index*4);
  }
  const map=new THREE.DataTexture(data,64,64,THREE.RGBAFormat);
  map.wrapS=map.wrapT=THREE.RepeatWrapping;map.colorSpace=THREE.SRGBColorSpace;map.needsUpdate=true;
  return new THREE.MeshStandardMaterial({map,color:'#91a77e',roughness:1});
}

function addInstancedParts(THREE,root,name,geometry,material,items,poseFor) {
  if(!items.length) return;
  const mesh=new THREE.InstancedMesh(geometry,material,items.length),pose=new THREE.Object3D();
  mesh.name=name;mesh.castShadow=true;mesh.receiveShadow=true;
  for(const [index,item] of items.entries()) {poseFor(pose,item,index);pose.updateMatrix();mesh.setMatrixAt(index,pose.matrix);}
  mesh.computeBoundingSphere();root.add(mesh);
}

function leafInstances(THREE,root,source,volumes) {
  source.updateMatrixWorld(true);
  const bounds=new THREE.Box3().setFromObject(source),size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
  const poses=[];
  for(const item of volumes) {
    if(item.role==='landscape-tree-crown') {
      poses.push({positionM:item.positionM,scale:[2*item.radiusM/size.x,item.heightM/size.y,2*item.radiusM/size.z],yaw:0});
    } else {
      const [width,height,depth]=item.sizeM,yaw=item.rotationRad?.[1]??0,count=Math.min(5,Math.ceil(depth/2.2));
      for(let index=0;index<count;index++) {
        const local=-depth/2+(index+.5)*depth/count;
        poses.push({positionM:[item.positionM[0]+Math.sin(yaw)*local,item.positionM[1],item.positionM[2]+Math.cos(yaw)*local],
          scale:[width/size.x,height/size.y,depth/count/size.z],yaw});
      }
    }
  }
  const sourceMeshes=[];
  source.traverse(mesh=>{if(mesh.isMesh)sourceMeshes.push(mesh);});
  const triangles=sourceMeshes.reduce((sum,mesh)=>sum+(mesh.geometry.index?.count??mesh.geometry.attributes.position.count)/3,0);
  const limit=Math.max(4,Math.floor(100000/Math.max(1,triangles))),cells=new Map(),chunks=[];
  for(const item of poses) {
    const key=[Math.floor(item.positionM[0]/100),Math.floor(item.positionM[2]/100)].join(':');
    if(!cells.has(key)) cells.set(key,[]);
    const cell=cells.get(key);
    if(cell.length<limit) cell.push(item);
  }
  for(const cell of cells.values()) {
    const group=new THREE.Group();group.name='Scanned-foliage-near-field';
    const anchor=cell[0].positionM;
    for(const sourceMesh of sourceMeshes) {
      const mesh=new THREE.InstancedMesh(sourceMesh.geometry,sourceMesh.material,cell.length);
      mesh.name='Scanned-leaves:'+sourceMesh.name;mesh.receiveShadow=true;mesh.userData.noShadow=true;
      const pose=new THREE.Object3D();
      for(const [index,item] of cell.entries()) {
        pose.position.fromArray(item.positionM);pose.rotation.y=item.yaw;pose.scale.fromArray(item.scale);pose.updateMatrix();
        const centered=new THREE.Matrix4().makeTranslation(-center.x,-center.y,-center.z).multiply(sourceMesh.matrixWorld);
        mesh.setMatrixAt(index,pose.matrix.clone().multiply(centered));
      }
      mesh.computeBoundingSphere();group.add(mesh);
    }
    root.add(group);chunks.push({group,anchor});
  }
  return cameraM=>{
    for(const {group,anchor} of chunks) group.visible=Math.hypot(cameraM[0]-anchor[0],cameraM[1]-anchor[1],cameraM[2]-anchor[2])<145;
  };
}

export function decorateGroundLandscape({THREE,root,meshes,preset,materials,shrub}) {
  const objects=preset.objects.filter(item=>item.role?.startsWith('landscape-'));
  const trunks=objects.filter(item=>item.role==='landscape-tree-trunk');
  const crowns=objects.filter(item=>item.role==='landscape-tree-crown');
  const hedges=objects.filter(item=>item.role==='landscape-hedge');
  const material=createGroundFoliageMaterial(THREE),bark=new THREE.MeshStandardMaterial({color:'#756447',roughness:1});
  for(const item of objects) {const mesh=meshes.get(item.id);if(mesh)mesh.visible=false;}
  addInstancedParts(THREE,root,'Tree-trunks-with-shared-contact-proxies',new THREE.CylinderGeometry(1,1,1,9),bark,trunks,
    (pose,item)=>{pose.position.fromArray(item.positionM);pose.scale.set(item.radiusM,item.heightM,item.radiusM);});
  addInstancedParts(THREE,root,'Opaque-tree-crown-volumes',new THREE.IcosahedronGeometry(1,1),material,crowns,
    (pose,item)=>{pose.position.fromArray(item.positionM);pose.scale.set(item.radiusM,item.heightM/2,item.radiusM);});
  addInstancedParts(THREE,root,'Dense-hedge-volumes',new THREE.BoxGeometry(1,1,1),material,hedges,
    (pose,item)=>{pose.position.fromArray(item.positionM);pose.scale.fromArray(item.sizeM);pose.rotation.fromArray(item.rotationRad??[0,0,0]);});
  const updateLeaves=leafInstances(THREE,root,shrub,[...crowns,...hedges]);
  mountainTerrain(THREE,root,preset,materials);
  coastalBanks(THREE,root,preset,materials.gravel);
  const sea=coastalWater(THREE,root,preset);
  return {update(frame){sea(frame);updateLeaves(frame.cameraM??[0,1.6,0]);}};
}
