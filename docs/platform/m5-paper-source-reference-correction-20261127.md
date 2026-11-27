# 三款照片重建配件的纸贴来源修正

U222、A152-EU868、A106-V21 使用尺寸图及照片重建。其来源表没有 `manufacturer-cad`，纸贴生成器却给三处标签保留了这个不存在的引用。

现将纸贴的第二个来源绑定到各自计划已声明的尺寸依据：前两款为 `official-docs`，A106-V21 为 `dimension-source-0`。纸贴照片来源、裁切、尺寸、承载位置、贴图、几何和重建计划均不改变，也没有新增 CAD 来源。通用生成器仅在实际来源表存在 `manufacturer-cad` 时沿用它，否则要求精确计划中的尺寸来源存在；缺少照片或尺寸来源会在裁切前拒绝。

使用发布 041 文件树中的三份原模型 gzip 快照和文件哈希，三款所有资产均通过离线重建。实际 Three.js 加载的 65、51、52 个 Mesh，在原厂外观、金色、半透明紫色和完整展开四种状态下，几何、UV、索引、材质、贴图与变换完全一致。两个缺来源负例均被拒绝。CPU 场景图比较不代表 GPU、插合、电气或客体运行验收。

```sh
python tools/check-m5-paper-source-references.py --output /tmp/paper-source-rebuild.json
node tools/verify-m5-relay-source-render-identity.mjs /tmp/paper-source-render.json --fixtures docs/platform/research/m5-paper-sourceid-fixtures/
node tools/verify-accessory-expansion-batch40.mjs
```

依赖版本见 `tools/requirements-model-batch38.txt`，CAD 环境沿用该批构建器所需的 CadQuery/OCP。验证结果位于 `docs/platform/evidence/m5-paper-sourceid-correction/`。这次修正不增加处理数量或模拟路由；原有功能性天线、松配端子和隐藏结构的部分适配说明继续有效。
