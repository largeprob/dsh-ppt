# effect-use · 效果引用

> 源文件 `effect-use.model.json`（结构定义）。本文是它的人读版；改字段请改同名 JSON。

块上的观感效果、页上的转场、页上的动画轨道，都只存「引用 + 覆盖参数」，效果本体在 animations.effects.json（入场/转场）和 visual.effects.json（阴影/发光/渐变）里定义。这样改一个效果只需改目录文件，所有引用同步生效；引用处的 effect 值必须能在目录中找到（由校验器检查，JSON Schema 表达不了）。

### `effectUse`

块上的一条观感效果（阴影、发光、渐变叠加）。可以叠多条，数组顺序 = 应用顺序。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `effect` | string | ✓ | visual.effects.json 里的效果 id，如 shadow / glow / gradient。 |
| `params` | [`params`](#params) |  | 参数覆盖；键与取值见效果目录的 parameters。只写与默认值不同的项。 |

### `timelineEntry`

动画轨道的一项。轨道是页级的、有序的：数组顺序就是播放顺序，因此不需要 order 字段。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `target` | string | ✓ | 本页块的 id（可以是组合内的子块 id）。必须能在本页解析到，由校验器检查。 |
| `effect` | string | ✓ | animations.effects.json 里 kind=entrance 的效果 id，如 fade / fly / zoom / wipe / spin。 |
| `durationMs` | [`duration`](#duration) |  | 时长（ms），上限 30000。缺省值取效果目录里的 defaults.durationMs。 |
| `delayMs` | [`delay`](#delay) |  | 延迟（ms）。缺省 0。 |
| `trigger` | `withSlide` \| `onClick` \| `withPrevious` \| `afterPrevious` |  | 触发方式：随页面出现（缺省）/ 点击 / 与上一项同时 / 接上一项之后。缺省即「放映就播」，不需要点一下才出现。 |
| `params` | [`params`](#params) |  | 参数覆盖；键与取值见效果目录的 parameters。只写与默认值不同的项。 |

### `transition`

页切换。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `effect` | string | ✓ | animations.effects.json 里 kind=transition 的效果 id。 |
| `durationMs` | [`duration`](#duration) |  | 时长（ms），上限 30000。缺省值取效果目录里的 defaults.durationMs。 |
| `delayMs` | [`delay`](#delay) |  | 延迟（ms）。缺省 0。 |
| `params` | [`params`](#params) |  | 参数覆盖；键与取值见效果目录的 parameters。只写与默认值不同的项。 |

### `params`

参数覆盖；键与取值见效果目录的 parameters。只写与默认值不同的项。

### `duration`

时长（ms），上限 30000。缺省值取效果目录里的 defaults.durationMs。

### `delay`

延迟（ms）。缺省 0。

