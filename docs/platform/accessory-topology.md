# 配件连接拓扑规划合同

`web/platform/connection-topology.js` 的 `analyzeConnectionTopology(plan)` 用于检查有来源的接线计划。它不改场景、不添加客体外设、不发送 GPIO/I²C 数据，也不放宽 `accessory-routing.js` 中已经验收的路由。3D 插接、目录存在、接口外形和品牌都不能证明运行能力。

所有输入是调用方提供的结构化事实；本函数不会从产品名推测协议、线序、地址或电压，也不会联网确认来源内容。调用方须先核对对应 SKU、硬件版次、接口视图和原理图，并保留实际抓取记录。规划结果不是硬件电路安全认证或实机验证。

## 输入

```js
analyzeConnectionTopology({
  host: {id: 'host', ports: [...]},
  nodes: [{id: 'instance-id', definition: {id: 'catalog-id', ports: [...], device: {...}, bridge: {...}}}],
  edges: [{id: 'cable-id', from: {nodeId: 'host', portId: 'port-a'}, to: {nodeId: 'instance-id', portId: 'in'}, adapterId: 'optional-adapter'}],
  adapters: [...],
  sources: [{id: 'source-id', url: 'https://manufacturer.example/document', ...retainedFetchReceipt}],
  simulationRoutes: [{nodeId: 'instance-id', hostPortId: 'port-a', viaNodeIds: [], status: 'partial'}],
  limits: {maxNodes: 32, maxEdges: 64, maxDepth: 32}
})
```

`nodes` 是配件实例，不能用 catalog ID 代替实例 ID；同型号允许多次出现。`definition.device` 和 `definition.bridge` 可同时存在，例如一个 I²C 多路器自身占用上游地址，并向下游转发。只保留模型、尚无电路事实的条目可以提交草稿，但结果为 `unknown`。

目录生成器会给尚无独立电路合同的已建模配件补充 `coverageDraft`，并为目录明确声明的外部扩展口创建稳定的 `产品ID:physical-draft` 主机配置。原始接口针表完整保存在 `interfaceAudit`，供后续逐项核对；草稿的实际 `pins`、供电参数和协议映射仍为空。原始接口记录、3D 模型或目录支持标签均不构成固件配置。已核对的电路合同优先保留；DIY 打样板不纳入新增独立模型目标。

只有人工审阅字段明确标记外部 `Chain UART cascade` 的型号才会补充单入口、单出口 Chain 草稿，内部器件 UART 或名称关键词不触发转发。缺少逐端网表时不创建 `pinMaps`，不据此绘制已连接线缆或挂载客体。其他品牌明确声明的 Grove/Qwiic/扩展针排也可进入物理接口草稿；电气兼容性继续由逐线事实决定。

ENV-III U001-C、CO2 U103、CO2L U104、ENV-Pro U169 和 MQ U199 已分别核对外部 I²C 针色、地址、标称 5 V 供电与图纸上拉记录，条目存在时生成器读取对应知识事实并校验固定合同。U103/U104 同占 `0x62`；U001-C 的 QMP6988 占 `0x70`，会与默认 `0x70` PaHub 自身冲突，即使各下游出口互斥也不能消除该地址冲突。记录中的上拉电压不被当作完整收发容限，5 V 模块也不被默认允许由 3.3 V Qwiic 供电。模块协议输出、客体传感器读数、机械 pin1 方位和并联上拉/功耗仍待独立实现或核对。

### 每个实例的地址档位

I²C 器件可声明 `device.addressesComplete: false`，表示 `addresses` 只包含已确定的固定占用，还有未选择的地址档位。分析结果保持未知，同时继续检查已知固定地址和 SDA/SCL 的驱动冲突；缺少完整地址不能掩盖已经确定的冲突。字段省略时沿用原合同；显式提供时必须为布尔值。

已单独审阅的五个型号使用各自的真实芯片组合，不从共用外壳 CAD 推测器件配置：

