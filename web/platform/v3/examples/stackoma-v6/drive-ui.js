import {hasStackomaV6Assembly} from './products.js';

export function mountStackomaDrives({workbench,project,runtimes,api,execute,create,button,tr}) {
  const bar = create('section',null,'v3-drive-bar');
  const hint = tr('前进最多 10 秒，可随时停车。','Forward runs for up to 10 s. Stop at any time.');
  const feedback = create('output',hint,'v3-muted');
  feedback.setAttribute('role','status');
  const head = ()=>runtimes.get('primary');
  const send = (command,signal)=>execute('run_send_serial',
    {controllerId:'primary',port:'uart0',data:'STACKOMA '+command+'\n'},{signal});
  let pending = null, driving = false, visibleProject = null, serialTail = '';
  const inCurrentExample = ()=>visibleProject !== null && visibleProject === project.get().projectId;
  const report = message=>{if (inCurrentExample()) feedback.textContent = message;};
  const cancel = ()=>{pending?.controller.abort();pending = null;};
  const updateButtons = ()=>{
    forward.disabled = demo.disabled = !!pending || driving;
    stop.disabled = pending?.command === 'STOP';
  };

  async function operate(command,action) {
    cancel();
    const controller = new AbortController();
    const job = pending = {command,controller};
    updateButtons();
    try { await action(controller.signal); }
    catch (error) {
      if (!controller.signal.aborted) {
        report(error.code==='WAIT_TIMEOUT' ?
          tr('未收到确认，可重试停车或检查控制链路。','No confirmation. Retry Stop or check the control link.') : error.message);
      }
    } finally {
      controller.abort();
      if (pending === job) { pending = null;updateButtons(); }
    }
  }
  const wait = (serialIncludes,signal,options={})=>head().waitFor({
    port:'uart0',serialIncludes,timeoutMs:20_000,signal,...options,
  });
  const begin = command=>operate(command,async signal=>{
    report(tr('正在等待两块主控就绪…','Waiting for both controllers…'));
    const {targets,logicalLinks} = await runtimes.observe();
    if (!logicalLinks.some(link=>link.id==='control-radio' && link.enabled)) {
      throw new Error(tr('请在「环境与设备工具」恢复控制链路。','Reconnect the control link in Environment and tools.'));
    }
    for (const target of targets) {
      if (!['ready','paused','running'].includes(target.status)) {
        await execute('firmware_load',{controllerId:target.id,source:'project'},{signal});
      }
    }
    await execute('run_start',{},{signal});
    const state = await wait('STACKOMA HEAD STATUS',signal);
    if (command==='FORWARD' && !state.serialByPort.uart0.includes('STACKOMA HEAD MANUAL FORWARD available')) {
      throw new Error(tr('当前固件没有独立前进指令。可从顶部项目菜单打开新版 Stackoma V6 示例。',
        'This firmware has no manual forward command. Open the current Stackoma V6 example from the project menu.'));
    }
    report(tr('正在等待底盘确认行驶…','Waiting for the chassis to confirm motion…'));
    await Promise.all([wait('STACKOMA HEAD STATUS state=2 ',signal,{fromNow:true}),send(command,signal)]);
  });
  const forward = button(tr('前进','Forward'),()=>begin('FORWARD'),'v3-button v3-primary');
  const stop = button(tr('停车','Stop'),()=>operate('STOP',async signal=>{
    const {status} = await head().observe();
    if (!['running','paused'].includes(status)) {
      report(tr('仿真尚未运行。','The simulation is stopped.'));
      return;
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
  const demo = button(tr('短程演示','Short driving demo'),()=>begin('DEMO'),'v3-button v3-quiet');
  const actions = create('div',null,'v3-drive-actions');
  actions.append(forward,stop,demo);
  if (workbench.mounts.network) actions.append(button(tr('固件网页','Firmware web page'),()=>{
    workbench.openPanel('network',{split:workbench.band==='desktop'});
  },'v3-button v3-quiet'));
  bar.setAttribute('aria-label',tr('驾驶控制','Driving controls'));
  bar.append(actions,feedback);
  (workbench.mounts.stageActions ?? workbench.mounts.device).append(bar);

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
    const valid = hasStackomaV6Assembly(value) && value.scene?.productId==='m5stack-k151' &&
      value.controllers?.targets.some(target=>target.id==='chassis' && target.scene?.productId==='m5stack-k010-v11') &&
      value.controllers.links.some(link=>link.id==='control-radio' && link.kind==='esp-now-logical');
    bar.hidden = radio.hidden = !valid;
    const next = valid ? value.projectId : null;
    if (next === visibleProject) return;
    cancel();
    driving = false;serialTail = '';visibleProject = next;
    radio.textContent = tr('断开控制链路','Disconnect control link');
    updateButtons();
    report(hint);
  };
  const offSerial = api.subscribe(event=>{
    if (!inCurrentExample()) return;
    if (event.type==='state' && ['configured','loading','disposed','error'].includes(event.state.status)) {
      serialTail = '';driving = false;updateButtons();
    }
    if (event.type!=='serial' || event.source!=='uart0') return;
    const lines = (serialTail+event.data).split('\n');
    serialTail = lines.pop().slice(-256);
    for (const line of lines) {
      if (line.includes('STACKOMA HEAD STATUS state=2 ')) {
        driving = true;
        report(tr('底盘已确认行驶。','Chassis confirmed motion.'));
      } else if (line.includes('STACKOMA HEAD STOP confirmed by wheel feedback')) {
        driving = false;
        report(tr('已停车，四轮反馈均不超过 1 RPM。','Stopped. All four wheels report at most 1 RPM.'));
      } else if (/STACKOMA HEAD (?:drive interrupted|DEMO interrupted|link expired|command timed out)/.test(line)) {
        driving = false;
        report(tr('行驶已中断，可点停车确认或检查链路。','Drive interrupted. Confirm with Stop or check the link.'));
      }
    }
    updateButtons();
  });
  const offProject = project.subscribe(refresh);
  refresh();
  return ()=>{cancel();offSerial();offProject();bar.remove();radio.remove();};
}
