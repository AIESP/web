import test from 'node:test';
import assert from 'node:assert/strict';
import {PLAYGROUND_IDS,PLAYGROUND_FIELDS,normalizePlayground,playgroundPreset,waterSample}
  from '../web/platform/v3/playground/presets.js';
import {courseScenarios,listCourseScenarios,resolveCourseScenario}
  from '../web/platform/v3/playground/scenario-catalog.js';
import {createProject,applyProjectChanges,importProject,exportProject} from '../web/platform/v3/project.js';
import {createFlightPlant} from '../web/wasm/stampfly-flight.js';

test('land, air and water tests resolve to real bounded geometry, viewpoints and valid portable configuration',()=>{
  const project=createProject();
  for (const id of PLAYGROUND_IDS) {
    const preset=playgroundPreset(id),scenarios=courseScenarios(preset);
    assert.ok(scenarios.length>=48,id);
    assert.equal(new Set(scenarios.map(item=>item.id)).size,scenarios.length);
    assert.ok(preset.zones.length>=12,id);
    const objects=new Set(preset.objects.map(item=>item.id));
    assert.equal(objects.size,preset.objects.length,id+' object IDs');
    for(const item of preset.objects) {
      assert.ok(item.positionM.length===3&&item.positionM.every(Number.isFinite),item.id);
      const dimensions=item.shape==='box'?item.sizeM:[item.radiusM,item.heightM];
      assert.ok(dimensions.every(value=>Number.isFinite(value)&&value>0),item.id);
    }
    for(const item of scenarios) {
      const resolved=resolveCourseScenario(item.id,preset);
      assert.ok(resolved.zone&&resolved.spawn&&resolved.view,id+'/'+item.id);
      assert.ok(resolved.spawn.positionM.every(Number.isFinite),item.id);
      assert.ok(resolved.view.eyeM.every(Number.isFinite)&&resolved.view.targetM.every(Number.isFinite),item.id);
      assert.equal(resolved.support.assessment,'not-run');
      assert.equal(resolved.support.automaticAssessment,false);
      for(const [key,value] of Object.entries(item.environment??{})) {
        assert.ok(Object.hasOwn(preset.defaults,key),id+'/'+item.id+' '+key);
        assert.ok(value>=PLAYGROUND_FIELDS[key].min&&value<=PLAYGROUND_FIELDS[key].max,item.id);
      }
      const config=normalizePlayground({id,scenarioId:item.id,parameters:item.environment});
      const value=applyProjectChanges(project,[{type:'set',field:'workspace',value:{playground:config}}]).project;
      assert.equal(importProject(exportProject(value)).workspace.playground.scenarioId,item.id);
    }
    const paged=[];
    for(let offset=0;offset<scenarios.length;offset+=7) {
      paged.push(...listCourseScenarios({preset,offset,limit:7}).scenarios.map(item=>item.id));
    }
    assert.deepEqual(paged,scenarios.map(item=>item.id));
  }
});

test('scenario IDs cannot leak between playgrounds and catalogue results do not mutate source geometry',()=>{
  const preset=playgroundPreset('air'),item=courseScenarios(preset)[0];
  assert.throws(()=>normalizePlayground({id:'water',scenarioId:item.id}),{code:'INVALID_PLAYGROUND'});
  const resolved=resolveCourseScenario(item.id,preset),original=resolved.view.eyeM[0];
  resolved.view.eyeM[0]=9999;
  assert.equal(resolveCourseScenario(item.id,preset).view.eyeM[0],original);
  assert.throws(()=>listCourseScenarios({preset,offset:-1}));
  assert.throws(()=>listCourseScenarios({preset,limit:10000}));
});

test('deep-water pressure follows the expanded basin bounds without claiming water outside the course',()=>{
  const preset=playgroundPreset('water'),config=normalizePlayground({id:'water'});
  const deep=preset.zones.find(zone=>zone.spawn.positionM[1]<-20);
  assert.ok(deep,'an actual deep dive zone must exist');
  const reading=waterSample(config.parameters,deep.spawn.positionM);
  assert.ok(reading.depthM>20&&reading.pressureKpa>300);
  assert.equal(waterSample(config.parameters,[10000,-40,10000]).depthM,0);
});

test('selecting an air test places the native flight body at its actual start and weather edits preserve it',()=>{
  const preset=playgroundPreset('air'),item=courseScenarios(preset).find(item=>
    resolveCourseScenario(item.id,preset).spawn.positionM.some(value=>Math.abs(value)>5));
  const scenario=resolveCourseScenario(item.id,preset),plant=createFlightPlant();
  plant.setPlayground({id:'air',scenarioId:item.id,vehicleScale:2});
  const position=plant.snapshot().positionM;
  assert.deepEqual(position,[-scenario.spawn.positionM[2]/2,scenario.spawn.positionM[0]/2,-scenario.spawn.positionM[1]/2]);
  plant.setPlayground({id:'air',scenarioId:item.id,vehicleScale:2,parameters:{windSpeedMps:3}});
  assert.deepEqual(plant.snapshot().positionM,position);
});
