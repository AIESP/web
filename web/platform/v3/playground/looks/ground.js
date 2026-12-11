import {decorateGroundFurniture,groundRoadDistance,groundRoadFrame} from '../ground-furniture.js';
import {mergeGeometries} from '../vendor/BufferGeometryUtils.js';
import {createRoadRibbon,sampleRoadAlignment,roadLengthM} from '../road-geometry.js';
import {decorateGroundLandscape} from '../ground-landscape.js';

const asset = name=>new URL('../assets/ground/'+name,import.meta.url);
const maps = (name,tileM)=>({albedo:asset(name+'-albedo.webp'),normal:asset(name+'-normal.webp'),
  arm:asset(name+'-arm.webp'),tileM});
const surfaces={
  asphalt:{...maps('asphalt',2),normalStrength:.7},
  concrete:{...maps('concrete',2),normalStrength:.7},
  gravel:{...maps('gravel',2),normalStrength:1},
  meadow:{...maps('meadow',15),normalStrength:.7},
};

function randomGenerator(seed) {
  let state=seed;
  return ()=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296;};
}

function metricUV(THREE,geometry,tileM) {
  const positions=geometry.attributes.position,normals=geometry.attributes.normal;
  const uv=new Float32Array(positions.count*2);
  for(let index=0;index<positions.count;index++) {
    const x=positions.getX(index),y=positions.getY(index),z=positions.getZ(index);
    const nx=Math.abs(normals.getX(index)),ny=Math.abs(normals.getY(index)),nz=Math.abs(normals.getZ(index));
    const horizontal=ny>=nx&&ny>=nz;
    uv[index*2]=(horizontal?x:nx>=nz?-z:x)/tileM;
    uv[index*2+1]=(horizontal?-z:y)/tileM;
  }
  geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));
}

async function surfaceMaterial(THREE,texture,specification) {
  const [map,normalMap,channels]=await Promise.all([texture(specification.albedo),
    texture(specification.normal,{srgb:false}),texture(specification.arm,{srgb:false})]);
  return new THREE.MeshStandardMaterial({color:'#ffffff',roughness:1,map,normalMap,
    aoMap:channels,roughnessMap:channels,metalnessMap:channels,
    normalScale:new THREE.Vector2(specification.normalStrength,specification.normalStrength)});
}

function wornMarking(THREE,color) {
  const random=randomGenerator(parseInt(color.slice(1),16)),width=64,height=256;
  const data=new Uint8Array(width*height*4),rgb=Number.parseInt(color.slice(1),16);
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const brightness=.88+random()*.12,edge=x<2||x>=width-2;
    data.set([Math.round((rgb>>16)*brightness),Math.round(((rgb>>8)&255)*brightness),
      Math.round((rgb&255)*brightness),random()<(edge?.12:.018)?0:255],(x+y*width)*4);
  }
  const map=new THREE.DataTexture(data,width,height,THREE.RGBAFormat);
  map.colorSpace=THREE.SRGBColorSpace;map.magFilter=THREE.LinearFilter;
  map.wrapT=THREE.RepeatWrapping;
  map.minFilter=THREE.LinearMipmapLinearFilter;map.generateMipmaps=true;map.needsUpdate=true;
  return new THREE.MeshStandardMaterial({map,alphaTest:.4,roughness:.85,polygonOffset:true,
    polygonOffsetFactor:-1,polygonOffsetUnits:-1});
}

function boundsOf(preset) {
  const points=(preset.roads??[]).flatMap(road=>road.pointsM);
  if(!points.length) points.push(...preset.objects.map(item=>item.positionM));
  return {minX:Math.min(...points.map(point=>point[0]))-90,maxX:Math.max(...points.map(point=>point[0]))+90,
    minZ:Math.min(...points.map(point=>point[2]))-90,maxZ:Math.max(...points.map(point=>point[2]))+90};
}

