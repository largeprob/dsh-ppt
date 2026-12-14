# Freedom mode · 自由设计

> 没有合适模板、或用户要一套全新视觉时走这条线：**先用 `screenshot-to-html` skill 设计 HTML 版式，再把设计稿翻译成插件能识别的 deck JSON，填真实数据后落到「我的创作」**。
> 视觉（版式、配色、字体、装饰、动画意图）由 `screenshot-to-html` 负责；最终交付格式（deck JSON）由你负责。两者之间是「按槽位翻译」，不是重新设计。

### A0. 适用与产出

- 适用：用户没有可复用模板；或现有模板版式明显不匹配；或用户明确要原创视觉。
- 先从 `<workspace>/.dsh-ppt/dirs.json` 读 `creations`（缺失时调 `dsh_ppt_templates` 让它重建），再定创作目录 `<creation> = <creations>/<slug>/`，**它就是本次任务的基础目录**：
  - `design/` — HTML 设计稿（`index.html` + 每页 1920×1080 截图）
  - `materials/` — 收集到的原始/加工/参考资料与索引（见 SKILL.md 的 Source Materials Management）
  - `deck/` — 最终成品：`structure.json` + `slides/NN.json` + `media/`
  - `temp-graph/` — 知识图谱（如果构建了）
  - `meta.json` — 面板读取的创作元信息
- 产出：
  1. `<creation>/design/index.html` + 每页 1920×1080 截图；
  2. `<creation>/deck/` 与 `<creation>/meta.json`（面板「我的创作」里能打开、能在工作台里预览和微调）。
- 画布固定 `1920 × 1080`（16:9），坐标单位 px、原点左上、y 向下；块允许有意出血。

### A1. 需求确认（一次问清，别边做边问）

先建好 `<creation>/` 与 `materials/`，后续收集到的材料直接落进去，不要放到工作区其它目录。

必须先定下：主题与受众、页数与叙事结构（封面 / 目录 / 章节页 / 内容页 / 数据页 / 结尾）、语气、品牌色（hex）、字体（尽量用系统字体）、必含数据与图表、语言、是否需要动画与转场。
同时按 `# patterns` 的 Phase 0–4 收集真实材料（证据、数据、图表、图片）；范围大时用 `subagent` 并行收集（每个子智能体负责一个来源/主题，只写 `<creation>/materials/`，见 SKILL.md 的 Delegating collection）。没有的东西先标记为占位，不要编造。

### A2. 让 `screenshot-to-html` 出视觉稿

1. 用 `skill` 工具加载 `screenshot-to-html`（随本插件内置，名称就是 `screenshot-to-html`）。
   同时打开本 skill 目录下的 `tels/配色/`（色卡）与 `tels/排版/`（版式参考）：从 `配色/` 挑 **1–2 组**与本次主题/气质最接近的色卡，从 `排版/` 按内容结构挑 **3–6 个**版式（并列要点 → 平铺/错落/等分；核心概念 → 中心环绕/半环绕；对比 → 横向分栏/双中心；流程 → 等分/沿线）；**优先直接用 `tels/排版/` 里的 HTML 骨架**（66 个自包含 1920×1080 页面，复制一个替换占位块最快）。把选中骨架/图片的**绝对路径**一起交给它，并明确要求「融合再创作」——取它的版式节奏、配色与质感，**不要照搬原图**。
2. 给它的简报必须写清：
   - **一页一个 1920×1080 的 section**，不要滚动长页；每页内部用绝对定位/网格，让元素边界可测量；
   - 视觉语言：配色、字号层级、圆角、留白、装饰风格、图标风格；
   - **内容槽位**：标题位 / 正文位 / 图片位 / 图表位 / 数据位 / 页脚，并**要求它给每个槽位加标记**（如 `data-slot="title"`、`data-slot="chart"`、`<!-- SLOT: hero-image -->`），图片位和图表位要给出固定占位尺寸；
   - 动画意图：入场顺序、强调方式、页间转场（说明这是给 JSON 的 `timeline` / `transition` 用，HTML 里只要标注顺序，不需要真的实现播放）；
   - 约束：不依赖外部字体与网络资源、图片先用本地占位图、文本不留 Lorem、每页内容不溢出画布。
   - **质感关键词**：简报里明确写上「**质感**」（纸感 / 颗粒 / 玻璃 / 金属 / 弥散 / 手绘肌理等，按主题选一种主质感），评审时反复用它校准阴影、噪点、材质与层次；
   - **最终目的不能忘**：产出物是 **HTML 幻灯片**——每页 1920×1080 的 deck，不是海报、落地页或长图；`tels/配色/` 与 `tels/排版/` 的图只作为版式、配色与质感的参考。
