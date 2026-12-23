import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createGroundTraffic} from '../web/platform/v3/playground/ground-traffic.js';
import {resolveGroundScenario} from '../web/platform/v3/playground/ground-scenarios.js';
import {createGroundFurniture} from '../web/platform/v3/playground/ground-furniture.js';
import {sampleRoadAlignment} from '../web/platform/v3/playground/road-geometry.js';
import {createGroundNetwork} from '../web/platform/v3/playground/ground-network.js';

const network=createGroundNetwork();
const vector=values=>new THREE.Vector3(...values);
const road=id=>network.roads.find(item=>item.id===id);
const pavement=network.objects.filter(item=>item.role==='road-surface');

function touchesPavement(point,objects=pavement) {
  return objects.some(item=>{
    const local=vector(point).sub(vector(item.positionM))
      .applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(...(item.rotationRad ?? [0,0,0]))).invert());
    return Math.abs(local.x)<=item.sizeM[0]/2+.015 && Math.abs(local.z)<=item.sizeM[2]/2+.015 &&
      Math.abs(local.y-item.sizeM[1]/2)<.025;
  });
}

test('mountain and hill-start approaches use their own road surfaces without moving nearby trials',()=>{
  const bend=resolveGroundScenario('hairpin',network),hill=resolveGroundScenario('grade-control',network);
  for(const {spawn,zone} of [bend,hill]){
    assert.notDeepEqual(spawn,zone.spawn);
    assert.ok(touchesPavement(spawn.positionM));
  }
  const [x,y,z]=bend.spawn.positionM;
  assert.ok(x>-1113&&x<-1111&&y>21&&y<22&&z<-410);
  assert.equal(bend.spawn.headingDeg,90);
  assert.ok(hill.spawn.positionM[1]>1.45&&hill.spawn.positionM[1]<1.55);
  assert.ok(Math.abs(hill.spawn.headingDeg)<1);
  for(const id of ['mountain-hairpin-meeting','low-friction','hairpin-turn']){
    const {spawn,zone}=resolveGroundScenario(id,network);
    assert.deepEqual(spawn,zone.spawn);
  }
  bend.spawn.positionM[0]=0;
  assert.equal(resolveGroundScenario('hairpin',network).spawn.positionM[0],x);
});

test('all road sections form one connected campus, with equal-height joins at every route station',()=>{
  const visited=new Set(['urban-start']),queue=['urban-start'];
  while (queue.length) {
    for (const id of road(queue.shift()).links) {
      assert.ok(road(id),`missing link ${id}`);
      if (!visited.has(id)) {visited.add(id);queue.push(id);}
    }
  }
  assert.equal(visited.size,network.roads.length);
  assert.ok(road('entry-ramp').links.includes('interchange-deck'));
  assert.ok(road('interchange-deck').links.includes('loop-ramp'));
  assert.ok(!road('urban-underpass').links.includes('interchange-deck'));
  assert.ok(!road('north-approach').links.includes('interchange-deck'));
  for (const entry of network.roads) {
    for (const point of entry.pointsM) assert.ok(touchesPavement(point),`${entry.id} has no surface at ${point}`);
  }
});

test('each rotated slab follows its path and its top datum reaches both segment endpoints',()=>{
  for (const entry of network.roads) for (let index=1;index<entry.pointsM.length;index++) {
    const slab=network.objects.find(item=>item.id===`${entry.id}-surface-${index}`);
    const a=vector(entry.pointsM[index-1]),b=vector(entry.pointsM[index]);
    const quaternion=new THREE.Quaternion().setFromEuler(new THREE.Euler(...slab.rotationRad));
    const forward=new THREE.Vector3(0,0,1).applyQuaternion(quaternion);
    const actual=b.clone().sub(a).normalize();
    assert.ok(forward.distanceTo(actual)<1e-6,entry.id);
    const top=vector(slab.positionM).add(new THREE.Vector3(0,slab.sizeM[1]/2,0).applyQuaternion(quaternion));
    assert.ok(top.distanceTo(a.clone().add(b).multiplyScalar(.5))<1e-8,entry.id);
    assert.ok(touchesPavement(a.toArray(),[slab]),entry.id);
    assert.ok(touchesPavement(b.toArray(),[slab]),entry.id);
  }
});

