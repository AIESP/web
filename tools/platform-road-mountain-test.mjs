import assert from 'node:assert/strict';
import test from 'node:test';
import {mountainRoute} from '../web/platform/v3/playground/road-mountain.js';
import {playgroundPreset} from '../web/platform/v3/playground/presets.js';
import {resolveGroundScenario} from '../web/platform/v3/playground/ground-scenarios.js';
import {sampleRoadAlignment} from '../web/platform/v3/playground/road-geometry.js';
import {createRoadMonitor} from '../web/platform/v3/playground/road-route.js';
import {roadRoute} from '../web/platform/v3/examples/stackoma-v6/road-run.js';
import {createStackomaV6PlantSpec} from '../web/platform/v3/examples/stackoma-v6/plant.js';

const ground=playgroundPreset('ground');
const road=id=>ground.roads.find(r=>r.id===id);
const hairpin=mountainRoute('hairpin'),grade=mountainRoute('grade-control');
const close=(a,b,tolerance=1e-6)=>assert.ok(Math.abs(a-b)<tolerance,a+' differs from '+b);
const rotation=angle=>[0,Math.sin(angle/2),0,Math.cos(angle/2)];
const bodies=createStackomaV6PlantSpec().bodies;
const chassisY=bodies.find(b=>b.id==='chassis').positionM[1];
const hubs=bodies.filter(b=>b.id.startsWith('wheel-'));

// Geometric monitor fixtures. Locate the four authored hubs in the measured
// chassis frame rather than treating the chassis path as a wheel path.
function wheelsAt([x,y,z],angle,scale){
  const s=Math.sin(angle),c=Math.cos(angle);
  return hubs.map(({id,positionM:[dx,dy,dz]})=>({id,positionM:[
    x+scale*(c*dx+s*dz),y+scale*(dy-chassisY),z+scale*(c*dz-s*dx)]}));
}

test('the mountain route surveys the original west climb, right-hand hairpin lane and east climb',()=>{
  const {gates,pathM,lengthM,riseM}=hairpin;
  const approach=road('mountain-climb'),arc=road('mountain-hairpin'),exit=road('mountain-middle');
  assert.deepEqual(pathM[0],resolveGroundScenario('hairpin',ground).spawn.positionM);
  assert.deepEqual(pathM[0],sampleRoadAlignment(approach,approach.lengthM-8,1.75).point);
  assert.deepEqual(pathM.at(-1),sampleRoadAlignment(exit,8,1.75).point);
  assert.deepEqual(gates.map(g=>g.id),['entry','apex','exit']);
  assert.equal(pathM.length,arc.pointsM.length+2);
  const apex=pathM[(pathM.length-1)/2];
  close(apex[0],-1163.25);close(apex[1],24);close(apex[2],-455);
  close(gates[0].stationM,8,.01);
  close(gates[2].stationM-gates[0].stationM,Math.PI*(arc.minimumRadiusM-1.75),.005);
  close(lengthM,151.86,.001);close(riseM,4.56,.001);
  assert.ok(pathM.slice(1).every((p,i)=>p[1]>pathM[i][1]));
  assert.throws(()=>mountainRoute('hairpin-turn'));
  assert.throws(()=>mountainRoute('mountain-hairpin-meeting'));
});

test('the uphill launch is on the original 3.53% section, beyond the wet pad',()=>{
  const {gates,pathM,lengthM,gradePct}=grade;
  assert.deepEqual(pathM[0],resolveGroundScenario('grade-control',ground).spawn.positionM);
  assert.deepEqual(gates.map(g=>g.id),['launch','climb','upper']);
  for(const [i,at] of [203,205,211.5,218,220].entries()){
    assert.deepEqual(pathM[i],sampleRoadAlignment(road('surface-loop'),at,1.625).point);
  }
  close(lengthM,16.982,.001);close(gradePct,3.531,.001);
  assert.ok(grade.park&&hairpin.park);
});

function pose(atM,{timeS=0,speedMps=0,phase='running',heightM=.25}={}){
  const [x,y,z]=grade.pathM[0];
  const positionM=[x,y+heightM,z-atM];
  return {positionM,timeS,speedMps,phase,rotation:rotation(0),stationM:atM,wheels:wheelsAt(positionM,0,grade.scale)};
}

function held(judge){
  judge.start(pose(0,{phase:'paused'}));
  for(let i=1;i<=12;i++)judge.start(pose(0,{timeS:i/10}));
}

test('a slope start needs an uninterrupted running hold, excluding pause and observation gaps',()=>{
  for(const params of [{phase:'paused'},{speedMps:.08},{timeS:3}]){
    const judge=grade.createJudge();
    held(judge);
    judge.start(pose(0,{timeS:1.3,...params}));
    assert.equal(judge.sample(pose(0)).failure,'no-hold');
    const end=pose(17,{heightM:.85});
    judge.sample(end);
    assert.equal(judge.finish(end).failure,'no-hold');
  }
  const judge=grade.createJudge();
  assert.equal(judge.start({timeS:0}).failure,'no-pose');
  judge.start(pose(0,{timeS:1}));
  assert.equal(judge.start(pose(0,{timeS:.9})).failure,'discontinuous');
});

