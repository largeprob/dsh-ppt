import {
  aabb,
  chartLayer,
  imageLayer,
  paintObject,
  textLayer,
  videoLayer,
  type Block,
  type ChartLayer,
  type Deck,
  type Frame,
  type ImageLayer,
  type Page,
  type Para,
  type TextLayer,
  type TextRun,
  type TextStyle,
} from "./structure";
import { CHART_KIND_LABEL, defaultChartOption, type ChartKind } from "./chart-option";
import {
  normalizeTimeline,
  withParams,
  withUsage,
  type AnimationTrigger,
  type EffectParams,
  type EffectUsage,
  type TimelineEntry,
} from "./animations";

/** Pure mutation helpers for the studio. Every function returns a new Deck (structural sharing). */

let sequence = 0;

export function newBlockId(): string {
  sequence += 1;
  return `ins-${sequence.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

function replacePage(deck: Deck, pageIndex: number, page: Page): Deck {
  return { ...deck, pages: deck.pages.map((item, index) => (index === pageIndex ? page : item)) };
}

export function pageAt(deck: Deck, pageIndex: number): Page | null {
  return deck.pages[pageIndex] ?? null;
}

/** Merges a partial patch into one page (page-level fields: `name`, `bg`, `transition`, `timeline`). */
export function patchPage(deck: Deck, pageIndex: number, patch: Partial<Page>): Deck {
  const page = deck.pages[pageIndex];
  if (!page) return deck;
  return replacePage(deck, pageIndex, { ...page, ...patch });
}

function withBlocks(deck: Deck, pageIndex: number, blocks: Block[]): Deck {
  const page = deck.pages[pageIndex];
  if (!page) return deck;
  return replacePage(deck, pageIndex, { ...page, blocks });
}

/* ------------------------------- block lookup ------------------------------- */

/** Finds a block by id, descending into group layers (child ids are page-unique too). */
export function blockById(page: Page | null | undefined, id: string | null | undefined): Block | null {
  if (!page || !id) return null;
  const walk = (blocks: Block[]): Block | null => {
    for (const block of blocks) {
      if (block.id === id) return block;
      for (const layer of block.content ?? []) {
        if (layer.type === "group") {
          const found = walk(layer.children);
          if (found) return found;
        }
      }
    }
    return null;
  };
  return walk(page.blocks);
}

export function blockIndex(page: Page | null | undefined, id: string | null | undefined): number {
  if (!page || !id) return -1;
  return page.blocks.findIndex((block) => block.id === id);
}

/* ------------------------------- mutations ------------------------------- */

export function insertBlock(deck: Deck, pageIndex: number, block: Block): Deck {
  const page = deck.pages[pageIndex];
  if (!page) return deck;
  return withBlocks(deck, pageIndex, [...page.blocks, block]);
}

/** A block patch where `frame` may be partial (the inspector edits one field at a time). */
export type BlockPatch = Omit<Partial<Block>, "frame"> & { frame?: Partial<Frame> };

/** Patches one top-level block; `frame` patches merge field by field. */
export function patchBlock(deck: Deck, pageIndex: number, blockId: string, patch: BlockPatch): Deck {
  const page = deck.pages[pageIndex];
  if (!page) return deck;
  return withBlocks(
    deck,
    pageIndex,
    page.blocks.map((block) => {
      if (block.id !== blockId) return block;
      const { frame, ...rest } = patch;
      return { ...block, ...rest, ...(frame ? { frame: { ...block.frame, ...frame } } : {}) };
    }),
  );
}

export function removeBlock(deck: Deck, pageIndex: number, blockId: string): Deck {
  const page = deck.pages[pageIndex];
  if (!page) return deck;
  return withBlocks(
    deck,
    pageIndex,
    page.blocks.filter((block) => block.id !== blockId),
  );
}

export function duplicateBlock(deck: Deck, pageIndex: number, blockId: string): { deck: Deck; id: string | null } {
  const page = deck.pages[pageIndex];
  const source = page?.blocks.find((block) => block.id === blockId);
  if (!page || !source) return { deck, id: null };
  const id = newBlockId();
  const copy: Block = {
    ...structuredClone(source),
    id,
    name: `${source.name ?? "元素"} 副本`,
    frame: { ...source.frame, x: source.frame.x + 24, y: source.frame.y + 24 },
  };
  return { deck: insertBlock(deck, pageIndex, copy), id };
}

/** Moves one step in the drawing order (delta +1 = towards the front). */
export function moveBlockLayer(deck: Deck, pageIndex: number, blockId: string, delta: number): Deck {
  const page = deck.pages[pageIndex];
  if (!page) return deck;
  const index = page.blocks.findIndex((block) => block.id === blockId);
  const target = index + delta;
  if (index < 0 || target < 0 || target >= page.blocks.length) return deck;
  const blocks = [...page.blocks];
  const [moved] = blocks.splice(index, 1);
  blocks.splice(target, 0, moved);
  return withBlocks(deck, pageIndex, blocks);
}

export type Align = "left" | "center" | "right" | "top" | "middle" | "bottom";

export function alignBlock(deck: Deck, pageIndex: number, blockId: string, align: Align): Deck {
  const page = deck.pages[pageIndex];
  const block = page?.blocks.find((item) => item.id === blockId);
  if (!page || !block) return deck;
  const { w, h } = deck.canvas;
  let { x, y } = block.frame;
  if (align === "left") x = 0;
  if (align === "center") x = (w - block.frame.w) / 2;
  if (align === "right") x = w - block.frame.w;
  if (align === "top") y = 0;
  if (align === "middle") y = (h - block.frame.h) / 2;
  if (align === "bottom") y = h - block.frame.h;
  return patchBlock(deck, pageIndex, blockId, { frame: { x: round(x), y: round(y) } });
}

/* --------------------------------- text --------------------------------- */

/**
 * Rewrites a text layer from plain text. The first paragraph/run keeps its style, so editing a
 * styled box does not reset its typography. `text` and `paras` are mutually exclusive in v2, so the
 * shorthand is dropped when paragraphs are written.
 */
export function withPlainText(layer: TextLayer, content: string): TextLayer {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const firstPara: Para | undefined = layer.paras?.[0];
  const firstRun: TextRun | undefined = firstPara?.runs?.find((run): run is TextRun => "text" in run);
  const { text: _shorthand, ...rest } = layer;
  return {
    ...rest,
    paras: lines.map((line) => ({
      ...(firstPara?.style ? { style: firstPara.style } : {}),
      runs: [{ text: line, ...(firstRun?.style ? { style: firstRun.style } : {}) }],
    })),
  };
}

export function setBlockText(deck: Deck, pageIndex: number, blockId: string, content: string): Deck {
  const page = deck.pages[pageIndex];
  const block = page?.blocks.find((item) => item.id === blockId);
  const layer = textLayer(block);
  if (!page || !block || !layer) return deck;
  const next = withPlainText(layer, content);
  const layers = (block.content ?? []).map((item) => (item === layer ? next : item));
  return patchBlock(deck, pageIndex, blockId, { content: layers, name: block.name ?? "文本" });
}

/** Patches fields of a block's text layer (box / style / paras). */
export function patchTextLayer(deck: Deck, pageIndex: number, blockId: string, patch: Partial<TextLayer>): Deck {
  const page = deck.pages[pageIndex];
  const block = page?.blocks.find((item) => item.id === blockId);
  const layer = textLayer(block);
  if (!page || !block || !layer) return deck;
  const next: TextLayer = { ...layer, ...patch };
  const layers = (block.content ?? []).map((item) => (item === layer ? next : item));
  return patchBlock(deck, pageIndex, blockId, { content: layers });
}

/** Patches the whole-box text style (`text.style`, the root of the cascade). */
export function patchTextStyle(deck: Deck, pageIndex: number, blockId: string, patch: Partial<TextStyle>): Deck {
  const block = blockById(pageAt(deck, pageIndex), blockId);
  const layer = textLayer(block);
  if (!layer) return deck;
  const style: TextStyle = { ...(layer.style ?? {}) };
  for (const [key, value] of Object.entries(patch) as [keyof TextStyle, unknown][]) {
    if (value === undefined) delete style[key];
    else (style as Record<string, unknown>)[key] = value;
  }
  return patchTextLayer(deck, pageIndex, blockId, { style });
}

/* ------------------------------- creation ------------------------------- */

export function createTextBlock(deck: Deck, font?: string | null): Block {
  const w = Math.min(720, deck.canvas.w * 0.5);
  const h = 140;
  const offset = (sequence % 4) * 24;
  return {
    id: newBlockId(),
    name: "文本框",
    frame: { x: round((deck.canvas.w - w) / 2 + offset), y: round((deck.canvas.h - h) / 2 + offset), w: round(w), h },
    content: [
      {
        type: "text",
        box: { anchor: "t", wrap: "square", padding: [0, 0, 0, 0], autofit: "none" },
        style: { size: 30, font: font ?? "思源黑体", fill: "#1E1E1E", align: "l" },
        paras: [{ runs: [{ text: "双击输入文字" }] }],
      },
    ],
  };
}

export function createImageBlock(src: string, srcW: number, srcH: number, deck: Deck): Block {
  const maxW = deck.canvas.w * 0.6;
  const maxH = deck.canvas.h * 0.6;
  const fit = Math.min(maxW / Math.max(srcW, 1), maxH / Math.max(srcH, 1), 1);
  const w = Math.max(40, Math.round(srcW * fit));
  const h = Math.max(40, Math.round(srcH * fit));
  const offset = (sequence % 4) * 24;
  const layer: ImageLayer = { type: "image", src, srcW, srcH };
  return {
    id: newBlockId(),
    name: "图片",
    frame: { x: round((deck.canvas.w - w) / 2 + offset), y: round((deck.canvas.h - h) / 2 + offset), w, h },
    content: [layer],
  };
}

export function createVideoBlock(src: string, deck: Deck): Block {
  const w = Math.round(deck.canvas.w * 0.44);
  const h = Math.round(w * 0.5625);
  const offset = (sequence % 4) * 24;
  return {
    id: newBlockId(),
    name: "视频",
    frame: { x: round((deck.canvas.w - w) / 2 + offset), y: round((deck.canvas.h - h) / 2 + offset), w, h },
    content: [{ type: "video", src }],
  };
}

/** A centred 1200×640 chart block; the option is sized for the 1920×1080 canvas, not the frame. */
export function createChartBlock(deck: Deck, kind: ChartKind): Block {
  const w = Math.min(1200, deck.canvas.w);
  const h = Math.min(640, deck.canvas.h);
  return {
    id: newBlockId(),
    name: CHART_KIND_LABEL[kind],
    frame: { x: round((deck.canvas.w - w) / 2), y: round((deck.canvas.h - h) / 2), w, h },
    content: [{ type: "chart", option: defaultChartOption(kind) }],
  };
}

/** Replaces the block's chart layer (or adds one), leaving every other layer untouched. */
export function setChartLayer(deck: Deck, pageIndex: number, blockId: string, layer: ChartLayer): Deck {
  const block = pageAt(deck, pageIndex)?.blocks.find((item) => item.id === blockId);
  if (!block) return deck;
  const existing = chartLayer(block);
  const content: Block["content"] = existing
    ? (block.content ?? []).map((item) => (item === existing ? layer : item))
    : [...(block.content ?? []), layer];
  return patchBlock(deck, pageIndex, blockId, { content });
}

export function createShapeBlock(deck: Deck, shape: "rect" | "ellipse" | "line"): Block {
  const offset = (sequence % 4) * 24;
  if (shape === "line") {
    const w = Math.round(deck.canvas.w * 0.35);
    return {
      id: newBlockId(),
      name: "线条",
      frame: { x: round((deck.canvas.w - w) / 2 + offset), y: round(deck.canvas.h / 2 + offset), w, h: 0 },
      geom: { kind: "preset", prst: "line" },
      stroke: { paint: "#2B2B2B", w: 2 },
    };
  }
  const w = Math.round(deck.canvas.w * 0.24);
  const h = shape === "ellipse" ? w : Math.round(deck.canvas.h * 0.18);
  return {
    id: newBlockId(),
    name: shape === "ellipse" ? "圆形" : "矩形",
    frame: { x: round((deck.canvas.w - w) / 2 + offset), y: round((deck.canvas.h - h) / 2 + offset), w, h },
    geom: { kind: "preset", prst: shape === "ellipse" ? "ellipse" : "rect" },
    fill: "#F2E4CC",
    stroke: { paint: "#2B2B2B", w: 2 },
  };
}

/* ------------------------------- timeline ------------------------------- */

/** The timeline entry that drives one block (last one wins, like the renderer). */
export function timelineFor(page: Page | null | undefined, blockId: string | null | undefined): TimelineEntry | null {
  if (!page || !blockId) return null;
  const timeline = normalizeTimeline(page.timeline);
  for (let index = timeline.length - 1; index >= 0; index -= 1) {
    if (timeline[index].target === blockId) return timeline[index];
  }
  return null;
}

/** Entries of one page with `target` filled in. */
export function pageTimeline(page: Page | null | undefined): TimelineEntry[] {
  return normalizeTimeline(page?.timeline);
}

export function setBlockAnimation(
  deck: Deck,
  pageIndex: number,
  blockId: string,
  usage: (EffectUsage & { trigger?: AnimationTrigger }) | null,
): Deck {
  const page = deck.pages[pageIndex];
  if (!page) return deck;
  const timeline = normalizeTimeline(page.timeline).filter((entry) => entry.target !== blockId);
  if (usage) {
    const entry: TimelineEntry = { ...usage, target: blockId };
    timeline.push(entry);
  }
  return patchPage(deck, pageIndex, { timeline: timeline.length > 0 ? timeline : undefined });
}

export function patchBlockAnimation(
  deck: Deck,
  pageIndex: number,
  blockId: string,
  patch: { durationMs?: number; delayMs?: number; trigger?: AnimationTrigger; params?: EffectParams },
): Deck {
  const page = deck.pages[pageIndex];
  if (!page) return deck;
  const timeline = normalizeTimeline(page.timeline);
  const index = timeline.findIndex((entry) => entry.target === blockId);
  if (index < 0) return deck;
  const current = timeline[index];
  const next: TimelineEntry =
    patch.params !== undefined
      ? withParams(current, Object.keys(patch.params).length > 0 ? patch.params : undefined)
      : withUsage(current, {
          durationMs: patch.durationMs,
          delayMs: patch.delayMs,
          trigger: patch.trigger,
        });
  timeline[index] = next;
  return patchPage(deck, pageIndex, { timeline });
}

/** Moves a block's entry to a 1-based position in the page track (playback order). */
export function moveTimelineEntry(deck: Deck, pageIndex: number, blockId: string, position: number): Deck {
  const page = deck.pages[pageIndex];
  if (!page) return deck;
  const timeline = normalizeTimeline(page.timeline);
  const index = timeline.findIndex((entry) => entry.target === blockId);
  if (index < 0) return deck;
  const [entry] = timeline.splice(index, 1);
  const target = Math.max(0, Math.min(timeline.length, Math.round(position) - 1));
  timeline.splice(target, 0, entry);
  return patchPage(deck, pageIndex, { timeline });
}

/* ------------------------------- hit testing ------------------------------- */

/**
 * Point-in-frame test in the block's own (unrotated) space: the point is rotated back about the
 * frame centre, then compared against the local box. `tolerance` widens hairline frames (lines with
 * `h = 0`) so they stay clickable.
 */
export function pointInFrame(frame: Frame, x: number, y: number, tolerance = 0): boolean {
  const cx = frame.x + frame.w / 2;
  const cy = frame.y + frame.h / 2;
  let dx = x - cx;
  let dy = y - cy;
  const rot = frame.rot ?? 0;
  if (rot) {
    const rad = (-rot * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const rx = dx * cos - dy * sin;
    const ry = dx * sin + dy * cos;
    dx = rx;
    dy = ry;
  }
  return Math.abs(dx) <= frame.w / 2 + tolerance && Math.abs(dy) <= frame.h / 2 + tolerance;
}

/** Topmost block under a canvas point (front of the drawing order first). */
export function hitTest(page: Page | null | undefined, x: number, y: number): Block | null {
  if (!page) return null;
  for (let index = page.blocks.length - 1; index >= 0; index -= 1) {
    const block = page.blocks[index];
    const tolerance = Math.max(2, (block.stroke?.w ?? 0) / 2 + 1);
    if (pointInFrame(block.frame, x, y, tolerance)) return block;
  }
  return null;
}

/**
 * A picture that the viewer treats as the page itself: an image layer (or picture fill) whose
 * visible box covers almost the whole canvas.
 */
export function isFullBleed(deck: Deck, block: Block): boolean {
  const picture = imageLayer(block) !== null || paintObject(block.fill)?.kind === "picture";
  if (!picture) return false;
  const area = deck.canvas.w * deck.canvas.h;
  if (area <= 0) return false;
  const box = aabb(block.frame);
  return box.w * box.h >= area * 0.94;
}

/** Media layer of a block that a "replace picture/video" action can target. */
export function mediaLayerOf(block: Block | null | undefined): ImageLayer | { type: "video"; src: string } | null {
  if (!block) return null;
  return imageLayer(block) ?? videoLayer(block) ?? null;
}