| SKU | 已确定的固定占用 | BMI270 地址档位 |
| --- | --- | --- |
| U230 DoF10 | BMM350 `0x14`、SPA06 `0x76` | `0x68` / `0x69` |
| U231 BMM350 | BMM350 `0x14` | 无；不虚构 NC 的 BMI270/SPA06 |
| U228 DoF6 | 无固定附加地址 | `0x68` / `0x69` |
| U229 DoF9 | BMM350 `0x14` | `0x68` / `0x69` |
| U185 TMOS PIR | STHS34PF80 `0x5A` | 无 |

尚未选择时，不把图纸默认地址位状态当作用户实例的状态；档位也不表示已经标定 3D 开关的机械方位。

规划节点的可选 `addressOptionId` 只能选当前定义的 `addressOptions`。导入时忽略用户提供的地址数组、旧分析或伪造定义，按当前有来源选项重建独立实例；选项必须保留所有已知固定占用。相同型号的两个实例可选择不同档位，共享目录不会被改写。比如两只 U228 同选 `0x68` 会冲突，分选 `0x68/0x69` 可消除这项地址冲突；但 U230 改选 `0x69` 不会释放 BMM350 的 `0x14` 或 SPA06 的 `0x76`。逻辑容限、供电和其他未知项仍独立阻止完整兼容结论。

该选项只影响静态规划，不移动 3D 开关、不执行 I²C 写入，也不增加任何客体传感器协议或可运行路由。已有未带该字段的保存计划继续有效。结构化事实摘录和真实抓取回执见 `research/m5-motion-address-footprints-20261126.json`；生成器在型号实际入库后读取其当前知识记录，关键事实变化会要求重新审阅。

相关三组 Node 测试共 47 项通过，包括地址事实摘录的 19 个、Byte 续接的 8 个错误变体拒绝，以及每实例导入/导出和纯函数冲突检查。真实浏览器下拉交互与 GPU 展示未在本次复测，未增加客体或硬件验证结论。

### PaHub v2.1 控制地址

U040-B-V21 的官方资料声明控制地址默认 `0x70`、三位 DIP 可配置 `0x70`–`0x77`。每个规划实例可从现有地址下拉框选择自己的控制地址；未另选的旧计划保持默认 `0x70`。选项显式指向 `bridge.muxAddress`，不会改下游器件地址、其他实例或多通道 `selection` 合同。例如改到 `0x71` 可消除与 ENV-III 的 `0x70` 的这一项冲突，两个同为 `0x62` 的 CO2 配件在可能同时选通的通道上仍冲突；未知逻辑容限仍保留，不能据此宣布整套连接兼容。

保存/导入只接受当前有来源的选项 ID，忽略导入文件里的地址/桥接对象。具体 DIP 的 ON/OFF 位形与三维朝向未推断，选择不移动开关、不查询实物、不执行通道寄存器写入，也不实现 PaHub 客体协议。原始事实与获取回执节选见 `research/m5-pahub-address-options-20261126.json`。这与普通 I²C 器件的完整地址占用选项区分，不能移除同节点其他已知地址或隐含独占通道。

### Byte 两口续接

U191 Byte Switch 8 与 U192 Byte Button 8 的两个 Grove 在已审原理图中共用 SDA/SCL/5V/GND 网。规划定义同时包含本地 MCU 的默认 I²C 地址（分别 `0x46` / `0x47`）和 `passive` 逐线续接桥；它不会创建独立总线，也不是 UART Chain。不同型号按默认地址可消除这项重址冲突，相同默认地址在续接或普通 Hub 的任何相同可达总线上仍冲突。上拉、总线负载、逻辑容限和功耗仍独立待核。

