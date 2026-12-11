# 系统配件移除

`web/platform/v3/system/peripheral-removal.js` 提供同一套供界面和 AI 工具使用的移除规划。它读取当前主控的系统描述，按实例 ID 移除一个实际配置的外设，返回待应用的系统及具体变更清单，不会直接修改项目或运行中的固件。

```js
const plan = planPeripheralRemoval(system, instanceId, {
  board: product.runtime.board,
  productId: scene.productId,
  accessoryIds: scene.accessories.map(item => item.id),
});
```

`plan.removed` 列出外设、I²C/RS485 端点、关联执行器、角度传感器绑定及电子配件的机械安装位。移除 PCA9685 会解除该实例的全部 PWM 通道；移除一个 Roller485-Lite 只解除该电机的 RS485 端点和驱动绑定；移除 AS5600 不会删除仍可使用的电机。不同实例即使采用同一型号，也分别处理。

`plan.preserved` 列出保留的外设、刚体、关节、安装位和电源，同时标明失去驱动后成为被动关节的对象。碰撞形状、质量、结构连接和电池不会随着电子驱动一起删除。界面应先展示这些具体变更，再经项目事务应用 `plan.spec`；AI 工具也调用这一函数，不另造一套依赖处理规则。

最后一个可选外设可以移除，系统继续保存和仿真被动机械结构。空外设列表不会调用底层的零长度配置 ABI，也不会保留占位外设。应用新系统沿用现有重新配置流程：停止旧实例并保存 Flash/TF，重新装载固件时创建新的 Worker 和 MCU。运行中的 RAM、物理时钟和机械位姿会重新开始；这不是在线热拔插。模型资源和固件文件由项目层保留，规划函数不操作它们。

函数在移除前后都验证系统。项目调用方应传入实际主控和配件上下文；省略上下文时，只能根据描述本身检查内部引用。未知实例、错误主控或不受支持的依赖会报错，并保留原描述。

验证命令：

```sh
node --test tools/platform-peripheral-removal-test.mjs
node tools/passive-system-live-test.mjs --root <code-checkout> --assets-root <assembled-checkout> --report <receipt.json>
```

第二项使用默认 Stackoma 项目包中的原始底盘固件、实际 ESP32 ROM/WASM、平台 Worker 和 Rapier，分别检查 PCA9685 与 RS485 外设从有到无的重新配置。输入资产和源码均记录哈希；不下载固件，不构建模拟器，不使用用户项目或持久化数据。
