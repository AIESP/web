import {projectError} from '../../project.js';
import {hairpinCourse,createHairpinMonitor,hairpinSteering} from '../../playground/hairpin-course.js';
import {circleCourse,createLapMonitor,circleSteering} from '../../playground/circle-course.js';
import {createRoadMonitor,roadSteering,maxSteeringAngleDeg} from '../../playground/road-route.js';
import {roadScenarioIds,roadSeries,roadRoute,roadPlan,roadCriteria,seriesResult} from './road-run.js';
import {hasStackomaV6Assembly} from './products.js';

export function isStackomaDrive(project){
  return hasStackomaV6Assembly(project) && project.scene?.productId==='m5stack-k151' &&
    project.controllers?.targets.some(target=>target.id==='chassis'&&target.scene?.productId==='m5stack-k010-v11') &&
    project.controllers.links.some(link=>link.id==='control-radio'&&link.kind==='esp-now-logical');
}

// Old saved examples keep their own binaries and contact geometry. Detect
// that combination without assuming all copies use the example project ID.
export function legacyStackomaLap(value,scenarioId){
  // The prior ARC-only release remains valid on level roads. Check the
  // imported images, never infer PARK capability from editable source text.
  if(['road-series','hairpin','grade-control'].includes(scenarioId)){
    const build=value.controllers?.firmwareScopes?.find(scope=>scope.id==='chassis')?.build;
    const matches=(image,fingerprint)=>image?.selection?.type==='import'&&image.imported?.fingerprint===fingerprint;
    if(matches(value.build,'07fa11b93c53fc1bfe453e2f6c82ab0ddd672b14344deaf1aa32962438c97cb7')||
        matches(build,'07482bba8e7a893acf104e6a3ea767e6f0d6f961e76b4e4fd2a1d7f0ee6c557d'))return true;
  }
  const chassis=value.controllers?.targets?.find(t=>t.id==='chassis');
  const file=value.files?.['firmware/primary/main/head.c'];
  return value.build?.selection?.type==='import'&&typeof file==='string'&&file.includes('STACKOMA HEAD MANUAL FORWARD')&&
    !file.includes('STACKOMA HEAD GUIDED ARC')&&
    !!chassis?.system?.plant?.bodies?.some(b=>b.id==='wheel-rf'&&b.collision?.heightM===.05334);
}

const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const loaded=state=>['ready','paused','running'].includes(state);
const stopLine=command=>'STACKOMA HEAD '+command+' confirmed by wheel feedback';

function legacyStep(venueId,course){
  if(course===roadSeries||course.park)return 'Uphill tests require both bundled firmwares with PARK and CLIMB support. '+
    'Keep the saved project. Open a separate Stackoma V6 via 项目 > 新建项目 (Project > New). Never switch automatically.';
  const guided=course===hairpinCourse?'平地发卡弯 → 跑单项 (Flat hairpin → Run test)':
    course===circleCourse?'定圆 → 跑单项 (Circle → Run test)':'选择该路段 → 跑单项 (Select this road → Run test)';
  const action=venueId&&venueId!=='ground'?'项目 > 新建项目 > Stackoma V6 (Project > New > Stackoma V6)':
    '仿真 > 场景 (Simulate > Scene) > 用新版示例新建项目 (New example project)';
  return 'The saved example lacks the guided steering command. Recompiling that version will not add it. '+
    'Keep the original. Choose '+action+
    ', then '+guided+' in the separate project. Both binaries are prebuilt. No compilation or build host is needed. Never switch projects automatically.';
}
const issue=reason=>Object.assign(new Error(reason),{reason});
const round=n=>Number.isFinite(n)?Number(n.toFixed(4)):null;
const linkReady=group=>group.logicalLinks.some(link=>link.id==='control-radio'&&link.enabled);
function selectCourse(id=circleCourse.id){
  if(id===roadSeries.id)return roadSeries;
  if(roadScenarioIds.includes(id))return roadRoute(id);
  if(id===circleCourse.id)return circleCourse;
  if(id===hairpinCourse.id)return hairpinCourse;
  throw projectError('INVALID_GROUND_SCENARIO','Unknown guided route.');
}
const matchesCourse=(s,course)=>s.id==='ground'&&s.scenarioId===course.id&&s.scale===course.scale&&
  s.controllerId==='chassis'&&s.bodyId==='chassis'&&s.ready;

