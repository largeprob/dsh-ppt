# DSH-PPT

把资料变成**可以直接演示的 PPT**：在 DSH 右侧栏里导入模板、创建创作、在完整工作台里编辑与放映，由内置 skill 驱动 AI 填内容，最后按需导出原生 `.pptx`。

> 当前版本 `0.1.0`；宿主需要支持 `ctx.sidebarRightTabs` 与客户端 bundle 的 DSH（0.2.x 系）。

---

## 理念：从确定性出发

我们不想每次都“让 AI 从零生成一份 PPT”，而是把 PPT 当成**可复用的结构 + 可替换的内容**：

- **确定性优先**：版式、母版、组件、动画都由模板固定下来，AI 只改动可替换的事实内容；每次产出的版式、字号、间距、品牌元素都是确定的，不随模型发挥而漂移。
- **资料直接变成成品**：把收集到的文档、数据、图表整理进既有版式，而不是重新设计一遍页面。
- **不重复造轮子**：同一个模板可以反复产出不同主题的 PPT；改内容不需要重做设计。
- **低成本、快速解决问题**：导入一次模板，之后每次创作只需要填内容、确认、导出；把时间花在“讲清楚”而不是“排版”。

一句话：**用确定的结构承载变化的内容，低成本地、稳定地得到可演示的 PPT。**

---

## 功能

- **模板导入**：上传 `.pptx`（支持多选批量）自动解析为模板包：页结构 JSON、字段文档、装饰素材、`source.pptx` 母版。
- **我的模板**：真实封面、页数、体积、更新时间、是否含母版；点击进入模板工作台。
- **我的创作**：从模板或自由设计创建；卡片展示真实封面与元数据，点击进入创作工作台。
- **完整工作台**：页面缩略图栏、真实画布、选中/拖动/缩放、文字就地编辑、Inspector、Ribbon（文件/开始/插入/动画/观感/切换）、预览播放与放映（入场动画、转场、逐步触发与重播）。
- **Skill 驱动**：内置 `dsh-ppt` skill，提供「套模板」与「自由设计」两条工作流；自由设计可调用内置 `screenshot-to-html` skill 先出 HTML 视觉稿，再翻译成 deck JSON。
- **按需导出**：模板创作克隆 `source.pptx` 回填文字/图片；自由创作从 deck JSON 直接构建原生 `.pptx`。

---

## 界面预览

### 工作台

页面列表、真实画布与放映控制；左侧缩略图与右侧画布一一对应，支持预览与逐页编辑。

![工作台](docs/images/workspace.png)

### 模板库

卡片展示真实首页封面、页数、体积与「是否含母版」，支持批量导入与搜索。

![模板库（网格）](docs/images/templates-grid.png)

![模板库（列表）](docs/images/templates-list.png)

---

## 安装

### 前置条件

- DSH 0.2.x（需要 `ctx.sidebarRightTabs`、客户端模块与 slots 能力）。
- 原生 CLI `pptx2html` 按 .NET RID 放在 `bundled-bin/<rid>/`，插件按当前系统自动选择：
  `win-x64`（已内置）、`osx-arm64`、`osx-x64`、`linux-x64`。
- 找不到对应平台的二进制时，可以在 **设置 → 转换命令** 里填 `cliPath`，或设置环境变量 `DSH_PPT_CLI` 指向任意 `pptx2html`。

#### macOS 用户怎么用

目前仓库内置了两种平台的 CLI：

| 平台 | 目录 | 形态 | 大小 |
|---|---|---|---|
| Windows x64 | `bundled-bin/win-x64/` | NativeAOT | ~8.6 MB |
| macOS Apple Silicon | `bundled-bin/osx-arm64/` | 自包含单文件（非 AOT） | ~81 MB |

macOS arm64 目录里同时带了 `data/design` 与 `profiles/fonts`，插件会按系统自动选用，无需额外配置。

