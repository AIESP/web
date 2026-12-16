// The header starts the primary device. An imported source and an already
// loaded guest can both be used without a firmware URL in the saved scene.
export function deviceStartHint({product, status, canLoad, busy, sessionBusy, lapLocked,
  runAfterLoad, referenceOnly, officialStopwatch}) {
  const blocked = (title, description = '', chooseFirmware = false) =>
    ({title, description, chooseFirmware, disabled: true});
  if (!product?.runtime?.board) return product?.model
    ? blocked('仅外观预览', '此设备的板级模型待实现，当前不能运行固件。')
    : blocked('资料与配置', '暂无已核验的 3D 模型与板级模拟器，当前提供产品资料。');
  if (lapLocked) return blocked('绕圈测试正在控制设备');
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
