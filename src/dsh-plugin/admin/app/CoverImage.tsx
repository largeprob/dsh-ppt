import { useEffect, useState } from "react";

import { loadCover, type CoverBlock, type CoverPayload } from "./api";
import { thumb } from "./assets";

/** Draws the deck's real first page with DOM, falling back to a bundled thumbnail. */
export function CoverImage({
  workspace,
  kind,
  id,
  index,
  alt,
  page = 1,
}: {
  workspace: string;
  kind: "template" | "creation";
  id: string;
  index: number;
  alt: string;
  page?: number;
}) {
  const fallback = thumb(index);
  const [payload, setPayload] = useState<CoverPayload | null>(null);

  useEffect(() => {
    let alive = true;
    setPayload(null);
    loadCover(workspace, kind, id, page)
      .then((result) => {
        if (alive && result.ok && Array.isArray(result.blocks) && result.blocks.length > 0) setPayload(result);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [workspace, kind, id, page]);

  if (!payload) return <img src={fallback} alt={alt} />;

  const { canvas } = payload;
  return (
    <div
      className="aip-cover"
      role="img"
      aria-label={alt}
      style={{ aspectRatio: `${canvas.w} / ${canvas.h}`, containerType: "inline-size" }}
    >
      {payload.blocks.map((block, blockIndex) => (
        <CoverBlockView key={blockIndex} block={block} canvas={canvas} assets={payload.assets} />
      ))}
    </div>
  );
}

function CoverBlockView({ block, canvas, assets }: { block: CoverBlock; canvas: { w: number; h: number }; assets: Record<string, string> }) {
  const frame = block.frame ?? {};
  const x = num(frame.x);
  const y = num(frame.y);
  const w = num(frame.w);
  const h = num(frame.h);
  if (w <= 0 || h <= 0) return null;

  const style: React.CSSProperties = {
    position: "absolute",
    left: `${(x / canvas.w) * 100}%`,
    top: `${(y / canvas.h) * 100}%`,
    width: `${(w / canvas.w) * 100}%`,
    height: `${(h / canvas.h) * 100}%`,
    transform: num(frame.rot) !== 0 ? `rotate(${num(frame.rot)}deg)` : undefined,
    overflow: "hidden",
    borderRadius: block.geom?.prst === "ellipse" ? "50%" : block.geom?.prst === "roundRect" ? "6%" : undefined,
    background: fillCss(block.fill),
    opacity: block.alpha === undefined ? undefined : num(block.alpha, 1),
  };

  const layers = Array.isArray(block.content) ? block.content : [];

  return (
    <div style={style}>
      {block.fill?.kind === "picture" && assets[block.fill.src ?? ""] ? (
        <img src={assets[block.fill.src!]} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      ) : null}
      {layers.map((layer, index) => {
        if (layer.type === "image" && layer.src && assets[layer.src]) {
          return <img key={index} src={assets[layer.src]} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />;
        }
        if (layer.type === "text") {
          const size = num(layer.style?.size, 16);
          const lineHeight = num(layer.style?.lineHeight?.px, size * 1.25);
          const color = layer.style?.fill?.kind === "solid" ? layer.style.fill.color : "#222222";
          const text = paragraphText(layer);
          return (
            <div
              key={index}
              style={{
                position: "absolute",
                inset: 0,
                padding: "2%",
                color,
                fontWeight: layer.style?.bold === true ? 700 : 400,
                fontStyle: layer.style?.italic === true ? "italic" : "normal",
                textAlign: layer.style?.align === "c" || layer.style?.align === "center" ? "center" : layer.style?.align === "r" ? "right" : "left",
                fontSize: `${(size / canvas.w) * 100}cqw`,
                lineHeight: `${lineHeight / size}`,
                whiteSpace: "pre-wrap",
                overflow: "hidden",
                fontFamily: typeof layer.style?.font === "string" ? layer.style.font : undefined,
              }}
            >
              {text}
            </div>
          );
        }
        return null;
      })}
    </div>
  );
}

function paragraphText(layer: Record<string, any> | undefined): string {
  if (!layer) return "";
  const typed = layer as { paras?: Array<{ runs?: Array<{ text?: string; type?: string }> }>; text?: string };
  if (Array.isArray(typed.paras)) {
    return typed.paras
      .map((paragraph) =>
        (paragraph.runs ?? [])
          .map((run) => (run.type === "break" ? "\n" : run.text ?? ""))
          .join(""),
      )
      .join("\n");
  }
  return typed.text ?? "";
}

function fillCss(fill: CoverBlock["fill"]): string | undefined {
  if (!fill) return undefined;
  if (fill.kind === "solid" && fill.color) return fill.color;
  if (fill.kind === "gradient" && Array.isArray(fill.stops) && fill.stops.length > 0) {
    const stops = fill.stops
      .map((stop, index) => `${stop.color ?? "#ffffff"} ${Math.round((stop.offset ?? index / Math.max(1, (fill.stops?.length ?? 1) - 1)) * 100)}%`)
      .join(", ");
    return `linear-gradient(180deg, ${stops})`;
  }
  return undefined;
}

function num(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}