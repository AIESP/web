# 机械模型与装配 v3

模型区管理机械部件，与主控和电子配件分开。`model_save` 可以省略 productId，创建独立的机械装配；part.parentId 描述部件层级，rotation 是 xyzw 四元数。用 `model_part_set` 增改单个部件，`model_part_remove` 移除部件；父节点被引用时先调整子节点。不要用整机旋转来冒充单个部件的修改。

参数部件的 `positionM` 以米为单位，相对几何父部件的局部原点。没有 `parentId` 时相对模型根级。圆柱的轴向是自身的 Y 轴，X 和 Z 是直径。用 `model_part_read` 指定 `partId` 可读到 `relativeTo`。渲染就绪时 `assemblyPositionM` 是部件原点在整机中的位置，不能直接拿它写回局部偏移。用 `model_select` 并设 `focus: true` 可让相机对准选中部件。

先看 `model_context.geometry` 确认工具和单位。新建圆形挂绳外壳时，优先使用 `model_case_create`。例如当前主控是 StopWatch 且用户要求安装到产品时，传 `{"id":"case-1","productId":"m5stack-stopwatch","clearanceMm":0.4,"wallMm":2.4,"boreMm":6}`，用新 ID。这个模板的参数用毫米，按 Ø52 × 15.6 mm 机身分段，保留按键和接口方向的空间。独立外壳省略 productId，可提供 diameterMm、depthMm，整圈侧壁没有预设开口。创建后用 `model_part_read` 读回整套装配。不再用 `model_save` 覆盖它。

单个参数部件使用米和度。用 `model_save` 新建装配，或用 `model_part_set` 在已有装配内新增部件。新增要有 id、shape、sizeM，编辑先读回，再只传 id 和改动字段，解除父级用 parentId=null。每个装配最多 24 件。可选 finish 为 matte、satin 或 metal，只影响外观。
- `roundedBox` 的 sizeM 是长宽深，radiusM 为十二条棱共同的圆角半径，默认最短边的 20%，最大为其一半。
- `ring` 的 sizeM 是 [外径,同一外径,深度]，wallM 是单侧壁厚，内径等于外径减两倍壁厚。壁厚至少 0.0001 m，内径至少 0.0002 m。startDeg 从 +X 朝 +Y，取 0–360°，sweepDeg 为 1–360°，默认整圈。沿局部 Z 加深。edgeRadiusM 最多为壁厚和深度中较小值的一半。示例为 `{"id":"rim","shape":"ring","sizeM":[0.056,0.056,0.008],"wallM":0.002,"startDeg":30,"sweepDeg":110,"edgeRadiusM":0.0005}`。
- 先读原件再用 `model_part_pattern`。mode=copy 在父级 +X 侧复制，mirror 关于父级 X=0 镜像，radial 绕父级 Z 均布，count 含原件。只复制单个同级件，不带下级。检查副本是否重叠。

矩形设备外壳、安装板、通框和带孔底盒可用 `model_extrude`，尺寸一律用毫米。先读 `model_context`，核对 controllerId、selectedCatalogDimensionsMm 和已有 ID。
- 新建用新 modelId。按目录尺寸生成独立带底盒可传 `{"action":"create","modelId":"tray-1","fromControllerId":"primary","wallMm":2,"floorMm":1.6,"clearanceMm":0.5}`。请将 primary 换成实际选中主控 ID。此时不要另传长宽深。只借用尺寸，不自动装配。无目录尺寸请说明需量取，不猜装配位置。
- 自定尺寸时给 widthMm、heightMm、depthMm。默认表示外形，带底盒有 clearanceMm 时表示机身。mode 为 solid、frame 或 tray。outline 为 rectangle、capsule、ellipse 或 polygon。cornerMm 仅给矩形。自绘实心板用 pointsMm 传 3 至 24 对 XY 坐标，末点不重复首点。闭合后以外接矩形中心为原点。plane 只用于新建，可选 XY、XZ 或 YZ。
- 在实心板或盒底打孔用 holes，最多 4 组。例如 `[{"xMm":12,"yMm":6,"diameterMm":3,"mirrorX":true,"mirrorY":true}]` 生成左右孔距 24、上下孔距 12 的四孔。lengthMm 是槽总长，vertical 指定竖槽，suppressed 可停用一组。非圆设备要先验证孔位，不能套用示例尺寸。
- 修改先用 `model_part_read` 读完整部件，下一轮再用 `model_extrude` 传 action=edit、modelId、partId 和变化字段。keepBodySize 可切换固定机身或固定外形。改一组用 `holeChange: {op:"edit",group:2,diameterMm:4}`，组号从 1 起。suppressed 可停用和恢复，lengthMm 为 null 可恢复圆孔。追加用 op=add 并带 xMm、yMm 和 diameterMm，省略 group。明确删除某组用 op=remove 加 group。改完重新读回编号和其余组。只有用户明确要求整表替换时，才同时传 holes 和 replaceHoles=true。避免用底层 profile 整体重写。最后读回核对 outsideMm、insideMm、cutCount、extrusion、bodyEnvelope 和绑定。正对草图可用 `model_select` 且 kind=parametric、normalToSketch=true。
- 仅在用户明确要求下载时，读回已保存的草图拉伸部件并用 `model_part_stl` 导出该单件的局部毫米网格。下载请求只表示已发起。排除装配位姿、缩放、子件和材质。圆环有真实内壁，但其他形状和整套装配不适用此导出。任意实体布尔减法、侧向开孔、并集和 3MF 未接通。网格检查、外接矩形检查、说明书或项目 ZIP 均不能验证制造、装配或佩戴。