`in`/`out` 是规划角色，两个实口电气对等，不声称它们是照片中的固定 J1/J2 或已核验的插合方位；不开放已连接 3D 线缆。可改地址协议尚未实现，当前定义明确只对应厂家默认地址配置；不能把预留内部 UART 当作外部 Chain 能力。事实与真实来源回执见 `research/m5-byte-continuation-circuits-20261126.json`。

每条边从上游的 `direction: 'out'` 接到下游的 `direction: 'in'`。一个实体插口仅容一根线；分线器和堆叠件须显式提供独立出口。每个非主控节点只有一个上游路径，多电源、多上游合路电路需要独立模型。默认最多 32 个配件、64 条边、32 层；调用方可降低限额。代码硬上限为 256 个配件、512 条边、64 层，避免不受控遍历。

### 端口

| 字段 | 约定 |
| --- | --- |
| `id` | 实例内稳定端口 ID |
| `direction` | `out`（上游）或 `in`（下游），不是单个 GPIO 的电气输入输出方向 |
| `powerRole` | 可选 `source`、`sink`、`unknown`，独立于树的 `direction`；`source` 连接到已知有源供电路径时拒绝并接，反向供电路径尚未建模 |
| `connector` | 明确的插合家族，如 `HY2.0-4P` 或 `JST-SH-4P-1mm`；字符串相等仅表示同一种插合合同 |
| `protocols` | 已确认可用的 `gpio`、`i2c`、`uart`、`chain`；其他协议目前返回未知模型边界 |
| `voltageV` / `logicV` | 上游端口实际供电、有效总线高电平电压，单位 V；I²C 包括上拉影响 |
| `supplyRangeV` / `logicRangeV` | 下游可接受的闭区间 `[min,max]`，单位 V；未知不填，不能用供电范围代替逻辑电平范围 |
| `driveLogicV` / `receiveLogicRangeV` | 配件主动输出的数字高电平 / 上游接收端可接受的高电平范围；GPIO、UART、Chain 的输出方向另行核对 |
| `driveRangeV` / `receiveRangeV` | 配件模拟输出完整范围 / 上游模拟输入容限，单位 V，允许从 0 开始 |
| `pins` | `[{id:'1', signal:'sda', gpio:10}, ...]`；`gpio` 仅在已确认主控引脚时提供 |
| `sourceIds` | 引用 `sources` 中的非空 ID 数组，说明本端口电气事实依据 |
| `forwarding` | 非主控口可显式声明 `mcu-side-channel`，表示该口属于独立、尚未建模的 MCU 侧通道 |

针脚 `id` 必须依据双方统一的插合视图归一。不能直接将照片左到右当编号。无转接件时，线缆按同名针脚 ID 插合；非直通线必须声明明确映射。

U125 是 DC6–24V 降压后向 Grove 红线提供 5V 的电源，黄白两线 NC。其规划口虽沿用树挂载 `direction: 'in'`，仍明确声明 `powerRole: 'source'`，不提供受电 `supplyRangeV`，不声明 I²C、GPIO或被动转发。与已供电主控直接连接或经普通被动 Hub 连接均报告 `POWER_SOURCE_CONFLICT`；接口形状、同为5V和被动转接线都不能证明两个电源可合路。主机供电未知时报告 `REVERSE_POWER_UNMODELED`，也不批准连接。原始收据和结构化事实节选见 `research/m5-power-source-circuit-20261126.json`。

该检查只拒绝本规划没有实现的电源合路，不模拟反向供电、断电主机、电源选择/防倒灌、压降、热或功耗预算，也不推定真实器件一定损坏。显式 `sink` 上游或 `unknown` 角色使供电路径保持未知；未填角色的旧上游 `voltageV` 继续表示原有的有源供电合同，已有规划输出格式不变。带独立隔离/电源选择的产品需要单独有来源的电路模型，不能写一个角色字段绕过检查。

