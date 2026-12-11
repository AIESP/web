# 场地、测试与传感器

3.0 在左侧「场地」提供三套预设。「仿真」中的「设备」可查看整机和配件，点「场景」进入试验场及自由飞行视角。场地参数、光源和已配置的传感器会随项目包保存。

## 场地设计

场地资产使用米制坐标，Y 轴向上、负 Z 向前。稳定对象 ID 关联可见网格、材质和碰撞代理。同一组坡道、门框或礁石可以搭配不同载具和固件。测试流程引用场地里的实体和传感器，验收时分别记录相机画面、几何接触与固件反馈。 [SDFormat 视觉与碰撞](https://sdformat.org/spec/1.12/collision/) · [CARLA 地图](https://carla.readthedocs.io/en/latest/core_map/) · [CARLA 传感器](https://carla.readthedocs.io/en/latest/ref_sensors/)

| 场地 | 实景素材 | 仿真 |
| --- | --- | --- |
| 地面试车场 | 实拍沥青与混凝土、实扫护栏、路肩植被、HDR 天空 | 直行、坡道、S 弯、双移线、被动滚筒与道路标线。支持 Rapier 整机物理。 |
| 空中试飞场 | 残砖混凝土、锈蚀屋面、实扫管道、厂区环境照片 | 竞速门、厂房、烟羽、芦苇及透明与镜面外观障碍。StampFly 开启飞行仿真后使用风场、近似接触和测距。 |
| 水面与水下试验场 | 实扫礁石、实拍海床与风化木材、港湾环境光 | 浅礁、暗礁、深水区和浮标。支持刚体近似浮力、阻力和静水压采样。 |

素材按场地加载并在本地使用。每套素材目录有来源、授权和摘要。玻璃、烟雾、反光与水下衰减提供可见场景，测距仍按几何代理计算。 [Poly Haven CC0](https://polyhaven.com/license)

## 环境和机位

环境滑杆调整温度、天空光照、风、水位和能见度等场地可用参数。光源可添加太阳、点光源与聚光灯，按类型设置光强、颜色、朝向和位置。玻璃和水面反射跟随场景颜色与光源。水域静水压按淡水近似计算。

「自由飞行」支持拖动转头、WASD 移动、Q/E 升降和 Esc 退出。用「相机与雷达」添加自定义机位，可以选择载具或部件，点选模型表面，再调姿态和视场角。场地固定相机也可从当前自由视角保存。载具机位跟随可用的仿真位姿。界面可并排查看至多三个相机视频。LiDAR 逐束返回对场地碰撞代理的最近距离、物体 ID 和世界坐标。

## 浏览器程序接口

打开工作台的 3.0 模式后，可调用同页面的 `window.aiespWorkbench`。

```js
const workbench = window.aiespWorkbench;
await workbench.execute('playground_configure', {
  id: 'ground',
  sensors: [
    { id: 'front', type: 'camera', mount: { type: 'vehicle', controllerId: 'chassis' },
      positionM: [0, 0.22, -0.14], rotationDeg: [0, 0, 0], fovDeg: 62 },
    { id: 'lidar', type: 'lidar', mount: { type: 'world' }, positionM: [0, 0.15, 0],
      horizontalFovDeg: 360, samples: 180, channels: 2, verticalFovDeg: 12 },
  ],
});
const lab = workbench.playground;
const cameras = await lab.captureRig({ cameraIds: ['front', 'overview'], width: 640, height: 360 });
const lidar = lab.scanLidar('lidar');
const stream = lab.stream({ cameraId: 'front', fps: 10 });
document.querySelector('video').srcObject = stream.mediaStream;
stream.close();
```

`capture` 返回 JPEG `Blob`、相机 ID 和采样时间。`captureRig` 从同一仿真时刻取多个机位。`stream` 返回可供浏览器录像或 WebRTC 使用的 `MediaStream`。对支持图像注入的主控，可以用 `injectCamera({controllerId, cameraId})` 送入一帧。

Web AI 可以读取 `playground_status`，调用 `playground_configure` 编辑场地、光源与机位，调用 `playground_capture` 拍照，调用 `playground_lidar_scan` 读点云采样。照片交给当前配置的视觉模型，连续视频由浏览器程序获取。
