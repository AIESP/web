# 场地与相机

在 3.0 左侧打开「场地」选择地面试车场、空中试飞场或水面与水下试验场。选择后进入「仿真」，可以切换场地全景、载具近景和场地相机。场地随项目包保存。「模型」保留设备和装配自身的配置。

| 场地 | 布置 | 仿真 |
| --- | --- | --- |
| 地面 | 多种坡度、S 弯、双移线、被动滚筒和道路标线 | 支持 Rapier 整机的项目接入场地碰撞与滚筒。双移线用于控制算法试验。 |
| 空中 | 竞速门、厂房、烟囱、芦苇、烟雾与透明或镜面外观的障碍 | StampFly 和 StampFly v1.1 开启飞行仿真后，接入风、简化障碍碰撞和测距。带 Rapier 整机的项目可接入同一组场地障碍。 |
| 水域 | 浅礁、暗礁、深水区和浮标 | Rapier 整机可接入近似浮力和阻力，按水深读取静水压力。 |

三个场地使用米，Y 轴向上，前进方向为负 Z。温度影响空气密度，光照与逆光影响渲染。水下参数以淡水近似计算。镜面和烟雾是可视场景，障碍检测采用几何模型。

## 浏览器程序接口

打开工作台的 3.0 模式后，程序可从同一页面调用 `window.aiespWorkbench`。

```js
const workbench = window.aiespWorkbench;
await workbench.execute('playground_configure', {
  id: 'water',
  parameters: { lightingLux: 4000, waterLevelM: 0.45, currentMps: 0.15 },
});

const current = workbench.playground.observe([0, -1.25, -4]);
const image = await workbench.playground.capture({cameraId: 'course', width: 640, height: 360});
const video = workbench.playground.stream({cameraId: 'vehicle', fps: 10});
document.querySelector('video').srcObject = video.mediaStream;
// 测试结束时释放轨道
video.close();
```

相机 ID 为 `overview`、`vehicle` 和 `course`。照片返回 JPEG `Blob` 和采集时间。载具视角在取得物理位姿后会随设备移动。浏览器视频流可以作为 `MediaRecorder` 或 WebRTC 的输入。对已有图像输入模型的主控，可调用 `playground.injectCamera({controllerId, cameraId})` 送入一帧。

Web AI 可以调用 `playground_presets`、`playground_configure`、`playground_status`、`playground_capture` 和 `playground_camera_input`。`playground_capture` 会把相机图像交给已配置、支持图像输入的模型。AI 可按任务采样相邻帧，浏览器程序可直接读取连续视频流。
