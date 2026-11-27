# U165 / U152 省略项的来源范围修正

两件非射频产品的旧通用省略说明误带同轴线措辞，现按各自完整产品正文中的 Includes 区分。U152 FlashLight 仅省略随附的 20cm HY2.0-4P Grove 连接线，板载插座保留。

U165 Unit 8Servos 还随附一只 HT3.96-4P 功能插头。官方主图明确将带四个螺钉的松脱插头与本体分开展示；已有几何只表现本体的板载插座。现把这只插头单列为功能几何缺项，`excludedAsConsumable=false`，摘要和首条限制显著披露，模型完整度为 partial。没有把它归入纯线材耗材，也没有宣称插头或装配已适配。Grove 线仍按用户的耗材范围省略。

只使用既有构建器的数据覆盖字段，未改共享构建器、几何、UV、材质、主机行为、原来源 ID、取得时间、URL、hash、原文件名或 U128 的功能天线限制。两件重新构建全部 44 个输出文件并逐字节比对，包括 verification；实际 Three CPU 输入的递归可移植 hash 与已发布的 027 纠正链精确相同，九张历史精选图原字节保留，不重渲染。两件现有知识记录加来源范围说明，原 facts/unknowns 保留，新增 U165 插头的来源事实与 null 几何未知项；完整 Draft2020-12 schema/format 通过。

`source-and-runtime-binding.json` 记录原模型、当前模型、已发布可移植输入、全部输出、Includes 摘录及精选图 hash。验证命令为 `tools/verify-accessory-batch27-functional-notes.py --entries <two-entry-array> --prior-commit <recorded-parent> --before-export <scratch> --after-export <scratch> --rebuilt <scratch> --output <evidence>`。它复用已纠正的递归路径比较函数，不放宽比较或 schema。共享 catalog/index 没有永久改动；两个条目更新由独立 entries 交付。
