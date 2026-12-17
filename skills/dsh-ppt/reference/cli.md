# 工作区助手与原生 CLI

本 skill 自带 `scripts/ppt.mjs`：它把 DSH 插件里的 `dsh_ppt_*` 工具能力（列目录、导入模板、建创作、导出 PPTX、校验）做成不依赖 DSH 宿主的命令行，DSH 与其他 Agent 平台通用。底层仍然只有一条 `.pptx` 管线——C# 原生 CLI `pptx2html`（唯一写 `.pptx` 的地方）。

> 下文的 `<skill>` 是本 `SKILL.md` 所在目录（平台安装后通常是 `.agents/skills/dsh-ppt`、`~/.claude/skills/dsh-ppt` 等；DSH 插件里是 `<插件目录>/skills/dsh-ppt`）。`<workspace>` 是用户工作区（默认当前目录，或 `--workspace` / 环境变量 `DSH_PPT_WORKSPACE`）。

## 1. 前置条件

- **Node.js ≥ 18**（脚本只用内置模块；Windows 下会按 GBK 解码 CLI 输出）。
- **原生 CLI `pptx2html`**（导出/导入/校验需要）。`scripts/ppt.mjs` 按以下顺序查找，`node <skill>/scripts/ppt.mjs cli` 会打印实际命中的路径：

  1. `--cli <path>`（本命令的选项）；
  2. 环境变量 `DSH_PPT_CLI` / `PPTX2HTML_CLI`；
  3. 与本 skill 同包的 `bundled-bin/<rid>/`（仓库 checkout 或 npm 安装的 `dsh-ppt-plugin` 自带；已内置 `win-x64`、`osx-arm64`）；
  4. 项目或全局 npm 里的 `dsh-ppt-plugin` 包（`npm install -g dsh-ppt-plugin` 即可）；
  5. `PATH` 里的 `pptx2html` / `pptx2html.exe`。

  Linux / Intel Mac 没有内置二进制：用 `ppt-to-ppt` 仓库的 `PPTXToHTML.Cli` 构建，然后设置 `DSH_PPT_CLI` 或 `--cli`。其他平台也不能用错架构的二进制。

  只装 skill（例如 `npx skills add largeprob/dsh-ppt`）时不会带二进制：再执行 `npm install -g dsh-ppt-plugin`，或者把本 skill 软链到仓库 checkout 的 `skills/dsh-ppt`（`../../bundled-bin` 会命中）。

## 2. 工作区布局

所有命令都以工作区为根，路径来自 `<workspace>/.dsh-ppt/dirs.json`（与 DSH 插件完全同一格式，两个环境可以交替使用同一份创作）：

```
<workspace>/
├── .dsh-ppt/dirs.json                 # 解析后的绝对路径缓存（脚本自动维护，不要手改）
└── dsh-ppt-out/                       # 默认 root，可在设置/init 里改
    ├── templates/<id>/                # 模板包（只读）：structure.json + slides/ + design/ + assets/design/ + source.pptx (+ media/)
    └── creations/<id>/                # 一个创作 = 一次任务的基础目录
        ├── deck/                      # 成品：structure.json + slides/NN.json + media/ (+ source.pptx、assets/design/、design/ 若有)
        ├── materials/                 # 收集的素材（raw/ processed/ reference/ question-user-answer/ + materials-index.md）
        ├── design/                    # 自由模式的 HTML 设计稿（index.html + 每页截图）
        ├── temp-graph/                # 知识图谱（如果构建）
        └── meta.json                  # id / name / templateId / templateName / status / pages / createdAt / updatedAt / exportPath
```

- 默认 `templatesDir` = `dsh-ppt-out/templates`，`creationsDir` = `dsh-ppt-out/creations`；可用 `init --templates-dir <p>` / `--creations-dir <p>`（相对工作区或绝对路径）修改并写入 manifest。
- `templates/<id>/` 只读；所有修改写进 `creations/<id>/deck/`。
- 生成物只放 `<creation>/` 里（`deck/`、`materials/`、`design/`、`temp-graph/`、`meta.json`）。

## 3. 命令

所有命令都输出 JSON 到 stdout；失败输出 `{"ok":false,"error":"..."}` 并退出 1。`--json` 可加（始终是 JSON）。

### `paths` — 环境与路径速查

```bash
node <skill>/scripts/ppt.mjs paths [--workspace <dir>]
```

返回示例：