test('all configured zone spawns lie on an actual lane at the pavement height',()=>{
  for (const zone of network.zones) {
    assert.ok(zone.roadIds.every(id=>road(id)),zone.id);
    assert.ok(zone.spawn.positionM.every(Number.isFinite),zone.id);
    const surfaces=pavement.filter(item=>zone.roadIds.includes(item.roadId));
    assert.ok(touchesPavement(zone.spawn.positionM,surfaces),`off-road spawn ${zone.id}`);
    assert.ok(zone.view.eyeM[1]>zone.view.targetM[1],`unusable view ${zone.id}`);
  }
});

test('ramps retain bounded grades, high and low roads remain separated, and tunnel mouths stay open',()=>{
  for (const entry of network.roads) for (let index=1;index<entry.pointsM.length;index++) {
    const a=entry.pointsM[index-1],b=entry.pointsM[index];
    const grade=Math.abs(b[1]-a[1])/Math.hypot(b[0]-a[0],b[2]-a[2]);
    assert.ok(grade<=network.standards.maximumRampGrade+1e-8,`${entry.id} grade ${grade}`);
  }
  const deck=road('interchange-deck');
  assert.ok(deck.pointsM.every(point=>point[1]===7.5));
  const roofs=network.objects.filter(item=>item.role==='tunnel-roof');
  assert.ok(roofs.every(item=>item.positionM[1]-item.sizeM[1]/2>=6.4-1e-8));
  const walls=network.objects.filter(item=>item.role==='tunnel-wall');
  assert.ok(walls.every(item=>Math.abs(item.positionM[0]-340)-item.sizeM[0]/2>=road('tunnel-road').widthM/2));
});

test('unconnected roads that cross in plan have sufficient vertical clearance',()=>{
  const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
  for (let first=0;first<network.roads.length;first++) for (let second=first+1;second<network.roads.length;second++) {
    const a=network.roads[first],b=network.roads[second];
    if (a.links.includes(b.id)) continue;
    for (let i=1;i<a.pointsM.length;i++) for (let j=1;j<b.pointsM.length;j++) {
      const p=a.pointsM[i-1],q=b.pointsM[j-1];
      const r=[a.pointsM[i][0]-p[0],a.pointsM[i][2]-p[2]];
      const s=[b.pointsM[j][0]-q[0],b.pointsM[j][2]-q[2]];
      const denominator=cross(r,s);
      if (Math.abs(denominator)<1e-9) continue;
      const delta=[q[0]-p[0],q[2]-p[2]],t=cross(delta,s)/denominator,u=cross(delta,r)/denominator;
      if (t<0||t>1||u<0||u>1) continue;
      const heightA=p[1]+t*(a.pointsM[i][1]-p[1]);
      const heightB=q[1]+u*(b.pointsM[j][1]-q[1]);
      assert.ok(Math.abs(heightA-heightB)>=6.4,`${a.id} intersects ${b.id} without a junction or clearance`);
    }
  }
});

test('Chinese lane dimensions and marking conventions are carried by the geometry',()=>{
  assert.equal(network.standards.trafficSide,'right');
  assert.equal(road('urban-start').laneWidthM,3.5);
  assert.equal(road('interchange-deck').laneWidthM,3.75);
  assert.equal(road('interchange-deck').medianWidthM,2);
  const rampLeft=network.objects.filter(item=>item.roadId==='entry-ramp'&&item.marking==='left-edge');
  assert.ok(rampLeft.length>0);
  assert.ok(rampLeft.every(item=>item.color==='#edc332'));
  const sameDirection=network.objects.filter(item=>item.marking?.startsWith('lane-'));
  assert.ok(sameDirection.every(item=>item.color==='#ecece5'));
  const zebras=network.objects.filter(item=>item.marking==='zebra');
  assert.ok(zebras.every(item=>item.color==='#ecece5'&&item.sizeM[0]===.45&&item.sizeM[2]===4));
  assert.equal(network.standards.zebraGapM,.6);
});

test('ground objects have unique stable IDs and finite bounded contact descriptions',()=>{
  const ids=network.objects.map(item=>item.id);
  assert.equal(new Set(ids).size,ids.length);
  for (const item of network.objects) {
    assert.ok(item.positionM.every(Number.isFinite),item.id);
    assert.ok((item.rotationRad ?? [0,0,0]).every(Number.isFinite),item.id);
    if (item.sizeM) assert.ok(item.sizeM.every(value=>Number.isFinite(value)&&value>0),item.id);
  }
  assert.ok(network.objects.filter(item=>item.solid).length<12_000,'expanded campus contact proxy budget');
});

