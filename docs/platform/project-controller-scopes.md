# 同一项目内的多主控与固件目录

普通新项目仍只有一个主控。旧项目的根 `scene`、`system`、`files`、`build` 保留原意，加载时不增加成员、不复制源码，也不改变既有 Flash/TF 作用域。

只有显式使用成员 API 时，项目才增加可选 `controllers`，外层仍为 `aiesp-project` v1。集合内含 `primaryId:'primary'`、独立 `generation`、`targets`、`firmwareScopes` 和 `links`。主成员只保存名称、版本、时间和固件作用域引用，不再存一份根场景。其他成员分别保存自己的 scene v1、system、revision、epoch、createdAt、updatedAt。

每个固件作用域保存 revision、时间和源码根目录。主作用域的构建配置仍在根 `build`，其他作用域各自保存 `build`。源码只存于全局 `files` 一棵文件树，ZIP 仍将其逐个写入 `sources/`。构建时通过成员快照获得以 `main/...` 为起点的相对路径，不把整个项目当成一个固件目录。

## 创建与并列目录

```js
const original=createProject({scene:primaryScene,files:primaryFiles});
const result=applyProjectTargetChanges(original,[
  {type:'add',target:{id:'chassis',name:'底盘',scene:chassisScene},
    firmware:{files:chassisFiles}},
  {type:'setFirmwareRoot',targetId:'primary',root:'firmware/primary/'},
  {type:'setLinks',links:[
    {id:'control-radio',kind:'esp-now-logical',a:'primary',b:'chassis'},
  ]},
],{validateScene});
```

这批操作一次验证、一次推进项目 revision。`primaryScene.firmware` 与 `chassisScene.firmware` 可分别指定真实发布镜像；预设镜像没有 `lastBuild`，也不冒充本地编译结果。

新增独立固件成员默认使用 `firmware/<id>/`，没有传入 files 时保持空目录的逻辑记录。`add` 不移动主固件。只有明确的 `setFirmwareRoot` 操作才在 `''` 与 `firmware/primary/` 之间原子迁移主固件；出现路径冲突时整体失败，原文件保留。需要并列开发时，主固件和底盘固件分别位于 `firmware/primary/main/...`、`firmware/chassis/main/...`。

共享源码必须明确填写新成员的 `firmwareScopeId`，指向已有作用域，例如 `target:{id:'peer',name:'共享固件的成员',scene:peerScene,firmwareScopeId:'primary'}`。此时不得同时传入另一份 firmware。共享者看到同一份源码，各自保存构建、镜像资源与装载选择；构建和装载仍须核对镜像所声明的 productId、board、chip，不得据此跨 MCU 使用旧镜像。

共享作用域按需增加 `outputs` 数组，记录 targetId/revision/createdAt/updatedAt。作用域原所有者的构建仍位于旧 `build` 位置，其 output 只保存版本元数据；其他成员的构建保存在各自 output.build 中。资源用 firmwareTargetId 绑定到成员，构建 descriptor.paths 只能引用该成员自己的本地固件资产。`setFirmware` 替换一个成员的构建或 selection 时不会删除其他成员的资源。没有独立输出的共享新成员从空构建开始，不能借用原所有者的旧镜像。

## API

`web/platform/v3/project-targets.js` 导出：

