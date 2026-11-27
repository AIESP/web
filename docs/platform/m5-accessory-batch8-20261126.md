# For Stack 电子底座与 LLM 套件：批次 8

五件均为 `visual-only`，只提供来源、3D、知识和有条件的连接方案。没有新增 GPIO/I²C/UART、充电模型、MCU 固件或 AX630C/Linux 推理执行，也没有接通的线缆、伪控制或实机结论。候选目录见 `docs/platform/research/m5-accessory-batch8-candidates.json`（协调副本 `research/batch8-entries.json`）。

| SKU | CAD/展示范围 | 连接、电源与外伸边界 |
| --- | --- | --- |
| A014-D M5GO Bottom3 | 精确下壳与两条独立扩散窗原厂 STL；电池/PCB孔窗另据本型号照片近似 | CoreS3 专用；Port B=G9/G8、Port C=G17/G18，500mAh。不得继承 Bottom2/Core2 引脚。外壳改色保留独立扩散窗。 |
| M132 DIN Base | 精确 17mm 下壳原始三角形；不虚构隐藏电池位置 | 本体54×54、含针22.5mm。四个挂耳未安装；图纸装挂耳后62mm不当作当前本体尺寸。9–24V/DC5521；主机版本决定 B/C 引脚。 |
| K011-B-V11 PLC Proto | 原 STL 保留原位壳与夹件；剔除两套重复打印排版 | 9–24V。套装里的 RS485 板、导轨、M12 格兰头及散件不自动安装/焊接；不把任意原型电路视为已实现。 |
| K037 Base X | 官方 STEP 只有两片 DB9 支撑板，保留来源但不塞入照片中的 RJ12 底座；本体按图纸/照片重建 | STM32F030，I²C0x22；9–12V只驱动电机，不经此口给电池充电。规格26mm为本体，图纸含针总厚32.5mm。RJ11商品名/RJ12功能说明冲突保留，未验证插合与配线。 |
| K144 LLM Kit | 明确显示 Module LLM 与 LLM Mate 两组件；只有 LLM 使用 M140 原厂框体组件，Mate为照片/尺寸重建 | LLM=54×54×13、Mate=54×54×19.7mm。并排检查布局122mm不是成品尺寸，不推定叠层插深。两条随附 FPC 未接通；HT3.96-9P仍为未焊接DIY焊盘，不虚构端子。 |

原厂硬件仓库固定提交 `18de3bb3087ea617c38642ba3eedd10dc9f17cbf`。全部五件文档首 SKU 已与 storefront SKU 独立核对；CAD 目录匹配不会自动升级为完整产品或完整套件 CAD。原始文件、许可、抓取时间/大小/SHA-256、坐标变换、照片原图和遮罩均保留；厂家 CAD MIT 与照片权利分开。

PCB 使用独立照片面和真实支撑的 UNKNOWN 反面。A014-D 的电池窗口单独开孔，电池照片只用于独立电池表面；没有把整张产品照片覆到壳体。M-BUS、Grove、DC、端子、RJ12/RJ45、USB/FPC 的每口锚点记录均保留来源和未验证项；未经核实的三维 pin1 不显示连接线。闭合底座在查看展开时沿厚度加侧向移开壳体，目的是露出 UNKNOWN，不宣称是实物拆装轨迹。

## 检查与复现

- 真实 `createManufacturerModel`/Three.js 完整装配包围盒：五件通过；K037采用含针32.5mm，K144检验的是明确标注的双组件布局。CAD原值不整体缩放。
- 全部资产哈希、知识/候选目录 Schema、UNKNOWN 支撑面、无输入/无连接边界、金色/紫透/复位材质隔离和查看展开复位均通过。
- 在独立 scratch 离线重建，所有输出（输入、几何、照片校正、配方和模型元数据）逐字节一致；逐件 `rebuild-check.json` 保留工具哈希。
- 从真实 Three.js 网格、UV 和世界矩阵导出到 Blender Cycles CPU，检查原色正面/侧面、金色斜视和展开反面；没有发现裁入大片原图背景。总览见 `evidence/m5-accessory-batch8/cpu-contact.webp`，逐件回执 `cpu-review.json` 绑定最终模型哈希。

CPU 材质和字体与浏览器不同；小标签仍需缩放查看。浏览器 GPU、透明排序、严格同视角拟合、完整内部元件高度及制造公差都未被这些检查认证。闭合壳体内部、未安装散件、标准接口隐蔽触点的缺失范围继续保留。

```sh
python tools/rebuild-m5-accessory-batch8.py all --output /tmp/m5-batch8-rebuilt
node tools/verify-m5-accessory-batch8.mjs --write
python tools/check-m5-accessory-batch8.py --entries docs/platform/research/m5-accessory-batch8-candidates.json
```

重建只使用固定哈希的本地输入，依赖 `tools/requirements-model.txt` 的 NumPy、Trimesh、Pillow、OpenCV。几何基础函数复用已提交的批次5工具；无网络，不依赖私人队列。新增驱动或更改端口坐标、版本、堆叠关系后应重新核验对应边界。
