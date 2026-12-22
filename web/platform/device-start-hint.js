// The bundled servo-bench.aiesp.zip is a UART-only StopWatch program.
// Match the flash layout, never a project name, saved buttons or editable code.
const benchFiles = [
  [null, 'd5c19e7126f13e3059beaeaa251b14c22ea0470e6d0919428e1082d2bb432001'],
  [0, '053ef23db64fc0a375b2b1d9ec5bfa745d9dd0b19b98b8e113af3bf2a19c14fc'],
  [32768, '7f00b6c042a89b15b0cac534f82ed988caf29278ff5700b0c511eb1b5bb7c820'],
  [65536, 'fb226221e45bce98e59727c5337b30ed3204b316ce437523987c6947dc48d4ae'],
];
export function isServoBenchFirmware({project, status, firmware, restoredBuild}) {
  if (project?.scene?.productId !== 'm5stack-stopwatch' || project.controllers ||
      project.scene.firmware || project.build?.selection?.type !== 'build') return false;
  const receipt = project.build.lastBuild?.receipt;
  const matches = (file, [offset, hash]) => file?.sha256 === hash && file.offset === offset;
  if (receipt?.device?.productId !== project.scene.productId || receipt.artifacts?.length !== benchFiles.length ||
      !benchFiles.every((file, index) => matches(receipt.artifacts[index], file))) return false;
  if (status === 'configured') return !!restoredBuild && !firmware;
  const layout = firmware?.localLayout;
  return ['ready', 'running', 'paused'].includes(status) && firmware?.source === 'local' &&
    layout?.format === 'build' && layout.segments?.length === 3 &&
    benchFiles.slice(1).every((file, index) => matches(layout.segments[index], file));
}

// The header starts the primary device. An imported source and an already
// loaded guest can both be used without a firmware URL in the saved scene.
export function deviceStartHint(options) {
  const hint = transportHint(options);
  const {status, servoBench, lapLocked} = options;
  if (!servoBench || lapLocked || (hint.disabled && status !== 'running')) return hint;
  const description = status === 'running' ? '本例不显示画面。试试左摆（L）或右摆（R），在 UART0 查看 BENCH angle 角度回报。'
    : status === 'paused' ? '本例不显示画面。点“继续”后发送指令，在 UART0 查看角度。'
    : '本例不显示画面。点“启动”后试试左摆（L）或右摆（R），在 UART0 查看角度。';
  return {...hint,description,benchOutput:true};
}

function transportHint({product, status, canLoad, busy, sessionBusy, lapLocked,
  runAfterLoad, referenceOnly, officialStopwatch}) {
  const blocked = (title, description = '', chooseFirmware = false) =>
    ({title, description, chooseFirmware, disabled: true});
  if (!product?.runtime?.board) return product?.model
    ? blocked('仅外观预览', '此设备的板级模型待实现，当前不能运行固件。')
    : blocked('资料与配置', '暂无已核验的 3D 模型与板级模拟器，当前提供产品资料。');
  if (lapLocked) return blocked('路线测试正在控制设备');
  if (status === 'loading') return blocked('正在准备设备', runAfterLoad
    ? '下载校验完成后，设备会自动启动。' : '正在准备所选固件，请稍候。');
  const serial = '此设备没有屏幕，请在串口查看固件输出。';
  if (status === 'running') return blocked('固件运行中', product.display
    ? '正在等待屏幕输出，可在串口查看运行状态。' : serial);
  if (sessionBusy) return blocked('请先结束录制或回放。');
  if (busy) return blocked('请等待当前操作完成。');
  if (status === 'paused') return {title: '已暂停', description: '点击“继续”恢复运行。'};
  if (status === 'ready') return {title: '固件就绪', description: product.display ? '点击“启动”运行已加载的固件。' : serial};
  if (!canLoad) return referenceOnly
    ? blocked('所选条目暂不可加载', '请选择其他固件，或导入本地文件。', true)
    : blocked('尚未选择固件', '从固件库选择，或导入本地文件后再启动。', true);
  if (status === 'error') return {title: '运行失败', description: '请核对固件与主控型号，并查看串口日志。'};
  return {title: '已选择固件', description: !product.display ? serial : officialStopwatch
    ? '启动后，同时长按 A+B 进入菜单，A/B 切换，点击图标进入。'
    : '点击“启动”加载并运行所选固件。'};
}
