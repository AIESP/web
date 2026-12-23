import {projectError} from '../project.js';

// Trial distances and velocities are in device metres. The rendered course
// uses a uniform enlargement, so its scale is recorded separately.
export const TRIAL_METRICS=Object.freeze({
  horizontalDisplacementM:['水平位移','Horizontal displacement','m'],
  forwardDisplacementM:['沿初始朝向的位移','Along initial heading','m'],
  horizontalDistanceM:['水平路程','Horizontal path','m'],
  distanceM:['三维路程','3D path','m'],
  displacementM:['三维位移','3D displacement','m'],
  speedMps:['结束速度','End speed','m/s'],
  peakSpeedMps:['峰值速度','Peak speed','m/s'],
  verticalM:['高度变化','Height change','m'],
  peakTiltDeg:['最大倾斜角','Peak tilt','°'],
  minVoltageV:['最低电池电压','Minimum battery voltage','V'],
  elapsedS:['仿真用时','Simulation duration','s'],
});

const vector=(values,n)=>Array.isArray(values)&&values.length===n&&values.every(Number.isFinite);
const fail=(code,message)=>{throw projectError(code,message);};
const magnitude=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const horizontal=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const finiteOrNull=value=>Number.isFinite(value)?value:null;
// Keep a complete set of road tests available for independent inspection,
// plus room for single-case retries. Each run still caps its stored points.
export const TRIAL_HISTORY_LIMIT=12;
const MAX_POINTS=2048;

export function trialSample({timeS,body,voltageV}) {
  if(!Number.isFinite(timeS)||timeS<0||!vector(body?.positionM,3))return null;
  const speedMps=vector(body.linearVelocityMps,3)?Math.hypot(...body.linearVelocityMps):null;
  const q=body.rotation,norm=vector(q,4)?Math.hypot(...q):0;
  const tiltDeg=norm>0?Math.acos(Math.max(-1,1-2*(q[0]**2+q[2]**2)/norm**2))*180/Math.PI:null;
  // In the Y-up workbench the vehicle's forward axis is its local -Z.
  // Project onto the initial horizontal heading, preserving reverse motion.
  let headingXZ=null;
  if(norm>0){
    const [x,y,z,w]=q.map(v=>v/norm);
    const fx=-2*(x*z+w*y),fz=2*(x*x+y*y)-1,length=Math.hypot(fx,fz);
    if(length>1e-6)headingXZ=[fx/length,fz/length];
  }
  return {timeS,positionM:[...body.positionM],headingXZ,speedMps:finiteOrNull(speedMps),tiltDeg:finiteOrNull(tiltDeg),
    voltageV:finiteOrNull(voltageV)};
}

export function validateTrialRule({metric='distanceM',min,max,durationS}={}) {
  if(durationS!==undefined&&(!Number.isFinite(durationS)||durationS<.05||durationS>86400)){
    fail('INVALID_TRIAL_DURATION','Use a duration from 0.05 to 86400 simulation seconds.');
  }
  if(!Object.hasOwn(TRIAL_METRICS,metric)||
    [min,max].some(value=>value!==undefined&&!Number.isFinite(value))||min>max){
    fail('INVALID_TRIAL_RANGE','Choose a metric and finite inclusive bounds, with the lower bound first.');
  }
  return {metric,unit:TRIAL_METRICS[metric][2],...(min!==undefined?{min}:{}),...(max!==undefined?{max}:{}),...(durationS!==undefined?{durationS}:{})};
}

