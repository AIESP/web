import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createWaterCourse,waterBedHeight,WATER_INSPECTION_LIGHTS} from '../web/platform/v3/playground/water-course.js';
import {normalizeLights} from '../web/platform/v3/playground/lighting.js';
import {WATER_SCENARIO_GROUPS,WATER_SCENARIOS} from '../web/platform/v3/playground/water-scenarios.js';
import {decorate,waterSurfaceGeometry} from '../web/platform/v3/playground/looks/water.js';

const course=createWaterCourse();
const rotation=item=>new THREE.Quaternion().setFromEuler(new THREE.Euler(...item.rotationRad??[0,0,0]));
function pointInside(item,point,margin=0) {
  const p=new THREE.Vector3(...point).sub(new THREE.Vector3(...item.positionM)).applyQuaternion(rotation(item).invert());
  return item.shape==='box'?p.toArray().every((v,i)=>Math.abs(v)<item.sizeM[i]/2+margin)
    :Math.hypot(p.x,p.z)<item.radiusM+margin&&Math.abs(p.y)<item.heightM/2+margin;
}
function rayHit(item,point,direction,maxM) {
  const inverse=rotation(item).invert();
  const p=new THREE.Vector3(...point).sub(new THREE.Vector3(...item.positionM)).applyQuaternion(inverse);
  const d=new THREE.Vector3(...direction).applyQuaternion(inverse);
  const half=item.shape==='box'?item.sizeM.map(v=>v/2):[item.radiusM,item.heightM/2,item.radiusM];
  const box=new THREE.Box3(new THREE.Vector3(...half.map(v=>-v)),new THREE.Vector3(...half));
  const hit=new THREE.Ray(p,d).intersectBox(box,new THREE.Vector3());
  return hit&&hit.distanceTo(p)<=maxM;
}

test('marine campus contains distinct physical regions, a deep graded bed and bounded obstacle data',()=>{
  assert.ok(course.zones.length>=16);
  assert.ok(course.objects.length>=500);
  assert.equal(new Set(course.objects.map(item=>item.id)).size,course.objects.length);
  assert.ok(course.waterBounds.maxM[0]-course.waterBounds.minM[0]>=300);
  assert.ok(waterBedHeight(-350)<-60);
  assert.ok(course.objects.some(item=>item.motion&&item.vessel));
  for(const item of course.objects) {
    assert.ok(item.positionM.every(Number.isFinite),item.id);
    assert.ok((item.rotationRad??[]).every(Number.isFinite),item.id);
    const sizes=item.sizeM??[item.radiusM,item.heightM];
    assert.ok(sizes.every(v=>Number.isFinite(v)&&v>0),item.id);
  }
  for(const zone of course.zones) {
    assert.ok(zone.objectIds.length>0,zone.id);
    assert.ok(zone.objectIds.every(id=>course.objects.some(item=>item.id===id)),zone.id);
  }
});

test('all marine cases resolve to a physical region with explicit observation criteria',()=>{
  assert.ok(WATER_SCENARIOS.length>=64);
  assert.equal(new Set(WATER_SCENARIOS.map(item=>item.id)).size,WATER_SCENARIOS.length);
  assert.ok(WATER_SCENARIO_GROUPS.length>=16);
  const allowed=new Set(['temperatureC','lightingLux','visibilityM','currentMps','windSpeedMps','windDirectionDeg','waterLevelM','waterPressureKpa']);
  for(const item of WATER_SCENARIOS) {
    assert.ok(course.zones.some(zone=>zone.id===item.zoneId),item.id);
    for(const field of ['name','goal','trigger','metrics'])assert.ok(item[field].length===2&&item[field].every(value=>typeof value==='string'&&value.length>0),item.id+' '+field);
    assert.ok(item.requirements.length>0,item.id);
    assert.ok(Object.keys(item.environment??{}).every(key=>allowed.has(key)),item.id);
  }
  assert.ok(WATER_SCENARIOS.filter(item=>item.environment?.visibilityM<2).length>=4);
});

test('region starting positions leave room for a small vehicle instead of spawning inside scenery',()=>{
  for(const zone of course.zones) {
    const blockers=course.objects.filter(item=>item.solid&&!item.motion&&pointInside(item,zone.spawn.positionM,.25));
    assert.deepEqual(blockers.map(item=>item.id),[],zone.id);
  }
});

