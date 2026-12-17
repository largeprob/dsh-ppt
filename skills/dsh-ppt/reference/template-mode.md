# Template mode · 套模板创作

## B. Workflow
Build from Template:

> 用户说「用某个模板做 PPT」「使用此模板来创建 PPT」「按这个模板改一份」时走这条线。
> 核心：**读模板目录 → 读模板包的元信息 → 选模板 → 在模板结构上改内容 → 输出到创作目录 → 导出 pptx**。
> 首选在母版已有形状上做文本/图片替换，不重画版式；deck 里新增的块（形状/文字/图片/图表）导出时会生成原生对象按块序插入，deck 里删除的块按 id 移除（见 B4）。
> 没有现成模板时：`node <skill>/scripts/ppt.mjs import <deck.pptx> --name "<模板名>"` 可把任意 `.pptx` 导入为模板包。

### B0. 先确认输入

- 用户给的模板 ID（例如对话框里 `/dsh-ppt 使用此模板来创建 PPT` + `模板 ID：demo-169`）或一个待导入的 `.pptx` 路径；
- 主题、页数、必须覆盖的内容、语言、交付格式（pptx / 仅 JSON）；
- 资料范围大时先并行委派子智能体收集（DSH 用 `subagent`；其他平台有子智能体能力也可用，否则顺序处理；每个负责一个来源/主题，只写 `<creation>/materials/`），再进入 B2；
- 模板 ID 缺失时，先走 B1 列模板让用户选，不要猜。

### B1. 读取模板与创作目录

运行 `node <skill>/scripts/ppt.mjs templates [--workspace <dir>]`（DSH 里也可调用 `dsh_ppt_templates`，可传 `workspace`，不传则用当前会话工作区）。返回：

```json
{
  "workspace": "...",
  "dirs": { "root": "...", "templates": "...", "creations": "..." },
  "templates": [{ "id": "demo-169", "name": "蓝白色简洁毕业论文答辩", "pages": 16, "bytes": 0, "updatedAt": "...", "source": true }],
  "creations": [{ "id": "...", "name": "...", "templateId": "...", "status": "draft", "pages": 16 }]
}
```

- 目录以该结果（或已存在的 `<workspace>/.dsh-ppt/dirs.json`）为准，不要凭默认路径猜；缺失时该命令会重建 manifest；
- 模板目录：`<templates>/<id>/`；
- 创作目录（本次任务的基础目录）：`<creation> = <creations>/<id>/`，其中 `deck/` 是成品、`materials/` 放素材、`design/` 放设计稿、`meta.json` 是元信息；
- 只列 `source: true` 的模板可导出 pptx（模板包里有 `source.pptx`）；`source: false` 的模板能改 JSON、能写自由页，但导出会失败（先用 `import` 重新导入带 `source.pptx` 的版本）。

### B2. 读模板包的「元信息描述文件」

一个模板包长这样，**每个文件的职责不同，不要读错**：

```
templates/<id>/
├── meta.json              # 插件级元信息：id / name / pages / blocks / createdAt / updatedAt
├── structure.json         # 页索引：canvas + pages[{index,title,file,blocks,fact,design}]
├── slides/01.json ...     # 每页的完整 block 数据（真正的版式与内容）
├── design/                # 字段文档：deck / block / content.* / geom / paint / effect-use 的人读版
├── assets/design/         # 装饰素材（design 块引用的图）
├── media/                 # fact 类图片（导入时从 pptx 抽出的）
└── source.pptx            # 母版，导出 .pptx 时克隆它
```

阅读顺序：

1. `meta.json` → 模板叫什么、多少页；
2. `structure.json` → 每页 `title` 与 `blocks/fact/design` 数量，先建立「这套模板有哪些版式」的全局印象；
3. `design/README.md` + `design/*.md` → 字段含义（`block.model.md` 看 block，`content.text.model.md` 看文本，`geom/paint` 看形状与填充，`effect-use.model.md` 看动画引用）；**改 JSON 前必须对照文档确认字段名**；
4. 目标候选页的 `slides/NN.json` → 实际 block 与样式；
5. 需要换图时看 `media/`，需要懂装饰图时看 `assets/design/`。

### B3. 挑选合适的模板（有多个候选时）

按以下顺序判断，宁可选「版式接近」的，也不要选「页数多但结构不匹配」的：

1. **结构匹配**：是否有封面、目录/章节页、图表页、结尾页；用户的内容能否落到这些版式里；
2. **页数**：模板页数 ≥ 目标页数最好（不够时可以复制同类页，见 B4）；明显超出就删减；
3. **风格**：配色/字体/装饰与用户主题、场合一致（学术、商务、文旅、发布会……）；
4. **可导出**：`source: true`；
5. 参考 `design/` 文档与 `slides` 里的 `fact` 比例：fact 多的页更适合直接换内容。

选出后向用户复述一句：「用模板 `<name>（<id>）`，共 N 页，版式是 …」，再继续。

### B4. 建创作并在模板上延伸

