# Chain DualKey C147 外观修正

旧模型把红色键帽和透明上盖简化成实心圆角块，缺少照片可见的四处开孔、侧壁收窄和标识。整机轮廓接近并不能证明这些细节正确；原来的轮廓统计仍保留在 `evidence/chain-dualkey/model-verification.json`，不沿用为此次细节验收结论。

本次按[官方 C147 产品页](https://docs.m5stack.com/en/chain/Chain_DualKey)、尺寸图及固定 hash 的正反面照片重建键帽侧壁、独立透明外沿和开孔。M5 印字、模式贴纸和背贴取自原图；三张原图、裁切、透明遮罩与输出 hash 均保留在资产目录。几何开孔不会被照片中的金属、阴影或印刷假孔覆盖。透明上盖和红色键帽不随外壳配色变化。

照片派生的按键印字继承原按键的输入标识，避免贴上印字后成为阻挡点击的无响应面。新增零件和纸贴随原检查分组展开、复位；内部主板仍为明确标注的 UNKNOWN 占位层。

可离线重建，使用仓库自带 Three.js 和 Python/Pillow（本次为 Pillow 13.0.0）：

```sh
PYTHON=python3 node tools/rebuild-chain-dualkey-model.mjs /tmp/c147-rebuild
node --test tools/platform-chain-dualkey-model-test.mjs tools/platform-camera-face-test.mjs tools/platform-manufacturer-model-test.mjs
```

最终资产、重建逐文件比较、四个官方视角、完整查看器外形和浏览器检查见 `evidence/chain-dualkey/model-review-20261127.json`；并排图见同目录的 `model-comparison-20261127.png`。四处键帽开孔由独立射线检查，另检查印字点击、锥度、贴纸朝向及展开复位。

模型仍属照片推算，透明光学、隐藏结构、键程、紧固件和制造公差未验收。接口位置和插合深度未升级为已核实锚点；本次未增加 C147 的 Chain UART 传输，也不新增固件兼容结论。
