# 显式 XZ 曲面印刷投影

制造商资产的 `part.texture` 可显式选择 `projection: "xz"`，把真实印刷区域映射到原生曲面三角形。原始 CAD 顶点、法向、零件变换和几何二进制不变；只建立使用相同三角形的透明遮罩伴随面。该功能不涉及客体输入、外设协议或 WASM。

| 字段 | XZ 语义 |
| --- | --- |
| `projection` | 必须显式为 `xz`；现有 `xy` 路径及参数语义保持不变。 |
| `mode` | 必须为 `decal`，保留完整原生材质/几何。 |
| `boundsMm` | `[xmin,zmin,xmax,zmax]`，映射 U=X、V=Z。 |
| `side` | `front` 外法向 −Y、U 不反转；`back` 外法向 +Y、U 反转。 |
| `normalRangeMm` | 必需的有限闭区间 `[ymin,ymax]`；三角形三个顶点都须在范围内，避免误选内侧平行表面。 |
| `minNormal` | 法向余弦阈值，默认 0.85，范围 0–1；几何法向与平均顶点法向都须符合所选方向。 |
| `minZMm` / `maxZMm` / `zPlanesMm` | 继续表示世界 Z 坐标过滤，不重解释为 Y；按整片三角形选择，不生成裁切顶点。 |

XZ 不接受旧的 `minNormalZ` 字段；未知平面、方向、模式、非有限范围与无效阈值拒绝加载。仅新 XZ 路径跳过面积退化、零平均法向或法向/绕序不一致的三角形。没有符合条件的三角形时不创建空伴随网格，原生零件仍可显示。原有二进制非有限值和空零件边界检查保持生效。

透明区域应使用实际纸边/印刷的 alpha 遮罩。该选择器不为源 CAD 开孔生成填充面；照片明确证明的跨槽纸桥仍应单独建纸面。原色、金色、紫透和展开检视须分别确认印刷不被壳体材质染色，且随承载件刚性移动。CPU 审图若需模拟 WebGL polygonOffset，应在单独代理中披露，不修改产品资产。

验证使用真实 Three.js 圆柱曲面三角形、独立射线交点及 UV 公式，覆盖正反面、Y/Z 过滤、零面积/零法向/绕序错误和非法参数。冻结的旧 XY 三角形及 UV 数值保持相同，并继续运行现有照片面、贴纸与展开测试。

```sh
node --test tools/platform-model-projection-test.mjs tools/platform-photo-surface-test.mjs tools/platform-model-inspection-test.mjs tools/platform-sticker-test.mjs
```
