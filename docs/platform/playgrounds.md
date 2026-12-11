# 场地、测试与传感器

3.0 在左侧「场地」提供三套预设。「仿真」中的「设备」可查看整机和配件，点「场景」进入试验场及自由飞行视角。场地参数、光源和已配置的传感器会随项目包保存。

## 从默认整机开始

1. 打开「仿真」和左侧「场地」，选择「中国道路综合试验场」。在「项目类别」和「测试项目」中选择坡道、并道等区域。
2. 「只查看区域」调整旁观镜头。「设置起点与环境」把支持场地物理的载具放到对应起点，并应用该项环境基线。暂停时也会立即读取实际位姿，车载机位随之更新。
3. 展开「载具比例」调整整机在场地中的放大倍数。展开「相机与激光雷达」，点击「添加摄像头」或「添加激光雷达」。车载机位选择「随载具移动」、主控和跟随部件，再在模型表面点选任意安装点；保存后生效。选点时可点「取消选点」或按 Esc 返回。默认 Stackoma 的机械载具属于 Core2 的 `chassis`，StackChan 是另一块电子主控。
4. 在「照片与视频」选择拍摄来源。旁观预设、载具预设视角和自定义机位分别标明；照片显示实际来源与仿真时刻。切换来源会关闭旧预览。已保存的相机也可并排预览，激光雷达可在自己的配置中扫描点云。
5. 展开「环境与光照」调整参数，点击上方「启动」运行固件，在传感器与机械结构中检查实际输出。设置起点只配置场景条件，测试结果仍需运行与测量。

## 场地设计

