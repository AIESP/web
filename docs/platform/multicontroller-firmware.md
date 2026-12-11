# 多主控固件实例

多主控项目的固件目标决定当前面板操作哪一个实例。每个实例分别保存固件来源、导入文件、构建产物和运行状态；源码按项目的独立目录或共用源码范围组织。共用源码不表示共用不同芯片的烧录产物。

选择主控只切换查看内容，不替换主控、不重建 worker。导入 BIN 或构建目录只保存此主控的文件；明确点击装载后，才配置和加载该实例。固件面板可以分别选择固件库、远程 BIN / 清单、本地文件，也可以打开对应源码。构建日志、编译诊断和状态按目标保存，运行输出读取该主控自己的 UART / USB 缓冲。

`firmware_build`、`firmware_load`、`run_read` 支持 `controllerId`。`run_start`、`run_pause`、`run_restart` 也接受 `controllerId`，仅控制指定实例；省略时作用于整个项目，顶部运行按钮保持整机控制。远程加载可传 `source: "remote"` 和 `remoteSource: {url, sha256}`，固件清单使用 `manifestUrl`。传入地址不能含用户名或密码，芯片、布局和摘要仍由运行时验证。

浏览器中的手动装载与 AI 工具加载共用厂商下载验证和恢复流程。厂商要求验证码时打开人工验证弹窗，工具等待用户操作；不会自动识别或作答。取消和验证失败返回明确错误，并提示回到相应固件面板重试。未接入浏览器交互的 API 返回 `FIRMWARE_AUTH_REQUIRED`，不会把验证响应当成固件。

2026-12-12 验证：默认 Stackoma V6 的 StackChan 与 Core2 两个真实 WASM 实例同时运行，各自固件摘要与串口输出不同；单独暂停 Core2 后其时钟停止，StackChan 时钟继续推进。真实 M5Burner 下载要求验证码，弹窗和图片正常显示，取消保留原实例；没有提交验证码，也不据此声称受保护固件已下载。人工按钮与工具入口另用挑战响应 fixture 验证弹窗、焦点、取消和可重试错误，验证提交请求数为 0。

行为回归：`node --test tools/platform-v3-target-firmware-test.mjs tools/platform-v3-controller-runtimes-test.mjs tools/platform-v3-workbench-services-test.mjs tools/platform-v3-project-targets-test.mjs tools/platform-v3-project-zip-test.mjs tools/platform-v3-stepping-test.mjs tools/platform-firmware-download-access-test.mjs tools/platform-firmware-recovery-test.mjs tools/platform-firmware-target-test.mjs`。
