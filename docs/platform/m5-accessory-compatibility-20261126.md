# M5Stack 配件兼容、连接与模拟方案

审计日期：2026-11-26。范围是官方商店 Unit、For Stick、For Stack、For Atom、For Chain 五个当前分类。五类分别有 170、23、72、33、18 个商品 listing，共 316 个；listing 不等于独立配件 SKU，部分含多规格选项、完整主控套件或无电子器件的结构件。当前分类未出现的旧产品保留，不能据此认定停产。

逐项资料见 `research/m5-accessories-20261126-unit.json`、`research/m5-accessories-20261126-expansions.json`；供网页及其他 agent 使用的精简索引见 `web/platform/catalog/accessory-audit.json`。记录区分实际抓取来源和只发现的原理图、尺寸图、驱动、结构文件链接，抓取时间与 SHA-256 不由清单更新时间代替。关键词发现不作为已核实接口或地址。

## 判断兼容的顺序

| 层次 | 必须核对 | 不能据此推断 |
| --- | --- | --- |
| 机械 | 连接器型号、键槽、插合视图、主机与底座空间、堆叠厚度 | 同品牌、同系列、同样四针就能插或堆叠 |
| 电气 | 逐针映射、电源方向、供电范围、逻辑电平、上拉、电流预算 | 红线 5V 表示信号也耐 5V |
| 协议 | GPIO 输入/输出、ADC、I²C、UART、SPI、Chain 等；地址、速率、版本 | Grove 就是 I²C；换线能转换协议 |
| 资源 | 同一 GPIO 的驱动者、复用功能、活动地址、片选、上游总线 | Hub 增加 GPIO 或自动消除地址冲突 |
| 软件 | 该 SKU/版次的寄存器和驱动，实际主机板型路由 | 同系列型号、3D 模型或源码存在即固件兼容 |
| 验证 | 客体外设寄存器和实际输出、供电/拔插/复位；另做实机验证 | UI 参数变化、连线动画或输入回执即行为通过 |

兼容结果为 `compatible / incompatible / unknown`，与 `simulationSupport` 独立。缺少证据显示 unknown；未实现客体路由显示 unavailable。当前规划器不向正在运行的客体挂载未知器件。

## 接口家族

| 家族 | 连接方式 | 兼容处理 |
| --- | --- | --- |
| Unit Grove / HY2.0-4P | 黑/红/黄/白只是线色身份；具体信号逐 SKU 核对 | I²C、UART、数字、模拟、电源及 USB 变体分开；主机 GPIO 矩阵按版本登记 |
| Stick HAT | 专用 8P 排针及机械安装 | 每个主机与 HAT 配对核对针位；不推断多个 HAT 可直接叠加 |
| Stack M-BUS | 2×15、2.54mm；某些模块提供穿透连接或 DIP 重路由 | 固定机械位置不意味着所有 Core 的 GPIO、内部占用和电源相同；每层累计资源与电流 |
| ATOMIC / Atom 底座 | 底部排针、Grove 或组合结构 | Atom、AtomS3、S3R 各自针图；不得按“适合 Atom”继承全部型号 |
| Chain | 带方向的 HY2.0 UART IN/OUT，节点 MCU 逐跳处理 | 单主、多节点、枚举/UID/心跳/请求响应路由；不同主控的两个 UART 是两条独立链 |
| Qwiic | JST-SH 1mm、3.3V I²C | 与 HY2.0 需要明确接线的适配器；被动线不升降压。Grove 数字/模拟/UART 配件不能因此变为 Qwiic I²C 从机 |

跨品牌按接口与电气条件判断，不以品牌作白名单。输入输出方向以相连的两端各自为参照，例如主机 TX 接配件 RX。模型插口坐标、沿局部 X 的物理针序和电气网表是不同数据；有网表而缺少三维针向时，可以保留规划分析，但禁止显示已插好的真实 3D 线缆。

StickS3 的 HAT2 16P 与旧 Stick HAT 8P 分开处理。ATOMIC / HAT 的新增接口浏览声明只覆盖官方资料精确对应的 C008、C008-B、C123、C124、C126 五款 ATOMIC 主机及 K016-C、K016-P 两款旧 HAT 主机；其余变体不从系列名称继承。M-BUS 按精确 SKU 的官方资料或既有独立版次的 30 针图登记，Core2 v1.3 等已有针图保持原值，不用旧模板替换新版 GPIO。物理接口声明不扩大客体路由，也不替代具体底座的禁配、供电与 GPIO 检查。

