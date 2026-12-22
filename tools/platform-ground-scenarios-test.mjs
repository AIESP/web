import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GROUND_SCENARIO_GROUPS,GROUND_SCENARIOS,listGroundScenarios,resolveGroundScenario,
} from '../web/platform/v3/playground/ground-scenarios.js';

const zoneIds=[
  'town','local-junction','s-bends','construction','ramps','interchange','tunnel','bridge','parking',
  'service','surfaces','sensors','dynamics','roundabout','narrow-road','rail-crossing',
  'mountain','hairpin','mountain-tunnel','sea-bridge','arch-bridge','truss-bridge',
  'rail-ramp','road-rail-bridge','double-deck-rail','clearance','moose','green-occlusion','handling-pad','hairpin-pad',
];
const network={zones:zoneIds.map((id,index) => ({
  id,name:[id,id],positionM:[index*10,0,0],roadIds:['road-'+index],
  view:{eyeM:[index*10,8,12],targetM:[index*10,0,0]},
  spawn:{positionM:[index*10,0,0],headingDeg:0},
  reverseView:{eyeM:[index*10,8,-12],targetM:[index*10,0,0]},
  reverseSpawn:{positionM:[index*10,0,-10],headingDeg:180},
}))};
const invalid={code:'INVALID_GROUND_SCENARIO'};

test('ground catalogue covers 99 unique tasks with actual zone and observable requirements',() => {
  assert.equal(GROUND_SCENARIO_GROUPS.length,17);
  assert.ok(GROUND_SCENARIO_GROUPS.slice(0,12).every(group => group.scenarios.length===6));
  assert.equal(GROUND_SCENARIOS.length,99);
  assert.equal(new Set(GROUND_SCENARIOS.map(item => item.id)).size,99);
  for (const scenario of GROUND_SCENARIOS) {
    const resolved=resolveGroundScenario(scenario.id,network);
    assert.ok(zoneIds.includes(resolved.zoneId),scenario.id);
    assert.equal(resolved.zone.id,resolved.zoneId);
    assert.equal(resolved.support.scene,true);
    assert.equal(resolved.support.automaticAssessment,false);
    assert.equal(resolved.support.assessment,'not-run');
    for (const field of ['name','goal','trigger','metrics','categoryName']) {
      assert.equal(resolved[field].length,2);
      assert.ok(resolved[field].every(text => typeof text==='string' && text.length>0));
    }
    assert.ok(resolved.preparation.length>0);
    assert.ok(resolved.preparation.every(item => item.name.every(text => text.length>0)));
  }
});

test('the original 72 project task identifiers remain available after the physical-area expansion',() => {
  const originalIds=[
    'straight-lane','wide-bend','tight-bend','s-bend','hairpin','crest-visibility',
    'lane-change','lane-narrowing','lane-end-merge','same-direction-merge','road-fork','reversible-lane',
    'on-ramp','off-ramp','ramp-fork','loop-ramp','weaving-section','grade-separated-route',
    'tunnel-entry','tunnel-driving','tunnel-exit','tunnel-bend','underpass','bridge-deck',
    'signalised-junction','unsignalised-junction','unprotected-left','right-turn-crossing','roundabout','rail-crossing',
    'construction-taper','construction-diversion','conflicting-markings','alternating-passage','worker-guidance','works-vehicle-entry',
    'lead-braking','vehicle-cut-in','revealed-obstacle','red-light-crossing','parked-door','emergency-yield',
    'pedestrian-crosswalk','occluded-pedestrian','running-child','cycle-crossing','cycle-lane-edge','successive-pedestrians',
    'parallel-parking','perpendicular-parking','reverse-bay-exit','garage-ramp','toll-barrier','charging-bay',
    'grade-control','crossfall','speed-hump','pothole','low-friction','split-friction',
    'night-driving','sun-glare','alternating-shadows','rain-driving','fog-driving','snow-marking-occlusion',
    'gnss-loss','camera-overexposure','lens-contamination','lidar-dropout','range-outlier','sensor-delay',
  ];
  assert.equal(originalIds.length,72);
  for (const id of originalIds) assert.equal(resolveGroundScenario(id,network).id,id);
  assert.equal(resolveGroundScenario('hairpin',network).zoneId,'hairpin');
  assert.equal(resolveGroundScenario('loop-ramp',network).zoneId,'ramps');
});

test('road-area lookup returns independent views and pavement spawns without implying executed tests',() => {
  const scenario=resolveGroundScenario('tunnel-entry',network);
  assert.deepEqual(scenario.spawn,network.zones.find(zone => zone.id==='tunnel').spawn);
  assert.ok(scenario.requirements.includes('sensor'));
  scenario.view.eyeM[0]=12345;
  scenario.zone.name[0]='modified';
  assert.notEqual(resolveGroundScenario('tunnel-entry',network).view.eyeM[0],12345);
  assert.equal(network.zones.find(zone => zone.id==='tunnel').name[0],'tunnel');
  const missing=resolveGroundScenario('tunnel-entry',{zones:[]});
  assert.equal(missing.support.scene,false);
  assert.equal(missing.spawn,null);
  assert.equal(missing.view,null);
});