function resultFor(stage,measured={},info={},course=circleCourse){
  const m=measured;
  return {stage,passed:stage==='passed',active:!['idle','passed','failed','interrupted'].includes(stage),
    scenarioId:course.id,vehicleScale:course.scale,guidance:'simulator-pose-to-firmware',radiusM:course.radiusM,
    progress:round(m.progress??0),checkpoints:Math.min(m.checkpoints??0,course.gates?.length??3),crossed:m.crossed===true,
    totalSimTimeS:round(m.elapsedS),totalCourseDistanceM:round(m.distanceM),nativeTotalDistanceM:round(m.distanceM/course.scale),
    maxErrorM:round(m.maxErrorM),fromStartM:round(m.fromStartM),speedMps:round(m.speedMps),
    ...(course===hairpinCourse||course.pathM?{stationM:round(m.stationM),routeLengthM:round(course.lengthM),fromFinishM:round(m.fromFinishM),
      headingErrorDeg:Number.isFinite(m.headingError)?round(m.headingError*180/Math.PI):null,
      gates:(m.gates??[]).map(g=>({id:g.id,...(course.pathM?{stationM:round(g.stationM)}:{}),elapsedS:round(g.elapsedS),offsetM:round(g.offsetM),speedMps:round(g.speedMps)})),
      maxAllowedErrorM:course.maxOffsetM,headingToleranceDeg:course.headingToleranceDeg}:{}),
    ...(course.pathM?{...roadCriteria(course),
      metrics:Object.fromEntries(Object.entries(m.metrics??{}).map(([k,v])=>[k,typeof v==='number'?round(v):v]))}:{}),
    samples:m.samples??0,wheelStopConfirmed:false,stopped:false,reason:null,...info};
}

