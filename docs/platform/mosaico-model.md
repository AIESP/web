# ESP-Mosaico 官方外壳模型

`espressif-esp-mosaico` 已采用官方 **ESP-MOSAICO.3mf** 的主壳和两件按键。显示盖板、PCB 占位层和背面外观分别保留来源标记；没有把三件外壳 CAD 称作完整整机 CAD。产品运行记录见[运行报告](mosaico-runtime.md)，本页黑屏截图只用于结构检查。

## 来源与许可

[官方 Core Unit 硬件页](https://mosaico.ai/en/hardware/bzWKymkXPu95)直接提供 [3MF](https://mosaico.ai/api/v1/files/attachments/1/9734120a8783.3mf)和[装配说明](https://mosaico.ai/api/v1/files/attachments/1/255888ae365a.pdf)。3MF 于 2026-11-14 16:03:31 UTC 获取，17,727,347 字节，SHA-256 为 `aa84074593344c37684cc2f36c58b5698ed5b695246e701ff05e49d325c176b3`。它绕开了此前无法直接取得文件的 MakerWorld 页面，但没有改变原文件的许可。

3MF 内的许可原文为 **MakerWorld Exclusive License**，作者为 ESP-Mosaico。转换结果保留该名称和[许可入口](https://makerworld.com/en/exclusive-model-policy)，不将厂家几何改标为 MIT，也不声明取得开放再分发授权。自行生成的显示/UNKNOWN 占位和文字 SVG 单独使用仓库许可；商标与参考照片仍保留原权利。原始 3MF 和第三方固件没有进入仓库。固定 URL、获取时间、字节数及摘要保存在 [source-manifest.json](../../web/platform/assets/espressif-esp-mosaico/source-manifest.json)和 [LICENSE-Model.txt](../../web/platform/assets/espressif-esp-mosaico/LICENSE-Model.txt)。

## 保留的几何与装配

原件共 **23,732 个三角形**：主壳 19,916，白色双键联体 2,976，橙色 AI 键 840。全部保留，没有简化、裁切、非均匀缩放或补猜背盖。主壳前后贯通；另一个磁吸背盖附件不在本模型中。

单位保持毫米。先应用各 component 变换，再应用 `Metadata/model_settings.config` 的 `assemble_item`；`3D/build` 的打印盘排版不参与装配。平台统一变换为绕 Z 轴旋转 180°、Z 平移 −5.550025463104248 mm：+X 向屏幕右，+Y 向上，+Z 向显示面外。全部原变换、原件边界、三角形数量和语义分组见模型的 `sourceGeometry`。原坐标 +Z 朝向显示面，是依据官方装配图、螺钉柱和按键内部肩台核对的方向推断；官方图没有标注坐标轴。BOOT/POWER 左右关系另据官方 FAQ 与 V1.2 照片确认。

白色联体按完整三角形分成 `button-boot`、`button-power`、`button-link` 三个渲染组，仍属于同一装配件；没有剪掉或复制中间连杆。BOOT 保持 USB 左侧 GPIO61，AI 保持顶部右侧 GPIO7。POWER 接硬件电源控制器，没有 GPIO 热点。射线检查覆盖两颗可操作键的最近可见面、POWER 无输入，以及屏幕中心和偏角触点的 UV 方向。真实运行时屏幕直接使用客体 framebuffer；静态参考图不会覆盖它。

默认颜色来自 3MF 打印配置：主壳和白色双键为 `#CBC6B8`，AI 为 `#FF671F`。这是厂家文件的打印耗材配色，不是生产塑料的实测色值。金色、半透明紫色只改变外壳材质，按键、屏幕、USB、PCB 与背字保持自身材质。

## 明确保留的未知项

3MF 没有显示屏、PCB、连接器、螺丝、电池或扬声器 CAD，也没有明确的 V1.2 机械版号。与 CoreBoard/BaseBoard V1.2 的对应关系来自官方装配说明及可见布局，不能据此认证全部机械差异。

当前正式模型已包含 after05 及此前屏幕、可见 PCB、印刷与接口修复。2026-12-07 的[逐口与屏壳 CPU 复核](evidence/ports-espressif-20261201/round21-doc-consistency-20261207/cpu-observations.json)绑定模型 `79318548…`、几何 `6e82682e…`，用于纠正本页沿用旧资产数值的问题。本次是 **doc consistency repair**，没有修改几何，也没有提升整机或端口的完成状态。

显示盖板 **43.3×43.3×0.7 mm**、显示有效区 **38.39×38.39 mm**、LCM **40.29×41.09×0.8 mm** 和 OCA **0.18 mm** 来自 H0216F002AMT004-1 V1。当前名义堆叠如下；这些装配 Z 依赖 CAD 座台与模型注册，不是实机剖面测量：

| 对象 | 当前模型 Z（mm，+Z 朝显示面外） | 依据与边界 |
| --- | --- | --- |
| CG 盖板 | 后面 4.75，前面 5.45 | 后面贴合 CAD 座台；R5 与绝对装配位置仍为估算 |
| LCM 模组 | 后面 3.77，前面 4.57 | 从 CG 后面扣除 0.18 OCA 与 0.8 LCM 名义厚度；Y=−0.415 为图纸约束的注册估算 |
| AA 客体帧承载面 | 4.59，完整 38.39×38.39 | 在 CG 前面以内约 0.86 mm；具体发光层深度未知，不能视作材料剖面 |
| CAD 前框最高面 | 5.54997015 | CG 前面低约 0.09997 mm；下边中部存在原始 CAD 开口，座台并非整圈连续 |

旧说明的 CG 前面 6.25、显示面 6.26 mm 不适用于当前资产。CG 是实际机械与输入首个命中面；按其来源注册把接触点映射到完整 AA。显示面使用传入的客体纹理，未抬到玻璃外侧。CG 的透光渲染参数是视觉估算，不能据此认证实物光学或触摸传感器标定。正面直边每侧名义边框为 `(43.3−38.39)/2=2.455 mm`；圆角、隐藏 FPC 与装机公差仍未闭合。

`pcb-main`、`pcb-base` 保持稳定 ID 与 **UNKNOWN**。当前板形、开孔、可见器件外形、印刷和部分线段已有同型号照片依据；它们仍是照片重建与估算高度，不是板级 CAD、铜层或完整 BOM。CoreBoard 名义中面 Z=2.1、BaseBoard 中面 Z=−4.9、各厚 1 mm 均沿用占位估算。背面深色表面属于 BaseBoard，不是官方背盖。四个背面可见螺丝的头体与凹面表示四颗紧固件；装配指南另画出的四颗 CoreBoard 螺丝，其装机尺寸仍未知。隐藏螺纹、完整线束及精确插合没有补齐。UNKNOWN 的本轮 GPU 可读性未重新验证。

四组外露口的稳定图 ID、当前口沿架与刚体归属如下。坐标为毫米模型装配架；`n` 朝外，`u` 为切向。它们是当前注册结果，不是新的安装精度测量。

| 图 ID／来源身份 | 口沿中心 (X,Y,Z) | n；u | 承载刚体 |
| --- | --- | --- | --- |
| `usb-c`／CoreBoard USB | (0.001, −21.95, −1.6310275) | (0,−1,0)；(1,0,0) | `pcb-main` |
| `module-left`／前视 H2 | (−21.95, 0.014, −2.0510275) | (−1,0,0)；(0,1,0) | `pcb-base` |
| `module-right`／前视 H1 | (21.95, 0.014, −2.0510275) | (1,0,0)；(0,1,0) | `pcb-base` |
| `back-pads`／七个背触点组 | (−0.0704895284, −15.2266176142, −5.48) | (0,0,−1)；(−1,0,0) | `pcb-base` |

USB 仍是位于原厂开口内的通用视觉口。原理图 USB2 设计料号 `161N-4OSD43` 的系列组件候选与安装 datum 调查尚未采用为正式模型；0.5610275 mm 是占位板面与条件系列图注册的差，不是实测安装错位，不能用来移动 PCB。左右 2×10 排母保留原 CAD 2.54 mm 孔阵列，黑壳深度采用 6.2±0.5 mm 条件照片估计；供应商通用系列图 8.5 mm 与它的冲突仍未解决。七个背触点的 XY 来自条件照片标定，Z 继承名义板厚。精确实装版次、pin1、插深与止挡尚未确认，四口均保持机械草稿与 `allowConnections=false`。厂家 CAD 的侧孔、通风孔和按键纹路仍原样保留。

## 核验结果

[本轮几何核验](evidence/ports-espressif-20261201/round21-doc-consistency-20261207/geometry-verification.json)重新读取固定原始 3MF，与当前正式几何逐一比较 71,196 个原件顶点实例，Float32 导出最大误差 **0.000000479 mm**；23,732 个原三角形全部对应。主壳为 **44.8980027×44.8980027×11.10000038 mm**。这个尺寸只描述壳，不是完整产品制造尺寸。原[几何核验](evidence/mosaico-model-official/geometry-verification.json)保留历史身份。

[原照片对照参数](evidence/mosaico-model-official/alignment.json)属于当时资产与相机，保留正斜视/另一斜视盖板拟合 RMS 6.77/3.39 px、外壳角点平均偏差 10.09/8.03 px 及约 ±5 px 的地标不确定度。它不因本页更新而成为当前盖板高度或后续资产的照片验收；**没有通过整机 1:1、完整照片或制造公差验收**。

历史无头浏览器记录包含[原色](evidence/mosaico-model-official/mosaico-official-isometric.png)、[背面](evidence/mosaico-model-official/mosaico-official-back.png)、[USB/双键边](evidence/mosaico-model-official/mosaico-official-bottom.png)、[金色](evidence/mosaico-model-official/mosaico-official-gold.png)、[透明紫色](evidence/mosaico-model-official/mosaico-official-purple.png)与[完整展开](evidence/mosaico-model-official/mosaico-official-expanded-purple.png)，身份见[原回执](evidence/mosaico-model-official/receipt.json)。这些图与更早的[照片估算模型回执](evidence/mosaico-model/receipt.json)均保持历史资格，不转签本轮。

本轮仅调用当前生产 `createManufacturerModel` 作 CPU 构造与射线检查：四口正交架、旋转与 0/50/100/0% 展开后的承载相对架、屏/CG 同步及 20 次精确复位均通过；八个座台采样保留下边中部开口，三处 CG 接触点映射到真实 AA 的 host UV。测试使用空 CPU 纹理，不评估像素、照片外观或 GPU 可读性。本页修正也不授予电气、协议或固件兼容。

## 重建

原始导入器仅用 Python 标准库；它重建最初的壳/按钮与估算显示层，不包含全部后续修复，不能直接覆盖当前资产或将它与当前模型 `cmp` 当成成功条件。当前资产的独立 CPU 复核命令如下；输出须指向新目录。

```sh
mkdir /tmp/mosaico-review-new
node tools/audit-mosaico-round21.mjs /path/to/assembled-source /tmp/mosaico-review-new/cpu-observations.json
PYTHONDONTWRITEBYTECODE=1 python3 -B tools/verify-mosaico-model.py --source /path/to/ESP-MOSAICO.3mf --output /tmp/mosaico-review-new
node --test tools/platform-mosaico-model-test.mjs tools/platform-mosaico-source-test.mjs
```

访问 `/platform/mosaico-model-review.html` 可复查三种配色和展开结构。此页不启动固件。产品的新默认固件为官方 **Vibe 0.3.0 raw 恢复镜像**，不含 Hello；完整 Hello 恢复项仍保留为 factory。下载链路和 CORS 检查见[下载回执](evidence/mosaico-download-20261115/README.md)，真实触控/按键后的固件结果仍由运行报告单独记录。
