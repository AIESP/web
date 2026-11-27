# AIESP 核心与厂商素材维护

`AIESP/web` 保存模拟器、板级实现、平台 UI/API、目录、工具与测试。每个品牌使用一个独立素材仓库，作为 `materials/<brand>` 下的真实 Git submodule；一个品牌仓库同时包含 `runtime/` 和 `sources/`。通用研究与验证资料保留为内部可选归档，使用 `archives/research-evidence` 本地装配路径，不在公开核心中注册 archive gitlink。

`.gitmodules` 记录实际仓库地址，核心 Git 的 `160000` 条目固定素材提交；`config/material-workspace.json` 另行固定 module 清单 SHA-256。两层固定都需要审阅。仓库名是 `AIESP/<brand>`，六个品牌包括 `waveshare`、`m5stack`、`seeed`、`lilygo`、`cloudzao` 和 `espressif`。实际提交以核心仓库中的 submodule 指针为准。

## 目录与职责

```text
AIESP/web/
  emu-core/ esp-periph/ esp32*/ ...  # 模拟器、公共外设、板级实现
  web/platform/                    # UI、运行 API、配件行为和总目录
  tools/ tests/ skills/ ...
  config/material-workspace.json   # module 清单 hash、原始/当前 core 收据
  materials/
    m5stack/                       # 一个品牌仓库、一个 submodule
      README.md
      runtime/                     # m5stack-runtime module
        controllers/<id>/index.json
        accessories/<id>/index.json
        shared/model-owners.json
        models/<asset-id>/model.json
        knowledge/
        objects/                   # 几何、贴图、照片；SHA-256 命名
        manifest.json
      sources/                     # m5stack-sources module
        controllers/<id>/index.json
        accessories/<id>/index.json
        shared/model-owners.json
        models/<asset-id>/model-plan.json
        objects/                   # CAD、原包和非运行用照片
        manifest.json
    waveshare/ seeed/ lilygo/ cloudzao/ espressif/
  archives/research-evidence/       # 可选内部归档，本地装配路径，不是公开 gitlink
```

品牌仓库边界不等于 module 边界。`m5stack-runtime`、`m5stack-sources` 等既有 module ID、路径、`manifest.json`、依赖关系及装配接口保持不变；不能在 `materials/m5stack/runtime` 和 `sources` 下再分别注册 submodule。品牌仓库整体检出，`runtime` profile 只读取运行 module；如果本地确实没有来源或归档目录，运行装配仍可独立完成。

知识总索引 `web/platform/knowledge/index.json` 和无品牌的小型共享资料直接留在核心，不再生成 `common-runtime`、`common-sources` 或 common submodule。核心忽略规则只为这些已保留文件设置精确例外，其他装配文件继续忽略。

`assets/firmware-profiles/<profile-id>/` 按各自 `profile.json` 的 `board` 关联核心产品的 `runtime.board`。只有对应产品品牌唯一时才归入该品牌；缺少 profile 元数据、找不到 board 或关联跨品牌时停止导出，不猜成共享材料。运行需要的 `symbols.file` 也进入 runtime。StackChan profile 因 `stackchan` board 对应 M5Stack 产品而归入 M5Stack，不能依据目录名或底层 Espressif 源码另行归类。

每个品牌的两个 module 均保留 `controllers/`、`accessories/`、`shared/` 索引，即使某类为空。实体索引引用核心目录，不是第二套产品定义。产品/配件 ID、固件选项、固件目标与兼容关系以核心 JSON 为准；模型素材的归类不会新增板级能力。

`research-evidence` module ID、装配路径和 manifest hash 仍在核心 layout 中固定，内部来源及提交由授权维护流程固定；访问凭据不进入公开仓库。普通 clone 只递归检出六个品牌，不取得研究归档。需要 full 验收时，授权维护者提供固定版本的内部归档；CI 通过只读 deploy key 单独检出指定私有提交，然后装配 full profile。公开核心不放私有 archive gitlink、公开 Release 下载锁或凭据。

