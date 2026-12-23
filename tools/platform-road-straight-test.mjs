import test from 'node:test';
import assert from 'node:assert/strict';
import {straightRoute} from '../web/platform/v3/playground/road-straight.js';
import {prepareRoadRoute,createRoadMonitor} from '../web/platform/v3/playground/road-route.js';
import {resolveGroundScenario} from '../web/platform/v3/playground/ground-scenarios.js';
import {playgroundPreset} from '../web/platform/v3/playground/presets.js';
import {sampleRoadAlignment} from '../web/platform/v3/playground/road-geometry.js';
import {createStackomaV6PlantSpec} from '../web/platform/v3/examples/stackoma-v6/plant.js';

const ground=playgroundPreset('ground'),town='straight-lane',bridge='bridge-deck';
const tyres=createStackomaV6PlantSpec().bodies.filter(b=>b.id.startsWith('wheel-'));
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' / '+b);
const road=id=>ground.roads.find(r=>r.id===id);
const spawn=id=>resolveGroundScenario(id,ground).spawn;
const rotation=yaw=>[0,Math.sin(yaw/2),0,Math.cos(yaw/2)];

// Synthetic observations exercise acceptance and rejection separately from
// the Rapier drive fixture and the workbench's dual-guest STOP handshake.
function fixture(id,network=ground){
  const route=prepareRoadRoute(straightRoute(id,network)),monitor=createRoadMonitor(route);
  const yaw=route.tangent(0),c=Math.cos(yaw),s=Math.sin(yaw),{scale}=route;
  function raw(stationM,{timeS=stationM/.9,side=0,speedMps=.9}={}){
    const [x,y,z]=route.at(stationM);
    const positionM=[x+side*c,y+.24,z-side*s];
    return {positionM,timeS,speedMps,rotation:rotation(yaw),wheels:tyres.map(({id,positionM:[dx,dy,dz]})=>({
      id,rotation:rotation(yaw),
      positionM:[positionM[0]+(dx*c+dz*s)*scale,y+dy*scale,positionM[2]+(dz*c-dx*s)*scale],
    }))};
  }
  function drive({advance=.9,brakeAt=route.lengthM,endSpeed=0}={}){
    let timeS=0;
    monitor.start(raw(0,{timeS,speedMps:0}));
    for(let i=0;i<=Math.ceil(brakeAt/.18);i++){
      const stationM=Math.min(i*.18,brakeAt);
      timeS=stationM/advance;
      const result=monitor.sample(raw(stationM,{timeS}));
      if(result.failure)return result;
    }
    monitor.braking(raw(brakeAt,{timeS}));
    return monitor.finish(raw(brakeAt+.18,{timeS:timeS+.6,speedMps:endSpeed}));
  }
  return {route,monitor,raw,drive};
}

test('right-hand starts and finish positions come from the occupied road levels and existing stop line',()=>{
  const straight=fixture(town).route,deck=fixture(bridge).route;
  assert.deepEqual(straight.pathM[0],spawn(town).positionM);
  assert.deepEqual(straight.pathM[0],sampleRoadAlignment(road('urban-main'),80,1.75).point);
  const line=ground.objects.find(o=>o.id==='town-signal-urban-main-stop-line');
  close(straight.pathM.at(-1)[2]-line.positionM[2]-line.sizeM[2]/2,4);
  assert.deepEqual(deck.pathM[0],spawn(bridge).positionM);
  const upper=road('interchange-deck'),offset=(upper.laneWidthM+upper.medianWidthM)/2;
  assert.deepEqual(deck.pathM,[12,54].map(at=>sampleRoadAlignment(upper,at,offset).point));
  close(deck.tangent(0)*180/Math.PI,spawn(bridge).headingDeg);
  assert.deepEqual(spawn('underpass').positionM,[0,0,-380]);
  assert.throws(()=>straightRoute('underpass'),/Unknown/);
  const scenarioSpawns={...ground.scenarioSpawns,[bridge]:spawn('underpass')};
  assert.throws(()=>straightRoute(bridge,{...ground,scenarioSpawns}),/level or lane/);
});

