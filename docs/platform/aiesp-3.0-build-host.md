# AIESP 3.0 本机固件构建

本机宿主为工作台提供 C/C++ 编译和诊断。ESP32-S3 和 ESP32 使用固定的 ESP-IDF v5.5.3 和 4 MiB DIO 仿真启动镜像。应用源码可使用 GPIO、I²C、LEDC、UART、SPI、ADC 和定时器。现有装载器校验目标芯片、分区和完整镜像，实际设备的 Flash 容量由产品配置决定。

## 启动并配对

本机编译需要 macOS、Seatbelt、CMake、Ninja、ESP-IDF v5.5.3 和该 SDK 的 Python 环境与 Xtensa 工具链。工具安装可共用现有 ESP-IDF 缓存。SDK 的工具清单将编译器固定在 `esp-14.2.0_20251107`。[ESP-IDF 构建指南](https://docs.espressif.com/projects/esp-idf/en/v5.5.3/esp32s3/api-guides/build-system.html)

```bash
cargo run --locked --manifest-path aiesp-tool-host/Cargo.toml -- \
  --origin http://127.0.0.1:8088 --port 17839 --target esp32s3 --target esp32
```

缺省启用 ESP32-S3。启动时加 `--target esp32s3 --target esp32` 可在同一宿主启用两种构建目标。单独使用 `--target esp32` 只启用 ESP32。每次启动仍共享同一个配对令牌和一条构建队列。

`--origin` 填写实际工作台的协议、主机名和端口。宿主在标准输出报告本机地址和配对文件路径。在「设置 → 模型服务」导入配对文件。每次启动生成新 Token，文件权限为 `0600`，正常退出时移除。选择「记住连接」时，令牌保存在此浏览器的独立加密记录中。刷新会恢复已保存的连接，宿主重启后需要重新配对。

自定义安装可用 `--idf-path`、`--tools-path`、`--python-env`。未指定路径时，宿主读取 `IDF_PATH`、`IDF_TOOLS_PATH`、`IDF_PYTHON_ENV_PATH`。默认尝试工具缓存中的 `frameworks/esp-idf-v5.5.3` 与 `python_env/idf5.5_py3.11_env`。编译产物暂存于独立目录，可用 `--work-root` 指定父目录。

输入为 `main/` 下的相对路径与文本，只接受 `.c`、`.cpp`、`.h`、`.hpp`。宿主生成固定的 CMake 项目和 sdkconfig，支持 SDK 的 `driver/i2c.h` 旧接口并使用 UART0 作为固件控制台。编译进程禁用网络，仅可读取允许的工具和当前项目目录，写入限定在本次任务目录。每次仅运行一个构建，取消会终止其进程组。任务完成后移除构建目录，最近八项结果可在十五分钟内下载。

## AI 怎样判断是否能编译

先用 `firmware_status` 检查目标主控的 `canBuild`。连接模型只代表能对话，即使使用同一个配对文件，宿主也可能只提供模型转发。当前会话没有兼容编译器时，工作台会收起 AI 的 `firmware_build` 工具。可从聊天中的「连接编译宿主」进入设置，配对后再开始编译任务。

运行自带镜像不要求连接编译器。修改源码后，旧镜像的输出只能说明原固件的行为。要验证改动，需要重新编译，加载对应主控的新产物，再检查串口或传感器的实测结果。

## 确认源码和节拍

Stackoma V6 的头部使用 ESP32-S3，底盘使用 ESP32。启动时同时启用两种目标，可以在同一工作台分别构建。构建输出会注明当前主控、芯片、源码和上次构建是否一致。在编译诊断中点击文件位置可回到对应行。

宿主为两种目标设置 `CONFIG_FREERTOS_HZ=1000`，从最终生成的配置再次检查。底盘有 4 ms 的通信等待，在 100 Hz 下转换为整数节拍会得到 0。旧宿主可能没有报告节拍。更新网页不会替换本机进程，请用同一版本的仓库重新构建并启动宿主，重新配对后重新编译两份源码。核实每个主控的 `firmware_status` 返回 `builtTickHz: 1000`，运行后再检查四轮协议回读。

## 应用接口与验证

`createFirmwareClient({baseUrl, token})` 提供 `health`、`startBuild`、`status`、`cancel`、`download`、`build`。`health().profiles` 列出启用的配置。工作台对选中的产品调用 `build({files, profile, device}, {signal, onProgress, onLog})`，其中 `device` 包含 `productId`、`board` 和 `chip`。宿主根据构建时的产品目录校验这三项，并在回执中记录配置、板型、源码摘要和产物 SHA-256。`build({files})` 继续兼容旧版 ESP32-S3 调用。把返回的 `source` 交给当前项目的 `espTester.loadFirmware(source)`，按项目设置选择存储空间。诊断使用项目相对路径与从 1 开始的行、列号。

烧录偏移以 ESP-IDF 原始布局和产物为准。[ESP-IDF flasher_args 格式](https://github.com/espressif/esp-idf/blob/v5.5.3/components/esptool_py/flasher_args.json.in)

```bash
cargo clippy --locked --manifest-path aiesp-tool-host/Cargo.toml --all-targets -- -D warnings
cargo build --locked --manifest-path aiesp-tool-host/Cargo.toml
node tools/aiesp-v3-build-probe.mjs \
  --host-bin aiesp-tool-host/target/debug/aiesp-tool-host --assets web
```

联合探针要求已生成的 WASM 和 ESP32-S3 ROM。它实际启动宿主，检查配对与取消，验证编译诊断、产物摘要和相对偏移，并在浏览器同款 Worker 中从 ROM 装载编译结果。用 StopWatch 的按键 A 触发固件读取 GPIO2，检查新的串口输出。添加 `--dual` 并准备 `esp32_rev300_rom.elf`，可用同一宿主验证 Core2 v1.1 的原始 ESP32 编译、装载和串口启动，并检查型号或芯片不匹配的请求。触屏、屏幕和真实设备刷写需要各自的验收。[ESP32-S3 验收记录](aiesp-3.0-build-host-verification.json)

## 浏览器直连模型与跨域设置

浏览器直连遇到 `MODEL_NETWORK_OR_CORS` 时，点击「排查连接与跨域」。浏览器对网络故障、证书问题和跨域拦截可能返回相同的错误。请先核对服务地址和浏览器控制台。同源服务通常无需设置 CORS。跨域直连时，可点击「复制排查说明」交给管理员，内容仅包含工作台来源、请求方法、当前协议实际使用的请求头名称及检查步骤，不含服务地址、模型名称、密钥或对话。若 POST 可能已送达，请核对服务端记录再手动重试。

也可在「设置 → 模型服务 → 连接要求与跨域设置」复制当前工作台来源。来源只含协议、主机名和可选端口。正式站使用 `https://aiesp.github.io`。本地预览按实际地址单独配置，`localhost` 和 `127.0.0.1` 属于不同来源。

模型服务或反向代理应按可信来源清单处理跨域。以正式站调用兼容 OpenAI 的 `/v1/chat/completions` 为例，浏览器会先发起不带 API Key 的 OPTIONS 预检。服务端可以返回以下响应。

```http
HTTP/1.1 204 No Content
Access-Control-Allow-Origin: https://aiesp.github.io
Access-Control-Allow-Methods: POST, OPTIONS
Access-Control-Allow-Headers: Authorization, Content-Type
Vary: Origin
```

使用 Anthropic 协议时，`/v1/messages` 需要允许 `Content-Type`、`x-api-key`、`anthropic-version`、`anthropic-dangerous-direct-browser-access`。只开放正在使用的协议和来源。多个来源共用服务时，每次只返回一个匹配的来源，避免网关和应用重复写入同一个响应头。

实际 POST 仍需按服务要求认证。普通响应、SSE 流和错误响应均需返回对应的 `Access-Control-Allow-Origin`。仅凭 204 无法判断浏览器是否允许请求。浏览器无法读取响应时，工作台会显示 `MODEL_NETWORK_OR_CORS`，停止自动重发，避免模型重复处理。可在开发者工具中分别检查 OPTIONS 和 POST 的响应头。若浏览器禁止从 HTTPS 页面直连 HTTP 服务，可配置 HTTPS 或使用下文的本机转发。

参见 [MDN 跨域请求指南](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS)和 [Access-Control-Allow-Headers](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Access-Control-Allow-Headers)。

## 配对的模型转发

如需关闭思考，转发器只接受单一的受支持参数。默认不传参数。按实际服务选择 [OpenAI 的 `reasoning_effort`](https://developers.openai.com/api/docs/guides/reasoning?api-mode=chat)（模型须支持 `none`）、[Anthropic](https://platform.claude.com/docs/en/build-with-claude/thinking) 或 [DeepSeek](https://api-docs.deepseek.com/guides/thinking_mode/) 的 `thinking.type=disabled`、[百炼的 `enable_thinking=false`](https://help.aliyun.com/zh/model-studio/deep-thinking) 或 [vLLM 的模板参数](https://docs.vllm.ai/en/stable/features/reasoning_outputs/) `chat_template_kwargs.enable_thinking=false`。服务能力取决于模型和模板。旧版宿主可能会拒绝新增字段，请重新构建并配对。

当模型服务需要代管凭据或缺少浏览器 CORS 时，可给本机宿主设置固定上游。浏览器仍使用同一份配对文件。启动时设置 `AIESP_LLM_BASE_URL`、`AIESP_LLM_PROTOCOL`（`openai-compatible` 或 `anthropic`），并由本机凭据管理方式注入 `AIESP_LLM_API_KEY`。如设置 `AIESP_LLM_MODEL`，该会话只接受指定的模型。密钥保留在宿主进程，浏览器填本机配对 Token。没有安装固件 SDK 的机器可以用 `--llm-only` 启动模型转发。

浏览器使用 `createLocalModelProviderOptions({baseUrl, token, protocol, model, stream})` 生成现有 `createProvider` 的参数。转发支持 JSON 和流式响应。协议只使用固定上游的模型列表和完成接口，拒绝重定向和由请求修改上游。模型连接状态由 `health().llm` 返回，实际模型可达性以一次请求的结果为准。[OpenAI Chat API](https://developers.openai.com/api/reference/resources/chat) · [Anthropic Messages API](https://platform.claude.com/docs/en/api/messages)

```bash
node tools/aiesp-v3-build-relay-probe.mjs --host-bin aiesp-tool-host/target/debug/aiesp-tool-host
```

附加 `--config` 和 `--provider` 可测试用户授权的 OpenCode 模型配置。探针记录协议、模型与响应验证结果，略去上游地址和凭据。Anthropic 路由使用受控协议夹具验收，授权的 Strata 服务使用真实 JSON 与 SSE 请求验收。[模型转发验收记录](aiesp-3.0-model-relay-verification.json)