3. 先让它做 **1–2 页风格样张**，确认后再铺满全部页面；产出 `<creation>/design/index.html`，并用它自带的 `scripts/shot.mjs` 逐页截图（1920×1080）自检。
4. 评审：层级、留白、对比度、槽位齐全、16:9 内是否完整、文字是否可读（正文不小于 24px，在 1920 画布上）。
5. 样张不通过就继续改 HTML，**不要**在 JSON 里重做设计。

### A3. 把 HTML 稿翻译成 deck JSON

文件布局（与模板完全一致的 split 格式）：

```
creations/<slug>/deck/
├── structure.json      # 页索引
├── slides/01.json      # 一页一个
├── slides/02.json
└── media/              # 设计稿里的图片、图表导出图
```

`structure.json`：

```json
{
  "format": "pptx-deck/2-index",
  "canvas": { "w": 1920, "h": 1080 },
  "blocks": 42,
  "pages": [
    { "index": 1, "title": "封面", "file": "slides/01.json", "blocks": 6, "fact": 2, "design": 4 }
  ]
}
```

`slides/NN.json`：

```json
{
  "name": "封面",
  "bg": { "kind": "solid", "color": "#0F172A" },
  "timeline": [
    { "target": "t1", "effect": "fade", "durationMs": 600, "trigger": "withSlide" }
  ],
  "transition": { "effect": "fade", "durationMs": 600 },
  "blocks": [ /* 顺序 = 绘制顺序，后画在上，没有 z 字段 */ ]
}
```

每个 block 的最低要求：

- `id`：页内唯一、稳定（`t1` / `img1` / `deco1`），动画的 `target` 引用它；
- `name`：给人读的名字；
- `frame`：`{ "x": 120, "y": 80, "w": 900, "h": 160, "rot": 0 }`，按截图里量到的 DOM 矩形换算（`getBoundingClientRect()` 相对页面容器，保留 0.1px）；
- 几何：`geom: { "kind": "preset", "prst": "rect" }`，或 `{ "kind": "paths", "paths": [{ "d": "M ... Z", "closed": true }] }`；
- 内容二选一：`fill`（纯色/渐变/图片）或 `content`（文本/图片/视频/图表/组合）；
- 文本块：
  ```json
  "content": [{
    "type": "text",
    "box": { "anchor": "t", "wrap": "square", "padding": [0,0,0,0], "autofit": "resize" },
    "style": { "size": 64, "font": "PingFang SC", "fill": { "kind": "solid", "color": "#111827" }, "bold": true },
    "paras": [{ "style": { "align": "l", "lineHeight": { "px": 76 } }, "runs": [{ "text": "标题" }] }]
  }]
  ```
- 图片块：文件放进 `deck/media/`，用 `fill: { "kind": "picture", "src": "hero.png" }` 或 `"content": [{ "type": "image", "src": "hero.png" }]`；**只写文件名，不写绝对路径**；
- 动画：`timeline` 的 `effect` 必须是 `data/dbjson/animations.effects.json` 里 `kind=entrance` 的 id（fade / fly / zoom / wipe / spin 等）；`transition` 用 `kind=transition` 的 id；默认 `trigger: "withSlide"`；不确定就留空，宁少勿错；
- 观感（阴影/发光/渐变）用块上的 `effects: [{ "effect": "shadow", "params": {...} }]`，参数见 `data/dbjson/visual.effects.json`；
- `design` 与 `fact`：背景、色块、装饰线、花纹、装饰图属于 design；标题、正文、数字、图表、照片属于 fact。**fact 必须能被真实数据替换，不要把数据写进 design 块**。

字段全量定义见 `data/design/*.md`（`deck.model.md`、`block.model.md`、`content.*.model.md`、`geom.model.md`、`paint.model.md`、`effect-use.model.md`），导入过模板时也可以直接读模板包里的 `design/` 目录。

