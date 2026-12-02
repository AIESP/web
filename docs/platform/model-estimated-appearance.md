# 来源估算外观提示

`unit: mm` 表示渲染坐标单位，不自动证明实机尺寸已测量。照片推算模型可以显式使用 `provenance.estimation`，由通用加载器读取；不从 SKU、模型名称或 notes 文本猜测。

当前估算外观契约：

- `status: estimated-mm`；`method` 和 `uncertaintyMeaning` 为非空文字。
- `bodySizeMm` 为三个有限正数，`bodyEstimatedUncertaintyMm` 为三个有限非负数；均是可追溯的建模估计，不是制造公差或统计置信区间。
- `leadLengthMm: null` 保留未核线长；`electricalPermissions: none` 不赋予任何电气权限。
- `warningZh` 为非空、最多 1000 字符的说明，用 `textContent` 显示。

显式声明该状态却缺少有效契约时，加载器拒绝它。未声明估算状态的原生 CAD 不显示此提示。该契约不修改旧 `displayUnits` 隔离限制、坐标转换或客体/连接能力，也不使用 `scaleCalibration` 冒充实机毫米校准。

加载器把验证后的说明放入模型独立的 `modelEstimate` 元数据。SceneView 聚合主模型和配件说明，在普通、独立预览、嵌入和 WebGL 回退视图保留；移除或切换模型时清理对应说明。对照片估算的观察端口使用只读来源身份，不能把展示方向当成电气插入轴。
