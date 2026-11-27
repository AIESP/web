# ATOMIC 底座的对接弧线与壳体接缝

PortABC A130、RS485 A131、RS232 A136、TFCard A135、CANBus A103 共用的旧生成规则，把圆角顶盖放在三块矩形侧墙上。侧墙超出顶盖的圆角投影，交接处会出现尖角、叠面和不连贯的轮廓。顶面贴纸和 PCB 照片又各有一块完整矩形底面，透明遮罩没能消除其下方的白色角点或绿色封孔。

修正后的上壳是带真实内腔的单一闭合实体，保留原 `hood-top` 标识，原三块侧墙并入这一刚体。正视照片及官方链接的通用尺寸图能看到，靠 Atom 的边缘应当有向内凹的让位弧线；它是对接外观的一部分，不能填平，也不能以外凸圆角代替。生成规则现在从完整外轮廓中扣除圆角 Atom 包络，保留两侧弧形肩口。包络宽度、圆角和隐藏壁厚仍是照片估算，不构成制造或插合公差验收。

贴纸承载面使用与原图遮罩相符的圆角。PCB 照片承载面从厂家通用模板的实际顶面三角形裁出，保留真实通孔；模板的原始 STEP、变换和接口资料均不改。模板不等于该 SKU 的真实板级 CAD，UNKNOWN 标识继续保留。PortABC 原有 61 个照片测量通风孔继续存在。

独立检查覆盖上壳网格闭合、绕序、凹形肩口与 Atom 开放区、通孔、纸边、原有通风孔和展开复位。五款的正反斜侧视、金色、透明紫色、展开视图及主工作台已检查。另四款 ATOMIC（Battery、Voice、LoRaWAN DTU、NB-IoT DTU）使用不同模型来源，本次未发现同一组矩形墙拼接问题，资产保持原样。

可离线重建；本次依赖版本、全部最终 hash、逐文件重建比较和旧资产的本机重建差异均记录在[验证记录](evidence/atomic-shell-repair-20261127/verification.json)。原资产保留在记录所引用的提交中，不用新资产覆盖历史结论。

```sh
python tools/build-atomic-accessory-models.py m5stack-atomic-rs485-a131 --output /tmp/atomic-rebuild
node --test tools/platform-atomic-shell-test.mjs
node tools/verify-accessory-batch3.mjs
```

有意修改 plan 后，可加 `--allow-changes` 生成独立审阅目录；默认模式仍要求重建结果与保留模型一致。生成器不直接更新线上资产。

[同相机修正对比](evidence/atomic-shell-repair-20261127/rs485-comparison.png)；[五款检查图](evidence/atomic-shell-repair-20261127/five-model-review.png)。独立实物照片只作轮廓和特征依据，未据此声称完成精确 1:1 还原。

来源：[M5Stack A131 产品页](https://docs.m5stack.com/en/atom/Atomic_RS485_Base)，该页链接的 [A092 通用尺寸图](https://m5stack-doc.oss-cn-shenzhen.aliyuncs.com/931/A092-atom-pwm.pdf)，以及各型号保留的原厂照片和来源校验。
