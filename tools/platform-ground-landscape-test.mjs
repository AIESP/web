import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createGroundTrafficView} from '../web/platform/v3/playground/traffic-view.js';
import {createGroundTraffic,GROUND_TRAFFIC_KINDS} from '../web/platform/v3/playground/ground-traffic.js';
import {createGroundNetwork} from '../web/platform/v3/playground/ground-network.js';
import {sampleRoadAlignment} from '../web/platform/v3/playground/road-geometry.js';
import {createGroundFurniture,createGroundActorModel} from '../web/platform/v3/playground/ground-furniture.js';
import {createGroundLandscapeObjects,decorateGroundLandscape} from '../web/platform/v3/playground/ground-landscape.js';
import {resolveSensorPose,scanPlaygroundLidar} from '../web/platform/v3/playground/sensors.js';
import {createPlaygroundAssets} from '../web/platform/v3/playground/render-assets.js';

const network=createGroundNetwork(),landscape=createGroundLandscapeObjects(network);
const vector=values=>new THREE.Vector3(...values);
const clear=object=>{
  const geometries=new Set(),materials=new Set();
  object.traverse(mesh=>{if(mesh.isInstancedMesh)mesh.dispose();if(mesh.geometry)geometries.add(mesh.geometry);if(mesh.material)materials.add(mesh.material);});
  for(const geometry of geometries)geometry.dispose();
  for(const material of materials){for(const value of Object.values(material))if(value?.isTexture)value.dispose();material.dispose();}
};

test('tree and hedge colliders keep the same LiDAR returns across landscape decoration and camera changes',()=>{
  const preset=structuredClone(landscape),{objects}=preset;
  assert.equal(new Set(objects.map(item=>item.id)).size,objects.length);
  const trunks=objects.filter(item=>item.role==='landscape-tree-trunk');
  const crowns=objects.filter(item=>item.role==='landscape-tree-crown');
  const hedges=objects.filter(item=>item.role==='landscape-hedge');
  assert.equal(trunks.length,360);
  assert.equal(crowns.length,trunks.length);
  assert.equal(hedges.length,303);
  for(const item of objects) {
    assert.ok(item.positionM.every(Number.isFinite),item.id);
    assert.equal(item.solid,true,item.id);
    assert.equal(item.shape,item.role==='landscape-hedge'?'box':'cylinder',item.id);
    const dimensions=item.shape==='box'?item.sizeM:[item.radiusM,item.heightM];
    assert.ok(dimensions.every(n=>Number.isFinite(n)&&n>0),item.id);
  }
  const sensor={id:'vegetation',type:'lidar',samples:1,maxRangeM:6};
  const probes=[trunks[0],crowns[0]].map(({id,positionM:[x,y,z],radiusM})=>
    ({positionM:[x,y,z+4],id,rangeM:4-radiusM}));
  const {openingCentreM:[x,,z],openingWidthM,hedgeSizeM:[width]}=network.landscapes.greenOcclusion;
  probes.push({positionM:[x+4,1.4,z],yaw:90,id:null,rangeM:null});
  const sections=hedges.filter(item=>item.id.startsWith('landscape-occlusion-hedge-'));
  assert.equal(sections.length,2);
  for(const section of sections) {
    const side=Math.sign(section.positionM[2]-z);
    const eye=offset=>[x+4,1.4,z+side*(openingWidthM/2+offset)];
    probes.push({positionM:eye(-.05),yaw:90,id:null,rangeM:null},
      {positionM:eye(.05),yaw:90,id:section.id,rangeM:4-width/2});
  }
  const checkReturns=()=>{
    for(const {positionM,yaw=0,id,rangeM} of probes) {
      const pose=resolveSensorPose({positionM,rotationDeg:[0,yaw,0]});
      const scan=scanPlaygroundLidar(preset,sensor,pose);
      assert.equal(scan.objectIds[0],id);
      if(rangeM===null) assert.equal(scan.rangesM[0],null);
      else assert.ok(Math.abs(scan.rangesM[0]-rangeM)<1e-6,id);
    }
  };
  checkReturns();
  const root=new THREE.Group(),shrub=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial());
  const decoration=decorateGroundLandscape({THREE,root,meshes:new Map(),preset,materials:{},shrub});
  try {
    checkReturns();
    for(const cameraM of [probes[0].positionM,[x+4,1.4,z],[0,1000,0]]) {
      decoration.update({cameraM});
      checkReturns();
    }
  } finally {
    clear(root);
  }
});

