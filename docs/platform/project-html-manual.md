# 项目 HTML 说明书

项目菜单可以把当前项目导出为一份独立 HTML。它整理模型、部件、电子连接、供电、每块主控的固件和源码、项目自带文档，供离线阅读、分享或打印。它是导出时的只读资料；可执行固件和完整工程仍使用项目 ZIP。

## 内容与范围

- 整机模型：实际可见装配快照，可环绕、平移、缩放、选中部件、展开和半透明查看。展开用于观察，不推导物理拆装顺序。
- 模型结构：项目模型节点、真实刚体、碰撞代理、质量来源、关节关系和电子设备挂载。
- 部件清单：当前主控、配件、配置的外设和项目模型。模型节点数量不等于采购物料数量。
- 电子连接：保存的端口和连线，区分草稿与已应用配置；不补猜针序、线长、电流额定值。
- 供电：外设逻辑/执行器电压、电池组及电源轨参数。
- 固件：各主控实际产品、独立源码目录、固件来源、已有本地固件产物名称和 SHA-256。HTML 不包含固件 BIN 字节。
- 源码和文档：项目文件原文，支持查找和复制。Markdown/HTML 作为转义文本展示，不执行嵌入内容。

未配置的刚体、模型或连线显示为空，不用示例数据填充。没有编写装配步骤时，保留项目文档和结构关系，不生成未经确认的安装顺序。模型画面和配置记录不表示固件已通过验收。

## 导出接口

入口：`web/platform/v3/project-manual.js`。

```js
const manual = createProjectManual({
  project: currentProject,
  catalog,
  visual: {
    scene: actualObject3dSnapshot,
    imageDataUrl: currentModelPng,
    unit: 'mm',
    note: 'Current visible assembly snapshot.',
  },
  threeModuleSource, // 本地 vendor/three.module.min.js
  threeCoreSource,   // 本地 vendor/three.core.min.js
  generatedAt: new Date().toISOString(),
  locale: 'zh-CN',
});
// {html, blob, filename, summary}
```

函数不联网，不操作运行实例或项目，不读取浏览器设置。调用方负责在导出前保存编辑中的源码、固定当前项目版本、取得当前装配快照，并读取本地 Three.js 两个模块。工程在等待期间变化时，调用方应重新获取快照。

`visual.scene` 是 Three.js `Object3D.toJSON()` 的数据，使用 `BufferGeometry`；根矩阵保留实际装配坐标。部件对象名称使用项目白名单中的 `modelId/nodeId` 或 `modelId/partId`，以便说明书树准确选中对应模型。其他原生资源名称可匿名化。观察相机只改变相机，模型展开只在说明书自己的副本中发生。

`sanitizeManualVisual()` 保留有限几何、标准材质和内联光栅贴图，剔除 `userData`、相机、灯光、不可见对象和外部图片地址。`bundleManualThree()` 把本地 Three 核心依赖重写为内联 data 模块，保留 MIT 声明。超出预算或不支持的模型退回导出时的封面图，项目资料仍可阅读；`summary.visualFallback` 给出原因。

单个说明书最多 96 MiB；模型 JSON 最多 72 MiB、200 万顶点、4096 个可渲染对象。默认包含项目源码，已经写入源码的文本原样导出。模型服务连接、AI 对话/工具日志、工作区布局、运行 CPU、Flash 和 TF 卡内容不进入说明书。

## 离线与浏览器

HTML 内嵌样式、脚本、几何、光栅图片和 Three.js，无 CDN、字体或网络模块。CSP 默认禁止网络连接；资料来源链接只在用户主动点击时打开。现代浏览器可以直接通过 `file://` 打开。WebGL 不可用时保留模型图和文字资料。打印前展开源码和文档，打印后恢复原状态；移动端目录采用横向导航，表格在自身区域内滚动。

## 验证

```sh
node --test tools/platform-project-manual-test.mjs
node tools/fixtures/project-manual-fixture.mjs /path/to/manual.html
```

用任务独有的无头浏览器打开生成的说明书，再执行 `tools/fixtures/project-manual-browser-check.js`。该夹具包含两块主控和合成模型，仅用于说明书界面测试，不代表产品或固件仿真验收。

已验证：实际 Three 渲染的环绕、缩放、部件选择、展开和透明模式；两个主控独立源码；1440×1000、390×844、320×568、844×390 无页面横向溢出；没有额外 HTTP 请求或页面错误。另以独立无头 Chrome 直接打开 `file://`，阻断外部 DNS，确认交互三维初始化成功。

## 参考页面

产品表达参考 [HeyPCB Microduck](https://heypcb.ai/microduck)，2026-12-12 通过浏览器查看：页面以三维整机讲解串联部件、板卡、接线和人工编写的装配步骤，同时标注来源与验证范围。本功能提炼其说明书结构，不复制该页面的代码、模型、图片或机器人专用动画。
