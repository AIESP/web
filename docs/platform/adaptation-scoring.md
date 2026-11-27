# 设备适配完成度

`web/platform/adaptation.html` 为全部主控与配件提供统一的评估入口。工作台型号信息中的“查看设备适配完成度”链接会定位当前型号。页面只有静态文件，可放在 GitHub Pages 仓库子路径下；不会运行固件、上传评审或修改公共目录。

## 四个独立维度

| 维度 | 要回答的问题 | 计分依据 |
| --- | --- | --- |
| 3D 外观 | 可见外形、开孔、接口和贴图是否与精确型号参考资料一致？ | `appearance-v1` 的五项视觉意见；未知视角保持空值 |
| 主要器件的 3D 覆盖 | 应有的主要器件／装配单元中，哪些已经有相应三维表达？ | 有来源、经过核对的语义清单；与 mesh 数、完整电子 BOM 分开 |
| 功能仿真 | 应有数字功能和接口中，哪些在客体执行中有相应行为？ | 有范围和通过条件的功能清单、实际客体输出及保留依据 |
| 实际固件验收 | 精确固件版本的用例中，哪些已执行通过？ | 固件 hash、板型、构建及用例结果；进入菜单不等于菜单内功能全部可用 |

`completion-v1` 的清单规则为：已验证 1 分、部分完成 0.5 分、明确缺失／失败 0 分。清单须明确 `complete:true`，所有项目有保留依据且没有未知项，才能计算该维度百分比。缺证据、清单未完整核对、分母未知均显示“尚未评分”，不把缺项排除后平均。没有器件清单的对象也不以目录的显示屏、控件、接口数量构造一个假分母。

只有四个维度都可评分时才产生整机指数：外观 25%、主要器件 25%、功能 30%、固件 20%。本机外观评审为待复核草稿，因此该指数也只会标为草稿，不产生兼容认证。当前没有为全目录生成百分比；首个 AtomS3 C123 盘点样例仍明确不完整，展示已列项、部分实现和历史通过用例。

## 外观量表与外部评审

`appearance-v1` 的项目为：

| ID | 观察对象 | 权重 |
| --- | --- | --- |
| `silhouette` | 外形与比例 | 25 |
| `openings` | 开孔与缺口 | 25 |
| `connectors` | 接口数量、位置和朝向 | 25 |
| `surface` | 标签、颜色和贴图 | 15 |
| `render` | 破面、穿插和闪烁 | 10 |

每项只能填整数 0–4 或 `null`。0 为可见严重缺失，1 为明显偏差，2 为部分符合，3 为基本符合，4 为所见范围内符合。已评分项要有 `visibleEvidence`，未知项要有 `limitations`。五项未评全时只显示观察覆盖率，不给外观总分。截图无法验证隐藏结构、精确尺寸、公差、装配、电气、真实传感器或固件兼容；得分不能消除这些限制。

页面可以导出 JSON 模板，交给人工或真正支持图片输入的模型评审。应提供精确 SKU／硬件版本的官方参考照片、装配正反面、各接口近景和易出错视角，并为每张输入保留 SHA-256。人和模型都可能误数针脚、看错孔洞或给出无依据满分；原始答复须与图片人工交叉核对。语法正确、接口调用成功或模型给出分数，都不是采用评审的充分理由。

格式为 `esp-appearance-review`，`schemaVersion:1`。包含 `subjectId`、`rubricVersion`、`reviewer:{kind,name,version}`、`reviewedAt`、`bindings`、五项 `items` 和总 `limitations`。`bindings` 包含当前资产及渲染器指纹，以及 `references:[{id,sha256}]`、`renders:[{view,sha256}]` 和 `capture:{description,sha256}`。捕获配置须说明相机位置／朝向、viewport、材质、爆炸图进度及固件画面状态，并保留对应配置文件或捕获脚本的 hash。页面按对象检查导入文件，限制 128 KiB；强制将所有导入的 `verdict` 改为 `draft`，即使文件自称 approved。评审只保存在当前浏览器；最多保留 50 个对象，可移除、重新导入和导出。

