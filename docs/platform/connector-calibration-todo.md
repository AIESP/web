# 全量实体接口重新校准待办

全部品牌的主控与配件、全部外露实体接口都要重新盘点和校准。**本页记录待办，不表示本轮已完成校准。** 已有模型、连接配置、旧照片验收或 `allowConnections: true` 均需重新核对；现有目录可继续保留，逐项记录缺口，不借此追溯性地移除产品或改变运行行为。新增及变更后的主控／配件正式发布须遵守[入库校准门槛](../../skills/esp-product-onboarding/references/connector-calibration.md)。

## 可复现清单与范围

[逐条机器清单](connector-calibration-todo.json)读取 `products.json`、`accessories.json`、`accessory-connections.json`，再读取每个条目声明的本地模型 JSON。输入来自 AIESP/web 的 `3cdb1f22f348f90d954d9f0f0f54deafb4697b95` 已提交装配工作区；清单保存 878 个不同输入路径及 SHA-256，记录目录位置、模型 ID／JSON hash、接口来源 ID、连接配置 ID、模型记录位置和已有字段。复用同一模型的产品仍各有自己的待办，不能继承另一 SKU 的验收。

当前分母为 **1027 个目录目标：728 个产品目录目标、299 个配件**。产品按现有 `catalog-selection.js:isPickerProduct` 的 `pickerVisible !== false` 规则区分，包含 **717 个可选主控及 11 个隐藏／内部目标**，后者也全部保留待办，不改变身份。共收集 2,099 条接口候选行，均为 `pending-recalibration`。候选行按原始 ID 的完全相同拼写合并资料，同名也只算待复核对应；**它不是实体插口数**。别名会保留多行，协议配置可能指向同一实体口，汇总 `connector.count` 不会自动展开成虚构插口。内部接口仅在明确 `external: false` 时排除；外露性不明的声明仍待核对。

| 品牌队列（全部待办） | 产品目录目标（含内部目标） | 配件条目 | 接口候选行 | 没有候选行的条目 |
| --- | ---: | ---: | ---: | ---: |
| M5Stack | 141 | 299 | 1,522 | 1 |
| Waveshare | 407 | 0 | 383 | 88 |
| LILYGO | 127 | 0 | 80 | 59 |
| Seeed Studio | 48 | 0 | 102 | 0 |
| CloudZao | 4 | 0 | 8 | 0 |
| Espressif | 1 | 0 | 4 | 0 |
| 合计 | 728 | 299 | 2,099 | 148 |

1025 个条目声明的模型已读取，另有 2 个条目没有模型 URL。148 个条目没有接口候选行，**全部保持 `inventory-needed`，不能当作无接口或验收通过**。其他条目的外露插口分母也尚未经来源确认，均需补充完整盘点。

| 对应状态 | 候选行数 | 下一步 |
| --- | ---: | --- |
| `model-anchor-missing` | 1,149 | 目录／连接配置有声明，尚无同 ID 模型记录；找真实锚点或记录缺失 |
| `graph-port-unmapped` | 794 | 模型有连接器／接口复核记录，尚无同 ID 图端口声明；确认是否为独立实体口及其角色 |
| `same-id-candidate-unverified` | 156 | 仅拼写相同；核对型号、同一插口、刚体归属及姿态，不自动通过 |

旧模型中带 `allowConnections: true` 的记录被条目引用了 24 次，按模型路径与 JSON 指针去重为 23 条；全部纳入重检，未据此通过机械、针序、电气、协议或固件验收。模型中的 `attachmentPoints`、可视连接器与复核记录有时重复描述同一个口，不能按行数补齐物理分母。

本快照只哈希所读模型 JSON；未重新哈希几何二进制、纹理，也未重新抓取照片／CAD 或开展实物测量。模型内的来源 ID 保留原作用域；产品来源无 ID 时只记录其原始 JSON 指针，不补造来源 ID。它能复查“本次读了哪些声明”，不能证明来源正确、模型完整、插合通过或固件执行。正式校准须另外绑定几何、照片、导出脚本和测试产物的精确 hash。

047 新增的 M125、M013-V11、K012-B-V12、M145、M128 均作为**草稿预览**纳入本清单；现有来源坐标检查不等于逐接口校准，仍须补齐外露口分母、图端口到模型锚点及承载刚体的映射、口沿架、插合和必需针序证据。五款保持自动插合关闭、客体模拟未实现；LAN 和 DMX 随附功能接头的缺项继续保留。

048–060 新增的 59 款配件同样保持草稿外观／知识预览和逐接口待办；GPS、DLight 及五款旧配件的外观复核不改变既有行为合同，也不授予新的插合认证。三款尺寸未知的电源适配器仅提供未校准的独立外观预览，不进入物理装配和接线。

## 优先处理的真实产品

- [ ] **K151 / StackChan 全机**（`m5stack-k151`）：把目录及图端口 `grove-1/2/3` 与模型 `grove-a/b/c` 逐口对应，依据精确版次照片确认 A/B/C 的物理位置和角色，不能按数组顺序或颜色猜测。目录 `usb-c` 与同名模型口只算候选；模型另有 `usb-base`，须确认头部与底座两个 USB-C 各自的对外用途、口沿及所属刚体。补齐 `micro-sd` 的实体锚点，继续盘点底座、可见排针／扩展口及装配遮挡后的实际可达性。当前待办不认定已穷尽全部插口。
- [ ] **U097 / 4-Relay Unit**（`m5stack-unit-4relay-u097`）：核对图端口 `in` 与模型 `grove`，再独立核对 `load-terminal-0..3` 四组 VH3.96-4P 端子，保留照片上 4/3/2/1 标签与模型序号的区别。检查每组口沿、出线方向、编号、导电端子与 PCB／壳体归属；负载电路和 Grove 不共用兼容结论。
- [ ] **U207 / Chain Encoder**（`m5stack-chain-encoder-u207`）：用底面 IN/OUT 标记、照片观察方向和原理图建立图端口 `in/out` 到模型 `chain-in/chain-out` 的显式映射；检查底面 −Z 插入、键槽、pin1 镜像、止挡与两端插入深度。上游 IN 与下游 OUT 分别验收；同为 HY2.0 外形不表示被动 Grove Hub，也不表示已实现 Chain 协议。
- [ ] **U230 / DoF10 Unit**（`m5stack-unit-dof10-u230`）：核对图端口 `in`、模型 `grove` 与 `unverified-grove-pin-pose` 复核记录是否描述同一实体口。独立确认开顶插座、口沿平面、朝外方向、键槽、局部 pin1 与插深；5 V 供电、3.3 V 上拉和各器件地址分别保留依据，不因几何校准通过就宣称电气／固件兼容。

