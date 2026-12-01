# 未校准外观预览

没有可靠机身尺寸时，模型可以声明 `unit: "displayUnits"`。它只能在独立外观预览中打开，画面持续显示「未校准展示 · 实机尺寸与线长未知 · 仅独立外观预览」。它不能进入主机配件装配、共享物理比例场景、接线或客体运行。

这项能力不新增任何配件，也不证明某款外观已核对。每个实际产品仍须单独保留来源、建模输入、完整可见功能件、UNKNOWN、材质/孔口检查和独立复现证据。

```json
{
  "unit": "displayUnits",
  "dimensions": null,
  "scaleCalibration": {
    "status": "uncalibrated",
    "scope": "isolated-preview-only",
    "physicalDimensionsMm": null,
    "leadLengthMm": null,
    "normalization": "说明用本型号哪些可见外形建立归一化展示坐标；不是毫米、实物线长或插合尺寸。"
  },
  "presentation": {"bodySizeDisplayUnits": [100, 60, 40]},
  "connectorAnchors": []
}
```

示例的三个数是合成坐标示例，不是任何产品尺寸。真实知识库尺寸与线长保持 `null`；尺寸来源后来补齐时，需重新生成并核验物理模型，不能只把单位标签改成毫米。

模型的 `boundsDisplayUnits`、`sizeDisplayUnits`、`centerDisplayUnits`、`outlineDisplayUnits`、`holesDisplayUnits`、`depthDisplayUnits`、`uvFromDisplayUnits` 及展开组 `offsetDisplayUnits` 使用展示坐标。加载器只在内部适配已有绘制函数的字段名，不缩放几何；公开原始元信息仍保留展示单位。展示模型中出现 `*Mm` 几何字段会拒绝加载。

调用方必须明确传入 `createManufacturerModel(product, texture, {isolatedPreview: true})`。通常由 `SceneView.setProduct(product, {previewOnly: true})` 转交。默认上下文继续接收既有毫米模型；未知单位仍拒绝。展示模型必须禁用全部锚点，不接受控制/输出行为或使用固定毫米尺寸的通用插座。口部应由该型号有依据的独立几何展示，不能借标准件的默认尺寸校准未知机身。

配件目录使用 `visual.unit: "displayUnits"`、相同 `visual.scaleCalibration`、`dimensions: null`、`model.status: "visual-only"`、空 `parameters` 和 `connector.allowConnections: false`。目录与模型的单位/校准声明必须一致。预览在加载、材质切换、展开和 WebGL 不可用时保留提示；切换回毫米模型时清除提示。

独立验证使用新增工具：

```sh
node tools/export-display-review.mjs --repo CHECKOUT --output SCENE --ids ID
python tools/render-display-review.py --prepare SCENE
blender --background --threads 2 --python-exit-code 1 --python tools/render-display-review.py -- --input SCENE --output CPU --size 640 --samples 12
node tools/platform-model-display-units-test.mjs
python tools/platform-model-display-units-schema-test.py
```

导出保留 `unit: "displayUnits"` 和 `boundsDisplayUnits`，不生成伪毫米包围盒。CPU 渲染中「1 展示单位 → 0.001 Blender 场景单位」只是成像约定，报告保留真实尺寸/线长未知。这些工具不改动既有毫米模型的通用导出器和 CPU 渲染器。