function point(run,sample){
  const metrics=run.metrics;
  metrics.elapsedS=sample.timeS-run.start.timeS;
  metrics.distanceM+=magnitude(sample.positionM,run.last.positionM);
  metrics.displacementM=magnitude(sample.positionM,run.start.positionM);
  metrics.horizontalDistanceM+=horizontal(sample.positionM,run.last.positionM);
  metrics.horizontalDisplacementM=horizontal(sample.positionM,run.start.positionM);
  const heading=run.start.headingXZ;
  metrics.forwardDisplacementM=heading?heading[0]*(sample.positionM[0]-run.start.positionM[0])
    +heading[1]*(sample.positionM[2]-run.start.positionM[2]):null;
  metrics.verticalM=sample.positionM[1]-run.start.positionM[1];
  metrics.speedMps=sample.speedMps;
  for(const [key,input,fn] of [['peakSpeedMps','speedMps',Math.max],['peakTiltDeg','tiltDeg',Math.max],['minVoltageV','voltageV',Math.min]]){
    const value=sample[input];
    // A missing readback cannot satisfy an extremum over the entire interval.
    if(value===null||metrics[key]===null)metrics[key]=null;
    else metrics[key]=fn(metrics[key]??value,value);
  }
  run.last=sample;
  run.samples++;
  const value=metrics[run.rule.metric];
  const row={...sample,...metrics,value};
  if((run.samples-1)%run.stride===0)run.points.push(row);
  run.endPoint=row;
  if(run.points.length>=MAX_POINTS){
    run.points=run.points.filter((_,index)=>index%2===0);
    run.stride*=2;
  }
}

function summary(run){
  if(!run)return null;
  const {points,endPoint,...rest}=run;
  return structuredClone({...rest,value:run.metrics[run.rule.metric],stored:points.length+Number(points.at(-1)!==endPoint)});
}

function pointsOf(run){
  return run.points.at(-1)===run.endPoint?run.points:[...run.points,run.endPoint];
}

// Never persist serial buffers, network settings, files or arbitrary guest data.
export function trialControllerEvidence(id,state){
  return {id,productId:state.scene?.productId,status:state.status,
    firmware:(state.firmware?.artifacts??[]).map(({sha256,bytes,kind})=>({sha256,bytes,kind}))};
}