## 必须分别实现的拓扑

| 配件/电路 | 已核对事实 | 模拟方案 |
| --- | --- | --- |
| U006 被动 Hub | 四线并联，一个上游、三个下游；不增加 GPIO | 共享导线网；不同 I²C 地址可并联；同一输出线多驱动拒绝；允许独立信号分别使用 |
| U040-B-V21 PaHub v2.1 | PCA9548AP，6 个引出通道，默认 0x70，DIP 可设 0x70–0x77 | 客体写通道位图后决定哪些分支可见；同地址分支只有互斥选通才隔离，多通道同时开通需重新判争用；mux 自身地址计入上游 |
| U041-B PbHub v1.1 | STM32F030F4P6，I²C 默认 0x61，可配置；6 组 Port B，内部固件 v1/v2 不同 | 实现 MCU 寄存器命令，再驱动远端 GPIO/PWM/ADC/Servo/RGB；不能当透明 I²C Hub |
| U148 Grove2Grove | 5V/1A 电源开关与电流测量；黄 PWR_EN，白模拟电流输出 | 电源域门控、负载电流与 ADC 传递曲线；不能作为信号透传分线器 |
| U151 TypeC2Grove | USB-C 注入 5V；输入红线 NC，输出红线为 5V | 明确隔离主机供电与注入源；逐针路由；不能把两个电源直接并联 |
| U212 ChainBUS | STM32G031；IN 黄 UART1_RX/白 UART1_TX，OUT 黄 UART2_TX/白 UART2_RX；上口可配置 Unit I²C/GPIO/ADC | 方向性帧处理、UID/枚举、心跳及上口协议桥；不能按并联铜线模拟 |
| U210 Chain Blank / U211 Chain Mount | 双口同名网被动串接；U210 默认 R1/R2 两只 0Ω 跳接装入，U211 固定旁路 | 单出口保留上游导线与电源；无 MCU、不占 Chain 节点 ID、不重生成信号；外部逐色插合视图仍未核实，不开放已连接 3D 线缆 |
| U223 Servo2 Chain | UART Chain 型，与 U222 I²C Servo2 为不同 SKU | 独立节点协议与舵机输出；不继承 U222 地址或固件结论 |

多层连接统一为有限有向图：主控端口、配件实例和带端口身份的连接边。每个实例保留独立参数、硬件版次、电源域和状态。重复插口、循环、失联上游、超出数量/深度上限先于总线执行拒绝；不能因为对象在 3D 中相邻就自动连接。

`connection-topology.js` 为规划与验证层。被动 Hub 递归合并明确声明的 pinMaps；I²C mux 保留通道域；Chain 保留各跳域。此层的通用图能力不扩大现有 `accessory-routing.js` 的真实板级模拟能力。后续逐器件接入时，必须将同一经过校验的路由用于工作台、mini、agent API、录制和分享，不能建立一条仅让界面看起来工作的旁路。

Chain 官方协议规定单主、逐跳转发，主机后第一个节点 ID 从 1 开始，请求逐跳 ID−1、响应 ID+1；1Hz 心跳连续失败 3 次判断下游离线。协议模型还需明确超时、枚举变化、热插拔和内部固件版本。A154 Return 是侧面回转连接件，不是终端电阻。它与 A155 Bridge 只在有依据的装配方向使用。

## 已发现的版本与资料冲突