- `listProjectTargets(project)`：成员摘要。
- `resolveProjectTarget(project,id='primary')`：返回 id/name/primary/scene/system/files/build/resources/firmwareScopeId、成员版本和时间；`firmware` 内还有 scopeId/root/files/build/resources/revision/createdAt/updatedAt。files 为作用域内的相对路径。
- `projectTargetContext(project,id)`、`assertProjectTargetContext(project,expected)`：检查 `{projectId,generation,targetId,revision,epoch,firmwareScopeId,firmwareRevision,outputRevision}`，拒绝迟到的源码、构建及场景响应。旧检查点缺少 outputRevision 时按 0 读取。
- `applyProjectTargetChanges(project,operations,{expected,expectedTarget,now,validateScene})`：返回普通项目变更回执，不修改传入对象。
- `beginProjectTargetEpoch(project,id,{expected,now})`：推进一个成员的运行 epoch，不推进源码 revision。
- `projectTargetStorageIdentity(project,id,{legacyPrimary:false})`：主成员返回原 projectId，显式旧迁移主成员返回 null，其他成员返回 `${projectId}/controller/${id}`。运行服务将非空值取 SHA-256 后作为 Flash/TF namespace。固件共享不共享可写介质。
- `projectFirmwareResourceId(scopeId,id,controllerId=scopeId)`：作用域所有者保留原命名（主固件旧 ID，其他固件 `fw:<scopeId>:<id>`），共享成员使用 `fwt:<scopeId>:<controllerId>:<id>`。长名称保留前缀并增加确定性的标签摘要，将长度限制在 128 字符内；标签摘要不代替资产 SHA-256。资源和构建 descriptor.paths 必须使用同一组映射。

项目 controller 同时提供 `getTarget`、`getTargetContext`、`applyTargets`、`beginTargetEpoch`。原 `get/apply/getContext/beginEpoch` 保留。根文件编辑器改动某一固件目录时，只推进对应的 firmwareRevision；根 scene/system 改动对应主成员 revision。共享源码修改会作废全部共享成员的旧源上下文；一个成员更新产物或 selection 只推进自己的 outputRevision。原单主控与独立固件作用域没有 outputs 时保留既有版本行为。整项目 activate 或删除成员会推进 generation，防止删除后重加相同 ID 的成员接受旧请求；各成员单独启停只推进自己的 epoch。

支持的成员操作为 `add`、`configure`、`remove`、`writeFile`、`deleteFile`、`setFirmware`、`setFirmwareRoot`、`setLinks`、`removeFirmwareScope`、`checkpoint`。`setFirmware` 接收目标成员的 build 和资源数组，将资源标记 firmwareScopeId；传入资源 ID 在整个项目内仍须唯一。迟到的构建写回应带开始时的 `expectedTarget`。不要把 `resolveProjectTarget` 的投影交给 `store.save`；保存对象始终是完整项目。

## 删除、分享与存储

删除成员会删除关联链路。默认保留原固件目录、构建配置和资产，避免删除后找不到源码；明确的 `removeFirmware:true` 才移除其未被其他成员使用的固件作用域。已保留的闲置作用域可通过 `removeFirmwareScope` 明确移除。主成员及主作用域不能删除。底层资产库仍按摘要保留原始输入，成员操作不清理用户 Flash/TF。

当前逻辑链路只允许 `esp-now-logical`，每个端点最多接入一路点对点链路。配置不保存 MAC、密码、URL 或运行时丢包开关，不据此宣称无线射频仿真。

旧 ZIP/JSON 格式继续使用，完整包包含全部作用域源码和原始资产。`forkProjectDocument(project,{projectId?,name?,now?})` 生成明确的新项目身份，并重绑普通及成员任务检查点；导入服务应使用此函数，避免便携包获得既有 Flash/TF 身份。

分享链接保留公共主控场景、成员与链路，省略源码和本地构建记录。任一成员明确选中了本地导入或本地构建时，要求导出完整包。成员、作用域、检查点版本在存储时逐项检查，不能通过增加全局 revision 来回滚成员版本；单个目标投影不能覆盖已保存的多主控项目。

项目模型允许参数化模型与 `imported-mesh` 共存，ID 统一去重。导入模型的 assetId 必须指向有 SHA-256、28 字节至 64 MiB、MIME 为 `model/gltf-binary` 的本地 `model-mesh` 原始资源。模型适配器还需对真实 GLB 内容与保存的节点结构做一致性验证；项目文档通过并不代表已经加载或执行模型。

```sh
node --test tools/platform-v3-project-targets-test.mjs tools/platform-v3-project-test.mjs tools/platform-v3-project-zip-test.mjs tools/platform-v3-workbench-services-test.mjs
```