`pins.signal` 使用 `gnd`、`vcc`、`sda`、`scl`、`signal1`、`signal2`、`tx`、`rx`、`chain-in`、`chain-out` 等明确功能。地、电源和数据不能互换；UART 的 TX 必须接 RX。复用 GPIO 的不同功能须由调用方在选定协议后提供有依据的端口合同，不能让名称匹配掩盖 SDA/SCL 对调。

### 器件与内部转发

```js
// 同一实例可能占用多个 I²C 地址。
device: {protocol: 'i2c', addresses: [0x44, 0x76], sourceIds: [...]}

// GPIO 模式以配件自身为视角；两个模块可以分用被动 Hub 的不同信号线。
device: {
  protocol: 'gpio',
  signals: [{signal: 'signal2', mode: 'output'}],
  sourceIds: [...]
}

bridge: {
  kind: 'passive', // 或 'passive-series'、'i2c-mux'、'chain'
  upstreamPortId: 'in',
  downstreamPortIds: ['out-1', 'out-2'],
  pinMaps: {
    'out-1': {'1': '1', '2': '2', '3': '3', '4': '4'},
    'out-2': {'1': '1', '2': '2', '3': '3', '4': '4'}
  },
  sourceIds: [...]
}
```

`pinMaps` 每个出口的键为出口针脚 ID，值为入口针脚 ID；该例仅演示格式，不是任何实物的默认线序。每个出口必须单独核对。缺失网表、未知 PCB 方位、缺少来源均保持未知。

配件的主动输出还要反向核对主控接收容限：仅主控输出 3.3 V，不能证明配件返回 5 V 安全。数字输出需要 `driveLogicV` 和上游的 `receiveLogicRangeV`，模拟输出需要 `driveRangeV` 与 `receiveRangeV`。被动桥继承上游接收容限，主动链转发器须声明自己的接收容限。缺失时保持未知。

GPIO `mode` 支持 `input`、`output`、`open-drain`、`analog-output`。两个输入可以共用信号，两个独立驱动器不得默认共用；I²C 开漏总线由协议和地址检查单独处理。当前模型不模拟电阻、电容、驱动强度或模拟争用波形。

I²C 多路器使用 `kind: 'i2c-mux'`，并声明 `muxAddress`。只有 `selection: 'exclusive'` 才表示调用方保证任一时刻至多选通一个出口；不同出口的重复地址可在此条件下规划。未声明互斥或允许多通道同时开启时，下游按照可能同时可达检查冲突。多路器自身的地址始终占用其上游总线，不能与下游可能选通的同地址器件重叠。该选择合同不是任何厂家芯片固有的互斥保证，也不实现寄存器选通行为。

同一个 MCU 节点可以同时具有主 Chain 转发口和独立的功能扩展口。独立扩展口使用 `forwarding: 'mcu-side-channel'`，来源仍按该端口逐项核对。它不套用节点主 `bridge` 的 UART/Chain 映射，不继承主控 GPIO，也不自动转换协议；返回 `BRIDGE_UNKNOWN`。这一段线缆仍检查已知连接器、供电和逻辑电平。协议、针序未知时可不填 `protocols` / `pins`，保留未知，不将缺失资料变成“不兼容”的证据。

`kind: 'chain'` 表示有已核实端口和映射的串行转发器，单个器件只有一个下游链路，数据线在转发处形成新链路。它不会被计算成共享 I²C 线。链分支 Hub、终端电阻、帧格式、节点枚举、重试和链控制器固件尚需各自协议模型；被动链分支保持未知。

`kind: 'passive-series'` 表示有逐线证据的单出口 UART/Chain 被动串接。它保持上游供电、接收容限与真实网标，不产生新的串行链路，不声明 MCU 器件或逻辑地址；出口与入口的 TX/RX 角色须对应同一导体。禁止多出口、数据错接、电压变换或协议转换。U210 Chain Blank、U211 Chain Mount 属于此类，不能作为带 MCU 的 Chain 节点；U210 默认两只 0Ω 跳接都在，拆改后的实例须重新提供电路合同。原理图上的连接器脚号尚不能证明线缆逐色插合视图时，端口针序仍保持未知，不能以已知内部旁路冒充已核实的外部线缆。

