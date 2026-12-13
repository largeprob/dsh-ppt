# geom · 轮廓

> 源文件 `geom.model.json`（结构定义）。本文是它的人读版；改字段请改同名 JSON。

块的轮廓，决定填充和描边的边界（也是 clip="geom" 时内容的裁剪形状）。只有两种真身：preset（DrawingML 预设形状，写 prst + adj，回写 PPTX 时需要它）和 paths（任意路径，本地坐标，相对块的 frame）。线不是类型：它是「paths 里 closed=false 的一条开放路径」。矩形/圆/星是 closed=true。frame 之外没有别的几何概念，旋转后的可见外框是算出来的，不落盘。

## 变体 1 · preset

DrawingML 预设形状。渲染时编译成路径；回写时原样还原成 <a:prstGeom>，因此 prst 必须保留，不能降级成路径。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `kind` | `preset` | ✓ | 固定 `preset` |
| `prst` | string | ✓ | 预设名，与 DrawingML 一致：rect / roundRect / ellipse / triangle / star5 / rightArrow / line … |
| `adj` | number[] |  | 调整值（DrawingML 千分之一百分点）。roundRect 的圆角半径由它算出，不再单独落 radius 字段。 |

## 变体 2 · paths

任意路径集合。多条路径用于复合形状（如环形 = 外圈 + 内圈，按 even-odd 挖空）。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `kind` | `paths` | ✓ | 固定 `paths` |
| `paths` | [`path`](#path)[] | ✓ |  |

### `preset`

DrawingML 预设形状。渲染时编译成路径；回写时原样还原成 <a:prstGeom>，因此 prst 必须保留，不能降级成路径。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `kind` | `preset` | ✓ | 固定 `preset` |
| `prst` | string | ✓ | 预设名，与 DrawingML 一致：rect / roundRect / ellipse / triangle / star5 / rightArrow / line … |
| `adj` | number[] |  | 调整值（DrawingML 千分之一百分点）。roundRect 的圆角半径由它算出，不再单独落 radius 字段。 |

### `paths`

任意路径集合。多条路径用于复合形状（如环形 = 外圈 + 内圈，按 even-odd 挖空）。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `kind` | `paths` | ✓ | 固定 `paths` |
| `paths` | [`path`](#path)[] | ✓ |  |

### `path`

一条 SVG 路径，坐标是块的本地坐标（0..frame.w, 0..frame.h）。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `d` | string | ✓ | SVG path 数据。支持 M/L/C/Q/A/Z 绝对命令。 |
| `closed` | boolean | ✓ | 是否闭合。false = 开放路径（线、连接线、弧形），只画描边、不参与填充。 |

### `rect`

百分比矩形，用于图片裁切（对应 a:srcRect）和拉伸填充（对应 a:fillRect）。数值是相对源图的百分比，可以是负数（DrawingML 允许负 inset 外扩）。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `l` | number | ✓ | 左裁切百分比。 |
| `t` | number | ✓ | 上裁切百分比。 |
| `r` | number | ✓ | 右裁切百分比。 |
| `b` | number | ✓ | 下裁切百分比。 |

