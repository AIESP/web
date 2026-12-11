# 机械模型与刚体装配

机械部件的三维外观和物理碰撞分别保存。导入网格、参数模型或调整树形父子关系，只改变外观；只有把部件显式绑定到系统的刚体，才会跟随该刚体参与仿真。当前物理代理使用盒体、球体和沿局部 Y 轴的圆柱，不能把它描述为任意三角网格碰撞。

`web/platform/v3/models/mechanical-assembly.js` 为界面和 AI 工具提供同一组纯函数。它们返回经过 `validateProductPlantSpec` 检查的新值，不修改输入，也不直接启动、停止或重配固件。调用者通过所选主控的 `system_apply` 事务提交，继续检查电子路由、主控身份和配件连接。编辑 Core2 的装配时，不能重配另一个主控。

| 函数或操作 | 作用 |
| --- | --- |
| `inspectMechanicalAssembly(systemOrPlant, {bodyId?, modelBindings?})` | 查询实际刚体、接触参数、关节、电子安装点和模型引用。 |
| `createMechanicalBody({id, kind, massKg, bounds, positionM?, rotation?, shape?, contactEnabled?, friction?, restitution?, color?})` | 从边界创建包围几何的碰撞代理；质量和材料参数保留为用户估计。动态刚体必须给出质量。 |
| `createMechanicalPlant({name, bodies, battery?, powerNetwork?, gravityMps2?, stepSeconds?})` | 创建新装配；必须显式提供电池或供电网络，不选择主控，不暗中添加地面。 |
| `editMechanicalAssembly(value, {type:'body.upsert', body})` | 添加或完整替换刚体。 |
| `editMechanicalAssembly(value, {type:'body.patch', id, patch})` | 修改质量、接触开关、几何、摩擦等；碰撞与外观支持局部字段更新。 |
| `editMechanicalAssembly(value, {type:'body.remove', id}, {modelBindings})` | 删除刚体。存在关节、电子安装点或传入的模型引用时拒绝删除。 |
| `editMechanicalAssembly(value, {type:'joint.upsert', joint, worldAnchorM?})` | 添加或替换固定、转动关节。可用同一个世界坐标锚点计算双方局部锚点。 |
| `editMechanicalAssembly(value, {type:'joint.remove', id})` | 断开关节；驱动器或传感器仍引用它时拒绝删除。 |
| `mechanicalJointAnchor(value, jointId)` | 读取初始装配中关节的世界坐标锚点。 |

位置和边界单位为米，旋转使用 `[x,y,z,w]` 四元数。`bounds` 为 `{minM:[x,y,z], maxM:[x,y,z]}`；未传 `positionM` 时是装配坐标的包围盒，由中心确定刚体位置。传了 `positionM` 时，边界必须位于该刚体的局部坐标系。非单位旋转必须与显式刚体位置配合，避免把世界包围盒误当成旋转后的局部形状。

`joint.axis` 位于父刚体局部坐标系。`worldAnchorM` 与显式的 `parentAnchorM` / `childAnchorM` 互斥。最终校验要求两侧锚点相差不超过 0.1 毫米，检查无环主关节链、动态子刚体、关节限位和驱动器引用。已有连接的刚体不能随意移到破坏锚点的位置；应明确更新连接或先断开。

`modelBindings` 的每项是 `{modelId, nodeId?, partId?, bodyId}`。调用者只传入当前主控装配的模型引用，防止同名刚体跨主控混用。函数不会自行删除模型、电子安装点、执行器、传感器或项目源码。`MECHANICAL_DEPENDENCY` 的 `detail` 列出阻止删除的引用，便于界面解释下一步。

验证：`node --test tools/platform-mechanical-assembly-test.mjs` 包括旋转刚体的共同锚点、原子拒绝和依赖保护，并在实际 Rapier 引擎中比较碰撞开启/关闭的下落结果、检查固定关节是否约束动态子刚体。几何外观正确不等于整机固件已经运行。