### 转接线

```js
{
  id: 'adapter-id', kind: 'passive',
  fromConnector: 'source-connector', toConnector: 'destination-connector',
  pinMap: {'source-pin-id': 'destination-pin-id', ...},
  sourceIds: [...]
}
```

适配器按声明方向匹配，逐脚一对一映射，不能隐含转换电压或协议。某一端口输出 5 V、另一端仅接受 3.0–3.6 V 时，增加被动线不改变不兼容结果。电平转换器、带电源选择的适配板须另建电路模型，当前保持未知。品牌不参与判断。

## 输出与能力边界

| 输出 | 含义 |
| --- | --- |
| `valid` | 没有结构或已确认电气冲突错误；仍可能含未知事实 |
| `canConnect` | 仅在整体 `electricalCompatibility === 'compatible'` 时为真 |
| `electricalCompatibility` | `compatible`、`incompatible` 或 `unknown`；缺少证据不当作兼容 |
| `simulationSupport` | `unavailable`、`partial` 或 `implemented`，与电气状态分开 |
| `diagnostics` | `{code,severity,message,nodeId?,otherNodeId?,edgeId?,portId?,...}`；严重度为 `error`、`unknown`、`warning` |
| `edges` | 每条有效端点边的 `{id,from,to,electricalCompatibility,simulationSupport,diagnostics}`，未知端点边也保留诊断 |
| `routes` | 已从主控遍历到的节点，保留 `nodeId`、`hostPortId`、`viaNodeIds`、逐针 `nets`、电压、层级与选择器路径 |

`viaNodeIds` 按主控到配件的顺序列出中间实例，排除主控及配件自身。物理主控 GPIO 相同的不同插口共享资源；不同 GPIO 的独立总线不会仅因接口同名产生地址冲突。被动 Hub 不增加 GPIO。I²C 地址冲突和 GPIO 争用在整个可达路径检查，并考虑明确互斥的多路器分支。

`simulationRoutes` 只能由平台已实现路由能力转换而来，须精确匹配实例、主控端口和全部中间实例；不能直接信任用户导入的数据或目录 `model.status`。目录的 `definition.simulation` 字段本身不构成能力凭据。未知、冲突或缺少精确路由时，不给出可执行结论。整个计划存在未知或不兼容时，整体、逐边和逐路由的模拟状态均为 `unavailable`。即使显式提供能力凭据，本函数也不执行它。

两端针序或转接映射尚未提供时，保持 `PIN_MAP_UNKNOWN` / `ADAPTER_PIN_MAP_UNKNOWN`，不以无法比对的针脚补报 `CABLE_PIN_MAP` 冲突。两端针序已知时，明确错接、遗漏和重复映射仍判不兼容；显式声明的重复目标映射本身也会报错。

来源引用只检查存在、HTTPS URL 和未处于 `linked`、`unknown`、`failed` 状态；本函数不会自行验证网页内容是否支持该事实。实际抓取时间、最终 URL、字节数、SHA-256 和历史版次由产品知识库保留。测试使用明确标注的合成电路元数据，不伪造实物抓取回执。

本轮范围不包括功耗/总电流预算、上拉电阻并联等效值、双向电平转换细节、热插拔瞬态、机械碰撞及源代码寄存器实现。缺少这些能力时不能将规划结果称为完成固件或实机适配。

运行边界测试：

```sh
node --test tools/platform-connection-topology-test.mjs
```

测试验证多主控口、嵌套 Hub、同/不同地址、互斥/多通道多路器、上游多路器地址、不同 GPIO 共存、同线驱动争用、配件主动输出的反向电平与模拟范围、Qwiic/Grove 被动转接、供电与逻辑电平、链转发、错误线序、循环、断开、深度/数量限制以及精确模拟能力边界。