优先项也保持未完成；处理后必须更新来源、逐口记录和证据，再更改对应待办。它们不替代下面的全品牌队列。

## 每个品牌都要完成的盘点与校准

- [ ] **M5Stack 产品与配件**：保留全部 141 个产品目录目标（含内部目标）和 299 个配件的待办，逐 SKU／版次重检已有及缺失记录；Unit、Grove 分线器、Chain、Atom/ATOMIC 底座、Stick/HAT、Stack/Core M-BUS、面板端子及套件已装／未装插口分别登记。下游口和穿透口不继承上游校准。
- [ ] **Waveshare 全部产品目标**：保留 407 条待办，优先补齐当前没有接口候选的 88 条。按精确型号盘点 USB、TF、排针、FPC、接线端子、音频／电源口等；不能从近似型号、批量模板或板载总线推导插口数。
- [ ] **LILYGO 全部产品目标**：保留 127 条待办，优先补齐当前没有接口候选的 59 条。不同代次、Plus/Pro、预装固件版本与套件的接口、焊盘和已焊排针分别确认。
- [ ] **Seeed Studio 全部产品目标**：保留 48 条待办，逐口区分 Grove、XIAO 焊盘／排针、USB、TF、FPC 与底板插合；来源确认的接口类型仍需三维锚点和插合验收。
- [ ] **CloudZao 全部产品目标**：保留 4 条待办，区分 PaperMono/Lite 等具体版本的 USB、TF、Grove、排针及外壳开口；现有运行支持不改变机械校准状态。
- [ ] **Espressif 产品目标**：保留当前 1 条待办，逐口确认开发板版次、USB、排针／焊盘及外露性；以后新增品牌和条目同样进入清单。

所有队列必须覆盖全部对外实体口，至少主动排查 **USB-C、USB-A／其他 USB、Grove、Qwiic/JST、排针／排座／焊盘、TF/microSD、FPC、Atom/Stick dock、Stack M-BUS、Chain IN/OUT、Hub 每一个下游口、供电／电池／音频／天线和负载端子**。这是一张检查范围表，不声称每台产品都具有这些接口；适用、未发现和待确认均须有该 SKU 的依据。确实没有外露接口的产品须提供完整外观／资料盘点证据，不能用空数组代替确认。

每个实体口的关闭条件见[逐接口记录与发布门槛](../../skills/esp-product-onboarding/references/connector-calibration.md)：稳定图端口 ID 与模型锚点、毫米局部坐标及承载刚体、口沿中心／法向／切向、键槽与插合变换、尺寸／公差／质量／来源和方法、需要时的 pin1／针序，以及机械、电气、协议、运行四类独立置信度。须有绑定最终资产的数值检查、同视角照片、两端插入近景和展开复位变换检查；未达到的条目继续留在本队列。

## 更新与复查

在完整装配、可读取材料资产的工作区运行。源码可以在隔离工作区，`--source-root` 明确指向要盘点的装配根目录；不得在清单里写入该机器路径。生成时传入该输入工作区的完整 HEAD，先审阅差异再提交：

```sh
SOURCE_REVISION=$(git -C "$CALIBRATION_SOURCE_ROOT" rev-parse HEAD)
python3 tools/report-connector-calibration-todo.py \
  --source-root "$CALIBRATION_SOURCE_ROOT" \
  --source-revision "$SOURCE_REVISION" \
  --output docs/platform/connector-calibration-todo.json
python3 tools/test-connector-calibration-todo.py
```

复查已提交快照时用快照中的 `sourceRevision`；`--check` 重读当前输入并比较全部内容及候选行，不要求当前 HEAD 仍停在该旧提交，因而可复查仅文档提交后的相同材料。任何输入字节变化都会导致差异，须重新生成并核对；不能只改来源版本号来掩盖资产变化。

```sh
python3 tools/report-connector-calibration-todo.py \
  --source-root "$CALIBRATION_SOURCE_ROOT" \
  --source-revision 3cdb1f22f348f90d954d9f0f0f54deafb4697b95 \
  --output docs/platform/connector-calibration-todo.json --check
```

生成器只生成初始待办，每次都保持 pending，**不会保存或签发已通过校准**。后续完成记录与源证据单独维护，再以新快照核对目录增删和待办覆盖；不能把修改生成快照的状态当成完成校准。当前所有复选框均未勾选。

## CoreP4X C157 增量

新增单独一项来源估算预览，见 [逐口记录](corep4x-onboarding/connector-review.json) 和[外观、固件与未知范围](corep4x-onboarding/README.md)。全量 JSON 保留原1027项历史快照和原来源，仅追加 CoreP4X；summary 为原快照加该项增量，不代表旧项已重新校准。本机六外口、六内部扩展及五个非插合观察特征仍保留机械待核，板级运行未适配。
