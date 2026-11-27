# 电量与外接电源注入

主工作台和 mini player 共用 `power-environment` 输入、场景和录制通路。配件区的“电池与外接电源”可在启动前保存初值，运行中可调整电量、电池连接、外接电源和充电状态。外接电源勾选会填入 5 V / 有效；高级设置允许分别改变电压、电流与有效标志。

| 当前支持 | 客体读取路径 | 支持边界 |
| --- | --- | --- |
| M5StickC K016-C、M5StickC Plus K016-P、TLite K126 | AXP192 `0x34` 电池/VBUS ADC 与状态寄存器 | 保留客体 ADC 使能、采样周期和充电使能；百分比只是电压快捷设定，电流未接寄存器 |
| XiaoZhi Card K146 | SDA2/SCL1，AW32001 `0x49` 配置/充电状态，BQ27220 `0x55` 电压、SOC、容量、有符号电流 | 电池不存在时 gauge NACK；客体 charger-disable/shipping 位门控充电；默认虚拟电池 4.1 V、88%、300 mAh、零电流 |
| 其余产品 | `capabilities().environment.power.available === false` | 已有 AXP2101、IP5306、其他 gauge 或分压 ADC 模型不等于已接入此输入；逐板确认供电/测量路径后再开放 |

百分比快捷设置使用明确的线性参考：K146 为 3.4–4.2 V，AXP192 Stick 为 3.2–4.2 V。它不是电池化学模型。高级设置可让 Gauge SOC 和电压独立变化；小智源码按电压及移动平均计算 UI 电量，因此固件显示未必与注入 SOC 相同。电流为正表示充电，负表示放电；没有自动耗电、积分计量、模拟充电时间或寿命估计。

```js
await espTester.input({
  type: 'power-environment',
  batteryVoltageUv: 3600000, batteryPresent: true,
  batteryLevelPercent: 25, batteryCurrentUa: 128000,
  vbusVoltageUv: 5000000, vbusPresent: true, vbusValid: true,
  charging: true,
});
const state = await espTester.observe(); // powerEnvironment 是输入状态，不是固件测量回执
```

电压单位 µV、电流单位 µA，全部为整数。电压范围：电池 0–5 V、VBUS 0–7 V；SOC 0–100%；电流 ±10 A（gauge 转换为有符号 mA）。不对矛盾输入作静默修正：例如没有外接电源时要求充电，寄存器仍按供电和 guest 使能门控。

`scene.environment.power` 保留初值，`reset()` 恢复此初值，运行调整通过录制/回放保留，不改写初值。分享延续现有 scene / recording 格式。原来仅含六个电压/标志字段的场景和录制仍可导入；新增 SOC 默认 88%，电流默认 0。输入只进当前设备，产品切换不会将其串到未适配的板。

## K146 启动问题

固定官方板源码 `44aa2f2b` 的 `InitializeCharger` 会反复读写 AW32001；先前未挂该设备，因此每次产生 NACK。`StartUp` 中 `guage_->detect()` 只 probe BQ27220 地址 `0x55`，先前必然 NACK，从而进入“电池未检测到，准备深度睡眠10秒”。当前模型实现这两个具体地址，未隐藏错误文本或绕过固件分支。默认镜像随后暴露 ES8311 缺口并触发 codec 初始化 assert；已复用项目现有 ES8311 `0x18` 控制寄存器模型，正确地址可初始化，`0x19` 及未支持寄存器仍 NACK。没有因此宣称音频 PCM 已接入。

官方默认为 M5Burner `1897200000000002463` / version `1897300000000005416`（v1.9.4，`47f666abe3b7ab5b8610a4ab94ce0cba.bin`）。直连下载 API 返回 `HTTP400 BURN_CAPTCHA_INVALID`、官方 GitHub 无 Releases；之后复用项目已有本地 Tesseract Worker 和官方 CAPTCHA 客户端验证成功，取得精确镜像，SHA-256 为 `4a2a36924c1a9305704ebb52f51ccc30783a2f82ff9f65fe3fb8aa3cde3c4abd`。客体实报 version1.9.4、ESP-IDF v6.0-dev、编译 Mar7 2026；正常电池路径进入应用及 codec 初始化并刷新显示。完整助手仍受 ML307/网络等未实现部分限制，保留 `trial / simulationVerified:false`。

日志中 EPD `swap_xy` / `mirror` 是面板驱动未提供对应回调的返回；日志之后仍初始化触控和字体，不能据此认定是当前深睡原因。RMT GPIO0 警告、音频 PCM/SD NAND/4G/网络及完整应用仍需逐项验收。新增电源模型没有改变这些范围。

## 来源与验证

- [固定子模块与哈希](evidence/xiaozhi-card-power-20261127/sources.json)：父树 gitlink 对应 charger `800b3bb7`、gauge `fcfbe288`，与当前 HEAD 恰好相同；未使用未固定的主分支代替。
- [实际 WASM 客体寄存器结果](evidence/xiaozhi-card-power-20261127/runtime.json)：作者编写的 LX7 SRAM 诊断运行在生产 Worker/WASM，输出每次真实读取的电压/SOC/电流/充电状态。含断电池、接回、低电、正负电流和 reset；不是原厂固件验收。
- [精确默认固件电源分支](evidence/xiaozhi-card-power-20261127/factory-runtime.json)：正常电池、低电充电等待、运行中电压/电流恢复、缺电池原始睡眠分支。默认应用的后续网络与完整交互不在通过范围。
- 原生 `vameter_xiaozhi_card` 从 LX7 指令触发 I2C MMIO，验证正确/错误路由、共享 reset、电池移除、Gauge 数值与codec 身份与错误地址。
- 浏览器实际操作百分比与充电控件，等待相应 guest UART 数值。平台 API 的 `queued` 只代表排队，不能单独作为固件已读取的证据。
- BQ27220 复用原 S31 协议实现；S31 原先 3.9 V、80%、1000 mAh fixture 保持，新增 K146 则使用本板容量和统一外部输入。没有增加每 tick 的电源轮询。

完整测试范围、CPU 对照、源码与构建输入哈希见[验收记录](evidence/xiaozhi-card-power-20261127/README.md)。共享主机样本只报告观察值，不作提速或零回归结论。
