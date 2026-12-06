# ESP32-S3-LCD-1.3 背光引脚修复

`waveshare-s3-lcd13` 的高有效背光从误写的 GPIO4 改为 GPIO20。标准版 SKU30558、塑壳 SKU29962、塑壳加棱镜 SKU30559 共用这一板型；1.9 寸与其他 S3 LCD 板型不变。

[官方原理图](https://files.waveshare.com/wiki/ESP32-S3-LCD-1.3/ESP32S3_1.3inch.pdf) 的图纸日期为 2025-03-19，Revision 栏空白。LCD 电路、主控网标和引脚表均将 GP20 接到 BL_PWM，经过 R22/Q5 控制背光；GPIO4 接到扩展口 H2。图纸日期不能当作 PCB 版次，三款目录仍保留 `hardwareRevision: unspecified`。

PDF 共 511,900 字节，SHA-256 为 `37e55cd676ff4ce70460c4c0895ae3c1ca6ecd16c76ac0322de4c001bf251a10`。保留原抓取时间 `2026-11-23T21:33:24Z`；本次独立抓取时间为 `2026-12-06T00:43:41.732650Z`，字节和哈希一致。完整单页已用 Poppler 渲染核对。商品页与 Wiki 本次返回 HTTP403，SKU 身份沿用原有来源收据。

原回归帮助函数一直从待测 profile 读取背光引脚，因此错误的 GPIO4 配置仍能通过。新增回归使用固定的 GPIO20/GPIO4，通过 S3 GPIO、IO_MUX、LEDC、时钟与矩阵寄存器，调用生产 `refresh_board_outputs`，最终比较实际 GRAM 像素。修复前，GPIO4 HIGH 错误地点亮白色像素，测试失败；改为 GPIO20 后四项 `waveshare_small_spi` 测试通过。

| 条件 | 白色 GRAM 像素的实际 RGB565 |
| --- | --- |
| GPIO4 HIGH、GPIO20 LOW | `0000` |
| GPIO20 HIGH，GPIO4 任意 | `ffff` |
| LEDC 仅路由 GPIO4 | `0000` |
| GPIO20 LEDC 占空比 0% / 25% / 100% | `0000` / `39e7` / `ffff` |
| GPIO20 占空比不变、频率减半 | `39e7` |
| GPIO20 四分之一占空比经过矩阵反相 | `bdf7` |
| GPIO20 禁止输出、LEDC 关闭时钟、错误 IO_MUX、OEN 反相或 LCD 复位 | `0000` |

针对性验证命令：

```sh
CARGO_TARGET_DIR=tmp/native-target CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_PROFILE_TEST_DEBUG=0 CARGO_BUILD_JOBS=2 cargo +stable test -p esp32s3 --lib waveshare_small_spi -- --nocapture
CARGO_TARGET_DIR=tmp/native-target CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_PROFILE_TEST_DEBUG=0 CARGO_BUILD_JOBS=2 cargo +stable clippy -p esp32s3 --lib --tests -- -D warnings
python3 tools/validate-platform-catalog.py
node tools/platform-config-test.mjs
```

四项原生测试、禁止警告的 Clippy、729 产品/299 配件/673 固件/541 watchlist 的目录检查、三份知识记录 schema 和来源引用检查、17 组配置检查均通过。Python 检查需要仓库列出的 `jsonschema` 依赖。输入与显示生命周期逻辑检查通过。完整平台运行测试因隔离工作树缺少 ROM/demo/WASM 资产，在读 ROM 时停止；未通过此修复推定浏览器或原厂固件兼容。

此次只修改一个板级接线值与相关知识、历史声明及测试，不改共享总线、每 tick 路径、渲染器或客体固件。旧原厂五秒记录中的 GPIO4“全亮”不再作为真实背光验收；原厂固件保持 trial，修复后未重新启动验收，未实机验证。GPIO 与外设时钟断开检查不代表新增模拟电源电路。

发布集成须同时采用三款知识记录的独立材料 payload，刷新材料清单和 core lock，并重建包含修复的生产 WASM。隔离工作树未装配完整材料，`refresh-core-lock` 按设计拒绝缺失模块。该步骤交由发布工作树执行。详细哈希、正反测试与限制见[机器可读回执](waveshare-s3-lcd13-backlight-20261206.json)。
