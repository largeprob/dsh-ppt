/**
 * Types and render helpers for the deck format `pptx-deck/2`.
 *
 * The authoritative definition lives in `data/design/*.model.json`:
 * a deck is `{ format, canvas, pages }`; a page is `{ name?, bg?, transition?, timeline?, blocks }`;
 * a block is `{ id, frame, geom?, fill?, stroke?, alpha?, effects?, clip?, content? }` — there is no
 * `kind`, the kind is implied by the content layers (`text` / `image` / `video` / `chart` / `group`).
 * Geometry paths are already in the block's local coordinate space (0..frame.w, 0..frame.h), so
 * nothing is scaled at render time any more.
 */

import type { TimelineEntry, TransitionUsage, VisualEffect } from "./animations";

export type FontRef = {
  family: string;
  weight: number;
  file: string;
};

export type DeckMeta = {
  id: string;
  name: string;
  slideCount: number;
  width: number;
  height: number;
  createdAt: string;
  sourceBytes: number;
  fonts: FontRef[];
  /** Where the deck came from: an uploaded pptx, a structure bundle zip, or a bare structure.json. */
  source?: "pptx" | "bundle" | "json" | string;
  mediaCount?: number;
  missingMedia?: number;
};

/* -------------------------------- paint -------------------------------- */

/** Percentage rectangle (a:srcRect / a:fillRect): values are percentages, negatives allowed. */
export type ColorRect = { l: number; t: number; r: number; b: number };

export type PaintStop = { pos: number; color: string; alpha?: number };

export type SolidPaint = { kind: "solid"; color: string; alpha?: number };
export type GradientPaint = { kind: "gradient"; stops: PaintStop[]; type?: "linear" | "radial"; angle?: number };
export type PicturePaint = { kind: "picture"; src: string; crop?: ColorRect; rect?: ColorRect; tile?: boolean };
export type PatternPaint = { kind: "pattern"; prst?: string | null };
export type NonePaint = { kind: "none" };

export type PaintObject = SolidPaint | GradientPaint | PicturePaint | PatternPaint | NonePaint;

/** `"#RRGGBB"` (opaque solid shorthand) or the explicit object form. */
export type Paint = string | PaintObject;

export function paintObject(paint: Paint | null | undefined): PaintObject | null {
  return paint && typeof paint === "object" ? paint : null;
}

/* -------------------------------- geometry -------------------------------- */

export type GeomPreset = { kind: "preset"; prst: string; adj?: number[] };
export type GeomPath = { d: string; closed: boolean };
export type GeomPaths = { kind: "paths"; paths: GeomPath[] };
export type Geom = GeomPreset | GeomPaths;

/* -------------------------------- stroke -------------------------------- */

export type DashPreset =
  | "solid"
  | "dot"
  | "sysDot"
  | "dash"
  | "sysDash"
  | "lgDash"
  | "dashDot"
  | "sysDashDot"
  | "lgDashDot"
  | "lgDashDotDot"
  | "sysDashDotDot";

export type Dash = DashPreset | { custom: number[] };
export type ArrowType = "none" | "triangle" | "stealth" | "oval" | "diamond" | "arrow";
export type ArrowEnd = { type: ArrowType; w?: "sm" | "md" | "lg"; len?: "sm" | "md" | "lg" };

export type Stroke = {
  paint: Paint;
  w: number;
  dash?: Dash;
  cap?: "flat" | "round" | "square";
  join?: "miter" | "round" | "bevel";
  miterLimit?: number;
  head?: ArrowEnd;
  tail?: ArrowEnd;
};

/* --------------------------------- text --------------------------------- */

export type FontSpec = string | { latin?: string; ea?: string; cs?: string };
export type LineHeight = number | { px: number };
export type TextAlign = "l" | "ctr" | "r" | "just" | "dist";

/** One style shape used at text / paragraph / run level; per-property cascade run → para → text. */
export type TextStyle = {
  /** Font size in px (the v1 `sz` was pt and needs no ×4/3 any more). */
  size?: number;
  font?: FontSpec;
  fill?: Paint;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean | "double";
  strike?: "none" | "single" | "double";
  letterSpacing?: number;
  align?: TextAlign;
  lineHeight?: LineHeight;
  spaceBefore?: number;
  spaceAfter?: number;
  indent?: number;
};

