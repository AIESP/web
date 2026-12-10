# 电子搭建 v1

先用 `catalog_search`、`knowledge_read` 和 `assembly_inspect` 核对板型、接口、信号、地址与供电。装配编辑方案用 `assembly_add`、`assembly_edit` 进入草稿，应用时使用 `assembly_apply`。

产品系统的 PWM 与编码器试验用 `system_example` 取得可编辑配置。以 `system_validate` 核对地址、实例、供电和板型，验证后用 `system_apply` 应用。逻辑 VCC、舵机 V+ 和共地关系应明确。PCA9685 与独立 AS5600 使用板上确有实现的线路。

加载对应固件，记录实际 I²C 输出与通道状态。用 `system_device_fault` 验证断线和独立掉电；用串口证据验证客体可读反馈。保留视觉连接和执行支持的差异。
