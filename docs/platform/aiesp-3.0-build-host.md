# AIESP 3.0 本机固件构建

本机宿主为工作台提供 C/C++ 编译和诊断。当前固定 ESP-IDF v5.5.3、ESP32-S3、4 MiB DIO 全量烧录配置。应用源码可使用 GPIO、I²C、LEDC、UART、SPI、ADC 和定时器。现有装载器负责校验目标板、分区和完整镜像，通过同一个运行器执行。

## 启动并配对

本机编译需要 macOS、Seatbelt、CMake、Ninja、ESP-IDF v5.5.3 和该 SDK 的 Python 环境与 Xtensa 工具链。工具安装可共用现有 ESP-IDF 缓存。SDK 的工具清单将编译器固定在 `esp-14.2.0_20251107`。[ESP-IDF 构建指南](https://docs.espressif.com/projects/esp-idf/en/v5.5.3/esp32s3/api-guides/build-system.html)

```bash
cargo run --locked --manifest-path aiesp-tool-host/Cargo.toml -- \
  --origin http://127.0.0.1:8088 --port 17839
```

`--origin` 填写实际工作台的协议、主机名和端口。宿主在标准输出报告本机地址和配对文件路径。用该文件中的 Token 连接工作台。每次启动生成新 Token，文件权限为 `0600`，正常退出时移除。项目导出和浏览器存储均不包含 Token。

自定义安装可用 `--idf-path`、`--tools-path`、`--python-env`。未指定路径时，宿主读取 `IDF_PATH`、`IDF_TOOLS_PATH`、`IDF_PYTHON_ENV_PATH`。默认尝试工具缓存中的 `frameworks/esp-idf-v5.5.3` 与 `python_env/idf5.5_py3.11_env`。编译产物暂存于独立目录，可用 `--work-root` 指定父目录。

输入为 `main/` 下的相对路径与文本，只接受 `.c`、`.cpp`、`.h`、`.hpp`。宿主生成固定的 CMake 项目和 sdkconfig。编译进程禁用网络，仅可读取允许的工具和当前项目目录，写入限定在本次任务目录。每次仅运行一个构建，取消会终止其进程组。任务完成后移除构建目录，最近八项结果可在十五分钟内下载。

## 应用接口与验证

`createFirmwareClient({baseUrl, token})` 提供 `health`、`startBuild`、`status`、`cancel`、`download`、`build`。高层调用 `build({files}, {signal, onProgress, onLog})` 绑定输入摘要、检查每个产物的 SHA-256，并返回 `{receipt, source}`。把 `source` 交给当前项目的 `espTester.loadFirmware(source)`，按项目设置选择存储空间。诊断使用项目相对路径与从 1 开始的行、列号。

烧录偏移以 ESP-IDF 原始布局和产物为准。[ESP-IDF flasher_args 格式](https://github.com/espressif/esp-idf/blob/v5.5.3/components/esptool_py/flasher_args.json.in)

```bash
cargo clippy --locked --manifest-path aiesp-tool-host/Cargo.toml --all-targets -- -D warnings
cargo build --locked --manifest-path aiesp-tool-host/Cargo.toml
node tools/aiesp-v3-build-probe.mjs \
  --host-bin aiesp-tool-host/target/debug/aiesp-tool-host --assets web
```

联合探针要求已生成的 WASM 和 ESP32-S3 ROM。它实际启动宿主，检查配对与取消，验证编译诊断、产物摘要和相对偏移，并在浏览器同款 Worker 中从 ROM 装载编译结果。用 StopWatch 的按键 A 触发固件读取 GPIO2，检查新的串口输出。触屏、屏幕、其他芯片和真实设备刷写需要各自的验收。[联合验收记录](aiesp-3.0-build-host-verification.json)
