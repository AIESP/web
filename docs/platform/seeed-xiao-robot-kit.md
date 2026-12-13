# XIAO Robot Kit 装配和固件自检

[临时预览 XIAO Robot Kit](https://aiesp.github.io/web/platform/?workbench=3&lang=zh-CN&demo=seeed-xiao-robot-kit)，或在「新建项目」中选择 **XIAO Robot Kit**。打开后点击「启动」。程序依次驱动右轮、左轮、双臂和双轮反转，最后停轮、双臂回中。每步持续约 1.2 秒仿真时间。也可以在「串口与事件」里点常用指令，或查看「传感器 → PWM」的脉宽和有向占空比。

| UART0 | 指令 | 观察结果 |
| --- | --- | --- |
| T | 重新自检 | 自动运行四步后停止 |
| R / L | 仅右轮 / 仅左轮 | 选中一路输出约 45%，另一路为 0 |
| F / B | 双轮正转 / 反转 | 两路有向占空比同为约 45% / −45% |
| U / D | 抬臂 / 落臂 | 两路舵机脉宽在 1720 和 1280 µs 之间互换 |
| S | 停轮并回中 | 两轮输出为 0，两臂恢复约 1500 µs |

这是虚拟台架自检。真实硬件上电即会转动，勿直接在未固定的实车上运行。模板包含可编辑的 ESP-IDF 源码、构建清单、引导程序、分区表和应用镜像，默认无需在线编译、下载厂商固件或接入网络。

## 拆装与替换

- 「主控」中的 XIAO ESP32-S3 Plus V1.1（SKU 102010671）单独使用时只有裸板。标准模型取自 Seeed 1.14 英寸显示器套件 STEP 中独立的 1.8 子装配，保留 25 个外观分件，排除显示板及其接插件。
- 「模型」中的机身由 32 个含几何的部件和一个空的 U3 安装位构成。可按名称或 ID 搜索、编辑、隐藏和恢复。手机、移动电源及重复电机实体已从显示几何中排除。
- 在「模型」左栏的 U3 卡片点「查看安装位」，镜头会转到机身背面，方便比对装板前后的位置。点画面下方的「正面」回到整机。
- 选择「拆下主控」可清空 U3 的装配关系。选择「装上主控」可把项目中空闲的同型号板装回去。该操作只改变外观装配。主控、固件和接线分别管理，换其他主控时需重新确认引脚和固件兼容性。
- 机身菜单「从装配移除」保留主控、固件、配件和接线，可改为导入自己的机械结构。保留原项目的 Robot Board 配件时，可从模型栏点「装回 XIAO Robot Kit」重新获取固定版本的原厂机身，未保存的旧机身修改不会恢复。保留自定义装配请先导出项目 ZIP。
- AI 可通过 `project_create` 选择 `seeed-xiao-robot-kit`，使用 `model_kit_mounts` 查找安装位和可用主控，使用 `model_kit_focus` 近看插座，使用 `model_product_binding_set` 拆装控制板，以及 `model_kit_restore` 恢复机身。更改部件使用通用模型编辑工具。

## 信号来源和范围

依据 [Seeed 入门文档及原始资源](https://wiki.seeedstudio.com/xiao_robot_kit_getting_started/#resources) 和 [XIAO ESP32-S3 Plus 资料](https://wiki.seeedstudio.com/xiao_esp32s3_getting_started/)，核对 Robot Board V1.0 KiCad 网表、0924 版 STEP 和 Plus V1.1 KiCad。Robot Board、两台 HR-N20-1218 及两台 FT1190M 属于项目本地配件。主控只提供接脚电平和 LEDC 观察，独立选板不会自动生成车轮或舵机读数。

| 连接 | GPIO | 模拟范围 |
| --- | --- | --- |
| M1 右轮 / M2 左轮 | 2、3 / 11、12 | 两根线同时存在且同频、单向有效时才计算有向占空比。断开任一输入时无有效读数 |
| SERVO1 右臂 / SERVO2 左臂 | 42 / 8 | 解读 50 Hz、约 500 至 2500 µs 的脉宽和目标角 |
| SERVO3 / SERVO4 | 1 / 7 | 板上预留输出，模板没有额外的舵机 |

轮转角按 5 V、空载 170 rpm 参考值及示例的 15% 死区估算，时间取自客体 CPU。舵机按指令角显示。当前未模拟轮速编码器、驱动力矩、电池电路、惯性传感器、接地碰撞或路径跟踪。引脚输出不能用作这些反馈信号。USB-C 仅作外观参考，未开放物理插合判定。

## 复验

```sh
cargo test -p esp32s3 --lib seeed_xiao_plus
node --test tools/platform-xiao-robot-test.mjs
node tools/check-seeed-model-loading.mjs --output target/xiao-controller-rays.json seeed-xiao-esp32s3-plus
```

用独立无痕浏览器打开带 `workbench=3&lang=zh-CN` 的工作台，运行 `tools/platform-xiao-robot-browser.js`。脚本新建独立副本，验证实际固件启动、串口按钮、两路独立 PWM、双臂旋转、U3 拆装、移除机身和恢复后刷新。2026-12-13 本地 Chromium 实测两路正转 44.923%、反转 −44.923%，回中 1500.267 µs，抬臂 1719.997 / 1280.537 µs。读数来自 WASM 的 LEDC 快照。独立的 ZIP 测试覆盖未安装及已安装两种状态。

模型来源、下载记录、转换坐标、节点来源和权利声明随 Seeed 品牌资料发布。Seeed 原站将 Plus 照片标作 PNG，实际为 JFIF，保留原始字节。按 `tools/seeed-xiao-robot/build-cad.py` 的说明在独立目录重建几何，按 `tools/make-xiao-robot-project.mjs` 的说明重新生成固件模板。更新材料须先按品牌清单校验并发布，再同步 `assets.js` 的模板和装配清单 SHA-256。
