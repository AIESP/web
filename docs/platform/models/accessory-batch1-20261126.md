# 五件配件：原厂外壳、连接事实与模拟边界

本批五件的外壳均来自 M5Stack `M5_Hardware` 固定 tree `18de3bb3087ea617c38642ba3eedd10dc9f17cbf` 下各 SKU 自己的 STL。保留源毫米几何、原始装配和刚体变换，剔除平移的打印排版重复件。没有整包缩放或通用盒体替代。

| 配件 | 电气与路由事实 | 本批范围 |
| --- | --- | --- |
| PaHub v2.1 · U040-B-V21 | PCA9548AP；上游 Grove I²C；六个分支；默认 0x70，DIP 选择 0x70–0x77。地址隔离取决于软件选通通道。 | 壳体、七个空腔插座、DIP/芯片近似、PCB 照片和背贴。 |
| PbHub v1.1 · U041-B | STM32F030F4P6；主机 I²C 默认 0x61；下游为寄存器控制的 GPIO/ADC 等功能，不是透明 I²C 并联。 | 壳体、七个插座、独立控制器、PCB 照片和背贴。 |
| ChainBUS · U212 | 左右 IN/OUT 为 Chain Bus UART 115200 8N1；上方是 I²C/GPIO/ADC 扩展。三口不是同一并联网。 | 三件原厂结构装配、三个插口、有真实缺口的背贴。 |
| Dual Button · U025 | 黑 GND、红 5V、黄 Red Btn、白 Blue Btn；两路 GPIO 输入。 | 壳体、11.5 mm 两色按钮、背贴。 |
| Relay · U023 | 黑 GND、红 5V、黄 DIN、白 NC；GPIO 驱动 SPDT 继电器。 | 壳体、继电器/三接点端子近似和背贴。 |

五件目录均为 `model.status: visual-only`；客体 GPIO/I²C/UART、mux、MCU 命令、按钮输入、线圈/接点与负载行为均未实现，未实机验证。官方 5V 针脚是供电事实，不证明信号的 5V 容限。线色信号与逐口三维 pin1 方向分别记录；后者未完成独立核验，全部 `allowConnections: false`，不会显示误导性的已插线缆。与 Qwiic、其他 Grove 主机及 M5Stack 主控的兼容性须继续逐项核对协议、供电、逻辑电平和映射。

原厂 STL 没有完整板级 CAD，`pcb-main` 保留 UNKNOWN。PaHub/PbHub 暴露正面采用该 SKU 官方照片，插座和主要独立芯片投影已遮掉；反面、层叠、隐藏元件和板厚仍未知。补建器件、插座和紧固件的隐藏尺寸标为照片/图纸约束近似。一个可见后壳螺丝和 U023 三个端子螺丝分别保留，内部螺纹与长度没有猜测。

U023 官方产品表写 8 mm，独立尺寸图完整装配写 14.6 mm：保留 8 mm 原厂壳体，按图纸补凸出的继电器/端子，在知识中保留矛盾。U025 壳体 12 mm，加按钮达到官方 15 mm。U212 壳体纵向 26.6795 mm，上方插座使完整外形达到 29.8 mm。

`model-plan.json` 保存组件、变换、照片裁切/遮罩/透视四角、纸贴承载面与插口锚点。原始 CAD、必要照片、CAD MIT 许可、图纸/协议已留存；M5Stack 照片没有重新许可为项目 MIT。逐源 URL、最终地址、UTC、字节数及 SHA-256 见 knowledge 和对应 `evidence/<id>/source-audit.json`。

离线重建示例：

```sh
python tools/rebuild-product-model.py build m5stack-unit-pahub-u040b-v21 --scratch /tmp/rebuild-pahub
node tools/verify-accessory-batch1.mjs
```

依赖入口为 `tools/requirements-model.txt`；初次透视校正使用 OpenCV 4.12.0.88。输出必须复核固定 hash，不能只看运行成功。五个型号均已从已提交原始输入离线重建，所需模型资产 hash 比较全部通过。

`verify-accessory-batch1.mjs` 使用真实模型加载器、Three.js 装配与 `Box3`，仅替换图像解码；检查资产 hash、包含补建零件的完整尺寸、UNKNOWN 承载面、无错误输入/连线和爆炸复位。五件共 25 项原生几何/外壳检查通过，完整装配三轴误差不超过 0.026 mm（纸贴防闪烁偏移约 0.025 mm）。最终 hash 与完整数值见 `assembly-check.json`。该检查没有 GPU，不是照片对齐或制造精度证明。

浏览器正反侧视、贴纸孔洞近景、金色/紫透、UNKNOWN 可读性、mini/iframe 与交互仍分别标记 pending。不宣称已通过 1:1，不将外观完成等同于固件模拟完成。

## U023 正面标识补全

从已固定的官方photo4恢复蓝色COM/NO/NC纸贴和继电器顶面实际印刷，未生成新文字。蓝纸独立12×3mm，位于原厂CAD真实凹面z5.0mm之上0.025mm；其四角在原厂凹面x±6.1、y17.8–21.0mm内。它在爆炸图随前壳移动。

橙色继电器顶标是原壳体上的表面印刷，不是白色纸贴：原图仅取内侧137×88像素，承载面14×9mm，置于既有近似继电器顶面z11.8mm之上0.025mm。源图的左侧模具接缝/阴影条带已用明确alpha排除；不把它画成新的物理结构。两处均有固定裁切/遮罩和局部UV，不投影到端子、螺丝、孔壁或机壳。

新模型与纹理hash绑定当前verification；前版本验证保留为`*-before-front-markings.json`。修改仅增加两张有来源的表面标识、对应派生平面和支撑分组，未改变厂家壳体、已有器件、电气支持和连接边界。离线重建11项资产全部一致；完整Three.js装配保持24×48×14.65mm（两面防闪烁偏移合计0.05mm）。金色/紫透、斜侧面、贴纸随壳复位和公开查看器仍需独立视觉复核。
