# 三款继电器配件的尺寸来源引用修正

U122、U131、U097 的尺寸图已保存在各自资产目录，来源表使用 `dimension-image`。模型的部分 `sourceIds` 却写成了不存在的 `dimensions`，导致来源链接无法解析。修正只将这三个精确 SKU 的引用绑定到已有尺寸图：模型共 14 处数组（13 处接口声明、1 处 PCB 声明），重建计划另有 10 处锚点引用。

每款图纸的归档文件名、SHA-256 和知识记录必须同时一致。重建器对这三款选择 `dimension-image`，同批两款 DELIXI 配件继续使用它们自己的 `dimensions` 来源。没有增加来源、改变原抓取时间或从其他 SKU 借用图纸。

验证使用文件树 `907a0ff255a4dbbe6d5bc46466c0c4ff4b02bf0c` 中保留的六份模型／计划快照及 48 个资产文件校验值。快照与验证脚本可以离线读取，不依赖历史提交对象或临时工作目录。

- 三款完整重建共 48 个文件。除模型的来源引用外，几何、贴图、原始 CAD、参考图、许可证及知识记录保持相同；模型的 artifacts 字典允许键序不同，但每个文件名和校验值必须完整相等。
- 三个错误图纸 SHA 的负例均被拒绝。
- 实际 Three.js 加载后的 23、31、43 个 Mesh，在原厂色、金色、半透明紫色和完整展开四种状态下，几何属性、UV、索引、材质、贴图文件及变换完全一致。该检查是 CPU 场景图比较，没有新增 GPU 验收结论。

复现命令：

```sh
python tools/check-m5-relay-source-references.py --output /tmp/relay-source-rebuild.json
node tools/verify-m5-relay-source-render-identity.mjs /tmp/relay-source-render.json
python tools/check-m5-accessory-batch18.py --entries docs/platform/research/m5-accessory-batch18-candidates.json
```

数值依赖使用 `tools/requirements-model-batch38.txt` 固定版本。结果位于 `docs/platform/evidence/m5-relay-sourceid-correction/`。

这次修正不增加处理数量，不改变接口位置、pin1、镜像、插合、线缆权限、电气兼容性或客体行为。此前发布的连接审计仍是其原有快照；当前来源链接修正由本报告单独记录。
