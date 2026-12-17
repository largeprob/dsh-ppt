---
name: dsh-ppt
description: Create, edit, and export PowerPoint decks (.pptx) with a deterministic design-first workflow; freedom mode designs 1920×1080 HTML slides with the bundled screenshot-to-html skill and builds a native .pptx from deck JSON, template mode imports an existing .pptx as a template, fills its slides, and clones it with masters and themes preserved; covers native editable charts (ECharts options), entrance animations, transitions, images and video. Use when the user asks to 做/制作/设计 PPT、演示文稿、幻灯片、deck、slides、PowerPoint、pptx, or to edit, fill, or export an existing presentation.
---

# PPT Guidance
1. （[reference/PPT-Guidance.md](reference/PPT-Guidance.md)）
2. 工作区助手与原生 CLI 用法：[reference/cli.md](reference/cli.md)（本 skill 跨平台通用，DSH 与其他 Agent Skills 平台都适用）

# Size Guidance
| Ratio | Canvas px | Image size | PPTX inches |
| --- | --- | --- | --- |
| 16:9 | 1920×1080 | 1536x864 or 1536x1024 | 13.33×7.5 in |

 
 
# Base Directory Guidance
- The reference point is the **current working directory** (the workspace the user selected; in DSH it is the session workspace); verify it with `pwd`. Never write outside it, never write into the skill installation directory, and never write into `.dsh/` (the harness home). The plugin/skill owns `<workspace>/.dsh-ppt/`: read its `dirs.json`, never edit it by hand.
- **Workspace helper (all platforms):** this skill ships `scripts/ppt.mjs`. Run it as `node <skill>/scripts/ppt.mjs <command>`, where `<skill>` is the directory containing this `SKILL.md` (for example `.agents/skills/dsh-ppt`, `~/.claude/skills/dsh-ppt`, or inside the DSH plugin `<plugin>/skills/dsh-ppt`). It resolves the template/creation directories, runs the native CLI, and shares the manifest with the DSH plugin. In DSH you can equivalently use the native tools `dsh_ppt_templates` / `dsh_ppt_import` / `dsh_ppt_create` / `dsh_ppt_export`. See [reference/cli.md](reference/cli.md).
- **Do not hardcode the template or creation folder.** Resolve both first by running `node <skill>/scripts/ppt.mjs templates` (in DSH: call `dsh_ppt_templates`). It creates/reads:
  `<workspace>/.dsh-ppt/dirs.json`
  which contains `workspace`, `root`, `templates`, `creations`, `templatesDir`, `creationsDir`, `manifest`, `updatedAt` (absolute paths plus the configured relative ones). If the file is missing, stale, or the workspace changed, the command rewrites it and returns the same values under `dirs` and `manifest`.
- The names used below come from that result, never from a guess:
  - `<templates>` = `dirs.templates` — imported template packages, **read-only**.
  - `<creations>` = `dirs.creations` — creations (one directory per deck).
  - `<creation>` = `<creations>/<creation-id>/` — the base directory for the whole task.
- Every deck is one **creation**; keep everything that belongs to it inside `<creation>`, nothing outside:
  - `deck/` — the recognized deck: `structure.json`, `slides/NN.json`, `media/`, and `source.pptx` when a template supplied one.
  - `materials/` — collected source materials (see below).
  - `design/` — the HTML design draft and per-page screenshots (freedom mode).
  - `temp-graph/` — the knowledge graph.
  - `meta.json` — creation metadata (`id`, `name`, `templateId`, `templateName`, `status`, `pages`, …).
- Template packages live in `<templates>/<template-id>/` and are **read-only**. Never edit a template; copy or extend it inside a creation.
- If `<creation>` already exists, reuse it (or give the new deck a distinct name). Never silently overwrite existing files.
- The defaults are `dsh-ppt-out/templates` and `dsh-ppt-out/creations`, but only the manifest / `templates` result is authoritative — the user can change them at any time.

# Source Materials Management
Store all collected source materials inside the task's own creation directory: `<creation>/materials/`. Do not use a global or per-skill base directory, and do not scatter materials outside the creation.

Maintain `<creation>/materials/materials-index.md` as the centralized index of everything collected.

The index should provide a clear, structured overview of the available materials, including filenames, descriptions, content summaries, and source information where applicable.

Whenever new materials are collected, update the index accordingly.
Treat `materials/` as the centralized repository for this deck and the index as the entry point for discovering and locating them.