场地资产使用米制坐标，Y 轴向上、负 Z 向前。稳定对象 ID 关联可见网格、材质和碰撞代理。同一组坡道、门框或礁石可以搭配不同载具和固件。测试流程引用场地里的实体和传感器，验收时分别记录相机画面、几何接触与固件反馈。 [SDFormat 视觉与碰撞](https://sdformat.org/spec/1.12/collision/) · [CARLA 地图](https://carla.readthedocs.io/en/latest/core_map/) · [CARLA 传感器](https://carla.readthedocs.io/en/latest/ref_sensors/)

| 场地 | 实景素材 | 仿真 |
| --- | --- | --- |
| 中国道路综合试验场 | 米制连通路网、实拍路面、中文标志、山海地形、路侧树木与绿化带 | 78 段公路、4 条独立铁路、27 个区域和 97 项测试。覆盖鬼探头、麋鹿双移线、盘山发夹弯、穿山隧道、跨海斜拉桥、拱桥、桁架桥、公铁两用桥、双层铁路、限高限宽及独立绕行。 |
| 空中综合试飞场 | 残砖混凝土、锈蚀屋面、实扫管道、植被与岩壁 | 约 360 米尺度、16 个分区、64 项测试。包括 52 个实体开口、立体竞速、厂房窗洞、林间峡谷、桥下涵洞、玻璃镜面、网格线缆、移动障碍与着陆平台。StampFly 使用同一组旋转代理和仿真时间计算接触与测距。 |
| 水面与水下综合试验场 | 实扫礁石、海床与风化木材、港湾、水草和可编辑巡检灯 | 16 个分区、64 项测试，海床延伸至 −62 米。覆盖港湾窄航道、多船交互、桥墩渔网、浅礁、水草峡谷、真实沉船舱门、涵洞侧出口、管线巡检及深沟。支持刚体近似浮力、阻力和静水压采样。 |

素材按场地加载并在本地使用。每套素材目录有来源、授权和摘要。玻璃、烟雾、反光与水下衰减提供可见场景，测距仍按几何代理计算。 [Poly Haven CC0](https://polyhaven.com/license)

地面场采用右侧通行，城市车道宽 3.5 米，干道车道宽 3.75 米。黄白标线、停止线、人行横道和标志参数的来源记录在路网数据中。标线依据 GB 5768.3—2025，标志依据 GB 5768.2—2022，设施布置还参考 GB 14886—2016 和道路设计规范。三维道路与接触代理共享坡面和路面高度。测试检查道路连通、起点、最大纵坡及立体交叉净距。[标线标准](https://openstd.samr.gov.cn/bzgk/std/std_list?p.p1=0&p.p2=gb5768.3&p.p90=circulation_date&p.p91=desc) · [标志标准](https://openstd.samr.gov.cn/bzgk/std/newGbInfo?hcno=15B1FC09EE1AE92F1A9EC97BA3C9E451) · [信号灯设置规范](https://openstd.samr.gov.cn/bzgk/std/newGbInfo?hcno=5C614CCCC449A4D8A0372E44B659E971)

三类场地共 225 项测试，目录支持分类、搜索、分页、定位区域和启用测试。启用新项目时，恢复场地基线并应用该项目的环境条件，整台装配载具放到对应起点，保留关节构型并清零运动状态。可随后继续调环境滑杆；低照预设同时关闭太阳，点光源和聚光灯仍可单独编辑。动态目标按客体仿真时间移动，同一份目标姿态用于画面、接触与几何测距，暂停时保留当前姿态。地面行人、会车与列车等目标可由接近区域的条件触发。目录同时列出控制程序、信号规则和感知故障等所需条件，结果保留为待运行测量。

公路和铁路分别保存路径及高程。公铁两用桥的公路和铁路分层，双层铁路桥的两层均为轨道；公路载具从相邻道路观察或下穿。麋鹿练习区提供实体双移线通道，野生动物横穿是独立项目。限高限宽门架具有实测开口和绕行道路；限重标志不等于已经实现桥梁承载或破坏仿真。测试参数参考 [JTG B01—2014](https://xxgk.mot.gov.cn/jigou/glj/202006/P020230628577830212881.pdf)、[ISO 3888-2:2025 的适用范围](https://www.iso.org/standard/86381.html)及 [NIST 空中](https://www.nist.gov/el/intelligent-systems-division-73500/standard-test-methods-response-robots/aerial-drone-tests/level)、[水域测试方法](https://www.nist.gov/el/intelligent-systems-division-73500/standard-test-methods-response-robots/aquatic-vehicle-tests)，不宣称现实道路、自动驾驶或避碰认证。

「载具放大比例」支持 1—30 倍，新选择地面场时默认 10 倍。设比例为 s，原生设备位置 p 在场景中显示为 s × p，道路碰撞体按 1/s 转回原生物理坐标，车载机位的局部偏移同步放大。静态场地和固定机位使用真实米制坐标。比例是几何映射，设备质量、重力和控制动力学沿用原生模型。已有项目缺少比例字段时按 1 倍读取。

## 环境和机位

环境滑杆调整温度、天空光照、风、水位和能见度等场地可用参数。地面场还提供降雨、降雪和路面湿滑程度，湿滑与积雪会降低道路接触摩擦。光源可添加太阳、点光源与聚光灯，按类型设置光强、颜色、朝向和位置。玻璃和水面反射跟随场景颜色与光源。水域静水压按淡水近似计算。

场景默认支持拖动环绕、右键或 Shift 拖动平移、滚轮缩放，工具栏的「+」「−」也可调整远近。触屏可单指旋转、双指缩放和平移。视角在重绘和窗口尺寸变化时保留。「自由飞行」支持拖动转头、WASD 移动、Q/E 升降、滚轮前后移动和 Esc 退出，退出后保留当前视角。用「相机与雷达」添加自定义机位，可以选择载具或部件，点选模型表面，再调姿态和视场角。场地固定相机也可从当前自由视角保存。载具机位跟随可用的仿真位姿。界面可并排查看至多三个相机视频。LiDAR 逐束返回对场地碰撞代理的最近距离、物体 ID 和世界坐标。

弯道的路面、标线、路缘和护栏共用连续线形，碰撞段按曲率细分。场景近裁剪保持 5 毫米，避免观察隧道远处时把近墙裁掉。全景中投影小于 8 像素的设备 CAD 以位置标记显示，接近后恢复完整模型；物理和传感器代理保留。水下默认机位靠近巡检主体，默认巡检灯可在光源面板关闭、移动或调节，不通过移除介质来提亮。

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

Web AI 可以读取 `playground_status`，调用 `playground_configure` 编辑场地、比例、测试项目、光源与机位，调用 `playground_course` 查询三类场地的区域和测试项目，调用 `playground_view` 定位区域或用 `eyeM`、`targetM` 自由设机位，调用 `playground_capture` 拍照，调用 `playground_lidar_scan` 读点云采样。查询可带 `playgroundId`，不必先切换场地。AI 状态结果默认只列 6 个运动目标并给出总数，可用 `targetId` 读取指定目标，完整列表保留在浏览器程序 API。照片交给当前配置的视觉模型，连续视频由浏览器程序获取。

几何 LiDAR 不模拟玻璃穿透、多径或真实水下声呐。动态轨迹不代替自主避障控制。静水压采样不验证耐压结构；物体真值 ID 不代表视觉识别结果。StampFly 原生 ToF 使用设备原生米，回执给出 `worldDistanceScale`，乘载具倍率后才是场地世界距离；Web LiDAR 直接返回世界米。
