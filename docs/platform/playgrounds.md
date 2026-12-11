# 场地、测试与传感器

3.0 在左侧「场地」提供三套预设。「仿真」中的「设备」可查看整机和配件，点「场景」进入试验场及自由飞行视角。场地参数、光源和已配置的传感器会随项目包保存。

## 场地设计

场地资产使用米制坐标，Y 轴向上、负 Z 向前。稳定对象 ID 关联可见网格、材质和碰撞代理。同一组坡道、门框或礁石可以搭配不同载具和固件。测试流程引用场地里的实体和传感器，验收时分别记录相机画面、几何接触与固件反馈。 [SDFormat 视觉与碰撞](https://sdformat.org/spec/1.12/collision/) · [CARLA 地图](https://carla.readthedocs.io/en/latest/core_map/) · [CARLA 传感器](https://carla.readthedocs.io/en/latest/ref_sensors/)

| 场地 | 实景素材 | 仿真 |
| --- | --- | --- |
| 中国道路综合试验场 | 米制连通路网、实拍沥青与混凝土、中文标志、建筑与路侧设施 | 38 段道路连接 15 个区域，覆盖施工、S 弯、匝道、立交、隧道、停车与机电测试。72 项场景定义关联真实区域，其中 25 项配置动态交通目标。 |
| 空中试飞场 | 残砖混凝土、锈蚀屋面、实扫管道、厂区环境照片 | 竞速门、厂房、烟羽、芦苇及透明与镜面外观障碍。StampFly 开启飞行仿真后使用风场、近似接触和测距。 |
| 水面与水下试验场 | 实扫礁石、实拍海床与风化木材、港湾环境光 | 浅礁、暗礁、深水区和浮标。支持刚体近似浮力、阻力和静水压采样。 |

素材按场地加载并在本地使用。每套素材目录有来源、授权和摘要。玻璃、烟雾、反光与水下衰减提供可见场景，测距仍按几何代理计算。 [Poly Haven CC0](https://polyhaven.com/license)

地面场采用右侧通行，城市车道宽 3.5 米，干道车道宽 3.75 米。黄白标线、停止线、人行横道和标志参数的来源记录在路网数据中。标线依据 GB 5768.3—2025，标志依据 GB 5768.2—2022，设施布置还参考 GB 14886—2016 和道路设计规范。三维道路与接触代理共享坡面和路面高度。测试检查道路连通、起点、最大纵坡及立体交叉净距。[标线标准](https://openstd.samr.gov.cn/bzgk/std/std_list?p.p1=0&p.p2=gb5768.3&p.p90=circulation_date&p.p91=desc) · [标志标准](https://openstd.samr.gov.cn/bzgk/std/newGbInfo?hcno=15B1FC09EE1AE92F1A9EC97BA3C9E451) · [信号灯设置规范](https://openstd.samr.gov.cn/bzgk/std/newGbInfo?hcno=5C614CCCC449A4D8A0372E44B659E971)

「场地」中的测试目录支持按类别选择项目、定位对应区域、启用测试。启用时，整台装配载具会放到区域起点，保留关节构型并清零运动状态。动态目标由接近区域的条件触发，按客体仿真时间移动，同一份目标姿态用于画面、接触与 LiDAR。目录同时列出控制程序、信号规则和感知故障等所需条件，结果保留为待运行测量。

「载具放大比例」支持 1—30 倍，新选择地面场时默认 10 倍。设比例为 s，原生设备位置 p 在场景中显示为 s × p，道路碰撞体按 1/s 转回原生物理坐标，车载机位的局部偏移同步放大。静态场地和固定机位使用真实米制坐标。比例是几何映射，设备质量、重力和控制动力学沿用原生模型。已有项目缺少比例字段时按 1 倍读取。

## 环境和机位

环境滑杆调整温度、天空光照、风、水位和能见度等场地可用参数。地面场还提供降雨、降雪和路面湿滑程度，湿滑与积雪会降低道路接触摩擦。光源可添加太阳、点光源与聚光灯，按类型设置光强、颜色、朝向和位置。玻璃和水面反射跟随场景颜色与光源。水域静水压按淡水近似计算。

场景默认支持拖动环绕、右键或 Shift 拖动平移、滚轮缩放，工具栏的「+」「−」也可调整远近。触屏可单指旋转、双指缩放和平移。视角在重绘和窗口尺寸变化时保留。「自由飞行」支持拖动转头、WASD 移动、Q/E 升降、滚轮前后移动和 Esc 退出，退出后保留当前视角。用「相机与雷达」添加自定义机位，可以选择载具或部件，点选模型表面，再调姿态和视场角。场地固定相机也可从当前自由视角保存。载具机位跟随可用的仿真位姿。界面可并排查看至多三个相机视频。LiDAR 逐束返回对场地碰撞代理的最近距离、物体 ID 和世界坐标。

## 浏览器程序接口

打开工作台的 3.0 模式后，可调用同页面的 `window.aiespWorkbench`。

```js
const workbench = window.aiespWorkbench;
await workbench.execute('playground_configure', {
  id: 'ground',
  vehicleScale: 10,
  scenarioId: 'pedestrian-crosswalk',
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

Web AI 可以读取 `playground_status`，调用 `playground_configure` 编辑场地、比例、测试项目、光源与机位，调用 `playground_course` 查询道路和测试项目，调用 `playground_view` 定位区域，调用 `playground_capture` 拍照，调用 `playground_lidar_scan` 读点云采样。照片交给当前配置的视觉模型，连续视频由浏览器程序获取。