export type TextRun = { text: string; style?: TextStyle };
export type BreakRun = { type: "break"; style?: TextStyle };
export type Run = TextRun | BreakRun;

export type Para = { style?: TextStyle; runs: Run[] };

export type TextBox = {
  anchor?: "t" | "ctr" | "b";
  wrap?: "square" | "none";
  /** [top, right, bottom, left] in px. */
  padding?: [number, number, number, number];
  autofit?: "none" | "shrink" | "resize";
};

export type TextLayer = { type: "text"; text?: string; box?: TextBox; style?: TextStyle; paras?: Para[] };
export type ImageLayer = {
  type: "image";
  src: string;
  srcW?: number;
  srcH?: number;
  crop?: ColorRect;
  rect?: ColorRect;
  alt?: string;
};
export type VideoLayer = { type: "video"; src: string; poster?: string; autoplay?: boolean; loop?: boolean };
/**
 * A browser-rendered ECharts chart. `option` is an ordinary ECharts option object (JSON only: no
 * functions, no external map/image resources), rendered by the workspace with the SVG renderer.
 */
export type ChartLayer = {
  type: "chart";
  option: Record<string, unknown>;
  /** ECharts theme object (see echarts.init's second argument). */
  theme?: Record<string, unknown>;
  /** Renderer for the browser surface and exports; only SVG is registered. */
  renderer?: "svg";
  /** Replay ECharts' own mount animation; slides default to a static chart. */
  animation?: boolean;
  /** Chart background; defaults to transparent so the slide background shows through. */
  background?: string;
};
export type GroupLayer = { type: "group"; childSpace: { w: number; h: number }; children: Block[] };
export type Layer = TextLayer | ImageLayer | VideoLayer | ChartLayer | GroupLayer;
export type LayerType = Layer["type"];
export type LayerOfType<T extends LayerType> = Extract<Layer, { type: T }>;

export type FidelityOrigin = "sp" | "pic" | "cxnSp" | "graphicFrame" | "grpSp";

/* --------------------------------- block --------------------------------- */

export type Frame = {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Rotation in degrees, clockwise, about the frame centre. */
  rot?: number;
  flipH?: boolean;
  flipV?: boolean;
};

export type Block = {
  id: string;
  name?: string;
  frame: Frame;
  geom?: Geom;
  fill?: Paint;
  stroke?: Stroke;
  /** Whole-block opacity 0..1 (default 1). */
  alpha?: number;
  effects?: VisualEffect[];
  clip?: "none" | "geom";
  content?: Layer[];
  fidelity?: { origin: FidelityOrigin };
};

/* ---------------------------------- page ---------------------------------- */

export type Page = {
  name?: string;
  bg?: Paint;
  transition?: TransitionUsage;
  timeline?: TimelineEntry[];
  blocks: Block[];
};

export type Deck = {
  format: "pptx-deck/2";
  canvas: { w: number; h: number };
  pages: Page[];
};

/** A parsed (or synthesised) timeline entry; `target` is always present here. */
export type TimelineItem = TimelineEntry & { target: string };

export const DECK_FORMAT = "pptx-deck/2";

/* -------------------------------- layers -------------------------------- */

/** First content layer of one type (unknown layer types are ignored, per the format contract). */
export function layerOf<T extends LayerType>(block: Block | null | undefined, type: T): LayerOfType<T> | null {
  for (const layer of block?.content ?? []) {
    if ((layer as { type: string }).type === type) return layer as LayerOfType<T>;
  }
  return null;
}

export const textLayer = (block: Block | null | undefined): TextLayer | null => layerOf(block, "text");
export const imageLayer = (block: Block | null | undefined): ImageLayer | null => layerOf(block, "image");
export const videoLayer = (block: Block | null | undefined): VideoLayer | null => layerOf(block, "video");
export const chartLayer = (block: Block | null | undefined): ChartLayer | null => layerOf(block, "chart");
export const groupLayer = (block: Block | null | undefined): GroupLayer | null => layerOf(block, "group");

/** Human label derived from the content layers (there is no `kind` field any more). */
export function kindLabel(block: Block | null | undefined): string {
  if (!block) return "空";
  if (groupLayer(block)) return "组合";
  if (videoLayer(block)) return "视频";
  if (imageLayer(block)) return "图片";
  if (chartLayer(block)) return "图表";
  if (paintObject(block.fill)?.kind === "picture") return "图片";
  const text = textLayer(block);
  if (text && !block.fill && !block.stroke) return "文本";
  if (text) return "文本";
  if (block.stroke && !block.fill) return "线条";
  return "形状";
}