test('every painted urban crossing spans a real, connected approach with its own width',()=>{
  const crossings=network.objects.filter(item=>['zebra','stop-line'].includes(item.marking));
  for(const item of crossings){
    const q=new THREE.Quaternion().setFromEuler(new THREE.Euler(...item.rotationRad));
    for(const side of [-1,1])for(const end of [-1,1]){
      const corner=new THREE.Vector3(side*item.sizeM[0]/2,0,end*item.sizeM[2]/2)
        .applyQuaternion(q).add(vector(item.positionM));
      assert.ok(touchesPavement(corner.toArray()),item.id);
    }
  }
  for(const zone of network.zones.filter(zone=>zone.junction)){
    assert.equal(zone.roadIds.length,4);
    for(const id of zone.roadIds) {
      assert.ok(zone.roadIds.every(other=>other===id||road(id).links.includes(other)),id);
    }
  }
});

test('the turn across opposing traffic uses the through lane and the non-signal test has a separate crossing',()=>{
  const left=resolveGroundScenario('unprotected-left',network);
  const local=resolveGroundScenario('unsignalised-junction',network);
  const lights=resolveGroundScenario('signalised-junction',network);
  assert.equal(lights.zone.junction.signals,true);
  assert.equal(local.zone.junction.signals,false);
  assert.notEqual(lights.zoneId,local.zoneId);
  for(const scenario of [left,local,resolveGroundScenario('red-light-crossing',network)]){
    const traffic=createGroundTraffic({network,scenario});
    const samples=[];
    for(let timeS=0;timeS<=8;timeS+=.25){
      const actor=traffic.update({timeS,vehiclePositionM:scenario.spawn.positionM}).actors[0];
      const [x,,z]=actor.positionM;
      assert.ok(touchesPavement([x,0,z]),scenario.id);
      samples.push(actor);
    }
    if(scenario===left){
      assert.equal(samples[0].roadId,'urban-north');
      assert.equal(samples.at(-1).roadId,'urban-main');
      assert.ok(samples.every(item=>item.positionM[0]<scenario.zone.positionM[0]));
      assert.ok(samples[0].positionM[2]<scenario.zone.positionM[2]&&samples.at(-1).positionM[2]>scenario.zone.positionM[2]);
    }else{
      assert.ok(samples.every(item=>item.positionM[2]>scenario.zone.positionM[2]));
      assert.ok(samples[0].positionM[0]<scenario.zone.positionM[0]&&samples.at(-1).positionM[0]>scenario.zone.positionM[0]);
    }
  }
});

test('the collision proxies leave room for a wheeled body through both lanes of the new streets',()=>{
  const {objects}=createGroundFurniture(network);
  const streets=['city-west','city-middle-east','west-return-east','city-middle'];
  const obstacles=objects.filter(item=>item.solid && item.positionM[1]-(item.sizeM?.[1]??item.heightM??0)/2<2.5)
    .map(item=>({item,inverse:new THREE.Quaternion().setFromEuler(new THREE.Euler(...(item.rotationRad??[0,0,0]))).invert()}));
  for(const id of streets){
    const street=road(id);
    for(let at=1;at<street.lengthM-1;at++)for(const side of [-1,1]){
      const [x,,z]=sampleRoadAlignment(street,at,side*street.laneWidthM/2).point;
      for(const {item,inverse} of obstacles){
        const dx=x-item.positionM[0],dz=z-item.positionM[2];
        if(Math.abs(dx)>30||Math.abs(dz)>30)continue;
        const local=new THREE.Vector3(dx,0,dz).applyQuaternion(inverse);
        const distance=item.shape==='box'?Math.hypot(Math.max(0,Math.abs(local.x)-item.sizeM[0]/2),
          Math.max(0,Math.abs(local.z)-item.sizeM[2]/2)):Math.hypot(local.x,local.z)-item.radiusM;
        assert.ok(distance>=1.1,`${id} at ${at} m hits ${item.id}`);
      }
    }
  }
});
