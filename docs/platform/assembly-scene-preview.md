# 3D 连接预览与尺寸参照

`sceneView.setAssemblyPresentation({graph,ports})` 接收当前编辑图及 `[{id,name,host,ports:[port]}]`；先调用它，再调用 `setAccessories`。`selectAssemblyPort({nodeId,portId}|null)` 高亮端口。`getAssemblyPreview()`、`getScaleRuler()` 返回只读诊断快照。省略 presentation 的旧调用保留既有布局和线缆规则。

预览按主控输出端口顺序排列分支，子节点对齐父分支；宽大的相邻配件不会把另一分支的所有后代推远。未连通设备单独排在下方。布局只使用经过测量的模型包围盒，移动的是模型根节点，不改 CAD 的几何、旋转、比例、零点或可交互部件。重复产品按实例 ID 区分。Hub、Chain、直插和堆叠关系全部来自图；它们不证明固件已经接通。直插／堆叠当前用不同虚线关系标记表示，尚无经过核实的机械装配变换。

只有两个端点均满足现有 `verifiedGrove` 条件时才渲染 Grove 插头和四根线；这仍不证明电气路由或时序。端口只能按精确 ID 找源模型锚点；输入别名 `in` 仅在声明类型与主输入插口类型一致时使用。只要一端未满足已核准 Grove 规则，两端就统一使用模型外侧的语义端口轨道，避免把真实口位置和任意悬空点混画。淡色指示线只关联模型轮廓，不标定具体插口；选中时显示「位置示意」。不能用 `grove-1` 猜测 `grove-a`。未加载的端点保持 `pending-model`，不凭空生成已插入的接头。真正拔空的端点显示悬空虚线。示意边经过外侧正交通道，使用深度测试降低穿过模型的背景干扰；选中端口后降低其他边的强调。手工把模型叠在一起时不保证存在无遮挡通道，也不模拟碰撞、线长或拉力。线和端点默认可见，只给当前选中的端口显示名称标签；比例尺区域统一说明「虚线为位置／装配示意」，不让多个标签遮挡模型。删除、改接、切主控和销毁都会清除预览资源，迟到的加载回调受 generation 保护。

普通左键拖动模型移动单个主控或配件，超过 6 个 CSS 像素才开始。未运行时正面屏幕也可抓取；传入 `isRunning:()=>status==='running'` 后，运行期间屏幕触摸、按钮和旋钮保留原有输入。Alt + 拖动旋转视角，Shift + 拖动平移视角，滚轮缩放；修饰键优先，不触发固件输入。

3D 视图获得焦点或鼠标停留其中时，按住 **左 Alt** 显示红绿蓝 X／Y／Z 三轴旋转环。鼠标悬停轴箭头或环时，展开该轴的量角尺：小刻度 5°、大刻度 15°。拖动时，鼠标靠近实际刻度线才按 **5° 小刻度** 吸附，按住 **Shift** 可按 **1°** 微调；离开刻度区域则连续自由旋转，Shift 也不会把自由角度量化。浮动标签显示本次旋转的轴、角度及当前自由／吸附状态；没有数值输入框。轴箭头获得键盘焦点后，也可用左右方向键按 5°（Shift 为 1°）旋转。原有 Alt＋空白处拖动的自由旋转保留。键盘设备的右 Alt／Fn 及其 Shift 组合继续交给设备键盘；建议用左 Alt 操作旋转控件。

吸附命中使用与尺子渲染相同的投影刻度线段，以 CSS 像素计算距离；进入距离为 8 px，退出距离为 12 px，避免边界闪动。倾斜及接近侧视的刻度也按实际屏幕位置判断。拖动始终保留未量化角度，进出刻度区不会累积取整误差；`getRotationGizmo()` 的 `snapping` 表示当前模式，`snapDegrees` 在自由旋转时为 0。

三轴沿当前场景局部坐标旋转整个视角，使用归一化四元数组合，不改 CAD、端口定义或节点平移。控件在普通和嵌入视图共用，旋转结果继续随页面视角保存；临时量角尺不保存。松开 Alt 隐藏，已开始的拖动继续到放开鼠标；Esc、pointer cancel、丢失捕获或窗口失焦取消本次拖动并恢复起始方向。切换设备／2D、恢复视角及销毁会清理控件。移动端保留双指缩放。空白处的普通拖动不再旋转。

`setAssemblyPoses({[nodeId]:[x,y,z]})` 接收 assembly 局部坐标中以 mm 表示的根节点绝对平移；`getAssemblyPoses()` 返回独立副本。主控 ID 为 `device:host`，配件用实例 ID，重复 SKU 分开保存。调用顺序为设置主控、poses、presentation、accessories。布局重算、异步模型到达和 2D 整理都不能覆盖显式 pose；CAD 旋转和比例保持不变。

