import assert from 'node:assert/strict';
import test from 'node:test';
import {createSignalHistory,signalCsv,telemetryValues,SIGNAL_TRACE_LIMIT} from '../web/platform/v3/signals.js';
import {mountInstruments} from '../web/platform/v3/instruments.js';

const imu={accelG:[0,1,0],gyroDps:[0,0,0]};
const state=(time,status='running')=>({status,stats:{time},imu});
const rows=time=>telemetryValues(state(time));

test('the 73-point Y trace and CSV survive paused axis changes, including zero-g X, and resume in place',()=>{
  const history=createSignalHistory();
  const [x,y,,,gyroY]=rows(undefined);
  history.sample(rows(undefined));
  assert.equal(y.value,1);
  assert.equal(y.timeS,null);
  assert.equal(signalCsv('primary',history,y),null);
  for(let n=0;n<73;++n)history.sample(rows((42+5*n)/100));
  const before=signalCsv('primary',history,y);
  assert.equal(before.filename,'aiesp-primary-imu-1-acceleration-Y-g.csv');
  assert.ok(before.csv.startsWith('"timeS","imu:1 (g)"\r\n"0.42","1"\r\n'));
  assert.ok(before.csv.endsWith('"4.02","1"\r\n'));
  for(let n=0;n<3;++n){
    history.sample(rows(4.02));
    const zero=history.read(x.id);
    assert.equal(zero.length,73);
    assert.ok(zero.every(point=>point.value===0));
    assert.match(signalCsv('primary',history,x).csv,/"4.02","0"\r\n$/);
    assert.deepEqual(signalCsv('primary',history,y),before);
  }
  history.sample(rows(4.07));
  assert.equal(history.read(y.id).length,74);
  assert.equal(signalCsv('primary',history,y).csv,before.csv+'"4.07","1"\r\n');
  const angular=signalCsv('primary',history,gyroY);
  assert.equal(angular.filename,'aiesp-primary-gyro-1-angular-velocity-Y-deg-s.csv');
  assert.ok(angular.csv.startsWith('"timeS","gyro:1 (°/s)"\r\n'));
});

test('each channel has a bounded window and tracks its own clock, source and availability',()=>{
  const history=createSignalHistory();
  const sample=(time,simTimeS,source='agent')=>history.sample(telemetryValues({
    ...state(time),imu:{...imu,source},productSystem:{plant:{simTimeS,battery:{voltageV:12}}}}));
  for(let i=0;i<325;++i)sample(i,100+i);
  assert.equal(SIGNAL_TRACE_LIMIT,320);
  assert.equal(history.read('imu:1').length,320);
  assert.equal(history.read('imu:0')[0].timeS,5);
  assert.equal(history.read('battery:volts')[0].timeS,105);
  sample(325,0);
  assert.deepEqual(history.read('battery:volts'),[{timeS:0,value:12}]);
  assert.equal(history.read('imu:1').length,320);
  sample(326,1,'flight');
  assert.deepEqual(history.read('imu:1'),[{timeS:326,value:1}]);
  assert.equal(history.read('battery:volts').length,2);
  history.sample([{id:'imu:1',unit:'g',value:NaN,timeS:327}]);
  assert.deepEqual(history.read('imu:1'),[]);
  assert.deepEqual(history.read('battery:volts'),[]);
});

test('target CSV cells require matching timestamps and preserve zero, the existing header and filename',()=>{
  const history=createSignalHistory(),signal={id:'drive:wheel:rpm',unit:'RPM'},target={id:'drive:wheel:target',unit:'RPM'};
  history.sample([{...signal,timeS:0,value:1}]);
  history.sample([{...signal,timeS:1,value:2},{...target,timeS:1,value:0}]);
  const file=signalCsv('chassis',history,signal,target);
  assert.equal(file.filename,'aiesp-chassis-drive-wheel-rpm.csv');
  assert.equal(file.csv,'"timeS","drive:wheel:rpm (RPM)","drive:wheel:target (RPM)"\r\n"0","1",""\r\n"1","2","0"\r\n');
});