test('underwater default viewpoints are close enough for inspection and start outside fixed obstacles',()=>{
  for(const zone of course.zones.filter(zone=>zone.positionM[1]<-3)) {
    const distance=Math.hypot(...zone.view.eyeM.map((v,i)=>v-zone.view.targetM[i]));
    assert.ok(distance>=6&&distance<=15,zone.id+' inspection range '+distance);
    const blockers=course.objects.filter(item=>item.solid&&!item.motion&&pointInside(item,zone.view.eyeM,.12));
    assert.deepEqual(blockers.map(item=>item.id),[],zone.id+' observer starts outside the fixture');
  }
  const lights=normalizeLights('water',WATER_INSPECTION_LIGHTS);
  assert.equal(lights.length,4);
  assert.ok(lights.every(light=>light.type==='point'&&light.intensity>0&&light.intensity<=250));
  for(const zoneId of ['wreck-yard','submarine-tunnel','pipeline-inspection','deep-trench']) {
    const {targetM}=course.zones.find(zone=>zone.id===zoneId).view;
    assert.ok(lights.some(light=>Math.hypot(...targetM.map((v,i)=>v-light.positionM[i]))<light.rangeM),zoneId+' target is within an editable inspection light');
  }
});

test('tunnel bore, side exit and wreck passage are actual empty collision openings',()=>{
  const tunnel=course.objects.filter(item=>item.id.startsWith('submarine-tunnel-')||item.id.startsWith('tunnel-rib-'));
  assert.equal(tunnel.some(item=>rayHit(item,[-20,-23.5,-198],[0,0,-1],45)),false);
  assert.equal(tunnel.some(item=>rayHit(item,[-20,-23.5,-224.25],[1,0,0],12)),false);
  assert.equal(tunnel.some(item=>rayHit(item,[-20,-23.5,-215.75],[1,0,0],12)),true);
  const wreck=course.objects.filter(item=>item.id.startsWith('wreck-'));
  assert.equal(wreck.some(item=>rayHit(item,[85,-18.5,-185],[1,0,0],50)),false);
  assert.equal(wreck.some(item=>rayHit(item,[102,-20,-185],[0,1,0],10)),false);
  assert.equal(wreck.some(item=>rayHit(item,[107,-20,-185],[0,1,0],10)),true);
});

test('declared bridge, tunnel and wreck clearances match their fixture geometry',()=>{
  const find=id=>course.objects.find(item=>item.id===id);
  const bridge=course.zones.find(item=>item.id==='bridge-waterway').clearanceM;
  const left=find('bridge-pile-cap-72--1'),right=find('bridge-pile-cap-108--1'),deck=find('harbor-bridge-deck');
  assert.ok(Math.abs(right.positionM[0]-right.sizeM[0]/2-left.positionM[0]-left.sizeM[0]/2-bridge.width)<1e-10);
  assert.ok(Math.abs(deck.positionM[1]-deck.sizeM[1]/2-.35-bridge.height)<1e-10);
  const tunnel=course.zones.find(item=>item.id==='submarine-tunnel').clearanceM;
  const a=find('tunnel-rib-0--1'),b=find('tunnel-rib-0-1');
  assert.ok(Math.abs(b.positionM[0]-b.sizeM[0]/2-a.positionM[0]-a.sizeM[0]/2-tunnel.width)<1e-10);
  const floor=find('submarine-tunnel-floor'),roof=find('submarine-tunnel-roof');
  assert.ok(Math.abs(roof.positionM[1]-roof.sizeM[1]/2-floor.positionM[1]-floor.sizeM[1]/2-tunnel.height)<1e-10);
  const keel=find('wreck-keel'),header=find('wreck-door-header-0');
  assert.ok(Math.abs(header.positionM[1]-header.sizeM[1]/2-keel.positionM[1]-keel.sizeM[1]/2-4.1)<1e-10);
});

