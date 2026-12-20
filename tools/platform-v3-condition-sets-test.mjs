import assert from 'node:assert/strict';
import {resolveObjectURL} from 'node:buffer';
import test from 'node:test';
import {mountConditionSets} from '../web/platform/v3/playground/condition-sets.js';
import {normalizePlayground,playgroundWind} from '../web/platform/v3/playground/presets.js';
import {waterPresentationStyle} from '../web/platform/v3/playground/water-presentation.js';

const tests={ground:'straight-lane',air:'air-calibration-hover',water:'harbor-departure'};
const makeConfig=(id,options={})=>normalizePlayground({id,scenarioId:tests[id],vehicleScale:7,
  sensors:[{id:'my-lens',name:'private camera',type:'camera',mount:{type:'vehicle'}}],...options});
const json=value=>new Blob([JSON.stringify(value)],{type:'application/json'});
const encoded=text=>new TextEncoder().encode(text).buffer;
const flatten=node=>[node,...node.children.flatMap(flatten)];

// Use the actual button, file input, download and update paths. The tiny
// document below needs neither a graphics context nor a browser dependency.
function fixture(config=makeConfig('ground'),language='en'){
  const calls=[],errors=[],files=[];
  const state={config,projectId:'private-project',recording:false,guided:false,phase:'paused'};
  const doc={querySelectorAll:()=>[]};
  function create(tag,textContent='',className=''){
    const listeners={};
    return {tag,textContent,className,ownerDocument:doc,dataset:{},children:[],disabled:false,hidden:false,
      append(...children){this.children.push(...children);for(const child of children)child.parent=this;},
      replaceChildren(...children){this.children=[];this.append(...children);},
      remove(){this.parent.children=this.parent.children.filter(child=>child!==this);},
      setAttribute(key,value){this[key]=value;},
      addEventListener(name,callback){listeners[name]=callback;},
      fire(name){return listeners[name]?.();},
      click(){
        if(this.disabled)return;
        if(tag==='a')files.push({name:this.download,blob:resolveObjectURL(this.href)});
        return this.fire('click');
      },
    };
  }
  doc.createElement=create;doc.head=create('head');
  const container=create('main');
  const button=(label,callback,style)=>{
    const el=create('button',label,style);el.addEventListener('click',callback);return el;
  };
  const ui=mountConditionSets({container,create,button,tr:(zh,en)=>language==='en'?en:zh,read:()=>state,
    apply:async changes=>{
      calls.push(changes);
      if(state.beforeApply)await state.beforeApply();
      state.config=normalizePlayground({...state.config,...changes});
      ui.update();
    },onError:error=>errors.push(error)});
  const find=predicate=>flatten(container).find(predicate);
  const input=find(node=>node.type==='file');
  const action=key=>find(node=>node.dataset.conditionAction===key);
  const select=key=>find(node=>node.dataset.conditionSet===key).click();
  const upload=file=>{input.files=[file];return input.fire('change');};
  const download=async()=>{
    action('export').click();
    const {name,blob}=files.at(-1);
    assert.equal(name,'aiesp-'+state.config.id+'-conditions-v1.json');
    assert.equal(blob.type,'application/json');
    assert.ok(blob.size<16*1024);
    return JSON.parse(await blob.text());
  };
  return {state,container,ui,calls,errors,action,select,input,upload,download,
    preview:find(node=>node.className==='v3-condition-preview'),
    message:find(node=>node['role']==='status'),text:()=>flatten(container).map(el=>el.textContent).join(' ')};
}

test('Chinese controls follow venue selection and cancel never mutates the project',async()=>{
  const f=fixture(null,'zh');
  assert.ok(f.container.children[0].hidden);
  f.state.config=makeConfig('air',{scenarioId:null});f.ui.update();
  assert.equal(f.container.children[0].hidden,false);
  assert.match(f.text(),/试验条件.*雾中侧风/);
  f.select('fog');
  assert.match(f.text(),/能见度.*600 → 12/);
  f.action('cancel').click();
  assert.ok(f.preview.hidden);
  await f.action('apply').fire('click');
  assert.equal(f.calls.length,0);
  f.state.config=makeConfig('water');f.ui.update();
  assert.match(f.text(),/浑水急流/);
  f.ui.dispose();f.ui.update();
  assert.equal(f.container.children.length,0);
});