> 说明：.NET NativeAOT **不支持跨操作系统编译**——在 Windows 上发布 `osx-arm64` 会直接报
> `Cross-OS native compilation is not supported`。因此 macOS 的 AOT 二进制必须在 macOS 上构建；
> 仓库里的 `osx-arm64` 是用自包含（self-contained single-file）方式跨平台产出的，功能一致、体积更大。
> 首次运行若被 Gatekeeper 拦下，在终端执行一次即可：
>
> ```bash
> chmod +x bundled-bin/osx-arm64/pptx2html
> xattr -d com.apple.quarantine bundled-bin/osx-arm64/pptx2html   # 从浏览器下载过才需要
> codesign --force --sign - bundled-bin/osx-arm64/pptx2html        # Apple Silicon 拒绝未签名时
> ```

#### 在 macOS 上构建 NativeAOT（更小，推荐发布用）

1. 安装 .NET 11 SDK 与 Xcode Command Line Tools（`xcode-select --install`）；
2. 用插件的构建脚本发布：

   ```bash
   node scripts/publish-cli.mjs \
     --project /path/to/ppt-to-ppt/src/PPTXToHTML.Cli/PPTXToHTML.Cli.csproj \
     --rid osx-arm64          # Apple Silicon；Intel 用 osx-x64
   ```

   脚本执行 `dotnet publish -p:PublishAot=true`、复制 `data/design` 与 `profiles/fonts`、
   `chmod +x`，并在 macOS 上自动做 ad-hoc 签名。

3. 把生成的 `bundled-bin/osx-arm64/`（或 `osx-x64/`）提交进仓库即可。

也可以在任意系统上做**自包含**跨平台构建（同一份二进制，非 AOT）：

```bash
node scripts/publish-cli.mjs --project <CLI 项目路径> --rid osx-x64 --self-contained
```

仓库内提供了 GitHub Actions 工作流 `.github/workflows/build-cli.yml`：在 Actions 里手动触发，
填入 .NET 源码仓库、分支和 `PPTXToHTML.Cli` 所在目录，会同时产出 `osx-arm64`、`osx-x64` 和
`win-x64` 三个 artifact，下载后放进 `bundled-bin/` 即可。

> 临时方案：macOS 上也可以直接 `dotnet publish` 一个 `pptx2html`，然后在插件设置里把它填到
> **转换命令**（`cliPath`），或设置环境变量 `DSH_PPT_CLI`，无需改动仓库。

### 方式一：从本地目录安装（最简单）

1. 打开 DSH 的 **Plugins** 页面；
2. 选择 **Install from folder / 从文件夹安装**；
3. 指向**仓库根目录**（包含 `package.json`、`cordis.patch.yml`、`lib/` 的那一层）；
4. 安装完成后**重启 DSH**，右侧栏会出现 **DSH-PPT** 标签。

> 仓库里已提交构建产物 `lib/index.js`、`lib/client.js`，因此终端用户安装时**不需要**再执行构建。

### 方式二：从 npm 安装（GitHub 不通时推荐）

npm 上的 `dsh-ppt` 已被他人占用，本插件发布为 **`dsh-ppt-plugin`**（`package.json` 与 `cordis.patch.yml` 已同步为该名字）。

在 DSH **Plugins → 添加插件** 里直接填：

```text
dsh-ppt-plugin
```

网络慢时把安装源切换为 **「中国大陆镜像源」**（npmmirror）；刚发布时镜像同步可能有几分钟延迟。

```bash
# 也可以命令行安装（profile 目录内）
pnpm add dsh-ppt-plugin
```

发布新版本时用 `npm version patch` 提升版本号，DSH 的「检查更新」即可发现。

### 方式三：从 Git / GitHub 安装

仓库根目录就是插件包（`package.json`、`cordis.patch.yml`、`lib/` 都在根层），因此可以直接填 Git 地址安装：

```text
https://github.com/<owner>/<repo>
# 或
github:<owner>/<repo>
```