创建视图时可传 `onAssemblyPoseChange({nodeId,positionMm,phase})`，phase 为 `preview`、`commit` 或 `cancel`。拖动中实时重建线与端点，保持相机不自动重取景；主界面只应在 commit 保存图元数据。回调可返回 Promise；保存失败恢复已保存位置，保存期间同一节点不能叠加未完成的提交。Escape、pointer cancel、丢失捕获和窗口 blur 取消本次拖动并恢复起点。切主控、重载配件和销毁会取消旧手势，迟到的保存失败不会改动替换后的模型。恢复视角重置平移／取景，不清除 3D poses。

工作台通过内部 `getPageView()` / `setPageView()` 保存和恢复旋转、缩放、平移、焦点及爆炸图进度。手动移动模型后的固定取景记录移动前的根节点位置和爆炸图进度，在主控与配件模型加载后重建取景范围，避免刷新后自动缩放造成跳变。此记录与实际 `positions3d` 分开；它不是固件状态快照。`onViewChange` 仅在展示状态变化时通知保存。

比例尺在当前取景中心、法线平行相机方向的平面测量实际 mm/px，使用 1/2/5 的长度，选择最接近 100 px 的刻度；连续缩放时该离散序列不能始终落在 80–140 px 内，因此不拉伸标尺。单位为 mm 或 cm。缩放、尺寸变化、焦点和沉浸模式都会重算。透视图不同深度没有统一比例，标签明确写「中心平面」；2D 和无 GPU 模式不显示物理标尺。

下方参照物是独立正交 3D HUD，复用主 WebGL renderer，不加入配件图或客体。正交视窗的 mm/px 严格等于上述中心平面；参照物随主视图缩放，绝不归一化成固定大小的图标。可切换 USB-C、USB-A 或隐藏；太大时自然裁切并提示缩小主视图。HUD 只清除自己的深度，不清除主场景颜色；高度不足 360 px 或宽度不足 520 px 时使用顶部紧凑布局，避免盖住底部提示。

参照物外包络采用以下 USB-IF 标称尺寸，细节用 Three.js 几何近似，不是制造级 CAD 或配合公差证明：

| 参照物 | 宽 × 高 × 长 | 一手来源 |
| --- | --- | --- |
| USB-C 插头金属段 | 8.25 × 2.40 × 6.65 mm | [USB Type-C Compliance Document 2.1b，2021 年 6 月，表 B-2，第 51 页](https://www.usb.org/sites/default/files/USB%20Type-C_Compliance%20Document_Rev_2_1b_June_2021.pdf) |
| USB-A 直插外形示例 | 12.00 × 4.50 × 31.75 mm | [USB ‘A’ Plug Form Factor 1.0，2005 年，Main Body Dimensions](https://www.usb.org/sites/default/files/CCWG_A_Plug_Form_Factor_Guideline_Revision_1.0_.pdf) |

USB-A 的长度指该文件给出的整个直插设备外形，不能当作普通线缆插头金属段的长度。壳体分段、接点和内衬仅用于辨认；本功能不模拟 USB 连接或客体输入。

必要检查：

```sh
node --test tools/platform-assembly-preview-test.mjs tools/platform-assembly-neat-scene-test.mjs tools/platform-scene-edit-gestures-test.mjs tools/platform-viewer-scale-test.mjs tools/platform-accessory-layout-test.mjs tools/platform-view-test.mjs
```

实浏览器还需检查主控／配件真实模型、缩放、窄视窗、选择／隐藏参照物、2D 切换、端点拔除和控制台。CPU 测试使用真实 Three 几何及连接数学；四模型检查读取已装配的 StackChan、U097、U207、U230 资料，也验证 U207 OUT→另一 Chain 输入的合法分支，并拒绝把 Chain UART 当作 I2C。隔离工作树可用 `AIESP_SCENE_ASSET_ROOT` 指定已装配的 platform 目录。浏览器探针检查真实模型、拖动、修饰键、取消和保存失败；这些不是每款产品的插合校准或固件执行证据。

旋转控件的纯数学检查为 `node --test tools/platform-viewer-rotation-math-test.mjs`。`getRotationGizmo()` 返回只读交互快照；它不写入固件状态。真实浏览器探针使用已安装的 Playwright CLI wrapper，在任务独立会话中打开调用者提供的平台地址，再运行 `run-code --filename tools/check-viewer-rotation-browser.js`。探针会替换该标签页内容，创建真实 Three.js 视图并在 finally 清理；覆盖三轴正反旋转、跨圈、吸附、取消、切换设备和输入隔离，不加载或执行固件。结束后须用同一 wrapper/session `close` 并通过 `list` 确认会话已关闭。