Materials Classification:
- **Raw Materials**: original, unprocessed materials collected from various sources.
- **Processed Materials**: materials that have been analyzed, summarized, or otherwise transformed to support this deck.
- **Reference Materials**: external references, guidelines, or templates that provide additional context.
- **Question-User-Answer Materials**: questions asked to the user and the answers given while collecting and clarifying information.

`<creation>/materials/` directory structure:
``` 
materials/
├── raw/                     # Raw Materials
├── processed/               # Processed Materials
├── reference/               # Reference Materials    
├── question-user-answer/    # Question-User-Answer Materials
├── materials-index.md       # Materials Index
```

Only media that a page actually references may be copied into `deck/media/` (and, in template mode, it must reuse the existing file name it replaces). Everything else stays under `materials/`.

## Delegating collection to subagents (parallel)

In the information-collection phase you **may fan out to multiple subagents** — one per source or topic — instead of collecting everything yourself in sequence. Use your platform's subagent tool (in DSH: `subagent`, or `workflow` when the fan-out is large) with self-contained prompts; on platforms without subagents, collect sequentially.

- **Split by source/topic, not by page**: e.g. industry data, competitor cases, user interviews, regulations, visual references. 3–5 subagents is typical; go wider only when the scope is genuinely broad.
- **Each subagent writes only under `<creation>/materials/<area>/`** (`raw/`, `processed/`, `reference/`) and returns a short digest: what it found, file paths, sources, and gaps. It must **not** edit `deck/`, `structure.json`, `meta.json`, or any `slides/*.json` — the main agent stays the single writer of the deck.
- **Every prompt must carry**: the deck topic + audience, the exact output directory, the expected format (notes + citations), a length cap, and the instruction "report gaps rather than inventing data".
- **When they return**: merge their findings into `materials/materials-index.md`, deduplicate, resolve contradictions, and list what is still missing before you start writing pages.
- Do not delegate the same scope twice, and never let a subagent write the final deck.



# Output Knowledge Graph Construction
Once all the information has been collected and organized, construct a knowledge graph to represent the relationships between the collected materials, key concepts, and insights.

`<creation>/temp-graph/` directory structure:
```
temp-graph/
├── knowledge-graph.json     # Structured graph data containing nodes and relationships
├── knowledge-graph.html     # Interactive visualization generated from the JSON data
```

# Optimal Delivery Guidance (recommend)
Preliminary analysis of communication objectives > Domain identification and knowledge preparation > Analysis and collection of information requirements > Information organization > Planning the narrative structure > Page layout > Visual design and typesetting > PPT preview and evaluation > Final PPT output

If you have any questions, you can ask the user.

# ASK User Guidance
- Ask the user for any missing information or clarification needed to proceed with the presentation creation process.
- When you need to ask the user questions during execution.



# patterns

Copy this into your task list / todo tool (in DSH: `todo_write`) and update it as each item finishes:
 

What you must do before executing any mode. **Copy this checklist into your todo list and track progress item by item**:
```
- [ ] Phase 0 — Setup (初步分析)
- [ ] Phase 1 — Domain  knowledge (领域知识识别或寻找蓝图领域知识)
- [ ] Phase 2 — Collection Information (目标证据、材料、文档、数据、图表、图片、视频、音频等一切信息源证据)；范围大时可并行委派多个子智能体（见 Source Materials Management）
- [ ] Phase 3 — Information organization（组织信息结构，放入指定位置）
- [ ] Phase 4 — Planning the narrative structure（规划叙述结构）
```

## Never automate PowerPoint

