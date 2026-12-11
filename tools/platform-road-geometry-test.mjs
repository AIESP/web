import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createGroundNetwork} from '../web/platform/v3/playground/ground-network.js';
import {createRoadRibbon,roadLengthM,sampleRoadAlignment,smoothRoadPath} from '../web/platform/v3/playground/road-geometry.js';

const network=createGroundNetwork();
const byId=(values,id)=>values.find(value=>value.id===id);
const vector=value=>new THREE.Vector3(...value);
const close=(actual,expected,tolerance=1e-7)=>assert.ok(Math.abs(actual-expected)<=tolerance,`${actual} differs from ${expected}`);
const grade=route=>Math.max(...route.pointsM.slice(1).map((point,index)=>{
  const previous=route.pointsM[index];
  return Math.abs(point[1]-previous[1])/Math.hypot(point[0]-previous[0],point[2]-previous[2]);
}));

test('corner sampling bounds heading changes and shared alignment remains continuous',()=>{
  const pointsM=smoothRoadPath([[0,0,0],[0,0,-100],[100,0,-100]],{cornerRadiusM:35});
  const route={pointsM,widthM:8};
  assert.deepEqual(pointsM[0],[0,0,0]);
  assert.deepEqual(pointsM.at(-1),[100,0,-100]);
  for(let index=1;index<pointsM.length-1;index++) {
    const incoming=vector(pointsM[index]).sub(vector(pointsM[index-1]));
    const outgoing=vector(pointsM[index+1]).sub(vector(pointsM[index]));
    assert.ok(incoming.angleTo(outgoing)<1.6*Math.PI/180);
  }
  for(let at=0;at<roadLengthM(route);at+=.25) {
    const a=sampleRoadAlignment(route,at),b=sampleRoadAlignment(route,at+.001);
    assert.ok(vector(a.forward).angleTo(vector(b.forward))<.002);
    close(vector(a.forward).dot(vector(a.up)),0);
    close(vector(a.right).dot(vector(a.up)),0);
  }
});

test('continuous road and offset marking ribbons share their endpoints, widths and winding',()=>{
  const road=byId(network.roads,'mountain-hairpin');
  close(road.minimumRadiusM,45,1e-5);
  const ribbon=createRoadRibbon(road,{startM:12,endM:80,widthM:.15,offsetM:1.75,heightM:.012});
  assert.equal(ribbon.positions.length,ribbon.normals.length);
  assert.equal(ribbon.uvs.length/2,ribbon.positions.length/3);
  assert.ok(ribbon.indices.length>6);
  for(let index=0;index<ribbon.positions.length;index+=6) {
    const left=vector(ribbon.positions.slice(index,index+3)),right=vector(ribbon.positions.slice(index+3,index+6));
    close(left.distanceTo(right),.15);
  }
  const first=sampleRoadAlignment(road,12,1.75),last=sampleRoadAlignment(road,80,1.75);
  const centre=index=>vector(ribbon.positions.slice(index,index+3)).add(vector(ribbon.positions.slice(index+3,index+6))).multiplyScalar(.5);
  assert.ok(centre(0).distanceTo(vector(first.positionM).addScaledVector(vector(first.up),.012))<1e-8);
  assert.ok(centre(ribbon.positions.length-6).distanceTo(vector(last.positionM).addScaledVector(vector(last.up),.012))<1e-8);
  const [a,b,c]=ribbon.indices.slice(0,3).map(index=>vector(ribbon.positions.slice(index*3,index*3+3)));
  assert.ok(b.sub(a).cross(c.sub(a)).dot(vector(first.up))>0);
});

test('mountain, bridge and restricted routes use distinct actual pavement and all stay within the world boundary',()=>{
  for(const id of ['mountain','hairpin','mountain-tunnel','sea-bridge','arch-bridge','truss-bridge','road-rail-bridge',
    'rail-ramp','double-deck-rail','clearance','moose','green-occlusion']) assert.ok(byId(network.zones,id),id);
  for(const route of [...network.roads,...network.railways]) for(const point of route.pointsM) {
    assert.ok(point.every(value=>Number.isFinite(value)&&Math.abs(value)<=1800),route.id);
  }
  assert.ok(network.roads.every(road=>grade(road)<=.05+1e-8));
  for(const id of ['mountain','hairpin','mountain-tunnel']) {
    const zone=byId(network.zones,id);
    assert.ok(zone.reverseSpawn?.positionM.every(Number.isFinite),id);
    assert.ok(zone.reverseView.eyeM[1]>zone.reverseView.targetM[1],id);
  }
});

