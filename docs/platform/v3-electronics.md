# 3.0 工作台的 I²C 舵机驱动和角度测量

StopWatch Grove 实验台可把 PCA9685 和 AS5600 接到现有 ESP32-S3 硬件 I²C。连接使用 SDA G10、SCL G11 和共地。两颗芯片使用外接 3.3 V 逻辑电源，PWM 负载使用独立 V+。Grove 5 V 和内部 G47/G48 的 PMIC、IMU 等保持原有路由。硬件 I²C0 与 I²C1 访问同一组外部器件。型号与接口来自 [StopWatch 引脚表](https://docs.m5stack.com/en/core/StopWatch)。

| 元件 | 可执行行为 | 模型边界 |
| --- | --- | --- |
| PCA9685 | 16 路 PWM、MODE1/2、预分频、分相计数、全高/低、寄存器批量写入、地址别名、General Call 复位、OE | 用 25 MHz 标称内部时钟计算频率、脉宽和占空；暂不求解上电、起振、边沿和开漏模拟电平 |
| AS5600 | 地址 0x36；读 STATUS、RAW ANGLE 和默认 ANGLE，按整圈量化为 12 位；STATUS.MD 表示有效角度样本 | 按外部结构提供的角度和磁铁状态计算；保留最后有效角度，未实现校准/OTP、磁场强度、模拟和 PWM 输出 |

协议依据 [NXP PCA9685 Rev. 4 的寄存器表和输出说明](https://www.nxp.com/docs/en/data-sheet/PCA9685.pdf) 与 [ams OSRAM AS5600 DS000365 的 I²C 和寄存器说明](https://s3.amazonaws.com/snapeda/datasheet/AS5600_Ams_AG.pdf)。此处核验虚拟固件访问，无实物校准。

## 连接与运行

工作台系统配置可独立选择 PCA9685 的主地址 0x40–0x77，排除默认 All Call 0x70 及既有 Grove 设备槽 0x44、0x76。每个配置最多八个唯一实例，共用同一总线上的各器件需用不同主地址。AS5600 地址固定。未在引导前安装该实验台的场景不会收到这些地址的回复。

```js
const electronics = {
  version: 1, board: 'stopwatch', port: 'grove',
  devices: [
    { instanceId: 'pwm', kind: 'pca9685', address: 0x40, logicVoltageV: 3.3, servoVoltageV: 5 },
    { instanceId: 'angle', kind: 'as5600', address: 0x36, logicVoltageV: 3.3 },
  ],
};
```

`validateElectronics(electronics)` 生成经过校验的配置。运行 Worker 调用 `createElectronics({wasm, emu, config})`，在芯片引导前装配；它通过 `readPwm()` 取得固件输出，通过 `writeAngle(instanceId, radians, valid)` 将独立的关节位置送到编码器。会话结束前调用 `dispose()` 释放读取缓存。

`setDeviceState(instanceId, patch)` 调整连接、供电或 OE。断开会使该实例的 I²C 端点 NACK，并停止向场景提供 PWM。逻辑供电失效时，PCA9685 恢复寄存器的上电初态。单独关闭 V+ 时 I²C 与逻辑输出仍可观察，PWM 负载停止驱动。只要外部电路仍供电，客体软件重启就会保留外部芯片状态。

PCA9685 的逻辑 VDD 运行范围采用 2.3–5.5 V。AS5600 采用 3.3 V 接法和 3.0–3.6 V 范围。V+ 传给对应的执行器模型，由该模型按额定范围和载荷确定响应。硬件 I²C 路由需要引脚匹配。未实现 Grove GPIO 软件 I²C，也未计算总线并联、电缆阻容或电路短路。

## 真实固件验收

`tools/fixtures/v3-electronics-firmware` 使用 ESP-IDF 5.5.3 的实际 I²C 主控制器驱动。从 ROM 引导后，固件写入 PCA9685 0x40 的两路输出和 0x41 的一路输出，并从 AS5600 读回角度。UART 命令可以改变一条 PWM、交换控制器或引脚、探测、执行 General Call 和客体软件复位。它也会周期性打印 AS5600 数据。

```sh
# 先激活 ESP-IDF v5.5.3 的工具环境。命令只生成文件。
mkdir -p output/v3-electronics
idf.py -C tools/fixtures/v3-electronics-firmware \
  -B "$PWD/output/v3-electronics/fixture-build" \
  -D SDKCONFIG="$PWD/output/v3-electronics/sdkconfig" build
tools/wasm-build.sh
node tools/probe-v3-electronics.mjs output/v3-electronics/fixture-build \
  web/wasm/esp32sim.wasm "$ESP32SIM_ROM_DIR/esp32s3_rev0_rom.elf"
```

[验收数据](v3-electronics-qualification.json)记录真实 PWM、客体读数、引脚与地址负例、独立供电、单设备断开、持久性和哈希。硬件协议复用 [EX201](../experiments.md#ex201) 的物理路由与 [EX216](../experiments.md#ex216) 的地址及传输机制。和 [EX250](../experiments.md#ex250) 的飞行方案不同，执行器指令来自额外 I²C 芯片，角度通过独立磁编码器返回。本文实验不调整 CPU、I²C 调度或 tick 策略。固件和角度在产品力学条件下的闭环由联合仿真验收。

## 通用舵机和电机

配件库提供微型与标准位置舵机、微型连续旋转舵机，以及 6 V 和 12 V 有刷减速电机。预设包含估算的尺寸、质量、速度、力矩和电流，应用到关节时再选择 PCA9685 实例与通道。位置舵机读取单路 RC 脉宽并受关节限位约束，连续旋转舵机使用同样的脉宽控制方向和转速。

有刷减速电机通过虚拟双 PWM H 桥驱动。正转与反转接同一个 PCA9685 的两个不同通道，固件输出的占空比决定平均驱动力，Rapier 求解受载后的转速和角度。两路同时有效、频率超出范围或驱动电源断开时，模型进入滑行。一个通道可用持续高电平表示 100% 占空。驱动器采用平均模型，未校准实际电机或驱动器的开关、续流、再生制动与热特性。

为以上述固件验收正反两种输入，用同一个 ROM、WASM 和本地构建运行联合验收，附加 `--actuator-presets`。

```sh
node tools/v3-product-system-live-test.mjs --root . \
  --build output/v3-electronics/fixture-build \
  --rom "$ESP32SIM_ROM_DIR/esp32s3_rev0_rom.elf" \
  --report output/v3-electronics/actuator-presets.json --actuator-presets
```

联合仿真中，客体在 CH0 写入 371/4096 占空，微型电机达到 +0.576 rad、+1.179 rad/s。CH1 的 375/4096 接反向输入，标准电机达到 −0.335 rad、−0.731 rad/s。禁用 PCA9685 输出后两个电机均滑行，模型驱动力矩和电流归零。
