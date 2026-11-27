# Unit 增量 026：五件来源模型与连接知识

本批：U179 Mini CAN、U024-V2 Joystick2、U130 Tube Pressure、U016 Thermal、U166 Mini OLED。前两件来自原 electronic-model-026；后三件由本 lane 的031顺延补入，避免021借用U034/U030/U119后重复计数。共享 catalog/index 留给统一注册；定义为 `research/batch26-entries.json`。五件均为 `visual-only`，没有客体外设、输入、帧缓冲、运行固件或已连接线缆。

## 精确来源与几何

厂家源固定为 M5_Hardware `18de3bb3087ea617c38642ba3eedd10dc9f17cbf`；全树996条、未截断。四件直接保留精确SKU的原始STL三角形，只进行右手正交刚性变换，不缩放，也不把打印排版副本当真实组件。

| SKU | 来源几何/照片 | 图纸或规格尺寸（mm） | 独立处理 |
|---|---|---|---|
| U179 | `U179_Unit_Mini_CAN/Structures/Unit_Mini_CAN.stl`，正反/斜照 | 24×32×10.2 | H/L/HV/G及G/V/T/R原图纸贴；固定橙色4P载体、真实空腔/四触点/检查窗口，散装螺丝插头不算机身 |
| U024-V2 | `U024-V2_Unit_Joystick2/Structures/Unit_Joystick2.stl`，正反/侧照 | 24×40×23.9 | 精确前后壳、红帽和导光件分别保留；原图背贴位于Y−1.1..18.47，红棕Grove口；无摇杆交互/RGB输出 |
| U130 | `U130_Unit_Tube_Pressure/Structures/Unit_Tube_Pressure.stl`，实PCB正面/斜照 | 24×32×12.5 | 按原照片HSV提取绿板轮廓和已指定白色中心孔，避免把黑色传感器遮挡误挖成板孔；包络/1mm板厚为估算，芯片、焊点表面与空心φ3气嘴独立；背贴SIG/5V/GND完整 |
| U016 | `U016_Unit_Thermal/Structures/Unit_Thermal.stl`，正反/斜照 | 24×32×8.6 | 实际光学面照片椭圆蒙版，φ9可见封装，未点亮窗口，无演示热图 |
| U166 | 无精确厂家CAD；本次成功重抓整机尺寸图、屏规格、未折叠PCB/FPC及组装照片 | 25.8×12×6.8；整机图高度6.75 | 独立裸板、双端Grove、玻璃/FPC重建；图纸板厚1mm，板形/四孔按照片估计；实际PCB丝印、焊接排线及金色U边/黑色折面分别贴图，不用白壳或一张整机图片代替 |

U166整机图给出12×11×1.4玻璃包络，所链Wisevision N042-7240TSWPG01-H16规格第A版写12×11×1.25；版次/膜/粘接关系未证实，保留差异。重建使用整机图包络，不猜隐藏泡棉或安装背衬。可见薄FPC/背纸厚度为估计；实际完整Three包络25.8×12×6.8775mm，与表格6.8差0.0775mm，在本次0.15mm检查容限内，不能据此声称工程尺寸或1:1照片拟合。

原图字符以确定性四边形透视、独立UV及透明边界保留，不重新排厂家文字。纸贴不参加壳体改色。五件的PCB工程状态均明确标注；U130与U166有可见板面资料也不代表工程布局/层叠已知。U130作者UNKNOWN位于估计背面；U166位于原图未布件带，使用独立512×128粗体透明贴图。三件其余板包络使用可读UNKNOWN。

Joystick2背贴约50.78%有效投影跨过原生后壳窗口；目标背照证明连续纸面，因此只增加明确的薄纸桥，未添加隐藏塑料。其他原生壳纸贴有效投影覆盖99.87–100%，支承间隙约0.015mm。U166背贴在实板及可见粘接FPC之外，查看时单独移开；玻璃、FPC、PCB、焊接插口及可见元件不拆散。所有查看分层均不是已验证的物理拆机步骤。

## 连接与仿真边界

