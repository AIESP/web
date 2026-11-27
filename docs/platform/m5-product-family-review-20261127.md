# M5Stack 产品分组与相机方向复查

本页记录 001–040 集成后的本地修正；尚未推送或部署。完整目录变更见[逐条记录](m5-product-family-review-20261127.json)。

## 浏览分组

| 分组 | 本轮归入的产品 |
| --- | --- |
| Stamp | StamPLC、Air Quality 两款、Capsule 两款、Dial 两款、DinMeter 两款 |
| Core | StackChan／StackChan Core；按现有官方控制器分组补入 Tab5、PowerHub 两款 |
| Stick | Arduino Nesso N1，作为工作台的形态／HAT 生态分组 |
| Unit 主控 | Unit C6L、Unit PoE-P4、Unit CardKB2；保留各自固件和接口身份 |
| Camera | 原在其他／Unit 分组的 M5Camera、Unit CAM、TimerCamera-X |

同一 Core、Camera、Paper 分组的不同中文名称统一，避免相同分组 ID 出现不同标题。“其他主控”保留六个尚无合适已确认浏览分组的条目，不通过名称前缀强行归类。

系列是浏览分组，不能作为插接、供电或固件兼容证据。[M5 官方 UiFlow 分组](https://docs.m5stack.com/en/uiflow2/uiflow_web)列出 Stamp 生态和 Core 主控；StackChan 放入 Core、Nesso 放入 Stick 属于本工作台的浏览选择。Nesso 官方仍列 Other，[Arduino 文档](https://docs.arduino.cc/hardware/nesso-n1)说明它有 M5StickC HAT 兼容接口；没有把它改名成 M5Stick，也没有改写原始来源。

## U120 配件身份与内部固件

[Unit LCD U120](https://docs.m5stack.com/en/unit/Unit_LCD)是由外部主机通过 I²C `0x3E` 控制的显示配件。内部 ESP32 的存在不代表应默认列为主控。

- 配件入口 `m5stack-unit-lcd-u120` 保留。
- `m5stack-u120` 从默认主控选择隐藏，仍可用于已有场景、API 和内部固件调试；原板级运行实现不删除。
- 素材拆分时，将内部固件目标并入已有配件的 `internalFirmwareTargets`，合并其资产引用，不再重复生成一个主控或第二个配件实体。
- C6L 仍属于 Unit 主控，并保留其配件身份；不按 Unit 名称或芯片型号批量改角色。

M5Stack 目录仍有 141 条产品定义，其中默认主控选择可见 130 条；另外 10 条是原有隐藏装配版型，1 条为 U120 内部固件目标。目录定义数、默认可选数与可执行支持数应分别统计。

## 相机开孔与贴图

确认 **TimerCamera-F U082-F、M5Camera-X U038** 存在同类装配方向问题：人工补建的镜头件朝向 +Z，但原厂壳体的实际镜头开孔在另一侧。修正使用同一个绕 Y 轴 180° 的刚性变换处理两个原厂壳体组件，并对应更新 front／back 组件身份，使镜头位于真实开孔侧。

原厂 STL、照片、名义尺寸和原始记录时间不变；没有翻转原始图片、缩放壳体或修改客体相机图像。模型计划、运行几何及重建规则同时更新。新增独立射线检查：镜头中心穿过原厂前壳开孔，邻近实壁仍可命中，背壳遮挡前方镜头。

Thermal2 U149 正面品牌和背面纸贴的方向与留存官方照片一致；背面的黑圆本来是纸贴上的印刷图案，不是装在背面的真实光学镜头。本轮没有修改其照片或贴图。

本轮共复查 17 款相机／热成像产品的 WebGL 正反面和光学件中心射线，修正后未发现更多同类开孔侧反装。PoECAM-W v1.1 的射线会命中一整张贴图平面，但镜头处 alpha 为 0，不是遮住镜头的实心贴纸。该检查不等于整个目录的逐像素照片叠图、隐藏结构或光学标定验收。

## 重建与验证

两款修正模型可由原始计划离线重建，模型元数据和全部七项资产均逐字节相同；与原始 STL 的独立三角形比较仍通过。原始来源和照片 hash 全部不变。详细数值见[方向修正记录](evidence/m5stack-accessory-import-20261127/camera-orientation-repairs.json)。

重建过程中还补上了旧五款入口对已声明 `surfaceRepairs` 的调度。U017-PCBA 的原始源照片重新计算得到完全相同的 RGBA，但两个 PNG 在不同主机的压缩容器字节不同。生成器仅在来源容器 hash 正确且重新生成的 RGBA 逐字节完全一致时保留原 PNG 容器；像素有一位差异也不复用。几何按该修复流程原有约定保留，不冒充重新生成的 CAD。全五款严格检查通过，另有正例和单像素反例两项测试。

平台完整复验为 732 项：727 通过、0 失败、5 项既有条件跳过。素材工具 13 项通过；另有已保留的 U188 跨主机精确几何重建限制，见[总验证记录](evidence/m5stack-accessory-import-20261127/checks.json)。