test('nine choices preview before applying and preserve scenario, cameras, scale and local lamps',async()=>{
  for(const [id,choices] of Object.entries({ground:['clear','rain','snow'],air:['clear','fog','night'],water:['clear','turbid','night']})){
    const config=makeConfig(id);
    config.lights[0].azimuthDeg=176;
    const f=fixture(config);
    for(const [i,key] of choices.entries()){
      const before=structuredClone(f.state.config);
      f.select(key);
      assert.equal(f.preview.hidden,false);
      assert.match(f.text(),/Preview changes.*Sky illuminance.*→/);
      assert.equal(f.calls.length,i);
      assert.deepEqual(f.state.config,before);
      await f.action('apply').click();
      assert.deepEqual(Object.keys(f.calls[i]),['parameters','lights']);
      const {parameters:p,lights,scenarioId,sensors,vehicleScale}=f.state.config;
      assert.equal(scenarioId,config.scenarioId);
      assert.deepEqual(sensors,config.sensors);
      assert.equal(vehicleScale,7);
      assert.deepEqual(lights.slice(1),config.lights.slice(1));
      assert.equal(lights[0].azimuthDeg,176);
      assert.equal(lights[0].enabled,p.lightingLux>=100);
      assert.match(f.message.textContent,/applied/);
      if(key==='rain')assert.ok(p.rainIntensity>0&&p.roadWetness>.5&&p.snowIntensity===0);
      if(key==='snow')assert.ok(p.snowIntensity>0&&p.rainIntensity===0&&p.temperatureC<0);
      if(key==='fog')assert.ok(p.visibilityM<35&&playgroundWind(p)[0]===5);
      if(key==='turbid'){
        assert.ok(p.currentMps>1);
        assert.ok(waterPresentationStyle(p).mediumExtinction>waterPresentationStyle(before.parameters).mediumExtinction);
      }
    }
  }
});

test('download is portable across tests on the same venue and excludes all project and user text',async()=>{
  const source=fixture(makeConfig('ground',{lights:[
    {id:'private-sun',name:'private source',type:'sun',color:'#fedcba',intensity:4.1},
    {id:'private-spot',name:'private token',type:'spot',positionM:[11,12,13],enabled:false},
    {id:'private-point',name:'private lamp',type:'point',positionM:[9,8,7],intensity:200},
  ],parameters:{visibilityM:55.125,rainIntensity:.75}}));
  source.state.phase='running';source.state.recording=true;source.ui.update();
  const snapshot=await source.download();
  assert.deepEqual(Object.keys(snapshot),['format','schemaVersion','playgroundId','scenarioId','parameters','lights']);
  assert.equal(snapshot.schemaVersion,1);
  assert.doesNotMatch(JSON.stringify(snapshot),/private|sensors|vehicleScale|my-lens|projectId|name/);
  const target=makeConfig('ground',{scenarioId:'circle-lap'});
  target.lights[0].id='point-1';
  const f=fixture(target);
  f.action('import').click();
  await f.upload(json(snapshot));
  assert.equal(f.calls.length,0);
  assert.match(f.text(),/Source test.*Visibility.*1200 → 55.125.*Light 3.*None → Point light/);
  await f.action('apply').click();
  assert.equal(f.state.config.scenarioId,'circle-lap');
  assert.equal(f.state.config.lights[0].id,'point-1');
  assert.equal(f.state.config.lights[0].name,target.lights[0].name);
  assert.equal(f.state.config.lights[2].id,'point-2');
  assert.deepEqual(await f.download(),{...snapshot,scenarioId:'circle-lap'});
  await f.upload(json(snapshot));
  assert.ok(f.action('apply').disabled);
  assert.match(f.message.textContent,/already match/);
  assert.equal(f.calls.length,1);
});

test('empty and full light rigs round-trip, with an explicit removal preview and no automatic sun',async()=>{
  const empty=fixture(makeConfig('water',{scenarioId:null,lights:[]}));
  const full=fixture(makeConfig('water',{lights:Array.from({length:8},(_,i)=>({
    id:'lamp-'+i,type:'spot',intensity:250,positionM:[2000,-2000,i],angleDeg:85,rangeM:80,
  }))}));
  for(const f of [empty,full]){
    await f.upload(json(await f.download()));
    assert.ok(f.action('apply').disabled);
    assert.match(f.message.textContent,/already match/);
  }
  const all=await full.download();
  await full.upload(json(await empty.download()));
  assert.match(full.text(),/removes all lights/);
  assert.equal(full.state.config.lights.length,8);
  await full.action('apply').click();
  assert.deepEqual(full.state.config.lights,[]);
  assert.equal(full.state.config.scenarioId,tests.water);
  empty.select('clear');await empty.action('apply').click();
  assert.deepEqual(empty.state.config.lights,[]);
  assert.equal(empty.state.config.scenarioId,null);
  await empty.upload(json(all));
  await empty.action('apply').click();
  assert.deepEqual(await empty.download(),{...all,scenarioId:null});
});