未采用的实际调用记录放在 `catalog/appearance-reviews.json` 的 `attempts`，含对象、模型与版本、日期、状态、原因和保留证据路径／hash。`rejected`、`calibration-failed` 和 `pending` 只作为审评过程记录显示，不参与计分。可以保留模型发现的有用问题，同时拒绝其错误总分。

## 指纹与时效

资产指纹按实际文件计算，覆盖 `model.json`（或压缩清单）、几何 binary 与清单中实际声明的纹理；文件列表按文件名排序后，以 `{file,sha256}` 规范 JSON 再算 SHA-256。渲染器指纹从 `manufacturer-model.js` 和 `scene-view.js` 两个入口的本地静态 import 依赖图计算，包含 Three.js、模型解码、外壳材质、相机、场景灯光和相关依赖。页面“校验当前模型”和评审导入会重新读取当前文件，避免只比较旧目录内记录的 hash。

模型、纹理或渲染器变化后，旧绑定评审标为过期，当前分数恢复未知；可继续保存旧评审作对照。参考照与截图 hash 用于追溯输入，不意味着网站已重新下载外部原图或核验了第三方声明的照片内容。人工应按保留输入核对这些绑定。时间戳说明评审发生日期，不自动证明当前资产有效。

`catalog/adaptation-audit.json` 是可重建的基础状态快照：全目录身份、模型和知识文件指纹、明确声明的目录状态、语义盘点样例及历史证据引用。M5Stack 历史执行索引复用 `docs/platform/evidence/m5-runtime-coverage-final-20261126/matrix.json`，保留其原始日期、修订、精确 SKU／同板型区别和“本页未重跑”标记。该索引以外设备显示“尚未纳入此页”，不推断它们完全没有实现。`simulationVerified`、`runtime.status` 和 constructor 成功都不会授分。

## 维护

在 `catalog/adaptation-inventories.json` 维护有范围的器件、功能、固件清单。每项提供 `evidencePaths`，生成器核对文件存在并计算真实 hash；已断言的非未知结果不能没有依据。来源变化、硬件版次变化、加入或删除功能都应重新盘点，不能沿用完整分母。

```sh
node tools/build-adaptation-audit.mjs
node tools/build-adaptation-audit.mjs --check
node tools/build-adaptation-audit.mjs --subject m5stack-atomic-voice-base-a149
node --test tools/platform-adaptation-score-test.mjs
```

`--subject` 输出该对象的资产文件清单和渲染器指纹，便于绑定外部评审。生成器不运行固件；重新生成基础状态不能成为新的执行证据。目录生成后修改模型或知识文件，需要再生成并通过 `--check`。页面测试还须包括真实浏览器的筛选、评审导入、过期绑定、窄屏布局及主工作台入口；浏览器夹具中的合成评分只测试状态隔离，不作为设备评分发布。

主控类别复用 `catalog-selection.js` 的 `isPickerProduct`。隐藏的固件兼容记录和衍生身份单列“内部／衍生记录”，默认不混入主控和配件列表，也不计作可选主控。历史 ID 和证据仍保留，可通过该类别或精确链接查看。

Pages 打包会无损压缩几何并改写模型清单，还会给模块 import 加版本查询串，因此发布文件的指纹与源码树有意不同。生成器支持 `--platform-root <staged/platform>`；`stage-platform-pages.mjs` 在打包和模块改写完成后重建发布目录内的评估快照，历史执行依据仍从源码文档读取。浏览器校验发布目录实际字节，不把源树的不同传输形式误报为模型变化。源码评审和发布目录评审仍是各自精确的文件绑定；需要跨目录采用时必须人工确认渲染等价并重新出具对应绑定，不能自动换 hash 保留旧分数。

2026-11-27 的 [验证记录](evidence/adaptation-scoring-20261127/verification.json) 保留规则／Pages 15 项单测、平台四组必需检查、实际浏览器状态隔离与导航结果，以及 [桌面](evidence/adaptation-scoring-20261127/overview.png) 和 [窄屏](evidence/adaptation-scoring-20261127/mobile.png) 画面。浏览器用合成 75 分评审验证草稿隔离，再换错误绑定确认不计分，最终删除了该本机测试评审；它不是任何设备的外观判断。移动端默认先展示当前型号评估，筛选目录可展开切换。
