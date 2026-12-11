import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GROUND_SCENARIO_GROUPS,GROUND_SCENARIOS,listGroundScenarios,resolveGroundScenario,
} from '../web/platform/v3/playground/ground-scenarios.js';

const zoneIds=[
  'town','s-bends','construction','ramps','interchange','tunnel','bridge','parking',
  'service','surfaces','sensors','dynamics','roundabout','narrow-road','rail-crossing',
];
const network={zones:zoneIds.map((id,index) => ({
  id,name:[id,id],positionM:[index*10,0,0],roadIds:['road-'+index],
  view:{eyeM:[index*10,8,12],targetM:[index*10,0,0]},
  spawn:{positionM:[index*10,0,0],headingDeg:0},
}))};
const invalid={code:'INVALID_GROUND_SCENARIO'};

test('ground catalogue covers all 72 unique tasks with actual zone and observable requirements',() => {
  assert.equal(GROUND_SCENARIO_GROUPS.length,12);
  assert.ok(GROUND_SCENARIO_GROUPS.every(group => group.scenarios.length===6));
  assert.equal(GROUND_SCENARIOS.length,72);
  assert.equal(new Set(GROUND_SCENARIOS.map(item => item.id)).size,72);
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
  assert.throws(() => resolveGroundScenario('not-listed',network),invalid);
  assert.throws(() => listGroundScenarios({category:'not-listed'}),invalid);
  assert.throws(() => listGroundScenarios({limit:1000}),invalid);
  assert.throws(() => listGroundScenarios({offset:-1}),invalid);
});

test('traffic and fault tasks carry setup requirements and explicit dynamic-target templates',() => {
  assert.equal(resolveGroundScenario('lead-braking',network).trafficKind,'lead-brake');
  assert.equal(resolveGroundScenario('successive-pedestrians',network).trafficKind,'pedestrian-group');
  assert.ok(resolveGroundScenario('lens-contamination',network).requirements.includes('fault'));
  assert.ok(resolveGroundScenario('rain-driving',network).requirements.includes('weather'));
  assert.ok(resolveGroundScenario('split-friction',network).requirements.includes('surface'));
});
