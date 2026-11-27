# AIESP 迁移记录

来源是 `zhuzhe1983/esp-online-tester` 的本地整合快照 `cecd0261cfd5f05d47d45057b28a7e3cb8215149`。该 SHA 不表示旧远端含有此提交。按后续选择，主仓恢复为 `mikroverk/esp32sim` 的正式 GitHub fork，保留官方历史；旧定制仓库的历史不迁入。品牌仓仍独立初始化，原署名、许可与来源保留。

实际共同基线为 `3bdb9582a910974e4e025d274d6ec61e5c481be6`。`upstream-main` 保留迁移时官方 tip `62d99b74977aca0fae93a17ce064de494b491ec0`。当前平台树覆盖在共同基线上，保留现有功能；该 tip 比基线多188个待合入提交，GitHub可正确显示同步差异，冲突须审查合并。最初独立快照的提交保存在 `AIESP/web-snapshot-20261127`，不作为当前主分支祖先。

主仓库为 [AIESP/web](https://github.com/AIESP/web)，组织入口为 <https://aiesp.github.io/>，直接跳转 `/web/platform/` 并保留查询参数和分享片段；入口仓库仅保存小型页面。模拟器、UI、公共逻辑、目录与工具在主仓库；素材由以下真实 gitlink 固定版本。首次打开默认 StackChan 整机，统计继续使用原 GA4 测量 ID，根入口不重复计数。

| 仓库 | 挂载路径 | 主控索引 | 配件索引 | 材料包 |
| --- | --- | ---: | ---: | ---: |
| [AIESP/waveshare](https://github.com/AIESP/waveshare) | `materials/waveshare` | 407 | 0 | 1222.10 MiB |
| [AIESP/m5stack](https://github.com/AIESP/m5stack) | `materials/m5stack` | 130 | 215 | 1072.10 MiB |
| [AIESP/seeed](https://github.com/AIESP/seeed) | `materials/seeed` | 48 | 0 | 365.18 MiB |
| [AIESP/lilygo](https://github.com/AIESP/lilygo) | `materials/lilygo` | 126 | 2 | 149.07 MiB |
| [AIESP/cloudzao](https://github.com/AIESP/cloudzao) | `materials/cloudzao` | 4 | 0 | 24.73 MiB |
| [AIESP/espressif](https://github.com/AIESP/espressif) | `materials/espressif` | 1 | 0 | 1.72 MiB |

小型共享文件留主仓库，知识总索引位于 `web/platform/knowledge/index.json`；端子/排针等模型保留在所属品牌，通用连接器逻辑留在核心。StackChan 固件分析资料及符号位于 M5Stack runtime。

每品牌包含 `runtime/`、`sources/`，各自保留 `controllers/`、`accessories/`、`shared/`。无配件的目录也保留。10个隐藏Stamp机械SKU归入父主控的visualVariants；U120内部固件目标归LCD配件；原产品、固件和模型ID保留。Metalio按既有资料归属CloudZao。LILYGO无扩展名许可文件同时保留在runtime和Pages。

原快照30839文件 / 4762422951字节；精确去重811523857字节；核心快照约98MiB。这是主仓库文件量，全量递归检出仍需保存各品牌资料。

## 克隆与维护

```sh
git clone --recurse-submodules https://github.com/AIESP/web.git
cd web
python3 tools/material-workspace.py assemble --profile runtime
tools/wasm-build.sh
tools/fetch-demo-assets.sh
python3 -m http.server --bind 127.0.0.1 --directory web 8779
```

研究证据保留在私有内部仓库及本地备份，不挂公开 submodule，不随普通 clone 下载。内部完整 CI 通过仓库级只读 deploy key 检出固定证据版本；公开运行不需要它，第三方完整复验须先取得归档授权。

准备好内部归档后，完整离线重建/完整测试前执行 `python3 tools/material-workspace.py assemble --profile full`。装配验证锁、索引、对象和现有目标，拒绝覆盖未保存的修改；生成普通文件，不依赖符号链接或第三方模型CDN。

素材先在品牌仓库提交推送，再在主仓审核gitlink和manifest锁。核心源码变动后运行 `python3 tools/material-workspace.py refresh-core-lock`；新核心文件用重复的 `--add-core PATH` 显式登记。它先验证全部素材，不会将损坏对象自动标记可信。

首次Pages发布固定触发提交，不先升级固件。watch保持手动/每日运行，保存元数据及core锁后单独触发Pages。部署使用stage-platform-pages与解码几何校验、1,000,000,000字节预算，不直接上传含原始CAD的装配目录。

## 来源与验收

素材字节、权限、坐标、URL、时间和授权保持原值。AIESP链接、CI、工具及schema修正作为显式核心覆盖，保留原SHA；运行 `python3 tools/check-material-import.py --source-root <legacy-checkout>` 可核对全部原路径、材料字节/模式、官方基线祖先及未导入旧定制提交。

历史baseline审计须显式指向保留的旧工作区，旧SHA不当作新仓提交。常规CI/Pages/平台测试不依赖旧历史。迁移不新增固件或实物兼容声明，原厂trial、UNKNOWN及已知限制继续按型号记录。

扩展隐私模式检查的上游版权/联系人、示例配置与文件名误报已逐项复核，未删除原始署名。见 `docs/platform/migration-privacy-review-20261127.json`。
