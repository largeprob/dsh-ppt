# block · 块

> 源文件 `block.model.json`（结构定义）。本文是它的人读版；改字段请改同名 JSON。

块 = 页面上一块局部坐标区域（frame）+ 轮廓（geom）+ 外观（fill/stroke/alpha/effects）+ 一层层内容（content）。块没有 kind：类型由内容图层的 type 决定，没有任何内容图层就是纯形状/线。绘制顺序固定：geom 的填充与描边 → 视觉图层（image/video）→ 文字图层；clip="geom" 时视觉图层被轮廓裁剪。组合也是一个块（content 里放一个 group 图层），子块坐标相对 group 的 childSpace。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `id` | string | ✓ | 页内唯一 id（动画轨道、语义图、编辑器选中都引用它）。组合内子块建议用点分路径，如 g1.1。 |
| `name` | string |  | 块名（编辑器显示用；导入时取 PPTX 的 cNvPr@name，回写时原样写回）。 |
| `frame` | [`frame`](#frame) | ✓ | 块的局部外框，对应 a:xfrm 的 off/ext。x/y/w/h 是「未旋转」的框；rot 绕框中心顺时针旋转；旋转后的可见外框（AABB）由选择框/命中测试现算，不进数据。这取代了旧格式的 x/y/w/h(AABB) + rawW/rawH + scale 三件套。 |
| `geom` | [`geom`](geom.model.md) |  | 轮廓。不写 = 矩形（等价于 {"kind":"preset","prst":"rect"}）。 |
| `fill` | [`paint`](paint.model.md) |  | 填充。不写 = 无填充。图片可以是「形状的填充」（这里）或「内容」（content 里的 image 图层），二者互斥。 |
| `stroke` | [`stroke`](#stroke) |  | 描边，对应 a:ln。线 = 几何是开放路径 + 有描边 + 无填充；虚线、箭头、端点样式全部是这里的属性，不需要单独的线类型。 |
| `alpha` | number |  | 整块不透明度（叠加在填充/描边/内容之上，相当于 CSS opacity）。缺省 1。 |
| `effects` | [`effect-use#effectUse`](effect-use.model.md#effectuse)[] |  | 观感效果（阴影/发光/渐变叠加），按数组顺序应用；效果本体见 visual.effects.json。 |
| `clip` | `none` \| `geom` |  | 内容是否按 geom 轮廓裁剪。none（缺省）= 内容按 frame 矩形排布，不裁剪；geom = 裁成轮廓形状（例如星形里放文字或照片）。填充与描边永远按 geom 走，不受此字段影响。 |
| `content` | [`layer`](#layer)[] |  | 内容图层，数组顺序 = 绘制顺序。没有这一层就是纯几何块（矩形/圆/星/线/边框都是这样）。未知的 type 必须被忽略并告警，不得报错——这样以后加 table/chart 不用改版本号。 |
| `fidelity` | [`fidelity`](#fidelity) |  | 来源快照：只有导入器写，编辑器只读，手写/AI 不写。它不描述「长什么样」，只记录「来自哪种 OOXML 元素」，供回写 PPTX 时决定生成 <sp>/<pic>/<cxnSp>/<graphicFrame>/<grpSp>。旧格式的 depth/groupPath/scale/rawW/rawH/empty 由组合树与 frame 取代，已全部删除。 |

### `frame`

块的局部外框，对应 a:xfrm 的 off/ext。x/y/w/h 是「未旋转」的框；rot 绕框中心顺时针旋转；旋转后的可见外框（AABB）由选择框/命中测试现算，不进数据。这取代了旧格式的 x/y/w/h(AABB) + rawW/rawH + scale 三件套。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `x` | number | ✓ | 左上角 x（px，画布坐标，可负）。 |
| `y` | number | ✓ | 左上角 y（px，画布坐标，可负）。 |
| `w` | number | ✓ | 宽（px，未旋转）。线可以是 0。 |
| `h` | number | ✓ | 高（px，未旋转）。横线通常是 0。 |
| `rot` | number |  | 旋转角（度，顺时针）。缺省 0。 |
| `flipH` | boolean |  | 水平翻转。缺省 false。 |
| `flipV` | boolean |  | 垂直翻转。缺省 false。 |

### `stroke`

描边，对应 a:ln。线 = 几何是开放路径 + 有描边 + 无填充；虚线、箭头、端点样式全部是这里的属性，不需要单独的线类型。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `paint` | [`paint`](paint.model.md) | ✓ | 描边颜色/渐变。 |
| `w` | number | ✓ | 线宽（px）。 |
| `dash` | [`dash`](#dash) |  | 虚线样式：预设名（对应 a:prstDash@val）或自定义 dash 数组（单位 = 线宽的倍数，对应 a:custDash）。 |
| `cap` | `flat` \| `round` \| `square` |  | 线帽，对应 a:ln@cap。**导出到 OOXML 时要换名**：`flat`→`flat`、`round`→`rnd`、`square`→`sq`（DrawingML 的 ST_LineCap 是 rnd/sq/flat，直接写 round 会让 PowerPoint 报文件损坏）。缺省 flat。 |
| `join` | `miter` \| `round` \| `bevel` |  | 拐角（a:ln 的 miter/round/bevel）。缺省 miter。 |
| `miterLimit` | number |  | 斜接上限，仅 join=miter 时有意义。 |
| `head` | [`arrowEnd`](#arrowend) |  | 起点箭头（a:ln/headEnd）。 |
| `tail` | [`arrowEnd`](#arrowend) |  | 终点箭头（a:ln/tailEnd）。 |

### `dash`

虚线样式：预设名（对应 a:prstDash@val）或自定义 dash 数组（单位 = 线宽的倍数，对应 a:custDash）。

#### 变体 1 · 枚举（11 个取值）

取值：`solid` / `dot` / `sysDot` / `dash` / `sysDash` / `lgDash` / `dashDot` / `sysDashDot` / `lgDashDot` / `lgDashDotDot` / `sysDashDotDot`。

#### 变体 2 · 对象（custom）

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `custom` | number[] | ✓ | 交替的实线/空白长度，单位是线宽倍数。 |

### `arrowEnd`

线端箭头。尺寸相对线宽，所以只存档位不存像素。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `type` | `none` \| `triangle` \| `stealth` \| `oval` \| `diamond` \| `arrow` | ✓ | 箭头形状，对应 a:headEnd/a:tailEnd@type。 |
| `w` | `sm` \| `md` \| `lg` |  | 箭头宽度档位（@w）。缺省 md。 |
| `len` | `sm` \| `md` \| `lg` |  | 箭头长度档位（@len）。缺省 md。 |

### `layer`

内容图层。type 是判别字段：text / image / video / group。未知 type 只告警不报错（前向兼容）。

#### 变体 1 · content.text · 文字图层

文字图层 = 文本框（box，容器怎么排）+ 样式（style，可继承的默认外观）+ 段落（paras，硬回车分的段；每段可带自己的 style；段内由 run 承载「同一段里不同格式的文字」）。三种换行要分清：Enter = 新段落；Shift+Enter = runs 里的 {type:"break"}（同一段内的软换行）；自动折行不是数据，是排版结果。三级继承逐属性就近生效：run.style → para.style → text.style → 渲染默认，所以只写与上层不同的项（sparse）。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `type` | `text` | ✓ | 固定 `text` |
| `text` | string |  | 纯文本简写：一个段落一个 run，用 text.style 的默认样式；字符串里的 \n 分段。与 paras 互斥（同时出现视为错误）。空字符串 = 空文本框（保留可编辑性）。 |
| `box` | [`box`](#box) |  | 文本框容器：文字能放在哪、放不下怎么办。这些属性不参与继承（只有 text 图层有 box）。对应 a:bodyPr。 |
| `style` | [`style`](#style) |  | 文字样式。同一个形状出现在三处：text.style（整框默认）、para.style（本段默认）、run.style（单个 run 覆盖）。越往下能写的越少——run 只认字符级属性。长度一律 px，字号一律 px（旧格式的 pt 在解析时换算）。 |
| `paras` | [`para`](#para)[] |  | 段落数组。顺序 = 段落顺序；空数组 = 空文本框。 |

##### `box`

文本框容器：文字能放在哪、放不下怎么办。这些属性不参与继承（只有 text 图层有 box）。对应 a:bodyPr。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `anchor` | `t` \| `ctr` \| `b` |  | 垂直锚点（a:bodyPr@anchor）：顶 / 居中 / 底。缺省 t。 |
| `wrap` | `square` \| `none` |  | 是否自动折行（a:bodyPr@wrap）：square = 按框宽折行；none = 单行不折。缺省 square。 |
| `padding` | number[] |  | 内边距 [上, 右, 下, 左]（px），对应 tIns/rIns/bIns/lIns。旧格式存的是原始 EMU，v2 统一成 px：PPTX 默认的 45720/91440 EMU 就是 4.8/9.6 px。缺省 [0,0,0,0]。 |
| `autofit` | `none` \| `shrink` \| `resize` |  | 溢出处理：none = 不管（a:noAutofit）；shrink = 缩小文字（a:normAutofit）；resize = 把框撑大（a:spAutoFit）。缺省 none。 |

##### `style`

文字样式。同一个形状出现在三处：text.style（整框默认）、para.style（本段默认）、run.style（单个 run 覆盖）。越往下能写的越少——run 只认字符级属性。长度一律 px，字号一律 px（旧格式的 pt 在解析时换算）。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `size` | number |  | 字号（px）。 |
| `font` | [`font`](#font) |  | 字体。字符串 = 三个语种同值；对象按语种分开写（中文常在 ea，西文在 latin，PPTX 里它们本来就是不同的槽位）。 |
| `fill` | [`paint`](paint.model.md) |  | 文字颜色（可渐变/贴图，因为 OOXML 里文字色就是一个 fill）。"#RRGGBB" = 不透明纯色。 |
| `bold` | boolean |  | 粗体（a:rPr@b）。 |
| `italic` | boolean |  | 斜体（a:rPr@i）。 |
| `underline` | boolean \| `double` |  | 下划线：true = 单线，"double" = 双线，缺省无。 |
| `strike` | `none` \| `single` \| `double` |  | 删除线。缺省 none。 |
| `letterSpacing` | number |  | 字距（px，对应 a:rPr@spc）。 |
| `align` | `l` \| `ctr` \| `r` \| `just` \| `dist` |  | 水平对齐（段落级，对应 a:pPr@algn）。run 上写无效。 |
| `lineHeight` | [`lineHeight`](#lineheight) |  | 行距。数字 = 字号倍数（1.25 = 125%，对应 a:spcPct）；对象 = 固定像素（对应 a:spcPts）。旧格式用「>4 当 px，否则当倍数」猜，这里显式区分。 |
| `spaceBefore` | number |  | 段前距（px，a:spcBef）。 |
| `spaceAfter` | number |  | 段后距（px，a:spcAft）。 |
| `indent` | number |  | 首行缩进（px，a:pPr@indent）。 |

##### `font`

字体。字符串 = 三个语种同值；对象按语种分开写（中文常在 ea，西文在 latin，PPTX 里它们本来就是不同的槽位）。

###### 变体 1

类型：string。

###### 变体 2 · 对象（latin / ea / cs）

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `latin` | string |  | 西文字体（a:latin）。 |
| `ea` | string |  | 东亚字体（a:ea）。中文字体多半在这里。 |
| `cs` | string |  | 复杂文种字体（a:cs）。 |

##### `lineHeight`

行距。数字 = 字号倍数（1.25 = 125%，对应 a:spcPct）；对象 = 固定像素（对应 a:spcPts）。旧格式用「>4 当 px，否则当倍数」猜，这里显式区分。

###### 变体 1

类型：number。

###### 变体 2 · 对象（px）

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `px` | number | ✓ | 固定行高（px）。 |

##### `para`

一个段落（a:p）。段落是「按 Enter」的单位，拥有独立的对齐/行距/段前段后。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `style` | [`style`](#style) |  | 文字样式。同一个形状出现在三处：text.style（整框默认）、para.style（本段默认）、run.style（单个 run 覆盖）。越往下能写的越少——run 只认字符级属性。长度一律 px，字号一律 px（旧格式的 pt 在解析时换算）。 |
| `runs` | [`run`](#run)[] | ✓ | 段内文字片段。空数组 = 空段落（视觉上是一个空行，由 style.size 决定高度）。 |

##### `run`

段内片段：文字 run 或软换行 run，二者靠字段判别（有 text 还是 type=break）。

###### 变体 1 · textRun

一段同格式的文字。同一段落里多个 run 就是「前半句红、后半句黑」这件事。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `text` | string | ✓ | 文字内容。要换行请用 break run，不要在字符串里塞 \n。 |
| `style` | [`style`](#style) |  | 文字样式。同一个形状出现在三处：text.style（整框默认）、para.style（本段默认）、run.style（单个 run 覆盖）。越往下能写的越少——run 只认字符级属性。长度一律 px，字号一律 px（旧格式的 pt 在解析时换算）。 |

###### 变体 2 · breakRun

段内软换行（a:br，Shift+Enter）。不产生新段落，因此不带段前/段后距，只继承本段的行距。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `type` | `break` | ✓ | 固定 `break` |
| `style` | [`style`](#style) |  | 换行本身可带样式（a:br/rPr），通常只用来影响这一行的高度。 |

##### `textRun`

一段同格式的文字。同一段落里多个 run 就是「前半句红、后半句黑」这件事。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `text` | string | ✓ | 文字内容。要换行请用 break run，不要在字符串里塞 \n。 |
| `style` | [`style`](#style) |  | 文字样式。同一个形状出现在三处：text.style（整框默认）、para.style（本段默认）、run.style（单个 run 覆盖）。越往下能写的越少——run 只认字符级属性。长度一律 px，字号一律 px（旧格式的 pt 在解析时换算）。 |

##### `breakRun`

段内软换行（a:br，Shift+Enter）。不产生新段落，因此不带段前/段后距，只继承本段的行距。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `type` | `break` | ✓ | 固定 `break` |
| `style` | [`style`](#style) |  | 换行本身可带样式（a:br/rPr），通常只用来影响这一行的高度。 |

#### 变体 2 · content.image · 图片图层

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

#### 变体 3 · content.video · 视频图层

视频作为内容：与图片同级，占块的一块区域。PPTX 里视频是 <p:pic> + videoFile 关系，回写时按 content.video 生成；poster 用来在没有播放时显示首帧。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `type` | `video` | ✓ | 固定 `video` |
| `src` | string | ✓ | 媒体目录内的文件名。 |
| `poster` | string |  | 封面图文件名；不写则由浏览器取首帧。 |
| `autoplay` | boolean |  | 进入该页时自动播放。缺省 false。 |
| `loop` | boolean |  | 循环播放。缺省 false。 |

#### 变体 4 · content.group · 组合图层

组合是「里面装块」的块：几何、外观、变换仍然走外层的 block，内容是一组子块。子块坐标相对 childSpace（对应 grpSpPr 的 chOff/chExt），渲染时映射到外层的 frame，所以拖动整体只要改外层 frame，不用改子块。这样组合是真结构（可选中、可成组解组、可嵌套），不需要旧格式的 groupPath/depth/scale 这些拍平字段。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `type` | `group` | ✓ | 固定 `group` |
| `childSpace` | object | ✓ | 子块坐标系的大小（对应 a:xfrm 的 chExt）。缺省等价于外层 frame 尺寸（1:1）。 |
| `children` | [`block`](block.model.md)[] | ✓ | 子块；顺序 = 组内绘制顺序。子块 id 仍需在整页唯一。 |

##### `childSpace`

子块坐标系的大小（对应 a:xfrm 的 chExt）。缺省等价于外层 frame 尺寸（1:1）。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `w` | number | ✓ | 子坐标系宽（px）。 |
| `h` | number | ✓ | 子坐标系高（px）。 |

### `fidelity`

来源快照：只有导入器写，编辑器只读，手写/AI 不写。它不描述「长什么样」，只记录「来自哪种 OOXML 元素」，供回写 PPTX 时决定生成 <sp>/<pic>/<cxnSp>/<graphicFrame>/<grpSp>。旧格式的 depth/groupPath/scale/rawW/rawH/empty 由组合树与 frame 取代，已全部删除。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `origin` | `sp` \| `pic` \| `cxnSp` \| `graphicFrame` \| `grpSp` | ✓ | 来源元素类型。 |

