# 编程与固件验证 v1

用 `project_context` 确认目标板、当前固件和构建能力。目标板已经选好时，沿用当前配置。最小串口 Hello World 可沿用 `main/main.c` 中的 ESP-IDF 模板，通过标准输出写入 UART0。只有涉及屏幕、传感器或引脚时，才按具体接口查询 `knowledge_read`，并核对设备的仿真支持范围。

在 `main/` 下编写 C/C++ 源文件。先读现有源码，再用 `project_write_file` 或 `project_apply_files` 修改。连接本机 ESP-IDF 宿主后，用 `firmware_build` 获取编译器和带 SHA-256 的烧录清单。遇到错误时按源码位置修正并重试。

验证新固件时，依次使用 `firmware_load`（`source: "build"`）、`run_start` 或 `run_step`，再核对串口或设备反馈。启动日志使用 `run_assert_serial` 检查 UART0，传入 `fromNow: false` 以包含本次运行开始后的输出。分别报告源码改动、构建回执和运行结果，并注明验证对应的构建摘要。编译宿主未连接时，可以保存源码并说明编译状态。