| SKU | 逻辑与电气证据 | 多模块/Hub/跨品牌约束 |
|---|---|---|
| U179 | TJA1051T/3物理收发器；VCC5V、VIO3.3V；黄CAN_TX/白CAN_RX，HV端9–24V；固定120Ω跨H/L，非隔离 | 需要真实主机CAN/TWAI；多个节点接差分H/L而非并联Grove RXD。两块120Ω并联60Ω、三块40Ω，不能因菊链就忽略终端。降压经DSS34接Grove同一5V网，双源需明确回灌路径；Qwiic I²C不能被动转换 |
| U024-V2 | STM32G030F6P6、Hall、I²C0x63，SDA/SCL各10k到3.3V，外部5V经HT7533 | 同址需独立总线/通道或逐个改地址；不可将它当U024-C的0x52/MEGA8A。信号可作为3.3V I²C候选，但独立5V必须与Qwiic3.3V电源隔离 |
| U130 | MCP-H10-B200KPPN；白线模拟输出、黄NC；外部5V/内部3.3V。官方Learn：P[kPa]=100×Vout[V]−110 | 不是I²C；多个输出不能经被动Hub短接，需独立ADC或模拟切换。其他品牌Grove Analog若用黄SIG必须改映射。0.1–3.1V/−100–200kPa与零压1.1V为标称公式，不是实测校准 |
| U016 | MLX90640 32×24、110°×75°、I²C0x33；4.7k上拉到外部5V，内部3.3V | 芯片数据表第11版明确SDA/SCL耐5V，不等于同总线Qwiic器件耐5V。跨接需电平域处理/独立5V与VCC隔离。同址、EEPROM修改寿命、帧/子页流量、上拉和电容均需计入 |
| U166 | SSD1315、72×40白OLED、0x3C；双Grove的5V/GND/SDA/SCL直接并联；内部HT7533及4.7k到3.3V | 两口是被动延长，不是ChainBUS或独立通道；第二只同址屏会冲突。文档3.3V是内部逻辑，不能推为Qwiic直接供电整板；两口电源也相连，不能任意双源供电 |

所有主控差异均按精确Core/Stick/Atom等型号、实际已实现控制器、端口GPIO/电压/上拉和电源路由再绑定；官方示例不是运行兼容性证据。未证实局部物理pin1/镜像/插合的端口保留锚点位置资料但 `allowConnections=false`，不显示已连接。完整观察与后续行为方案见本批connections JSON及五件knowledge。

Joystick2内部固件固定到 `e850f0fe1420402380884ad02c5c3263a0445e32`：留存README、完整树、main/ADC/I²C源码及许可证，列出bin/hex候选链接，未下载或执行镜像。V1源码支持地址/校准持久化、轴/按钮/RGB/版本寄存器及条件引导入口。ADC配置为12位右对齐，回调使用65535−DMA值；与文档16位0–65535输出范围有差异，不能据文档声称16位转换精度，后续行为须选定版次处理。其余四件是直接ASIC/模拟/收发器电路，主机示例不冒充内部配件固件。

两份公开C源码仅生成去行尾空白/LF规范化归档以满足补丁检查；原始抓取文件和回执不改，`provenance.sourceArchives`分别保留原始/归档SHA、字节及算法。两条尺寸URL最初因未编码空格被抓取器拒绝，失败回执单独留档；按标准URL编码重抓成功，不把该失败当厂家缺图。其他原始CAD/图纸/照片/数据表按原字节留档；图片版权仍属厂家，不随项目MIT重新授权。

## 验证与复现

完成：94个资源与5个model.json独立无网络逐字节复建；全部已抓取来源SHA/字节核对；四件原生STL刚性/原三角形检查；实际Three完整包络、无输入/LED/已连接锚点、材料归属、固定组件与精确复位；原生纸面支承/纸桥与挂孔清空；706条基线加5条新knowledge及5个accessory定义schema；五张11视图CPU联系表和五张800×800完整展开背视UNKNOWN可读性。U166没有可改色壳，改色视图保持裸板/玻璃/接口原材质。

```sh
PYTHONPATH=<OpenCV依赖目录> taskset -c 1-8 python tools/rebuild-accessory-batch26.py --output <新scratch目录>
node tools/verify-accessory-batch26.mjs --write
node tools/export-accessory-review.mjs --repo <仓库目录> --output <scene目录> --ids m5stack-unit-mini-can-u179,m5stack-unit-joystick2-u024v2,m5stack-unit-tube-pressure-u130,m5stack-unit-thermal-u016,m5stack-unit-mini-oled-u166
python tools/render-accessory-review.py --prepare <scene目录>
taskset -c 1-8 blender --background --threads 2 --python tools/render-accessory-batch26-review.py -- --input <scene目录> --output <render目录> --size 400 --samples 8
python tools/contact-sheet-accessory-batch26.py --scenes <scene目录> --renders <render目录> --output <sheet目录>
```

再以独立输出目录和 `--size 800 --views expanded-back`生成UNKNOWN证明。依赖版本在各 `model-plan.json`，环境为Python3.12.14、OpenCV4.12.0.88、cadquery2.7.0/OCP7.8.1.1、trimesh5.2.0、numpy2.3.5、Pillow13.0.0、Shapely2.1.2；CPU renderer为Blender4.3.2。重建命令无需联网、无需原始研究缓存。

仍待验收：真实浏览器/WebGL纹理排序、工作台/iframe、同角度数值照片拟合、工程PCB/隐蔽安装、客体协议/固件和物理硬件。本批CPU视图是定性复核，不替代这些检查。暂缓的A035-C/D/E仍为功能配件来源缺口，不按耗材排除，也不计本批五件。
