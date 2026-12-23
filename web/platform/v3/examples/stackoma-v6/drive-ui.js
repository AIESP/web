import {createStackomaLap,isStackomaDrive,legacyStackomaLap} from './lap-run.js';
import {manualGradeMotion,manualStartGrade} from './manual-grade.js';
import {mountLapUI} from './lap-ui.js';

export function chassisMotion(plant){
  const chassis=plant?.bodies?.find(body=>body.id==='chassis');
  const position=chassis?.positionM,velocity=chassis?.linearVelocityMps;
  if(plant?.fault||!Number.isFinite(plant?.simTimeS)||!Array.isArray(position)||position.length!==3||!position.every(Number.isFinite))return null;
  return {position,time:plant.simTimeS,speed:Array.isArray(velocity)&&velocity.length===3&&velocity.every(Number.isFinite)
    ?Math.hypot(velocity[0],velocity[2]):null};
}

export function headDriveFault(line,tr){
  const status=/STACKOMA HEAD STATUS state=3 reason=(\d+)/.exec(line);
  if(!status)return null;
  const reason={
    2:tr('控制指令超时','Command expired'),
    3:tr('控制会话已变化','Control session changed'),
    4:tr('外设应答不完整，请检查四轮、IMU 和 PWM','Check wheel, IMU and PWM responses'),
    5:tr('固件禁止驱动','Firmware drive lock'),
  }[status[1]]??tr('底盘拒绝驱动','Drive rejected');
  return tr('底盘已停止驱动 · ','Drive disabled · ')+reason;
}

// The UART log is bounded. Busy guests can push the boot banner out of
// the buffer, so ask the current firmware before declining a manual drive.
export async function confirmManualForward(buffer,{wait,send,signal}){
  const capability='STACKOMA HEAD commands: STACKOMA FORWARD';
  if(buffer.includes('STACKOMA HEAD MANUAL FORWARD available')||buffer.includes(capability))return true;
  try{
    await Promise.all([wait(capability,signal,{fromNow:true,timeoutMs:4000}),send('HELP',signal)]);
    return true;
  }catch(error){
    if(error.code==='WAIT_TIMEOUT')return false;
    throw error;
  }
}