自检：`pptx2html check <deck-dir>`（若版本支持），或至少校验 JSON 可解析、每页 `blocks` 非空、`id` 唯一、所有 `src` 在 `media/` 里存在、`timeline.target` 都能在本页找到。

### A4. 填充真实数据

- 逐页用真实文案替换占位文字，保留字号 / 行距 / 对齐 / 文本框宽度；放不下就**缩短文案或拆行**，不要把正文压到 24px 以下；
- 图表：用 `content: [{ "type": "chart", "option": { … } }]`（ECharts option），工作台按 ECharts 矢量渲染，导出时写成 **PowerPoint 原生图表**（可双击「编辑数据」；`gauge`/`funnel` 用环形/条形近似）。写法、字号/配色规范与导出映射见 [echarts-charts.md](echarts-charts.md)；**遇到配置问题以 ECharts 官网 <https://echarts.apache.org/zh/index.html> 为准**。不要再用几何块手工拼图表，也不要把图表截图成 PNG；
- 图片：真实图放 `deck/media/`，同名覆盖占位图；保持宽高比，裁切用 `fill.rect` 的 l/t/r/b；
- 数字口径、单位、日期、姓名必须与用户提供的一致；全篇统一；
- 需要多轮迭代时，只改对应页的 JSON，不要重排页序（页序就是 `pages` 数组顺序）。

### A4.8 在工作台里验收

做完一页就在工作台看：文件页「预览播放」或「放映」，检查动画顺序、转场、节奏；←/→ 逐步触发并重播，Esc 退出。这就是验收界面，不要打开 PowerPoint。

### A4.9 只改 JSON，不碰 PowerPoint

不要打开/自动化 PowerPoint、Keynote、WPS（COM、AppleScript、GUI 自动化都不要）。设计稿是 HTML、成品是 deck JSON；`.pptx` 只用导出管线生成。用户要求在 PPT 里改时，解释「改 JSON → 重新导出」的流程。

### A5. 落到「我的创作」

1. 目录：`<creation> = <creations>/<slug>/`（`<creations>` 来自 `.dsh-ppt/dirs.json`）；`slug` 由名称去空格和特殊字符、用 `-` 连接得到。
2. 同级写 `meta.json`：

```json
{
  "id": "<slug>",
  "name": "<中文标题>",
  "templateId": null,
  "templateName": "自由设计",
  "status": "draft",
  "pages": 12,
  "createdAt": "<ISO 时间>",
  "updatedAt": "<ISO 时间>"
}
```

3. 刷新面板「我的创作」即可看到；点开可在工作台预览、微调，或用「让 AI 改这页」继续迭代。
4. 完成后在回复里给出成品目录、页数与设计稿路径。

### A6. 交付与导出（按需）

- 自由模式的创作没有 `source.pptx`，但插件内置了从 deck JSON 直接构建原生 `.pptx` 的管线：文字、纯色形状、图片、纯色页面背景都能导出；渐变/特效会退化为纯色并在 `warnings` 里说明。
- **工作完成后不需要导出 .pptx**：成品就是 `<creation>/deck`，在面板里能看到、能放映即可；只有用户明确要文件时才导出。
- 需要文件时：面板「我的创作 → 导出 PPTX」，或调用 `dsh_ppt_export`；不要自己操作 PowerPoint。
- 自由模式的交付物是 **deck JSON + HTML 设计稿**（`<creation>/design/index.html` 可直接给用户看或截图）。
- 用户坚持要 `.pptx` 时：先导入一份版式接近的 pptx 作为模板，再走 `

` 在模板结构上做内容替换；如果版式差距太大，明确告知限制并让用户选择「自由模式出 JSON/HTML」还是「套模板出 PPTX」。

### A7. 自检清单

```
- [ ] 每页 1920×1080，元素在画布内或有意出血
- [ ] 每页 blocks 顺序正确、id 唯一、没有空页
- [ ] design / fact 划分正确，fact 可被真实数据替换
- [ ] 文本不溢出，正文 ≥ 24px，标题层级清晰
- [ ] 所有图片 src 存在于 deck/media
- [ ] timeline.target 全部命中本页 block，effect id 在效果目录里
- [ ] 设计稿与 JSON 的版式、颜色、字号一一对应
- [ ] 「我的创作」能看到，工作台能打开
```
