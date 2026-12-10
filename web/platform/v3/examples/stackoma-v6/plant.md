# Stackoma V6 机电仿真

样例使用同一个 Rapier 物理世界求解四个轮端、四组平行髋连杆、四个踝关节和左右各三轴手臂。Core2 v1.1 的 Servo2 CH0–13 提供姿态指令。四个 Roller485 Lite 接受客体从左右 UART 发出的速度指令，轮角、速度和估算电流用于各自的协议读回。三线舵机的姿态通过仿真快照查看，电子拓扑保留原装的 PWM 连接。[装配与固件资料](https://stackchan-v6-assembly.zhuzhe1983.chatgpt.site/)

## 几何和负载

构型取完整离线装配包 `c918a4c549b2f200a196efc9c79b18bfa6383d126dfc16ab4431f4c793a61640`。CAD 点 `[X,Y,Z]` 以毫米表示，变换为 `[X/1000,Z/1000+0.03411,-Y/1000]`；车头朝 −Z。四个胎心在 XZ 平面的坐标为 ±0.101477 m，轮半径 0.05461 m、宽度 0.05334 m。四组髋连杆长度 0.058 m，中位为 35°。载荷采用双包方案账本的 5.87 kg。机身惯量、关节损耗及碰撞接触采用估计，中心车架代理预留轮胎让位空间。[当前离线装配包](https://stackchan-v6-assembly.zhuzhe1983.chatgpt.site/v6-hood/download.html)

`createStackomaV6ModelMounts()` 提供 27 个可编辑的 CAD 节点挂载。轮端和踝轴在各自的刚体局部施加前行姿态的旋转。主控和上部小机器人模型随车架节点移动。跨越台阶、线束碰撞、轮胎形变和实物姿态阈值可用独立标定补充。

## 供电和执行器

两只 BL1820B 各为 18 V、2.0 Ah，独立阻断反向电流。仿真求解负载下共同母线电压和各包流出的电流。12 V 主轨下挂四个轮端分支、左右各一条 6 V 舵机稳压、9 V 与下级逻辑电源。开路曲线、内阻、效率和保护阈值作为参数保存在样例中。仿真允许关闭各电池输入或供电轨以核对隔离效果。故障测试时客体可继续使用虚拟逻辑电源输出诊断。[电池规格](https://makitatools.com/products/details/BL1820B/) · [12 V 稳压器](https://www.pololu.com/product/2885) · [Servo2](https://docs.m5stack.com/en/module/Module13.2_Servo2)

髋、踝、手臂使用力矩上限约束的关节控制器，并在快照标出估算扭矩和供电电流。轮驱样例沿用固件的 200 mA 限值。轮轴约束施加有限的被动摩擦，编码器从物理轮角的过去 100 毫秒变化量计算轴速。瞬时角速度仍可在物理快照查看。速度与电压范围来自器件规格，控制器增益及机械损耗为低速台架参数，需在实物校准后用于性能预测。[Roller485 Lite](https://docs.m5stack.com/en/unit/Unit_Roller485-Lite) · [LDX-227](https://www.hiwonder.com/products/ldx-227) · [A076-B](https://docs.m5stack.com/en/accessory/Servo_Kit_180)

运行 `node --test tools/platform-stackoma-v6-plant-test.mjs` 检查低流限前行与停车、关节挂载、独立轨断电和两包隔离。测试夹具输入与真实客体输出分别记录。