test('bad JSON, oversized files, wrong venues and foreign, missing or out-of-range fields cannot be applied',async()=>{
  const f=fixture();
  const good=await f.download();
  const bad=[
    new Blob(),new Blob(['{']),new Blob([new Uint8Array([0xff])]),json(null),json([]),
    json({...good,playgroundId:'air'}),json({...good,scenarioId:tests.water}),json({...good,schemaVersion:2}),
    json({...good,format:'project'}),json({...good,vehicleScale:8}),json({...good,lights:Array(9).fill(good.lights[0])}),
    new Blob([JSON.stringify(good).replace('12000','1e400')]),
    new Blob([JSON.stringify(good).replace('"parameters":{','"parameters":{"__proto__":{},')]),
  ];
  for(const mutate of [
    v=>delete v.scenarioId,v=>delete v.parameters.temperatureC,v=>v.parameters.roadWetness=1.01,
    v=>v.parameters.backlight=1,v=>v.parameters.windSpeedMps='5',v=>v.parameters.currentMps=2,
    v=>v.lights[0].id='external',v=>v.lights[0].name='external',v=>v.lights[0].color='red',
    v=>v.lights[0].enabled=1,v=>v.lights[0].intensity=-1,v=>v.lights[0].type=['sun'],
    v=>delete v.lights[1].angleDeg,v=>v.lights[1].positionM=[0,0,2001],v=>v.lights[1].rangeM=99,
  ]){
    const changed=structuredClone(good);mutate(changed);bad.push(json(changed));
  }
  let read=false;
  bad.push({size:16385,arrayBuffer(){read=true;}});
  bad.push({size:1,arrayBuffer:()=>encoded(JSON.stringify(good).padEnd(16385))});
  for(const file of bad){
    f.select('rain');await f.upload(file);
    assert.ok(f.preview.hidden);
    assert.match(f.message.textContent,/Invalid|playground type|16 KiB/);
    await f.action('apply').fire('click');
  }
  assert.equal(read,false);
  assert.equal(f.calls.length,0);
});

test('preview and in-flight file reads are invalidated even without a UI refresh before confirmation',async()=>{
  for(const mutate of [
    state=>state.projectId='other',state=>state.config=makeConfig('water'),state=>state.config.scenarioId='circle-lap',
    state=>state.config=null,state=>state.config.parameters.windSpeedMps=1,state=>state.config.lights[0].enabled=false,
    state=>state.config.sensors=[],state=>state.config.vehicleScale=2,state=>state.recording=true,
    state=>state.guided=true,state=>state.phase='running',state=>state.phase='loading',
  ]){
    const f=fixture();
    f.select('rain');mutate(f.state);
    await f.action('apply').click();
    assert.ok(f.preview.hidden);
    assert.equal(f.calls.length,0);
    const g=fixture(),file=await g.download();
    file.parameters.windSpeedMps=3;
    const pending=Promise.withResolvers();
    const task=g.upload({size:2000,arrayBuffer:()=>pending.promise});
    mutate(g.state);g.ui.update();
    pending.resolve(encoded(JSON.stringify(file)));await task;
    assert.ok(g.preview.hidden);
    assert.equal(g.calls.length,0);
  }
});

test('late file reads, a stale picker, disposal, duplicate clicks and failed writes cannot silently reapply',async()=>{
  const f=fixture(),snapshot=await f.download();
  snapshot.parameters.visibilityM=7;
  f.action('import').click();
  f.state.projectId='changed';f.ui.update();
  await f.upload(json(snapshot));
  assert.ok(f.preview.hidden);
  const pending=Promise.withResolvers();
  const task=f.upload({size:1000,arrayBuffer:()=>pending.promise});
  f.select('snow');pending.resolve(encoded(JSON.stringify(snapshot)));await task;
  assert.match(f.text(),/Snow and fog · Preview changes/);
  const applied=Promise.withResolvers();
  f.state.beforeApply=()=>applied.promise;
  const commit=f.action('apply').click();
  await f.action('apply').fire('click');
  assert.equal(f.calls.length,1);
  assert.ok(f.input.disabled);
  applied.reject(new Error('fixture failure'));await commit;
  assert.equal(f.errors.length,1);
  assert.match(f.message.textContent,/Could not apply/);
  assert.equal(f.input.disabled,false);
  const late=f.upload(json(snapshot));f.ui.dispose();await late;
  assert.equal(f.container.children.length,0);
  assert.equal(f.calls.length,1);
});

test('an older rejected write does not report an error on a different project',async()=>{
  const f=fixture(),waiting=Promise.withResolvers();
  f.state.beforeApply=()=>waiting.promise;
  f.select('rain');
  const writing=f.action('apply').click();
  f.state.projectId='new';f.state.config=makeConfig('air');f.ui.update();
  waiting.reject(new Error('outdated'));await writing;
  assert.equal(f.errors.length,0);
  assert.equal(f.message.textContent,'');
  assert.equal(f.input.disabled,false);
  f.select('night');assert.equal(f.preview.hidden,false);
});