test('all roadside crowns remain cut-out, branched and instanced at every viewpoint',()=>{
  const objects=landscape.objects.filter(item=>item.role.startsWith('landscape-tree-'));
  const crowns=objects.filter(item=>item.role==='landscape-tree-crown');
  const root=new THREE.Group(),meshes=new Map(objects.map(item=>[item.id,{visible:true}]));
  const assets=createPlaygroundAssets(root,new AbortController().signal);
  const shrub=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial());
  const decoration=decorateGroundLandscape({THREE,root,meshes,preset:{objects},materials:{},shrub});
  try {
    assert.ok([...meshes.values()].every(mesh=>!mesh.visible),'collision cylinders must not show through the leaves');
    const batches=root.children;
    assert.ok(batches.length<=7 && batches.every(o=>o.isInstancedMesh),'no per-tree meshes or scanned shrubs');
    const leaves=batches.filter(mesh=>mesh.material.alphaTest>0);
    assert.ok(leaves.length>=2,'vary the crown silhouette');
    assert.equal(new Set(leaves.map(mesh=>mesh.material.map)).size,1,'reuse one atlas');
    const triangles=mesh=>mesh.count*mesh.geometry.index.count/3;
    assert.ok(batches.reduce((n,m)=>n+triangles(m),0)<=180*crowns.length);
    assert.ok(batches.filter(m=>m.castShadow).reduce((n,m)=>n+triangles(m),0)<=116*crowns.length);
    const remaining=new Set(crowns),pose=new THREE.Matrix4();
    for(const foliage of leaves) {
      const branches=batches.find(m=>m!==foliage&&m.count===foliage.count&&
        m.instanceMatrix.array.every((n,i)=>n===foliage.instanceMatrix.array[i]));
      assert.ok(branches?.userData.noShadow && foliage.castShadow);
      assert.equal(foliage.material.transparent,false,'keep depth testing without sorting the canopy');
      const {position}=foliage.geometry.attributes,wood=branches.geometry.attributes.position;
      for(let i=0;i<position.count;i++){
        assert.ok(Math.hypot(position.getX(i),position.getZ(i))<=1.00001 && Math.abs(position.getY(i))<=1,
          'leaf cluster extends past the original crown volume');
      }
      // Stems start at the centre of each spray's lower edge, on a twig tip.
      const vertices=Array.from({length:wood.count},(_,i)=>new THREE.Vector3().fromBufferAttribute(wood,i));
      for(let i=0;i<position.count;i+=4){
        const base=new THREE.Vector3().fromBufferAttribute(position,i).lerp(new THREE.Vector3().fromBufferAttribute(position,i+1),.5);
        assert.ok(vertices.some(point=>point.distanceTo(base)<.012),'detached spray');
      }
      for(let i=0;i<foliage.count;i++){
        foliage.getMatrixAt(i,pose);
        const centre=new THREE.Vector3().setFromMatrixPosition(pose);
        const crown=crowns.find(item=>vector(item.positionM).distanceTo(centre)<.001);
        assert.ok(remaining.delete(crown),'one crown per original tree');
        const scale=new THREE.Vector3().setFromMatrixScale(pose);
        assert.ok(scale.distanceTo(vector([crown.radiusM,crown.heightM/2,crown.radiusM]))<.00001);
      }
    }
    assert.equal(remaining.size,0);
    for(const cameraM of [crowns[0].positionM,[0,1.6,0],[0,1000,0]]){
      decoration.update({cameraM});
      assert.ok(batches.every(mesh=>mesh.visible),'no abrupt loss of tree foliage at the old shrub cutoff');
    }
    const {data}=leaves[0].material.map.image;
    let alpha=0;
    for(let i=3;i<data.length;i+=4)alpha+=data[i];
    const coverage=alpha/(255*data.length/4);
    assert.ok(coverage>leaves[0].material.alphaTest && coverage<.65,'retain leaf gaps and a visible last mip');
  } finally {assets.dispose();clear(shrub);}
});

test('switching away releases instanced attributes and shared tree resources',()=>{
  const root=new THREE.Group(),assets=createPlaygroundAssets(root,new AbortController().signal);
  const shrub=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial());
  const objects=landscape.objects.filter(o=>o.role.startsWith('landscape-tree-')).slice(0,12);
  decorateGroundLandscape({THREE,root,meshes:new Map(),preset:{objects},materials:{},shrub});
  const resources=new Set(root.children.flatMap(m=>[m,m.geometry,m.material,m.material.map]));
  const events=[];
  for(const item of resources)item.addEventListener('dispose',()=>events.push(item));
  assets.dispose();clear(shrub);
  assert.ok(root.children.some(m=>m.instanceColor));
  assert.equal(events.length,resources.size);
  assert.equal(new Set(events).size,resources.size);
});

