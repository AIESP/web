# 3D 连接预览与尺寸参照

`sceneView.setAssemblyPresentation({graph,ports})` 接收当前编辑图及 `[{id,name,host,ports:[port]}]`；先调用它，再调用 `setAccessories`。`selectAssemblyPort({nodeId,portId}|null)` 高亮端口。`getAssemblyPreview()`、`getScaleRuler()` 返回只读诊断快照。省略 presentation 的旧调用保留既有布局和线缆规则。

预览按连接深度摆放经过测量的模型；移动的是模型根节点，不改 CAD 的几何、旋转、比例、零点或可交互部件。重复产品按实例 ID 区分。Hub、Chain、直插和堆叠关系全部来自图；它们不证明固件已经接通。直插／堆叠当前用不同虚线关系标记表示，尚无经过核实的机械装配变换。

只有两个端点均满足现有 `verifiedGrove` 条件时才渲染 Grove 插头和四根线；这仍不证明电气路由或时序。端口只能按精确 ID 找源模型锚点；输入别名 `in` 仅在声明类型与主输入插口类型一致时使用。没有源锚点的端口在模型外侧显示「位置示意」，不能用 `grove-1` 猜测 `grove-a`。未加载的端点保持 `pending-model`，不凭空生成已插入的接头。真正拔空的端点显示悬空虚线。线和端点默认可见，只给当前选中的端口显示名称标签；比例尺区域统一说明「虚线为位置／装配示意」，不让多个标签遮挡模型。删除、改接、切主控和销毁都会清除预览资源，迟到的加载回调受 generation 保护。

比例尺在当前包围盒中心、法线平行相机方向的平面测量实际 mm/px，使用 1/2/5 的长度，选择最接近 100 px 的刻度；连续缩放时该离散序列不能始终落在 80–140 px 内，因此不拉伸标尺。单位为 mm 或 cm。缩放、尺寸变化、焦点和沉浸模式都会重算。透视图不同深度没有统一比例，标签明确写「中心平面」；2D 和无 GPU 模式不显示物理标尺。

下方参照物是独立正交 3D HUD，复用主 WebGL renderer，不加入配件图或客体。正交视窗的 mm/px 严格等于上述中心平面；参照物随主视图缩放，绝不归一化成固定大小的图标。可切换 USB-C、USB-A 或隐藏；太大时自然裁切并提示缩小主视图。HUD 只清除自己的深度，不清除主场景颜色；高度不足 360 px 或宽度不足 520 px 时使用顶部紧凑布局，避免盖住底部提示。

参照物外包络采用以下 USB-IF 标称尺寸，细节用 Three.js 几何近似，不是制造级 CAD 或配合公差证明：

| 参照物 | 宽 × 高 × 长 | 一手来源 |
| --- | --- | --- |
| USB-C 插头金属段 | 8.25 × 2.40 × 6.65 mm | [USB Type-C Compliance Document 2.1b，2021 年 6 月，表 B-2，第 51 页](https://www.usb.org/sites/default/files/USB%20Type-C_Compliance%20Document_Rev_2_1b_June_2021.pdf) |
| USB-A 直插外形示例 | 12.00 × 4.50 × 31.75 mm | [USB ‘A’ Plug Form Factor 1.0，2005 年，Main Body Dimensions](https://www.usb.org/sites/default/files/CCWG_A_Plug_Form_Factor_Guideline_Revision_1.0_.pdf) |

USB-A 的长度指该文件给出的整个直插设备外形，不能当作普通线缆插头金属段的长度。壳体分段、接点和内衬仅用于辨认；本功能不模拟 USB 连接或客体输入。

必要检查：

```sh
node --test tools/platform-assembly-preview-test.mjs tools/platform-viewer-scale-test.mjs tools/platform-accessory-layout-test.mjs tools/platform-view-test.mjs
```

实浏览器还需检查主控／配件真实模型、缩放、窄视窗、选择／隐藏参照物、2D 切换、端点拔除和控制台。CPU 测试使用真实 Three 几何及连接数学；浏览器探针用测试外形验证 WebGL/HUD，不替代每款产品的模型校准或固件执行证据。