export function mountStackomaDrives({workbench,project,runtimes,api,execute,subscribe,create,button,tr}) {
  const bar = create('section',null,'v3-drive-bar');
  const grade=()=>manualStartGrade(project.get().workspace?.playground);
  const gradeHint=slope=>tr(`${slope>0?'上':'下'}坡起点 ${Math.abs(slope).toFixed(1)}%。先驻坡再直行，前进 10 秒，短程 2.4 秒。停车时再次驻坡。`,
    `Start grade ${slope.toFixed(1)}%. Park before and after driving. Forward 10 s, short demo 2.4 s.`);
  const hint=()=>{
    const slope=grade();
    if(slope)return gradeHint(slope);
    const ground=project.get().workspace?.playground?.id==='ground';
    return ground?tr('联测逐项重设起点。跑单项会切换到所选路段。「前进」最多直行 10 秒。','Each test resets to its own start. Run test switches to the chosen road. Forward drives for up to 10 s.')
      :tr('前进最多 10 秒，可随时停车。','Forward runs for up to 10 s. Stop at any time.');
  };
  const feedback = create('output',hint(),'v3-muted');
  feedback.setAttribute('role','status');
  const motion=create('span',null,'v3-drive-motion');
  motion.title=tr('按设备原尺寸计算，从底盘接受行驶指令起测量水平位移。','Native-size horizontal displacement since chassis acknowledgement.');
  let latest=null,origin=null,failure=null;
  function clearMotion(){
    origin=latest=null;motion.textContent='';motion.hidden=true;
  }
  function printMotion(completed=false){
    if(!origin||!latest)return;
    const dx=latest.position[0]-origin.position[0],dz=latest.position[2]-origin.position[2];
    const distance=(Math.hypot(dx,dz)*1000).toFixed(1);
    const speed=latest.speed===null?'':(latest.speed*1000).toFixed(1)+' mm/s';
    const interval=(latest.time-origin.time).toFixed(2)+' s';
    motion.hidden=false;
    motion.textContent=[tr('指令期间水平位移 ','Command ΔXZ ')+distance+' mm',completed?interval:speed].filter(Boolean).join(' · ');
  }
  function measure(plant){
    latest=chassisMotion(plant);
    if(!latest){clearMotion();return;}
    if(!driving)return;
    if(!origin||latest.time<origin.time)origin=latest;
    printMotion();
  }
  clearMotion();
  const head = ()=>runtimes.get('primary');
  const send = (command,signal)=>execute('run_send_serial',
    {controllerId:'primary',port:'uart0',data:'STACKOMA '+command+'\n'},{signal});
  let pending = null, driving = false, visibleProject = null, serialTail = '';
  let lapActive=false,lapUI,previousStage=null;
  const lap=createStackomaLap({project,runtimes,playground:()=>workbench.playground,
    manualBusy:()=>!!pending||driving,
    onUpdate:state=>{
      const stage=state.active?state.stage:null;
      if(stage!==previousStage){
        previousStage=stage;
        workbench.setGuidedLapStage?.(stage);
        workbench.playground?.setGuidedLapStage?.(stage,state.scenarioId);
      }
      lapActive=state.active;lapUI?.update(state);updateButtons();
    }});
  workbench.guidedLap=lap;
  const inCurrentExample = ()=>visibleProject !== null && visibleProject === project.get().projectId;
  const report = message=>{if (inCurrentExample()) feedback.textContent = message;};
  const cancel = ()=>{pending?.controller.abort();pending = null;};
  const updateButtons = ()=>{
    lapUI?.busy(!!pending||driving);
    forward.disabled = demo.disabled = !!pending || driving || lapActive;
    stop.disabled = pending?.command === 'STOP';
  };

  async function operate(command,action) {
    // The head boot banner can fall out of a long UART log. A stop may
    // reuse capability evidence only from the current drive and guests.
    const parking=command==='STOP'&&pending?.parking&&pending?.sameRun?.();
    cancel();
    const controller = new AbortController();
    const job = pending = {command,controller,grade:grade(),parking};
    updateButtons();
    try { await action(controller.signal,job); }
    catch (error) {
      if (!controller.signal.aborted) {
        const problems={
          GRADE_CONTEXT:tr('场地或运行状态已变，坡道操作已中断。请检查车身位置和停车状态。','The course or run changed. Check vehicle position and parking.'),
          GRADE_ROLL:tr('车轮已停转，但车身未稳。请暂停并回到起点。','Wheels stopped, but the chassis did not settle. Pause and return to the start.'),
          GRADE_CLOCK:tr('仿真时钟未推进，请检查两块主控的状态。','Simulation time stalled. Check both controllers.'),
          GRADE_LEASE:tr('行驶反馈延迟，已中断坡道前进。请检查停车状态。','Motion feedback was delayed. Check parking before retrying.'),
        };
        report(problems[error.code]??(error.code==='WAIT_TIMEOUT' ?
          tr('未收到确认，可重试停车或检查控制链路。','No confirmation. Retry Stop or check the control link.') : error.message));
      }
    } finally {
      controller.abort();
      if (pending === job) { pending = null;updateButtons(); }
    }
  }
  const wait = (serialIncludes,signal,options={})=>head().waitFor({
    port:'uart0',serialIncludes,timeoutMs:20_000,signal,...options,
  });
  const gradeUnavailable=()=>tr('坡道起步需要支持驻坡的两块仿真固件。请打开新版 Stackoma 演示，原项目会保留。',
    'Hill starts require PARK on both simulated controllers. Open a new Stackoma demo to keep your original project.');
  async function onGrade(job,state,durationS){
    const signal=job.controller.signal;
    const primary=head(),chassis=runtimes.get('chassis'),epoch=project.getContext().epoch;
    const sample=()=>workbench.playground.vehicleSample();
    const context=project.get().workspace.playground;
    const sameRun=()=>{
      const current=project.get().workspace?.playground;
      return inCurrentExample()&&epoch===project.getContext().epoch&&primary===head()&&chassis===runtimes.get('chassis')&&
        current?.id==='ground'&&current.scenarioId===context.scenarioId&&current.vehicleScale===context.vehicleScale;
    };
    job.sameRun=sameRun;
    const valid=()=>{
      if(!sameRun())return false;
      const s=sample();
      return s?.scenarioId===context.scenarioId&&s.controllerId==='chassis';
    };
    const check=()=>{
      signal.throwIfAborted();
      if(!valid())throw Object.assign(new Error(),{code:'GRADE_CONTEXT'});
    };
    const capable='STACKOMA HEAD PARK v1';
    if(!job.parking){
      check();
      try{
        if(!state.serialByPort.uart0.includes(capable)){
          await Promise.all([wait(capable,signal,{fromNow:true,timeoutMs:4500}),send('HELP',signal)]);
        }
        check();
        const board=await chassis.waitFor({port:'uart0',serialIncludes:' park=1',signal,timeoutMs:4500});
        if(!board.serialByPort.uart0.includes(' park=1'))throw new Error(gradeUnavailable());
      }catch(error){
        if(error.code!=='WAIT_TIMEOUT')throw error;
        throw new Error(gradeUnavailable());
      }
    }
    check();
    job.parking=true;
    const sendChecked=cmd=>{check();return send(cmd,signal);};
    await manualGradeMotion({durationS,signal,valid,sample,
      onStage(stage){
        if(stage==='parking'&&sample().phase==='paused'){
          report(tr('已暂停，继续仿真后将先驻坡。','Paused. Will park on resume.'));
          return;
        }
        report(stage==='moving'?tr('正在坡道起步…','Starting on a grade…'):
          stage==='securing'?tr('正在驻坡，确认车身停稳后再起步…','Parking and checking the chassis before launch…'):
            tr('正在驻坡，等待四轮和车身停稳…','Parking, waiting for all wheels and the chassis to settle…'));
      },
      command:cmd=>Promise.all([wait(cmd==='PARK'?'STACKOMA HEAD PARK confirmed by wheel feedback':'STACKOMA HEAD STATUS state=2 ',
        signal,{fromNow:true,timeoutMs:16000}),sendChecked(cmd)]),
      renew:()=>sendChecked('STEER 0'),
    });
    check();
    report(tr('已停车 · 驻坡已确认，四轮和车身已停稳','Parked · Wheel and chassis feedback confirmed'));
  }
  const begin = command=>operate(command,async (signal,job)=>{
    lapUI?.clear();
    failure=null;origin=null;motion.hidden=true;
    report(tr('正在等待两块主控就绪…','Waiting for both controllers…'));
    const {targets,logicalLinks} = await runtimes.observe();
    if (!logicalLinks.some(link=>link.id==='control-radio' && link.enabled)) {
      throw new Error(tr('请在「环境与设备工具」恢复控制链路。','Reconnect the control link in Environment and tools.'));
    }
    if(job.grade&&legacyStackomaLap(project.get(),'grade-control')&&targets.every(t=>!['ready','running','paused'].includes(t.status))){
      throw new Error(gradeUnavailable());
    }
    for (const target of targets) {
      if (!['ready','paused','running'].includes(target.status)) {
        await execute('firmware_load',{controllerId:target.id,source:'project'},{signal});
      }
    }
    await execute('run_start',{},{signal});
    const state = await wait('STACKOMA HEAD STATUS',signal);
    if(job.grade)return onGrade(job,state,command==='DEMO'?2.4:10);
    if(command==='FORWARD'&&!await confirmManualForward(state.serialByPort.uart0,{wait,send,signal})){
      throw new Error(tr('未能确认前进指令。请检查头部主控的 UART0 回复，或从项目菜单打开新版 Stackoma V6 示例。',
        'Forward support was not confirmed. Check the head controller UART0 response or open the latest Stackoma V6 example.'));
    }
    if(signal.aborted)return;
    report(tr('等待底盘接收行驶指令…','Waiting for drive acknowledgement…'));
    await Promise.all([wait('STACKOMA HEAD STATUS state=2 ',signal,{fromNow:true}),send(command,signal)]);
  });
  const forward = button(tr('前进','Forward'),()=>begin('FORWARD'),'v3-button v3-primary');
  // Stop can interrupt the preflight as well as a running lease.
  const stop = button(tr('停车','Stop'),()=>operate('STOP',async (signal,job)=>{
    const state=await head().observe(),{status}=state;
    if (!['running','paused'].includes(status)) {
      report(tr('仿真尚未运行。','The simulation is stopped.'));
      return;
    }
    signal.throwIfAborted();
    if(job.grade){
      // Never delay Stop for a HELP roundtrip or an unsupported old image.
      if(!job.parking&&state.serialByPort?.uart0?.includes('STACKOMA HEAD PARK v1')){
        const board=await runtimes.get('chassis').observe();
        signal.throwIfAborted();
        job.parking=board.serialByPort?.uart0?.includes(' park=1');
      }
      if(job.parking)return onGrade(job,state,0);
    }
    if (status==='paused') {
      report(tr('仿真已暂停，继续仿真后可向底盘发出停车指令。','The simulation is paused. Resume it to send a stop command to the chassis.'));
      return;
    }
    report(tr('正在等待四轮停稳…','Waiting for all four wheels to stop…'));
    await Promise.all([
      wait('STACKOMA HEAD STOP confirmed by wheel feedback',signal,{fromNow:true,timeoutMs:25_000}),
      send('STOP',signal),
    ]);
  }));
  const demo = button(tr('短程演示','Short demo'),()=>begin('DEMO'),'v3-button v3-quiet');
  const actions = create('div',null,'v3-drive-actions');
  actions.append(forward,stop,demo);
  if (workbench.mounts.network) actions.append(button(tr('固件网页','Firmware UI'),()=>{
    workbench.openPanel('network',{split:workbench.band==='desktop'});
  },'v3-button v3-quiet'));
  bar.setAttribute('aria-label',tr('驾驶控制','Driving controls'));
  bar.append(actions,feedback,motion);
  (workbench.mounts.stageActions ?? workbench.mounts.device).append(bar);
  if(workbench.playground)lapUI=mountLapUI({bar,actions,workbench,lap,create,button,tr,execute,project});

  const radio = button(tr('断开控制链路','Disconnect control link'),async()=>{
    const {logicalLinks} = await runtimes.observe();
    const link = logicalLinks.find(link=>link.id==='control-radio');
    if (!link) return;
    const result = await execute('run_radio_link',{id:link.id,enabled:!link.enabled});
    radio.textContent = result.enabled ? tr('断开控制链路','Disconnect control link') : tr('恢复控制链路','Reconnect control link');
  });
  workbench.mounts.environment.prepend(radio);
  const refresh = ()=>{
    const value = project.get();
    const valid = isStackomaDrive(value);
    lap.reset();
    bar.hidden = radio.hidden = !valid;
    lapUI?.refresh(value);
    workbench.playground?.setTestPicker?.(valid&&lapUI?scenarioId=>{
      lapUI.clear();
      return lapUI.focusTest(scenarioId);
    }:null);
    if(pending?.sameRun&&!pending.sameRun()){
      cancel();
      driving=false;
      clearMotion();
      updateButtons();
      report(tr('场地或运行状态已变。坡道指令已中止，请检查停车状态。','The course or run changed. Grade control stopped. Check parking.'));
    }
    const slope=valid?grade():0;
    forward.title=demo.title=slope?gradeHint(slope):'';
    stop.title=slope?tr('坡道会使用驻坡指令，等待四轮和车身停稳。','On a grade, park and wait for the wheels and chassis to settle.'):'';
    const next = valid ? value.projectId : null;
    if (next === visibleProject) return;
    cancel();
    driving = false;serialTail = '';visibleProject = next;failure=null;clearMotion();
    radio.textContent = tr('断开控制链路','Disconnect control link');
    updateButtons();
    report(hint());
  };
  const offSerial = api.subscribe(event=>{
    if (!inCurrentExample()) return;
    if (event.type==='state' && ['configured','loading','disposed','error'].includes(event.state.status)) {
      serialTail = '';driving = false;failure=null;clearMotion();updateButtons();
    }
    if (event.type!=='serial' || event.source!=='uart0') return;
    const lines = (serialTail+event.data).split('\n');
    serialTail = lines.pop().slice(-256);
    for (const line of lines) {
      const fault=headDriveFault(line,tr);
      if(fault){
        printMotion(true);driving=false;failure=fault;report(fault);
        if(pending?.command!=='STOP')cancel();
      }else if (line.includes('STACKOMA HEAD STATUS state=2 ')) {
        if(!driving)origin=latest;
        driving = true;failure=null;
        report(tr('底盘已接收行驶指令','Drive command accepted'));
      } else if (/STACKOMA HEAD (?:STOP|PARK) confirmed by wheel feedback/.test(line)) {
        if(driving)printMotion(true);
        driving = false;
        failure=null;
        if(pending?.parking){updateButtons();continue;}
        if(grade()&&!lapActive){
          report(tr('四轮已停转，未确认驻坡。请检查车身是否滑动。','Wheels stopped. Parking is unconfirmed. Check for rolling.'));
        }else report(tr('已停车 · 四轮反馈 ≤ 1 RPM','Stopped · All wheels ≤ 1 RPM'));
      } else if (/STACKOMA HEAD (?:drive interrupted|DEMO interrupted|link expired|command timed out)/.test(line)) {
        if(driving)printMotion(true);
        driving = false;
        const timeout=line.includes('HEAD command timed out');
        report(failure??(timeout?tr('底盘未及时确认。请先停车，检查四轮反馈和供电后重试。','The chassis did not confirm in time. Stop, check wheels and power, then retry.'):
          tr('行驶已中断，请检查链路或点击停车。','Drive interrupted. Check the link or click Stop.')));
        if(pending?.command!=='STOP')cancel();
      }
    }
    updateButtons();
  });
  const offMotion=subscribe(event=>{
    if(visibleProject===null)return;
    if(event.type==='command'&&event.commandEvent==='completed'&&event.name==='run_radio_link'){
      const id=visibleProject;
      void runtimes.observe().then(group=>{
        if(id!==visibleProject)return;
        const link=group.logicalLinks.find(link=>link.id==='control-radio');
        if(link)radio.textContent=link.enabled?tr('断开控制链路','Disconnect control link'):tr('恢复控制链路','Reconnect control link');
      }).catch(()=>{});
    }
    if(event.type==='controller-system'&&event.controllerId==='chassis')measure(event.system?.plant);
    if(event.type==='controller-state'&&['loading','error','disposed','configured'].includes(event.state.status)){
      if(pending?.sameRun)cancel();
      if(event.controllerId==='chassis'){clearMotion();driving=false;}
      updateButtons();
    }
    if(event.type==='command'&&event.commandEvent==='completed'&&['playground_reset_start','playground_configure'].includes(event.name)){
      lapUI?.clear();
      clearMotion();
      if(!driving)report(hint());
    }
  });
  const offProject = project.subscribe(refresh);
  refresh();
  return ()=>{workbench.playground?.setTestPicker?.(null);if(lapActive)workbench.setGuidedLapStage?.(null);lap.dispose();lapUI?.dispose();cancel();offSerial();offMotion();offProject();bar.remove();radio.remove();};
}