test('tree trunks remain outside the physical width of roads and rail corridors',()=>{
  const {objects}=landscape;
  const trunks=objects.filter(item=>item.role==='landscape-tree-trunk');
  for(const trunk of trunks) for(const road of [...network.roads,...network.railways.map(item=>({...item,widthM:5.5}))]) {
    for(let index=1;index<road.pointsM.length;index++) {
      const a=road.pointsM[index-1],b=road.pointsM[index];
      const start=new THREE.Vector2(a[0],a[2]),end=new THREE.Vector2(b[0],b[2]),point=new THREE.Vector2(trunk.positionM[0],trunk.positionM[2]);
      const delta=end.clone().sub(start),length=delta.lengthSq();
      const t=Math.max(0,Math.min(1,point.clone().sub(start).dot(delta)/length));
      const height=a[1]+(b[1]-a[1])*t;
      if(Math.abs(height-(trunk.positionM[1]-trunk.heightM/2))>8) continue;
      assert.ok(point.distanceTo(start.addScaledVector(delta,t))>road.widthM/2+trunk.radiusM,trunk.id+' near '+road.id);
    }
  }
});

test('a dense hedge physically hides the pedestrian and reveals the crossing target after emergence',()=>{
  const actor={id:'hedge',kind:'hedge',sizeM:[2.1,2.6,8],positionM:[-3.6,1.3,4]};
  const hedge=createGroundActorModel({THREE,actor});hedge.position.fromArray(actor.positionM);hedge.updateMatrixWorld(true);
  const camera=vector([0,1.4,24]);
  const targetVisible=target=>{
    const destination=vector(target),direction=destination.clone().sub(camera);
    const distance=direction.length();
    return !new THREE.Raycaster(camera,direction.normalize(),0,distance).intersectObject(hedge,true)
      .some(hit=>hit.object.visible&&hit.distance<distance);
  };
  assert.equal(targetVisible([-5.5,.86,-1.2]),false);
  assert.equal(targetVisible([.11,.86,-1.2]),true);
  clear(hedge);
});

test('every urban moving target has a dedicated rendering, including doors and service vehicles',()=>{
  // Rail and opposite-direction templates depend on specific road paths and
  // are covered separately. Exercise the actual target kinds, not their labels.
  const seen=new Set();
  for(const kind of GROUND_TRAFFIC_KINDS){
    if(kind==='train-crossing'||kind==='oncoming-vehicle')continue;
    const scenario={id:kind,zoneId:'town',trafficKind:kind};
    const sim=createGroundTraffic({network,scenario});
    for(const actor of sim.snapshot().actors){
      if(seen.has(actor.kind))continue;
      const model=createGroundActorModel({THREE,actor});
      assert.ok(model?.isGroup,actor.kind+' would fall back to a plain box');
      seen.add(actor.kind);clear(model);
    }
  }
  for(const type of ['emergency','construction-vehicle','door'])assert(seen.has(type));
});

test('the emergency light bar follows simulation time and reuses lenses without changing the contact proxy',()=>{
  const root=new THREE.Group(),view=createGroundTrafficView(root);
  const sim=createGroundTraffic({network,scenario:{id:'emergency-yield',zoneId:'town',trafficKind:'emergency'}});
  const first=sim.update({timeS:0,vehiclePositionM:network.scenarioSpawns['emergency-yield'].positionM});
  const original=structuredClone(first);
  view.update(first);
  const car=root.getObjectByName(first.actors[0].id);
  const lamps=[];let draws=0;
  car.traverseVisible(part=>{
    if(part.name==='warning-beacon')lamps.push(part.material);
    if(part.isMesh)draws++;
  });
  assert.equal(lamps.length,2);assert.notEqual(lamps[0],lamps[1]);
  assert(draws<=28,'batch repeated trim, hubs and tyres');
  const levels=()=>lamps.map(m=>m.emissiveIntensity);
  const a=levels();assert(a[0]>a[1]);
  const next=sim.update({timeS:.25});
  view.update(next);assert.deepEqual(levels(),[a[1],a[0]]);
  assert.equal(root.getObjectByName(car.name),car);
  assert.deepEqual(car.position.toArray(),next.actors[0].positionM);
  view.update(first);assert.deepEqual(levels(),a);
  assert.deepEqual(first,original);
  let released=0;for(const m of lamps)m.addEventListener('dispose',()=>released++);
  view.update(null);view.dispose();
  assert.equal(released,2);assert.equal(root.children.length,0);
});

