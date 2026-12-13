# paint · 色料

> 源文件 `paint.model.json`（结构定义）。本文是它的人读版；改字段请改同名 JSON。

填充、描边、文字颜色、页背景共用同一个色料类型。全格式只有一条简写规则：字符串 "#RRGGBB" 表示不透明纯色，等价于 {"kind":"solid","color":"#RRGGBB"}。不再有独立的 color / alpha 字段——透明度属于色料自己。

## 变体 1 · 不透明纯色简写，等价于 solid

不透明纯色简写，等价于 solid。

## 变体 2 · paintObject

完整色料对象。

### 变体 1 · solid

纯色填充（对应 a:solidFill）。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `kind` | `solid` | ✓ | 固定 `solid` |
| `color` | [`color`](#color) | ✓ | #RRGGBB；主题色在解析阶段已解析成具体值。 |
| `alpha` | [`alpha`](#alpha) |  | 不透明度 0–1，缺省 1。 |

### 变体 2 · gradient

渐变填充（对应 a:gradFill）。stops 至少两个才有视觉意义，但一个也合法（等于纯色）。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `kind` | `gradient` | ✓ | 固定 `gradient` |
| `stops` | [`stop`](#stop)[] | ✓ |  |
| `type` | `linear` \| `radial` |  | 线性或径向。缺省 linear。 |
| `angle` | number |  | 线性渐变角度（度，顺时针，0 = 从左到右）。径向时忽略。 |

### 变体 3 · picture

图片填充（对应 a:blipFill）：图片是这个形状的「花纹」，不是独立图片对象。回写时生成 <sp> + blipFill，而不是 <pic>。与 content 里的 image 图层互斥。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `kind` | `picture` | ✓ | 固定 `picture` |
| `src` | string | ✓ | 媒体目录内的文件名。 |
| `crop` | [`geom#rect`](geom.model.md#rect) |  | 源图裁切（对应 a:srcRect）。 |
| `rect` | [`geom#rect`](geom.model.md#rect) |  | 拉伸填充区（对应 a:stretch/a:fillRect）。负数表示外扩。 |
| `tile` | boolean |  | true = 平铺（a:tile），false/缺省 = 拉伸。 |

### 变体 4 · pattern

图案填充（对应 a:pattFill）。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `kind` | `pattern` | ✓ | 固定 `pattern` |
| `prst` | string \| null |  | DrawingML 图案名（pct5 / horz / dashDnDiag …）。 |

### 变体 5 · none

显式无填充（对应 a:noFill）。与「不写 fill」的区别只是表达习惯，渲染等价。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `kind` | `none` | ✓ | 固定 `none` |

### `paintObject`

完整色料对象。

#### 变体 1 · solid

纯色填充（对应 a:solidFill）。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `kind` | `solid` | ✓ | 固定 `solid` |
| `color` | [`color`](#color) | ✓ | #RRGGBB；主题色在解析阶段已解析成具体值。 |
| `alpha` | [`alpha`](#alpha) |  | 不透明度 0–1，缺省 1。 |

#### 变体 2 · gradient

渐变填充（对应 a:gradFill）。stops 至少两个才有视觉意义，但一个也合法（等于纯色）。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `kind` | `gradient` | ✓ | 固定 `gradient` |
| `stops` | [`stop`](#stop)[] | ✓ |  |
| `type` | `linear` \| `radial` |  | 线性或径向。缺省 linear。 |
| `angle` | number |  | 线性渐变角度（度，顺时针，0 = 从左到右）。径向时忽略。 |

#### 变体 3 · picture

图片填充（对应 a:blipFill）：图片是这个形状的「花纹」，不是独立图片对象。回写时生成 <sp> + blipFill，而不是 <pic>。与 content 里的 image 图层互斥。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `kind` | `picture` | ✓ | 固定 `picture` |
| `src` | string | ✓ | 媒体目录内的文件名。 |
| `crop` | [`geom#rect`](geom.model.md#rect) |  | 源图裁切（对应 a:srcRect）。 |
| `rect` | [`geom#rect`](geom.model.md#rect) |  | 拉伸填充区（对应 a:stretch/a:fillRect）。负数表示外扩。 |
| `tile` | boolean |  | true = 平铺（a:tile），false/缺省 = 拉伸。 |

#### 变体 4 · pattern

图案填充（对应 a:pattFill）。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `kind` | `pattern` | ✓ | 固定 `pattern` |
| `prst` | string \| null |  | DrawingML 图案名（pct5 / horz / dashDnDiag …）。 |

#### 变体 5 · none

显式无填充（对应 a:noFill）。与「不写 fill」的区别只是表达习惯，渲染等价。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `kind` | `none` | ✓ | 固定 `none` |

### `solid`

纯色填充（对应 a:solidFill）。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `kind` | `solid` | ✓ | 固定 `solid` |
| `color` | [`color`](#color) | ✓ | #RRGGBB；主题色在解析阶段已解析成具体值。 |
| `alpha` | [`alpha`](#alpha) |  | 不透明度 0–1，缺省 1。 |

### `gradient`

渐变填充（对应 a:gradFill）。stops 至少两个才有视觉意义，但一个也合法（等于纯色）。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `kind` | `gradient` | ✓ | 固定 `gradient` |
| `stops` | [`stop`](#stop)[] | ✓ |  |
| `type` | `linear` \| `radial` |  | 线性或径向。缺省 linear。 |
| `angle` | number |  | 线性渐变角度（度，顺时针，0 = 从左到右）。径向时忽略。 |

### `stop`

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `pos` | number | ✓ | 色标位置百分比 0–100。 |
| `color` | [`color`](#color) | ✓ | #RRGGBB；主题色在解析阶段已解析成具体值。 |
| `alpha` | [`alpha`](#alpha) |  | 不透明度 0–1，缺省 1。 |

### `picture`

图片填充（对应 a:blipFill）：图片是这个形状的「花纹」，不是独立图片对象。回写时生成 <sp> + blipFill，而不是 <pic>。与 content 里的 image 图层互斥。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `kind` | `picture` | ✓ | 固定 `picture` |
| `src` | string | ✓ | 媒体目录内的文件名。 |
| `crop` | [`geom#rect`](geom.model.md#rect) |  | 源图裁切（对应 a:srcRect）。 |
| `rect` | [`geom#rect`](geom.model.md#rect) |  | 拉伸填充区（对应 a:stretch/a:fillRect）。负数表示外扩。 |
| `tile` | boolean |  | true = 平铺（a:tile），false/缺省 = 拉伸。 |

### `pattern`

图案填充（对应 a:pattFill）。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `kind` | `pattern` | ✓ | 固定 `pattern` |
| `prst` | string \| null |  | DrawingML 图案名（pct5 / horz / dashDnDiag …）。 |

### `none`

显式无填充（对应 a:noFill）。与「不写 fill」的区别只是表达习惯，渲染等价。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `kind` | `none` | ✓ | 固定 `none` |

### `color`

#RRGGBB；主题色在解析阶段已解析成具体值。

### `alpha`

不透明度 0–1，缺省 1。