- 需要新增页时，先往 `structure.json` 加行、写好该页文件，再填内容；页数变化后同步 `meta.json` 的 `pages`。
- 完成后在面板里打开这个创作确认版式与内容即可。

**先建创作，再改内容**：

```bash
node <skill>/scripts/ppt.mjs create "<templateId>" --name "<成品标题>" [--workspace <dir>]
# → { ok: true, id, dir, deckDir, creation: { id, name, templateId, templateName, status, pages, updatedAt } }
```

DSH 里等价调用 `dsh_ppt_create({ templateId: "<id>", name: "<成品标题>" })`。它会把整个模板包复制到 `creations/<creationId>/deck/`（含 `source.pptx`、`design/`、`media/`，若有 `assets/design/` 也带上），写好 `creations/<creationId>/meta.json` 与 `materials/` 骨架。之后**只改这个副本**，不要动 templates 目录。收集到的素材放 `creations/<creationId>/materials/`（不要塞进 deck/；只有页面真正引用的图才进 `deck/media/`，且沿用被替换形状的原文件名）。

#### B4.1 文本

- 优先只改 `slides/NN.json` 里 `content[].type === "text"` 的 `paras[].runs[].text`；保留 `style`（字号、字体、颜色、行距、对齐）与 `box`，这样能按 `block.id` 就地改写母版形状；
- 文本放不下时：优先删减文案、拆成多段/多块，不要压字号；如果确实需要新增文本框，可以新增一个 `text` block（导出会生成新的文本框并按块序插入），但会引入母版没有的新对象，优先复用已有形状；
- 同一页的多个文本块分别对应母版里的多个形状，保持既有 `block.id` 不变。

#### B4.2 图片

- 图片回填按**文件名**匹配母版里的图片形状：把新图放进 `deck/media/`，**覆盖模板里已有的文件名**最稳妥；
- 保持宽高比，必要时用 `fill.rect`（l/t/r/b）裁切；不要 `src` 写绝对路径；
- `assets/design/` 是装饰素材，不要替换（导出会跳过它们）。

#### B4.3 图表 / 数据

- 模板里**已有图表形状**：优先把数据以文本块替换（数字、标签）；也可以新增一个 `chart` layer——导出会把它写成一张原生可编辑图表（按块序插入；被保留的母版对象在其下）。
- 模板里**没有图表形状**：直接加 `content: [{ "type": "chart", "option": { … } }]`。导出（`node <skill>/scripts/ppt.mjs export <creationId>` / `pptx2html pptx`）会在该页写入一张原生 PowerPoint 图表（可双击「编辑数据」），不再被丢弃。用 `frame` 摆好位置，确认它没有压住母版的标题/装饰；被保留的母版对象仍在其下。
- 新增的普通形状/文本/图片块同理：导出按块序生成并在被保留的母版对象之上；删除 deck 块后导出也会从母版页移除对应对象。
- 图表写法、字号/配色规范与导出映射（`gauge`/`funnel` 为近似）见 [echarts-charts.md](echarts-charts.md)（以 ECharts 官网 <https://echarts.apache.org/zh/index.html> 为准）。

#### B4.4 页数以需求为准（不是模板页数）

**模板有几页不等于成品有几页。** 先按用户的需求/大纲定出最终页数与每页主题，再把模板裁剪或扩展到那个页数；剩下的模板占位页不要留在成品里。

**先定大纲**：列出 `1..N` 每页的标题与用途（封面/目录/章节/内容/数据/结尾），N 由内容决定。

**模板页多了 → 删到 N 页**：
- 优先删掉与大纲无关的版式页（多余的章节页、案例页、结尾页），保留封面、目录和与大纲对应的页；
- 删除对应的 `slides/NN.json`，从 `structure.json` 的 `pages` 里删行，重排 `index` 与文件名（保持两位序号连续），确保没有孤立文件、没有指向缺失文件的行；
- 不要用「留着但清空内容」的方式凑数——空白页也算一页。

**模板页少了 → 加到 N 页**：
- 复制一个**同类型**页的 `slides/NN.json`（封面复制封面、章节页复制章节页、数据页复制数据页），改成新文件名，插入 `pages` 行并顺延后续 `index`；
- 复制后立刻按该页的新主题改内容，别把上一页的数据留在里面。

**收尾**：
- `pages` 顺序 = 页序；每个 `file` 必须存在；`blocks` = 该页 blocks 数量；
- `fact/design` 只是统计展示，不影响渲染/导出，按该页实际内容估算即可；
- 同步 `creations/<creationId>/meta.json` 的 `pages` 为最终页数；
- 最终检查：成品页数 == 大纲页数，且没有残留的模板占位页。

#### B4.5 动画与转场

- 模板原有的 `timeline` / `transition` 默认保留；
- 新增动画：`timeline: [{ target: "<本页 block id>", effect: "fade|fly|zoom|wipe|spin…", durationMs: 600, delayMs: 0, trigger: "withSlide" }]`，`effect` 必须是效果目录 `animations.effects.json` 里 `kind=entrance` 的 id（`node <skill>/scripts/ppt.mjs paths` 的 `effectsDir`）；
- 转场：`transition: { effect: "fade", durationMs: 600 }`，id 必须是 `kind=transition` 的；
- 不确定就不要加动画；不要写目录里不存在的 effect id。