私人 DIY 定义、下载缓存、编译输出、用户 Flash/TF 数据不进入核心或素材仓库。静态发布只需要装配出的普通本地文件，继续支持 GitHub Pages 仓库子路径，不依赖符号链接、运行时 CDN 或动态代理。

## 主控、配件与衍生型号

归类依据现有 `products.json`、`accessories.json` 及有来源依据的 `tools/material-role-overrides.json`。不能依据 Unit、Module、CPU 或模型名称猜测身份。T-Radar 是外接配件；Watch-Keyboard-C3 同时保留 MCU 调试入口和配件素材索引。Unit C6L U202 的两种目录身份可以引用同一模型，不能据此复制固件兼容结论。

LCD U120 的独立产品身份是配件内部固件调试目标。角色覆盖表通过 `accessoryId` 将其并入 `m5stack-unit-lcd-u120` 的 `internalFirmwareTargets`，保留原产品 ID、目录来源、知识、运行配置和两组资产引用，不重复计为主控或配件。

仅对产品同时满足 `pickerVisible === false` 且声明 `visualVariantOf` 的条目，将素材实体放入同品牌父主控的 `visualVariants`，不再生成独立 `controllers/<variant-id>/`。当前是 [Stamp 设备选择归并](stamp-picker-variants.md) 明确记录的 10 个机械 SKU 衍生款；它们仍属于主控，不能改列为配件。父主控必须是存在的、未继续归并的主控。`k148` 没有 `pickerVisible: false`，保持独立主控；仅有外观关联不构成归并条件。

`visualVariants` 保留每个原始 ID、catalog 路径、SKU、sources、runtime、模型、知识与固件引用。`shared/model-owners.json` 的 `id` 指向父主控，并通过 `sourceProductId`、`variantId` 标明原始衍生身份。父索引汇总关联的 `assetFolders`，原资产目录名、核心 catalog、旧分享链接与 API ID 均保留。导出源快照中的 M5Stack 统计应为 130 个主控、215 个配件，另完整保留 10 个 `visualVariants` 和 1 个内部固件目标；这不是运行支持数量。

## 原始字节、许可与去重

运行 module 包含加载模型所需的几何、贴图、参考照片、来源收据、许可和知识文件。`LICENSE`、`NOTICE`、`COPYING`、`COPYRIGHT`、`RIGHTS` 等无扩展名的权利声明也属于运行 module，不能因扩展名为空落入可选来源包。审阅页明确提供的原始 STL 下载继续保留。来源 module 保存模型计划、厂家 CAD、原始 ZIP/RAR 和页面不使用的资料。

同一品牌内 SHA-256 完全相同的内容只保存一份。来源与运行 module 共用内容时，优先放入运行 module，来源清单引用它；运行 module 不依赖来源 module。不同品牌保持独立。原始压缩包和解出的 CAD 即使语义重复，仍保留历史字节和收据，不能直接删去。导出与装配不重新网格化、不改变图片，不改写来源时间、授权、模型坐标或原始内容。

## 日常检出、装配与验证

```sh
git clone --recurse-submodules https://github.com/AIESP/web.git
cd web
# 已有 checkout 更新后，也要同步核心固定的素材提交。
git submodule update --init --recursive
python3 tools/material-workspace.py assemble --profile runtime
python3 tools/material-workspace.py verify --profile runtime
# 模型重建、完整测试和核心收据刷新需要全部来源与证据。
# 先经授权将固定版本的内部归档放到 archives/research-evidence。
python3 tools/material-workspace.py assemble --profile full
python3 tools/material-workspace.py verify --profile full
```

装配将清单中的历史逻辑路径还原为普通文件。写入前先校验本 profile 的全部对象与既有目标；本地副本被改动时立即停止，不覆盖未完成工作。`verify` 始终严格检查当前 core 收据、清单、索引、对象、已装配字节和可执行位。逐字节通过不代表厂家固件或实物适配通过，运行和外观检查继续使用原有验收流程。

## 修改核心与刷新收据

