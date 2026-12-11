# 编程与固件验证 v1

用 `project_context` 确认目标板、当前固件和构建能力。目标板已经选好时，沿用当前配置。最小串口 Hello World 可沿用 `main/main.c` 中的 ESP-IDF 模板，通过标准输出写入 UART0。只有涉及屏幕、传感器或引脚时，才按具体接口查询 `knowledge_read`，并核对设备的仿真支持范围。

多主控项目先用 `controller_list` 确认实例，编译、装载和读取运行结果时明确传入 `controllerId`。各实例有自己的固件、日志和时钟；共用源码也要按目标芯片分别构建。`run_start`、`run_pause`、`run_restart` 指定主控时只操作该实例，省略时控制整机。不要为查看另一块主控而替换当前项目设备。

在 `main/` 下编写 C/C++ 源文件。先读现有源码，再用 `project_write_file` 或 `project_apply_files` 修改。连接本机 ESP-IDF 宿主后，用 `firmware_build` 获取编译器和带 SHA-256 的烧录清单。遇到错误时按源码位置修正并重试。

多主控项目先用 `controller_list` 确认 `controllerId` 和源码目录。`firmware_build`、`firmware_load`、`run_read`、`run_start`、`run_pause`、`run_restart` 均可指定 `controllerId`；固件与串口结果分属各自实例。运行控制省略 `controllerId` 时作用于整个项目。切换面板查看目标不会替换主控或停止其他固件。共用源码也要为不同芯片分别编译，不能互用产物。远程固件可用 `firmware_load` 的 `source: "remote"` 和 `remoteSource: {url, sha256}`；清单用 `manifestUrl`。厂商要求验证码时，由用户通过固件面板完成下载验证，工具不会自动解题或绕过验证。

验证新固件时，依次使用 `firmware_load`（`source: "build"`）、`run_start` 或 `run_step`，再核对串口或设备反馈。启动日志使用 `run_assert_serial` 检查 UART0，传入 `fromNow: false` 以包含本次运行开始后的输出。分别报告源码改动、构建回执和运行结果，并注明验证对应的构建摘要。编译宿主未连接时，可以保存源码并说明编译状态。

厂商下载要求验证码时，网页会打开人工验证弹窗，工具等待用户操作。不要识别或代答验证码；取消后说明下载未完成及如何在对应固件面板重试，不要声称已经下载或执行。

固件网页由支持虚拟热点的主控启动 SoftAP 和 HTTP 服务，同源提供页面与业务接口。页面用 `fetch('/api/status')` 之类的相对路径。先用 `network_ap_status` 确认该主控取得虚拟客户端租约，再用 `network_ap_http` 验证页面和应用接口。用 `workbench_open_panel` 打开 `network` 面板查看固件网页。手动测试时关闭自动配网，保持固件在 AP 服务模式。控制请求成功后再读取实际执行反馈，例如舵机通道和轮速。
