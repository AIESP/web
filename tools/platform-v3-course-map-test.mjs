import assert from 'node:assert/strict';
import test from 'node:test';
import {courseMap} from '../web/platform/v3/playground/course-map.js';
import {PLAYGROUND_IDS,playgroundPreset} from '../web/platform/v3/playground/presets.js';
import {courseScenarios,resolveCourseScenario} from '../web/platform/v3/playground/scenario-catalog.js';

const ground=playgroundPreset('ground');
const card={width:96,height:64,padding:6};
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,`${x} vs ${y}`);

function checkGeometry(map,pointLimit,textLimit) {
  let points=0,size=0;
  for(const {id,d} of map.paths){
    assert.match(d,/^(M[\d.]+,[\d.]+(L[\d.]+,[\d.]+)+)+$/,id);
    size+=d.length;
    for(const pair of d.slice(1).split(/[ML]/)){
      const [x,y]=pair.split(',').map(Number);
      assert.ok(x>=0&&x<=map.width&&y>=0&&y<=map.height,id+' '+pair);
      points++;
    }
  }
  assert.ok(points<=pointLimit,`${points} vertices`);
  assert.ok(size<=textLimit,`${size} characters`);
}

test('course metres project uniformly onto X and Z, independent of altitude and device scale',()=>{
  for(const id of PLAYGROUND_IDS){
    const preset=playgroundPreset(id);
    const map=courseMap(preset);
    assert.equal(map,courseMap(playgroundPreset(id)));
    const [x,y]=map.project([0,10,0]),[right,up]=map.project([1,-20,-1]);
    near(right-x,map.scalePxPerM);
    near(y-up,map.scalePxPerM);
    assert.equal(map.zones.length,preset.zones.length);
    for(const zone of preset.zones){
      const point=map.zones.find(value=>value.id===zone.id);
      assert.deepEqual([point.x,point.y],map.project(zone.positionM));
      assert.ok(point.x>=24&&point.x<=map.width-24&&point.y>=24&&point.y<=map.height-24);
    }
    assert.ok(map.paths.every(line=>!line.active));
    for(const source of [...preset.roads??[],...preset.railways??[],...preset.routes??[]]){
      assert.ok(map.paths.some(line=>line.id===source.id),source.id);
    }
    checkGeometry(map,500,6000);
  }
});

test('both junctions have their own approach roads and preserve the real east-west separation',()=>{
  const [town,local]=['signalised-junction','unsignalised-junction'].map(id=>resolveCourseScenario(id,ground));
  const overview=courseMap(ground);
  const [x1,y1]=overview.project(town.zone.positionM),[x2,y2]=overview.project(local.zone.positionM);
  near(y1,y2);
  near((x2-x1)/overview.scalePxPerM,146.75);
  for(const item of [town,local]){
    const map=courseMap(ground,{...card,zoneId:item.zoneId});
    assert.deepEqual(new Set(map.paths.filter(p=>p.active).map(p=>p.id)),new Set(item.zone.roadIds));
    assert.ok(map.scalePxPerM>overview.scalePxPerM);
    assert.ok(map.project(item.spawn.positionM)[1]>map.project(item.zone.positionM)[1]);
  }
});

test('every thumbnail contains its zone, camera target and start, including both reverse approaches',()=>{
  for(const id of PLAYGROUND_IDS){
    const preset=playgroundPreset(id);
    for(const item of courseScenarios(preset)){
      const {zoneId,spawn,zone,view}=resolveCourseScenario(item.id,preset);
      const map=courseMap(preset,{...card,zoneId,spawn});
      assert.ok(map.zones.some(value=>value.id===zoneId),item.id);
      for(const point of [spawn.positionM,zone.positionM,view.targetM]){
        const [x,y]=map.project(point);
        assert.ok(x>=card.padding&&x<=card.width-card.padding&&y>=card.padding&&y<=card.height-card.padding,item.id);
      }
      if(item.approach==='reverse')assert.notEqual(map,courseMap(preset,{...card,zoneId}));
      const hasRoute=preset.routes?.some(route=>route.zoneId===zoneId);
      assert.equal(map.paths.some(line=>line.active),id==='ground'||hasRoute,item.id);
      checkGeometry(map,100,1024);
    }
  }
});

test('real exercise, rail and submerged routes stay distinct, without inferred waterway links',()=>{
  const active=(id,zoneId,kind)=>courseMap(playgroundPreset(id),{...card,zoneId}).paths
    .filter(line=>line.active&&line.kind===kind).map(line=>line.id);
  assert.deepEqual(active('ground','handling-pad','route'),['circle-lap']);
  assert.deepEqual(active('ground','hairpin-pad','route'),['hairpin-turn']);
  assert.deepEqual(active('ground','moose','route'),['moose']);
  assert.deepEqual(active('ground','rail-crossing','railway'),['campus-level-crossing-rail']);
  assert.deepEqual(active('water','harbor','route'),[]);
  assert.deepEqual(active('water','submerged-tower','route'),['submerged-tower-enter','submerged-tower-floor-hatch']);
});

