# 工作台拼搭与自动连线

主工作台已接入通用前端连接编辑器。选择流程为「品牌（含不限）→ 官方系列／接口 → 配件」，未分系列条目始终可达。添加时计算整个场景的兼容位置，包含已占用插口：唯一空位自动连接；唯一占用位和多位置均由用户选择，替换后保留旧配件、参数及悬空线端。

右侧「连接工作台」以接口图为主，桌面可拖动分隔条扩展至页面宽度的 40%，宽度在本机记忆；手机显示在 3D 场景下方。分隔条支持方向键微调、Home 复位和 End 展开。点击输出接口，按品牌（默认不限）、官方系列／接口及型号搜索配件；确认后将添加和指定端口连接作为一步操作，可一次撤销。占用端口会明确显示「替换连接」，旧配件与下游连接保留。Hub／Chain 等设备的出口可以继续选配件。品牌及系列／接口筛选记在本机，下次打开先按当前端口的实际兼容性筛选，再恢复有效的上次选项；不适用的分组自动放宽，搜索文字不继承。

也可以点击输出口，再点击另一设备的输入口，或使用连接位置列表。USB／存储卡等已声明的外部接口会保留信息入口；没有明确角色或兼容配件时不自动连线。默认从左到右按输出端口顺序排成紧凑树形；「整理」只重置手动的 2D 卡片位置，重复点击不会继续挪动，也不清空 3D 摆放。曲线带方向箭头，拖卡片时实时跟随；连接类型在悬停、键盘聚焦或选中时出现。展开后可拖动卡片，标题获得键盘焦点后用方向键移动。连接可换端、拔下一端、重接或拆开；撤销和重做恢复完整操作。手机使用相同按钮，不依赖拖拽。

## 草稿、3D 与客体

`scene.assembly` 保存稳定设备 ID、参数、线缆／装配边、可为空的线缆端点与布局；旧 scene v1 仍可读取。首次编辑时转换已有逐型号物理路由，GPS 逻辑注入保持独立。

`scene.accessories` 是当前已应用客体配置。草稿编辑仅更新 metadata，不中断客体、不换固件、不清空持久 Flash 或 TF 卡。「应用接线到运行设备」才重新配置客体，此后需重新启动固件。投影器仅接入既有 StopWatch／CoreMatrix 等逐型号路径；不能执行的配件仍保留为 `visual`。每个连接单独标出待应用或尚无传输适配。

场景目前仍是单个执行主控加多个配件节点。换端可以改到 Hub、Chain 等已声明输出口的节点；切换主控不等于多个 MCU 同时运行。

GPS 使用显式 `binding: "logical-uart1"`，不生成物理线缆。停止逻辑绑定或移除后，再应用就不会继续注入。逻辑注入、物理连接和仅外观不会自动互换。

3D 按草稿的完整图展示主控与配件连接，包括 Hub 下游、Chain、直插和堆叠。只有完整 `cable` 边且两侧均有已核实 Grove 锚点、方向和线序时绘制实体 Grove 插头与四线；其余用明确的虚线示意及端口标记。拔端、删除或改接会清除旧连线。运行输入能力仍按已应用客体配置判断；直插与堆叠尚未标定机械配合时展示关系，不假装已经插合。新增比例尺和 USB 三维尺寸参照，见 [3D 连接预览与尺寸参照](assembly-scene-preview.md)。

## 品牌接口扩展

| 数据／规则 | 文件 | 内容 |
| --- | --- | --- |
| 通用图与原子命令 | `web/platform/assembly.js` | 候选、占用、换端、替换、循环防护、历史 |
| 接插件族与品牌规则 | `web/platform/assembly-connectors.js` | Grove 别名、ATOMIC／HAT 直插、M-BUS 堆叠、Chain 桥接／线缆、逐 SKU 限制 |
| 端口／针序／方向／电压／转发 | `web/platform/catalog/accessory-connections.json` | 采用已有来源，不从品牌或系列猜兼容 |
| 系列与不兼容名单 | `web/platform/catalog/accessory-audit.json` | 按精确 `catalogIds` 关联，使用 `officialIncompatibilities`／`blockedHostSkus` |
| 其他品牌显式外部口 | 产品 `interfaces` | 内部总线不作为插口；USB／通用排针角色未知时不推定输出 |
| 3D 插接依据 | 型号 `model.json` 的 `derivedParts`／`sourceIds` | 逐口核准锚点；缺资料只操作拓扑 |
| 运行投影 | `web/platform/assembly-runtime.js` | 复用已有适配，不因线可见增加客体驱动 |

