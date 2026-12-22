import test from 'node:test';
import assert from 'node:assert/strict';
import {editionEntry} from '../web/platform/editions.js';
import {createViewHistory,readProLocation,viewFragment,viewUrl} from '../web/platform/v3/navigation.js';
import {WORKBENCH_SPACES,PANEL_TYPES} from '../web/platform/v3/panels.js';

const base='https://example.test/repository/platform/',pro=base+'?workbench=pro';
const initial={projectId:'one',space:'build',resource:'controller',panel:'device',also:['connections'],ai:'chat'};
const program={...initial,space:'program',resource:'project',panel:'code',file:'main/秒表 + #1.c',also:['build-output']};
const nextFrame=()=>new Promise(resolve=>setImmediate(resolve));

test('edition links keep the repository subpath and language, not playback, local identity or settings',()=>{
  assert.equal(editionEntry(base+'index.html?lang=en&workbench=3&demo=stackoma-lap#projectId=abc&settings=model','basic'),base+'?workbench=basic&lang=en');
  assert.equal(editionEntry(base+'?workbench=2&lang=zh-CN#scene=old&autostart=1&network=local','pro'),pro+'&lang=zh-CN');
  assert.equal(editionEntry(base+'?lang=xx','pro'),pro);
  assert.throws(()=>editionEntry(pro,'unknown'),TypeError);
});

test('Pro typed locations round-trip all workspace and panel IDs, including escaped local paths',()=>{
  for(const space of WORKBENCH_SPACES)for(const panel of PANEL_TYPES){
    const view={...initial,space,panel,also:panel==='device'?['sensors']:['device'],settings:'model',ai:'tasks',drawer:'ai',target:'board:2',mode:'3d'};
    const url=viewUrl(pro,view);
    assert.deepEqual(readProLocation(url).view,view);
    assert.equal(new URL(url).search,'?workbench=pro');
  }
  assert.deepEqual(readProLocation(viewUrl(pro,program)).view,program);
  const model={...initial,resource:'models',panel:'models',diagram:'mechanical',modelTab:'edit',modelId:'case-1',partId:'case:strap'};
  assert.deepEqual(readProLocation(viewUrl(pro,model)).view,model);
  assert.deepEqual(readProLocation(pro+'#space=simulate&resource=playground&panel=scene&also=course-trials').view,
    {space:'simulate',resource:'playground',panel:'scene',also:['course-trials']});
});

test('only known presentation fields survive and an ambiguous local identity fails closed',()=>{
  const dirty={...initial,credentials:'never',source:'never',prompt:'never',command:'never',projectName:'never'};
  assert.equal(viewFragment(dirty),viewFragment(initial));
  assert.deepEqual(readProLocation(pro+'#space=run&panel=unknown&resource=constructor&target=../&file=.env&settings=anything&command=run_start').view,{});
  assert.deepEqual(readProLocation(pro+'#space=build&panel=code&panel=tests&also=serial&also=bogus&also=serial&file=../source.c').view,{space:'build',also:['serial']});
  for(const fragment of ['projectId=','projectId=../outside','projectId=a&projectId=b','projectId=local&scene=old',
    'projectId=local&project=payload','projectId=local&network=x','projectId=local&recording=old','projectId=local&autostart=1']){
    assert.throws(()=>readProLocation(pro+'#'+fragment),{code:'INVALID_PROJECT_LINK'});
  }
});

test('legacy shares keep their entry URL, strict demos still launch and demo tab bookmarks only preview',()=>{
  for(const hash of ['#scene=xyz&recording=rec&autostart=1','#project=xyz','#recording=xyz']){
    assert.deepEqual(readProLocation(base+'?workbench=3'+hash),{view:{},demo:null,keepEntry:true});
  }
  for(const edition of ['3','pro']){
    const lap=base+'?workbench='+edition+'&lang=zh-CN&demo=stackoma-lap';
    const bend=lap.replace('stackoma-lap','stackoma-hairpin');
    const test=readProLocation(bend);
    assert.ok(test.keepEntry&&test.demo.runLap&&test.demo.scenarioId==='hairpin-turn'&&!test.demo.viewOnly);
    const viewOnly=readProLocation(bend+'#space=simulate&panel=scene');
    assert.ok(viewOnly.demo.viewOnly&&viewOnly.demo.id===test.demo.id&&!viewOnly.keepEntry);
    assert.equal(readProLocation(bend+'#space=simulate&panel=scene&command=run_start').demo,null);
    const {demo,keepEntry}=readProLocation(lap);
    assert.ok(keepEntry&&demo.runLap&&!demo.viewOnly);
    const preview=readProLocation(lap+'#space=simulate&panel=scene');
    assert.ok(preview.demo.viewOnly&&preview.demo.id===demo.id&&!preview.keepEntry);
    for(const hash of ['#scene=x','#project=x','#autostart=1','#space=build&command=run_start']){
      assert.equal(readProLocation(lap+hash).demo,null);
    }
    assert.throws(()=>readProLocation(lap+'#projectId=local'),{code:'INVALID_PROJECT_LINK'});
  }
});

