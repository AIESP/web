# For Stack 配件批次 5

本批提供五个独立 SKU 的来源资料、可离线重建的 3D 外观和连接边界。模拟状态均为 `visual-only`：没有新增客体 GPIO/I²C 行为、伪按键、自动接通的线缆或任意 Core 系列堆叠。候选目录条目由整合方读取 `docs/platform/research/m5-accessory-batch5-candidates.json`（协调副本为 `research/batch5-entries.json`），本批不改共享配件目录或知识索引。

| SKU | 模型来源与范围 | 电气/连接要点 |
| --- | --- | --- |
| M024 Module BUS | 明确复用 M001 的原厂 54×54×6.6 mm 框体；M024 本型号板面照片、图纸和单独引出区域 | 200 孔原型板、M-BUS 共享信号。附送 2×15 直角排针未安装，需切侧栅、焊接；未虚构已装排针。 |
| M123 ExtPort for Core2 | 本型号框体 STL 原三角形；保留 KiCad PCB 原文件，50 mm 切角板、1.6 mm 板厚、安装孔与器件参考位置有依据 | 四 Grove B/C/D/E，四组三选一开关；每组只能一位 ON。G34/G35/G36 为经典 ESP32 输入脚，不作通用输出。额外未装 Grove footprint 不当第五个接口。 |
| M001 Module Proto | 本型号框体 STL 原三角形，原厂照片板面与 30 针堆叠连接器近似 | 260 孔、1 mm 孔径、2.54 mm 间距。未指定焊接电路，没有默认传感器行为。 |
| M032 Proto 13.2 | 当前审计官方树无精确 CAD，按本型号图纸和正/侧/斜照片重建外框与开口 | 169 孔。附送 HT3.96、Grove、DC 插座处于未焊接状态，不推定连线；未取得独立完整背面板照片。 |
| M014-B Servo2 | 当前审计官方树无精确 CAD，按本型号图纸和正反侧照片重建外框、两组舵机接口及 XT60 外形 | PCA9685，0x40–0x47；默认 ALL_CALL 0x70 会与 PaHub 等冲突。逻辑 3.3 V 与两组舵机 5 V 分离，外部 XT60 输入 6–12 V。 |

厂家硬件仓库固定提交为 `18de3bb3087ea617c38642ba3eedd10dc9f17cbf`。M001/M123 的 STL 均只有一组连通框体；保留原单位与刚体变换，不整体缩放，也没有将文件名中的 Board 当作完整元件 CAD。M123 KiCad 文件未发现内嵌 STEP，只有标准 WRL 模型路径引用；因此没有虚构已获得完整 PCB 三维总成。原厂 CAD MIT 许可与照片权利分别保留。

五个模型均保留稳定的 `pcb-main`、背面 `UNKNOWN`、独立板面照片、四个可见紧固件、M-BUS 前后连接器几何及逐口锚点记录。照片以原始板面四角作单应校正，独立排针、螺丝与安装孔被遮罩；纹理不随外框改色。未知的堆叠插合与 pin1 不产生连接线。展开仅分离框体，PCB、排针、端子与其锚点保持同一参考坐标，复位无累计偏移。

M001、M032、M014-B 规格表写 54.2 mm，尺寸图写 54 mm。保留两条来源，本模型采用图纸 54 mm；没有缩放原厂 CAD 掩盖 0.2 mm 差异。Prototype 焊盘小孔保留照片外观，尚未逐孔几何钻孔；连接器隐藏尺寸、端子插合、螺纹和完整内部元件高度仍未验证。

## 验证

以下项目已执行，逐件回执位于 `docs/platform/evidence/<id>/`，对应最终模型和纹理哈希：

- `verify-m5-stack-accessory-batch5.mjs` 使用真实 `createManufacturerModel` 和 Three.js `Box3`，汇总框体、照片面、PCB、排针、端子和螺丝后的完整装配尺寸。五件均符合图纸标称 54×54 mm 及各自总厚度，数值误差小于 0.000003 mm；此结果只验证标称外包络，不代表补建组件达到制造公差。
- 检查全部资产 SHA-256、模型三角形边界、PCB 照片与可改色外框的材质边界、无输入/无连线出口、UNKNOWN 支撑面及展开/复位。
- 知识记录和五个候选配件条目通过本地 JSON Schema；逐项来源引用和保留源文件哈希核对通过。
- 在独立 scratch 输出目录离线重建五件，所有生成文件、几何、照片校正纹理和模型元信息均逐字节一致，回执为 `rebuild-check.json`。

Three.js 验证中的纹理解码采用测试替身，不代替 GPU、纸贴侧视、透明排序或肉眼可读性验收。同视角渲染/官方照片叠图、原色/金色/紫透、工作台/mini 浏览器检查仍标记 pending。没有固件运行或实机验证结论。

## 离线复现

依赖 `tools/requirements-model.txt` 中的 NumPy、Trimesh、Pillow、OpenCV，以及目录验证所需 JSON Schema 依赖。例：

```sh
python tools/rebuild-m5-stack-accessory-batch5.py all --output /tmp/m5-stack-batch5-rebuilt
node tools/verify-m5-stack-accessory-batch5.mjs --write
python tools/check-m5-stack-accessory-batch5.py --entries /path/to/batch5-entries.json
```

重建工具只读取每个资产目录的 `model-plan.json` 与固定哈希输入，不访问网络。原始照片、图纸、实际使用的 CAD/PCB 文件、遮罩与单应变换均随对应模型保留。调换型号、缩放 CAD、改针序或加入真实驱动后，必须重新验证相应边界。

## M032 板面照片投影修正

旧配方把 800×800 原图顶部白背景误当板面（顶部点 y=17/18，而实物板面约 y=169–176），造成上方白带与图案压缩。修正采用四个可见安装孔的图像中心和官方 44 mm 孔距标定单应变换，再反算板面四角；没有缩放完整产品图，也没有修改几何或原始照片。物理 UV 范围仍是 50×50 mm。

新增 `tools/check-m032-pcb-calibration.py --write` 检查最终 UV/投影：四个孔的标称投影正确，原图白背景点映射在板外，上部保留网格和 M5 印刷。部分孔受遮挡，中心估计约有 1.5 像素不确定性，不将投影代数误差当作制造精度。

修后在独立 scratch 离线重建，11 个输出逐字节一致；实际 Three.js 装配验收通过。另导出真实 Three 场景，在 Blender Cycles CPU 检查原色正面、金色/紫透斜视、展开正面，白带已消失。对比图与回执位于 `evidence/m5stack-module-proto132-m032/pcb-calibration-comparison.webp` 和 `pcb-offline-review.json`。该检查不替代浏览器 GPU、透明排序或严格同视角照片拟合验收。