/** Whether a block is a bare text box with nothing to draw (a PPTX ghost placeholder). */
export function isPlaceholder(block: Block | null | undefined): boolean {
  if (!block) return false;
  const text = textLayer(block);
  if (!text) return false;
  if (plainText(block).trim().length > 0) return false;
  const layers = block.content ?? [];
  if (layers.some((layer) => layer.type !== "text")) return false;
  return !block.fill && !block.stroke;
}

/** Plain text of a block's text layer (`text` shorthand or paragraphs, break runs become `\n`). */
export function plainText(block: Block | null | undefined): string {
  const text = textLayer(block);
  if (!text) return "";
  if (typeof text.text === "string") return text.text;
  return (text.paras ?? [])
    .map((para) =>
      (para.runs ?? [])
        .map((run) => ("text" in run && typeof run.text === "string" ? run.text : "\n"))
        .join(""),
    )
    .join("\n");
}

/* --------------------------- resolved text style --------------------------- */

export type ResolvedTextStyle = {
  size: number;
  font: FontSpec | null;
  fill: Paint;
  bold: boolean;
  italic: boolean;
  underline: boolean | "double";
  strike: "none" | "single" | "double";
  letterSpacing: number;
  align: TextAlign;
  lineHeight: LineHeight | null;
  spaceBefore: number;
  spaceAfter: number;
  indent: number;
};

/** Renderer defaults: the last link of the per-property cascade. */
export const DEFAULT_TEXT_STYLE: ResolvedTextStyle = {
  size: 18,
  font: null,
  fill: "#1E1E1E",
  bold: false,
  italic: false,
  underline: false,
  strike: "none",
  letterSpacing: 0,
  align: "l",
  lineHeight: null,
  spaceBefore: 0,
  spaceAfter: 0,
  indent: 0,
};

const STYLE_KEYS = [
  "size",
  "font",
  "fill",
  "bold",
  "italic",
  "underline",
  "strike",
  "letterSpacing",
  "align",
  "lineHeight",
  "spaceBefore",
  "spaceAfter",
  "indent",
] as const satisfies readonly (keyof TextStyle)[];

/**
 * Per-property cascade run → para → text layer → renderer default. Missing fields fall through, so
 * sparse layers (the importer's `Compact`) keep inherited values.
 */
export function resolveStyle(
  layer: TextLayer | null | undefined,
  para?: Para | null,
  run?: Run | null,
): ResolvedTextStyle {
  const sources: (TextStyle | undefined)[] = [run?.style, para?.style, layer?.style];
  const resolved: Record<string, unknown> = { ...DEFAULT_TEXT_STYLE };
  for (const key of STYLE_KEYS) {
    for (const source of sources) {
      const value = source?.[key];
      if (value !== undefined && value !== null) {
        resolved[key] = value;
        break;
      }
    }
  }
  return resolved as ResolvedTextStyle;
}

/* --------------------------------- paint css --------------------------------- */

/** CSS colour for a paint: string shorthand, solid, gradient (radial / linear). */
export function paintCss(paint: Paint | null | undefined): string {
  if (paint === undefined || paint === null) return "transparent";
  if (typeof paint === "string") return paint;
  switch (paint.kind) {
    case "solid":
      return rgba(paint.color, paint.alpha ?? 1);
    case "gradient":
      return gradientCss(paint);
    case "none":
      return "transparent";
    case "picture":
      // A shape filled with a picture: the renderer paints it as an <img>, not as a CSS colour.
      return "transparent";
    case "pattern":
      return "transparent";
    default:
      return "transparent";
  }
}

function gradientCss(paint: GradientPaint): string {
  const stops = (paint.stops ?? [])
    .map((stop) => `${rgba(stop.color, stop.alpha ?? 1)} ${round1(stop.pos)}%`)
    .join(", ");
  if (stops.length === 0) return "transparent";
  if (paint.type === "radial") return `radial-gradient(circle, ${stops})`;
  // DrawingML angles are clockwise from 3 o'clock; CSS gradients from 12 o'clock.
  return `linear-gradient(${round1((paint.angle ?? 0) + 90)}deg, ${stops})`;
}

