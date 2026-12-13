# 结构文档

这 9 篇是**块模型的字段说明**：一份 deck 长什么样、一个块有哪些字段、每种内容图层怎么表达。它们约束建模，不参与运行时——运行时模型是工作台后端的实体类（`Deck` / `Page` / `Block` / `TextLayer` …）。

这份索引随模板包一起发出：包内根目录的 `README.md` 讲整体用法，这里逐篇讲字段。

| 文档 | 管什么 |
|---|---|
| [`deck.model.md`](deck.model.md) | 画布与页：`canvas`、`pages`、`bg`、`transition`、`timeline` |
| [`block.model.md`](block.model.md) | 块：`frame`、`geom`、`fill`/`stroke`、`alpha`、`effects`、`clip`、`content`、`fidelity` |
| [`geom.model.md`](geom.model.md) | 轮廓：`preset` / `paths`，以及共享的百分比矩形（裁切、拉伸） |
| [`paint.model.md`](paint.model.md) | 色料：填充、描边、文字颜色、页背景共用 |
| [`effect-use.model.md`](effect-use.model.md) | 效果引用：块上的观感、页上的转场与动画轨道 |
| [`content.text.model.md`](content.text.model.md) | 文字图层：`box` + 三级 `style` 继承 + `paras`/`runs` |
| [`content.image.model.md`](content.image.model.md) | 图片图层：`src`、裁切、拉伸、替代文本 |
| [`content.video.model.md`](content.video.model.md) | 视频图层：`src`、封面、自动播放 |
| [`content.group.model.md`](content.group.model.md) | 组合图层：`childSpace` + 子块 |

## 怎么读

- 先看 [`block.model.md`](block.model.md)：块是唯一的顶层概念，其余文档都是它引用的类型。
- 每篇的字段表按「字段 / 类型 / 必填 / 说明」排列，单位与默认值写在说明里。
- 文本样式是三级继承（`run.style` → `paras[].style` → `text.style` → 渲染默认），只写与上层不同的项。

## 怎么用

页面文件 `slides/NN.json` 里的每个块都按这些字段写；拿不准某个字段的取值范围时，回这里查。
工作台里可以用 `pptx2html check <deck.json|deck-dir>` 校验一份文档：读不进来的字段会带 JSON Pointer 报出来。