```json
{
  "ok": true,
  "workspace": "C:/proj",
  "skill": "C:/proj/.agents/skills/dsh-ppt",
  "scripts": "C:/proj/.agents/skills/dsh-ppt/scripts",
  "plugin": "C:/Users/me/AppData/Roaming/npm/node_modules/dsh-ppt-plugin",
  "rid": "win-x64",
  "cli": "C:/Users/me/AppData/Roaming/npm/node_modules/dsh-ppt-plugin/bundled-bin/win-x64/pptx2html.exe",
  "cliSource": "global:...",
  "dirs": { "root": "C:/proj", "templates": "C:/proj/dsh-ppt-out/templates", "creations": "C:/proj/dsh-ppt-out/creations" },
  "manifest": "C:/proj/.dsh-ppt/dirs.json",
  "modelDocs": "C:/Users/me/.../bundled-bin/win-x64/data/design",
  "effectsDir": "C:/Users/me/.../resources/dbjson"
}
```

- `modelDocs`：deck JSON 字段完整文档（`deck.model.md`、`block.model.md`、`content.*.model.md`、`geom.model.md`、`paint.model.md`、`effect-use.model.md`）。写 deck JSON 前先读它；导入过模板时也可直接读模板包里的 `design/` 目录。
- `effectsDir`：效果目录 `animations.effects.json`（入场动画/转场 id）与 `visual.effects.json`（观感参数）。
- 两个目录随 `dsh-ppt-plugin` / CLI 分发；为 `null` 说明当前环境只有 skill、没有安装插件包（见「前置条件」）。

### `templates` — 列模板与创作

```bash
node <skill>/scripts/ppt.mjs templates [--workspace <dir>]
```

等价于 DSH 的 `dsh_ppt_templates`：确保目录存在、重建 manifest，返回：

```json
{
  "ok": true,
  "workspace": "C:/proj",
  "dirs": { "root": "C:/proj", "templates": "C:/proj/dsh-ppt-out/templates", "creations": "C:/proj/dsh-ppt-out/creations" },
  "manifest": "C:/proj/.dsh-ppt/dirs.json",
  "templates": [{ "id": "蓝白色简洁…", "name": "蓝白色简洁…", "pages": 15, "bytes": 123456, "updatedAt": "…", "source": true }],
  "creations": [{ "id": "我的答辩", "name": "我的答辩", "templateId": "蓝白色简洁…", "status": "draft", "pages": 15, "updatedAt": "…", "exportPath": null }]
}
```

只有 `source: true` 的模板可导出 `.pptx`（模板包里有 `source.pptx`）。

### `import <deck.pptx>` — 把 `.pptx` 导入为模板包

```bash
node <skill>/scripts/ppt.mjs import ./input/template.pptx --name "我的模板" [--workspace <dir>]
```

调用 CLI `pptx2html template <pptx> -o <templates>/<id> --name <name> --json`，写 `meta.json`，返回 `{ ok, id, name, dir, pages, blocks }`。`id` 是按名字生成的 slug（冲突时追加 `-2`、`-3`…），之后 `create` 用它。

### `create <templateId> --name <name>` — 从模板建创作

```bash
node <skill>/scripts/ppt.mjs create "我的模板" --name "2026 年度汇报" [--workspace <dir>]
```

等价于 `dsh_ppt_create`：把整个模板包复制到 `<creations>/<slug>/deck/`，写 `meta.json`（`templateId`、`templateName`、`status: "draft"`、`pages`），创建 `materials/` 子目录与 `materials-index.md`，返回：

```json
{ "ok": true, "id": "2026-年度汇报", "dir": "<creation>", "deckDir": "<creation>/deck", "creation": { "id": "…", "name": "…", "templateId": "…", "status": "draft", "pages": 15, "updatedAt": "…" } }
```

之后**只改这个 `deck/` 副本**。

### `freeform --name <name>` — 自由模式建创作

```bash
node <skill>/scripts/ppt.mjs freeform --name "新品发布会" [--workspace <dir>]
```

创建 `<creations>/<slug>/{deck,design,temp-graph,materials}` 与 `meta.json`（`templateId: null`、`templateName: "自由设计"`、`pages: 0`），返回 `id`、`dir`、`deckDir`、`designDir`、`materialsDir`。没有任何模板；直接按 `reference/freedom-mode.md` 写 `deck/structure.json` 与 `deck/slides/NN.json`、`deck/media/`，写 `design/index.html`。

### `export [<creationId|creationDir>] [--out <file>] [--pages 1,3]` — 导出原生 `.pptx`