test('railways have two genuinely separate bridge decks and long low-gradient approaches',()=>{
  assert.equal(network.railways.length,4);
  assert.ok(network.railways.every(route=>grade(route)<=.02+1e-8));
  assert.ok(network.railways.every(route=>!network.roads.some(road=>road.id===route.id)));
  const lower=byId(network.railways,'double-rail-lower'),upper=byId(network.railways,'double-rail-upper');
  for(const [railway,elevation] of [[lower,20],[upper,30]]) {
    const bridgePoints=railway.pointsM.filter(point=>point[0]>=900&&point[0]<=1270&&Math.abs(point[2]+1120)<1e-6);
    assert.ok(bridgePoints.length>=10,railway.id);
    assert.ok(bridgePoints.every(point=>Math.abs(point[1]-elevation)<1e-6),railway.id);
    close(railway.gaugeM,1.435);
    assert.ok(railway.lengthM>2000);
  }
  const double=byId(network.bridges,'double-rail'),shared=byId(network.bridges,'road-rail-shared');
  assert.deepEqual(double.deckHeightsM,[20,30]);
  assert.deepEqual(shared.deckHeightsM,[14,24]);
  close(double.clearanceM,9.42);
  for(const railway of [lower,upper]) {
    const rails=network.objects.filter(item=>item.railwayId===railway.id&&item.role==='rail');
    const sleepers=network.objects.filter(item=>item.railwayId===railway.id&&item.role==='rail-sleeper');
    assert.ok(rails.length>100);
    assert.ok(sleepers.length>100);
  }
});

test('rail flyovers clear roads and tracks while registered level crossings and forks meet at rail height',()=>{
  const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
  for(const railway of network.railways) for(const route of [...network.roads,...network.railways]) {
    if(route===railway) continue;
    for(let i=1;i<railway.pointsM.length;i++) for(let j=1;j<route.pointsM.length;j++) {
      const p=railway.pointsM[i-1],q=route.pointsM[j-1],pn=railway.pointsM[i],qn=route.pointsM[j];
      const r=[pn[0]-p[0],pn[2]-p[2]],s=[qn[0]-q[0],qn[2]-q[2]],denominator=cross(r,s);
      if(Math.abs(denominator)<1e-9) continue;
      const delta=[q[0]-p[0],q[2]-p[2]],a=cross(delta,s)/denominator,b=cross(delta,r)/denominator;
      if(a<0||a>1||b<0||b>1) continue;
      const gap=Math.abs(p[1]+a*(pn[1]-p[1])-q[1]-b*(qn[1]-q[1]));
      const joiningFork=railway.links.includes(route.id)&&gap<.05;
      const point=[p[0]+a*r[0],p[1]+a*(pn[1]-p[1]),p[2]+a*r[1]];
      const registeredCrossing=gap<.05&&railway.crossings?.some(crossing=>crossing.roadId===route.id&&
        vector(point).distanceTo(vector(crossing.positionM))<1e-6);
      assert.ok(joiningFork||registeredCrossing||gap>=6.4,`${railway.id} crosses ${route.id} at ${gap} m separation`);
    }
  }
});

test('the existing East Ring level crossing has its own actual track, gauge and train approach room',()=>{
  const zone=byId(network.zones,'rail-crossing');
  const railway=network.railways.find(route=>route.zoneIds.includes(zone.id));
  assert.equal(railway.id,'campus-level-crossing-rail');
  assert.equal(railway.lengthM,280);
  const middle=sampleRoadAlignment(railway,120);
  assert.deepEqual(middle.positionM,zone.positionM);
  assert.deepEqual(railway.crossings,[{roadId:'ring-east-south',positionM:zone.positionM,kind:'level-crossing'}]);
  const left=sampleRoadAlignment(railway,120,-railway.gaugeM/2),right=sampleRoadAlignment(railway,120,railway.gaugeM/2);
  close(vector(left.positionM).distanceTo(vector(right.positionM)),1.435);
  const rails=network.objects.filter(item=>item.railwayId===railway.id&&item.role==='rail');
  assert.equal(rails.length,(railway.pointsM.length-1)*2);
  for(const rail of rails) {
    close(rail.positionM[1]+rail.sizeM[1]/2,0);
    assert.ok(rail.solid);
  }
  assert.ok(network.objects.some(item=>item.railwayId===railway.id&&item.role==='rail-sleeper'));
  const approach=sampleRoadAlignment(railway,80),tail=sampleRoadAlignment(railway,20);
  assert.ok(approach.positionM[0]<340&&tail.positionM[0]<approach.positionM[0]);
});

test('height, width and truss clearances match the actual solid geometry',()=>{
  const restriction=byId(network.restrictions,'clearance-gate');
  const beam=byId(network.objects,'clearance-gate-beam'),left=byId(network.objects,'clearance-gate-post--1');
  const right=byId(network.objects,'clearance-gate-post-1');
  close(beam.positionM[1]-beam.sizeM[1]/2,restriction.clearHeightM);
  close(right.positionM[0]-right.sizeM[0]/2-left.positionM[0]-left.sizeM[0]/2,restriction.clearWidthM);
  assert.ok(restriction.bypassRoadIds.every(id=>byId(network.roads,id)));
  const truss=byId(network.bridges,'coastal-truss');
  const braces=network.objects.filter(item=>item.bridgeId===truss.id&&item.id.includes('cross-brace'));
  assert.ok(braces.length>5);
  for(const brace of braces) close(brace.positionM[1]-brace.sizeM[1]/2-14,truss.clearanceM);
  const roofs=network.objects.filter(item=>item.roadId==='mountain-tunnel-road'&&item.role==='tunnel-roof');
  assert.ok(roofs.length>10);
  for(const roof of roofs) close(roof.positionM[1]-roof.sizeM[1]/2-66,6);
});