`sourceCommit` 是迁移源仓库的快照身份，不是新 `AIESP/web` 历史中的提交。`coreFiles` 记录当前核心文件的字节数、SHA-256 和 mode；对导入文件做有意修改后，必须显式刷新。第一次刷新时将旧 SHA 保存在 `originalSha256`，已有原始 SHA 永不改写。原始来源字节的对照和导出报告仍需保留，不能把刷新后的内容称为源快照的原始字节。

```sh
# 修改目录元数据、README、工具或 CI 后执行。
python3 tools/material-workspace.py refresh-core-lock
# 新增核心文件必须逐个显式登记，不能自动把本地文件全部纳入。
python3 tools/material-workspace.py refresh-core-lock --add-core tools/new-helper.py
python3 tools/material-workspace.py verify --profile full
git diff -- config/material-workspace.json
```

命令输出每个文件的前后 hash、字节数、mode 与原始 SHA；无变更时不改写 lock。新增文件标记 `addedAfterImport: true`，没有导入源收据，不虚构 `originalSha256`；以后修改该文件时保留的原始 SHA 只代表其首次登记内容，不属于迁移源快照。命令只写 `config/material-workspace.json`，不会修改源文件、module 清单、索引或 payload。它始终先校验 **full** 素材以及所有已存在的装配副本；来源缺失、清单/index/hash 损坏或已有副本被改动时拒绝刷新。它不要求逻辑路径已全部装配，缺少的副本可以随后正常装配。

`--add-core` 不接受素材、归档、已装配资产/知识、构建与输出目录或 lock 自身；目录也不能作为单个文件登记。提交时将核心改动和审阅后的 lock 放在同一提交。固件元数据更新机器人在保存目录后也执行相同刷新和严格验证，不能在 CI 中跳过 core 完整性检查。新增的生成说明等核心文档也应显式登记；知识文件只允许精确的 `web/platform/knowledge/index.json` 作为新增 core 路径，其他品牌知识条目仍属于素材，不能通过该选项登记。重新从源快照导出的总索引直接带有原始 core 收据，不标记为迁移后新增文件。lock 自身必须排除，避免自引用 hash。

## 更新素材仓库

先在对应品牌仓库更新原始材料、索引和 module 清单，检查字节、来源、许可及具体产品验收，再提交并发布品牌仓库。回到核心，更新该品牌 submodule 指针及 `config/material-workspace.json` 中经审阅的 `manifestSha256`；核心刷新命令不会代替这一步，也不会自动接受素材清单变化。然后在干净装配目录还原并验证 full profile，运行相关目录、模型、平台与发布检查，将指针和 lock 一起提交。

核心 `.gitignore` 排除普通素材 payload 和装配副本；真实 submodule 由核心 Git 索引固定。用 `git submodule status` 与 `git ls-files --stage materials` 核对六个品牌的注册；`archives/research-evidence` 不应出现公开 gitlink。不把普通目录误当 submodule，不提交占位 URL，也不覆盖尚未保存的素材目录。

## 从原始快照重新导出

导出器只读取明确 HEAD 的已跟踪普通文件，拒绝脏的已跟踪文件；不读取旧历史、untracked、忽略缓存或 `.git`。迁移重导出使用已审核的源快照和新目标目录，不覆盖既有源仓库或已发布素材。可从当前工具位置指定另一个源 checkout：

```sh
python3 tools/test-material-workspace.py
python3 tools/material-workspace.py export --root <源快照checkout> --destination <新目录>
```

导出结果为 `core/` 和 `split-report.json`，不会自行创建 Git 仓库、远端或 submodule。导出器仅在输出 core 中加入 `.gitignore` 和 CI/Pages 装配引导，输入仓库不变。迁移维护者先比对原始文件收据、角色与权利声明，再保存六个品牌仓库并注册真实 submodule；导出的 archive 是供授权内部留存与验收使用的普通目录，不注册公开 gitlink。应用已审核的核心迁移修改后，显式刷新当前 core 收据并保留原 SHA；不得在尚未比对原始字节时用刷新掩盖差异。品牌仓库从新快照开始；主仓保留官方上游 ancestry 及真实共同基线，以支持 GitHub Sync fork。旧定制仓库的历史不导入，旧工作区和未合并分支保留作恢复与历史来源。
