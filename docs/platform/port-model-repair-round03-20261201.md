# 第三批模型、端口与屏壳来源修订

本批涉及31个目录项、30个模型资产目录。模型仍按具体SKU保留来源、估算和未完成项；观察端口、屏幕或模型能显示，不等于针1、完整机械插合、电气或客体固件通过。旧ID及既有运行路径保留，唯一外露针脚事实纠正为VoiceS3R的G47→3V3，内部固件使用GPIO47不受此事实更正禁止。

M5更新StackChan Core、Atom/AtomS3系列、四款StickC及完整CoreS3的来源模型与口沿。CoreS3 M-BUS默认被DinBase挡住；Atom相机光学小间隙、隐藏母座深度和板件位置估算继续保留。Waveshare修订USB、TF和GPIO观察架、屏幕有效区/视区及原生盖板深度；共享C5 bare/M同时列入影响范围，M缺排针、B缺壳或侧口未完成仍为partial。LILYGO按厂家CAD、尺寸和本SKU照片重做Encoder、MiniEpaper、TGlass及P4；P4保持原生USB-A/网口闭盖，TGlass光学路径不作屏幕直视或折射仿真。未知元件、内部堆叠和来源版差异均不补猜。

屏幕可选`presentation.screen.holesMm`使用屏幕局部XY毫米轮廓，保留完整有效区UV；未声明或空数组的既有几何与UV保持逐字节兼容。P4真实前摄孔使用该通用能力，不以透明贴图假装实体开孔。端口相机保持共用实现，根据局部观察架和实际可见面计算，不增加产品专属相机预设。当前组合扫描覆盖103个已映射模型、361个端口、2166组有限透视：无误报可见、无出画；8个真实闭合遮挡保留（CoreS3 M-BUS、P4 USB-A/网口、TEmbed五口），展开核对与默认封闭分开记录。

VoiceS3R自身照片与官方一跳模板共同证明九孔含3V3，旧G47属内部IR。产品资料及当前profile的`interfaceAudit`同步纠正，真实profile pins/protocols不增加。旧显式外接UART rx/tx47配置会按当前事实拒绝；原稿保留并可导出，只有明确选择继续才先持久归档再替换有效配置，刷新后仍可从配置菜单导出。不会自动把GPIO47改接电源或替用户改成其他接线。

复核命令包括`node --test tools/platform-*-test.mjs`、`python tools/validate-platform-catalog.py`、全量material/core字节校验、隐私扫描及`tools/check-port-view-visibility.mjs`。公共来源与数值、原生前缀、负面结果、已知限制、截图和回放工具在以下逻辑证据目录；原始CAD、原照片、厂家全文和payload不在证据里重复。完整下载校验与导出身份检查分别记录，导出hash重绑不授予物理或运行认证。

- `docs/platform/evidence/ports-round03-20261201/`
- `docs/platform/evidence/ports-m5stack-20261201/public-next13/` 与VoiceS3R独立事实提案
- `docs/platform/evidence/ports-waveshare-round03-curated/`、`runtime407/`及精确来源批次
- `docs/platform/evidence/ports-lilygo-round03-curated/`及stage05/08/09/10/11/12

Waveshare逐批传输复核发现旧浏览器回放只拦截无查询参数的几何地址，未覆盖实际带`?sha256=`的请求。九批前后几何二进制相同；唯一改二进制的B款后壳已用完整查询地址重新回放，真实响应SHA分别匹配原版与新版，数值结果复现。旧手动下载哈希不追认成历史实际请求证据。首次补充回放的诊断下载误把通配符写入真实URL，取到460字节404页；错误脚本与结果保留，实际查询请求正确，另用精确地址和HTTP状态检查重新验证，见`ports-waveshare-20261201/followups/round03-transport-audit/`及独立`round03-transport-audit-v2/`。

31份知识记录绑定当前模型SHA和来源；1026份知识记录语义检查通过。4份LILYGO既有扩展字段按原schema基线保留，新增facts子schema及来源引用独立检查，不借此重写或丢弃历史资料。历史source/runtime哈希与负例保留其原版，不回填成新版本的验证。

## 本批目录项


m5stack（14）

- `m5stack-c126-m12`
- `m5stack-c126-ext`
- `m5stack-k125`
- `m5stack-c126`
- `m5stack-c126-echo`
- `m5stack-c126-cam`
- `m5stack-c124`
- `m5stack-c123`
- `m5stack-k016-p`
- `m5stack-k128`
- `m5stack-k016-c`
- `m5stack-k016-p-se`
- `m5stack-c156`
- `m5stack-k016-p2`

waveshare（13）

- `waveshare-esp32-c5-lcd-1-47`
- `waveshare-esp32-c5-lcd-1-47-m`
- `waveshare-esp32-c6-lcd-1-9`
- `waveshare-esp32-c6-touch-lcd-1-9`
- `waveshare-esp32-c6-touch-lcd-1-47`
- `waveshare-esp32-c6-touch-lcd-1-47-m`
- `waveshare-esp32-c6-touch-amoled-1-43`
- `waveshare-esp32-c6-touch-amoled-1-43-b`
- `waveshare-esp32-c3-lcd-0-71`
- `waveshare-esp32-c3-lcd-0-71-case`
- `waveshare-esp32-c6-lcd-1-47`
- `waveshare-esp32-c6-lcd-1-47-m`
- `waveshare-esp32-s3-touch-lcd-1-28-b`

lilygo（4）

- `lilygo-t-display-p4`
- `lilygo-t-encoder-pro`
- `lilygo-t-glass`
- `lilygo-mini-e-paper-core`