/** Best-effort single colour for contexts that cannot take a gradient (SVG stroke, borders). */
export function paintColor(paint: Paint | null | undefined): string {
  if (paint === undefined || paint === null) return "transparent";
  if (typeof paint === "string") return paint;
  switch (paint.kind) {
    case "solid":
      return rgba(paint.color, paint.alpha ?? 1);
    case "gradient":
      return paint.stops?.[0] ? rgba(paint.stops[0].color, paint.stops[0].alpha ?? 1) : "transparent";
    default:
      return "transparent";
  }
}

/* --------------------------------- geometry --------------------------------- */

export type PathShape = { d: string; closed: boolean };

/**
 * Compiled outline of a block, in local coordinates (0..w, 0..h). Presets are compiled to paths
 * (`rect` / `roundRect` / `ellipse` / `line`; unknown presets fall back to a rectangle) and explicit
 * paths are returned as they are — v2 stores them in the local space already, so no scaling.
 */
export function pathD(geom: Geom | null | undefined, w: number, h: number): PathShape[] {
  if (geom && geom.kind === "paths") {
    return (geom.paths ?? [])
      .filter((path) => typeof path.d === "string" && path.d.length > 0)
      .map((path) => ({ d: path.d, closed: path.closed !== false }));
  }

  const prst = geom && geom.kind === "preset" ? geom.prst : "rect";
  switch (prst) {
    case "line":
      return [{ d: `M 0 0 L ${n(w)} ${n(h)}`, closed: false }];
    case "ellipse":
    case "circle":
      return [{ d: ellipsePathD(w, h), closed: true }];
    case "triangle":
      // Isosceles triangle, apex at top centre — the same geometry as DrawingML's `triangle` preset.
      return [{ d: `M ${n(w / 2)} 0 L ${n(w)} ${n(h)} L 0 ${n(h)} Z`, closed: true }];
    case "rtTriangle":
      return [{ d: `M 0 0 L ${n(w)} ${n(h)} L 0 ${n(h)} Z`, closed: true }];
    case "diamond":
      return [{ d: `M ${n(w / 2)} 0 L ${n(w)} ${n(h / 2)} L ${n(w / 2)} ${n(h)} L 0 ${n(h / 2)} Z`, closed: true }];
    case "roundRect": {
      const adj = geom && geom.kind === "preset" ? geom.adj?.[0] : undefined;
      const ratio = adj === undefined ? 0.16667 : adj / 100000;
      return [{ d: roundRectPathD(w, h, Math.min(w, h) * Math.max(0, Math.min(0.5, ratio))), closed: true }];
    }
    default:
      return [{ d: rectPathD(w, h), closed: true }];
  }
}

/** All path data of a block joined into one `d` (used for stroking and for clipping). */
export function joinPathD(shapes: PathShape[]): string {
  return shapes.map((shape) => shape.d).join(" ");
}

export function rectPathD(w: number, h: number): string {
  return `M 0 0 L ${n(w)} 0 L ${n(w)} ${n(h)} L 0 ${n(h)} Z`;
}

function ellipsePathD(w: number, h: number): string {
  const rx = w / 2;
  const ry = h / 2;
  return `M ${round1(rx)},0 A ${round1(rx)},${round1(ry)} 0 1,0 ${round1(rx)},${round1(h)} A ${round1(rx)},${round1(
    ry,
  )} 0 1,0 ${round1(rx)},0 Z`;
}

function roundRectPathD(w: number, h: number, r: number): string {
  if (r <= 0) return rectPathD(w, h);
  const radius = Math.min(r, w / 2, h / 2);
  return (
    `M ${n(radius)} 0 L ${n(w - radius)} 0 ` +
    `A ${n(radius)} ${n(radius)} 0 0 1 ${n(w)} ${n(radius)} ` +
    `L ${n(w)} ${n(h - radius)} A ${n(radius)} ${n(radius)} 0 0 1 ${n(w - radius)} ${n(h)} ` +
    `L ${n(radius)} ${n(h)} A ${n(radius)} ${n(radius)} 0 0 1 0 ${n(h - radius)} ` +
    `L 0 ${n(radius)} A ${n(radius)} ${n(radius)} 0 0 1 ${n(radius)} 0 Z`
  );
}

/* ---------------------------------- frame ---------------------------------- */

export type Aabb = { x: number; y: number; w: number; h: number };

