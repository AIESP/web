import {createStackomaV6PlantSpec} from '../web/platform/v3/examples/stackoma-v6/plant.js';
import {createProductPlant} from '../web/platform/v3/system/product-plant.js';
import {mountainRoute} from '../web/platform/v3/playground/road-mountain.js';
import {prepareRoadRoute,createRoadMonitor,roadSteering} from '../web/platform/v3/playground/road-route.js';
const wheels=['rf','lf','lr','rr'];

// Mirror the actuator commands in examples/stackoma-v6/main/actuators.c.
// Device-sized PWM and Roller inputs only. No guest authorization, network
// timing or serial wheel-stop acknowledgement is inferred by this fixture.
function commands(yaw=null){
  const speed=[],steer=[];
  for(let i=0;i<4;i++){
    const delta=.101477*yaw;
    const forward=140+(i===0||i===3?delta:-delta),left=i<2?delta:-delta;
    const angle=Math.atan2(left,forward);
    steer.push(yaw===null?(i%2?1111:1889):1500+Math.round(angle*636.61977));
    speed.push(yaw===null?0:Math.round(Math.hypot(forward,left)*17.486)*Math.PI/3000);
  }
  const pulses=[1500,1500,1500,1500,...steer,1500,1500,1500,1500,1500,1500];
  const pwm=pulses.map((width,channel)=>({instanceId:'servo2',channel,frequencyHz:50,
    pulseWidthUs:Math.round(width*25/122)*122/25,enabled:false,signalEnabled:true,servoVoltageV:0}));
  const drive=wheels.map((id,i)=>({instanceId:'wheel-'+id,enabled:yaw!==null,
    targetSpeedRadS:speed[i],currentLimitA:yaw===null?.2:.73,supplyVoltageV:12}));
  return {pwm,drive};
}
function read(s,scale){
  const {positionM,rotation,linearVelocityMps:v}=s.playground.worldVehicle;
  const tyres=s.bodies.filter(b=>b.id.startsWith('wheel-')).map(b=>({
    id:b.id,positionM:b.positionM.map(x=>x*scale),rotation:b.rotation
  }));
  return {timeS:s.simTimeS,positionM,rotation,speedMps:Math.hypot(v[0],v[2]),phase:'running',wheels:tyres};
}

// Run with node tools/platform-road-mountain-drive.mjs [hairpin|grade-control].
// PARK and CLIMB are represented by direct actuator input. The integrated
// workbench must separately verify both guest binaries and the radio link.
async function run(scenarioId){
  const course=prepareRoadRoute(mountainRoute(scenarioId)),monitor=createRoadMonitor(course);
  const plant=await createProductPlant(createStackomaV6PlantSpec());
  const periodS=.2,delayS=.15,sampleS=.05;
  const ticks=t=>Math.round(t/plant.stepSeconds);
  const queue=[],start=ticks(2);
  let firstCrossingS=null,stillSince=null,lastMotion=start;
  const receipt=(snapshot,reason,measured)=>({
    scenarioId,source:'rigid-body-actuator-fixture',guestFirmware:false,
    engine:snapshot.engine,vehicleScale:course.scale,periodS,delayS,sampleS,
    firstCrossingS,reason,measured,
    wheels:snapshot.driveFeedback.map(({instanceId,powered,speedRadS})=>({instanceId,powered,speedRadS})),
  });
  try{
    // Preload the parking stance before a single placement. After that
    // placement all position and heading samples come from the plant.
    const park=commands();
    for(let i=0;i<ticks(1);i++)plant.step(i===0?park:{});
    const initial=plant.setPlayground({id:'ground',scenarioId,vehicleScale:course.scale},{reposition:true});
    monitor.start({...read(initial,course.scale),phase:'paused'});
    for(let i=1;i<=start+ticks(course.maxTimeS+5);i++){
      const next=queue[0]?.at===i?queue.shift().cmd:{};
      const snapshot=plant.step(next);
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
        queue.push({at:i+ticks(delayS),cmd:park});
      }
      if(firstCrossingS===null){
        if(measured.speedMps>.1)lastMotion=i;
        if(i-lastMotion>ticks(3))return receipt(snapshot,'stalled',measured);
        if((i-start)%ticks(periodS)===0)queue.push({at:i+ticks(delayS),cmd:commands(roadSteering(measured,course))});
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

const ids=process.argv.slice(2);
for(const id of ids.length?ids:['grade-control','hairpin']){
  const result=await run(id);
  console.log(JSON.stringify(result));
  if(result.reason)process.exitCode=1;
}
