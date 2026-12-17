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
go2ppt/
├── dsh-ppt/             # 本插件（下面的目录结构都相对这里）
└── ppt-to-ppt/          # .NET 解决方案：唯一写 .pptx 的地方（AOT CLI + Core 图表/构建器）
plugin/dsh-ppt/
├── src/host/            # Host 插件：index / routes / tools / skill / cli / store
├── src/client/          # Client 插件：注册右侧 guide 标签、正文槽、标题槽
├── admin/app/           # 管理端 UI（React，跑在宿主 React 上）
├── admin/workspace/     # 从 web/ 移植的完整工作台（SlideView/ElementView/Inspector/ChartInspector/Ribbon/Presenter）
├── resources/dbjson/    # 效果目录（/dsh-ppt/api/effects 读取）
├── bundled-bin/win-x64/ # AOT CLI + data/design + profiles（由 ppt-to-ppt 发布产出）
├── skills/              # Agent Skills 标准技能（根层单一份来源；DSH 插件与其他平台共用）：
│                        # dsh-ppt/（总入口）、screenshot-to-html/（自由模式视觉）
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

# 改了 ppt-to-ppt 里的 C#（图表/构建器/CLI）后：
cd ..\ppt-to-ppt
dotnet build PPTXToHTML.slnx
dotnet test  PPTXToHTML.slnx          # 含 Conformance：对导出的 pptx 跑 OpenXmlValidator
cd ..\dsh-ppt
node scripts/publish-cli.mjs --project ../ppt-to-ppt/src/PPTXToHTML.Cli/PPTXToHTML.Cli.csproj --rid win-x64
node scripts/verify-pptx.mjs <导出的.pptx>
# 真正的验收：用装好的 PowerPoint 打开一次（Windows + Office）
powershell -NoProfile -File scripts/smoke-pptx-open.ps1 -Path <导出的.pptx> -ExpectSlides 4 -ExpectCharts 7
```

- 构建后确认 `lib/client.js` 的 `require(...)` 只有 `react` 与 `react/jsx-runtime`；出现其它宿主包说明 external 配置被改坏。`lib/index.js` 里不应再出现 `echarts` / `zrender`（导出不再在 Node 侧渲染图表）。
- `publish-cli.mjs` 会用 `dotnet publish -p:PublishAot=true` 覆盖 `bundled-bin/<rid>/`，并在结束时删除插件目录下的 `.tmp/`——不要把测试样本放那里。macOS 的二进制只能在 macOS 上发布（NativeAOT 不能跨 OS 编译）。
- 面板插图由 `scripts/gen-assets.mjs` 在构建前内联成 data URL（`admin/app/assets.generated.ts`），**不要**为图片新增 HTTP 路由：之前的 `/dsh-ppt/api/asset` 在面板里取不到图，导致整个 UI 都是破图。
- 进入动画 `IntroOverlay` + `intro.css` 从参考稿移植：鲸鱼 sprite（`breach-sheet.png`，12 列 × 137 帧）画在 canvas 上，4.7s 自动结束、0.78s 淡出，用 `sessionStorage` 保证每个浏览器会话只播一次；遮罩是 `.aip` 内的 `absolute`，不要改成 `fixed`。
- 客户端产物格式固定为 `window.__ModuleLoader__.load({ id: "<package.json 的 name>", factory })`，由 tsdown 的 banner/footer 生成；**id 必须等于包名**（宿主按包名注册/校验模块），改包名后重新构建即自动跟随，不要手写 `dsh-ppt`。

## 数据与接口

- 默认目录：`<workspace>/dsh-ppt-out/templates/<id>/` 与 `<workspace>/dsh-ppt-out/creations/<id>/deck/`。
- 模板包：`structure.json` + `slides/*.json` + `design/*.md` + `assets/design/*` + `source.pptx`。
- 技能发现：`src/host/skill.ts` 扫描根层 `skills/*/SKILL.md`，每个目录注册为一个 skill（`dsh-ppt`、`screenshot-to-html` 等）；`APPENDICES` 只给需要附加工作流的 skill 加段落。`skills/` 同时是 Agent Skills 标准的对外分发目录（其他 Agent 平台通过 `npx skills add` 或复制/软链安装）；`skills/dsh-ppt/scripts/ppt.mjs` 是不依赖 DSH 宿主的通用工作区助手（`templates/import/create/freeform/export/check/paths`），在 DSH 与其他平台都可用，和 `dsh_ppt_*` 工具共用同一份 `.dsh-ppt/dirs.json` 与 `dsh-ppt-out/` 布局。`skills/` 只能有这一份来源，不要再建 `resources/skills` 副本。
- 目录缓存：`/state`、`dsh_ppt_templates`、保存设置都会把解析后的路径写入 `<workspace>/.dsh-ppt/dirs.json`（`workspace/root/templates/creations` + 配置相对值）；skill 读这个文件或调工具拿路径，**不要**在 skill 里硬编码 `dsh-ppt-out/...`。
- 自由模式与辅助视觉必须从 `skills/dsh-ppt/tels/配色/`（38 组色卡：绿色系 12、渐变系 8、商务系 9、校园系 9）与 `skills/dsh-ppt/tels/排版/`（66 个自包含 HTML 骨架：01–15 由原参考图转换、16–65 新增 50 种；`index.html` 可预览，骨架由 `scripts/gen-layout-skeletons.mjs` 生成）挑参考图交给 `screenshot-to-html` 融合，并在简报里强调关键词「质感」；两目录的清单都在各自 README 里。最终产物始终是 HTML 幻灯片（1920×1080 页面），不是海报/落地页。
- `dsh-ppt` 的 SKILL.md 只保留入口与模式索引；A（自由设计）/ B（套模板）详细流程分别在 `skills/dsh-ppt/reference/freedom-mode.md` 与 `template-mode.md`，改流程改这两份。`skills/dsh-ppt/reference/cli.md` 是助手脚本与 CLI 的用法；README 的「在其他 Agent 平台中使用（Agent Skills）」写清 Skill 安装方式（`npx skills add largeprob/dsh-ppt`、手动复制/软链、CLI 前置条件）。
- 同源路由：`state / import / creation / export / reveal / ask / deck / delete / cover / browse / template/structure / template/media / effects / update / settings`，全部在 `src/host/routes.ts`。
- `reveal` 供「导出成功」弹窗的「打开文件」按钮使用：浏览器不能拉起资源管理器，所以由 host `src/host/reveal.ts` 在**同一台机器**上用 `explorer.exe /select,<path>`（macOS `open -R`、Linux `xdg-open`）打开所在文件夹并选中文件；路径必须经 `inside(dirs.root, path)` 校验，越界拒绝。导出成功不再用页面内联提示，改为模态窗（`admin/app/components/ExportSuccessModal.tsx`，经 `OverlayApi` 渲染到 `.aip` 里、`.aip-main` 之外——`.aip-main` 是滚动容器且带 `container-type`，弹窗挂进去会被滚走）。
- 弹窗不要用 `autoFocus`：浏览器会给按钮画一圈黑色默认焦点框（实测很难看）；键盘可达性用 `.aip-export-actions .aip-btn:focus-visible` 的紫色外圈即可。
- `.preview/` 是开发用的可视预览脚手架（真实组件 + mock 接口，`npx tsdown --config .preview/tsdown.preview.ts` 后生成 `.preview/dist/app.js`，用无头 Chrome 打开 `.preview/app.html` 截图）；不参与打包，改 UI 时可用来先看效果。
- 工作台（`admin/workspace/`）是 `web/app` 的移植：组件与 `lib/{structure,editor,animations,fonts}` 从 web 复制，`app.css` + `editor.css` 用前缀器作用域到 `.dsh-ppt-workspace`，**不要**直接 import web 的原始 CSS（含 `@import "tailwindcss"`）。
- 顶栏与 ribbon 的产品化视觉在 `admin/workspace/chrome.css`（在 `editor.css` 之后引入，用更高特异性覆盖）；文件页的「导出结构包 / 导出模板」已从 Ribbon 移除。
- 工作台是编辑界面，只在打开模板/创作时出现：`.aip:has(.dsh-ppt-workspace)` 会把 dashboard 的 `.aip-sidebar` 收起并去掉 `.aip` 的内边距，让工作台独占右侧面板。不要再叠加第二层导航；返回箭头恢复 dashboard。顶栏统一负责返回、标题、保存状态/重试和放映，Ribbon 默认关闭（`tab = null`），文件页只保留元信息和「立即保存」，不要恢复「导入」或重复「预览播放」。
- 工作台 chrome 的中性色映射到宿主 `--dsw-alias-*`，强调色用 `var(--dsw-alias-brand-primary, #7a5cf6)`；幻灯片页本身保持白底，不要改图表默认色板或模板数据。工作台内不要新增装饰性渐变、半透明嵌套卡片或 Emoji 图标（统一用 `components/Icon.tsx`）。
- 响应式以 `.aip-main` 的容器查询为准：`<=760px` 页面栏变抽屉、Inspector 变底部 sheet，`>=1200px` Inspector 作为右侧 dock；其余宽度 Inspector 为右侧浮层。窄宽（`<1200px`）Inspector 默认收起成标题条（选中元素后先不遮画布），点「展开」才显示字段；宽屏 dock 强制展开并隐藏「展开/收起」。`fit()` 用 `ResizeObserver` 监听 stage（border-box），并动态计算舞台留白，不要退回固定 96px 或只在 `window.resize` 时重算。
- 工作台编辑有 700ms 防抖保存；离开工作台时卸载清理会把待保存的 deck 立即发出（不调用 setState）。不要把这段回退成只 `clearTimeout`，否则最后一次修改会静默丢失。
- 工作台专用预览：`npx tsdown --config .preview/tsdown.workspace.ts` 后用无头 Chrome 打开 `.preview/workspace.html`，可加 `?select=1&expand=1&ribbon=home&theme=dark` 或 `?page=7&select=chart&expand=1` 检查 Inspector/Ribbon/主题；这是布局预览，不替代已安装插件的真机验证。
- 工作台数据走 `template/structure`（GET 组装 index+pages，PUT 拆回 slides）、`template/media`（读写模板 `media/`）、`effects`（打包的 dbjson）。
- `browse` 只列出工作区内的子目录（`workspace` + 相对 `path`，越界拒绝），供设置的「更改路径」模态框使用。
- `cover` 返回首页 JSON（canvas + blocks + 引用图片的 data URL），面板用 DOM 渲染模板/创作的真实封面；不要改成嵌套 SVG。`page` 参数可选（1 基），模板工作台的页缩略图靠它逐页取。
- 模板卡片展示真实元数据（名称/页数/体积/更新时间/是否含母版），点击卡片进入 `TemplateWorkspace`（返回、页列表缩略图、大图预览、使用此模板、删除）。「我的创作」卡片同样可点开工作台：`DeckWorkspace kind="creation"`，工作台 api/media 会带 `&kind=creation`，Host 路由据此读 `creations/<id>/deck`。
- 「我的创作 → 立即创建」与模板卡片「→ 使用此模板」都用宿主注入的标准 prop `inputActions` 往对话框写 skill 指令（优先 `captureInsertion()+insertText()`，否则 `setDraft()`）：前者 `/dsh-ppt 帮我创建PPT`，后者 `/dsh-ppt 使用此模板来创建 PPT` + `模板 ID：<id>`；取不到 `inputActions` 时退化为提示用户手动输入。slot body 必须把该 prop 透传给 `AdminApp`。
- 工作台放映：Presenter 用页级 timeline 步进机（withSlide 自动、onClick/withPrevious/afterPrevious 逐步），←/→ 可回退并重播；**隐藏步不能提前挂动画类**，否则 click 触发时动画已播完（SlideView/ElementView 只在 hidden=false 时挂 el-anim）。
- 自由模式构建在 C#（`ppt-to-ppt/src/PPTXToHTML.Core/Pptx/FreeformWriter.cs`）里，必须满足 PowerPoint 的包形状，否则 OpenXmlValidator 0 错也会弹修复框：`[Content_Types].xml` 必须是 ZIP 第一个条目、所有条目用 DEFLATE、每页都要有指向 slideLayout1.xml 的 rels、presProps/viewProps/tableStyles/docProps(core+app) 齐全、presentation 里有 theme/presProps/viewProps/tableStyles 关系与 p:defaultTextStyle。改完导出一份真实 deck 后跑 `node scripts/verify-pptx.mjs <file>`，并在 `ppt-to-ppt` 里跑 `dotnet test`（Conformance 项目会跑 OpenXmlValidator）。
- **导出只有一条管线，全部在 C# CLI 里**：有 `source.pptx` 时克隆回填，没有时按 deck JSON 构建。自由模式由 `Pptx/Drawing/` 的共享写回模块构建：文字完整样式级联（字号/字体/字距/下划线/删除线/段距/缩进/内边距/换行/自动缩放）、纯色/渐变/图片/图案填充、描边（虚线/端点/连接/箭头）、预设几何与 SVG 路径、旋转/翻转、alpha、观感效果（阴影/发光/渐变）、图片、组合、原生图表、页切换、入场动画、视频嵌入。模板模式按块 id 就地改写克隆形状的 xfrm/几何/填充/描边/效果/文本，删除 deck 里已删掉的块，把新增块（形状/文字/图片/图表）插到块序位置，并重写切换与动画（`SlideAssets`/`Drawing` 与自由模式共用）。插件侧 `/export` 与 `dsh_ppt_export` 只做「找 CLI → 传路径 → 透传 `mode/pages/texts/images/charts/warnings`」，**不要**再在 `src/host` 里加任何 .pptx 构建或 ECharts SSR 代码（`pptx-build.ts` / `chart-render.ts` 已删除，宿主 bundle 不再打包 echarts）。
- 图表：deck JSON 的 content layer `{"type":"chart","option":{…ECharts…}}`，浏览器端 `admin/workspace/components/ChartView.tsx` + `admin/workspace/lib/echarts.ts` 用 SVG 渲染；导出由 C# 的 `Charts/NativeChart.cs` 把同一份 option 写成**原生可编辑图表**（`ppt/charts/chartN.xml` + 内嵌 xlsx + `p:graphicFrame`）：bar/line/area/pie/doughnut/scatter/radar 直连 DrawingML，gauge/funnel 用环形图/条形图近似并返回 warning。数据支持 `[x,y]` 点、对象数据、逐点颜色、逐点自定义标签、百分比格式、ECharts 默认色板、轴名/轴样式、markLine 参考线叠加、step/类目轴 scatter、图例默认仅在有图例时输出。工作台选中图表块时 `ChartInspector.tsx` 按 series 类型给出可编辑项（数据表/标题/图例/坐标轴/数据标签/配色/类型专属 + 原始 JSON 兜底）。新增图表类型要同时改 client 的 `admin/workspace/lib/echarts.ts`、工作台的 `lib/chart-option.ts` 与 C# 的 `Charts/ChartSpec.cs`。图表约定见 `skills/dsh-ppt/reference/echarts-charts.md`，一切以 ECharts 官网文档为准。
- **PowerPoint 的打开闸门比 schema 严。** `OpenXmlValidator` 0 错、`verify-pptx.mjs` 全绿的文件，PowerPoint 仍可能弹「发现问题，可尝试修复」——本轮就栽在 `c:dLbls` 里的 `c:dLblPos`：pie / doughnut / area / radar 一旦带上它就打不开（官方 schema 允许，PowerPoint 自己也不写），只有 bar / line / scatter / 条形近似 funnel 能用。写这类「规范允许但 PowerPoint 不认」的元素前，先 `scripts/smoke-pptx-open.ps1` 真开一次，别只信 validator。同类坑还包括：`[Content_Types].xml` 必须是首条、饼图标签不要额外塞 `dLblPos`、`p:xfrm` 的 `off/ext` 属于 `a:` 命名空间。
- 读 deck/meta 的 JSON 时要剥掉 UTF-8 BOM（PowerShell 写出的文件可能带 BOM）。
- skill 明确禁止任何 PowerPoint/WPS/Keynote 自动化：所有修改只落在 `slides/*.json`，.pptx 只由导出生成。
- `update` 路由比较本地 `package.json` 版本与 `api.github.com/repos/largeprob/dsh-ppt/releases/latest`（8s 超时、10 分钟缓存），只做“发现”，不自动改 profile。
- 所有路径参数必须经 `inside(root, path)` 校验，拒绝越界。

## CLI 契约

```powershell
pptx2html template <deck.pptx|deck-dir> -o <out-dir> [--name <名称>] [--json]
pptx2html pptx     <creation-dir> -o <out.pptx> [--pages 1,3] [--json]
```

Host 解析 `--json` 的 stdout；stderr 只用于人读日志。`pptx` 的 JSON 现在返回
`{ ok, out, mode: "cloned"|"built", pages, texts, images, charts, warnings }`——`mode` 由 CLI 决定
（有 `source.pptx` 为 `cloned`，否则 `built`），插件不再自己判断走哪条路。

## 安装与验证

- 本地目录安装会 link 当前 checkout；替换 `lib/` 后需要重启 DSH 才加载新的模块代。
- 启用后检查：右侧 guide 出现 **DSH-PPT**；面板能列出模板/创作；导入 `.pptx` 成功；导出 `.pptx` 可被 PowerPoint 打开。
- 面板空白时先看 Console：slot 边界会吞掉渲染异常；组件内已加 ErrorBoundary，正常应显示红色错误文案。

## 已知限制

- 导出近似项（会写进 `warnings`，不静默丢）：图案填充按无填充；页面背景图片/图案按白色；阴影 `spread` 忽略；图表圆角柱 `borderRadius` 忽略；`fly` 的 `distance`、`zoom` 的 `scale`、缓动曲线不写入（PowerPoint 使用自身预设）；`spin` 以旋转+淡入近似；视频自动播放/循环/裁剪需在 PowerPoint 里手动设置（点击可播放）；整块 `alpha` 通过颜色 alpha 与 `a:alphaModFix` 近似（图表不能整块淡入）；没有海报图的视频使用透明占位图。
- 模板模式的边界：母版里 deck 未建模的对象（SmartArt、3D、extLst 等）原样保留；deck 里已删除的块按块 id 移除；修改块的对象类型（如图片改成形状）会重建该块。若同一个模板块在工作台里被改出多个图层（例如文字块再叠加图片层），模板模式只改写主形状，额外图层建议新建块。
- 长文本可能溢出（以 warnings 返回）；页数多于模板时复制最后一个源页；少于模板时裁剪页序。
- 导出依赖 `pptx2html` 可执行文件：自由模式也必须能找到 CLI（`config.cliPath` / `DSH_PPT_CLI` / `bundled-bin/<rid>/`），找不到会明确报错。
