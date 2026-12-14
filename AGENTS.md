# AGENTS.md — dsh-ppt 插件

DSH 右侧栏插件「DSH-PPT」：导入 `.pptx` 生成模板，从模板创建创作，在会话里由 `dsh-ppt` skill 填内容，最后导出原生 `.pptx`。

## 硬性约束（改动前先读）

1. **必须共用宿主 React 版本。**
   - 客户端 bundle 只能把 `react`、`react/jsx-runtime` 声明为 external，从 DSH 浏览器模块表 `require` 取得。
   - **禁止**把 `react` / `react-dom` 打进 bundle，禁止 `createRoot` 自挂载（island），禁止任何“自带 React”的方案。
   - 原因：slot body 由宿主 React 树渲染，并注入 `useSessions` / `useTabInfo` 等宿主 hook。第二份 React 会让这些 hook 触发 `Invalid hook call`，同时丢失宿主 context 与事件/焦点语义。
   - 因此：**不要引入要求更高 React 版本的路由库**。需要页面切换时用普通 state；确需路由时先确认宿主 React 版本，或换 version-agnostic 的实现。
2. **不开新端口。** 所有面板请求走宿主已有的 `ctx.webServer`（`/dsh-ppt/api/*`，同源）。不要另起 HTTP 服务，不要拉起 `pptx2html-api`。
3. **不手改 profile。** 安装/启用走 `plugin_manager` 或用户在 **Plugins** 里操作；不要编辑 `~/.dsh/profiles/*/package.json` 或 `cordis.patch.yml`。
4. **Host 负责文件与进程**：目录读写、路径越界校验、`pptx2html` 子进程都在 `src/host`；Client 只渲染状态并发请求。

## 目录结构

```
plugin/dsh-ppt/
├── src/host/            # Host 插件：index / routes / tools / skill / cli / store
├── src/client/          # Client 插件：注册右侧 guide 标签、正文槽、标题槽
├── admin/app/           # 管理端 UI（React，跑在宿主 React 上）
├── admin/workspace/     # 从 web/ 移植的完整工作台（SlideView/ElementView/Inspector/Ribbon/Presenter）
├── resources/dbjson/    # 效果目录（/dsh-ppt/api/effects 读取）
├── bundled-bin/win-x64/ # AOT CLI + data/design + profiles
├── resources/skills/    # 内置 skills：每个子目录一个 SKILL.md（自动发现，可放多个）
├── lib/                 # tsdown 构建产物（不手改）
├── cordis.patch.yml
└── tsdown.config.ts
```

## 构建与检查

```powershell
cd plugin/dsh-ppt
npm install
npx tsc --noEmit      # 类型检查
npx tsdown            # 构建 lib/index.js + lib/client.js
```

- 构建后确认 `lib/client.js` 的 `require(...)` 只有 `react` 与 `react/jsx-runtime`；出现其它宿主包说明 external 配置被改坏。
- 面板插图由 `scripts/gen-assets.mjs` 在构建前内联成 data URL（`admin/app/assets.generated.ts`），**不要**为图片新增 HTTP 路由：之前的 `/dsh-ppt/api/asset` 在面板里取不到图，导致整个 UI 都是破图。
- 进入动画 `IntroOverlay` + `intro.css` 从参考稿移植：鲸鱼 sprite（`breach-sheet.png`，12 列 × 137 帧）画在 canvas 上，4.7s 自动结束、0.78s 淡出，用 `sessionStorage` 保证每个浏览器会话只播一次；遮罩是 `.aip` 内的 `absolute`，不要改成 `fixed`。
- 客户端产物格式固定为 `window.__ModuleLoader__.load({ id: "<package.json 的 name>", factory })`，由 tsdown 的 banner/footer 生成；**id 必须等于包名**（宿主按包名注册/校验模块），改包名后重新构建即自动跟随，不要手写 `dsh-ppt`。

## 数据与接口