```bash
node <skill>/scripts/ppt.mjs export "2026-年度汇报" [--out out/2026.pptx] [--pages 1,3] [--workspace <dir>]
node <skill>/scripts/ppt.mjs export ./dsh-ppt-out/creations/2026-年度汇报 --out out/2026.pptx
```

等价于 `dsh_ppt_export`：调用 CLI `pptx2html pptx <creationDir> -o <out> --json`，成功后把 `meta.json` 的 `status` 置为 `exported`、写 `exportPath` 与 `pages`。返回 CLI 的 JSON：

```json
{ "ok": true, "out": "…/2026-年度汇报.pptx", "mode": "cloned", "pages": 15, "texts": 180, "images": 12, "charts": 2, "warnings": [], "deck": "…/deck" }
```

- `mode: "cloned"` = 模板模式（有 `source.pptx`，克隆母版/版式/主题后按块回写）；`mode: "built"` = 自由模式（按 deck JSON 直接构建，支持任意画布比例）。
- 不传 `--out` 时输出 `<creation>/<id>.pptx`；相对 `--out` 相对于工作区解析。
- `warnings` 必须转述给用户（近似项、缺图、长文本等）。

### `check [<creationId|creationDir>]` — 校验 deck

```bash
node <skill>/scripts/ppt.mjs check "2026-年度汇报" [--workspace <dir>]
```

- 内置基础检查：`structure.json`/每页 JSON 可解析、`blocks` 非空、页内 `id` 唯一、`timeline.target` 命中本页 block、`media/`（及模板的 `assets/design/`）引用的文件存在（缺失记 warning）。
- 同时调用 CLI `pptx2html check <deck> --definitions <effectsDir>`（按模型校验字段、效果 id；输出在 `cli.output`）。CLI 不可用时 `cli.available: false`，仍返回基础检查结果。
- 返回 `{ ok, deck, errors, warnings, cli: { available, ok, output } }`。

### `init` / `cli`

- `init [--templates-dir <p>] [--creations-dir <p>]`：只建目录并写 manifest，返回 `dirs`。
- `cli`：`{ ok, cli, source, rid }`——当前会执行的 `pptx2html` 路径。

## 4. 直接调用 `pptx2html`（可选）

`ppt.mjs` 只是薄封装；需要更底层命令时用 `node <skill>/scripts/ppt.mjs cli` 拿到路径后直接运行（或 `DSH_PPT_CLI`）：

```bash
pptx2html template <deck.pptx> -o <templates>/<id> --name "<名称>" --json
pptx2html pptx     <creation-dir> -o <out.pptx> [--pages 1,3] --json
pptx2html check    <deck-dir> --definitions <effectsDir>
pptx2html parse    <deck.pptx> -o structure.json
pptx2html --help
```

`pptx2html` 的 JSON 输出与上面 `import` / `export` 的返回一致；`pptx` 命令同时接受「创作目录（含 `deck/`）」或「deck 目录」——两者都会自动识别 `<creation>/source.pptx` 或 `deck/source.pptx`（有则 `cloned`，无则 `built`）。**所有 `.pptx` 都由它生成**，不要手写或改 `.pptx`。

## 5. 平台与工作台差异

| 能力 | DSH 插件 | 其他 Agent Skills 平台 |
|---|---|---|
| Skill 注册 | 插件安装后自动注册 `dsh-ppt`、`screenshot-to-html` | `npx skills add largeprob/dsh-ppt` / 手动放进平台 skills 目录 |
| 工具 | `dsh_ppt_templates` / `dsh_ppt_import` / `dsh_ppt_create` / `dsh_ppt_export` | `node <skill>/scripts/ppt.mjs ...` |
| 工作区路径 | 同左（manifest 共用） | 同左（manifest 共用） |
| 可视化预览 / 工作台编辑 | DSH-PPT 右侧栏工作台（预览播放、放映、ChartInspector 等） | 无工作台：自由模式看 `design/index.html`；模板模式/最终效果导出 `.pptx` 后由人工打开查看（不要自动化改） |
| 导出 | 工作台按钮 / `dsh_ppt_export` | `ppt.mjs export` |

在 DSH 中用 `ppt.mjs` 同样可行（它会用插件自带的 `bundled-bin`），两种方式共享同一份 `dirs.json` 和 `dsh-ppt-out/`；在其他平台建的创作也可以拿到 DSH 插件的工作台里打开预览。