test('clipping retains crossing segments and closed loops, with no shortcut across hidden bends',()=>{
  const preset={id:'ground',zones:[],bounds:{minM:[0,0,0],maxM:[10,1,10]},routes:[
    {id:'outside',pointsM:[[-3,0,-1],[12,0,-1]]},
    {id:'bend',pointsM:[[-5,0,1],[15,0,1],[15,0,9],[-5,0,9]]},
    {id:'loop',closed:true,pointsM:[[1,0,1],[5,2,5],[1,0,9]]},
    {id:'vertical',pointsM:[[4,0,8],[4,5,8]]},
  ],get objects(){throw Error('Map generation must not scan scene meshes.');}};
  const map=courseMap(preset,{width:100,height:100,padding:0});
  assert.deepEqual(map.paths.map(line=>line.d),[
    'M0,10L100,10M100,90L0,90','M10,10L50,50L10,90L10,10','M40,80L40,80',
  ]);
  assert.throws(()=>map.paths.pop(),TypeError);
  assert.throws(()=>courseMap(preset,{zoneId:'missing'}),RangeError);
  assert.throws(()=>courseMap(preset,{height:48,padding:24}),RangeError);
});

test('only air and water maps add static footprints, within bounded SVG layer and text budgets',()=>{
  assert.deepEqual(courseMap(ground).features,[]);
  function checkLayers(map,budget){
    const kinds=map.features.map(layer=>layer.kind);
    assert.ok(kinds.length>0&&kinds.length<=4);
    assert.equal(new Set(kinds).size,kinds.length);
    const svg=map.features.map(layer=>layer.d).join('');
    assert.match(svg,/^M[-\d., MLHVahZ]+$/);
    assert.ok(svg.length<=budget,svg.length+' feature characters');
    return kinds;
  }
  for(const id of ['air','water']){
    const preset=playgroundPreset(id);
    assert.deepEqual(checkLayers(courseMap(preset),12000),['terrain','vegetation','structure','fixture']);
    for(const zone of preset.zones){
      const map=courseMap(preset,{...card,zoneId:zone.id,padding:8});
      const kinds=checkLayers(map,3600);
      if(zone.id==='kelp-forest')assert.ok(kinds.includes('vegetation'));
      if(zone.id==='shallow-reef')assert.ok(kinds.includes('terrain'));
      if(zone.id==='harbor')assert.ok(kinds.includes('structure'));
      if(zone.id==='air-landing')assert.ok(kinds.includes('fixture'));
    }
  }
});

test('static geometry is read once, preserving separated cave rows and horizontal pipe dimensions',()=>{
  const box=(role,x,z,w,h,extra={})=>({role,shape:'box',positionM:[x,-1,z],sizeM:[w,1,h],...extra});
  const objects=[
    box('quay',5,5,2,6),box('quay',5,5,2,6,{rotationRad:[0,Math.PI/2,0]}),
    box('quay',6,6,3,3,{motion:{kind:'oscillate'}}),box('quay',1,1,2,2,{floating:true}),
    box('seabed',5,5,10,10),box('quay',25,25,1,1),
    box('reef-cave-rock',1.5,1.5,3,1),box('reef-cave-rock',3,1.5,2,1),
    box('reef-cave-rock',2,2.5,4,1),box('reef-cave-rock',6.5,1.5,1,1),
    {role:'pipeline',shape:'cylinder',positionM:[5,-3,7],rotationRad:[0,0,Math.PI/2],radiusM:.5,heightM:8},
  ];
  let reads=0;
  const preset={id:'water',zones:[{id:'test',positionM:[5,1,5]}],bounds:{minM:[0,-5,0],maxM:[10,5,10]},
    get objects(){reads++;return objects;}};
  const map=courseMap(preset,{width:100,height:100,padding:0});
  assert.deepEqual(map.features,[
    {kind:'terrain',d:'M0,10H40V30H0ZM60,10H70V20H60Z'},
    {kind:'structure',d:'M40,20H60V80H40ZM80,40L80,60L20,60L20,40Z'},
    {kind:'fixture',d:'M10,65H90V75H10Z'},
  ]);
  courseMap(preset,{...card,zoneId:'test'});
  courseMap(preset,{width:580});
  assert.equal(reads,1);
  assert.throws(()=>{map.features[0].d='';},TypeError);
});

test('the chimney outline uses opposite winding for the open central shaft',()=>{
  const preset={id:'air',zones:[],bounds:{minM:[0,0,0],maxM:[10,10,10]},
    interiors:[{kind:'chimney-bore',boundsM:{minM:[1,0,1],maxM:[3,5,3]},clearRadiusM:.5}]};
  const map=courseMap(preset,{width:100,height:100,padding:0});
  assert.equal(map.features[0].d,'M10,20a10,10 0 1 1 20,0a10,10 0 1 1 -20,0ZM15,20a5,5 0 1 0 10,0a5,5 0 1 0 -10,0Z');
});