- 默认目录：`<workspace>/dsh-ppt-out/templates/<id>/` 与 `<workspace>/dsh-ppt-out/creations/<id>/deck/`。
- 模板包：`structure.json` + `slides/*.json` + `design/*.md` + `assets/design/*` + `source.pptx`。
- 技能发现：`src/host/skill.ts` 扫描 `resources/skills/*/SKILL.md`，每个目录注册为一个 skill（`dsh-ppt`、`screenshot-to-html` 等）；`APPENDICES` 只给需要附加工作流的 skill 加段落。
- 目录缓存：`/state`、`dsh_ppt_templates`、保存设置都会把解析后的路径写入 `<workspace>/.dsh-ppt/dirs.json`（`workspace/root/templates/creations` + 配置相对值）；skill 读这个文件或调工具拿路径，**不要**在 skill 里硬编码 `dsh-ppt-out/...`。
- 自由模式与辅助视觉必须从 `resources/skills/dsh-ppt/tels/配色/`（38 组色卡：绿色系 12、渐变系 8、商务系 9、校园系 9）与 `resources/skills/dsh-ppt/tels/排版/`（66 个自包含 HTML 骨架：01–15 由原参考图转换、16–65 新增 50 种；`index.html` 可预览，骨架由 `scripts/gen-layout-skeletons.mjs` 生成）挑参考图交给 `screenshot-to-html` 融合，并在简报里强调关键词「质感」；两目录的清单都在各自 README 里。最终产物始终是 HTML 幻灯片（1920×1080 页面），不是海报/落地页。
- `dsh-ppt` 的 SKILL.md 只保留入口与模式索引；A（自由设计）/ B（套模板）详细流程分别在 `resources/skills/dsh-ppt/reference/freedom-mode.md` 与 `template-mode.md`，改流程改这两份。
- 同源路由：`state / import / creation / export / ask / deck / delete / cover / browse / template/structure / template/media / effects / update / settings`，全部在 `src/host/routes.ts`。
- 工作台（`admin/workspace/`）是 `web/app` 的移植：组件与 `lib/{structure,editor,animations,fonts}` 从 web 复制，`app.css` + `editor.css` 用前缀器作用域到 `.dsh-ppt-workspace`，**不要**直接 import web 的原始 CSS（含 `@import "tailwindcss"`）。
- 顶栏与 ribbon 的产品化视觉在 `admin/workspace/chrome.css`（在 `editor.css` 之后引入，用更高特异性覆盖）；文件页的「导出结构包 / 导出模板」已从 Ribbon 移除。
- 工作台数据走 `template/structure`（GET 组装 index+pages，PUT 拆回 slides）、`template/media`（读写模板 `media/`）、`effects`（打包的 dbjson）。
- `browse` 只列出工作区内的子目录（`workspace` + 相对 `path`，越界拒绝），供设置的「更改路径」模态框使用。
- `cover` 返回首页 JSON（canvas + blocks + 引用图片的 data URL），面板用 DOM 渲染模板/创作的真实封面；不要改成嵌套 SVG。`page` 参数可选（1 基），模板工作台的页缩略图靠它逐页取。
- 模板卡片展示真实元数据（名称/页数/体积/更新时间/是否含母版），点击卡片进入 `TemplateWorkspace`（返回、页列表缩略图、大图预览、使用此模板、删除）。「我的创作」卡片同样可点开工作台：`DeckWorkspace kind="creation"`，工作台 api/media 会带 `&kind=creation`，Host 路由据此读 `creations/<id>/deck`。
- 「我的创作 → 立即创建」与模板卡片「→ 使用此模板」都用宿主注入的标准 prop `inputActions` 往对话框写 skill 指令（优先 `captureInsertion()+insertText()`，否则 `setDraft()`）：前者 `/dsh-ppt 帮我创建PPT`，后者 `/dsh-ppt 使用此模板来创建 PPT` + `模板 ID：<id>`；取不到 `inputActions` 时退化为提示用户手动输入。slot body 必须把该 prop 透传给 `AdminApp`。
- 工作台放映：Presenter 用页级 timeline 步进机（withSlide 自动、onClick/withPrevious/afterPrevious 逐步），←/→ 可回退并重播；**隐藏步不能提前挂动画类**，否则 click 触发时动画已播完（SlideView/ElementView 只在 hidden=false 时挂 el-anim）。
- 自由模式导出（src/host/pptx-build.ts）必须满足 PowerPoint 的包形状，否则 OpenXmlValidator 0 错也会弹修复框：[Content_Types].xml 必须是 ZIP 第一个条目、所有条目用 DEFLATE、每页都要有指向 slideLayout1.xml 的 rels、presProps/viewProps/tableStyles/docProps(core+app) 齐全、presentation 里有 theme/presProps/viewProps/tableStyles 关系与 p:defaultTextStyle。改完导出一份真实 deck 后跑 
pm run verify:pptx -- <file>；不要用 store 方式打包。
- 导出有两条管线：有 `source.pptx` 时走 CLI 克隆回填；没有母版（自由模式）时走 `src/host/pptx-build.ts` 从 deck JSON 直接构建原生 pptx（文字/纯色形状/图片/纯色背景/图表；渐变与特效退化为纯色并返回 warnings）。两条都在 `/export` 与 `dsh_ppt_export` 里。
- 图表：deck JSON 的 content layer `{"type":"chart","option":{…ECharts…}}`，浏览器端 `admin/workspace/components/ChartView.tsx` + `admin/workspace/lib/echarts.ts` 用 SVG 渲染；自由模式导出由 `src/host/chart-render.ts` 用 ECharts SSR 渲染成 `ppt/media/chartN.svg` 并以 `p:pic` 嵌入（PowerPoint 2016+）。模板模式导出克隆 source.pptx，**不会**包含新增图表块。图表配置/限制见 `resources/skills/dsh-ppt/reference/echarts-charts.md`，一切以 ECharts 官网文档为准。新增图表类型要同时在 client 与 host 两份注册表里注册。
- 读 deck/meta 的 JSON 时要剥掉 UTF-8 BOM（PowerShell 写出的文件可能带 BOM）。
- skill 明确禁止任何 PowerPoint/WPS/Keynote 自动化：所有修改只落在 `slides/*.json`，.pptx 只由导出生成。
- `update` 路由比较本地 `package.json` 版本与 `api.github.com/repos/largeprob/dsh-ppt/releases/latest`（8s 超时、10 分钟缓存），只做“发现”，不自动改 profile。
- 所有路径参数必须经 `inside(root, path)` 校验，拒绝越界。

## CLI 契约

```powershell
pptx2html template <deck.pptx|deck-dir> -o <out-dir> [--name <名称>] [--json]
pptx2html pptx     <creation-dir> -o <out.pptx> [--pages 1,3] [--json]
```

Host 解析 `--json` 的 stdout；stderr 只用于人读日志。

## 安装与验证

- 本地目录安装会 link 当前 checkout；替换 `lib/` 后需要重启 DSH 才加载新的模块代。
- 启用后检查：右侧 guide 出现 **DSH-PPT**；面板能列出模板/创作；导入 `.pptx` 成功；导出 `.pptx` 可被 PowerPoint 打开。
- 面板空白时先看 Console：slot 边界会吞掉渲染异常；组件内已加 ErrorBoundary，正常应显示红色错误文案。

## 已知限制

- 模板导出是「克隆 `source.pptx` + 替换文字/图片」：不新增母版里没有的形状，不重写动画，长文本可能溢出（以 warnings 返回）。自由模式导出走 JSON 构建器：不支持渐变/阴影/特效（退化为纯色或忽略，返回 warnings），不写动画。
- 页数多于模板时复制最后一个源页；少于模板时裁剪页序。
