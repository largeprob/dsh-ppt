import {
  useEffect,
  useId,
  useRef,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import {
  fraction,
  joinPathD,
  mediaUrl,
  n,
  paintColor,
  paintCss,
  paintObject,
  pathD,
  plainText,
  resolveStyle,
  groupLayer,
  chartLayer,
  imageLayer,
  textLayer,
  videoLayer,
  type Block,
  type ColorRect,
  type Dash,
  type GroupLayer,
  type Paint,
  type Para,
  type PathShape,
  type Run,
  type TextAlign,
  type TextLayer,
  type TextStyle,
} from "../lib/structure";
import { fontStack } from "../lib/fonts";
import { ChartView } from "./ChartView";

type Props = {
  deckId: string;
  block: Block;
  /** Drawing order inside the page (later paints on top). */
  z?: number;
  selected?: boolean;
  interactive?: boolean;
  editing?: boolean;
  /** Generated entrance-effect class (`fx-…`), null when the block has no effect. */
  animationClass?: string | null;
  /** Generated visual-effect classes (`vx-…`) from `block.effects`. */
  effectClasses?: string[];
  /** Presentation mode: block not revealed yet. */
  hidden?: boolean;
  onSelect?: (block: Block) => void;
  onStartEdit?: (block: Block) => void;
  onContextMenu?: (block: Block, x: number, y: number) => void;
  onCommitText?: (block: Block, content: string) => void;
  onCancelEdit?: () => void;
  /** Timeline lookup for group children (their entries live on the same page track). */
  effectFor?: (blockId: string) => { className: string | null; hidden: boolean };
};

const ANCHOR_JUSTIFY: Record<string, string> = {
  t: "flex-start",
  ctr: "center",
  b: "flex-end",
};

const ALIGN: Record<TextAlign, CSSProperties["textAlign"]> = {
  l: "left",
  ctr: "center",
  r: "right",
  just: "justify",
  dist: "justify",
};

const DASH_PRESETS: Record<string, number[]> = {
  solid: [],
  dot: [1, 1],
  sysDot: [1, 1],
  dash: [4, 3],
  sysDash: [3, 1],
  lgDash: [8, 3],
  dashDot: [4, 3, 1, 3],
  sysDashDot: [3, 1, 1, 1],
  lgDashDot: [8, 3, 1, 3],
  lgDashDotDot: [8, 3, 1, 3, 1, 3],
  sysDashDotDot: [3, 1, 1, 1, 1, 1],
};

function px(value: number): string {
  return `${n(value)}px`;
}

function lineHeightCss(value: number | { px: number } | null): string | undefined {
  if (value === null || value === undefined) return undefined;
  if (typeof value === "number") return value > 0 ? String(value) : undefined;
  return value.px > 0 ? px(value.px) : undefined;
}

function dashArray(dash: Dash | undefined, width: number): string | undefined {
  if (!dash) return undefined;
  const unit = Math.max(width, 1);
  const values = typeof dash === "string" ? (DASH_PRESETS[dash] ?? []) : (dash.custom ?? []);
  if (values.length === 0) return undefined;
  return values.map((value) => (value * unit).toFixed(2)).join(" ");
}

/** Paragraphs of a text layer: `paras` when present, otherwise the `text` shorthand (one per line). */
function paragraphsOf(layer: TextLayer) {
  if (Array.isArray(layer.paras)) return layer.paras;
  if (typeof layer.text === "string") {
    return layer.text.split("\n").map((line) => ({ runs: [{ text: line }] }));
  }
  return [];
}

function runCss(layer: TextLayer, para: Para | null, run: Run | null): CSSProperties {
  const style = resolveStyle(layer, para, run);
  const decorations: string[] = [];
  if (style.underline) decorations.push("underline");
  if (style.strike && style.strike !== "none") decorations.push("line-through");
  return {
    fontSize: px(style.size),
    color: paintCss(style.fill),
    fontFamily: fontStack(style.font),
    fontWeight: style.bold ? 700 : 400,
    fontStyle: style.italic ? "italic" : undefined,
    letterSpacing: style.letterSpacing ? px(style.letterSpacing) : undefined,
    textDecorationLine: decorations.length > 0 ? decorations.join(" ") : undefined,
    textDecorationStyle: style.underline === "double" ? "double" : undefined,
  };
}

/** SVG paint for a fill: solid colours inline, gradients through a generated `<defs>` entry. */
function svgFill(paint: Paint | undefined, gradientId: string, w: number, h: number): { fill: string; defs: ReactNode } {
  if (paint === undefined || paint === null) return { fill: "none", defs: null };
  if (typeof paint === "string") return { fill: paint, defs: null };
  if (paint.kind === "solid") return { fill: paintColor(paint), defs: null };
  if (paint.kind !== "gradient") return { fill: "none", defs: null };

  const stops = paint.stops ?? [];
  if (stops.length === 0) return { fill: "none", defs: null };
  if (stops.length === 1) return { fill: paintColor(paint), defs: null };

  const children = stops.map((stop, index) => (
    <stop key={index} offset={`${stop.pos}%`} stopColor={stop.color} stopOpacity={stop.alpha ?? 1} />
  ));

  if (paint.type === "radial") {
    return {
      fill: `url(#${gradientId})`,
      defs: (
        <radialGradient id={gradientId} gradientUnits="userSpaceOnUse" cx={w / 2} cy={h / 2} r={Math.max(w, h) / 2}>
          {children}
        </radialGradient>
      ),
    };
  }

  // DrawingML angles run clockwise from 3 o'clock; project the shape onto that direction.
  const rad = ((paint.angle ?? 0) * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);
  const length = Math.abs(w * ux) + Math.abs(h * uy);
  return {
    fill: `url(#${gradientId})`,
    defs: (
      <linearGradient
        id={gradientId}
        gradientUnits="userSpaceOnUse"
        x1={w / 2 - (ux * length) / 2}
        y1={h / 2 - (uy * length) / 2}
        x2={w / 2 + (ux * length) / 2}
        y2={h / 2 + (uy * length) / 2}
      >
        {children}
      </linearGradient>
    ),
  };
}

/** Geom fill + stroke as one SVG. The viewBox is padded so hairline frames (lines with h = 0) keep
 * their stroke width instead of being squashed by a degenerate viewport. */
function ShapePaint({ block, shapes }: { block: Block; shapes: PathShape[] }) {
  const gradientId = `g${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const stroke = block.stroke;
  const w = Math.max(block.frame.w, 0);
  const h = Math.max(block.frame.h, 0);
  const pad = Math.max(4, (stroke?.w ?? 0) + 2);

  const closed = joinPathD(shapes.filter((shape) => shape.closed));
  const all = joinPathD(shapes);
  const hasFill = block.fill !== undefined && block.fill !== null && paintObject(block.fill)?.kind !== "picture";
  const { fill, defs } = svgFill(block.fill, gradientId, w, h);
  const flip = block.frame.flipH || block.frame.flipV ? `scale(${block.frame.flipH ? -1 : 1}, ${block.frame.flipV ? -1 : 1})` : undefined;

  return (
    <svg
      className="el-shape"
      viewBox={`${-pad} ${-pad} ${w + pad * 2} ${h + pad * 2}`}
      preserveAspectRatio="none"
      style={{ left: px(-pad), top: px(-pad), width: px(w + pad * 2), height: px(h + pad * 2), transform: flip }}
      aria-hidden="true"
    >
      {defs ? <defs>{defs}</defs> : null}
      {hasFill && closed ? <path d={closed} fill={fill} fillRule="evenodd" stroke="none" /> : null}
      {stroke && all ? (
        <path
          d={all}
          fill="none"
          stroke={paintColor(stroke.paint)}
          strokeWidth={Math.max(stroke.w, 0)}
          strokeDasharray={dashArray(stroke.dash, stroke.w)}
          strokeLinecap={stroke.cap === "square" ? "square" : stroke.cap === "round" ? "round" : "butt"}
          strokeLinejoin={stroke.join === "round" ? "round" : stroke.join === "bevel" ? "bevel" : "miter"}
          strokeMiterlimit={stroke.miterLimit}
        />
      ) : null}
    </svg>
  );
}

/** Image layer / picture fill: the picture is stretched into the frame, honouring `rect` and `crop`. */
function MediaPaint({
  deckId,
  src,
  crop,
  rect,
  alt,
  w,
  h,
}: {
  deckId: string;
  src: string;
  crop?: ColorRect;
  rect?: ColorRect;
  alt?: string;
  w: number;
  h: number;
}) {
  const url = mediaUrl(deckId, src);
  if (!url) return null;

  const sL = fraction(crop?.l);
  const sT = fraction(crop?.t);
  const sR = fraction(crop?.r);
  const sB = fraction(crop?.b);
  const l = fraction(rect?.l);
  const t = fraction(rect?.t);
  const r = fraction(rect?.r);
  const b = fraction(rect?.b);

  const dw = (w * (1 - l - r)) / Math.max(1e-3, 1 - sL - sR);
  const dh = (h * (1 - t - b)) / Math.max(1e-3, 1 - sT - sB);
  const dl = l * w - sL * dw;
  const dt = t * h - sT * dh;
  // A crop must take effect even when there is no explicit stretch rect: the image is larger than
  // the frame and positioned so the cropped-away part falls outside it. (Export writes the same
  // crop as a:srcRect, so the preview and the .pptx stay in step.)
  const stretched = Math.abs(dl) > 0.01 || Math.abs(dt) > 0.01 || Math.abs(dw - w) > 0.01 || Math.abs(dh - h) > 0.01;

  return (
    <div className="el-media">
      <img
        src={url}
        alt={alt ?? ""}
        draggable={false}
        onError={(event) => {
          // A structure that references media missing from the bundle shows an empty box, not a
          // broken-image glyph.
          const box = event.currentTarget.parentElement;
          event.currentTarget.style.display = "none";
          box?.classList.add("is-missing");
        }}
        style={stretched ? { position: "absolute", left: px(dl), top: px(dt), width: px(dw), height: px(dh) } : undefined}
      />
    </div>
  );
}

function VideoPaint({ deckId, src, poster, autoplay, loop }: { deckId: string; src: string; poster?: string; autoplay?: boolean; loop?: boolean }) {
  const url = mediaUrl(deckId, src);
  if (!url) return null;
  const posterUrl = poster ? mediaUrl(deckId, poster) : null;
  return (
    <div className="el-media el-video">
      <video
        src={url}
        poster={posterUrl ?? undefined}
        controls
        playsInline
        autoPlay={autoplay}
        loop={loop}
        preload="metadata"
        onError={(event) => event.currentTarget.parentElement?.classList.add("is-missing")}
      />
    </div>
  );
}

/** Text layer: one `<p>` per paragraph, one `<span>` per run, per-property style cascade. */
function TextPaint({ layer }: { layer: TextLayer }) {
  const box = layer.box ?? {};
  const padding = box.padding ?? [0, 0, 0, 0];
  const wrap = box.wrap ?? "square";
  const paras = paragraphsOf(layer);

  return (
    <div
      className="el-text"
      style={{
        padding: `${px(padding[0])} ${px(padding[1])} ${px(padding[2])} ${px(padding[3])}`,
        justifyContent: ANCHOR_JUSTIFY[box.anchor ?? "t"] ?? "flex-start",
        whiteSpace: wrap === "none" ? "nowrap" : undefined,
      }}
    >
      {paras.map((para, paraIndex) => {
        const style = resolveStyle(layer, para, null);
        return (
          <p
            key={paraIndex}
            style={{
              textAlign: ALIGN[style.align] ?? "left",
              fontSize: px(style.size),
              lineHeight: lineHeightCss(style.lineHeight),
              marginTop: style.spaceBefore ? px(style.spaceBefore) : undefined,
              marginBottom: style.spaceAfter ? px(style.spaceAfter) : undefined,
              textIndent: style.indent ? px(style.indent) : undefined,
              whiteSpace: wrap === "none" ? "nowrap" : undefined,
            }}
          >
            {para.runs.length === 0 ? (
              <br />
            ) : (
              para.runs.map((run, runIndex) =>
                "text" in run ? (
                  <span key={runIndex} style={runCss(layer, para, run)}>
                    {run.text}
                  </span>
                ) : (
                  <br key={runIndex} />
                ),
              )
            )}
          </p>
        );
      })}
    </div>
  );
}

/** In-place editor: a contentEditable overlay that keeps the box's own typography. */
function TextEditor({
  block,
  layer,
  onCommit,
  onCancel,
}: {
  block: Block;
  layer: TextLayer;
  onCommit: (content: string) => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const done = useRef(false);
  const content = plainText(block);
  const box = layer.box ?? {};
  const padding = box.padding ?? [0, 0, 0, 0];
  const para = paragraphsOf(layer)[0] ?? null;
  const run = para?.runs.find((item) => "text" in item) ?? null;
  const style = resolveStyle(layer, para, run);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    // StrictMode replays mount → cleanup → mount on the same instance, so the "already finished"
    // latch must be re-armed here, not only in useState.
    done.current = false;
    node.textContent = content;
    node.focus();
    const range = document.createRange();
    range.selectNodeContents(node);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    return () => {
      done.current = true;
    };
  }, [block.id, content]);

  const finish = (commit: boolean) => {
    if (done.current) return;
    done.current = true;
    const text = (ref.current?.innerText ?? "").replace(/\r\n/g, "\n");
    if (commit) onCommit(text);
    else onCancel();
  };

  return (
    <div
      className="el-edit"
      ref={ref}
      contentEditable
      suppressContentEditableWarning
      spellCheck={false}
      style={{
        padding: `${px(padding[0])} ${px(padding[1])} ${px(padding[2])} ${px(padding[3])}`,
        justifyContent: ANCHOR_JUSTIFY[box.anchor ?? "t"] ?? "flex-start",
        textAlign: ALIGN[style.align] ?? "left",
        ...runCss(layer, para, run),
        lineHeight: lineHeightCss(style.lineHeight) ?? "1.25",
      }}
      onBlur={() => finish(true)}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          finish(false);
        }
        if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
          event.preventDefault();
          finish(true);
        }
      }}
    />
  );
}

/** Group layer: children live in `childSpace` and are mapped onto the outer frame. */
function GroupPaint({ deckId, layer, width, height, effectFor }: { deckId: string; layer: GroupLayer; width: number; height: number; effectFor?: Props["effectFor"] }) {
  const sx = layer.childSpace.w > 0 ? width / layer.childSpace.w : 1;
  const sy = layer.childSpace.h > 0 ? height / layer.childSpace.h : 1;
  return (
    <div className="el-group" style={{ width: px(width), height: px(height), transform: `scale(${sx}, ${sy})` }}>
      {layer.children.map((child, index) => {
        const effect = effectFor?.(child.id);
        return (
          <ElementView
            key={child.id}
            deckId={deckId}
            block={child}
            z={index}
            interactive={false}
            animationClass={effect?.hidden ? null : (effect?.className ?? null)}
            hidden={effect?.hidden ?? false}
          />
        );
      })}
    </div>
  );
}

export function ElementView({
  deckId,
  block,
  z = 0,
  selected,
  interactive = true,
  editing = false,
  animationClass = null,
  effectClasses = [],
  hidden = false,
  onSelect,
  onStartEdit,
  onContextMenu,
  onCommitText,
  onCancelEdit,
  effectFor,
}: Props) {
  const { frame } = block;
  const rot = frame.rot ?? 0;
  const text = textLayer(block);
  const image = imageLayer(block);
  const video = videoLayer(block);
  const chart = chartLayer(block);
  const group = groupLayer(block);
  const picture = (() => {
    const paint = paintObject(block.fill);
    return paint && paint.kind === "picture" ? paint : null;
  })();

  const width = Math.max(frame.w, 0);
  const height = Math.max(frame.h, 0);
  const shapes = pathD(block.geom, width, height);
  const closed = joinPathD(shapes.filter((shape) => shape.closed));
  const showShape = Boolean(block.fill || block.stroke);
  const thin = width < 2 || height < 2;

  const classes = ["slide-el"];
  if (thin) classes.push("is-thin");
  if (interactive) classes.push("is-selectable");
  if (editing) classes.push("is-editing");
  for (const effectClass of effectClasses) {
    if (effectClass) classes.push(effectClass);
  }

  const paintClasses = ["el-paint"];
  if (animationClass) {
    paintClasses.push("el-anim", animationClass);
  }

  const style: CSSProperties = {
    left: px(frame.x),
    top: px(frame.y),
    width: px(width),
    height: px(height),
    zIndex: z,
    transform: rot ? `rotate(${Math.round(rot * 10) / 10}deg)` : undefined,
    visibility: hidden ? "hidden" : undefined,
  };

  const paintStyle: CSSProperties = {
    opacity: block.alpha ?? 1,
  };

  // Fill and stroke always follow the outline; content follows it only when `clip: "geom"`.
  const geomClip: CSSProperties | undefined = closed ? { clipPath: `path("${closed}")` } : undefined;
  const contentClip: CSSProperties | undefined = block.clip === "geom" ? geomClip : undefined;

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!interactive || editing) return;
    event.stopPropagation();
    onSelect?.(block);
  };

  const handleDoubleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!interactive) return;
    if (text && onStartEdit) {
      event.stopPropagation();
      onStartEdit(block);
      return;
    }
    // A chart has no text to edit: a double click just keeps it selected.
    if (chart && onSelect) {
      event.stopPropagation();
      onSelect(block);
    }
  };

  const handleContextMenu = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!interactive || !onContextMenu) return;
    event.preventDefault();
    event.stopPropagation();
    onContextMenu(block, event.clientX, event.clientY);
  };

  return (
    <div
      className={classes.join(" ")}
      style={style}
      onPointerDown={handlePointerDown}
      onDoubleClick={handleDoubleClick}
      onContextMenu={handleContextMenu}
      data-selected={selected ? "true" : undefined}
      data-block-id={block.id}
      data-name={block.name}
    >
      <div className={paintClasses.join(" ")} style={paintStyle}>
        {picture ? (
          <div className="el-fill" style={geomClip}>
            <MediaPaint deckId={deckId} src={picture.src} crop={picture.crop} rect={picture.rect} w={width} h={height} />
          </div>
        ) : null}

        {showShape ? <ShapePaint block={block} shapes={shapes} /> : null}

        <div className="el-content" style={contentClip}>
          {image ? (
            <MediaPaint deckId={deckId} src={image.src} crop={image.crop} rect={image.rect} alt={image.alt} w={width} h={height} />
          ) : null}
          {video ? <VideoPaint deckId={deckId} src={video.src} poster={video.poster} autoplay={video.autoplay} loop={video.loop} /> : null}
          {chart ? <ChartView layer={chart} width={width} height={height} name={block.name} /> : null}
          {group ? <GroupPaint deckId={deckId} layer={group} width={width} height={height} effectFor={effectFor} /> : null}
          {text ? (
            editing ? (
              <TextEditor
                block={block}
                layer={text}
                onCommit={(content) => onCommitText?.(block, content)}
                onCancel={() => onCancelEdit?.()}
              />
            ) : (
              <TextPaint layer={text} />
            )
          ) : null}
        </div>
      </div>

      {thin && interactive ? <span className="el-hit" aria-hidden="true" /> : null}
      {interactive ? <span className="el-hover" aria-hidden="true" /> : null}
      {selected ? (
        <span className="el-sel" aria-hidden="true">
          <span className="handle handle-tl" />
          <span className="handle handle-tr" />
          <span className="handle handle-bl" />
          <span className="handle handle-br" />
        </span>
      ) : null}
    </div>
  );
}

export { MediaPaint };