#### B4.6 参考图与「质感」

需要让 `screenshot-to-html` 出辅助视觉（封面主视觉、图表美化、章节页插画）时：

- 从本 skill 目录下 `tels/排版/` 按内容结构挑 **2–4 张**版式参考（旁白/流程 → 等分或沿线；对比 → 横向分栏；核心概念 → 中心环绕），再从 `tels/配色/` 挑 **1 组**色卡（也可直接用 `tels/排版/` 里的 HTML 骨架作为视觉起点），把绝对路径一起交给它，要求「融合再创作」，不要照搬；
- 简报里明确写上「**质感**」并指定主质感（纸感 / 颗粒 / 玻璃 / 金属 / 弥散…）；
- **目的不变**：交付的是能落到 1920×1080 页面槽位里的**幻灯片视觉**，不是海报或网页。

#### B4.7 观感

阴影/发光/渐变走块上的 `effects: [{ effect: "shadow", params: {...} }]`，参数见效果目录的 `visual.effects.json`（`node <skill>/scripts/ppt.mjs paths` 的 `effectsDir`）；只覆盖需要改的键。

### B4.8 验收

- **DSH 插件里**：导出的只是交付物，**验收看工作台**——点开创作 → 文件页「预览播放」或右上「放映」，逐页看入场动画与转场；←/→ 可以逐步触发动画并重播，Esc 退出。
- **其他平台（没有工作台）**：改完运行 `node <skill>/scripts/ppt.mjs check <creationId>`（格式、效果 id、引用基础检查）；要检查视觉/动画，只能导出 `.pptx` 后由人工用 PowerPoint / LibreOffice 打开查看；不要用 PowerPoint 自动化去改内容。

### B4.9 只改 JSON，不碰 PowerPoint

不要打开/自动化 PowerPoint、Keynote、WPS（也不要用 COM、AppleScript、GUI 自动化或截图冒充编辑）。所有修改都落在 `creations/<id>/deck/slides/*.json`；`.pptx` 只由导出管线生成（`node <skill>/scripts/ppt.mjs export <creationId>`、DSH 的 `dsh_ppt_export` 或面板「导出 PPTX」）。用户说「在 PPT 里改」时，向他解释我们是改结构 JSON 再导出。

### B5. 校验

1. 结构：每页 JSON 可解析、`blocks` 非空、`id` 在页内唯一、`timeline.target` 都能在本页找到；
2. 文件：`structure.json` 的每个 `file` 都存在、`media/` 引用都存在；
3. 内容：文本没溢出（按字号与文本框宽度估算）、数字口径统一、没有残留占位词；
4. 运行 `node <skill>/scripts/ppt.mjs check <creationId>`（内部调用 CLI `pptx2html check --definitions …`；CLI 不可用时只做基础检查）。

### B6. 输出到创作目录（导出按需）

- 输出位置就是 `creations/<creationId>/`（B4 已创建）；DSH 插件里面板「我的创作」会立刻出现，工作台能打开就是完成；其他平台以目录、`check` 结果与人工查看导出件为准；
- **默认不导出**：只有用户明确要 `.pptx` 文件时才执行下面的导出；
- 用户要文件时导出原生 pptx：

```bash
node <skill>/scripts/ppt.mjs export "<creationId>" [--out <path>] [--workspace <dir>]
# → { ok: true, out, mode: "cloned", pages: N, texts, images, charts, warnings: [...] }
```

DSH 里等价调用 `dsh_ppt_export({ creationId: "<creationId>" })`（或面板「导出 PPTX」）。

- `warnings` 必须转述给用户（长文本溢出、找不到对应形状等）；
- `--out` 相对工作区解析（也可给绝对路径）；默认输出 `<creation>/<creationId>.pptx`。

### B7. 回复与迭代

- 汇报：模板名/ID、成品名、页数、`creations/<id>/` 目录、pptx 路径、warnings；
- 用户要改：继续改**同一个 creation** 的 `slides/*.json`，改完重新导出（`node <skill>/scripts/ppt.mjs export <creationId>` / DSH 的 `dsh_ppt_export`）；不要为每次修改新建创作；
- 用户要换模板重做：新建一个 creation，不要覆盖旧的。

### B8. 自检清单

```
- [ ] 模板 ID 已确认，且 source: true（要 pptx 时）
- [ ] 改的是 creations/<id>/deck，不是 templates/<id>
- [ ] 已有母版形状只改 runs/图片，未动 style/box；确需新增块时知道它会被插入且在被保留母版对象之上
- [ ] 图片用同名覆盖 media/，src 只有文件名
- [ ] 页数变化时 structure.json 的 pages / file / index 全部对齐
- [ ] effect id 全部存在于效果目录
- [ ] meta.json 的 pages 与 structure.json 一致（导出也会同步）
- [ ] `ppt.mjs check <creationId>` 通过
- [ ] 导出成功，warnings 已转述
```