function createTerrain(THREE,root,preset,material) {
  const bounds=boundsOf(preset);
  const sea=preset.landscapes?.sea;
  const bank=sea?{minX:sea.boundsM.minM[0]-18,maxX:sea.boundsM.maxM[0]+18,
    minZ:sea.boundsM.minM[2]-18,maxZ:sea.boundsM.maxM[2]+18}:null;
  const axis=(min,max,extras)=>[...new Set([...Array.from({length:73},(_,index)=>min+(max-min)*index/72),
    ...extras.filter(value=>value>min&&value<max)])].sort((a,b)=>a-b);
  const xs=axis(bounds.minX,bounds.maxX,bank?[bank.minX,bank.maxX]:[]);
  const zs=axis(bounds.minZ,bounds.maxZ,bank?[bank.minZ,bank.maxZ]:[]);
  const vertices=[],indices=[];
  for(const z of zs) for(const x of xs) {
    const distance=groundRoadDistance(preset.roads??[],[x,0,z]);
    const hills=Math.min(1,Math.max(0,distance-24)/70);
    const onBank=bank&&((Math.abs(x-bank.minX)<.001||Math.abs(x-bank.maxX)<.001)&&z>=bank.minZ&&z<=bank.maxZ||
      (Math.abs(z-bank.minZ)<.001||Math.abs(z-bank.maxZ)<.001)&&x>=bank.minX&&x<=bank.maxX);
    vertices.push(x,onBank?-.24:-.24+hills*(Math.sin(x*.017+z*.013)*2.9+Math.cos(z*.023)*1.9),z);
  }
  for(let row=0;row<zs.length-1;row++) for(let column=0;column<xs.length-1;column++) {
    const x=(xs[column]+xs[column+1])/2,z=(zs[row]+zs[row+1])/2;
    if(bank&&x>bank.minX&&x<bank.maxX&&z>bank.minZ&&z<bank.maxZ) continue;
    const a=row*xs.length+column,b=a+1,c=a+xs.length,d=c+1;
    indices.push(a,c,b,b,c,d);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.setIndex(indices);
  geometry.computeVertexNormals();metricUV(THREE,geometry,surfaces.meadow.tileM);
  const terrain=new THREE.Mesh(geometry,material);
  terrain.name='Photographed-meadow-around-connected-roads';
  terrain.receiveShadow=true;terrain.userData.noShadow=true;
  root.add(terrain);return bounds;
}

function roadBuffer(THREE,data) {
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(data.positions,3));
  geometry.setAttribute('normal',new THREE.Float32BufferAttribute(data.normals,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(data.uvs,2));
  geometry.setIndex(data.indices);
  return geometry;
}

function profileGeometry(THREE,road,profile,startM=0,endM=roadLengthM(road)) {
  const stations=[startM];
  let length=0;
  for(let index=1;index<road.pointsM.length;index++) {
    length+=Math.hypot(...road.pointsM[index].map((value,axis)=>value-road.pointsM[index-1][axis]));
    if(length>startM&&length<endM) stations.push(length);
  }
  stations.push(endM);
  const positions=[],uvs=[],indices=[];
  for(const [index,at] of stations.entries()) {
    const frame=sampleRoadAlignment(road,at);
    for(const [side,height] of profile) {
      positions.push(...frame.positionM.map((value,axis)=>value+frame.right[axis]*side+frame.up[axis]*height));
      uvs.push(at/2,height/2);
    }
    if(index) for(let cross=0;cross<profile.length-1;cross++) {
      const a=(index-1)*profile.length+cross,b=index*profile.length+cross;
      indices.push(a,b,a+1,a+1,b,b+1);
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));geometry.setIndex(indices);
  geometry.computeVertexNormals();return geometry;
}

function continuousRoads(THREE,root,preset,meshes,materials,paints) {
  const roadById=new Map(preset.roads.map(road=>[road.id,road]));
  const steel=new THREE.MeshStandardMaterial({color:'#a0aba8',metalness:.7,roughness:.43,side:THREE.DoubleSide});
  const concrete=materials.concrete.clone();concrete.side=THREE.DoubleSide;
  const add=(name,geometry,material,noShadow=true)=>{
    const mesh=new THREE.Mesh(geometry,material);mesh.name=name;mesh.receiveShadow=true;mesh.castShadow=!noShadow;
    mesh.userData={framingIgnore:true,pickIgnore:true,noShadow};root.add(mesh);return mesh;
  };
  for(const [index,road] of preset.roads.entries()) {
    add('Continuous-road-ribbon:'+road.id,roadBuffer(THREE,createRoadRibbon(road,{heightM:.003+index*.000001})),materials.asphalt);
    const half=road.widthM/2;
    for(const side of [-1,1]) add('Continuous-road-edge:'+road.id+':'+side,
      profileGeometry(THREE,road,[[side*half,.002],[side*half,-.3]]),concrete);
    if(road.pointsM.some(point=>point[1]>1)) {
      const bottom=createRoadRibbon(road,{heightM:-.3});
      add('Continuous-deck-soffit:'+road.id,roadBuffer(THREE,bottom),concrete,false);
    }
    if(preset.objects.some(item=>item.role==='guardrail'&&item.roadId===road.id)) {
      for(const side of [-1,1]) {
        const offset=side*(half+.15);
        const profile=[[offset,.29],[offset-side*.075,.44],[offset,.58],[offset-side*.075,.73],[offset,.97]];
        add('Corrugated-continuous-guardrail:'+road.id+':'+side,profileGeometry(THREE,road,profile),steel,false);
      }
    }
    if(road.role==='urban'&&road.lengthM>34) for(const side of [-1,1]) {
      add('Continuous-sidewalk:'+road.id+':'+side,roadBuffer(THREE,createRoadRibbon(road,
        {widthM:2.1,offsetM:side*(half+1.28),heightM:.16,startM:16,endM:road.lengthM-16})),materials.concrete);
      add('Continuous-curb:'+road.id+':'+side,profileGeometry(THREE,road,
        [[side*(half+.05),0],[side*(half+.05),.18],[side*(half+.23),.18],[side*(half+.23),0]],16,road.lengthM-16),concrete);
    }
  }
  const groups=new Map();
  for(const item of preset.objects) {
    if(item.role==='road-surface'&&item.roadId&&item.id.startsWith(item.roadId+'-surface-')||
        item.role==='guardrail'||item.id.startsWith('furniture-curb-')||item.id.startsWith('furniture-sidewalk-')) {
      const mesh=meshes.get(item.id);if(mesh)mesh.visible=false;
    }
    if(item.role!=='paint'||!Number.isFinite(item.startM)||!roadById.has(item.roadId)) continue;
    const key=[item.roadId,item.marking,item.color,item.offsetM,item.widthM].join(':');
    if(!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(item);meshes.get(item.id).visible=false;
  }
  for(const items of groups.values()) {
    items.sort((a,b)=>a.startM-b.startM);
    const ranges=[];
    for(const item of items) {
      const previous=ranges.at(-1);
      if(previous&&item.startM<=previous.endM+.025) previous.endM=Math.max(previous.endM,item.endM);
      else ranges.push({startM:item.startM,endM:item.endM});
    }
    const first=items[0],road=roadById.get(first.roadId);
    for(const range of ranges) {
      const data=createRoadRibbon(road,{...range,widthM:first.widthM,offsetM:first.offsetM,heightM:.011,tileM:2});
      for(let index=0;index<data.uvs.length;index+=2) data.uvs[index]=(index/2)%2;
      add('Continuous-painted-marking:'+first.id+':'+range.startM,roadBuffer(THREE,data),paints.get(first.color));
    }
  }
}

function applyRoadSurfaces(THREE,meshes,preset,materials) {
  const paints=new Map(),plain=new Map();
  for(const item of preset.objects) {
    const mesh=meshes.get(item.id);
    if(!mesh) continue;
    let type;
    if(item.role==='road-surface'||item.id==='test-pad') type=item.surface==='gravel'?'gravel':'asphalt';
    else if(item.role==='rail-ballast') type='gravel';
    else if(['curb','tunnel-wall','tunnel-roof','bridge-pier','sidewalk','building','median','rail-support'].includes(item.role)||
      /^(bridge-pier-|grade-|roller-bed)/.test(item.id)) type='concrete';
    if(type) {
      mesh.material.dispose();mesh.material=materials[type];
      metricUV(THREE,mesh.geometry,surfaces[type].tileM);
      mesh.receiveShadow=true;
      if(item.role==='road-surface'||item.role==='sidewalk'||item.role==='curb') {
        mesh.castShadow=false;mesh.userData.noShadow=true;
      }
    } else if(item.role==='paint'||!item.solid&&item.sizeM&&item.sizeM[1]<.03) {
      if(!paints.has(item.color)) paints.set(item.color,wornMarking(THREE,item.color));
      mesh.material.dispose();mesh.material=paints.get(item.color);
      // Preserve the original elevation and rotation of marks on ramps.
      mesh.castShadow=false;mesh.receiveShadow=true;mesh.userData.noShadow=true;
    } else {
      const metal=['guardrail','sign-post','street-lamp','traffic-signal','roller','rail','bridge-arch','bridge-truss','bridge-cable'].includes(item.role);
      const key=item.color+':'+metal;
      if(!plain.has(key)) plain.set(key,new THREE.MeshStandardMaterial({color:item.color,
        roughness:metal?.55:.86,metalness:metal?.62:0}));
      mesh.material.dispose();mesh.material=plain.get(key);
    }
  }
  return paints;
}

function vegetationPlacements(preset,bounds,count,seed) {
  const random=randomGenerator(seed),placements=[];
  for(let attempt=0;attempt<count*16&&placements.length<count;attempt++) {
    const x=bounds.minX+random()*(bounds.maxX-bounds.minX),z=bounds.minZ+random()*(bounds.maxZ-bounds.minZ);
    const distance=groundRoadDistance(preset.roads??[],[x,0,z]);
    if(distance<3.0||distance>35) continue;
    if(preset.objects.some(item=>item.solid&&item.sizeM&&item.role!=='road-surface'&&
      Math.abs(item.positionM[0]-x)<item.sizeM[0]/2+2&&Math.abs(item.positionM[2]-z)<item.sizeM[2]/2+2)) continue;
    placements.push({positionM:[x,-.23,z],yaw:random()*Math.PI*2,scale:.8+random()*.9});
  }
  return placements;
}

function instancePlants(THREE,root,source,placements,name,nominalHeightM) {
  source.updateMatrixWorld(true);
  const bounds=new THREE.Box3().setFromObject(source),size=bounds.getSize(new THREE.Vector3());
  const baseline=nominalHeightM/Math.max(.01,size.y),pose=new THREE.Object3D();
  source.traverse(plant=>{
    if(!plant.isMesh||!placements.length) return;
    const instances=new THREE.InstancedMesh(plant.geometry,plant.material,placements.length);
    instances.name=name+':'+plant.name;instances.receiveShadow=true;instances.castShadow=false;
    instances.userData.noShadow=true;
    for(const [index,placement] of placements.entries()) {
      const scale=placement.scale*baseline;
      pose.position.fromArray(placement.positionM);pose.position.y-=bounds.min.y*scale;
      pose.rotation.set(0,placement.yaw,0);pose.scale.setScalar(scale);pose.updateMatrix();
      instances.setMatrixAt(index,pose.matrix.clone().multiply(plant.matrixWorld));
    }
    instances.computeBoundingSphere();root.add(instances);
  });
}

function addShoulderGrit(THREE,root,roads,material) {
  const candidates=[];
  for(const road of roads) {
    if(road.role==='ramp') continue;
    const first=road.pointsM[0],last=road.pointsM.at(-1);
    const length=Math.hypot(...last.map((value,axis)=>value-first[axis]));
    for(let distance=10;distance<length;distance+=22) {
      const frame=groundRoadFrame(road,distance);
      if(frame.positionM[1]>.1) continue;
      for(const side of [-1,1]) candidates.push(frame.positionM.map((value,axis)=>
        value+frame.right[axis]*side*(road.widthM/2+.48)+(axis===1?-.16:0)));
    }
  }
  const random=randomGenerator(21911),geometry=new THREE.DodecahedronGeometry(.075,0);
  const grit=new THREE.InstancedMesh(geometry,material,candidates.length*5),pose=new THREE.Object3D();
  grit.name='Roadside-grit';grit.receiveShadow=true;grit.userData.noShadow=true;
  for(let index=0;index<grit.count;index++) {
    const center=candidates[Math.floor(index/5)];
    pose.position.set(center[0]+(random()-.5)*.6,center[1]+random()*.03,center[2]+(random()-.5)*1.4);
    pose.scale.set(.3+random()*.7,.2+random()*.35,.4+random()*.6);pose.rotation.set(random(),random()*6,random());
    pose.updateMatrix();grit.setMatrixAt(index,pose.matrix);
  }
  grit.computeBoundingSphere();root.add(grit);
}

function addScannedWorkBarrier(THREE,root,source,preset,meshes) {
  const bounds=new THREE.Box3().setFromObject(source),size=bounds.getSize(new THREE.Vector3());
  const center=bounds.getCenter(new THREE.Vector3());
  for(const item of preset.objects.filter(item=>item.role==='scanned-concrete-barrier')) {
    const barrier=source.clone(true);
    barrier.name=item.id+':scanned';
    barrier.scale.set(item.sizeM[0]/size.x,item.sizeM[1]/size.y,item.sizeM[2]/size.z);
    barrier.position.fromArray(item.positionM).sub(center.clone().multiply(barrier.scale));
    barrier.traverse(node=>{if(node.isMesh)node.castShadow=node.receiveShadow=true;});
    root.add(barrier);meshes.get(item.id).visible=false;
  }
}

function createWeather(THREE,root,preset) {
  const random=randomGenerator(59013),count=380;
  const starts=Array.from({length:count},()=>[(random()-.5)*38,random()*17,(random()-.5)*38]);
  const rainGeometry=new THREE.BufferGeometry();
  const rainPositions=new Float32Array(count*6);
  rainGeometry.setAttribute('position',new THREE.BufferAttribute(rainPositions,3));
  const rainMaterial=new THREE.LineBasicMaterial({color:'#b7cccf',transparent:true,opacity:.24,depthWrite:false});
  const rain=new THREE.LineSegments(rainGeometry,rainMaterial);rain.name='Localized-raindrops';rain.frustumCulled=false;
  const snowGeometry=new THREE.BufferGeometry(),snowPositions=new Float32Array(count*3);
  snowGeometry.setAttribute('position',new THREE.BufferAttribute(snowPositions,3));
  const snowMaterial=new THREE.PointsMaterial({color:'#ecefe9',size:.055,transparent:true,opacity:.75,depthWrite:false});
  const snow=new THREE.Points(snowGeometry,snowMaterial);snow.name='Localized-snowflakes';snow.frustumCulled=false;
  rain.visible=snow.visible=false;root.add(rain,snow);
  const tunnels=preset.roads.filter(road=>road.id==='tunnel-road'||road.id===preset.landscapes?.mountain?.tunnelRoadId);
  return ({parameters,timeS,cameraM=[0,1.6,0]})=>{
    const rainfall=parameters.rainIntensity??0,snowfall=parameters.snowIntensity??0;
    const sheltered=tunnels.some(road=>road.pointsM.slice(1).some((point,index)=>{
      const a=road.pointsM[index],dx=point[0]-a[0],dz=point[2]-a[2];
      const t=Math.max(0,Math.min(1,((cameraM[0]-a[0])*dx+(cameraM[2]-a[2])*dz)/(dx*dx+dz*dz)));
      const height=a[1]+(point[1]-a[1])*t;
      return cameraM[1]>height&&cameraM[1]<height+6&&
        Math.hypot(cameraM[0]-a[0]-dx*t,cameraM[2]-a[2]-dz*t)<road.widthM/2;
    }));
    rain.visible=rainfall>0&&!sheltered;snow.visible=snowfall>0&&!sheltered;
    rainGeometry.setDrawRange(0,Math.floor(count*rainfall)*2);
    snowGeometry.setDrawRange(0,Math.floor(count*snowfall));
    rain.position.fromArray(cameraM);snow.position.fromArray(cameraM);
    if(!rain.visible&&!snow.visible) return;
    starts.forEach(([x,y,z],index)=>{
      const fallingRain=(y-timeS*13)%17;
      rainPositions.set([x,fallingRain<0?fallingRain+17:fallingRain,z,
        x+.12,(fallingRain<0?fallingRain+17:fallingRain)-.72,z+.04],index*6);
      const fallingSnow=(y-timeS*.75)%17;
      snowPositions.set([x+Math.sin(timeS*.4+index)*.48,fallingSnow<0?fallingSnow+17:fallingSnow,z],index*3);
    });
    rainGeometry.attributes.position.needsUpdate=true;snowGeometry.attributes.position.needsUpdate=true;
  };
}

function batchStaticGeometry(THREE,root) {
  root.updateWorldMatrix(true,true);
  const inverse=root.matrixWorld.clone().invert(),groups=new Map();
  root.traverse(mesh=>{
    if(!mesh.isMesh||mesh.isInstancedMesh||!mesh.visible||!mesh.material?.isMaterial||mesh.material.transparent) return;
    for(let node=mesh;node&&node!==root;node=node.parent) if(node.userData.dynamicScene) return;
    const key=[mesh.material.uuid,mesh.castShadow,mesh.receiveShadow,!!mesh.userData.noShadow].join(':');
    if(!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(mesh);
  });
  for(const meshes of groups.values()) {
    if(meshes.length<3) continue;
    const parts=meshes.map(mesh=>mesh.geometry.clone().applyMatrix4(
      new THREE.Matrix4().multiplyMatrices(inverse,mesh.matrixWorld)));
    const geometry=mergeGeometries(parts,false);
    for(const part of parts) part.dispose();
    if(!geometry) continue;
    const first=meshes[0],batch=new THREE.Mesh(geometry,first.material);
    batch.name='Static-course-batch:'+first.name;batch.castShadow=first.castShadow;batch.receiveShadow=first.receiveShadow;
    batch.userData={pickIgnore:true,framingIgnore:true,noShadow:!!first.userData.noShadow};
    geometry.computeBoundingSphere();
    for(const mesh of meshes) mesh.visible=false;
    root.add(batch);
  }
}

function releaseReplacedGeometries(root) {
  const retained=new Set(),replaced=new Set();
  root.traverse(mesh=>{
    if(!mesh.geometry) return;
    let visible=mesh.visible;
    for(let parent=mesh.parent;parent&&parent!==root;parent=parent.parent) visible&&=parent.visible;
    (visible?retained:replaced).add(mesh.geometry);
  });
  // Geometry instances may be shared with visible foliage or fixtures.
  // Dispose only GPU buffers no longer referenced by a visible scene mesh.
  for(const geometry of replaced) if(!retained.has(geometry)) geometry.dispose();
}

export async function decorate({THREE,root,meshes,preset,texture,model,signal,invalidate}) {
  const scenery=new THREE.Group();scenery.name='Chinese-road-campus-surroundings';root.add(scenery);
  const [asphalt,concrete,gravel,meadow,environment,barrier,grass,shrub]=await Promise.all([
    ...Object.values(surfaces).map(specification=>surfaceMaterial(THREE,texture,specification)),
    texture(asset('farm-field.hdr')),
    model(asset('concrete_road_barrier_02/concrete_road_barrier_02_1k.gltf')),
    model(asset('grass_bermuda_01/grass_bermuda_01_1k.gltf')),
    model(asset('shrub_03/shrub_03_1k.gltf')),
  ]);
  signal?.throwIfAborted();
  const materials={asphalt,concrete,gravel,meadow};
  const paints=applyRoadSurfaces(THREE,meshes,preset,materials);
  const bounds=createTerrain(THREE,scenery,preset,meadow);
  continuousRoads(THREE,scenery,preset,meshes,materials,paints);
  const furniture=decorateGroundFurniture({THREE,root:scenery,meshes,preset});
  const landscape=decorateGroundLandscape({THREE,root:scenery,meshes,preset,materials,shrub});
  instancePlants(THREE,scenery,grass,vegetationPlacements(preset,bounds,240,501009),'Scanned-verge-grass',.35);
  addShoulderGrit(THREE,scenery,preset.roads??[],new THREE.MeshStandardMaterial({color:'#918c77',roughness:1}));
  addScannedWorkBarrier(THREE,scenery,barrier,preset,meshes);
  const weather=createWeather(THREE,scenery,preset),dryRoad=new THREE.Color('#ffffff'),wetRoad=new THREE.Color('#7c8585');
  scenery.traverse(node=>{if(node.isMesh){node.userData.framingIgnore=true;node.userData.pickIgnore=true;}});
  batchStaticGeometry(THREE,root);
  releaseReplacedGeometries(root);
  invalidate();
  return {environment:{equirectangular:environment,rotationDeg:0},
    update(frame){
      const wetness=frame.parameters.roadWetness??0;
      asphalt.color.copy(dryRoad).lerp(wetRoad,wetness);
      asphalt.roughness=1-wetness*.63;
      furniture.update(frame);landscape.update(frame);weather(frame);
    },
    dispose(){furniture.dispose();for(const material of paints.values())material.map.dispose();}};
}