真实 Seeed Watcher／Indicator 的 Grove 声明可和 M5 Unit 形成明确标记的连接草稿；别名只映射四针连接器族，不复制 M5 针序、电压或 transport。LILYGO 的 JST-SH／Micro-USB 不会当成 Grove；USB 角色未知不自动配对。当前公开配件目录主体仍是 M5Stack，其他品牌产品角色索引不能算作已存在的配件目录。

M024 明确声明库存透传接头，因此拓扑可继续添加一层；没有逐针转发表，不向客体传输。其他仅声明单个 M-BUS 输入的模块不会自动产生下游口。M123 保留 Core2 的精确型号限制。端口图的 `in`／`out` 是规划方向，不等于电源方向，也不能推断机械父对象。

新增品牌优先补有来源的端口记录；别名、连接形式及 SKU 限制集中在独立适配规则中。新增真实装配需要局部坐标与插合证据，新增客体传输另需运行适配和输出验收。

## Agent 与嵌入

工作台、嵌入页的 `window.espTester` 与 origin-bound iframe RPC 共用编辑命令：

```js
await espTester.assemblyAdd('m5stack-unit-button-u027');
// 指定 StackChan 接口；多输入配件须指定 inputPortId，占用口须显式 replace:true。
await espTester.assemblyAdd('m5stack-unit-hub-u006', {
  target:{nodeId:'device:host',portId:'grove-2'}, replace:false
});
const draft = espTester.assemblyObserve();
await espTester.assemblyEdit({type:'unplug',id:draft.graph.links[0].id,side:'b'});
await espTester.assemblyUndo();
await espTester.assemblyApply(); // 显式重新配置，此后需重新启动固件
```

3D 普通拖动对象会保存毫米坐标；Alt＋拖动旋转视角，Shift＋拖动平移视角，滚轮缩放。运行时原有按钮、触摸和旋钮输入保持独立。`assembly.positions3d` 按稳定节点 ID 保存装配根节点的局部绝对平移，不改 CAD 旋转、缩放和接口标定；移动作为一次 metadata 操作，可撤销、分享和恢复。

`assemblyObserve()` 返回 `{graph,ports,pending}`。编辑命令有 `connect`、`unplug`、`delete-link`、`remove`、`clear`、`position`、`parameters` 、`arrange`、毫米坐标的 `position3d` 和 GPS 的 `binding`。`position3d` 使用 `{type:"position3d",id,position:[x,y,z]}`；`arrange` 保留这些 3D 坐标。连接使用 `{id,kind,a:{nodeId,portId},b:{nodeId,portId},replace?}`；主控 ID 是 `device:host`。命令在复制图上校验，失败不先释放原端点，并发 API 编辑排队。`assemblyAdd(catalogId, {target, inputPortId?, kind?, replace?})` 先校验指定端口，失败不留下新设备或释放旧连接；省略 options 保留旧的全场景候选流程。

## 检查与当前边界

边界测试覆盖唯一空位／占用、多口仅一空位、替换保留、同 SKU 多实例、松端、Atom／Stick、M024 两层、Chain 拆中间件不旁路、Hub 保留下游、重复地址、闭环、真实 Seeed／LILYGO、GPS 停止逻辑绑定与分享。真实 Three.js 生命周期验证拔端清线，真实客体输出 Hello 后的 metadata 编辑验证不中断运行。

无头浏览器在主工作台原厂默认场景验证添加、替换、撤销／重做、拔端重接、点口连 Chain、Atom 直插、Stack 两层、dirty graph 分享、390 px 手机、Seeed 草稿及显式应用到已有路由。见[检查记录](evidence/playable-connections-20261127/checks.json)。

尚未实现任意组合的精确 3D 吸附、保留两侧的自动 Stack 插层、未知模块电气转发及通用客体热插拔。当前通过逐端拆接／替换编辑拓扑；这些属于实现边界。

外形族依据：[Seeed Grove](https://wiki.seeedstudio.com/Grove_System/)、[M5 Unit Hub](https://docs.m5stack.com/en/unit/Unit_Hub)。[来源抓取摘要](evidence/playable-connections-20261127/sources.json)保留原始字节校验。