// The only drive channel is the head firmware's UART. Start placement happens
// once, with the guests paused. All subsequent positions come from the plant.
export function createStackomaLap({project,runtimes,playground,manualBusy=()=>false,onUpdate=()=>{}}){
  let current=null,last=resultFor('idle'),monitor=null,disposed=false;
  let projectId=project.getContext().projectId;
  function update(next){
    last=next;
    if(!disposed)onUpdate(structuredClone(last));
  }
  function reset(){
    const id=project.getContext().projectId;
    if(id===projectId)return;
    projectId=id;
    current?.cancel.abort();
    monitor=null;
    update(resultFor('idle'));
  }
  function status(scenarioId){
    reset();
    const course=selectCourse(scenarioId??last.scenarioId);
    const value=project.get();
    const available=isStackomaDrive(value)&&value.controllers.targets.length===2;
    const venue=playground().vehicleSample();
    const block=!available?'unsupported':current?'in-progress':legacyStackomaLap(value,course.id)?'old-firmware':
      manualBusy()?'manual-drive':venue.recording?'recording':venue.id&&venue.id!=='ground'?'other-venue':
      runtimes.logicalLinks&&!linkReady({logicalLinks:runtimes.logicalLinks()})?'link-down':null;
    const currentCourse=venue.id?{playgroundId:venue.id,scenarioId:venue.scenarioId??null,vehicleScale:venue.scale}:null;
    const readiness={available:available&&block!=='old-firmware',canStart:!block,block,currentCourse};
    if(block==='old-firmware')readiness.nextStep=legacyStep(last.reason==='old-firmware'?null:venue.id,course);
    if(block==='unsupported')readiness.nextStep='Requires the Stackoma V6 assembly, exactly two controllers (StackChan + Core2) and their control link. Keep the current project. A separate example is available in 项目 > 新建项目 (Project > New).';
    if(!current&&last.scenarioId===roadSeries.id){
      const result=last.results.find(r=>r.scenarioId===course.id);
      if(result)return {...structuredClone(result),...readiness};
    }
    if(last.stage==='idle'||!current&&course.id!==last.scenarioId){
      return {...readiness,stage:'idle',active:false,passed:false,lastResult:null,
        plannedOnStart:{playgroundId:'ground',scenarioId:course.id,vehicleScale:course.scale,
          selectCourseAutomatically:true,guidance:'simulator-pose-to-firmware',radiusM:course.radiusM,
          ...(course===hairpinCourse?{lengthM:round(course.lengthM),maxErrorM:course.maxOffsetM,finishToleranceM:course.finishToleranceM,
            headingToleranceDeg:course.headingToleranceDeg,maxTimeS:course.maxTimeS,turnDeg:180,direction:'right'}:{}),
          ...(course.pathM||course===roadSeries?roadPlan(course):{checkpoints:3}),stopAfterFinish:true}};
    }
    return {...structuredClone(last),...readiness};
  }
  function stop(runRequestId){
    if(!current)return {requested:false,reason:'no-active-lap',stopped:false};
    if(runRequestId!==undefined&&runRequestId!==current.requestId)return {requested:false,reason:'different-lap',stopped:false};
    current.cancel.abort();
    const job=current;
    return Promise.resolve().then(()=>job.done).then(receipt=>({...receipt,requested:true}));
  }
  function run(operations){
    reset();
    if(current)throw projectError('LAP_IN_PROGRESS','A lap is already running. Check playground_lap_status or stop it.');
    const job=current={id:projectId,course:selectCourse(operations.scenarioId),requestId:operations.requestId,cancel:new AbortController()};
    job.done=execute(job,operations).finally(()=>{
      job.cancel.abort();
      if(current===job)current=null;
    });
    return job.done;
  }
  async function execute(job,ops){
    if(job.course!==roadSeries)return drive(job,ops,job.course);
    const results=job.results=[];
    const show=result=>{
      if(!disposed&&project.getContext().projectId===job.id)update(result);
      return result;
    };
    for(const id of roadScenarioIds){
      const result=await drive(job,ops,roadRoute(id));
      results.push(result);
      if(!result.passed||results.length===roadScenarioIds.length)return show(seriesResult(results,result));
      show(seriesResult(results,result,'switching'));
      // Leave an interruptible boundary while both firmwares are paused.
      // A failed or unconfirmed stop can never advance to another start.
      await wait(1000);
      if(job.cancel.signal.aborted||ops.signal.aborted)return show(seriesResult(results,result,'interrupted','cancelled'));
      try{ops.check();}
      catch{return show(seriesResult(results,result,'interrupted','course-changed'));}
    }
  }
  async function drive(job,ops,course){
    const {signal}=job.cancel;
    const linkedAbort=()=>job.cancel.abort();
    ops.signal.addEventListener('abort',linkedAbort,{once:true});
    const courseView=playground(),sample=courseView.vehicleSample;
    const check=()=>{
      if(disposed||signal.aborted||ops.signal.aborted)throw issue('cancelled');
      ops.check();
    };
    const sameProject=()=>!disposed&&project.getContext().projectId===job.id;
    const hairpin=course===hairpinCourse,road=!!course.pathM;
    const onCourse=s=>matchesCourse(s,course);
    const steer=road?trace=>roadSteering(trace,course):hairpin?hairpinSteering:circleSteering;
    const lap=monitor=road?createRoadMonitor(course):hairpin?createHairpinMonitor():createLapMonitor();
    const stopCommand=course.park?'PARK':'STOP';
    function publish(stage,info={}){
      const result=resultFor(stage,lap.read(),info,course);
      if(sameProject()&&(!job.results||result.active))update(job.results?seriesResult(job.results,result):result);
      return result;
    }
    const until=async (predicate,ms,reason)=>{
      const end=performance.now()+ms;
      for(;;){
        check();
        if(predicate())return;
        if(performance.now()>end)throw issue(reason);
        await wait(60);
      }
    };
    let head,chassis,armed=false,wheelStopConfirmed=false,stopped=false,reason=null,off,offPose;
    let stillSince=null,releasePark=false,releaseConfirmed=false,startWheelAngleDeg=null;
    let firstGroup,lastGroup,interruptMessage,lastSteerS,lastPoseAt,maxSteerGapS=0,maxPoseGapMs=0;
    const diagnostics=()=>{
      const clock=(group,id)=>group?.targets.find(t=>t.id===id)?.time;
      const dropped=(group,id)=>group?.logicalLinks.find(l=>l.id==='control-radio')?.directions?.find(d=>d.from===id)?.dropped;
      const controllers=['primary','chassis'].map(id=>({
        id,startTimeS:round(clock(firstGroup,id)),endTimeS:round(clock(lastGroup,id)),
        dropped:round(dropped(lastGroup,id)-dropped(firstGroup,id)),
      }));
      return {controllers,maxSteerGapS:round(maxSteerGapS),maxPoseGapMs:round(maxPoseGapMs),interruptMessage:interruptMessage??null};
    };
    let driveEpoch,driveFaultReason=null,fault=null,finish=null,trialId=null,simulationPaused=false,startedHere=false;
    const send=command=>head.input({type:'serial',port:'uart0',data:'STACKOMA '+command+'\n'});
    const serial=(target,serialIncludes,fromNow=false,timeoutMs=25_000,abort=signal)=>
      target.waitFor({port:'uart0',serialIncludes,fromNow,timeoutMs,signal:abort});
    const sameRuntime=()=>sameProject()&&driveEpoch===project.getContext().epoch&&
      head===runtimes.get('primary')&&chassis===runtimes.get('chassis');
    function recordRest(s){
      if(Number.isFinite(s.speedMps)&&s.speedMps<=.06)stillSince??=s.timeS;
      else stillSince=null;
    }
    // Braking is independent of the caller's abort signal, but never sends
    // input to a different project or to newly loaded firmware.
    async function brake(){
      await runtimes.waitForTransitions();
      if(!sameRuntime())return false;
      const {status}=await head.observe();
      if(!sameRuntime())return false;
      // An explicit Stop while paused can only be acknowledged by running
      // firmware. Resume solely to deliver STOP, then freeze the final pose.
      if(status==='paused'&&signal.aborted&&!ops.signal.aborted)await ops.start();
      else if(status!=='running')return false;
      if(!sameRuntime())return false;
      const cancel=new AbortController();
      try{
        lastGroup=await runtimes.observe();
        if(!linkReady(lastGroup)){
          reason='link-down';
          // With no route to the head, observe the chassis watchdog locally.
          // Do not report the missing four-wheel acknowledgement as success.
          await serial(chassis,'STACKOMA CHASSIS STATUS state=3 ',true,2300,cancel.signal);
          return false;
        }
        if(!sameRuntime())return false;
        if(road){
          const s=sample();
          // A failed observer must not prevent the independent stop command.
          try{if(onCourse(s)&&s.recordingId===trialId)lap.braking(s);}
          catch{reason??='runtime';}
        }
        await Promise.all([serial(head,stopLine(stopCommand),true,9_000,cancel.signal),send(stopCommand)]);
        if(!sameRuntime())return false;
        wheelStopConfirmed=true;
        let end=performance.now()+3500,holdingSince=null,lastYieldPaint=-Infinity;
        while(sameRuntime()&&performance.now()<end){
          const s=sample();
          if(!onCourse(s)||s.recordingId!==trialId)return false;
          const result=lap.sample(s);
          recordRest(s);
          if(result.failure)reason??=result.failure;
          if(stillSince!==null&&s.timeS-stillSince>=(road?.4:.2)){
            if(!course.clearToFinish||reason||signal.aborted||ops.signal.aborted||course.clearToFinish(result))return true;
            // Never extend the initial stop deadline. Only stationary,
            // acknowledged wheels may wait for a crossing actor to clear.
            if(holdingSince===null){holdingSince=s.timeS;end=performance.now()+90000;}
            if(!ops.signal.aborted&&performance.now()-lastYieldPaint>=180){
              publish('braking',{wheelStopConfirmed,waitingForClearance:true});
              lastYieldPaint=performance.now();
            }
            if(s.timeS-holdingSince>course.clearanceTimeoutS){reason='crossing-incomplete';return true;}
          }else if(holdingSince!==null)return false;
          await wait(65);
        }
        return false;
      }finally{cancel.abort();}
    }
    try{
      publish('checking');
      check();
      const value=project.get();
      if(!isStackomaDrive(value)||value.controllers.targets.length!==2)throw issue('unsupported');
      if(manualBusy())throw issue('manual-drive');
      if(sample().recording)throw issue('recording');
      if(value.workspace.playground&&value.workspace.playground.id!=='ground')throw issue('other-venue');
      const group=await runtimes.observe();
      check();
      if(!linkReady(group))throw issue('link-down');
      if(group.targets.length!==2||group.targets.some(t=>!['primary','chassis'].includes(t.id)))throw issue('unsupported');
      if(legacyStackomaLap(value,course.id)&&group.targets.every(t=>!loaded(t.status)))throw issue('old-firmware');
      publish('loading');
      for(const target of group.targets){
        check();
        if(!loaded(target.status))await ops.load(target.id);
      }
      check();
      head=runtimes.get('primary');chassis=runtimes.get('chassis');
      publish('starting');
      await ops.start();
      startedHere=group.targets.every(t=>t.status!=='running');
      check();
      // A link loss can leave an old "driving" acknowledgement on the
      // head. Ask the running chassis for a fresh periodic status instead.
      const firstBoot=!['paused','running'].includes(group.targets.find(t=>t.id==='primary').status);
      const [h,c]=await Promise.all([firstBoot?serial(head,'STACKOMA HEAD STATUS'):head.observe(),
        serial(chassis,'STACKOMA CHASSIS STATUS state=',true)]);
      check();
      const buffer=h.serialByPort.uart0;
      if(!/STACKOMA CHASSIS GUIDED ARC v1| guided=1/.test(c.serialByPort.uart0))throw issue('old-firmware');
      const capability=course.park?'STACKOMA HEAD PARK v1':'STACKOMA HEAD GUIDED ARC v1';
      if(course.park&&!c.serialByPort.uart0.includes(' park=1'))throw issue('old-firmware');
      if(!buffer.includes(capability)){
        const [reply]=await Promise.all([serial(head,'STACKOMA HEAD commands:',true,4000),send('HELP')]);
        if(!reply.serialByPort.uart0.includes(capability))throw issue('old-firmware');
      }
      const chassisStatus=c.serialByPort.uart0.split('STACKOMA CHASSIS STATUS').at(-1);
      if(/state=[12] /.test(chassisStatus))throw issue('manual-drive');
      releasePark=!course.park&&(/ posture=2 /.test(chassisStatus)||job.results?.at(-1)?.stopCommand==='PARK');
      check();
      publish('positioning');
      // On a grade put the stopped wheels in the X stance before resetting
      // the start. The two guests must confirm the command before placement.
      if(course.park){
        await Promise.all([serial(head,stopLine('PARK'),true,9_000),send('PARK')]);
        check();
      }
      await ops.pause();
      check();
      const prior=value.workspace.playground;
      if(prior?.scenarioId!==course.id||prior?.vehicleScale!==course.scale){
        ops.configure({id:'ground',scenarioId:course.id,vehicleScale:course.scale,
          parameters:prior?.parameters,lights:prior?.lights,sensors:prior?.sensors});
      }
      await courseView.viewCourse({scenarioId:course.id});
      await until(()=>onCourse(sample()),15000,'no-pose');
      // The logical link is relayed by the UI thread. Keep both guests paused
      // while the scene compiles and uploads its assets. Never relax the radio
      // watchdog to compensate for a slow graphics driver.
      publish('preparing');
      await until(()=>sample().assets!=='loading',45000,'assets');
      courseView.showLapTrial();
      // PARK holds the axles in an X. Do not release that stance on the
      // slope. Changing to a level scenario already places its paused vehicle
      // at the flat start. For a repeat on the same course, place it here too.
      // Steering under load can move the body, so settle and verify all four
      // axles before the final paused reset and before recording the drive.
      if(releasePark){
        if(prior?.scenarioId===course.id)await courseView.resetStart(check);
        check();
        if(!onCourse(sample()))throw issue('course-changed');
        await ops.start();
        const settle=async straight=>{
          let since=null;
          await until(()=>{
            const s=sample();
            if(!onCourse(s)||s.phase!=='running')throw issue('course-changed');
            const angle=maxSteeringAngleDeg(s);
            if(!Number.isFinite(s.speedMps)||s.speedMps>=.06||angle===null||straight&&angle>5){
              since=null;return false;
            }
            since??=s.timeS;
            return s.timeS-since>=.6;
          },20000,'unstable-start');
        };
        await settle(false);
        check();
        await Promise.all([serial(head,stopLine('STOP'),true,9_000),send('STOP')]);
        await settle(true);
        check();
        releaseConfirmed=true;
        await ops.pause();
        check();
      }
      await courseView.resetStart(check,course.trafficProfile);
      check();
      const start=sample();
      if(!onCourse(start))throw issue('wrong-start');
      let stableSince=null,previousSample=null;
      const observeStart=s=>{
        if(!onCourse(s)||s.recording){stableSince=null;return;}
        if(road)lap.start(s);
        // Shader compilation or a missed update can leave a long gap. Time
        // only continuous stationary feedback, in simulated seconds.
        if(previousSample===null||s.timeS-previousSample>.18)stableSince=null;
        previousSample=s.timeS;
        if(releasePark)startWheelAngleDeg=maxSteeringAngleDeg(s);
        if(s.phase!=='running'||s.timeS<=start.timeS||!Number.isFinite(s.speedMps)||s.speedMps>=.06||
            releasePark&&(!releaseConfirmed||startWheelAngleDeg===null||startWheelAngleDeg>5)){
          stableSince=null;return;
        }
        stableSince??=s.timeS;
      };
      if(road){
        observeStart(start);
        const {failure}=lap.read();
        if(failure)throw issue(failure);
        offPose=courseView.subscribeVehicle?.(observeStart);
        await courseView.viewCourse({mode:'chase'});
      }
      // The observer may switch to another camera after this point.
      if(hairpin)await courseView.viewCourse({mode:'course'});
      check();
      await ops.start();
      check();
      firstGroup=await runtimes.observe();
      if(!linkReady(firstGroup))throw issue('link-down');
      check();
      await until(()=>{
        const s=sample();
        observeStart(s);
        const {failure}=lap.read();
        if(failure)throw issue(failure);
        return stableSince!==null&&s.timeS-stableSince>=(course.holdS??.6);
      },12000,'unstable-start');
      const trial=await courseView.startLapTrial(check);
      trialId=trial.id;
      check();
      const initial=lap.sample(sample());
      if(initial.failure)throw issue(initial.failure);
      driveEpoch=project.getContext().epoch;
      // Also observe motion while UART acknowledgement or STOP is pending.
      if(road){
        offPose?.();
        const ingest=s=>{
          if(!onCourse(s)||s.recordingId!==trialId||!sameRuntime())return;
          try{
            const now=performance.now();
            if(lastPoseAt!==undefined&&s.phase==='running')maxPoseGapMs=Math.max(maxPoseGapMs,now-lastPoseAt);
            lastPoseAt=now;
            const trace=lap.sample(s);
            if(trace.crossed&&!trace.failure)finish??=trace;
            if(wheelStopConfirmed)recordRest(s);
          }catch{fault??='runtime';reason??='runtime';}
        };
        if(courseView.subscribeVehicle)offPose=courseView.subscribeVehicle(ingest);
        else{
          const timer=setInterval(()=>ingest(sample()),50);
          offPose=()=>clearInterval(timer);
        }
      }
      let tail='',received=false;
      off=head.subscribe(event=>{
        if(event.type!=='serial'||event.source!=='uart0')return;
        const lines=(tail+event.data).split('\n');
        tail=lines.pop().slice(-240);
        for(const line of lines){
          if(line.includes('STACKOMA HEAD STATUS state=2 '))received=true;
          if(line.includes('STACKOMA HEAD STATUS state=3 ')){
            fault='drive-fault';
            const reason=/state=3 reason=(\d+)\b/.exec(line);
            if(reason)driveFaultReason??=Number(reason[1]);
          }
          const notice=/STACKOMA HEAD (drive interrupted|link expired|command timed out|STOP confirmed|PARK confirmed)/.exec(line);
          if(notice){interruptMessage??=notice[1];fault??='interrupted';}
        }
      });
      publish('arming');
      check();
      armed=true;
      await send((course.park?'CLIMB ':'ARC ')+steer(lap.read()));
      await until(()=>{if(fault)throw issue(fault);return received;},12000,'no-ack');
      let previous=-Infinity,lastPaint=-Infinity,changedAt=performance.now(),lastTime=sample().timeS,lastMotion=lastTime;
      const end=performance.now()+(road?Math.max(600000,course.maxTimeS*4000):hairpin?310000:240000);
      for(;;){
        // The chassis can still report running after pause has been queued
        // on the head. Never enqueue a turn behind that pause or reuse a
        // pre-pause sample on resume.
        await runtimes.waitForTransitions();
        check();
        if(fault)throw issue(fault);
        const s=sample();
        if(!onCourse(s)||s.recordingId!==trialId)throw issue('course-changed');
        if(s.phase==='paused'){
          if(last.stage!=='paused'){
            const {targets}=await runtimes.observe();
            check();
            if(targets.length!==2||targets.some(t=>t.status!=='paused'))throw issue('runtime');
            publish('paused',{simulationPaused:true});
          }
          if(performance.now()>end)throw issue('paused');
          await wait(120);changedAt=performance.now();continue;
        }
        if(s.phase!=='running')throw issue('runtime');
        if(s.timeS!==lastTime){lastTime=s.timeS;changedAt=performance.now();}
        if(performance.now()>end||performance.now()-changedAt>7000)throw issue('stalled');
        const trace=lap.sample(s);
        if(trace.failure)throw issue(trace.failure);
        if(trace.crossed){finish??=trace;break;}
        if(trace.speedMps>.1)lastMotion=s.timeS;
        if(s.timeS-lastMotion>3)throw issue('stalled');
        if(s.timeS-previous>=.18){
          if(lastSteerS!==undefined)maxSteerGapS=Math.max(maxSteerGapS,s.timeS-lastSteerS);
          lastSteerS=s.timeS;
          await send('STEER '+steer(trace));
          previous=s.timeS;
        }
        // The logical radio shares the UI thread. Throttle only display
        // updates; steering and every reported physics sample remain live.
        if(!road||last.stage!=='driving'||performance.now()-lastPaint>=180){
          publish('driving');lastPaint=performance.now();
        }
        await wait(road?50:100);
      }
    }catch(error){
      const contextChanged=!sameProject()||head&&driveEpoch!==undefined&&!sameRuntime();
      reason=signal.aborted?'cancelled':contextChanged?'course-changed':error.reason??({
        STALE_CONTEXT:'course-changed',WAIT_TIMEOUT:last.stage==='starting'?'no-firmware':'no-ack',
        TRIAL_IN_PROGRESS:'recording',INVALID_EXAMPLE:'old-firmware',NOT_RUNNING:'paused',
      }[error.code]??'runtime');
    }finally{
      off?.();
      if(armed){
        publish('braking',{reason});
        try{stopped=await brake();}catch{/* An unconfirmed stop cannot pass. */}
        if(!stopped)reason??='stop-unconfirmed';
        if(sameRuntime()&&!ops.signal.aborted){
          try{
            await ops.pause();
            simulationPaused=true;
            const final=sample();
            if(onCourse(final)&&final.recordingId===trialId){
              if(road)lap.finish(final);else lap.sample(final);
              if(!Number.isFinite(final.speedMps)||final.speedMps>.06||
                  road&&(stillSince===null||final.timeS-stillSince<.4))stopped=false;
              if(road&&final.phase!=='paused')simulationPaused=false;
            }
            else reason??='course-changed';
          }catch{reason??='runtime';}
        }
      }else if(startedHere&&sameProject()&&!ops.signal.aborted){
        try{await ops.pause();simulationPaused=true;}catch{/* Keep the original setup failure. */}
      }
      offPose?.();
      ops.signal.removeEventListener('abort',linkedAbort);
      if(signal.aborted)reason??='cancelled';
    }
    const measured=lap.read();
    reason??=measured.failure;
    const stopError=hairpin||road?measured.fromFinishM:measured.fromStartM;
    if(!reason&&(!finish||!measured.crossed||!Number.isFinite(stopError)||!course.trafficStop&&stopError>course.finishToleranceM))reason='finish-missed';
    if(!reason&&!(armed&&stopped&&wheelStopConfirmed&&simulationPaused))reason='stop-unconfirmed';
    const stage=reason==='cancelled'?'interrupted':reason?'failed':'passed';
    const nextStep=reason==='old-firmware'?legacyStep(null,course):
      reason==='link-down'?'Restore control-radio in Environment and tools. Do not retry automatically.':null;
    const info={reason,nextStep,...(driveFaultReason===null?{}:{driveFaultReason}),wheelStopConfirmed,stopped,driveIssued:armed,simulationPaused,trialId,lapTimeS:round(finish?.elapsedS),
      ...(road&&armed?{guidanceFeedback:diagnostics()}:{}),
      ...(releasePark?{releaseConfirmed,startWheelAngleDeg:round(startWheelAngleDeg)}:{}),
      ...(trialId!==null?{lapPhoto:{tool:'playground_capture',args:{cameraId:'course'}}}:{}),
      lapDistanceM:round(finish?.distanceM),nativeLapDistanceM:round(finish?.distanceM/course.scale),finishToleranceM:course.trafficStop?null:course.finishToleranceM};
    if(trialId!==null&&sameProject()){
      if(sample().recordingId!==trialId)return publish('failed',{...info,reason:'course-changed'});
      courseView.finishLapTrial(trialId,resultFor(stage,measured,info,course));
    }
    return publish(stage,info);
  }
  return {run,status,stop,reset,get activeStage(){return current&&last.active?last.stage:null;},trace:()=>monitor?.trace()??[],
    dispose(){disposed=true;current?.cancel.abort();monitor=null;}};
}
