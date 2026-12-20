import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,applyProjectChanges,exportProject,importProject} from '../web/platform/v3/project.js';
import {normalizePlayground,playgroundPreset,playgroundWind,PLAYGROUND_IDS,waterSample} from '../web/platform/v3/playground/presets.js';
import {courseScenarios} from '../web/platform/v3/playground/scenario-catalog.js';
import {parameterImpact} from '../web/platform/v3/playground/environment-fields.js';
import {guideVenue} from '../web/platform/v3/workflow-guide.js';
import {createProductPlant} from '../web/platform/v3/system/product-plant.js';
import {createStackomaV6PlantSpec} from '../web/platform/v3/examples/stackoma-v6/plant.js';
import {createAirPlayground} from '../web/platform/v3/playground/air.js';
import {createFlightPlant} from '../web/wasm/stampfly-flight.js';

test('the guide reads the saved venue and applied start, independent of a preview',()=>{
  const zh=(cn)=>cn,en=(_,english)=>english;
  assert.equal(guideVenue(undefined,zh),null);
  assert.equal(guideVenue({id:'none'},en),null);
  for(const id of PLAYGROUND_IDS){
    const venue=playgroundPreset(id),scenario=courseScenarios(venue)[0];
    assert.match(guideVenue({id},zh),/尚未设置起点/);
    const playground=normalizePlayground({id,scenarioId:scenario.id,parameters:{temperatureC:17}});
    const saved=importProject(exportProject(createProject({workspace:{playground}})));
    for(const [language,tr] of [zh,en].entries()){
      const line=guideVenue(saved.workspace.playground,tr);
      assert.ok(line.includes(venue.name[language])&&line.includes(scenario.name[language]));
    }
    assert.deepEqual(saved.workspace.playground,playground);
  }
});

test('every venue explains its own parameters in both languages, including independent effects',()=>{
  const zh=(cn)=>cn,en=(_,english)=>english;
  for(const id of PLAYGROUND_IDS)for(const key of Object.keys(playgroundPreset(id).defaults)){
    assert.match(parameterImpact(id,key,zh),/\p{Script=Han}/u);
    const english=parameterImpact(id,key,en);
    assert.ok(english.length>10);
    assert.doesNotMatch(english,/\p{Script=Han}/u);
  }
  assert.match(parameterImpact('ground','rainIntensity',zh),/另调.*湿滑/);
  assert.match(parameterImpact('ground','temperatureC',zh),/有风/);
  assert.match(parameterImpact('water','visibilityM',zh),/清晰旁观.*只.*旁观/);
  assert.match(parameterImpact('water','waterPressureKpa',zh),/压力.*浮力.*浸没体积/);
  assert.match(parameterImpact('air','windDirectionDeg',zh),/0°.*−Z.*90°.*\+X/);
  assert.equal(playgroundWind({windSpeedMps:1,windDirectionDeg:0})[2],-1);
  assert.equal(playgroundWind({windSpeedMps:1,windDirectionDeg:90})[0],1);
});

test('a playground round-trips separately from device models and validates imported environment settings',()=>{
  const blank=createProject();
  const config=normalizePlayground({id:'water',parameters:{waterLevelM:.45,lightingLux:3000}});
  const result=applyProjectChanges(blank,[{type:'set',field:'workspace',value:{playground:config}}]).project;
  assert.deepEqual(importProject(exportProject(result)).workspace.playground,config);
  assert.deepEqual(blank.models,result.models);
  assert.throws(()=>normalizePlayground({id:'ground',parameters:{waterLevelM:.45}}),{code:'INVALID_PLAYGROUND'});
  assert.throws(()=>importProject({...result,workspace:{playground:{id:'air',parameters:{windSpeedMps:100}}}}),
    {code:'INVALID_PLAYGROUND'});
  const sample=waterSample(config.parameters,[0,-1.25,-4]);
  assert.equal(sample.depthM,1.7);
  assert.ok(Math.abs(sample.pressureKpa-118.002)<1e-9);
});

test('course colliders and passive rollers can switch without rebuilding a running product plant',async()=>{
  const plant=await createProductPlant(createStackomaV6PlantSpec());
  try {
    const ground=plant.setPlayground({id:'ground'}).playground;
    assert.equal(ground.source,'rigid-body-course');
    assert.equal(ground.rollers.length,4);
    assert.ok(ground.solidObjects>=20);
    const first=plant.step();
    const wet=plant.setPlayground({id:'water',parameters:{waterPressureKpa:115}});
    assert.equal(first.step,wet.step);
    assert.equal(wet.playground.rollers.length,0);
    assert.ok(wet.playground.water.pressureKpa>115);
    const result=plant.step();
    assert.equal(result.step,first.step+1);
    assert.equal(plant.setPlayground(null).playground,undefined);
    assert.equal(plant.step().step,result.step+1);
  } finally {plant.dispose();}
});

test('StampFly uses the real air course obstacle volumes and responds to configured wind',()=>{
  const course=createAirPlayground({id:'air',parameters:{windSpeedMps:4}});
  assert.ok(Math.abs(course.range([1.0,.45,-.58],[1,0,0],3)-.1675)<1e-12);
  const position=[1.192,.45,-.58],velocity=[1,0,0];
  assert.equal(course.contact(position,velocity),true);
  assert.ok(position[0]<1.14);
  assert.equal(Math.abs(velocity[0]),0);
  const wind=createFlightPlant(),calm=createFlightPlant();
  const motors=Array.from({length:4},()=>({duty:.65,frequencyHz:150_000}));
  wind.setPlayground({id:'air',parameters:{windSpeedMps:4}});
  for(const plant of [wind,calm]) {plant.setMotors(motors);plant.advanceTo(240_000_000);}
  assert.ok(wind.snapshot().positionM[0]>calm.snapshot().positionM[0]+.05);
  assert.equal(wind.snapshot().playground.id,'air');
  assert.equal(wind.setPlayground(null),null);
});