test('Web AI can page and search the coverage catalogue using Chinese or English',() => {
  const ramps=listGroundScenarios({network,category:'ramps',limit:2,offset:2});
  assert.equal(ramps.total,6);
  assert.equal(ramps.scenarios.length,2);
  assert.equal(ramps.scenarios[0].id,'ramp-fork');
  assert.ok(ramps.scenarios.every(item => item.zone && item.view));
  assert.equal(listGroundScenarios({query:'隧道定位'}).scenarios[0].id,'gnss-loss');
  assert.equal(listGroundScenarios({query:'S-BEND'}).scenarios[0].id,'s-bend');
  assert.equal(listGroundScenarios({query:'unmatched phrase'}).total,0);
  const expansion=listGroundScenarios({network,offset:72,limit:25});
  assert.equal(expansion.total,99);
  assert.equal(expansion.scenarios.length,25);
  assert.ok(expansion.scenarios.every(item => item.zone && item.spawn && item.view));
  assert.equal(listGroundScenarios({limit:99}).scenarios.length,99);
  assert.equal(listGroundScenarios().scenarios.length,12);
  assert.throws(() => resolveGroundScenario('not-listed',network),invalid);
  assert.throws(() => listGroundScenarios({category:'not-listed'}),invalid);
  assert.throws(() => listGroundScenarios({limit:1000}),invalid);
  assert.throws(() => listGroundScenarios({offset:-1}),invalid);
});

test('new mountain, bridge, restriction and occlusion tasks identify their actual geometry and setup',() => {
  assert.equal(resolveGroundScenario('mountain-uphill',network).zoneId,'mountain');
  assert.equal(resolveGroundScenario('mountain-tunnel-entry',network).zoneId,'mountain-tunnel');
  assert.equal(resolveGroundScenario('sea-bridge-crosswind',network).zoneId,'sea-bridge');
  assert.equal(resolveGroundScenario('arch-bridge-passage',network).zoneId,'arch-bridge');
  assert.equal(resolveGroundScenario('truss-headroom',network).zoneId,'truss-bridge');
  assert.equal(resolveGroundScenario('rail-connection-ramp',network).zoneId,'rail-ramp');
  assert.equal(resolveGroundScenario('road-rail-shared-bridge',network).zoneId,'road-rail-bridge');
  assert.equal(resolveGroundScenario('double-deck-rail-bridge',network).zoneId,'double-deck-rail');
  for (const id of ['height-restriction','width-restriction','weight-restriction','restriction-stop','restriction-detour']) {
    const scenario=resolveGroundScenario(id,network);
    assert.equal(scenario.zoneId,'clearance');
    assert.ok(scenario.requirements.includes('vehicle-profile'));
    assert.equal(scenario.support.automaticAssessment,false);
  }
  assert.equal(resolveGroundScenario('ghost-pedestrian-hedge',network).trafficKind,'ghost-pedestrian');
  assert.equal(resolveGroundScenario('occluded-cyclist',network).trafficKind,'occluded-cyclist');
  assert.equal(resolveGroundScenario('moose-intrusion',network).trafficKind,'moose-intrusion');
  assert.equal(resolveGroundScenario('double-lane-change',network).trafficKind,'double-lane-change');
});

test('downhill and mountain-tunnel exit cases resolve the surveyed reverse approaches',() => {
  for (const [id,zoneId] of [['mountain-downhill','mountain'],['mountain-tunnel-exit','mountain-tunnel']]) {
    const scenario=resolveGroundScenario(id,network);
    const zone=network.zones.find(item => item.id===zoneId);
    assert.deepEqual(scenario.spawn,zone.reverseSpawn);
    assert.deepEqual(scenario.view,zone.reverseView);
    assert.notDeepEqual(scenario.spawn,zone.spawn);
    const missing=resolveGroundScenario(id,{zones:[{id:zoneId,spawn:zone.spawn,view:zone.view}]});
    assert.equal(missing.spawn,null);
    assert.equal(missing.view,null);
  }
});

test('traffic and fault tasks carry setup requirements and explicit dynamic-target templates',() => {
  assert.equal(resolveGroundScenario('lead-braking',network).trafficKind,'lead-brake');
  assert.equal(resolveGroundScenario('successive-pedestrians',network).trafficKind,'pedestrian-group');
  assert.ok(resolveGroundScenario('lens-contamination',network).requirements.includes('fault'));
  assert.ok(resolveGroundScenario('rain-driving',network).requirements.includes('weather'));
  assert.ok(resolveGroundScenario('split-friction',network).requirements.includes('surface'));
});
