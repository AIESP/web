# reTerminal Sticky 竖向姿态、屏幕承载与 USB 修复

本次仅处理 `seeed-reterminal-sticky`，SKU `100056818`，硬件版次仍为未知。
原厂 STEP 的 SHA-256 为
`19d0d37e4771eb76e0b922b6f39a329d82af4e2d68c67803099171d263f7808e`；
复用原有来源及其抓取时间，没有重新下载 CAD 或产品照片。

官方照片以竖向展示，按键在右侧，大下边框朝下。模型通过通用
`presentation.defaultRotation:[0,0,-π/2]` 声明这一姿态，初访和恢复视角共用。
保存的页面视角仍优先；800×480 客体像素、86.4×51.84 mm 有效区、原生坐标和
原有 USB/TF 锚点均保持原值，二维显示方向由真实帧缓冲决定。

斜视漏缝来自有效区周围缺少电子纸的非显示反射承载面，透过玻璃可直接看到
内部 PCB。本次补上原生模组外形 `[-48.26,-28.11,48.36,28.13]` mm 减去原有效区
的薄反射边，位于原有有效区估算平面，不遮盖像素。另补周边密封：玻璃背面
Z=3.120359 mm 与承台 Z=2.970359 mm 相差 0.15 mm，玻璃侧边与原生承台外轮廓
相差约 0.065524 mm。密封材质、内角半径、反射率及真实内部层厚均为明确估算；
精确屏幕 MPN 和隐藏装配 BOM 未知，未将它们冒充厂家测量值。

USB 继续采用同一 STEP 中的 `TYPE-C-31-M-14_1_1`：0 个 solid、511 个开放 shell、
515 个 face。原生开放曲面朝向不一致，单面渲染丢失部分口沿；整个程序集使用
单一金属色也使舌片和口腔难以辨认。本次保留全部 40,005 个原生顶点，按源面
37–41、70–76 分出舌片／后部块的估算聚合物材质，并显式双面渲染原生薄片。
没有换成通用插座，没有封口黑块，没有新增猜测的接触针；原 part ID 和只读锚点保留。

同一组 384 条有限射线在两个旋转及 0/50/100/0 展开状态下，旧模型有 4 次透见
内部，修复后为 0；48 次命中新增非显示承载边。8 个姿态中，USB/TF 相对 PCB、
新增件相对原承载件的变换残差小于 `1e-9`，复位无累积漂移。原厂色、金色和
半透明紫色的正面、斜视、侧面、USB 近景，以及展开截图均已检查；屏幕、密封
和连接器不随外壳改色。浏览器测试纹理为明确的合成测试图，未作为客体画面。

模型专项检查中的纹理是合成测试图；后续客体显示验收使用未修改的官方 1.2.0
镜像，二者分别记录。历史实际 WASM 曾在 LCD/TF 初始化后发生 `/storage` 挂载、
字体加载失败和 800×480 全白，见[历史执行记录](seeed-final-wasm-runtime.md)。
官网 BIN/manifest 返回 HTTP 403、`cf-mitigated: challenge` 的访问负例也保留；
后来取得的官方 GitHub 发布文件有固定 SHA，不能将两种访问结果相互替代。

[32 MiB Flash 修复](reterminal-sticky-flash-20261206.md)和
[SSD1677 像素落位修复](reterminal-sticky-display-20261206.md)后，同一官方 BIN
的实际生产 WASM 输出已能清楚显示 `Starting` 和圆角进度条，串口确认 Winbond、
字体及 UI 初始化完成；默认视角和恢复视角均保持竖向。此结果验证显示与姿态，
没有把合成纹理或旋转后的诊断图当作客体输出。

观测至 184.64 客体秒仍停在 `Starting`；网络测试关闭。AI 按键保持 0.3 客体秒、
再观察 3 客体秒，没有新增串口输出或像素变化。完整 factory 后续交互、按键功能、
触摸、网络/cloud、传感器和实机兼容仍未验收，目录保持 trial/partial。

可复现入口：

```sh
python tools/repair-seeed-sticky-20261206.py \
  --before "$BEFORE_ROOT/web/platform/assets/seeed-reterminal-sticky" \
  --output "$PAYLOAD/web/platform/assets/seeed-reterminal-sticky"
python tools/derive-seeed-sticky-knowledge-20261206.py \
  --before "$BEFORE_ROOT/web/platform/knowledge/seeed-reterminal-sticky.json" \
  --payload "$PAYLOAD"
```

模型导出需要仓库模型工具的 OCP 与 NumPy 环境。专项模型检查的输出标注
合成纹理和 `guestExecution:false`，不能替代上述实际客体显示记录。接口插合、
公母针序、电气与协议校准仍保留原有未知项。
