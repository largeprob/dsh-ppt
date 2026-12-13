# content.text · 文字图层

> 源文件 `content.text.model.json`（结构定义）。本文是它的人读版；改字段请改同名 JSON。

文字图层 = 文本框（box，容器怎么排）+ 样式（style，可继承的默认外观）+ 段落（paras，硬回车分的段；每段可带自己的 style；段内由 run 承载「同一段里不同格式的文字」）。三种换行要分清：Enter = 新段落；Shift+Enter = runs 里的 {type:"break"}（同一段内的软换行）；自动折行不是数据，是排版结果。三级继承逐属性就近生效：run.style → para.style → text.style → 渲染默认，所以只写与上层不同的项（sparse）。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `type` | `text` | ✓ | 固定 `text` |
| `text` | string |  | 纯文本简写：一个段落一个 run，用 text.style 的默认样式；字符串里的 \n 分段。与 paras 互斥（同时出现视为错误）。空字符串 = 空文本框（保留可编辑性）。 |
| `box` | [`box`](#box) |  | 文本框容器：文字能放在哪、放不下怎么办。这些属性不参与继承（只有 text 图层有 box）。对应 a:bodyPr。 |
| `style` | [`style`](#style) |  | 文字样式。同一个形状出现在三处：text.style（整框默认）、para.style（本段默认）、run.style（单个 run 覆盖）。越往下能写的越少——run 只认字符级属性。长度一律 px，字号一律 px（旧格式的 pt 在解析时换算）。 |
| `paras` | [`para`](#para)[] |  | 段落数组。顺序 = 段落顺序；空数组 = 空文本框。 |

### `box`

文本框容器：文字能放在哪、放不下怎么办。这些属性不参与继承（只有 text 图层有 box）。对应 a:bodyPr。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `anchor` | `t` \| `ctr` \| `b` |  | 垂直锚点（a:bodyPr@anchor）：顶 / 居中 / 底。缺省 t。 |
| `wrap` | `square` \| `none` |  | 是否自动折行（a:bodyPr@wrap）：square = 按框宽折行；none = 单行不折。缺省 square。 |
| `padding` | number[] |  | 内边距 [上, 右, 下, 左]（px），对应 tIns/rIns/bIns/lIns。旧格式存的是原始 EMU，v2 统一成 px：PPTX 默认的 45720/91440 EMU 就是 4.8/9.6 px。缺省 [0,0,0,0]。 |
| `autofit` | `none` \| `shrink` \| `resize` |  | 溢出处理：none = 不管（a:noAutofit）；shrink = 缩小文字（a:normAutofit）；resize = 把框撑大（a:spAutoFit）。缺省 none。 |

### `style`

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

### `font`

字体。字符串 = 三个语种同值；对象按语种分开写（中文常在 ea，西文在 latin，PPTX 里它们本来就是不同的槽位）。

#### 变体 1

类型：string。

#### 变体 2 · 对象（latin / ea / cs）

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `latin` | string |  | 西文字体（a:latin）。 |
| `ea` | string |  | 东亚字体（a:ea）。中文字体多半在这里。 |
| `cs` | string |  | 复杂文种字体（a:cs）。 |

### `lineHeight`

行距。数字 = 字号倍数（1.25 = 125%，对应 a:spcPct）；对象 = 固定像素（对应 a:spcPts）。旧格式用「>4 当 px，否则当倍数」猜，这里显式区分。

#### 变体 1

类型：number。

#### 变体 2 · 对象（px）

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `px` | number | ✓ | 固定行高（px）。 |

### `para`

一个段落（a:p）。段落是「按 Enter」的单位，拥有独立的对齐/行距/段前段后。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `style` | [`style`](#style) |  | 文字样式。同一个形状出现在三处：text.style（整框默认）、para.style（本段默认）、run.style（单个 run 覆盖）。越往下能写的越少——run 只认字符级属性。长度一律 px，字号一律 px（旧格式的 pt 在解析时换算）。 |
| `runs` | [`run`](#run)[] | ✓ | 段内文字片段。空数组 = 空段落（视觉上是一个空行，由 style.size 决定高度）。 |

### `run`

段内片段：文字 run 或软换行 run，二者靠字段判别（有 text 还是 type=break）。

#### 变体 1 · textRun

一段同格式的文字。同一段落里多个 run 就是「前半句红、后半句黑」这件事。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `text` | string | ✓ | 文字内容。要换行请用 break run，不要在字符串里塞 \n。 |
| `style` | [`style`](#style) |  | 文字样式。同一个形状出现在三处：text.style（整框默认）、para.style（本段默认）、run.style（单个 run 覆盖）。越往下能写的越少——run 只认字符级属性。长度一律 px，字号一律 px（旧格式的 pt 在解析时换算）。 |

#### 变体 2 · breakRun

段内软换行（a:br，Shift+Enter）。不产生新段落，因此不带段前/段后距，只继承本段的行距。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `type` | `break` | ✓ | 固定 `break` |
| `style` | [`style`](#style) |  | 换行本身可带样式（a:br/rPr），通常只用来影响这一行的高度。 |

### `textRun`

一段同格式的文字。同一段落里多个 run 就是「前半句红、后半句黑」这件事。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `text` | string | ✓ | 文字内容。要换行请用 break run，不要在字符串里塞 \n。 |
| `style` | [`style`](#style) |  | 文字样式。同一个形状出现在三处：text.style（整框默认）、para.style（本段默认）、run.style（单个 run 覆盖）。越往下能写的越少——run 只认字符级属性。长度一律 px，字号一律 px（旧格式的 pt 在解析时换算）。 |

### `breakRun`

段内软换行（a:br，Shift+Enter）。不产生新段落，因此不带段前/段后距，只继承本段的行距。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `type` | `break` | ✓ | 固定 `break` |
| `style` | [`style`](#style) |  | 换行本身可带样式（a:br/rPr），通常只用来影响这一行的高度。 |

