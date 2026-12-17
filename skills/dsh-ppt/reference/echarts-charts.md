# 浏览端图表：用 ECharts 画幻灯片图表

> **图表一律用 ECharts。** 本技能不引入第二套图表库，也不接受「让 AI 画一张图当图片贴上去」的做法。
> 配置写法、属性含义、可用图表类型，全部以 **ECharts 官方文档**为准：<https://echarts.apache.org/zh/index.html>
> 遇到问题先查官网（配置项手册 / 示例 / API），再查本文件里的约定。

---

## 1. 它在 deck JSON 里长什么样

图表是一种 content layer，和 `text` / `image` / `video` / `group` 平级。块本身仍然只有 `id`、`frame`、`content` 等字段：

```jsonc
{
  "id": "chart-revenue",
  "name": "季度营收",
  "frame": { "x": 160, "y": 240, "w": 1600, "h": 760 },
  "content": [
    {
      "type": "chart",
      "option": { /* ECharts option，原样交给 ECharts */ }
    }
  ]
}
```

图表 layer 的字段：

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `type` | 是 | 固定 `"chart"` |
| `option` | 是 | ECharts option 对象（**只能是 JSON**，不能带函数） |
| `theme` | 否 | ECharts theme 对象，见官网「主题」 |
| `animation` | 否 | 默认 `false`；幻灯片里图表保持静态，入场动画用页 timeline |
| `background` | 否 | 默认透明，让页面背景透出来 |

`frame` 就是图表在 1920×1080 画布里的位置与大小，图表内部坐标直接用像素（字号、`grid` 边距、`symbolSize` 都按这个尺寸设计）。

最小可运行示例（柱状图）：

```json
{
  "type": "chart",
  "option": {
    "textStyle": { "fontFamily": "Microsoft YaHei" },
    "grid": { "left": 110, "right": 60, "top": 110, "bottom": 80 },
    "xAxis": { "type": "category", "data": ["Q1", "Q2", "Q3", "Q4"], "axisLabel": { "fontSize": 28 } },
    "yAxis": { "type": "value", "axisLabel": { "fontSize": 24 } },
    "series": [
      { "type": "bar", "data": [120, 200, 150, 260], "itemStyle": { "color": "#7A5CF6", "borderRadius": [8, 8, 0, 0] } }
    ]
  }
}
```

---

## 2. 支持的图表类型

当前注册的类型（用 `series[].type` 指定）：

`bar`、`line`、`pie`、`scatter`、`radar`、`gauge`、`funnel`

常用组件：`grid`、`title`、`legend`、`tooltip`、`dataset`、`transform`、`markLine`、`markPoint`、`visualMap`、`polar`、`dataZoom`、`graphic`。

超出这个列表的类型（地图、GL、桑基图等）需要先在插件里注册，**不要硬写**——先按第 7 节查官网，再决定是否找维护者扩展。

---

## 3. 画布、字号与配色（最重要）

幻灯片是 **1920×1080**，图表按 frame 的真实像素渲染，再随页面缩放，所以：

- **字号要大**：坐标轴标签 ≥ 24px，数据标签 ≥ 22px，图例 ≥ 22px；标题 28–36px。直接沿用网页默认的 12px 在投影上必然看不清。
- **留白要够**：`grid: { left: 100~130, right: 60, top: 90~120, bottom: 70~90 }`，给轴标签和图例留位置。
- **背景透明**：不要给图表加白色 `backgroundColor`，否则会盖住页面底色/装饰。
- **字体统一**：`textStyle.fontFamily` 用 `Microsoft YaHei`（与主题一致）。
- **配色跟幻灯片走**：一个页面内系列色不超过 5 个，颜色取页面已用的主色（例如 `#7A5CF6` / `#3B82F6` / `#10B981`），不要出现 ECharts 默认的随机蓝紫。
- **不要用花哨的 3D/阴影/渐变堆叠**：投影环境里越简单越清楚。

折线图示例（趋势页）：

```json
{
  "type": "chart",
  "option": {
    "textStyle": { "fontFamily": "Microsoft YaHei" },
    "title": { "text": "近五年增长率", "left": "center", "textStyle": { "fontSize": 32 } },
    "grid": { "left": 100, "right": 60, "top": 110, "bottom": 80 },
    "xAxis": { "type": "category", "boundaryGap": false, "data": ["2021", "2022", "2023", "2024", "2025"], "axisLabel": { "fontSize": 26 } },
    "yAxis": { "type": "value", "axisLabel": { "fontSize": 24, "formatter": "{value}%" } },
    "series": [
      { "type": "line", "smooth": true, "symbolSize": 10, "data": [12, 18, 24, 31, 45], "lineStyle": { "width": 5 }, "areaStyle": { "opacity": 0.12 } }
    ]
  }
}
```

饼图/环形图示例（占比页）：

```json
{
  "type": "chart",
  "option": {
    "textStyle": { "fontFamily": "Microsoft YaHei" },
    "legend": { "bottom": 0, "textStyle": { "fontSize": 24 } },
    "series": [
      {
        "type": "pie",
        "radius": ["42%", "68%"],
        "center": ["50%", "46%"],
        "label": { "fontSize": 24, "formatter": "{b}\n{d}%" },
        "data": [
          { "name": "产品", "value": 42 },
          { "name": "服务", "value": 28 },
          { "name": "渠道", "value": 30 }
        ]
      }
    ]
  }
}
```

---

## 4. 主题与数据

