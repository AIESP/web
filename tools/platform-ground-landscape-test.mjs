import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createGroundNetwork} from '../web/platform/v3/playground/ground-network.js';
import {sampleRoadAlignment} from '../web/platform/v3/playground/road-geometry.js';
import {createGroundFurniture,createGroundActorModel} from '../web/platform/v3/playground/ground-furniture.js';
import {createGroundLandscapeObjects,decorateGroundLandscape} from '../web/platform/v3/playground/ground-landscape.js';

const network=createGroundNetwork();
const vector=values=>new THREE.Vector3(...values);
const clear=object=>{
  const geometries=new Set(),materials=new Set();
  object.traverse(mesh=>{if(mesh.geometry)geometries.add(mesh.geometry);if(mesh.material)materials.add(mesh.material);});
  for(const geometry of geometries)geometry.dispose();
  for(const material of materials){for(const value of Object.values(material))if(value?.isTexture)value.dispose();material.dispose();}
};

test('dense vegetation has shared opaque proxies and leaves the designated opening clear',()=>{
  const {objects}=createGroundLandscapeObjects(network);
  assert.equal(new Set(objects.map(item=>item.id)).size,objects.length);
  assert.equal(objects.filter(item=>item.role==='landscape-tree-trunk').length,360);
  assert.ok(objects.filter(item=>item.role==='landscape-hedge').length>100);
  for(const item of objects) assert.ok(item.positionM.every(Number.isFinite),item.id);
  const definition=network.landscapes.greenOcclusion;
  const opening=vector(definition.openingCentreM);opening.y=1.4;
  const hedgeObjects=objects.filter(item=>item.id.startsWith('landscape-occlusion-hedge-'));
  assert.equal(hedgeObjects.length,2);
  for(const hedge of hedgeObjects) {
    const box=new THREE.Box3(vector(hedge.positionM).sub(vector(hedge.sizeM).multiplyScalar(.5)),
      vector(hedge.positionM).add(vector(hedge.sizeM).multiplyScalar(.5)));
    assert.equal(box.containsPoint(opening),false);
  }
});

test('tree trunks remain outside the physical width of roads and rail corridors',()=>{
  const {objects}=createGroundLandscapeObjects(network);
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

test('moose and railway models fit their declared collision dimensions',()=>{
  for(const [kind,sizeM] of [['moose',[.9,2.25,2.6]],['train',[3.05,4.5,17]],['train-carriage',[3.05,4.15,19.5]],
    ['hedge',[2.1,2.6,8]],['wall',[5.5,3.4,8]]]) {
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