test('roadside, railway and traffic models fit their declared collision dimensions',()=>{
  for(const [kind,sizeM] of [['moose',[.9,2.25,2.6]],['train',[3.05,4.5,17]],['train-carriage',[3.05,4.15,19.5]],
    ['hedge',[2.1,2.6,8]],['wall',[5.5,3.4,8]],['emergency',[1.95,2.25,5.2]],
    ['construction-vehicle',[2.5,2.65,6]],['door',[.07,1,1.15]]]) {
    const model=createGroundActorModel({THREE,actor:{id:kind,kind,sizeM}});
    const bounds=new THREE.Box3().setFromObject(model),size=bounds.getSize(new THREE.Vector3());
    for(let axis=0;axis<3;axis++) assert.ok(size.getComponent(axis)<=sizeM[axis]+.015,kind+' axis '+axis+' exceeds proxy');
    clear(model);
  }
});

test('rail vehicle wheel centres follow the same gauge as the modelled track',()=>{
  const model=createGroundActorModel({THREE,actor:{id:'train',kind:'train',sizeM:[3.05,4.5,17]}});
  const wheels=model.getObjectByName('Rail-bogie-wheelsets'),matrix=new THREE.Matrix4();
  for(let index=0;index<wheels.count;index++) {
    wheels.getMatrixAt(index,matrix);
    assert.ok(Math.abs(Math.abs(matrix.elements[12])-network.railways[0].gaugeM/2)<1e-6);
  }
  clear(model);
});

test('cable bridge towers and stays remain outside the carriageway',()=>{
  const bridge=network.bridges.find(item=>item.type==='cable');
  const road=network.roads.find(item=>item.id===bridge.roadId),{objects}=createGroundFurniture(network);
  const fixtures=objects.filter(item=>item.bridgeId===bridge.id);
  assert.equal(fixtures.filter(item=>item.structure==='tower').length,4);
  assert.ok(fixtures.filter(item=>item.structure==='stay').length>=24);
  const frame=sampleRoadAlignment(road,road.lengthM/2);
  for(const fixture of fixtures.filter(item=>item.structure!=='tower-crossbeam')) {
    const points=[vector(fixture.positionM)];
    if(fixture.structure==='stay') {
      const half=new THREE.Vector3(0,0,fixture.sizeM[2]/2)
        .applyEuler(new THREE.Euler(...fixture.rotationRad));
      points.push(vector(fixture.positionM).add(half),vector(fixture.positionM).sub(half));
    }
    for(const point of points) {
      const lateral=Math.abs(point.sub(vector(frame.positionM)).dot(vector(frame.right)));
      assert.ok(lateral>road.widthM/2+.4,fixture.id+' intrudes into the carriageway');
    }
  }
});

test('mountain geometry leaves a clear driving bore through the tunnel',()=>{
  const preset={...network,objects:[...network.objects,...createGroundFurniture(network).objects]};
  const root=new THREE.Group(),materials=Object.fromEntries(['asphalt','concrete','gravel','meadow']
    .map(name=>[name,new THREE.MeshStandardMaterial()]));
  const shrub=new THREE.Group();shrub.add(new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial()));
  const decoration=decorateGroundLandscape({THREE,root,meshes:new Map(),preset,materials,shrub});
  decoration.update({timeS:0,parameters:{windSpeedMps:0},cameraM:[0,1000,0]});root.updateMatrixWorld(true);
  const terrain=root.getObjectByName('Mountain-ridges-and-carved-road-benches');
  assert.ok(terrain);terrain.material.side=THREE.DoubleSide;
  const tunnel=preset.roads.find(road=>road.id===preset.landscapes.mountain.tunnelRoadId);
  for(const at of [12,45,90,140,190]) for(const side of [-1,1]) {
    const pose=sampleRoadAlignment(tunnel,at,side*1.75),eye=vector(pose.positionM).add(new THREE.Vector3(0,1.4,0));
    for(const direction of [-1,1]) {
      const distance=direction>0?tunnel.lengthM-at:at;
      const hits=new THREE.Raycaster(eye,vector(pose.forward).multiplyScalar(direction),.05,distance-.5)
        .intersectObject(terrain,false);
      assert.equal(hits.length,0,'terrain closes the tunnel near station '+at);
    }
  }
  clear(root);clear(shrub);
});