纯外观新增先读取一次 `model_context`，其中 `presentation.assemblyBoundsM` 或 `displayedHostPresentation.assemblyBoundsM` 是整机在装配坐标中的实际包围范围，单位米，+X 为右侧。用它确定新部件的位置，无需读取完整固件或物理采样。修改已有参数化部件时，用 `model_part_read` 获取原有尺寸、位置、颜色和层级，再只修改所需字段。

导入模型使用 `model_mesh_sources`、`model_mesh_import`，仅读取项目中已有的本地资源。支持 GLB、glTF 与本地依赖、STL 和 OBJ/MTL；STL/OBJ 必须指定单位和向上轴。SketchUp 请先导出支持的网格格式；原生 SKP/STEP、贴图、动画和压缩扩展尚不支持。用 `model_mesh_inspect` 小页查询具体节点，用 `model_mesh_edit` 修改局部 pose、名称或父节点。`visible:false` 从装配移除源部件，保留原文件以便恢复。

参数化部件也可以设置颜色和不透明度。先用 `model_part_read` 读取原件，收到回执后再用 `model_part_set` 保留未修改的字段。需替换整套已有的参数化模型时，先只传 modelId 读取完整装配。仅查看列表或读取其中一个部件不足以替换整套装配。新建独立装配用 `model_save`，在 parts 中指定各自的 `color` 与 `opacity`。可用 `#RRGGBBAA` 同时传入两者，避免再指定 opacity。

按用户要求逐步改色时，用同一个模型 ID 和部件 ID。先保存第一种颜色，后续用 `model_part_set` 更新刚保存的部件，沿用其余字段。用户要求读回时，在最后一次写入后调用 `model_part_read`，对照实际返回的颜色和 `productId`。若某一步没执行、被拒绝或读回不一致，请说清已保存的状态和未完成的步骤。当前选中的产品、顶部锚点和导入模型的挂载清单都不能证明参数化模型已绑定产品。

若新建装配时先整体设色、再只改部分部件，先用 `model_save` 保存完整的初始状态。随后只对用户指定的部件逐一调用 `model_part_set`，保留尺寸、父级、位置、方向和其他部件的原色。范围不明确时先查清部件 ID。若要求读回整个装配，等所有写入完成后只传 `modelId` 调用 `model_part_read`。分别报告已改色和保持原色的部件。

若 `model_context` 中有 `download` 字段，部件名称和外观已可编辑。整机截图、测量、保存和导出需要等模型下载完毕。下载失败时可在右上角重试，无需刷新页面。