test('the straight judge measures course speed throughout the steady interval and the foremost stop-line gap',()=>{
  const {route,drive}=fixture(town),result=drive(),m=result.metrics;
  assert.equal(result.failure,null);
  assert.equal(result.crossed,true);
  assert.deepEqual(result.gates.map(g=>g.id),['cruise-entry','cruise-mid','cruise-exit']);
  assert.equal(m.envelope,'wheel-poses');
  assert(m.minLaneClearanceM>0);
  close(m.steadySpeedMps,route.limits.targetSpeedMps);
  assert(m.steadySeconds>=route.limits.minSteadySeconds);
  close(m.maxSpeedErrorMps,0);
  close(m.stopLineGapM,4-.18-.204*route.scale);
});

test('speed excursions, false speed feedback, skipped gates and rolling through the line are rejected',()=>{
  const {monitor,raw}=fixture(town);
  monitor.sample(raw(0));
  monitor.sample(raw(1));
  assert.equal(monitor.sample(raw(2.2,{speedMps:.6})).failure,'speed-error');
  assert.equal(fixture(town).drive({advance:1.4}).failure,'speed-error');
  assert.equal(fixture(town).drive({advance:2}).failure,'speed-error');
  assert.equal(fixture(town).drive({brakeAt:9}).failure,'finish-missed');
  assert.equal(fixture(town).drive({brakeAt:13}).failure,'unsafe-gap');
  assert.equal(fixture(town).drive({endSpeed:.2}).failure,'stop-unconfirmed');
});

test('the bridge requires measured wheels, deck elevation and a passage over the whole lower road',()=>{
  const {route,drive}=fixture(bridge),result=drive(),m=result.metrics;
  assert.equal(result.failure,null);
  assert.equal(result.crossed,true);
  assert.deepEqual(result.gates.map(g=>g.id),['deck-entry','over-underpass','deck-exit']);
  const [entry,middle,exit]=route.gates;
  close(route.at(middle.stationM)[0],road('urban-underpass').pointsM.at(-1)[0]);
  close(exit.stationM-entry.stationM,road('urban-underpass').widthM);
  assert.equal(m.envelope,'wheel-poses');
  assert(m.crossingSamples>route.limits.minCrossingSamples);
  close(m.minDeckHeightM,7.5);
  close(m.deckClearanceM,7.2);
  close(m.maxTiltDeg,0);
  assert(m.minGuardrailClearanceM>4&&m.minLaneClearanceM>0);
  assert.equal(fixture(bridge).drive({brakeAt:10}).failure,'finish-missed');
});

test('a lower-level start, a wheel off the deck, excessive tilt or missing sensor data cannot pass',()=>{
  const under=fixture(bridge),below=under.raw(0);
  below.positionM[1]-=7.5;
  assert.equal(under.monitor.start(below).failure,'off-road');
  for(const [modify,reason] of [
    [p=>p.wheels.pop(),'no-pose'],
    [p=>p.wheels[1].positionM[1]-=.3,'off-road'],
    [p=>p.rotation=[Math.sin(.1),-Math.cos(.1),Math.sin(.1),Math.cos(.1)].map(v=>v*Math.SQRT1_2),'off-road'],
  ]){
    const {raw,monitor}=fixture(bridge),p=raw(0);
    modify(p);
    assert.equal(monitor.sample(p).failure,reason);
  }
  const straight=fixture(town),p=straight.raw(0,{side:-.2});
  p.wheels.find(w=>w.id==='wheel-lf').rotation=rotation(.45);
  assert.equal(straight.monitor.sample(p).failure,'lane-departure');
});

test('bridge clearance is measured against the actual solid rails and deck thickness',()=>{
  const alter=(role,change)=>({...ground,objects:ground.objects.map(o=>
    o.roadId==='interchange-deck'&&o.role===role?change(o):o)});
  const low=alter('road-surface',o=>({...o,positionM:[o.positionM[0],7.1,o.positionM[2]],sizeM:[o.sizeM[0],.8,o.sizeM[2]]}));
  assert.equal(fixture(bridge,low).drive().failure,'unsafe-gap');
  const narrow=alter('guardrail',o=>({...o,positionM:[o.positionM[0],o.positionM[1],-405.5]}));
  assert.equal(fixture(bridge,narrow).drive().failure,'unsafe-gap');
  const noRails={...ground,objects:ground.objects.filter(o=>o.role!=='guardrail')};
  assert.throws(()=>straightRoute(bridge,noRails),/guardrails/);
});