function rig(href=pro){
  const records=[{href}],listeners=new Map(),frames=new Map(),errors=[],restored=[];
  let view=initial,index=0,tick=0;
  const history={
    get state(){return records[index].state;},
    replaceState(state,_,href){records[index]={state,href};},
    pushState(state,_,href){records.splice(++index,Infinity,{state,href});},
  };
  const win={history,get location(){return records[index];},
    requestAnimationFrame(fn){frames.set(++tick,fn);return tick;},cancelAnimationFrame(n){frames.delete(n);},
    addEventListener(name,fn){listeners.set(name,fn);},removeEventListener(name,fn){if(fn===listeners.get(name))listeners.delete(name);}};
  const rig={records,restored,listeners,errors,win,
    paint(){const actions=[...frames.values()];frames.clear();for(const fn of actions)fn();},
    select(value,options){view=value;nav.changed(options);},
    go(to){index=to;listeners.get('popstate')({state:history.state});},
  };
  const nav=createViewHistory({win,snapshot:()=>view,onError:error=>errors.push(error),restore:async value=>{
    restored.push(value);await rig.intercept?.(value);
    view=value;nav.changed();
  }});
  return Object.assign(rig,{nav});
}

test('history coalesces UI updates, ignores passive updates and focus changes, and supports Back/Forward',async()=>{
  const r=rig();await r.nav.start();
  assert.equal(r.records.length,1);
  assert.equal(r.win.location.href,viewUrl(pro,initial));
  r.nav.changed();r.paint();assert.equal(r.records.length,1);
  r.select({...initial,panel:'connections',also:['device']});r.paint();
  assert.equal(r.records.length,1);
  r.select({...program,panel:'device'});r.select(program);r.paint();
  assert.equal(r.records.length,2);
  r.go(0);await nextFrame();r.paint();
  assert.equal(r.restored.at(-1).panel,'connections');
  r.go(1);await nextFrame();r.paint();
  assert.deepEqual(r.restored.at(-1),program);
  assert.equal(r.records.length,2);
  r.select({...program,also:[]},{replace:true});r.paint();assert.equal(r.records.length,2);
  r.nav.dispose();assert.equal(r.listeners.size,0);
  assert.deepEqual(r.errors,[]);
});

test('a project switch emits one settled location and rapid history cancels intermediate restores',async()=>{
  const r=rig();await r.nav.start();
  const resume=r.nav.hold();
  r.select({projectId:'two'});r.paint();assert.equal(r.records.length,1);
  r.select({...program,projectId:'two'});resume();r.paint();
  r.select({...initial,projectId:'three'});r.paint();assert.equal(r.records.length,3);
  let finish;const gate=new Promise(resolve=>{finish=resolve;});
  r.intercept=()=>gate;
  r.go(1);r.go(0);r.go(2);finish();await nextFrame();r.paint();
  assert.deepEqual(r.restored.map(view=>view.projectId),['two','three']);
  assert.equal(r.win.location.href,viewUrl(pro,{...initial,projectId:'three'}));
  assert.equal(r.records.length,3);
  assert.equal(r.errors.length,0);
});

test('failed history reads revert to the actual editor and never report the failed target as active',async()=>{
  const r=rig();await r.nav.start();const active={...program,projectId:'two'};
  r.select(active);r.paint();
  r.intercept=()=>{throw Error('missing project');};
  r.go(0);await nextFrame();r.paint();
  assert.equal(r.win.location.href,viewUrl(pro,active));
  assert.equal(r.errors.length,1);
});

test('Back to the initial portable share restores the same local instance and the original URL',async()=>{
  const original=pro+'#project=opaque';
  const r=rig(original);await r.nav.start();
  assert.equal(r.win.location.href,original);
  r.select(program);r.paint();
  assert.equal(r.win.location.href,viewUrl(pro,program));
  r.go(0);await nextFrame();
  assert.deepEqual(r.restored,[initial]);
  assert.equal(r.win.location.href,original);
});
