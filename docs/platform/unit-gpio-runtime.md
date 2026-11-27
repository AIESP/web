# U025 双按钮与 U023 继电器的真实 GPIO 子集

仅 M5Stack StopWatch 的 Grove Port A 接入这两个精确行为模型；其他主机、Qwiic 转接和任意 GPIO 重映射不继承本次验证。当前有界U006路径最多八层，扩展后的26项生产客体检查（原20项＋新增6项）包含两层三Hub的U023/U027场景，见[Hub增量验证](unit-hub-runtime.md)。初始20项检查的历史范围保留；八层软件限额不等于所有配件组合、八层实物或协议均已验证。连接规划器的通过也不等于客体已经运行。

| 配件与模型 ID | 已核对的电气连接 | 可观察行为 |
| --- | --- | --- |
| U025，`gpio-dual-button-u025-v11` | 官方 v1.1 原理图两路各 10 kΩ 上拉至 VCC、20 kΩ 下拉至 GND，按下接地。黄线红键 → G10，白线蓝键 → G11 | 5 V 供电释放约 3.33 V，数字读取高；按下低；断电时两路低；拔出后释放外部驱动，由真实 guest GPIO 拉电阻决定 |
| U023，`gpio-relay-u023` | 官方未标版次的 UNIT-RELAY 原理图：黄线 Din，经 1 kΩ 驱动 SS8050，10 kΩ 下拉；白线 Ain 悬空。5 V 线圈，续流二极管，SPDT | 仅正确 G10 推挽 GPIO 高电平且有 Grove 5 V 时吸合；吸合 COM–NO 接通，释放 COM–NC 接通；拔插和供电改变会重算 |

来源链接、原始 PDF 哈希、抓取时间及 ESP-IDF v5.5.1 寄存器定义见 [sources.json](evidence/m5stack-unit-gpio-runtime/sources.json)。U025 的支持范围是该 v1.1 图；U023 的图没有独立板次标记，不能据此识别所有实物批次。原理图中 U023 J1.1 的短桩是 NC，并没有连到 J1.2；不能把 PDF 文字位置抽取当作电路连线。

这两个模型复用既有真实 GPIO 输入/输出和 M5PM1 电源链路。继电器状态来自板级硬件观测；前端没有“吸合”输入，也不会把用户点击转换为线圈状态。IO_MUX、矩阵信号、输出使能、反相和开漏配置都参与判定。错误引脚、非 GPIO 矩阵路由、错误 IO_MUX 或开漏高释放都不能使此模型吸合。当前仅推挽 GPIO 驱动，LEDC/RMT/UART 等外设输出不驱动该理想继电器；外部源、外接负载求解、继电器输入电阻的 GPIO 读回、电弧、触点抖动、线圈电流及机械动作延迟没有模拟。U025 采用数字稳态，未模拟 RC 延迟、抖动或模拟电压争用。

M5PM1 的 `PWR_CFG[3]`、`HOLD_CFG[6]` 和关机命令控制 Grove 5 V。实际 guest 复位保留物理按钮按住状态，GPIO 寄存器复位会清除继电器旧驱动。平台 `reset()` 按既有合同重建默认连接并释放所有按钮。断开任一 U006 上游会使整个后代树失去有效连接；重连时按钮释放，继电器从当前 guest 引脚重新取样。U006 只是四线并联，U023 G10 可与 U027 G11 共存；U025 占用两根信号线，不能再并接另一信号驱动。重复插口、同线争用、循环和超过八层 U006 的路径仍拒绝。相同 G10 上并联多个继电器等 GPIO 扇出不在当前实例路由范围，电气规划兼容不会自动放宽此限制。

API 输入沿用语义按钮与插拔：

```js
await espTester.input({type:'accessory-button',accessoryId:'dual',id:'red',pressed:true});
await espTester.input({type:'accessory-button',accessoryId:'dual',id:'blue',pressed:true});
await espTester.input({type:'accessory-button',accessoryId:'dual',id:'red',pressed:false});
await espTester.input({type:'accessory-connection',accessoryId:'relay',connected:false});
const state = await espTester.observe();
// U025 accessoryInputs.pressed = {red:false, blue:true}
// U023 accessoryOutputs[].relay = null until genuine board observation arrives.
// Then: {connected,powered,drivenHigh,energized,contacts:{comNo,comNc}}
```

`capabilities().input.accessories` 分别公布 U025 `controls:['red','blue']` / `pins:[10,11]` 和 U023 无按钮 / `pin:10`。行为启用还需要精确 catalog 模型 ID；本次验证脚本注入测试目录以便先验证运行，再推广共享目录。旧 WASM 没有继电器观测字段时保持未知，不从前端接线状态推断。