给导入的部件改色时，先看 `model_context` 返回的 `colorParts`，按显示名称选取 `nodeId`。如有更多节点，用 `model_mesh_inspect` 从 `nextOffset` 续查。对同一模型中的同色部件，一次调用 `model_mesh_color`，传入模型 `id`、部件数组 `nodeIds` 和颜色 `color`（`#RRGGBB`），也可单独或同时设置不透明度 `opacity`（0 到 1）。例如「前腿改成黄色」包含左右两侧的前腿和前腿臂，保留电机和车轮原色。若指定左侧、单个部件或明确编号，只改指定范围。结果中的 `parts` 列出保存的配色。「前腿改成半透明深橙色」可同时设置 `color: "#FF8C00"` 和 `opacity: 0.5`。透明度 30% 对应不透明度 0.7。也可传 `#RRGGBBAA`，此时省略 `opacity`。未指定的属性保持不变。把两个属性都设为 `null` 可恢复继承的材质。仅在明确要求整机默认颜色时才省略 `model_mesh_edit` 的 `nodeId`。改色无需编译固件。

`model_product_bindings` 查询机械节点与实际主控的标准产品模型关联。用 `model_product_binding_set` 显式设置或解除关联；不要按用户导入文件的节点名称猜测电子产品。电子外观绑定与真实刚体安装分开管理。

可拆换套件先读 `model_kit_mounts`。用 `model_kit_focus` 传入 modelId 和 preset.nodeId 可近看安装位，拆下主控后也能查看空插座。用 `workbench_observer_view` 设置 panel=models 和 front=true 返回整机正面。拆下主控时，向 `model_product_binding_set` 提交对应的 modelId、controllerId 和 binding=null。装回时复制安装位的 preset，用 candidates 中的兼容 controllerId 填入 binding。保留原有的安装偏移与转角，再查安装位确认。仅在用户要求装回原装机身且 available 列出它时调用 `model_kit_restore`，无需重建项目。XIAO Robot Kit 在 U3 安装独立的 XIAO ESP32-S3 Plus。轮和机械臂的运动预览来自 PWM，编码器反馈和车身位移尚未模拟。

先用 `model_assembly_inspect` 获取刚体清单，再指定 bodyId 查询完整碰撞参数。`model_assembly_edit` 与人工界面共用真实物理系统校验，支持刚体和固定/转动关节的增改删。几何模型未绑定刚体时没有物理碰撞；碰撞代理、质量和材料估计必须如实说明。移除配件前用 `system_remove_device_plan` 核对影响，`system_remove_device` 解除对应外设、驱动、传感器和安装点，保留被动刚体、关节及电源。

`project_connections` 默认返回整机连接摘要。按需用 view=control、power 或 mechanical 查询已配置的控制总线、供电或安装传动关系，每项都附有配置路径；这些关系不代表固件已执行或实物接线已经测试。

`workbench_observer_view` 调整设备或模型页的观察相机、缩放和 FOV，不改变设备、IMU 或传感器摄像头。默认 editMode=observe，拖动只调整观察相机。人工需要修改时，先用 `model_select` 选中可编辑部件，再启用 move 或 rotate；旋转环只修改该部件，Esc 返回观察。AI 直接修改部件仍使用模型编辑工具。需要交付项目说明时，可按用户要求调用 `project_export_manual` 下载离线 HTML；该文件是只读说明书，完整可执行项目使用 ZIP。

自定义帽子、支架等新装配先查询 `model_context`，再调用 `model_save`。单位是米，Y 轴朝上。真实设备模型准备好后，可以选顶部或已公布的关节安装点。例：帽檐和帽冠可以由两个圆柱体组成，装在已核对的头部关节上。

需要固件驱动和负载时，从 `system_example` 取得机电结构。用 `system_mount_targets` 查当前刚体、主控和配件实例。用 `system_mount_set` 应用整组安装件，位置和旋转采用刚体局部坐标。默认沿用已应用的机电结构，也可以显式选择示例作为底稿。安装件的外观、碰撞和质量分别建模。先用 `actuator_presets` 选择电机，再用 `actuator_create` 生成选定关节的配置。位置舵机和有刷减速电机需要不同的 PWM 通道和供电。校验、应用后核对实际挂载位姿和信号。

使用固定或转动关节，明确主动关节、限位、执行器和独立传感器。新增器件前核对 `system_validate`，绑定真实 PWM 输出和可执行反馈路径。估计参数标明来源。

应用后使用 `system_environment` 施加关节负载或切断执行器电源。用 `system_observe` 区分固件目标、受力后的实际角度、传感器反馈和电源状态。使用真实固件读回验证闭环。
