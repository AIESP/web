# ATOMIC 五件配件：独立接口与模型范围

本批是 A130 PortABC、A131 RS485、A136 RS232、A135 TFCard、A103 CANBus。它们需要另一个 ATOM 主控；没有把底座或不含主控的商品伪装成 ESP32 整机。

| SKU | 接口与主控约束 | 资料冲突/未决项 |
| --- | --- | --- |
| A130 | 底部九针分出独立 Grove A/B/C：I²C、GPIO、UART；原 ATOM 的 A黄25/白21、B黄23/白33、C黄22/白19；S3 为38/39、7/8、5/6。不是并联 Hub，不增加 GPIO。 | 表格64×24×29mm与本型号尺寸图24×48×17.5mm不一致。模型按后者。 |
| A131 | SP3485EE TTL/RS485转换；四位3.96mm外端子；官方当前描述6–24V降压到ATOM5V。 | 不把TTL引脚与差分A/B直接互连；外供电反灌/压降未模拟；VH/HT3.96称谓不一致。 |
| A136 | MAX232 TTL/RS232转换；外部12V降压到5V；RS232线与TTL侧分开。 | 产品针表/原理图/ATOM贴纸为bus3 RX/G22、bus5 TX/G19；官方compat UART模板反向。保留冲突，不自动判定。VH/HT名称差异保留。 |
| A135 | microSD卡槽，SPI MOSI/CLK/MISO；官方16GB FAT/FAT32。 | 未核清CS主控映射：针表只列三条SPI线，原理图CS仅见上拉；不能直接放到共享SPI总线。无客体卡传输或默认卡挂载。 |
| A103 | CA-IS3050G隔离CAN收发器、隔离DC-DC；外端子CAN_H、CAN_L、NC、SHIELD；主控需提供CAN控制器。 | 通用针表中的UART字样不代表UART转CAN。±12V是CAN共模范围；第三端子NC，不能继承A131/A136作为12V供电入口。 |

官方兼容数据对五件均显式排除 C008-C（ATOM Echo）。原 ATOM、ATOMS3、ATOMS3R 的物理bus同位GPIO不同；知识记录保留每款的映射，型号家族不是固件/电气兼容证明。未将供电5V偷换为全部信号5V容限。全部目录条目使用 `model.status: visual-only`，没有新增GPIO/UART/SPI/CAN客体行为。

五款产品页未链接自己的 Structures，固定 M5_Hardware tree `18de3bb3087ea617c38642ba3eedd10dc9f17cbf` 中没有这些精确SKU路径。检索回执和原始树的压缩快照在 `evidence/atomic-batch3-cad-discovery/`；这只是该资料范围的结果，不是全网不存在CAD的断言。

外壳按各 SKU 的官方尺寸图和多视图照片重建，不标“原厂SKU CAD”。共同取得的原厂 `Common/Atomic_Type_A/Structures/Atomic_Type_A.step` 是20×43.8×1mm的空白PCB轮廓模板；以原始坐标做刚体放置，不缩放，不把其当成目标SKU PCB布局。板的两面实际承载面都保留UNKNOWN，壳体/端子/九针与PCB分别声明。前面照片只提供可见外观，独立孔洞、螺柱、九针、螺丝及明显立体封装已在纹理中遮掉。小器件高度、隐藏结构和颜色校准仍未知。

模型包括空腔端口、九根独立插针、灰色通孔支撑、可见座内紧固件、底部安装孔/挂孔、独立纸贴；A130的61个散热孔中心从该款官方照片平面变换提取，参数在 `ventilation-measurements.json`，孔半径和隐藏壁厚为估算。只建有证据可见的散热孔，没有把它复制到被纸贴遮住、内部未知的其他SKU。厂商图纸中17.5mm与规格表18mm均保留，预览采用17.5mm图纸值。

所有接口都记录来源、口沿估计坐标和朝外方向；未完成逐针三维插合核验，全部禁止已连接线缆/自动吸附。九针底座不会伪装成Grove。A135声明真实 `microSD` 接口，但配件卡传输尚未实现；64MiB FAT32默认卡政策应在实际接入存储链路时沿平台合同实现并保留已有用户镜像，不能用空图片冒充读卡。

复现与检查：

```sh
python tools/build-atomic-accessory-models.py --output /tmp/atomic-rebuild
node tools/verify-accessory-batch3.mjs
```

`model-plan.json` 包含所有外壳参数、裁切/遮罩、源CAD变换和逐文件hash。重建默认离线，必须与保留的模型/资产hash一致；没有依赖临时照片目录。使用现有 `tools/requirements-model.txt`；首次导出使用OpenCascade7.8.1.1与OpenCV4.12.0.88，版本差异须由hash比较暴露。源照片版权仍归M5Stack，未改成项目MIT；公共PCB模板MIT许可独立保留。

Three.js真实装配检查包括全部几何：A130为24×48×17.5mm，其余为24×48×17.525mm（独立纸贴防闪烁偏移0.025mm）。这是几何一致性，不能作为制造精度或照片拟合分数。九针随板保持固定，外壳分层复位无累计位移；未知文字在实际板面，纸贴不在可改色外壳集合；无错误主机输入和已连线锚点。图像解码在此检查中使用替身，不代表GPU验收。

五个型号均已通过离线重新生成及逐资产hash比较、知识schema/引用检查和完整装配合同检查。浏览器正反侧视、孔洞近景、纸贴材质/透视、UNKNOWN可读性、金色紫透、mini/iframe仍标pending；没有声称1:1或实机验证通过。

## UNKNOWN 显示修正

五件使用独立 `unknown-label.png` 透明纹理替代查看器通用小字。字图512×128，DejaVu Sans Mono Bold100px，物理平面仍15×3.8mm；实际非透明字形高2.256mm。前后面仍在原板载位置，没有向外悬浮或避开外壳来冒充可读。两面均使用`kind: label`与`pcb-unknown-*`语义ID，不属于可改色外壳或用户贴纸。

重建脚本保存固定TTF与字体许可，Pillow13.0.0/FreeType2.14.3按字形墨迹包围盒居中栅格化，不使用厂商字体/丝印或网络CDN。`unknown-label-check.json`绑定最终模型/PNG hash，公开字形alpha边界；板面中心与四角均射线核对原生模板板面z1.5/2.5mm，避开通孔与缺口。此前模型与验证hash在`*-before-readable-unknown.json`中保留。该检查证明实际支撑和字图大小，公开工作台中的视觉可读性仍需独立复核。