// Drive the real instrument subscription and render scheduling without a DOM
// dependency. The browser fixture exercises native selects, SVG and downloads.
function scopeFixture(){
  let frame,visible=true;
  class Element extends EventTarget {
    constructor(label,value=''){super();this.textContent=label;this.value=value;}
    children=[];dataset={};
    setAttribute(name,value){this[name]=value;}
    removeAttribute(name){delete this[name];}
    toggleAttribute(name,force=!Object.hasOwn(this,name)){
      if(force)this.setAttribute(name,'');else this.removeAttribute(name);
      return force;
    }
    append(...nodes){this.children.push(...nodes);}
    get lastChild(){return this.children.at(-1);}
    replaceChildren(...nodes){this.children=nodes;this.value=nodes[0]?.value??'';}
    getClientRects(){return visible?[{}]:[];}
  }
  const sensors=new Element();
  sensors.ownerDocument={documentElement:{lang:'zh-CN'},createElementNS:()=>new Element(),defaultView:{
    Option:Element,ResizeObserver:class{observe(){}disconnect(){}},
    requestAnimationFrame(callback){frame=callback;return 1;},cancelAnimationFrame(){frame=null;}}};
  const runtimes=new Map();
  const guest=(id,initial)=>{
    const events=new Set();
    const runtime={observe:async()=>initial,subscribe:fn=>{events.add(fn);return ()=>events.delete(fn);}};
    runtimes.set(id,runtime);
    return snapshot=>events.forEach(fn=>fn({type:'state',state:snapshot}));
  };
  const instruments=mountInstruments({workbench:{mounts:{sensors}},runtimes,tr:zh=>zh,
    create:(_tag,label)=>new Element(label),button:label=>new Element(label),onError:assert.fail});
  const [bar,,values,graph]=sensors.children;
  const [,,channel,download]=bar.children;
  const [reading,,stats,origin]=values.children;
  const targets=['primary','secondary'].map(id=>({id,name:id,productId:'fixture'}));
  return {guest,reading,stats,origin,download,graph,
    bind:(project,id='primary')=>instruments.update(targets,id,project),
    select(id){channel.value=id;channel.dispatchEvent(new Event('change'));},
    paint(){const next=frame;frame=null;next?.();},
    visible(value){visible=value;},dispose:instruments.dispose};
}

test('panel separates preview, one point and a zero trace, and ignores hidden frames',async t=>{
  const f=scopeFixture();t.after(f.dispose);
  const emit=f.guest('primary',state(0,'ready'));
  f.bind('A');await Promise.resolve();f.paint();f.select('imu:1');
  assert.equal(f.reading.textContent,'1 g');
  assert.match(f.origin.textContent,/预览/);
  assert.equal(f.download.disabled,true);
  emit(state(0));f.paint();
  assert.match(f.stats.textContent,/1 个点/);
  assert.equal(f.graph.hidden,true);
  assert.equal(f.download.disabled,false);
  f.visible(false);emit(state(1));f.paint();
  f.visible(true);emit(state(2,'paused'));f.paint();
  const before=f.stats.textContent;
  assert.match(before,/恒定 1 g · 2 个采样/);
  assert.equal(f.graph['data-flat'],'');
  f.select('imu:0');
  assert.equal(f.reading.textContent,'0 g');
  assert.match(f.stats.textContent,/2 个采样/);
  assert.equal(f.graph.hidden,false);
  assert.match(f.stats.textContent,/恒定 0 g/);
  f.select('imu:1');assert.equal(f.stats.textContent,before);
  emit({...state(3),imu:{...imu,accelG:[0,1.5,0]}});f.paint();
  assert.match(f.stats.textContent,/范围 1 – 1\.5 g · 3 个采样/);
  assert.equal(Object.hasOwn(f.graph,'data-flat'),false);
  f.select('imu:0');
  assert.equal(f.graph['data-flat'],'');
  assert.match(f.stats.textContent,/恒定 0 g · 3 个采样/);
});

test('restart between frames, controller changes, replaced runtimes and projects cannot share history',async t=>{
  const f=scopeFixture();t.after(f.dispose);
  const primary=f.guest('primary',state(1)),secondary=f.guest('secondary',state(6));
  const one=()=>assert.match(f.stats.textContent,/1 个点/);
  const two=()=>assert.match(f.stats.textContent,/2 个采样/);
  f.bind('A');await Promise.resolve();f.paint();
  primary(state(2,'paused'));f.paint();two();
  primary(state(undefined,'loading'));primary(state(3));f.paint();one();
  primary(state(4));f.paint();two();
  f.bind('A','secondary');await Promise.resolve();primary(state(5));f.paint();one();
  secondary(state(7));f.paint();two();
  f.bind('B','secondary');await Promise.resolve();f.paint();one();
  secondary(state(8));f.paint();two();
  f.guest('secondary',state(9));f.bind('B','secondary');await Promise.resolve();f.paint();one();
});
