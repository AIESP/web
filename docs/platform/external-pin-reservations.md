# 外露接点的内部占用标记

产品 `interfaces[].pins[]` 可选 `reserved: boolean`。只有显式 `true` 表示该接点供内部功能使用，不可用于外接；省略或 `false` 保持原有含义。针脚仍是真实物理事实，`gpio`、名称、来源、`reservationReason` 等元数据完整保留。程序不按 I2S、麦克风等名字推断占用，不把标志升级为芯片 GPIO 全局禁用。

`externalGpioPins` 与 `externalGpioAvailable` 对声明端口筛选可外接 GPIO；同一端口同 GPIO 若有明确保留记录，另一条未标记别名不能绕过。不会自动把旧 GPIO 改到新值，不重排接点顺序，也不改 graph/port ID。UART 物理记录仍只是记录，原来的未执行警告保留。

所有现有外接入口遵守同一边界：

- 显式 UART `rx`/`tx` 验证使用可外接 GPIO 成员，拒绝保留脚。
- 已实现 Grove/Hub 路由及其默认目的地筛选拒绝相关保留信号。Hub 转发整个端口，含保留接点时不作为可执行路径；普通无标记端口不变。
- 装配上下文只把限制合并到该同名外部端口既有、GPIO 数值明确的 profile 针脚及各 mode。不会用目录事实填充 `pins:[]`、协议、电压、针序或执行能力。
- 装配候选拒绝含保留接点的现有逐针 profile，独立 connection-topology 规划也拒绝 `reserved:true` 接点。显式应用装配若将命中保留信号则报错，原图保留，不悄悄降为 visual。

工作台仅在实际有保留脚时，在产品参数和对应装配端口下显示“内部占用，不可外接”及 GPIO 数值。没有标志的普通产品不出现新提示。完整元数据仍可供来源核对；UI 不把 GPIO 抹掉或包装成可外接选择。

目录 schema 原本允许多种 pin 格式。本变更仅对对象的可选 `reserved` 字段要求 boolean，不新增对象类型限制、必填字段或 `additionalProperties:false`；原整数 pin 与任意原扩展字段仍可用。加载器同样拒绝非布尔的已声明标志。

logical UART 注入、芯片内部 GPIO、音频固件实现、控件 pin 定义均不消费此外部接点过滤。不会新增任何 profile/router/adapter/固件权限，也不会推断实物插合或供电能力。历史场景因当前针脚事实失效时，沿用页面恢复入口保留并导出原 raw，由用户明确选择继续，不自动改接。

C008-C 的九接点及四个保留 GPIO 只是本契约的来源约束测试夹具，正式目录仍须单独审入厂家提案。测试构建夹具不代表已采用该产品事实，也不向其他 Atom 型号外推。

```sh
node --test tools/platform-reserved-external-pins-test.mjs
```