也可以让 agent 执行：

```text
plugin_manager install_bundle  target=github:<owner>/<repo>
```

注意：

- Git 安装只会读取**仓库根**的 `package.json`，不会执行构建。所以 `lib/index.js`、`lib/client.js` 必须提交进仓库——本仓库已经提交。
- 想让 DSH 的「检查更新 / 更新」可用，spec 要固定到 **40 位完整 commit**：`github:<owner>/<repo>#<full-commit>`；分支、tag 可以安装，但不会被识别为可更新。
- 安装后重启 DSH。

### 方式四：通过 plugin_manager 安装本地目录

```text
plugin_manager install_bundle  target=<仓库绝对路径>
```

如果之前装过旧位置，先 `remove_bundle <name>`（旧包名 `dsh-ppt`，新包名 `dsh-ppt-plugin`）再重新安装。

### 方式五：从源码开发

```powershell
cd <仓库>
npm install
npm run build      # gen-assets 内联面板插图 + tsdown 构建 lib/
```

构建后同样用方式一/四安装；改完代码重新 `npm run build` 并重启 DSH。

---

## 快速开始

1. **导入模板**：我的模板 → 导入模板 → 选择一个或多个 `.pptx`；
2. **创建创作**：
   - 套模板：选中模板 →「使用此模板」（见下方「从模板创建」）；
   - 根据示例图片：在对话框附加参考图，发送 `/dsh-ppt 从示例图片创建新的PPT模板与样式`（见下方「从示例图片创建」）；
   - 从 0 创建：我的创作 →「立即创建」（见下方截图）；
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

### 从 0 创建（不套模板）

「我的创作」页点 **立即创建**，插件会把 skill 指令直接写进对话框：

![从 0 创建：对话框自动填入 /dsh-ppt 帮我创建PPT](docs/images/create-from-zero.png)

发送后：

1. `dsh-ppt` skill 进入**自由设计模式**：先用内置的 `screenshot-to-html` 按你的主题设计 1920×1080 的 HTML 版式，再从 `tels/` 参考图里取版式与「质感」；
2. 版式确定后，它把设计翻译成 deck JSON，写入 `我的创作`；
3. 你在右侧面板点开这个创作，在工作台里预览、放映、微调；
4. 需要文件时再导出 `.pptx`。

> 想套用已有版式时，用「我的模板 → 使用此模板」即可走模板模式，不必从 0 开始。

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

- 仓库内置 **Windows x64（NativeAOT）** 与 **macOS arm64（自包含）** 两个 CLI；Intel Mac 与 Linux 需按上面的方式构建后放进 `bundled-bin/<rid>/`，或直接配置 `cliPath` / `DSH_PPT_CLI`。
- 模板导出是「克隆 `source.pptx` + 替换文字/图片」：不新增母版里没有的形状、不回写动画，长文本可能溢出（以 `warnings` 返回）。
- 自由模式导出由 deck JSON 构建：支持文字、纯色形状、图片、纯色背景；渐变/阴影/特效会退化或忽略。
- 面板不会自动刷新外部文件改动：改完内容后重新进入创作或刷新标签页查看最新状态。
- npm 安装的包支持 DSH 的「检查更新」（有新版本时提示升级）；Git 安装则要求 spec 固定到 40 位 commit 才会显示更新。

---

## 开发

仓库根目录就是插件包（`package.json` / `cordis.patch.yml` / `lib/` 都在根层）：

```
README.md            本说明
docs/images/         说明用截图
LICENSE
package.json         ← DSH 插件包（仓库根就是插件本体）
admin/               面板 UI（React）与从 web 项目移植的完整工作台
src/host             Host 插件：路由、工具、skill provider、store、CLI 调用、导出构建
src/client           Client 插件：右侧栏 guide 标签、正文槽、标题槽
resources            skills（dsh-ppt / screenshot-to-html / tels 参考图）、效果目录、面板素材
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
