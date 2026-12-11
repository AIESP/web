# AIESP 3.0 参数化机械与单电池模型

机械模块用固定步长运算刚体、碰撞、关节、执行器和电池。项目中的模型是版本化 JSON。仿真 Worker 持有运行中的物理世界，3D 视图与示波面板读取同一份快照。使用 [Rapier 0.21.0 浏览器兼容包](https://rapier.rs/docs/user_guides/javascript/getting_started_js/)，启用模型时从站点相对路径加载。

## 系统描述

从 [舵机关节与驱动轮样例](../../web/platform/v3/system/product-plant-example.js) 取得可编辑的 `createProductPlantExampleSpec()`。配置以 `type: "aiesp-product-plant"`、`version: 1` 和名称开头，`validateProductPlantSpec(spec)` 返回独立的规范化配置。校验错误中有字段路径和 `INVALID_PRODUCT_PLANT` 错误码。

| 配置 | 含义 |
| --- | --- |
| `stepSeconds`、`gravityMps2` | 步长在 1–10ms 之间，默认 5ms。坐标为右手系，默认 Y 轴向上 |
| `bodies` | 固定或动态刚体，最多 24 个；`positionM` 是米，`rotation` 是 `[x,y,z,w]` 四元数 |
| `collision`、`appearance` | 分别描述碰撞体和外观，可选盒、球、沿局部 Y 轴的圆柱。盒的 `sizeM` 为三轴全长，圆柱使用 `radiusM` 和 `heightM`。几何局部位置、旋转独立于刚体位姿 |
| `massKg`、`centerOfMassM`、`inertiaKgM2` | 动态体质量必填，默认以碰撞几何的体积中心和质量分布计算质心及惯量。显式惯量为刚体局部坐标轴上的主惯量，需通过物理约束检查 |
| `joints` | 固定或转动关节。两端锚点采用各自刚体局部坐标，初始误差不得超过 0.1mm。转轴使用父刚体局部方向，限位相对初始位姿，单位弧度 |
| `actuators` | `pwm-position` 绑定有限角关节，`pwm-continuous` 绑定自由转动关节。各占一个 `instanceId` 与 PWM 通道，定义频率、脉宽、方向、力矩、空载速度和电流参数 |
| `sensors` | 明确声明独立角度传感器绑定，支持方向和零位偏移。普通 PWM 执行器不会自动暴露客体可读角度 |
| `mounts` | 把当前主控及已配置的配件安装到结构刚体。一项包含 `id`、`bodyId`、`target`、刚体局部位姿和参数化外形。可选的碰撞体和质量改变同一个物理世界的接触和载荷 |
| `battery` | 一个执行器电源轨，定义开路电压/SOC 曲线、容量、内阻、静态负载和欠压阈值。校验满电开路电压没有超出任一执行器的声明范围 |
| `source` | 刚体、安装件、执行器、传感器和电池可记录参数出处。未填按估计处理，数据手册和实测须填写引用。保留未知和估计标记供使用者检查 |

逻辑供电与执行器供电可按拓扑分别绑定。样例用 `pwm` 的通道 0、1 挂载舵机和驱动轮，`angle` 挂载独立编码器。切断执行器电池时，独立上电的编码器仍然能报告被重力和负载推动的机械角。切断外设逻辑供电应由电子层门控地址应答。

安装主控用 `target: {kind: 'controller', id: 'm5stack-stopwatch'}`，安装编码器用 `target: {kind: 'accessory', id: 'angle'}`。配件使用实例 ID。每个设备最多安装一次，单系统最多 24 项。默认使用参数化外形预览。动态刚体上的安装件可带显式 `collision` 和 `massKg`，以参与接触、更新质心与惯量。规格仍独立声明接线及传感器测量轴，移动安装位姿会保留已配置的电子接口关系。

## 步进、负载和观测

```js
import {createProductPlant} from '../../platform/v3/system/product-plant.js';
import {createProductPlantExampleSpec} from '../../platform/v3/system/product-plant-example.js';

const plant = await createProductPlant(createProductPlantExampleSpec());
try {
  // 在客体时间边界使用上一间隔锁存的 PWM 观测。
  const state = plant.step({pwm: [
    {instanceId: 'pwm', channel: 0, frequencyHz: 50, pulseWidthUs: 1810, enabled: true},
    {instanceId: 'pwm', channel: 1, frequencyHz: 50, pulseWidthUs: 1830, enabled: true},
  ]});
  const {sensors, battery} = state;
  // 下一间隔用 sensors 的机械角刺激编码器，用 battery 的电压更新供电轨。
} finally {
  plant.dispose();
}
```

`step()` 固定推进一步。省略 `pwm` 会保持上次采样，提供空数组会清除。缺少、禁用或超出声明信号范围的 PWM 不产生驱动力。`setEnvironment()` 在当前时刻更新电源或负载，`step()` 也接受相同的可选环境字段。负载的绝对值最多 2 N·m。`externalJointTorqueNm` 替换以关节 ID 索引的整张力矩表。`jointLoad: {jointId, torqueNm}` 更新单个转动关节，传入 0 即可卸载。暂停由 Worker 停止推进，重启从描述重新创建世界并释放旧世界。部件超出数值运行范围会停止推进，`snapshot().fault` 记录原因。

「仿真 → 机械结构」中的负载和外设供电滑杆在松手时提交。Web AI 用 `system_environment` 的 `jointLoad` 调整单个关节，用 `system_device_fault` 的 `patch` 调整 VCC 或 V+。调用 `system_observe` 时可指定 `controllerId` 和 `jointId` 或 `instanceId`，读取对应关节或外设的当前状态。

每次求解以该间隔开始时的关节角、角速度、负载和 PWM 求力矩。力矩受堵转力矩、速度和供电限制，成对施加到关节两侧。静态负载与各执行器的估计电流共同求解 `V = OCV − I × R`，并按 `I × dt / 3600` 更新安时。耗尽发生在区间内时，按可供电时间比例取平均力矩。断电轨在边界返回 `enabled: false`、`voltageV: 0` 与 `currentA: 0`。欠压与耗尽保持断开，重建仿真状态可重新使用初始电量。`actuators.sampleStep` 对应最近完成的步，保留该步的指令、施加的平均力矩和电流。`battery` 对应当前边界的供电状态，正常推进时电压和电流是该步的等效供电值，SOC 是该步之后的余量。

`snapshot()` 返回 `bodies` 刚体位姿与速度、`mounts` 安装件世界坐标的位姿、`joints` 有符号角 `angleRad` 和 `speedRadS`、`actuators` 指令与实际状态、`sensors` 独立角度读数以及带 `simTimeS` 的 `battery` 等信息。`angleRad` 为展开的关节角，`wrappedAngleRad` 为单圈角，编码器的量化和地址应答由电子层处理。[Three.js 绑定](../../web/platform/v3/system/product-plant-view.js) 可挂到现有场景，使用 `update(snapshot)` 并在卸载时调用 `dispose()`。多个相机可用同一快照。

当前机械精度适于基础功能和相对负载比较。样例使用估计的力矩、电气参数、滚轮接触、导向滑台和简单碰撞体。电池是等效单电源，充电、温度老化、多电芯及硬件校准留给单独模型。固定步长在同环境可复验。完整 MCU 与环境的确定性由运行器输入、时钟和固件验收判定。

## 复验与依赖来源

运行 `node --test tools/platform-product-plant-test.mjs`。在 50Hz、1810/1830µs 的同一组输入下，0.5s 时关节目标是 0.6764rad，实测模型位置为 0.5214rad，轮角为 5.7378rad，滑台移动约 0.2006m。低摩擦对照保持轮旋转却几乎没有位移。切电到 0V 后，重力将关节推到 −1.4rad 限位，驱动轮靠惯性继续转动并减速。旋转安装测试首次因载荷与台座接触在 −1.2994rad 停住，将测试载荷抬离台座后通过独立限位检查。上述输入是机械验收夹具，完整 ESP 读取使用独立电子集成测试。时间耦合应沿用 [EX250 的先前采样约定](../experiments.md#ex250)，本模型覆盖受载关节、电池与轮地接触。

运行 `node --test tools/platform-v3-model-mounts-test.mjs` 检查机电安装件。示例用同一份 PWM 驱动 0.7 秒，测试 50 克主控安装件的质量和碰撞体。关节角从纯外形安装的 0.523 rad 降到 0.284 rad，供电电流从 0.337 A 升到 0.539 A。视图使用参数化外形，仿真快照提供各安装件的实际位置与旋转。

使用 [Apache-2.0 授权的官方包](https://www.npmjs.com/package/@dimforge/rapier3d-compat)。[版本锁和变更记录](../../web/platform/v3/system/vendor/rapier-3d-compat-0.21.0/VENDOR.json) 列出原包和仓库发布摘要。处理脚本只脱敏嵌入 WASM data 段中的构建路径，保留代码和数据长度，并省略未发布的 source map 引用。可用 `npm pack @dimforge/rapier3d-compat@0.21.0 --registry=https://registry.npmjs.org` 获取原包，再以 `tar -xOf <archive> package/dist/rapier.mjs | node tools/prepare-product-plant-rapier.mjs` 生成发布版本。