export function createCourseTrials(){
  let current=null,latest=null,history=[],sequence=0;
  function finish(reason=null){
    if(!current)fail('NO_ACTIVE_TRIAL','Start a trial first.');
    const run=current;
    current=null;
    const {metric,min,max,durationS}=run.rule,value=run.metrics[metric];
    // Ending a timed trial early must never give a passing grade.
    if(!reason&&durationS!==undefined&&run.metrics.elapsedS+1e-9<durationS)reason='early-finish';
    run.outcome=reason?'interrupted':run.samples<2||run.metrics.elapsedS<=0||!Number.isFinite(value)?'insufficient'
      :min===undefined&&max===undefined?'recorded'
      :value<(min??-Infinity)||value>(max??Infinity)?'failed':'passed';
    if(reason)run.reason=reason;
    history.unshift(run);history.length=Math.min(history.length,TRIAL_HISTORY_LIMIT);
    return summary(run);
  }
  function invalidate(reason){
    if(current)finish(reason);
    latest=null;
  }
  return {
    get recording(){return !!current;},
    get recordingId(){return current?.id??null;},
    get guided(){return current?.context.measurement==='guided-lap';},
    get ready(){return !!latest;},
    sample(){return latest?structuredClone(latest):null;},
    clear(){current=latest=null;history=[];sequence=0;},
    invalidate,
    // A vehicle can report a pose before a companion MCU has loaded
    // its image. Keep the first boot in the trial; refuse a hot swap.
    observeCompanion(id,state){
      if(!current)return;
      const controller=current.context.controllers?.find(item=>item.id===id);
      // Secondary controller events contain only productId and artifact
      // digests. A primary event carries a full runtime snapshot instead.
      const compact=Array.isArray(state?.firmware);
      const loaded=['ready','running','paused'].includes(state?.status);
      const artifacts=compact?state.firmware:state?.firmware?.artifacts??[];
      if(!controller||(compact&&state.id!==id)||(!loaded&&!['configured','loading','idle'].includes(state?.status))||
        !Array.isArray(artifacts)||(loaded&&!artifacts.length)||artifacts.some(item=>
          typeof item?.kind!=='string'||!item.kind||typeof item.sha256!=='string'||!item.sha256)){
        finish('runtime');return;
      }
      const next=compact?{id,productId:state.productId,status:state.status,
        firmware:state.firmware.map(({kind,sha256})=>({kind,sha256}))}:trialControllerEvidence(id,state);
      if(!next.productId||next.productId!==controller.productId){
        finish('runtime');return;
      }
      if(!controller.firmware.length&&['configured','loading','idle'].includes(controller.status)){
        if(loaded){
          controller.initialStatus=controller.status;
          controller.status=next.status;
          controller.firmware=next.firmware;
        }
        return;
      }
      if(!loaded||controller.firmware.length!==next.firmware.length||controller.firmware.some((item,index)=>{
        const artifact=next.firmware[index];
        return item.kind!==artifact.kind||item.sha256!==artifact.sha256||
          (!compact&&item.bytes!==undefined&&item.bytes!==artifact.bytes);
      }))finish('runtime');
    },
    ingest(sample){
      if(!sample){invalidate('no-sample');return;}
      if(latest&&sample.timeS<latest.timeS)invalidate('clock-reset');
      latest=sample;
      if(!current||sample.timeS<=current.last.timeS)return;
      point(current,sample);
      if(current.rule.durationS!==undefined&&current.metrics.elapsedS+1e-9>=current.rule.durationS)finish();
    },
    start(rule,context){
      if(current)fail('TRIAL_IN_PROGRESS','Finish the active trial before starting another.');
      if(!latest)fail('TRIAL_NOT_READY','A live vehicle pose is required.');
      const normalized=validateTrialRule({metric:context?.conditions?.id==='ground'?'horizontalDisplacementM':'distanceM',...rule});
      const options=structuredClone(context);
      current={id:++sequence,context:options,rule:normalized,outcome:'recording',
        samples:0,metrics:{elapsedS:0,distanceM:0,horizontalDistanceM:0},start:latest,last:latest,points:[],stride:1};
      point(current,latest);
      return summary(current);
    },
    finish(){return finish();},
    finishLap(id,assessment){
      if(!current||current.id!==id||current.context.measurement!=='guided-lap')
        fail('TRIAL_CHANGED','The guided recording is no longer active.');
      current.assessment=structuredClone(assessment);
      finish();
      const run=history[0];
      if(run.outcome==='recorded'){
        run.outcome=assessment.stage==='interrupted'?'interrupted':assessment.passed?'passed':'failed';
      }
      return summary(run);
    },
    status(){return {ready:!!latest,latest:structuredClone(latest),current:summary(current),history:history.map(summary)};},
    read(id,{offset=0,limit=100}={}){
      const run=id===undefined?current??history[0]:current?.id===id?current:history.find(entry=>entry.id===id);
      if(!run)fail('UNKNOWN_TRIAL','This trial is not available in the current project session.');
      return {...summary(run),offset,points:structuredClone(pointsOf(run).slice(offset,offset+limit))};
    },
    export(id){
      return {schemaVersion:1,frame:'device-m-y-up',time:'simulated-seconds',...this.read(id,{limit:MAX_POINTS+1})};
    },
  };
}

export function trialCsv(report){
  const columns=['timeS','elapsedS','xM','yM','zM','horizontalDistanceM','horizontalDisplacementM','forwardDisplacementM','distanceM','displacementM','verticalM','speedMps','peakSpeedMps','tiltDeg','peakTiltDeg','voltageV','minVoltageV','vehicleScale'];
  return [columns.join(','),...report.points.map(sample=>{
    const [xM,yM,zM]=sample.positionM,row={...sample,xM,yM,zM,vehicleScale:report.context.vehicleScale};
    return columns.map(key=>finiteOrNull(row[key])??'').join(',');
  })].join('\r\n')+'\r\n';
}
