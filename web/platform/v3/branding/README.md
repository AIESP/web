# AIESP 03 标志

采用第一版六方案中的「03 · 脉冲」。完整原图保存在原有 ImageGen 输出 `output/imagegen/aiesp-3.0/logo-exploration-v1/03-signal-pulse.png`，SHA-256：

`69fcb1e637932cb21aba59d381c024137754a42879f1d75c87e54d56685a546f`

Header 仅加载 `pulse-03-mark-source.png`（446×340），这是原图上方主标志 `x=112, y=232, width=446, height=340` 裁区的无损本地 PNG。页面不加载完整设计图板。保留原栅格轮廓和长宽比，通过白底覆盖率生成透明蒙版；框线在浅底为黑色、深底为白色，波形保持绿色。明暗共用同一蒙版，没有重新绘制或近似 SVG 路径。

裁区 PNG 为 187,348 字节，SHA-256：`e6d13973592201e4377d0d1aff583c8f8109d6bb5e71ab50c83aec670f1b706b`。浏览器解码后的 RGBA 与完整原图相同裁区逐像素一致。

`usePulseBrand(header)` 根据 Header 实际背景选色，并同步字标与该区域必要文字的对比度。系统深色偏好仅触发重新检查，不会把浅色 Header 的标志切成白色，也不启用整站暗色主题。