- The deck JSON under `<creation>/deck/` is the **single source of truth**. Every change — text, images, layout, page count — is an edit to `slides/*.json` (plus `structure.json` when pages change).
- **Never** open, edit, or automate PowerPoint / Keynote / WPS: no office tools, no COM/AppleScript, no GUI automation, no "fix it in PowerPoint" step, no screenshotting slides as a shortcut.
- `.pptx` is produced only by the export pipeline: `node <skill>/scripts/ppt.mjs export <creationId>` (in DSH also `dsh_ppt_export` or the panel's 导出 PPTX). Never edit a `.pptx` directly; if export is unavailable, report that limitation instead of patching a `.pptx`.
- Review surface:
  - **In DSH with the plugin:** open the creation in the workspace and use 预览播放 (file tab) or 放映 (F5 / the purple play button) to watch the deck with its entrance animations and page transitions. ←/→ step through animation triggers and replay them; Esc exits. Verify there.
  - **On other Agent Skills platforms (no DSH workspace):** freedom mode reviews `design/index.html` (render it with the `screenshot-to-html` scripts); template mode and final checks use `node <skill>/scripts/ppt.mjs check <creationId>` plus the exported `.pptx` opened manually by the user (PowerPoint / LibreOffice) for visual review. Still never automate or edit PowerPoint.
- When the user says "改一下第 3 页"，you change `slides/03.json`; when they say "导出一份 PPT"，you run the export.

## Workflows

Two modes, same output format (deck JSON under `<creations>/<id>/deck/`, resolved from the manifest). Read the matching reference in full before starting; keep this file as the entry point only. Helper commands are documented in [reference/cli.md](reference/cli.md); in DSH the `dsh_ppt_*` tools do the same jobs.

A deck is finished when `<creation>/deck` is complete and passes review (DSH: visible in 我的创作 and opens in the workspace; elsewhere: `ppt.mjs check` passes and the design/exported visual was reviewed). **Do not export a `.pptx` unless the user explicitly asks for a file.**

### A. Freedom mode — design first with `screenshot-to-html`

Use when there is no suitable template, or the user wants a new visual language. Create a creation first: `node <skill>/scripts/ppt.mjs freeform --name "<标题>"` (writes `deck/`, `design/`, `materials/`, `meta.json`). This skill's `tels/` folder holds two reference sets: `tels/配色/` (38 palettes in four series — 绿色系 12, 渐变系 8, 商务系 9, 校园系 9 — each with hex values on the card and a list in its README) and `tels/排版/` (66 self-contained 1920×1080 HTML skeletons, indexed by its `index.html`; 01–15 are the original 16 reference layouts converted to HTML, with the source images removed, and 16–65 add 50 new layouts: covers, agenda, section pages, image/text grids, hero and irregular splits, framed cards, relationship diagrams, timelines, flows, models, data and comparison pages). Prefer starting from an HTML skeleton — copy the matching file, replace its labelled slots with real content, and keep that structure in deck JSON. Pick 1–2 palettes from `配色/` and 3–6 layouts from `排版/` that match the content structure; hand their paths to the `screenshot-to-html` skill (the sibling skill installed from the same repo; in DSH it is bundled) and brief it with the keyword **质感 (texture / material feel)** plus explicit slots for title / body / image / chart / data. It must fuse and re-interpret those references, never copy them. Then translate the resulting 1920×1080 HTML deck into deck JSON and fill real data — the goal stays **HTML slides**, not posters or landing pages.

Read [reference/freedom-mode.md](reference/freedom-mode.md) for A0–A7: requirements, the design brief, the HTML→JSON mapping, data filling, the creation folder + `meta.json`, and the on-demand export boundary.

For data pages, charts are first-class blocks: use `content: [{ "type": "chart", "option": { … } }]` and follow [reference/echarts-charts.md](reference/echarts-charts.md) — **all chart options are ECharts options; when something is unclear, use the official docs at <https://echarts.apache.org/zh/index.html>**.

### B. Template mode — build on an imported template

Use when the user names a template (e.g. `/dsh-ppt 使用此模板来创建 PPT` + `模板 ID：<id>`), or the user wants an existing `.pptx`'s design kept. Import it with `node <skill>/scripts/ppt.mjs import <file.pptx> --name "<模板名>"` if it is not in `<templates>` yet. Inspect the template package's metadata and field docs, choose the right template, create a creation from it (`node <skill>/scripts/ppt.mjs create <templateId> --name "<成品标题>"`; in DSH: `dsh_ppt_create`), edit only that creation's slides, then review (export only on request).

Read [reference/template-mode.md](reference/template-mode.md) for B0–B8: what each template file means, template selection, text/image/chart rules, page add/remove, effects, validation, on-demand export, and iteration. The final page count follows the user's outline, **not** the template's page count: trim extra template pages or duplicate matching ones until the deck has exactly the pages the requirement needs.

Chart layers render in DSH's workspace in this mode too; export clones `source.pptx` and writes any chart blocks as native charts on the cloned slide (above the master shapes, not reflowing the z-order). See [reference/echarts-charts.md](reference/echarts-charts.md).