- 需要统一风格时优先用 `theme`（对象）或显式写 `color` 数组；不要依赖 ECharts 内置主题名（浏览器里没有注册）。
- 数据量控制在「一页能讲清楚」的范围：柱/线 ≤ 12 个分类，饼 ≤ 6 项，雷达 5–7 个维度；超出就拆页。
- 数据必须是 JSON 字面量（数字、字符串、数组），不要让 option 里出现 `function`、`Date`、`formatter` 函数。
- 需要单位/百分比时用字符串模板 `formatter: "{value}%"`，不要用函数。

---

## 5. 动画与交互

- **默认关闭 ECharts 自身动画**（`animation: false`），幻灯片需要的是「页面级」入场：在 `page.timeline` 里给图表块加入场效果。
- tooltip、dataZoom、图例点击、toolbox 在静态幻灯片 / 放映 / 导出中**不可用**；图表必须做到「不交互也能读懂」。
- 不要用 `dataZoom` 把关键数据藏起来；不要依赖 tooltip 展示唯一信息。

---

## 6. 导出行为（必读）

图表**不再转成图片**。导出时 C# 的 `Charts/NativeChart.cs` 把同一份 `option` 直接写成 PowerPoint 原生图表：
`ppt/charts/chartN.xml`（DrawingML）+ 内嵌 `ppt/embeddings/*.xlsx` + 幻灯片上的 `p:graphicFrame`。
所以在 PowerPoint 里可以双击图表「编辑数据」、改图表类型、改配色——和手插的图表一样。

| ECharts `series[].type` | 导出为 | 说明 |
| --- | --- | --- |
| `bar` | 柱形/条形图 | `yAxis` 是类目轴时自动横向；`stack` → 堆积；`borderRadius` 不支持（warning） |
| `line` | 折线图 | `smooth: true` → 平滑线；`step` → 阶梯线 |
| `line` + `areaStyle` | 面积图 | |
| `pie`（无内径） | 饼图 | 每个扇区按 `color`/主题色上色 |
| `pie`（`radius` 有内径） | 环形图 | 内径换算成 `holeSize` |
| `scatter` | 散点图（`scatter` 或带 `lineStyle` 的 XY 折线） | `data: [[x,y], …]`；`yAxis.type="category"` 也支持；ROC 曲线的 `lineStyle` 会画成连线 |
| `radar` | 雷达图 | `indicator[].max` 变成轴上限 |
| `gauge` | **近似**：环形图（值 + 剩余灰环） | 导出 warnings 会提示「近似」 |
| `funnel` | **近似**：横向条形图 | 导出 warnings 会提示「近似」 |
| 其它 | **不导出**，返回 warning | 要支持就得先在插件与 CLI 两侧扩展 |

会一起带到 PPT 里的样式：标题文字/字号、图例显示与位置（**没有 `legend` 选项时不写图例**，与 ECharts 默认一致）、坐标轴标签字号/颜色/线型/名称与轴名、Y 轴 min/max、`grid` 边距（manualLayout）、数值格式（`"{value}%"` → `0"%"`）、数据标签显隐/字号、**逐点颜色**（`itemStyle.color` 或 `color` 数组）、**逐点自定义标签**、系列颜色（缺省用 ECharts 默认色板）、`markLine` 参考线（作为原生线条叠加在图表上）。
数据标签**位置**只有柱/折线/散点会生效（饼图、环形、面积、雷达用 PowerPoint 默认位置——带位置元素会导致文件打不开）。

不会带过去的：`tooltip`、`dataZoom`、`markPoint`/`visualMap`、渐变/阴影/3D、`borderRadius` 圆角柱。
**原生图表的外观与 ECharts 不可能像素级一致**，排版细节交给 PowerPoint。

**导出前先确认**：DSH 工作台里选中图表块，右侧 `ChartInspector` 会按当前 series 类型给出可编辑项（数据表、标题、图例、坐标轴、数据标签、配色、饼图内径/雷达上限/仪表盘量程/漏斗排序、以及原始 JSON 兜底），改完画布即时刷新，保存后再导出；其他平台没有 `ChartInspector`，直接在 deck JSON 里编辑该 chart layer 的 `option`（按 ECharts 官网写法，可先在 ECharts 官网在线示例里验证配置），再跑 `node <skill>/scripts/ppt.mjs check <creationId>`。

---

## 7. 排错顺序

1. DSH 工作台里图表显示「图表配置无效」：先看浏览器 Console 的 ECharts 报错；其他平台按 ECharts 官网核对 `option`。
2. 检查 `option` 是不是合法 JSON、`series[].type` 是否在支持列表里、`xAxis/yAxis` 是否与系列类型匹配（例如饼图不需要坐标轴）。
3. 图表空白或字号极小：检查 frame 尺寸、`grid` 边距、字号是否按 1920 画布设置。
4. 导出后 PPT 里没有图表或图表是空的：看导出结果的 `warnings`（类型不支持 / 没有数据点会写在这里）；`charts` 计数应等于图表块数量。报告缺陷时如在仓库内可附上 `node scripts/verify-pptx.mjs <file>` 的输出（其他平台可跑 `ppt.mjs check <creationId>`）。
5. **以上都解决不了，直接查 ECharts 官网**：
   - 配置项手册：<https://echarts.apache.org/zh/option.html>
   - 官方示例（可直接对照改）：<https://echarts.apache.org/examples/zh/index.html>
   - API / 主题：<https://echarts.apache.org/zh/api.html>
   - 首页入口：<https://echarts.apache.org/zh/index.html>

> 写图表前先想清楚「这一页要让观众记住哪一个数字/趋势」，图表只服务这一句话；标题 + 结论句 + 图表 + 注释，是数据页最稳的结构。
