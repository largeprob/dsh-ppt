# deck · 画布与页

> 源文件 `deck.model.json`（结构定义）。本文是它的人读版；改字段请改同名 JSON。

一份 deck = 画布 + 页数组。页内 blocks 的数组顺序就是绘制顺序（后者覆盖前者），所以没有 z 字段；页序 = pages 数组顺序，所以没有 index 字段。块、图层、几何、色料、效果引用分别在 block.model.json、content.*.model.json、geom.model.json、paint.model.json、effect-use.model.json。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `format` | `pptx-deck/2` | ✓ | 格式标识与版本。读取方遇到不认识的 format 必须拒绝，而不是猜。 |
| `canvas` | [`canvas`](#canvas) | ✓ | 画布：全格式唯一的坐标系（px，原点左上，y 向下）。块可以越出画布。 |
| `pages` | [`page`](#page)[] | ✓ | 页数组；顺序 = 页序，从第 1 页开始。 |

### `canvas`

画布：全格式唯一的坐标系（px，原点左上，y 向下）。块可以越出画布。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `w` | number | ✓ | 画布宽（px）。 |
| `h` | number | ✓ | 画布高（px）。 |

### `page`

一页 = 静态内容（blocks）+ 可选动画轨道（timeline）+ 可选转场（transition）。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `name` | string |  | 页名（编辑器显示用，不参与渲染）。可由导入器按最大字号文字推导，也可手写。 |
| `bg` | [`paint`](paint.model.md) |  | 页背景。不写 = 透明（由渲染外壳决定）。 |
| `transition` | [`effect-use#transition`](effect-use.model.md#transition) |  | 页切换效果。 |
| `timeline` | [`effect-use#timelineEntry`](effect-use.model.md#timelineentry)[] |  | 进入动画轨道：数组顺序 = 播放顺序，项内 target 指向本页块 id。没有轨道 = 全部直接显示。 |
| `blocks` | [`block`](block.model.md)[] | ✓ | 块数组；顺序 = 绘制顺序。 |