test('measure rollback before drive and after a forward peak, even above the original start',()=>{
  const first=grade.createJudge();
  assert.equal(first.start(pose(-.251)).failure,'rollback');
  const judge=grade.createJudge();
  held(judge);
  judge.sample(pose(0));
  judge.sample(pose(-.04));
  judge.sample(pose(2));
  judge.sample(pose(9));
  const result=judge.sample(pose(8.749));
  assert.equal(result.failure,'rollback');
  assert.equal(result.metrics.launchRollbackM,.04);
  assert.equal(result.metrics.rollbackM,.251);
});

test('the rise is a measured change of loaded chassis height, never inferred from road endpoints',()=>{
  for(const rise of [0,.53999,.54,.60]){
    const judge=grade.createJudge();
    held(judge);
    judge.sample(pose(0,{heightM:.23}));
    const end=pose(17,{heightM:.23+rise});
    judge.sample(end);
    const result=judge.finish(end);
    assert.equal(result.failure,rise<grade.limits.minClimbM?'insufficient-climb':undefined);
    close(result.metrics.climbM,rise,.0001);
  }
});

test('the original 180 degree bend requires a measured right turn in addition to gaining height',()=>{
  for(const direction of [1,-1,0]){
    const judge=hairpin.createJudge();
    const p=hairpin.pathM[0];
    for(let i=0;i<=12;i++)judge.start({positionM:p,timeS:i/10,phase:'running',speedMps:.01,
      wheels:wheelsAt(p,Math.PI/2,hairpin.scale)});
    let point;
    for(let i=0;i<=12;i++){
      const angle=Math.PI/2-direction*Math.PI*i/12;
      const positionM=[p[0],p[1]+.25+hairpin.riseM*i/12,p[2]];
      point={positionM,stationM:hairpin.lengthM*i/12,rotation:rotation(angle),wheels:wheelsAt(positionM,angle,hairpin.scale)};
      judge.sample(point);
    }
    const result=judge.finish(point);
    assert.equal(result.failure,direction===1?undefined:'exit-heading');
    close(result.metrics.turnDeg,direction*180);
  }
});

test('a chassis within tolerance cannot earn a finish after a wheel centre leaves the lane',()=>{
  for(const [id,leftM,expectedMinM] of [['grade-control',.48,-.0748],['hairpin',.65,-.1332]]){
    const course=roadRoute(id);
    assert.equal(course.limits.minWheelCentreClearanceM,0);
    for(const offset of [0,-leftM]){
      const monitor=createRoadMonitor(course);
      const raw=(stationM,timeS)=>{
        const angle=course.tangent(stationM),[x,y,z]=course.at(stationM);
        const d=offset*Math.max(0,Math.min(1,stationM/4,(course.lengthM-stationM)/4));
        const positionM=[x+d*Math.cos(angle),y+course.scale*chassisY,z-d*Math.sin(angle)];
        return {positionM,rotation:rotation(angle),wheels:wheelsAt(positionM,angle,course.scale),
          phase:'running',timeS,speedMps:stationM>0?.5:0};
      };
      for(let i=0;i<=12;i++)monitor.start(raw(0,i/10));
      let last;
      for(let i=0;i<=Math.ceil(course.lengthM/.05);i++){
        last=raw(i*.05,1.2+i*.1);
        monitor.sample(last);
      }
      const result=monitor.finish(last);
      assert(result.maxErrorM<course.maxOffsetM);
      if(offset===0){
        assert.equal(result.failure,null);
        assert.equal(result.checkpoints,3);
        assert(result.crossed&&result.metrics.minWheelCentreClearanceM>0);
      }else{
        assert.equal(result.failure,'lane-departure');
        assert(!result.crossed);
        close(result.metrics.minWheelCentreClearanceM,expectedMinM,.0001);
      }
    }
  }
});

test('contact at either inner paint edge fails even at rest',()=>{
  for(const offsetM of [grade.leftM,grade.rightM]){
    const judge=grade.createJudge({...grade,project:()=>({offsetM})});
    const result=judge.start(pose(0,{phase:'paused'}));
    assert.equal(result.failure,'lane-departure');
    assert.equal(result.metrics.minWheelCentreClearanceM,0);
  }
});

test('all four measured hub positions are required at rest, during motion and at the stop',()=>{
  for(const stage of ['start','sample','braking','finish'])for(const lose of [
    p=>delete p.wheels,
    p=>p.wheels.pop(),
    p=>p.wheels[1]=p.wheels[0],
    p=>p.wheels[3].positionM[0]=NaN,
    p=>delete p.wheels[2].positionM[1],
  ]){
    const monitor=createRoadMonitor(roadRoute('grade-control'));
    held(monitor);
    const raw=pose(0,{timeS:1.3});
    if(stage==='braking'||stage==='finish')monitor.sample(raw);
    const bad=structuredClone(raw);
    lose(bad);
    assert.equal(monitor[stage](bad).failure,'no-pose',stage);
    assert.equal(monitor.finish(raw).failure,'no-pose');
  }
});
