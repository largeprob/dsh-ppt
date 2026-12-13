# content.image · 图片图层

> 源文件 `content.image.model.json`（结构定义）。本文是它的人读版；改字段请改同名 JSON。

图片作为「内容」：可以整体替换、裁切、重新定位，回写时生成 <pic>。与 fill={kind:"picture"} 的区别是后者表示「形状的填充是一张图」，回写时生成 <sp>+blipFill；同一块不允许两者同时出现（由校验器检查）。裁切与拉伸用百分比矩形，与 DrawingML 的 a:srcRect/a:fillRect 一一对应。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `type` | `image` | ✓ | 固定 `image` |
| `src` | string | ✓ | 媒体目录内的文件名（不含路径）。 |
| `srcW` | number |  | 源图原始宽（px）。只读快照，用于裁切与 fit 计算。 |
| `srcH` | number |  | 源图原始高（px）。 |
| `crop` | [`geom#rect`](geom.model.md#rect) |  | 源图裁切（a:srcRect）。不写 = 不裁。 |
| `rect` | [`geom#rect`](geom.model.md#rect) |  | 图片在框内的拉伸区（a:stretch/a:fillRect）。不写 = 铺满 frame。 |
| `alt` | string |  | 替代文本（无障碍）。 |

