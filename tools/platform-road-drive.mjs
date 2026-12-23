import {createStackomaV6PlantSpec} from '../web/platform/v3/examples/stackoma-v6/plant.js';
import {createProductPlant} from '../web/platform/v3/system/product-plant.js';
import {straightRoute} from '../web/platform/v3/playground/road-straight.js';
import {cornerRoute} from '../web/platform/v3/playground/road-corners.js';
import {mountainRoute} from '../web/platform/v3/playground/road-mountain.js';
import {prepareRoadRoute,createRoadMonitor,roadSteering} from '../web/platform/v3/playground/road-route.js';
const straightIds=['straight-lane','bridge-deck'];
const uphillIds=['grade-control','hairpin'],flatIds=['s-bend','double-lane-change',...straightIds];
const wheels=['rf','lf','lr','rr'];

// Mirror the actuator commands in examples/stackoma-v6/main/actuators.c.
// Device-sized PWM and Roller inputs only. No guest authorization, network
// timing or serial wheel-stop acknowledgement is inferred by this fixture.
function commands(yaw,uphill){
  const speed=[],steer=[];
  for(let i=0;i<4;i++){
    const delta=.101477*(yaw??0);
    const forward=140+(i===0||i===3?delta:-delta),left=i<2?delta:-delta;
    const angle=Math.atan2(left,forward);
    steer.push(yaw===null&&uphill?(i%2?1111:1889):1500+Math.round(angle*636.61977));
    speed.push(yaw===null?0:Math.round(Math.hypot(forward,left)*17.486)*Math.PI/3000);
  }
  const pulses=[1500,1500,1500,1500,...steer,1500,1500,1500,1500,1500,1500];
  const pwm=pulses.map((width,channel)=>({instanceId:'servo2',channel,frequencyHz:50,
    pulseWidthUs:Math.round(width*25/122)*122/25,enabled:false,signalEnabled:true,servoVoltageV:0}));
  const currentLimitA=yaw===null ? .2 : uphill ? .73 : .62;
  const drive=wheels.map((id,i)=>({instanceId:'wheel-'+id,enabled:yaw!==null,
    targetSpeedRadS:speed[i],currentLimitA,supplyVoltageV:12}));
  return {pwm,drive};
}
function read(s,scale){
  const {positionM,rotation,linearVelocityMps:v}=s.playground.worldVehicle;
  const tyres=s.bodies.filter(b=>b.id.startsWith('wheel-')).map(b=>({
    id:b.id,positionM:b.positionM.map(x=>x*scale),rotation:b.rotation
  }));
  return {timeS:s.simTimeS,positionM,rotation,speedMps:Math.hypot(v[0],v[2]),phase:'running',wheels:tyres};
}

// A stationary A/B test isolates the effect of steering. Both sets of
// rollers remain disabled. The same physical plant and preloading time
// are used for each independent placement.
async function compareParking(scenarioId,mode){
  const course=prepareRoadRoute(mountainRoute(scenarioId));
  const plant=await createProductPlant(createStackomaV6PlantSpec());
  const stepS=plant.stepSeconds,oneSecond=Math.round(1/stepS);
  try{
    const hold=commands(null,mode==='park');
    for(let i=0;i<oneSecond;i++)plant.step(i===0?hold:{});
    const initial=plant.setPlayground({id:'ground',scenarioId,vehicleScale:course.scale},{reposition:true});
    const station=snapshot=>course.project(snapshot.playground.worldVehicle.positionM).stationM;
    const start=station(initial);
    let peak=start,at=start,maxRollbackM=0,maxSpeedLastSecondMps=0,maxWheelSpeedLastSecondRadS=0;
    for(let i=0;i<oneSecond*2;i++){
      const snapshot=plant.step();
      if(snapshot.driveFeedback.length!==4||snapshot.driveFeedback.some(w=>w.powered))throw new Error('Expected four disabled rollers.');
      at=station(snapshot);peak=Math.max(peak,at);
      maxRollbackM=Math.max(maxRollbackM,peak-at);
      if(i>=oneSecond){
        maxSpeedLastSecondMps=Math.max(maxSpeedLastSecondMps,read(snapshot,course.scale).speedMps);
        maxWheelSpeedLastSecondRadS=Math.max(maxWheelSpeedLastSecondRadS,...snapshot.driveFeedback.map(w=>Math.abs(w.speedRadS)));
      }
    }
    return {scenarioId,source:'rigid-body-parking-fixture',guestFirmware:false,vehicleScale:course.scale,
      mode,stepS,samples:oneSecond*2,netTravelM:at-start,maxRollbackM,maxSpeedLastSecondMps,maxWheelSpeedLastSecondRadS};
  }finally{plant.dispose();}
}