test('graded seafloor contact planes meet the same datum at each neighbouring row',()=>{
  const beds=course.objects.filter(item=>item.role==='seabed');
  for(let index=0;index<beds.length;index++) {
    const item=beds[index],q=rotation(item),normal=new THREE.Vector3(0,1,0).applyQuaternion(q);
    const top=new THREE.Vector3(0,item.sizeM[1]/2,0).applyQuaternion(q).add(new THREE.Vector3(...item.positionM));
    const plane=new THREE.Plane().setFromNormalAndCoplanarPoint(normal,top);
    for(const z of [-350+index*10,-340+index*10])assert.ok(Math.abs(plane.distanceToPoint(new THREE.Vector3(0,waterBedHeight(z),z)))<1e-10,item.id);
  }
});

test('rendered water mesh covers the expanded basin rather than the original seven-metre pond',t=>{
  const geometry=waterSurfaceGeometry(THREE,course.waterBounds);
  t.after(()=>geometry.dispose());geometry.computeBoundingBox();
  const extent=geometry.boundingBox.getSize(new THREE.Vector3());
  assert.ok(extent.x>400&&extent.z>500);
  assert.ok([...geometry.attributes.position.array].every(Number.isFinite));
  assert.ok(geometry.index.count>10_000);
});

test('decorator asset stubs retain whole moving vessels, preserve sampled poses and bound detailed hull geometry',async t=>{
  const root=new THREE.Group(),meshes=new Map();
  for(const item of course.objects) {
    const geometry=item.shape==='box'?new THREE.BoxGeometry(...item.sizeM):new THREE.CylinderGeometry(item.radiusM,item.radiusM,item.heightM,12);
    const mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color:item.color}));
    mesh.name=item.id;mesh.position.fromArray(item.positionM);mesh.quaternion.copy(rotation(item));root.add(mesh);meshes.set(item.id,mesh);
  }
  const result=await decorate({THREE,root,meshes,preset:course,parameters:{waterLevelM:.35,visibilityM:25,currentMps:.12,lightingLux:6500},
    texture:async()=>new THREE.Texture(),model:async()=>new THREE.Mesh(new THREE.IcosahedronGeometry(1,0),new THREE.MeshStandardMaterial())});
  t.after(()=>{
    result.dispose();const geometries=new Set(),materials=new Set();
    root.traverse(item=>{if(item.geometry)geometries.add(item.geometry);for(const material of [].concat(item.material??[]))materials.add(material);});
    for(const value of geometries)value.dispose();for(const value of materials)value.dispose();
  });
  for(const item of course.objects.filter(item=>item.motion))assert.equal(meshes.get(item.id).visible,true,item.id);
  for(const item of course.objects.filter(item=>item.vessel)) {
    const mesh=meshes.get(item.id);mesh.updateWorldMatrix(true,true);
    const bounds=new THREE.Box3().setFromObject(mesh),half=item.sizeM.map(v=>v/2);
    assert.ok(bounds.min.toArray().every((value,i)=>value>=item.positionM[i]-half[i]-.0001),item.id+' lower envelope');
    assert.ok(bounds.max.toArray().every((value,i)=>value<=item.positionM[i]+half[i]+.0001),item.id+' upper envelope');
    assert.ok(mesh.children.length<=6,item.id+' batches detail beneath its moving parent');
  }
  const buoy=meshes.get('course-buoy-0'),position=buoy.position.toArray();
  result.update({parameters:{waterLevelM:1.1,visibilityM:2,currentMps:.8,lightingLux:4000},timeS:12,cameraM:[65,-48,-310]});
  assert.deepEqual(buoy.position.toArray(),position,'the shared motion sampler owns buoy position');
  assert.equal(root.getObjectByName('harbor-underwater-horizon').visible,true);
  assert.equal(root.getObjectByName('harbor-suspended-matter').position.z,-310);
  assert.ok(root.children.some(item=>item.name.startsWith('Harbor-static-batch:')));
  const frond=meshes.get('kelp-frond-0'),instances=root.getObjectByName('moving-kelp-fronds');
  frond.position.x+=1.2;
  result.update({parameters:{waterLevelM:.35,visibilityM:25,currentMps:.12,lightingLux:6500}});
  const sample=new THREE.Matrix4();instances.getMatrixAt(0,sample);
  assert.ok(Math.abs(sample.elements[12]-frond.position.x)<1e-5,'instanced fronds follow sampled proxy positions');
  assert.equal(instances.count,84);
});
