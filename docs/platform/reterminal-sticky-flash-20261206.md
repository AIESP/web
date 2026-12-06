# reTerminal Sticky 官方 1.2.0 的 32 MiB Flash 路径

固定官方镜像 `5cd55031ddee26cf32ed9e01dd89ed8d820bdbfe752d0140b136177fab26a2a2`
现有一个可正常取得的[官方 GitHub 发布地址](https://github.com/Seeed-Projects/OSHW-reTerminal-Sticky/releases/tag/firmware-official-v1.2.0)。
官方仓库 `53b67d8536bb187f5a456912ef1a6912155e01d3` 的 `firmware/README.md`
列出同一 SHA-256。下载得到 33,292,288 字节，原官网链接的 403 与这份成功下载分别记录；
本次未改目录地址或此前冻结的外观材料包。

修复前，在未修改镜像、空白隔离内存存储、实际 ROM 启动与 WASM worker 下，8.02、16.00、
30.02 客体秒的原始 800×480 帧均为全白，RGBA SHA-256 为
`8770788ed07159b6e2600d119afd1fc6a9ab49a16e36283445624ac761380da6`。
执行使用的 WASM 为 9,335,133 字节、SHA-256
`36a7eb23a8c3d510bf7cfeac1bd8a1ba147166ac37341aaefeaa44ce8d9aaacd`，
先以独立 APFS clone 固定；ROM 来自已有本地官方文件。没有清理用户 Flash 或 TF。

串口报告 `detected chip: generic`，并明确警告容量超过 16 MB、当前 Flash 型号不支持
高地址访问。分区表中的 `usr_storage` 从 `0x15c0000` 开始，长度 `0xa00000`；
镜像原始对应位置确有 LittleFS 头，而错误的低地址别名是 `0x5c0000`。随后发生
LittleFS `Corrupted dir pair` 和字体加载失败。这定位了本次空白隔离启动的失败链；
**不能把它等同于用户截图中的字形／长条问题**，也没有证明截图是 EPD 行列映射错误。

板级身份有独立的一手依据：[官方原理图](https://github.com/Seeed-Projects/OSHW-reTerminal-Sticky/blob/53b67d8536bb187f5a456912ef1a6912155e01d3/hardware/schematics/reTerminal_Sticky_Schematic_diagram_260609.pdf)
Rev01、2026-06-05、7/10 页，实装 U17 为 `W25Q256JVEIQ`，替代 U9 `ZB25Q256A`
带 DNP 叉号。该页已经渲染并人工核对。原理图许可为 CC BY-SA 4.0，作者 Seeed Studio。
源文件摘要和抓取时间保存在独立执行证据中。

Flash 修复包含两处受器件身份约束的硬件行为：

- Sticky 的冷初始化接点为 SPI0/SPI1 选择 Winbond `EF 40`，容量字节从实际 Flash
  backing 大小计算，32 MiB 为 `19`。其它板与 octal 身份保持原值；实际 SoC reboot
  验证身份保留、存储不被清除、WEL 复位。
- 既有 SPI_MEM quad 路径支持固定 IDF v5.4
  `67c1de1eebe095d554d281952fde63c16ee2dca0` 使用的显式四字节命令：读
  `13/0C/3C/6C/BC/EC`，页写 `12`，4 KiB／64 KiB 擦除 `21/DC`。仅已声明的
  `EF 40 19` 器件启用，地址相位必须完整 32 位；错误的 24 位命令不回卷到低地址。
  未新增 EN4B 状态机，未扩大已有 WEL 策略，也未模拟整套 Flash 状态寄存器。

依据是同版 `spi_flash_chip_winbond.c` 和
`components/spi_flash/include/spi_flash/spi_flash_defs.h`。后者明确给出操作码，
DIO/QIO 地址基础长度为 24 位，高地址再增加 8 位。当前工作属于
[EX231](../experiments.md#ex231) 的 quad 器件补充，原有 OPI、24 位访问及 split erase
数据相位保留；没有重复实现 OPI。

10 个 SPI_MEM 测试通过，包含高／低地址区分、页写、擦除、错误地址宽度、WEL 消费、
控制器重建，以及原有 octal 高地址和 split erase 回归。2 个 S3 身份／实际 SoC reboot
测试通过。初次身份测试确实暴露了构造器的旧容量字节，修复后改为从 backing 大小计算。
Flash 变更本身未修改 EPD；后续像素落位修复另见
[SSD1677 显示记录](reterminal-sticky-display-20261206.md)。官方 SSD1677 使用
16 位像素 X 坐标、MSB 优先的 1bpp、800×480 和 100 字节传输行；控制器内部
960 像素 RAM 行宽与传输窗口行宽分别处理。

源码 `b66ce88d30a14090b6d0c0e649c1df5178141f01` 的生产 WASM 为
9,335,956 字节，SHA-256
`165a4ecb1d264d00eaae1ff8a1956826b4044593fff1491d4c9cf4cb37680560`。
同一未修改官方镜像的实际启动已报告 Winbond、`font init done` 和
`UI subsystem init done`；旧高地址不支持警告与 LittleFS `Corrupted dir pair`
在这次执行中消失。三份实际 800×480 RGBA 帧通过独立源像素落位比较，实际浏览器
也显示清楚的 `Starting` 和圆角进度条。

这不是完整 factory 启动通过：184.64 客体秒仍为 `Starting`，网络测试关闭；
AI 脉冲后未观察到新增串口或像素响应，按键／触摸、cloud 和完整应用交互未验收。
浏览器使用隔离的 pristine 64 MiB FAT32 卡，dirty pages 为 0，没有读取、清空或
替换用户 Flash/TF。实际加载来自只读本地传输且核同一官方 SHA，不据此认定公开
下载来源的 CORS 可用。本记录不作总线性能结论。

旧全白帧仍是修复前的真实负例，不作为修复后通过；没有用合成纹理、CSS 旋转、
静态照片或文件系统补丁冒充固件显示修复。
