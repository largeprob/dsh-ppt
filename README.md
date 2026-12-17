# DSH-PPT

[![npm](https://img.shields.io/npm/v/dsh-ppt-plugin)](https://www.npmjs.com/package/dsh-ppt-plugin) [![downloads](https://raw.githubusercontent.com/largeprob/dsh-ppt/main/docs/images/badges/dsh-ppt-plugin-downloads.svg)](https://www.npmjs.com/package/dsh-ppt-plugin) [![total downloads](https://raw.githubusercontent.com/largeprob/dsh-ppt/main/docs/images/badges/dsh-ppt-plugin-total-downloads.svg)](https://www.npmjs.com/package/dsh-ppt-plugin)

## 理念：从确定性出发
从散乱的资料得到确定性的PPT创作结果

## 安装

```bash
# 桌面版
dsh plugin --profile desktop add dsh-ppt-plugin

# Web 版
dsh plugin --profile web add dsh-ppt-plugin
```

---

## 界面预览

### DSH 客户端与布局

插件不是独立窗口，而是 **DSH 右侧栏的一个标签页**：从 DSH 开始页的「DSH-PPT」入口打开后，左侧对话继续可用，右侧整块面板就是模板 / 创作 / 设置与画布；标签页支持分栏与全屏。首次打开会播一段入场动画，「设置」里可以改模板、创作与工作区目录。

![DSH 客户端与布局：开始页入口 → 右侧栏工作区 → 设置](docs/images/client-layout.gif)

[▶ 播放原始视频（mp4）](docs/media/dsh-ppt-client.mp4)

### 演示视频

13 秒录屏：在工作台里放映一套「大学生职业生涯规划」示例 deck（12 页），可以看到入场动画与逐页切换。

![演示：在工作台里放映 deck](docs/images/demo.gif)

[▶ 播放原始视频（mp4）](docs/media/dsh-ppt-demo.mp4)

### 工作台

页面列表、真实画布与放映控制；左侧缩略图与右侧画布一一对应，支持预览与逐页编辑。

![工作台](docs/images/workspace.png)

### 模板库

卡片展示真实首页封面、页数、体积与「是否含母版」，支持批量导入与搜索。

![模板库（网格）](docs/images/templates-grid.png)

![模板库（列表）](docs/images/templates-list.png)

---

## 快速开始

1. **导入模板**：我的模板 → 导入模板 → 选择一个或多个 `.pptx`；
2. **创建创作**：
   - 套模板：选中模板 →「使用此模板」（见下方「从模板创建」）；
   - 根据示例图片：在对话框附加参考图，发送 `/dsh-ppt 从示例图片创建新的PPT模板与样式`（见下方「从示例图片创建」）；
   - 无样本制作（从 0 创建）：我的创作 →「立即创建」，只给主题/页数，不提供任何样本文件（见下方「无样本制作」）；
3. **在工作台确认**：点击创作卡片进入工作台，用「预览播放 / 放映」检查动画与转场；
4. **按需导出**：需要文件时在创作菜单里「导出 PPTX」。工作完成的标准是「我的创作」里能看到、工作台能打开；默认不强制导出。

### 从模板创建（推荐）

在「我的模板」里选中一个模板，点 **→ 使用此模板**，插件同样会把指令写进对话框，并带上模板 ID：

![从模板创建：对话框自动填入 /dsh-ppt 使用此模板来创建 PPT + 模板 ID](docs/images/create-from-template.png)

发送后：

1. `dsh-ppt` skill 读取插件目录里该模板的元信息（`meta.json`、`structure.json`、`design/*.md`），确认版式与页数；
2. 用 `dsh_ppt_create` 基于模板建一个创作，只在这个副本上改内容；
3. 把资料整理成 fact 内容替换进母版已有的文字/图片槽位（design 装饰块保留）；
4. 你在右侧面板点开这个创作，在工作台里预览、放映、微调；
5. 需要文件时再导出 `.pptx`——导出会克隆模板自带的 `source.pptx`，保留母版、版式与装饰。

> 页面数量按你的实际需求来：模板页多了就删、少了就复制同类页，不会强行输出模板的全部页。

### 从示例图片创建

在对话框里**附上一张参考图**（设计稿、截图、别人家的 PPT 页面都可以），再让它按这张图创建模板与样式：

![从示例图片创建：附参考图 + /dsh-ppt 从示例图片创建新的PPT模板与样式](docs/images/create-from-image.png)

发送后：

1. `dsh-ppt` skill 先分析图片：版式骨架、配色、字体层级、装饰母题与「质感」；
2. 用 `screenshot-to-html` 把这张图复刻/融合成 1920×1080 的 HTML 版式（要求保留标题位、正文位、图片位、图表位等槽位）；
3. 把版式翻译成 deck JSON，写入「我的创作」，可以当作新模板反复使用；
4. 你在右侧面板点开创作，在工作台里替换成自己的内容、预览与放映；
5. 需要文件时再导出 `.pptx`。

> 图片只作为**版式与质感的参考**，内容仍然由你提供；如果只是想微调现有模板，用「使用此模板」更快。

### 无样本制作（从 0 创建，不套模板）

**不需要提供任何样本**：不用给 `.pptx`，也不用给参考图，只描述主题与页数即可。整个流程是「一句话 → skill 自己设计版式 → 生成整套 deck → 在工作台里继续改」。

「我的创作」页点 **立即创建**，插件会把 skill 指令直接写进对话框：

![从 0 创建：对话框自动填入 /dsh-ppt 帮我创建PPT](docs/images/create-from-zero.png)

也可以直接说清主题和页数。例如「一个论文答辩示例，20 页」：skill 会先确认**学科方向**（避免用错学科的知识把 20 页做完），再开始设计——

![无样本制作：一句指令 + 先确认学科方向](docs/images/no-sample-prompt.png)

确认方向后它会自主完成整套流程：拆页结构（封面 / 目录 / 方法 / 结果 / 讨论…）→ 写生成器同时产出 deck JSON 与可截图的 HTML 设计稿 → 逐页截图自检并修掉图表问题，全程不需要你提供样本文件：

![无样本制作：skill 自主生成 20 页 deck 并逐页自检](docs/images/no-sample-process.png)

产物直接出现在「我的创作」，右侧工作台里就是可编辑的完整 deck（以结构包为源，导出时才生成 `.pptx`）：

![无样本制作：工作台里的 20 页结果](docs/images/no-sample-workspace.png)

发送后：

1. `dsh-ppt` skill 进入**自由设计模式**：先用内置的 `screenshot-to-html` 按你的主题设计 1920×1080 的 HTML 版式，参考图从 `tels/配色/`（38 组色卡：绿色系 12 / 渐变系 8 / 商务系 9 / 校园系 9）与 `tels/排版/`（66 个 HTML 骨架：封面/目录/网格/环绕/时间线/模型/数据等 65 种布局）里挑，并在简报里带上「质感」要求；
2. 版式确定后，它把设计翻译成 deck JSON，写入 `我的创作`；
3. 你在右侧面板点开这个创作，在工作台里预览、放映、微调；
4. 需要文件时再导出 `.pptx`。

> 想套用已有版式时，用「我的模板 → 使用此模板」即可走模板模式，不必从 0 开始；有参考图时按「从示例图片创建」走，版式会更贴近你给的图。

---

## 数据与目录

默认都落在当前会话工作区之下：

```
<workspace>/dsh-ppt-out/
├── templates/<id>/          # 模板包：structure.json + slides/ + design/ + assets/design/ + source.pptx
└── creations/<id>/          # 创作：deck/ + materials/ + design/ + meta.json
```

- 目录位置可在 **设置 → 存储目录** 修改；解析后的真实路径会缓存在 `<workspace>/.dsh-ppt/dirs.json`，skill 与工具都从这里读取，不写死路径。
- 模板目录只读；所有修改都发生在创作的 `deck/` 里。

---

## Skill

本插件内置两个 skill（安装后自动注册）：

| Skill | 用途 |
|---|---|
| `dsh-ppt` | PPT 创作总入口：A 自由设计（`screenshot-to-html` 出稿 → deck JSON）、B 套模板（读模板元信息 → 建创作 → 改 slides → 按需导出） |
| `screenshot-to-html` | 把截图/设计稿复刻为高保真 HTML，自由模式用它先产出版式 |

约束：**只修改 deck JSON，不打开/自动化 PowerPoint**；`.pptx` 只由导出流程生成。

---

## 平台与已知限制

- 仓库内置 **Windows x64（NativeAOT）** 与 **macOS arm64（自包含）** 两个 CLI；Intel Mac 与 Linux 可用 `node scripts/publish-cli.mjs --project <CLI 项目路径> --rid <rid>` 自行构建后放进 `bundled-bin/<rid>/`，或直接配置 `cliPath` / `DSH_PPT_CLI`。
- 导出尽可能 1:1 还原工作台所见：自由模式按 deck JSON 直接构建（完整文字样式、渐变/图片/纯色填充、描边、预设几何与自定义路径、旋转/翻转、透明度、阴影/发光、图片、组合、原生图表、切换、入场动画、视频）；模板模式克隆 `source.pptx` 后按块 id 就地改写形状、删除已删块、插入新增块（形状/文字/图片/图表），并重写切换与动画。近似项（图案填充、图表圆角柱、动画的 distance/scale/缓动、视频自动播放等）会写进 `warnings`，见 `AGENTS.md`「已知限制」。
- **图表导出为 PowerPoint 原生可编辑图表**：双击可「编辑数据」，可改图表类型/配色/标签。`bar`/`line`/`area`/`pie`/`doughnut`/`scatter`/`radar` 直连原生类型；`gauge` 用环形图、`funnel` 用条形图近似（导出 `warnings` 会说明）。原生图表外观与浏览器里的 ECharts 不会像素级一致。
- 工作台选中图表块即可编辑：数据表、标题、图例、坐标轴、数据标签、配色、类型专属项，外加原始 JSON 兜底；「插入」页签可新建 7 种图表。
- 导出依赖 `pptx2html` 可执行文件（内置 `bundled-bin/<rid>/`，也可配置 `cliPath` / `DSH_PPT_CLI`）；找不到时会明确报错。
- 面板不会自动刷新外部文件改动：改完内容后重新进入创作或刷新标签页查看最新状态。
- npm 安装的包支持 DSH 的「检查更新」（有新版本时提示升级）；Git 安装则要求 spec 固定到 40 位 commit 才会显示更新。

---

## 开发

仓库根目录就是插件包（`package.json` / `cordis.patch.yml` / `lib/` 都在根层）：

```
README.md            本说明
docs/images/         说明用截图与演示 GIF
docs/media/          演示视频（不随 npm 包发布）
LICENSE
package.json         ← DSH 插件包（仓库根就是插件本体）
admin/               面板 UI（React）与从 web 项目移植的完整工作台
src/host             Host 插件：路由、工具、skill provider、store、CLI 调用、导出构建
src/client           Client 插件：右侧栏 guide 标签、正文槽、标题槽
resources            skills（dsh-ppt / screenshot-to-html）、tels 参考图（配色/排版）、效果目录、面板素材
bundled-bin          内置 AIO CLI（win-x64 / osx-arm64）
lib/                 构建产物（提交进仓库，安装即用）
```

```powershell
cd <仓库>
npm run typecheck   # tsc --noEmit
npm run build       # gen-assets + tsdown
```

### 发布到 npm（维护者）

`package.json` 的 `publishConfig` 已固定到 `https://registry.npmjs.org/`，即使本机默认 registry 是 npmmirror 也不会发错地方：

```powershell
npm login --registry=https://registry.npmjs.org
npm publish                 # prepublishOnly 会先执行 npm run build
# 发新版本：
npm version patch && npm publish
```

发布后可在 DSH 里用 `remove_bundle` 卸掉本地链接版本，再用包名 `dsh-ppt-plugin` 安装（走 npm/镜像）。

---

## License

MIT