/** Visible axis-aligned box of a frame rotated about its centre (rotation is not stored). */
export function aabb(frame: Frame): Aabb {
  const rot = frame.rot ?? 0;
  if (!rot) return { x: frame.x, y: frame.y, w: frame.w, h: frame.h };
  const rad = (rot * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const w = frame.w * cos + frame.h * sin;
  const h = frame.w * sin + frame.h * cos;
  const cx = frame.x + frame.w / 2;
  const cy = frame.y + frame.h / 2;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

/* ---------------------------------- misc ---------------------------------- */

export function pageLabel(page: Page | null | undefined, fallback = "未命名页"): string {
  if (!page) return fallback;
  const named = (page.name ?? "").trim();
  if (named.length > 0) return named;

  const candidates = (page.blocks ?? [])
    .map((block) => {
      const text = textLayer(block);
      const value = text ? plainText(block).trim() : "";
      return { text: value, x: block.frame.x, y: block.frame.y, size: text ? resolveStyle(text).size : 0 };
    })
    .filter((item) => item.text.length > 0);

  const biggest = candidates.filter((item) => [...item.text].length >= 2).sort((a, b) => b.size - a.size)[0];
  return biggest ? biggest.text.slice(0, 12) : fallback;
}

/** Largest visible text on a page (used by the rail and the deck covers). */
export function firstTextContent(page: Page | null | undefined): string {
  let best = "";
  for (const block of page?.blocks ?? []) {
    const text = plainText(block).trim();
    if (text.length > best.length) best = text;
  }
  return best;
}

/** Python's round(x, 1): ties to even, matching the oracle's pixel output. */
export function round1(value: number): number {
  if (!Number.isFinite(value)) return value;
  const scaled = value * 10;
  const floor = Math.floor(scaled);
  const diff = scaled - floor;
  let rounded: number;
  if (Math.abs(diff - 0.5) < 1e-9) {
    rounded = floor % 2 === 0 ? floor : floor + 1;
  } else {
    rounded = Math.round(scaled);
  }
  return rounded / 10;
}

/** Formats a pixel value the way the renderer does (`89.5`, `12.0`). */
export function n(value: number): string {
  const rounded = round1(value);
  if (Number.isInteger(rounded)) return `${rounded}.0`;
  return String(rounded);
}

export function hexToRgb(hex: string): [number, number, number] | null {
  const raw = hex.trim().replace(/^#/, "");
  if (raw.length === 3) {
    const [r, g, b] = raw.split("").map((c) => parseInt(c + c, 16));
    return [r, g, b];
  }
  if (raw.length === 6 || raw.length === 8) {
    const r = parseInt(raw.slice(0, 2), 16);
    const g = parseInt(raw.slice(2, 4), 16);
    const b = parseInt(raw.slice(4, 6), 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
    return [r, g, b];
  }
  return null;
}

export function rgba(hex: string | undefined | null, alpha: number): string {
  const rgb = hexToRgb(hex ?? "");
  if (!rgb) return "transparent";
  const [r, g, b] = rgb;
  const a = Math.min(1, Math.max(0, alpha));
  const text = String(round1(a));
  return `rgba(${r},${g},${b},${text})`;
}

export function basename(path: string | undefined | null): string {
  if (!path) return "";
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] ?? "";
}

let mediaWorkspace = "";
let mediaKind: "template" | "creation" = "template";

/** The embedded workspace resolves media through the plugin's own route. */
export function setMediaWorkspace(workspace: string, kind: "template" | "creation" = "template"): void {
  mediaWorkspace = workspace;
  mediaKind = kind;
}

export function mediaUrl(deckId: string, src: string | undefined | null): string | null {
  const file = basename(src);
  if (!file) return null;
  const kind = mediaKind === "creation" ? "&kind=creation" : "";
  const query = `workspace=${encodeURIComponent(mediaWorkspace)}&id=${encodeURIComponent(deckId)}&file=${encodeURIComponent(file)}${kind}`;
  return `/dsh-ppt/api/template/media?${query}`;
}

/** Percentages may arrive as 0..100 (model) or 0..1 (importer); normalise to a fraction. */
export function fraction(value: number | undefined | null): number {
  const raw = value ?? 0;
  if (!Number.isFinite(raw)) return 0;
  return Math.abs(raw) > 1 ? raw / 100 : raw;
}