| 条目 | 处理 |
| --- | --- |
| U025 Dual Button | Docs 给 48×24×15mm，商店给 48×24×8mm；分别保留，不非均匀拉伸 CAD 掩盖差异；两信号分别为红/蓝按钮 |
| U010 ToF | 商品曾链接 U172/VL53L1X；已另取精确 U010/VL53L0X 资料。旧来源收据保留，其电气、量程、CAD 与模拟事实不继承 |
| U200 INA226-10A | 商品文档曾指向 U200-1A。精确 10A 版为 5mΩ 分流、0.32mA 分辨率，不能沿用 1A 版 80mΩ/32µA 换算 |
| U144 Key | 还有 LED DIN，不能作为单信号纯按钮；官方厚度来源也不一致 |
| ATOM TF Card Kit | 商店 K044 与链接 K043 不一致；禁止直接继承该链接产品针图 |
| A130 PortABC | 商店明确列出的 Atom/AtomS3 型号范围不能自动扩大到 S3R |
| A151 Atomic Battery Base | 与 Voice Base/Atom Voice 搭配存在切断针脚要求；供电与电池电压读取分开 |
| A180 StackChan Body | 官方 App 仅支持原装 StackChan Core，不能继承到 CoreS3/SE/Lite |
| T001 TailBat | Grove 尾插与信号透传；不是普通 ATOMIC 9P 底座 |
| U174-B CamS3-5MP | Docs 正文说原生 USB D+/D−，表头却为 UART PORT；保留冲突，不按表头启用 UART |
| U220/U221 | PoE-P4 的专用 24P FPC CSI/DSI 扩展，不按 Grove 接入 |
| C160 Chain Captain | 官方针图与原厂程序 UART 对应存在差异；已有主控知识记录保持冲突，不自动启用外部路由 |

## 3D 与行为交付

优先精确 SKU 的厂家 CAD，固定提交、许可和原文件 hash。打印排版重复件、壳体单件与完整装配分开辨认；单位只做有依据的转换，装配只做刚体变换。缺少板级 CAD 时保留带 UNKNOWN 的主板占位。照片纹理只覆盖对应可见表面，避开孔洞、插口和立体元件，不用宣传屏幕冒充固件 framebuffer。原色、金色和紫透分别检查材质；来源照片不随外壳改色。

每批恰好五件新增配件，保留本批的上一个 tree、完成 tree、文件 SHA-256 和依次应用的说明。第一批包含共用规划基础。后续补丁是 `git diff --binary --full-index <上一批> <本批>`，不重复前批内容；必须从干净基线顺序应用并核对最终 tree。商品审计数、模型入库数和客体行为支持数分别统计，不能把 316 条盘点写成 316 件已模拟。

本轮 U025 v1.1 与 U023 已接入 StopWatch Port A 的数字稳态子集，可直接连接或经有界 U006 祖先路径：双按钮对应红 G10 / 蓝 G11，继电器由真实 G10 推挽与 Grove 5V 决定理想 COM–NO/NC。其他主机、任意引脚与模拟波形不继承。扩展后的26项真实客体检查（原20项＋新增6项）包含两层三Hub的U023/U027分支；八层仅为软件限额，不能推广为所有配件组合或八层实物验证。实现、真实客体、负例与性能边界见 `unit-gpio-runtime.md` 和 `unit-hub-runtime.md`；浏览器及实机仍未验收，回放 `bitExact=false`。

行为验收按具体型号补齐：正确/错误引脚、I²C 错地址及重复地址、Mux 通道位图、UART 方向/速率、断电与再上电、拔插、客体重启、平台重启、录制与分享。未执行对应客体程序或实机测试时明确保留未验证。

## 官方入口

- [Unit](https://shop.m5stack.com/collections/unit)、[For Stick](https://shop.m5stack.com/collections/for-stick)、[For Stack](https://shop.m5stack.com/collections/for-stack)、[For Atom](https://shop.m5stack.com/collections/for-atom)、[For Chain](https://shop.m5stack.com/collections/for-chain)
- [M5Stack M-BUS 兼容表](https://docs.m5stack.com/en/compatible_stack)、[M-BUS 与 DIP](https://shop.m5stack.com/blogs/blog/understanding-m5-bus-and-dip-switches-a-practical-guide-for-m5stack-modules)、[Chain Bus](https://docs.m5stack.com/en/arduino/projects/chain/chain_bus)
- [SparkFun Qwiic 规范介绍](https://www.sparkfun.com/qwiic)、[Qwiic Adapter](https://learn.sparkfun.com/tutorials/qwiic-adapter-hookup-guide/all)

逐条具体来源及是否实际抓取，以本次审计 JSON 为准；本说明中的规划不授予实机刷写许可，也不改变现有固件验证结论。

精确 SKU 纠正以 `research/m5-accessory-source-identity-overlays-20261126.json` 为准；原始来源、替换来源和阻止继承的事实分别保留。U210/U211 内部网表与原理图收据见 `research/m5-chain-passive-netlists-20261126.json`，不以内部网表代替外部线缆插合证据。
