# 最终 37 项的最小来源与证明合同

本目录是待 root 复核的公开策展提案，尚未采用或发布。它只覆盖原冻结 37 个既有角色；D1001 J7 是同 ID 后继。后续型号、D1 的新 MIC/FPC/SIM、EE04 和新 Wave 提案均不在此范围。CODE494 与 netf6bc/tip1ac 仍是单列、未接受的代码候选。

`roles/` 保留最终模型和知识记录的精确哈希、尺寸、限制与 unknown；`ports/` 保留精确观察架、来源法向和原目录权限；`sources/` 保留最终来源记录的 URL、UTC、状态、原始/容器哈希与有界审计分类。没有新 HTTP 获取，旧 fetchedAt 不刷新，linked 不冒充已抓取。三个来源审计各保留自己的分母，不相加成为新的全局债务或新抓取数量。没有复制厂家 CAD、PDF、HTML、原始整图、私有整包或完整模型。

`inputs/` 沿用生产者原逐型号或逐阶段公开清单，记录固定提交、文件/归档成员、SHA、字节数和 mode。源工具和大证明仍由调用方提供。这里没有重新发布所有生产工具，也不能靠这些小结在没有原件、精确前态和测量输入时完成端到端重建。远端可访问性没有在本整理中重新检查；本地 Git 对象可达不是已公开的证明。

`reports/` 是选择后的实际数值与负例报告。无损 gzip 保留原有结构化数值、向量、数组、布尔值、null 和分类；只移除操作性身份字段并规范化私有路径、邮箱、主机或会话端点。原报告 SHA 与定位保留在包装里，变换映射另由提案私有收据供 root 复核。历史报告仍属于各自原模型、工厂、源码和输入条件；没有重签为新组合 GPU、运行、机械插合或硬件通过。

`critical-chains.json.gz` 保留 V11 五阶段和目标路径 erratum、D1001 47/48 展开与 0/48 闭合、离散像素中心被前 PCB 在口沿前约 25.4711mm 遮挡、source-point 射线与 pixel-centre 射线不同，以及 TWR Rev2.0 的真实非空 check 前件和三个不写入 JPEG。原 negative、稀疏采样、未知内部、材料估算、单金属色纸贡献和未实现运行边界不因哈希匹配而消失。A114/A092/A132 的旧 caller 身份错误只能按各自固定更正链解释，不能拿旧错误标签当新测量。

`figures/` 仅复制少量原清单允许的小图，以无损 WebP 编码保留逐个 RGBA 像素和尺寸，未缩放、裁切或重绘；它们是说明图，不取代原数值报告，也不证明当前候选的客体 framebuffer。照片与 CAD 版权仍归原权利人；项目编写的合同、工具和说明按仓库许可，不重新许可厂家素材。

只读检查必须指定调用方目录和提案清单的预期 SHA，不执行生产器或联网：

```sh
python tools/verify-round16-onboarding.py --root CALLER_PACKAGE_ROOT --manifest docs/platform/round16-onboarding/proposal-files.json.gz --expected-manifest-sha256 EXPECTED_SHA
python tools/verify-round16-onboarding.py --root CALLER_PACKAGE_ROOT --manifest docs/platform/round16-onboarding/proposal-files.json.gz --expected-manifest-sha256 EXPECTED_SHA --source-root CALLER_SOURCE_REPOSITORY --archive ARCHIVE_SHA=CALLER_FROZEN_ARCHIVE --require-originals
```

第二条验证列出的原证明/工具身份，仍不验证全部厂家原件、重新生产模型或执行运行/GPU验收。原清单不一致、未绑定工具依赖及大证明的未公开部分须继续按提案 HOLD 合同处理，不能把未复制或未供应的输入说成完整公开闭包。候选源码、材料/export、core lock、native/source、packed、公开字节、最终测试与页面验证均由后续实际流程重新核对；这里统计的新增文档字节不是最终 Pages 预算。
