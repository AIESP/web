# 资料更新后的页面原稿恢复

页面保存格式仍有效，但场景已不符合当前资料时，工作台保留原稿，并在原有状态区显示简短恢复提示。它不会把旧 GPIO、端口 ID 或接线模式改成另一种值，也不会绕过场景验证启动旧配置。

恢复区有两个动作：导出原配置，或使用当前有效配置继续。普通 fallback 自动保存不能覆盖原稿。选择继续前，原始页面字节必须先持久归档；归档失败或保存期间发生冲突时，原稿保留。成功后恢复普通自动保存，并在“配置”菜单保留“导出保留的配置”入口。普通有效页面不显示恢复提示。

存储契约：

- `createPageStateStore.read()` 仍只返回当前验证通过的 scene/ui。
- `readRejected()` 仅返回当前 identity 的、有效保存包络但未通过当前 `validateScene` 的原稿，包含原始 raw、独立 scene/ui 副本及所在 tab/persistent 区域。同一 raw 去重，不合并不同原稿。
- `write(value)` 保持原验证，不得覆盖已检测的拒绝原稿；返回错误码 `PAGE_STATE_REVIEW_REQUIRED`，页面改用针对性恢复提示，避免泛化弹窗。
- `replaceRejected(value)` 先验证当前配置，再把各个不同原稿写入持久存储的独立、只追加记录；写入并读回核对后才替换活动配置。原稿不被重新序列化，归档没有自动淘汰。已观察到的活动配置并发变化会阻止此次替换。
- `readArchived()` 仅展示同 identity 的历史原稿，不重新将它们视为可执行场景。只追加的归档键避免多个标签页覆盖一个共用归档索引。

归档键以前一页面键加 `:rejected-pages:v1:` 为前缀，每条记录保存 version、归档时间及原始 raw 字符串。单页仍受现有 512 KiB 页面包络／JSON 深度等限制；归档新增写入总上限 2 MiB、32 条，不足时阻止替换，不静默删旧稿。归档可能含原始场景、页面状态和本机记录，应沿用已有页面保存的本地数据边界，不发送服务器。

单一原稿导出为字节一致的原页面 JSON；多份冲突原稿合为 `aiesp-original-pages-v1` 备份，其中各个 `pages[].raw` 字符串仍逐字节对应原稿。它们是供核对、修复的原始备份，不会自动配置设备或重放固件。通过现有严格验证的场景仍可经原有配置导入／导出流程使用。

例如外露针脚资料从错误 G47 改为 3V3 后：没有依赖旧针脚的场景照常恢复；显式使用该外露 GPIO47 的旧 UART 记录不会被改接，而是保留原稿供核对。目录事实、物理插合、运行路由及固件支持仍各自验证。

回归：

```sh
node --test tools/platform-rejected-page-recovery-test.mjs tools/platform-page-state-test.mjs tools/platform-i18n-test.mjs tools/platform-config-test.mjs
```

真实浏览器夹具 `tools/fixtures/rejected-page-recovery-browser-check.js` 只用于新建的任务专属浏览器及候选覆盖服务器，以内存目录更正模拟这条资料变化。它使用真实工作台的恢复按钮／配置菜单与下载，覆盖 read→fallback autosave→导出→显式有效替换→刷新后再次导出，并比较两份冲突原稿字节。它不修改中央目录或用户浏览器存储，也不构成具体产品或发布验收。

集成前还需用当前中央源码检查字典与目录，不得只检查旧品牌工作树：

```sh
node tools/platform-recovery-source-audit.mjs /path/to/current/integration/repo
```

该只读检查逐条保留当前完整英语字典，仅增加八条恢复文案；用当前中央 HTML、产品目录与 i18n 测试执行候选翻译，同时验证 app 仅有三处恢复集成，以及原页面身份与自动保存生命周期代码不变。