U025 的实际厂商模型已有两个独立圆柱按钮。运行接入只在现有蓝色和红色 cap 上登记不同语义控制，不添加覆盖壳体的 hitbox，也不改几何、尺寸或材质。真实 Three 近端射线命中两 cap，背壳和两键间隙不触发；拔出或无真实路由时没有可运行控制。主界面和嵌入页共享这组控件与继电器状态文字。

复现与证据：

```sh
XTENSA_GCC=xtensa-esp32s3-elf-gcc tools/fixtures/unit-gpio-firmware/build.sh
tools/wasm-build.sh
node tools/probe-unit-gpio.mjs --build tools/fixtures/unit-gpio-firmware
node --test tools/platform-unit-gpio-test.mjs tools/platform-unit-gpio-view-test.mjs
```

内部 fixture 是实际交叉编译的 freestanding Xtensa 应用，以真实 S3 mask ROM、项目保留的 ESP-IDF 5.5.1 bootloader/分区表启动；它通过 MMIO 读 GPIO、驱动 GPIO、GPIO bit-bang 写 M5PM1、UART 报告读值及 RTC 系统软件复位。它不运行 FreeRTOS/Arduino，不能被当作这些库或公开产品固件的完整兼容认证。两种应用只在启动时是否由 guest 使 G10 输出高电平上有区别，以验证回放中的线圈输出。构建源、编译器包哈希、固件/ROM/WASM 哈希和真实输出见 [guest.json](evidence/m5stack-unit-gpio-runtime/guest.json)。20 个闭环检查通过，包括两键同时按住、供电、暂停释放、拔插、Hub、两类复位，以及继电器开漏、矩阵、IO_MUX 负例。U025 六事件与 U023 四事件回放都完成；U023 用例逐步等待真实接点状态并保持至少1个guest秒，以跨过250ms墙钟周期观测窗口。继电器真值序列为 `true,false,true,false,true`；两次回放的 `bitExact` 均为 **false**，只证明已记录的行为结果，不声称周期逐位相同。

fixture 开发时保留的负结果：只有 IRAM/DRAM 段的初版在 IDF bootloader 内 `0x403cdb9d` 中止；增加映射段后，DROM/IROM 共用页索引的错误布局导致 `LoadProhibited`（`PC=0x40380045`、`EXCVADDR=0x3c010000`），并输出擦除字节。最终布局使用 DROM page2 / IROM page0，并使 DRAM 栈的 IRAM 别名避开代码；修正后的真实 ROM 启动才计为通过。

真实浏览器 UI 验收尚未完成：共享预览被另一任务占用，正式私有站点在 CUA 显示登录墙。没有替换别人的预览或绕过预览设施。真实 Worker/WASM、真实 Three 几何与平台 API 检查已经完成，但不能替代浏览器指针交互或最终画面的验收。

CPU 与关闭路径：新增 GPIO 查询/硬件观测在写引脚或冷输出刷新处运行；未修改指令执行核心、总线 tick 或调度器。既有 StopWatch `advance_to` / `take_edges` / 电源同步增加了 U025 的惰性 `Option` 检查，启用时维护双通道；未接入 U025 时不扫描两条空通道，最后一通道拔出会释放容器。没有新增每 tick 外设轮询。

原始未固定 CPU 的三个 30 秒 hello 组分别为 S3 +57.11%、C3 −6.31%、C6 +13.20%；S3 固定 CPU0 的三对组为 +7.53%，后续五对为 −1.07%。这些历史样本均保留，不能挑一个数字证明无回归。它们实际构造 `NoBoard`，没有覆盖 StopWatch 双键分支。Pocket Tank 的两次 30 秒 warmup 工作完全相同，但耗时 176/210 秒；终止后未将 warmup 当作测量对。固定 CPU 的 200M 指令前缀三对为 +3.52%，只覆盖该前缀。最终真正构造 StopWatch、未注册外部配件的 20M 指令前缀三对为 −0.114%，所有工作和串口输出相同；短窗口和共享负载不足以证明完整工作负载的零开销。完整数值、板型、二进制/来源哈希和负结果见 [CPU 记录](evidence/m5stack-unit-gpio-runtime/README.md)。

回放取证修正：短 guest 间隔会因录制/回放主机速度不同而被 250ms 墙钟硬件发布合并。独立真实 WASM run 边界读取证实四个连接效果齐全，而生产周期事件可只见三态；修订只改变 probe 的可观测状态保持和失败取证，未改变生产 replay/Worker，也未放宽五态检查。[负结果、因果边界与诊断源](evidence/m5stack-unit-gpio-runtime/replay-observation/README.md)。
