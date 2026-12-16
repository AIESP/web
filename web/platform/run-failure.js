// Only expose machine-readable fields from a stopped session to the agent.
// Do not forward arbitrary worker text, request URLs or storage diagnostics.
const indicators = {distanceM:'m',speedMps:'m/s',spinRadS:'rad/s',nonFinite:''};

export function runFailure(error) {
  if (!error || !['SYSTEM_RUN_FAILED','FLIGHT_FAILED','EMULATOR_STOPPED','WORKER_ERROR'].includes(error.code)) return null;
  const failure = {code:error.code};
  const {stopCode,motionFault:f} = error.details ?? {};
  if (Number.isInteger(stopCode)) failure.stopCode = stopCode;
  if (error.code === 'SYSTEM_RUN_FAILED' && f && typeof f.bodyId === 'string' &&
      /^[A-Za-z0-9][\w.-]{0,63}$/.test(f.bodyId) && Object.hasOwn(indicators,f.quantity) &&
      (f.quantity === 'nonFinite' || (Number.isFinite(f.value) && Number.isFinite(f.limit) && f.value > f.limit))) {
    failure.motionFault = {bodyId:f.bodyId,quantity:f.quantity,...(f.quantity === 'nonFinite' ? {} :
      {value:f.value,limit:f.limit,unit:indicators[f.quantity]})};
  }
  return failure;
}

export function runFailureMessage(failure) {
  if (!failure) return null;
  if (failure.motionFault) {
    switch (failure.motionFault.quantity) {
      case 'speedMps': return '部件移动过快，已触发仿真保护。请检查部件是否掉出台面、缺少限位或驱动力过大。';
      case 'spinRadS': return '部件转速超出仿真范围。请检查关节约束和电机的目标转速。';
      case 'distanceM': return '部件离原点太远，已触发仿真保护。请检查初始位置、支撑和行程限位。';
      case 'nonFinite': return '部件的运动数据无效。请检查质量、碰撞体和关节约束。';
    }
  }
  switch (failure.code) {
    case 'SYSTEM_RUN_FAILED': return '机电仿真中断。请查看错误详情，检查机械结构和驱动配置。';
    case 'FLIGHT_FAILED': return '飞行仿真中断。请查看错误详情和停止前的飞行数据。';
    case 'WORKER_ERROR': return '浏览器中的仿真进程意外中断。请先检查设备存储状态，再尝试启动。';
    case 'EMULATOR_STOPPED': return '模拟器意外停止，原因尚未确定。请查看停止前的串口日志。若再次发生，请保留错误详情和操作步骤。';
  }
}

export function downloadFailureMessage(error) {
  if (!['FETCH_FAILED','FETCH_TIMEOUT','HTTP_ERROR'].includes(error?.code)) return null;
  const timeout = error.code === 'FETCH_TIMEOUT';
  if (error.details?.resourceKind === 'wasm') {
    return timeout ? '仿真引擎下载超时。请检查网络后重试。' : '仿真引擎下载失败。请检查网络连接，恢复后再启动。';
  }
  if (error.details?.resourceKind === 'rom') {
    return timeout ? '主控 ROM 下载超时。请检查网络后重试。' : '主控 ROM 下载失败。请检查网络和 ROM 文件来源后重试。';
  }
  return timeout ? '下载超时。请检查网络和文件来源后重试。' : null;
}

// A command can fail after the runtime has already raised a detailed error.
// Preserve a bounded, localizable cause through the registry. Never reflect
// native messages, provider payloads, serial text or URLs into tool results.
const publicMessages = {
  LOCAL_FILES_MISSING:'Some binaries in flasher_args.json are missing. Add the missing BIN files in Firmware → Local files or select the entire build folder.',
  AMBIGUOUS_BUILD_FILE:'Different build paths use the same filename. Select the entire build folder to match files by path.',
  BUILD_CONFIG_REQUIRED:'Select one flasher_args.json and the binary files it lists.',
  SYSTEM_RUN_FAILED:'The electromechanical simulation stopped. Check run_read for the last sample.',
  FLIGHT_FAILED:'The flight simulation stopped.',
  EMULATOR_STOPPED:'The emulator stopped unexpectedly. The cause is unknown.',
  WORKER_ERROR:'The browser simulation worker failed.',
  WORKER_TIMEOUT:'The browser simulation worker did not respond in time.',
  BOOT_FAILED:'The device could not boot the loaded firmware.',
  FETCH_FAILED:'A required download failed.',
  FETCH_TIMEOUT:'A required download timed out.',
  HTTP_ERROR:'A required download returned an HTTP error.',
};
export function publicRuntimeError(error) {
  if (typeof error?.code !== 'string' || !Object.hasOwn(publicMessages,error.code)) return null;
  const code = error.code, message = publicMessages[code];
  const stopped = runFailure(error);
  if (stopped) {
    const {code:_, ...details} = stopped;
    return {code,message,details};
  }
  const {resourceKind,status} = error.details ?? {};
  const details = {};
  if (resourceKind === 'rom' || resourceKind === 'wasm') details.resourceKind = resourceKind;
  if (code === 'HTTP_ERROR' && Number.isInteger(status) && status >= 100 && status <= 599) details.status = status;
  return {code,message,details};
}