// node tools/platform-road-drive.mjs [hairpin grade-control s-bend double-lane-change straight-lane bridge-deck]
// node tools/platform-road-drive.mjs --compare-parking [hairpin grade-control]
// Without arguments, run both climbs. The workbench separately tests the
// two guests, UART commands, watchdog, radio link and stop acknowledgement.
async function run(scenarioId){
  const uphill=uphillIds.includes(scenarioId);
  const course=prepareRoadRoute(uphill?mountainRoute(scenarioId):
    straightIds.includes(scenarioId)?straightRoute(scenarioId):cornerRoute(scenarioId));
  const monitor=createRoadMonitor(course);
  const plant=await createProductPlant(createStackomaV6PlantSpec());
  const periodS=.2,delayS=uphill ? .15 : .1,sampleS=uphill ? .05 : .1;
  const ticks=t=>Math.round(t/plant.stepSeconds);
  const queue=[],start=ticks(uphill?2:1.4);
  let firstCrossingS=null,stillSince=null,lastMotion=start;
  const wheelClearance=uphill?{}:undefined;
  function inspectHubs(snapshot,phase){
    const entry=wheelClearance[phase]??={samples:0,minimumM:{}};
    entry.samples++;
    for(const id of wheels){
      const body=snapshot.bodies.find(b=>b.id==='wheel-'+id);
      if(!body?.positionM.every(Number.isFinite))throw new Error('Missing hub position for '+id);
      const {offsetM}=course.project(body.positionM.map(v=>v*course.scale));
      const margin=Math.min(offsetM-course.leftM,course.rightM-offsetM);
      entry.minimumM[body.id]=Math.min(entry.minimumM[body.id]??Infinity,margin);
    }
  }
  const receipt=(snapshot,reason,measured)=>({
    scenarioId,source:'rigid-body-actuator-fixture',guestFirmware:false,
    engine:snapshot.engine,vehicleScale:course.scale,periodS,delayS,sampleS,
    firstCrossingS,reason,measured,stepS:plant.stepSeconds,wheelClearance,
    wheels:snapshot.driveFeedback.map(({instanceId,powered,speedRadS})=>({instanceId,powered,speedRadS})),
  });
  try{
    // On inclines preload the parking stance. On level courses let the
    // neutral axles settle after placement. Never reposition during a run.
    const stop=commands(null,uphill);
    if(uphill)for(let i=0;i<ticks(1);i++)plant.step(i===0?stop:{});
    const initial=plant.setPlayground({id:'ground',scenarioId,vehicleScale:course.scale},{reposition:true});
    monitor.start({...read(initial,course.scale),phase:'paused'});
    for(let i=1;i<=start+ticks(course.maxTimeS+5);i++){
      const next=queue[0]?.at===i?queue.shift().cmd:i===1&&!uphill?stop:{};
      const snapshot=plant.step(next);
      // Audit each measured wheel centre at every integration step. This
      // deliberately does not claim that its whole tyre envelope is clear.
      if(uphill)inspectHubs(snapshot,i<start+ticks(delayS)?'hold':
        firstCrossingS===null||i<start+ticks(firstCrossingS+delayS)?'climb':'brake');
      if(i%ticks(sampleS)!==0)continue;
      const pose=read(snapshot,course.scale);
      if(i<=start){
        const hold=monitor.start(pose);
        if(hold.failure)return receipt(snapshot,hold.failure,hold);
        if(i<start)continue;
      }
      const measured=monitor.sample(pose);
      if(measured.failure)return receipt(snapshot,measured.failure,measured);
      if(firstCrossingS===null&&measured.crossed){
        firstCrossingS=measured.elapsedS;
        monitor.braking(pose);
        queue.length=0;
        queue.push({at:i+ticks(delayS),cmd:stop});
      }
      if(firstCrossingS===null){
        if(measured.speedMps>.1)lastMotion=i;
        if(i-lastMotion>ticks(3))return receipt(snapshot,'stalled',measured);
        // The level fixture begins with straight ARC before its first
        // feedback update. CLIMB receives the measured yaw at launch.
        if(i===start&&!uphill)queue.push({at:i+1,cmd:commands(0,false)});
        if((i-start)%ticks(periodS)===0){
          queue.push({at:i+ticks(delayS),cmd:commands(roadSteering(measured,course),uphill)});
        }
      }else{
        const stopped=snapshot.driveFeedback.length===4&&snapshot.driveFeedback.every(w=>
          !w.powered&&Math.abs(w.speedRadS)<=Math.PI/30);
        if(stopped&&pose.speedMps<=.06)stillSince??=i;else stillSince=null;
        if(stillSince!==null&&i-stillSince>=ticks(.4)){
          const end=monitor.finish(pose);
          return receipt(snapshot,end.failure??(end.fromFinishM<=course.finishToleranceM?null:'finish-missed'),end);
        }
        if(measured.elapsedS-firstCrossingS>=4)return receipt(snapshot,'stop-unconfirmed',measured);
      }
    }
    return receipt(plant.snapshot(),'timeout',monitor.read());
  }finally{plant.dispose();}
}

const ids=process.argv.slice(2),compare=ids[0]==='--compare-parking';
if(compare)ids.shift();
for(const id of ids){
  if(!uphillIds.includes(id)&&(compare||!flatIds.includes(id)))throw new Error('Unsupported fixture scenario: '+id);
}
for(const id of ids.length?ids:uphillIds){
  if(compare){
    for(const mode of ['neutral','park'])console.log(JSON.stringify(await compareParking(id,mode)));
    continue;
  }
  const result=await run(id);
  console.log(JSON.stringify(result));
  if(result.reason)process.exitCode=1;
}
