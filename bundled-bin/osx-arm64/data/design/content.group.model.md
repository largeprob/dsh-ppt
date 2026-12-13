# content.group · 组合图层

> 源文件 `content.group.model.json`（结构定义）。本文是它的人读版；改字段请改同名 JSON。

组合是「里面装块」的块：几何、外观、变换仍然走外层的 block，内容是一组子块。子块坐标相对 childSpace（对应 grpSpPr 的 chOff/chExt），渲染时映射到外层的 frame，所以拖动整体只要改外层 frame，不用改子块。这样组合是真结构（可选中、可成组解组、可嵌套），不需要旧格式的 groupPath/depth/scale 这些拍平字段。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `type` | `group` | ✓ | 固定 `group` |
| `childSpace` | object | ✓ | 子块坐标系的大小（对应 a:xfrm 的 chExt）。缺省等价于外层 frame 尺寸（1:1）。 |
| `children` | [`block`](block.model.md)[] | ✓ | 子块；顺序 = 组内绘制顺序。子块 id 仍需在整页唯一。 |

### `childSpace`

子块坐标系的大小（对应 a:xfrm 的 chExt）。缺省等价于外层 frame 尺寸（1:1）。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `w` | number | ✓ | 子坐标系宽（px）。 |
| `h` | number | ✓ | 子坐标系高（px）。 |

