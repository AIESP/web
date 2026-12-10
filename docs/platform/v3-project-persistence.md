# 3.0 项目、固件与私有存储

项目保存源码、设备与装配配置、明确选中的固件来源、原始资源引用和工作台布局。CPU/RAM 现场、模型 API Key、用户虚拟 Flash 和 TF 镜像不进入普通项目包。

## 创建、保存与打开

- 新建项目使用当前主控的目录默认场景及默认固件，创建独立 ID，不复制正在工作的配件、旧本地镜像或构建记录。显式传入 scene 仍用于旧场景迁移。
- 保存、配置与项目切换按队列执行。保存保留当次真实存储 revision；排队的旧项目请求不能把旧场景写进新项目。视图偏好不推进源码 revision。
- 打开项目前保存当前工作内容，再读取目标的最新持久化文档。同一项目重新打开也保留刚编辑的源码，不使用打开对话框中的旧快照覆盖它。
- 每个项目恢复自己的布局、选中对象和本地固件文件。服务返回最新保存回执中的 `project`，菜单应使用该值恢复界面。

旧工作台的首次本地迁移项目保留原有存储作用域，保证已保存的用户 Flash/TF 继续可用。其他项目使用 projectId 的 SHA-256 作为作用域；配置与固件装载均显式传入该值。相同主控、相同固件镜像也不能据此继承另一个项目的私有数据。

## 导入与已选固件

用户后续选择的本地 BIN 或构建目录会重新写入项目资源库，记录各文件的路径、字节数与 SHA-256。旧导入资源和新构建资源分组管理，替换当前导入不会删除其他资源或另一个项目的数据。

`project.build.selection.type` 明确记录 `import`、`build` 或 `scene`。重新打开时按该选择恢复；存在较早的 imported 记录，不代表它优先于已经选择的新构建。SRAM 镜像的显式启动方式随本地来源保存。构建对应的源码摘要不再匹配时，装载返回 `STALE_BUILD`，要求重新构建。

本地固件输入控件同步为当前项目的已选文件；旧版的“加载并运行”入口也使用项目装载路径。界面已接纳文件、文件成功保存和固件实际执行仍是不同结果。

## 完整 ZIP 与旧格式

项目菜单下载 `.aiesp.zip`。ZIP 包含 `project.json`、独立的 `sources/` 文件和按摘要命名的 `assets/` 文件；本地固件、用户模型等原始输入随包携带，公共目录资源继续引用其来源。

导入 ZIP 或旧 JSON 包时默认创建新的项目 ID，并重绑检查点的项目身份。它保留当前浏览器已有的工作项目，也不会把便携包中的 ID 当作访问既有私有 Flash/TF 的凭证。使用“打开项目”恢复浏览器已有项目时保持其原 ID，因此可以恢复自己的私有数据。

旧 scene v1 JSON 仍可导入。仅含本地资源摘要、没有原始输入的 JSON 文档不能静默借用另一个项目的缓存文件，应改用完整 ZIP 或 JSON bundle。导入的所有资源先验证摘要、大小与归属，再原子保存；失败不留下半个项目。

初次打开旧 `#scene=` 和录制链接时保留原有启动规则。只有用户明确创建、打开或导入项目，且激活与保存成功之后，才清除已经消费的 project/scene/recording 启动片段；其他 URL 参数保留。

## 服务对接

`createWorkbenchServices` 的项目服务提供：

- `createProject({name,productId})`、`saveProject(options)`、`activateProject(value,{savedRevision,reason})`。
- `configureScene(next)`：设备配置与项目存储作用域一同切换。
- `recordLocalFirmware(source,{productId,context,isCurrent})`：保存当前文件选择；晚到的旧选择不能覆盖新项目。
- `exportZip(snapshot)` 返回 Blob；`importArchive(file)` 返回包含项目文档的存储回执。旧 `exportBundle/importBundle` 保留 JSON 兼容。
- `onProjectFirmware(source,context)` 回调仅用于同步界面中的已选原始文件，不替代镜像校验或运行验收。

底层 `store.importArchive(project,assets,options)` 接收 `{sha256,bytes,mime,data}` 资产数组，验证后与项目文档一并提交。

## 小型 SVG 原始资源

`store.putAsset(bytes,{kind:'source',mime:'image/svg+xml',blobStorage:'metadata'})` 将不超过 64 KiB 的原始资源与其资产记录放入同一个 IndexedDB 事务。普通调用仍沿用既有存储策略，配置了 OPFS 时默认写入 OPFS；显式超限请求会失败。JSON bundle 和 ZIP 导入按 MIME 将不超过 64 KiB 的 SVG 原始字节与项目一起原子保存。

已有资产记录缺失字节时，重新提供原始文件或导入完整项目包可按真实 SHA-256 修复。修复保留项目引用、来源和 pinned 状态；不同摘要的字节不能修复原记录。未重新提供原始字节的缺失资源仍返回 `STORAGE_CORRUPT`。迁入 IndexedDB 时不删除旧外部文件，保留可能需要恢复的原始材料；修复失败不留下半份资产。

独立 Chromium 回归覆盖真实 IndexedDB 事务冲突回滚、OPFS 缺文件修复、JSON/ZIP 导入及完整页面刷新，使用自己的临时 origin，结束时关闭浏览器并移除自己的测试库：

```sh
node --test tools/platform-v3-inline-assets-test.mjs
python3 tools/v3-inline-assets-live-test.py --root <checkout> --report <receipt.json>
```

## 验证与边界

定向 Node 检查覆盖项目版本、取消、文件冲突、配额、ZIP 校验以及项目服务的保存/切换/恢复：

```sh
node --test tools/platform-v3-project-test.mjs tools/platform-v3-project-zip-test.mjs tools/platform-v3-workbench-services-test.mjs tools/platform-v3-inline-assets-test.mjs
```

真实 Chromium 验证使用已经构建的 ESP-IDF 5.5.3 / ESP32-S3 受控镜像、CoreS3 板型和实际 ROM/WASM，通过生产工作台完成本地文件导入、ZIP 导入、完整刷新、已选构建装载及串口 `V3_ELECTRONICS_READY` 检查。测试在自己的项目写入 NVS 与 TF 标记，再确认同镜像新项目没有这些数据，重新打开原项目后可以恢复；还通过实际项目菜单下载完整 ZIP。

可复现命令如下。驱动使用绑定回环地址的临时服务器和独立无头浏览器，并在 finally 中关闭、核验自己的会话，不替换用户预览服务。

```sh
python3 tools/v3-project-persistence-live-test.py --root <checkout> --build <controlled-IDF-build> --report <receipt.json>
```

NVS/TF 标记是宿主侧存储隔离检查，不据此宣称 UIFlow 应用或固件文件系统通过验收。测试期间默认外部网络中继对临时 localhost 来源返回 CORS 错误；该联网能力不在此回执的通过范围。早期两次测试适配错误（未连接 OPFS 适配器、误将合并后的运行 artifact 数量当作分段数）已修正并保留原始失败记录，最终按 `firmware.localLayout` 和真实执行结果判断。
