# Core2 v1.1 系统仿真接口

Core2 v1.1 K010-V11 使用经典 ESP32、AXP2101、INA3221。内部 I²C 和 M-Bus 扩展接点共享 SDA G21、SCL G22。INA3221 固定占用 `0x40`，PMIC 在 `0x34`，MPU6886 在 `0x68`。两组硬件 I²C 控制器从同一对真实 GPIO 访问同一组器件。[Core2 v1.1 官方规格、引脚及版次](https://docs.m5stack.com/en/core/Core2_v1.1)

## 连接与供电

| 对象 | 电气路径 | 仿真行为 |
| --- | --- | --- |
| Servo2 M014-B | M-Bus G21/G22，拨码 A0/A1/A2 为 0/1/0，地址 `0x42` | 复用 PCA9685 的 12 位计数、MODE1/MODE2、PRE_SCALE `0xfe`、从 `0x06` 开始每通道四字节。固件写寄存器产生 PWM，逻辑供电、OE 和负载供电分开。 |
| RS485 右路 | Core2 Port A G32 TX、G33 RX 至 U094，115200 8N1 | 真实 UART FIFO 和 GPIO 矩阵，独立半双工总线。Stackoma V6 接 W1/ID1 与 W4/ID4。 |
| RS485 左路 | Core2 M-Bus G14 TX、G13 RX 至另一只 U094，115200 8N1 | 独立地址域。Stackoma V6 接 W2/ID2 与 W3/ID3。 |
| 姿态 MPU6886 | 内部 I²C `0x68` | 使用既有数字寄存器模型。Stackoma V6 的实际底盖已移除，装配指定 U095 与双向电平转换。仿真读到的同址芯片标识及姿态样本只覆盖数字兼容路径。 |

Servo2 的 PCA9685 从 M-Bus 取 3.3 V。模块自身 J1 输入允许 6–12 V，两个 5 V 舵机组各自降压。Stackoma V6 从保护后的 12 V 母线经 F15、9 V 降压、Servo2 J1，再经系统 5 V 向 Core2 供电。舵机红线在 Servo2 一侧退出，四腿和双手由左右独立 6 V 稳压域供电，Servo2 只传 PWM 与参考地。两只 U094 另有 5 V 供电。四只 Roller485-Lite 分支取 12 V，厂家 PWR485 允许 6–16 V。[Servo2 资料和供电](https://docs.m5stack.com/en/module/Module13.2_Servo2) · [PCA9685 寄存器资料](https://www.nxp.com/docs/en/data-sheet/PCA9685.pdf) · [U094 官方资料](https://docs.m5stack.com/en/unit/Unit_RS485-ISO) · [Roller485-Lite 官方资料](https://docs.m5stack.com/en/unit/Unit_Roller485-Lite) · [Stackoma V6 装配资料](https://stackchan-v6-assembly.zhuzhe1983.chatgpt.site/)

## Roller485-Lite

V1 协议用小端整数，目标速度为 RPM × 100，电流限值为 mA × 100。请求无前导字节。回复带 `AA 55`，CRC-8/MAXIM 采用 `0x8c` 反射形式、初值零，前导字节不参与。读请求为 4 字节，读回复为 20 字节。速度模式、目标和输出开关请求各 15 字节，回复各 17 字节。错误 CRC、超长或不支持的命令、未连接的地址不会产生回复。[官方协议 V1](https://m5stack.oss-cn-shenzhen.aliyuncs.com/resource/docs/products/unit/Unit-Roller485/Unit_Roller485_RS485_Protocol_V1_20240905.pdf) · [厂商解析器源码](https://github.com/m5stack/M5Unit-Roller485-Internal-FW/blob/7216b24a264ee406c5c02942a7fe9b3cdaba732b/code/Unit-Roller485/Core/User/rs485/rs485.c)

| 请求 / 回复 | 语义 |
| --- | --- |
| `0x00 / 0x10` | 电机输出开关 |
| `0x01 / 0x11` | 速度模式 1 |
| `0x20 / 0x30` | 设定速度和电流限值，回复为写入结果 |
| `0x40 / 0x50` | 实际速度、机械角度（0.01°）、电流、模式、状态和错误码 |
| `0x41 / 0x51` | 端电压（0.01 V）、标称温度及速度模式的默认状态字段 |

运行器把真实固件的目标交给系统仿真，轮角、角速度和电流从物理引擎回写。没有物理反馈的电子测试以静止读数验证协议。动力输入低于 6 V 时轮端停止通信并重置输出，恢复正常电压后保持禁用。通讯断开时轮端可继续保持供电及上次指令，两个作用必须区分。轮端温度、RS485 终端/隔离、电平转换、启动电源动态以及硬件失联停车仍需独立验证。Roller485 的 Grove I²C `0x64` 以及其余控制模式不在这个速度模拟子集内。[厂商电流与角度换算](https://github.com/m5stack/M5Unit-Roller485-Internal-FW/blob/7216b24a264ee406c5c02942a7fe9b3cdaba732b/code/Unit-Roller485/Core/User/sys/mysys.c)

## 配置与复验

在项目启动前选择 `board: "core2-v11"` 和 `port: "mbus"`，PCA9685 放在 `electronics.devices`，每个轮端放在 `electronics.rs485`。轮端类型为 `roller485-lite`，`port` 为 `port-a` 或 `mbus-uart`。`address` 范围为 0–255，同一端口不可重复。实例名用于项目模型绑定，地址用于真实总线分发。运行快照的 `pwm` 与 `drive` 分别给出波形和轮端指令/反馈。项目可以为每路执行器绑定独立电源。旧配置默认未装入任何新增设备。

```sh
# 先激活 ESP-IDF v5.5.3。
mkdir -p output/core2-system
idf.py -C tools/fixtures/core2-v11-system-firmware \
  -B "$PWD/output/core2-system/idf" \
  -D SDKCONFIG="$PWD/output/core2-system/sdkconfig" build
# 先构建待测 WASM，再用已准备的经典 ESP32 ROM。
node tools/stackoma-v6-electronics-live-test.mjs --root . \
  --wasm web/wasm/esp32sim.wasm --rom "$ESP32SIM_ROM_DIR/esp32_rev300_rom.elf" \
  --build output/core2-system/idf --report output/core2-system/electronics.json
```

该验证使用真实 ESP-IDF 驱动从 ROM 启动。断开错误针脚、波特率或地址时，固件必须读不到设备；电源测试从对应实例分别切断。机头 K151 与底盘的设计通信是 ESP-NOW，加密、信道和无线链路属于独立验收。本接口只接底盘外设。[ESP-NOW 官方资料](https://docs.espressif.com/projects/esp-idf/en/stable/esp32/api-reference/network/esp_now.html)
