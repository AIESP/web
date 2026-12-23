# 场地、测试与传感器

Pro 在左侧「场地」提供三套预设。「仿真」中的「设备」可查看整机和配件，点「场景」进入试验场及自由飞行视角。场地参数、光源和已配置的传感器会随项目包保存。

## 让 Stackoma 在中国道路综合试验场跑一组测试

[打开九项道路联测](https://aiesp.github.io/web/platform/?workbench=pro&lang=zh-CN&demo=stackoma-road-series)，或从 Pro 的项目菜单选择「Stackoma 道路联测 · 9 项」。演示会打开临时项目，校验并装载 StackChan 与 Core2 两份固件。无需上传文件或配置 AI。要快速了解某一项，可以直接打开表格里的单项链接。

| 顺序与入口 | 车身比例 | 重点看什么 |
| --- | --- | --- |
| 1 · [直道保持](https://aiesp.github.io/web/platform/?workbench=pro&lang=zh-CN&demo=stackoma-straight) | 10 倍 | 在城镇直道上稳速行驶，目标为场地速度 0.9 m/s，检查实际速度、车道余量和停车位置。 |
| 2 · [前车急刹](https://aiesp.github.io/web/platform/?workbench=pro&lang=zh-CN&demo=stackoma-braking) | 10 倍 | 接近前车，等前车真正开始减速，核对响应时间、制动距离、停车净距和碰撞记录。 |
| 3 · [斑马线让行](https://aiesp.github.io/web/platform/?workbench=pro&lang=zh-CN&demo=stackoma-crosswalk) | 10 倍 | 接近过街行人，在停止线前停车，等到行人走到对面。检查提前停稳时间、车头到停止线的最小距离与人车净距。 |
| 4 · [坡道起步](https://aiesp.github.io/web/platform/?workbench=pro&lang=zh-CN&demo=stackoma-hill-start) | 10 倍 | 在干燥坡面起步、上坡、停稳，核对溜车距离和爬升。 |
| 5 · [高架桥面](https://aiesp.github.io/web/platform/?workbench=pro&lang=zh-CN&demo=stackoma-bridge) | 10 倍 | 在高架上跨过下层道路，检查车道、护栏净距、倾角以及车辆所在桥面。桥下净空由道路几何计算。 |
| 6 · [穿越隧道](https://aiesp.github.io/web/platform/?workbench=pro&lang=zh-CN&demo=stackoma-tunnel) | 9 倍 | 从现有东侧隧道入口前驶入，经过洞内直到车尾驶离出口。检查车身与侧墙、顶板的间距。 |
| 7 · [连续 S 弯](https://aiesp.github.io/web/platform/?workbench=pro&lang=zh-CN&demo=stackoma-s-bend) | 9 倍 | 依次通过右、左、右三个弯，检查四轮外沿与车道线的最小间距。 |
| 8 · [麋鹿双移线](https://aiesp.github.io/web/platform/?workbench=pro&lang=zh-CN&demo=stackoma-moose) | 9 倍 | 在原有锥桶区变道、保持、回到原车道。检查避让横移、回位误差与锥桶间距。 |
| 9 · [山地发卡弯](https://aiesp.github.io/web/platform/?workbench=pro&lang=zh-CN&demo=stackoma-mountain) | 10 倍 | 从爬坡路段进入盘山发卡弯，观察进弯、弯心、出弯、累计回转角、爬升和驻坡。 |

**观察车辆**　设备、模型、场景共用同一块 3D 画布。上方可保存当前观察画面、切换全屏，下方可观察、自由飞行、调整视野角和缩放。设备与模型共用整机视角，打开「部件列表」可以选择部件。场地相机单独记住视角，路测默认跟随载具转向。关闭「随车转向」可保持观察方向。点「适应」可以重新取景。

**怎样读报告**　每一段都在原有场地独立定位、发车、测量和停车，两段之间的重新定位不计里程。隧道、S 弯和锥桶区采用较小车身，为轮胎留出通行余量。场地速度等于原尺寸速度乘以车身比例。两种里程分别累计。前车急刹与斑马线让行的计时点是制动触发，完整里程和仿真用时还包括停车阶段。中止或失败时先检查原因、四轮反馈、车身是否停稳以及仿真是否暂停，后续未执行的项目没有成绩。下方「场地测试」可选择最近 12 条记录，查看曲线或下载 CSV 和 JSON。离开前可点「下载报告」保存 JSON。

**在已有项目里操作**　进入「仿真 → 场景」。点「跑联测 · 9 项」运行整组，也可以在驾驶栏选择路线再点「跑单项」。从场地侧栏打开「地图与搜索」，按「道路联测」筛选，点「在场景中预览」只会移动相机。「选作单项」将路线带到驾驶栏，点「跑单项」才会重置起点并行驶。旧版项目若缺少坡道固件，可用新版示例新建项目，保留原固件和存储。

**请 AI 执行**　可以说「让 Stackoma 跑一圈，按顺序报告每段是否通过和停车证据」，或「只跑山地发卡弯，报爬升和最大横偏」。「让 Stackoma 在场地转一圈」也会运行九项联测。单说「转一圈」不会发车，指定车轮、部件或相机旋转也不会启动路测。

只想看环境时可以说「只预览山地发卡弯，先别发车」。「跑一次紧急制动」会启动前车急刹单项。「立即紧急制动」只请求停止当前引导测试。运行中可暂停、继续或停车。普通「启动」运行当前固件，不会自动执行路线。

**适用范围**　仿真器读取底盘位姿和交通目标状态，经串口和逻辑无线链路引导两块控制器。实际行驶来自固件、轮驱与物理仿真。这里只检查表中九项，不能据此推断视觉识别、真实射频、标准麋鹿测试认证或实车安全性。发卡弯对向会车等其他目录项目可另行配置和测量。

## 统一的 3D 视口

「设备」和「模型」使用同一个整机视角。切换时保留旋转、平移、缩放和视场角。用「观察」拖动空白处环绕，右键拖动平移，滚轮或 ± 缩放。「适应」找回目标。选中可编辑部件后可移动或旋转部件。「场景」复用观察、适应、缩放、自由飞行和 FOV 控件，并提供跟随载具、定位、全景等操作。场地与整机的视场角独立，旁观 FOV 不修改传感器参数。下载图标保存当前 3D 画面，固件屏幕截图仍由相机按钮单独提供。

## 平地练习 · 发卡弯

[打开平地发卡弯演示](https://aiesp.github.io/web/platform/?workbench=pro&lang=zh-CN&demo=stackoma-hairpin)。也可以在项目菜单里选「平地发卡弯」。页面会新建临时项目、装载两块主控的内置固件并自动发车。刷新会重新开始，不改动已保存项目。

在当前 Stackoma V6 项目中，点「仿真」→「场景」，在「平地练习」选「平地发卡弯」，点「跑单项」。点击后会切换到地面试验区并重置车辆位置，环境参数和传感器配置会保留。先看「发卡弯全程」，需要近看转向时点「跟随载具」。也可以用「停车」中止。

| 观察位置 | 如何看结果 |
| --- | --- |
| 绿色起点线到入口 | 直行 16 m，看车身能否保持方向。 |
| 进弯 → 弯心 → 出弯 | 半径 5.25 m，向右回转 180°。点成绩栏的「分段数据」，查看通过每个检查点后的首个实测时刻、场地速度和横向偏差。底盘中心距中心线最多 0.75 m。 |
| 出弯到方格终点线 | 直行 16 m 回正。110 秒内依次通过三个检查点并过线，过线后车头偏差不超过 12°。停车位置距终点不超过 1 m，四轮和车身都确认停稳、仿真暂停才通过。 |

全程约需 56 秒仿真时间。成绩栏按场地 10 倍比例计量，过线时间和里程不含制动段，停车位置在停稳后读取。「轨迹 CSV」包含到停车为止的场地坐标、速度、横向偏差（向右为正）、沿中心线的里程和朝向偏差。需要保存测试条件、两份固件摘要和检查点证据时，在「场地测试」里下载 JSON。

可以分几次让站内 AI 操作。

1. 「只预览平地发卡弯，先别发车。」只调整观察视角。
2. 「把起点设在平地发卡弯，保留雨夜湿路，先不要启动。」在已设置雨夜的地面场地中，检查起点和天气是否符合预期。
3. 「跑一次平地发卡弯，报告弯心速度、最大横向偏差和停车距终点的距离。」等车辆过线停稳，再核对实测卡片。
4. 「上次平地发卡弯的成绩是多少？」查看已有记录。刷新或切换项目前，请先导出需要保留的场地测试记录。

**测试范围**　仿真器读取底盘位姿，经 StackChan 串口和控制链路向 Core2 请求转向。固件沿用 140 mm/s 的速度设定，实际速度随车辆响应而变。合格只说明本次轨迹、朝向和停车满足条件，不能证明视觉识别、轮胎全程在线内、无碰撞或真实车辆的性能。盘山公路请选「山地发卡弯」。

## 平地练习 · 定圆

[观看 Stackoma V6 定圆练习](https://aiesp.github.io/web/platform/?workbench=3&lang=zh-CN&demo=stackoma-lap)，或在项目菜单选择「定圆练习」。页面会校验内置示例，装载 StackChan 和 Core2 的完整固件，自动驶过三个检查点并停车。无需上传 BIN、连接编译服务或配置 AI。请保持演示页面在前台。

演示用临时项目和独立的 Flash、TF 卡，不会读写上次保存的项目。刷新会重新发车。要保留源码、模型和配置，选择「另存为项目并打开」或下载项目 ZIP。要保留轨迹，先下载「轨迹 CSV」。分享演示链接会从起点重新发车，不含本次编辑和运行记录。

要测试当前项目，打开 Stackoma V6，点击顶部「仿真」→「场景」，在「平地练习」选「定圆」，点「跑单项」。尚未选场地时，入口就在三张场地卡片上方。已进入地面场地时，入口在画面下方。首次加载会准备材质、装载双主控固件并等待底盘稳定，随后自动发车。单圈约需 40 秒仿真时间，实际等待时间取决于浏览器和设备性能。

旧版示例缺少绕圈固件时，点「用新版示例新建项目」。如果已选好地面场地，点画面下方的「新建绕圈示例」。在打开的新项目中选择「定圆」再点「跑单项」。也可以从「项目」→「新建项目」选择 Stackoma V6。新版副本有独立 ID 和存储。原项目的固件、模型与存储保持独立。项目菜单中的「打开 Stackoma V6 示例」会优先读取旧记录。

| 观察项 | 如何判断 |
| --- | --- |
| 发车 | 两块主控的仿真固件就绪，逻辑链路连通。暂停定位到起点，再启动并等待车身稳定。已有地面场地的传感器、灯光和环境参数保留。 |
| 绕圈 | 载具按 10 倍比例显示，圆形中心线半径 5.5 m。逆时针通过三个检查点，径向偏差不超过 1.15 m，70 秒内跑足一圈并过线。 |
| 停车 | 头部固件收到四轮转速均不高于 1 RPM 的反馈，场地水平速度连续至少 0.2 秒不高于 0.06 m/s，最终距起点不超过 0.8 m。确认后自动暂停，保留终点位置。 |
| 视角 | 点「跟随载具」近看转向，再点「整圈视角」看完整路线。切换镜头不会改动载具位置和计时。 |
| 复盘 | 画面下方给出过线用时、单圈场地里程和停车误差。「轨迹 CSV」导出场地坐标、速度和径向偏差。「场地测试」按设备原尺寸记录到制动结束，保留两块主控的固件摘要。可点「再跑一圈」复测。 |

转向引导读取仿真底盘的实际位置和朝向，只下发目标转向角速度。StackChan 固件经逻辑链路控制 Core2，由底盘固件驱动转向舵机和四个轮电机。此项目验证固件、执行器和场地物理之间的联动。相机识别、视觉导航、真实无线电和实车标定需要另行测试。

在聊天框输入「让 StackChan 小车在地面场地跑一圈，回到起点停稳，告诉我实测结果」。AI 与按钮使用同一条指令。场景加载、底盘响应或链路异常时会显示原因。点「停车」或在发起绕圈的聊天里点「停止任务」，都会中止本次测试并核对停车反馈。如果已经暂停，仿真会短暂运行以完成制动，随后再次暂停。切换到其他场地、重启或更换项目会影响本次记录。

跑圈通过且四轮停稳后，聊天里的「仿真实测」卡片直接读取本次测试数据。过线用时和含制动用时分开显示。场地单圈和原尺寸单圈都只计算到过线。若同一任务还拍了整圈照片，可以在卡片里保存。模型的总结可能有误，以实测卡片为准。即使模型没有返回文字，实测结果也会保留，无需再次发车。也可只问「请读取上一圈的结果，不要开车」。

## 选择其他场地

首次在「仿真」打开「场景」时可以直接选择场地。带驱动轮的机构优先推荐地面直道，启用飞行仿真的主控优先推荐定点悬停。点击「浏览场地」仅选择环境，无需更换项目或主控。选择测试起点时按场景配置调整观察视角，不改变机载摄像头。手机上可用「场地测试」与「返回场景」切换。

以「路口与路权」为例，可以先看看两个路口，再决定从哪里出发。

1. 打开「仿真 → 场地」，选择「中国道路综合试验场」。这一步会更换项目场地。只想查询其他场地有哪些项目时，AI 可直接用 `playground_course` 指定 `playgroundId`。
2. 在左栏选择「信号灯路口」，再选「无信号路口」。旁观相机会随选择移动。「只查看区域」仍可重新对准目标。此时车和环境保持原样。点场景工具栏的「预览」或「起点」标记可回到场地设置。
3. 也可打开「地图与搜索」，用测试名、目标、地点或「无红绿灯 交叉口」等关键词查找。点地图编号筛选区域，点卡片高亮相应编号。箭头表示起点，圆点表示区域中心。编号有避让，连线指向实际位置。橙色外圈表示已设起点所在区。此窗口内浏览和取消均保留原视角，点「在场景中预览」才移动相机。
4. 核对将改变的参数，再点「设置起点与环境」。需要沿用当前天气时，在显示差异时勾选「保留当前环境与光源」，再点「仅设置起点」。先暂停运行并结束记录。支持场地物理的载具在收到新读数后显示位置。仅有场景的项目仍可查看环境。
5. 用「启动」运行固件。当前 Stackoma V6 示例可点「前进」，最多直行 10 秒。点「跟随载具」观察行驶，到「场地测试」核对底盘读数。需要停车时点「停车」，等四轮停稳的确认。定圆绕圈会单独选择定圆区，不能用来检验其他路口的通行能力。
6. 新的读数条在未记录时显示。小图蓝点表示载具，箭头为水平朝向，点击可让旁观相机对准它。场地坐标和距起点的水平直线距离按放大后的米显示，速度按设备原尺寸显示。点「查看水平速度曲线」可打开该刚体的信号，不改变正在编辑的主控。屏幕窄时展开「视角」可找回更多命令。
7. 想比较两次试验，可结束记录、确认停车，再「回到起点」。位置、速度及道路交通会复位，固件时钟、电量与环境保留。对比冷启动时需另行准备相同的初始状态。

展开「载具比例」调整整机在场地中的放大倍数。展开「相机与激光雷达」，点击「添加摄像头」或「添加激光雷达」。车载机位选择「随载具移动」、主控和跟随部件，再在模型表面点选安装点。保存后生效，选点时可点「取消选点」或按 Esc 返回。默认 Stackoma 的机械载具属于 Core2 的 `chassis`，StackChan 是另一块电子主控。

在「照片与视频」选择拍摄来源。照片标明实际来源与仿真时刻。拍照或预览视频后，可点「放大预览」查看同一张照片或同一路视频。点「收起预览」或按 Esc 返回小窗，视频会继续播放。点「关闭视频」或切换来源会关闭旧预览。已保存的相机也可并排预览，激光雷达可在自己的配置中扫描点云。

## 保存并复用试验条件

「环境与光照」中每类场地有三组条件。地面可试晴天干路、雨夜湿路、雾中降雪，空中可试晴天微风、雾中侧风、夜间无风，水域可试晴天清水、浑水急流、夜间缓流。点击后先核对差异，可以取消。组合只改列出的参数，并根据照度开关太阳光。原有其他光源可单独调整。

可导出当前环境和光源，或在同类场地预览后导入。条件 JSON 上限为 16 KiB，包含来源测试编号和光照参数，不携带项目名、光源名称、固件、机位、录屏或密钥。应用时保留当前测试、机位和比例。文件会替换光源列表，导入前请核对。运行、载入或记录中不能套用组合。复用条件后仍要检查固件、初始电量、交通阶段和输入时序。

## 记录和复测

「场地测试」按仿真时间记录载具位置、速度、倾角和可用的电压。地面行驶优先看水平位移或沿初始朝向的位移，空中和水下测试可选三维位移、路程或高度变化。位置按设备自身米制尺寸换算，结果另存载具放大比例。仅设置计时不会自动驾驶或停车。控制载具和记录测量相互独立。

测试前等待载具落稳，再「开始记录」。按需设置上下限和时长。运行到设定时长后的第一帧有效物理采样会结束计时。提前结束限时记录、切换测试条件或失去物理读数时要检查中断原因。没有阈值的记录只报告测量结果。暂停后可用「回到起点」重放，复位位置时保留固件时钟、电量和环境。需要比较冷启动时应另行重启，并确保两轮的初始条件一致。

工作台保留最近 12 次记录，长记录的导出轨迹会抽稀，指标计算使用抽稀前的采样。刷新前下载 CSV 或 JSON。参阅[示例测量和外部程序调用](engineering-workflows-20261212.md)。

## 场地设计

[从看场地到验证设计](playground-workflows-20261216.md) 记录了界面取舍、可复核的工作流和后续开发次序。

场地资产使用米制坐标，Y 轴向上、负 Z 向前。稳定对象 ID 关联可见网格、材质和碰撞代理。同一组坡道、门框或礁石可以搭配不同载具和固件。测试流程引用场地里的实体和传感器，验收时分别记录相机画面、几何接触与固件反馈。 [SDFormat 视觉与碰撞](https://sdformat.org/spec/1.12/collision/) · [CARLA 地图](https://carla.readthedocs.io/en/latest/core_map/) · [CARLA 传感器](https://carla.readthedocs.io/en/latest/ref_sensors/)

| 场地 | 实景素材 | 仿真 |
| --- | --- | --- |
| 中国道路综合试验场 | 米制连通路网、实拍路面、中文标志、山海地形、路侧树木与绿化带 | 81 段公路、4 条独立铁路、30 个区域和 99 项测试。覆盖平地发卡弯、定圆绕圈、鬼探头、麋鹿双移线、盘山发夹弯、穿山隧道、跨海斜拉桥、拱桥、桁架桥、公铁两用桥、双层铁路、限高限宽及独立绕行。 |
| 空中综合试飞场 | 残砖混凝土、锈蚀屋面、实扫管道、植被与岩壁 | 约 360 米尺度、19 个分区、76 项测试。包括 52 个实体开口、立体竞速、厂房窗洞、林间峡谷、桥下涵洞、玻璃镜面、网格线缆、移动障碍与着陆平台。StampFly 使用同一组旋转代理和仿真时间计算接触与测距。 |
| 水面与水下综合试验场 | 实扫礁石、海床与风化木材、港湾、水草和可编辑巡检灯 | 19 个分区、76 项测试，海床延伸至 −62 米。覆盖港湾窄航道、多船交互、桥墩渔网、浅礁、水草峡谷、真实沉船舱门、涵洞侧出口、管线巡检及深沟。支持刚体近似浮力、阻力和静水压采样。 |

素材按场地加载并在本地使用。每套素材目录有来源、授权和摘要。玻璃、烟雾、反光与水下衰减提供可见场景，测距仍按几何代理计算。 [Poly Haven CC0](https://polyhaven.com/license)

地面场采用右侧通行，城市车道宽 3.5 米，干道车道宽 3.75 米。黄白标线、停止线、人行横道和标志参数的来源记录在路网数据中。标线依据 GB 5768.3—2025，标志依据 GB 5768.2—2022，设施布置还参考 GB 14886—2016 和道路设计规范。三维道路与接触代理共享坡面和路面高度。测试检查道路连通、起点、最大纵坡及立体交叉净距。[标线标准](https://openstd.samr.gov.cn/bzgk/std/std_list?p.p1=0&p.p2=gb5768.3&p.p90=circulation_date&p.p91=desc) · [标志标准](https://openstd.samr.gov.cn/bzgk/std/newGbInfo?hcno=15B1FC09EE1AE92F1A9EC97BA3C9E451) · [信号灯设置规范](https://openstd.samr.gov.cn/bzgk/std/newGbInfo?hcno=5C614CCCC449A4D8A0372E44B659E971)

三类场地共有 250 项测试，分布在 67 个区域。启用新项目时默认恢复场地基线并应用相应环境条件，也可以选择沿用当前环境。支持场地定位的装配载具会移到起点，保留关节构型并清零运动状态。可随后继续调环境滑杆。低照预设同时关闭太阳，点光源和聚光灯仍可单独编辑。动态目标按客体仿真时间移动，同一份目标姿态用于画面、接触与几何测距，暂停时保留当前姿态。地面行人、会车与列车等目标可由接近区域的条件触发。目录同时列出控制程序、信号规则和感知故障等所需条件，结果保留为待运行测量。

公路和铁路分别保存路径及高程。公铁两用桥的公路和铁路分层，双层铁路桥的两层均为轨道；公路载具从相邻道路观察或下穿。麋鹿练习区提供实体双移线通道，野生动物横穿是独立项目。限高限宽门架具有实测开口和绕行道路；限重标志不等于已经实现桥梁承载或破坏仿真。测试参数参考 [JTG B01—2014](https://xxgk.mot.gov.cn/jigou/glj/202006/P020230628577830212881.pdf)、[ISO 3888-2:2025 的适用范围](https://www.iso.org/standard/86381.html)及 [NIST 空中](https://www.nist.gov/el/intelligent-systems-division-73500/standard-test-methods-response-robots/aerial-drone-tests/level)、[水域测试方法](https://www.nist.gov/el/intelligent-systems-division-73500/standard-test-methods-response-robots/aquatic-vehicle-tests)，不宣称现实道路、自动驾驶或避碰认证。

「载具放大比例」支持 1—30 倍，新选择地面场时默认 10 倍。设比例为 s，原生设备位置 p 在场景中显示为 s × p，道路碰撞体按 1/s 转回原生物理坐标，车载机位的局部偏移同步放大。静态场地和固定机位使用真实米制坐标。比例是几何映射，设备质量、重力和控制动力学沿用原生模型。已有项目缺少比例字段时按 1 倍读取。

## 环境和机位

「环境与光照」的滑杆旁会说明各参数影响的对象。松开滑杆即应用。风向按风吹向的方向标注，0° 沿场地负 Z 轴，90° 沿正 X 轴。地面场的雨强只调画面中的雨量，路面湿滑程度和降雪强度会影响道路接触摩擦。观察载具受力或运动前，先检查场地是否已接入载具物理。

天空光照控制场景和相机的环境亮度。太阳、点光源与聚光灯可按类型设置光强、颜色、朝向和位置。玻璃和水面反射跟随场景颜色与光源。水域静水压按淡水近似计算，调节水面基准压力会改变压力读数，浮力按浸没体积计算。

场景默认支持拖动环绕、右键或 Shift 拖动平移、滚轮缩放，工具栏的「+」「−」也可调整远近。触屏可单指旋转、双指缩放和平移。视角在重绘和窗口尺寸变化时保留。「自由飞行」支持拖动转头、WASD 移动、Q/E 升降、滚轮前后移动和 Esc 退出，退出后保留当前视角。用「相机与雷达」添加自定义机位，可以选择载具或部件，点选模型表面，再调姿态和视场角。场地固定相机也可从当前自由视角保存。载具机位跟随可用的仿真位姿。界面可并排查看至多三个相机视频。LiDAR 逐束返回对场地碰撞代理的最近距离、物体 ID 和世界坐标。

弯道的路面、标线、路缘和护栏共用连续线形，碰撞段按曲率细分。场景近裁剪保持 5 毫米，避免观察隧道远处时把近墙裁掉。全景中投影小于 8 像素的设备 CAD 以位置标记显示，接近后恢复完整模型；物理和传感器代理保留。水下默认机位靠近巡检主体，默认巡检灯可在光源面板关闭、移动或调节，不通过移除介质来提亮。

## 浏览器程序接口

网页与 AI 共用工作台命令。路线测试指令会等待结果，同一时刻只能有一个驾驶任务。另一个调用方可以查询进度或中止。读取结果时，只有 `passed === true` 表示通过。

```js
// 仅在确定要运行整组时发车。链接已经自动发车时，只查询进度。
const route = {scenarioId: 'road-series'};
const check = await aiespWorkbench.execute('playground_lap_status', route);
if (!check.canStart) throw new Error(check.block);
const lap = await aiespWorkbench.execute('playground_lap_run', route);
console.log(lap.stage, lap.passed, lap.reason, lap.wheelStopConfirmed, lap.simulationPaused);
console.log(lap.totalSimTimeS, lap.totalCourseDistanceM, lap.nativeTotalDistanceM);
for (const item of lap.results ?? [lap]) {
  console.log(item.scenarioId, item.stage, item.reason, item.gates, item.metrics);
  if (item.trialId == null) continue;
  const trial = await aiespWorkbench.execute('playground_trial_read', {id: item.trialId, limit: 20});
  console.log(trial.assessment, trial.context.controllers, trial.points);
}
```

- `road-series` 依次运行直道保持 `straight-lane`、前车急刹 `lead-braking`、斑马线让行 `pedestrian-crosswalk`、坡道起步 `grade-control`、高架桥面 `bridge-deck`、穿越隧道 `tunnel-entry`、连续 S 弯 `s-bend`、麋鹿双移线 `double-lane-change` 和山地发卡弯 `hairpin`。传其中任意一个 ID 可以只运行该项。整组使用 `currentScenarioId`、`currentResult` 跟踪当前项目，`results` 中逐项保存回执。每项的 `vehicleScale` 可能不同，请按项折算，或者直接读取整组的 `nativeTotalDistanceM`。
- `playground_lap_status` 查询当前或最近一次测试的阶段、进度和检查点数。传入 `{scenarioId: 'hairpin-turn'}` 查询平地发卡弯，传入 `{scenarioId: 'circle-lap'}` 查询定圆。省略参数返回当前或最近一次测试，若另一条路线正在运行，以返回的 `scenarioId` 为准。查询不会选择场地或发车。`canStart` 和 `block` 说明能否尝试发车。首次发车前，`currentCourse` 表示当前选中的场地，`plannedOnStart` 表示发车时将要使用的场地。示例已选中两份预编译固件，`firmware.requiresCompilation` 为 `false`。正式发车时仍要检查实际运行的固件与底盘回传。
- `playground_lap_stop` 传入 `{scope: 'lap'}` 只中止正在进行的路线测试。没有活动测试时返回 `requested: false`。可选参数 `runRequestId` 只允许中止指定请求，避免误停新一圈。
- `playground_view` 的 `mode: 'course'` 会回到当前测试区。`mode: 'chase'` 跟随车头朝向，`mode: 'follow'` 仅跟随位置。`observerFovDeg` 可调整旁观视角，范围 15° 到 110°，不改变传感器镜头。拍摄整个圆环直接调用 `playground_capture`，传入 `cameraId: 'course'`，无需先切视角。`overview` 拍摄整个试验场，`free` 拍摄当前旁观视角。
- `lapTimeS`、`lapDistanceM` 计至过线。单圈场地均速为 `lapDistanceM / lapTimeS`，单位为 m/s。停稳后的 `speedMps` 是末次采样的瞬时车速。`totalSimTimeS`、`totalCourseDistanceM` 包含停车采样。所有时间均为仿真秒，场地距离除以 `vehicleScale` 得设备原尺寸距离。屏幕上的任务耗时还包括加载、网络和模型生成。

打开 Pro 工作台后，可调用同页面的 `window.aiespWorkbench`。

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

以下示例适用于当前已经选择地面场地的工作台。它只调整旁观视角，返回的 `previewId` 表示正在查看的项目，`active.scenarioId` 才是已应用的起点。

```js
const tool = (name, args = {}) => aiespWorkbench.execute(name, args);
const matches = await tool('playground_course', {query: '无信号路口', zoneId: 'local-junction'});
if (matches.total === 1) {
  await tool('playground_view', {scenarioId: matches.scenarios[0].id});
  const {active, presentation, measurement} = await tool('playground_status');
  console.log(presentation.selection, active.scenarioId, measurement.ready, measurement.readings);
}
```

获准更改起点后使用 `playground_configure`，传入 `id: 'ground'`、所需的 `scenarioId`，同场地沿用条件可带 `keepConditions: true`。也可从 `playground_presets` 的 `conditionSets` 中选一项，例如 `conditionSet: 'rain'`。组合、保留条件和显式天气或光源参数互斥。收到配置回执时新位姿可能尚未到达，请等 `measurement.ready`，再核对主控、刚体和读数。已应用起点可用 `playground_view` 加 `mode: 'course'` 找回，`mode: 'vehicle'` 对准实际载具。

Web AI 可以读取 `playground_status`，调用 `playground_configure` 编辑场地、比例、测试项目、光源与机位，调用 `playground_course` 查询三类场地的区域和测试项目，调用 `playground_view` 定位区域或用 `eyeM`、`targetM` 自由设机位，调用 `playground_capture` 拍照，调用 `playground_lidar_scan` 读点云采样。查询可带 `playgroundId`，不必先切换场地。AI 状态结果默认只列 6 个运动目标并给出总数，可用 `targetId` 读取指定目标，完整列表保留在浏览器程序 API。单独传入 `{scope:'selection'}` 可快速核对旁观视角、起点、环境参数和载具读数。若要查看机位、灯光、运动目标或指定位置的环境，省略 `scope`。带筛选的查询命中后，仅将当页用到的区域与分组一并传给模型。完整目录可通过不带筛选的查询获取。照片交给当前配置的视觉模型，连续视频由浏览器程序获取。

几何 LiDAR 不模拟玻璃穿透、多径或真实水下声呐。动态轨迹不代替自主避障控制。静水压采样不验证耐压结构；物体真值 ID 不代表视觉识别结果。StampFly 原生 ToF 使用设备原生米，回执给出 `worldDistanceScale`，乘载具倍率后才是场地世界距离；Web LiDAR 直接返回世界米。
