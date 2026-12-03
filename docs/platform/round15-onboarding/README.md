# N15 九角色来源与重放证据

本目录为固定 B9 之前状态与 N12→N13→N14 来源链的最小整理。9 个既有角色有10次阶段出现；096先采用N12，再按自己的精确前态接续N14。没有新增角色，不代表1028角色目标完成。

公开内容包括：精确原生资产身份、69个只读观察架、屏幕/盖板/框与UNKNOWN承载范围、原URL/SHA/UTC来源版本、保留负例的紧凑数值报告，以及18张说明用缩略图。旧GPU/源几何报告仍属于其原始模型、源码、工厂与输入条件；这里没有执行新的组合运行、客体、浏览器、GPU或机械插合测试。色块/棋盘帧均是受控显示检查，不能当作客体固件输出。

B9为`b9d1e8ea800f5cd037e5d3d99ae305a88ee44356`。后续精确候选`67b21483bae640e143751cf525ce4e78eacef4e7`的9角色选中逻辑输入已另行用Git对象核对；其31条新英文键仅为新增，旧英文行/键与其他受保护运行代码保持原样。该输入资格不是候选发布或新运行批准；整理包仅新增工具/文档，不覆盖英文、测试、锁、材料或目录数据。

## 来源、权利和分母

`sources/`完整保留155条来源版本、151组角色/来源ID关联；历史UTC、URL、SHA和原始/容器哈希不改。Seeed同一档案在两层记录中的`resolvedUrl:null`原样保留，未猜测最终URL，也没有新HTTP抓取。341项历史缺体债务未因本次来源验证清零。

项目编写的工具与说明按仓库MIT条款；厂家CAD、PDF、HTML、照片、字体和商标仍由各自权利人保留。本目录不重新许可它们，不镜像原始厂商文件或私有整包。固定B9材料Git中的既有前态有明确仓库/commit/物理路径/哈希元组；未公开的新原件、原生产计划、注册夹具和生成的完整探针均须调用方提供。源提交均真实存在于本仓库可达对象中；整理时未重新核验所有生产提交在远端是否可读，不能把本地对象可达说成新公开发布成功。

## 复核与重放入口

先读`input-contract-index.json`与`producer-recipes.json`。输入检查不执行生产器或修改输入；必须传入该契约的预期SHA。可直接读取调用方仓库中**已有**B9材料对象，或提供自己的精确输入目录；禁止静默网络回退。

```sh
python tools/verify-round15-inputs.py --contract CONTRACT.json --expected-contract-sha256 EXPECTED_SHA --bucket public-before-assets --material-root CALLER_REPOSITORY
python tools/verify-round15-inputs.py --contract CONTRACT.json --expected-contract-sha256 EXPECTED_SHA --bucket producer-exact-captures --root producer-exact-captures=CALLER_ORIGINAL_CAPTURE_DIRECTORY
python tools/verify-round15-inputs.py --contract CONTRACT.json --expected-contract-sha256 EXPECTED_SHA --bucket producer-evidence-metadata --root producer-evidence-metadata=CALLER_ORIGINAL_METADATA_DIRECTORY
```

这些契约区分完整来源审计与各生产器实际需要的原件子集。重放还须提供原生产器要求的精确前态profile/catalog、原测量JSON和预期输出比较文件；紧凑公开报告是带出处的包装/摘要，不是这些原始输入的可替换版本。不能把工具和缩略图单独视为无私有输入的端到端重建。

`producer-recipes.json`列出原M5四/五阶段生产器、T-Deck原生导出与13阶段构建、Seeed N12原生焊盘及N14知识增量、Wave原生面探针/观察架，以及A024区域生成入口。所有输出应写入新scratch。UK在N14是原几何/计划的精确复用，未重新生成；US/EU的宽尺度照片估算、游离区域帽、未知线长/插合与PCB仍保留。

精确候选资格使用独立入口，只读指定commit与其材料对象，不信任漂移工作区：

```sh
python tools/qualify-round15-logical-inputs.py --repository CALLER_REPOSITORY --candidate EXACT_40_HEX_COMMIT --contract CONTRACT.json --expected-contract-sha256 EXPECTED_SHA
```

成功仅表示该角色选中逻辑字节匹配，仍须新组合的运行/GPU/raw/发布门禁。不能改写旧seal身份。

## 整理变换与限制

每个公开文件的原始/整理后哈希及变换在`provenance/`。大逐帧/三角形/事件数组保留原始哈希，公开精确计数、数值范围、布尔分类和原模型/工厂/工具身份；完整原件留在固定私有输入中。原负例、真实遮挡、未核部件、占用口和UNKNOWN不变。缩略图按比例缩小后无损WebP编码，原PNG尺寸/字节哈希/RGBA哈希另列于`figures.json`；缩略图只说明外观，不保留原PNG像素测量资格。

实际检查见`curation-checks.json`、`existing-dependencies.json`及独立候选资格收据。图像、压缩原件、JSON和工具均另经隐私扫描与人工范围审查。任何后续候选变更须重新核对精确前态；不得把本准备包当作自动应用、main推送或部署成功证明。

## Core 文档位置与归属

本次自编证据位于 `docs/platform/round15-onboarding/`，不是被忽略的材料装配目录。旧生产者的 `docs/platform/evidence/...` 引用只标识其原始输入，不改名、不复制为新core。199个目标均须对精确67b前态检查不存在、非ignored、非材料拥有；未来添加必须使用普通Git add及官方refresh-core-lock --add-core，不允许force add、改.gitignore或把材料compatibility路径登记为core。目录修正只改项目自编路径/引用/派生文件哈希，原URL/UTC/bodySHA/model/factory/tool身份和图像像素不变。
