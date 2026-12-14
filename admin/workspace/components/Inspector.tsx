import type { ChangeEvent } from "react";
import {
  kindLabel,
  plainText,
  resolveStyle,
  chartLayer,
  textLayer,
  type Block,
  type ChartLayer,
  type Paint,
  type TextAlign,
  type TextStyle,
} from "../lib/structure";
import type { BlockPatch } from "../lib/editor";
import type { EffectCatalog } from "../lib/animations";
import { ChartInspector } from "./ChartInspector";

type Props = {
  block: Block | null;
  /** 0-based page index, only for display. */
  pageIndex: number;
  /** Drawing order inside the page (0-based). */
  index: number;
  catalog: EffectCatalog;
  onPatch: (patch: BlockPatch) => void;
  onPatchTextStyle: (patch: Partial<TextStyle>) => void;
  onRemoveEffect: (index: number) => void;
  onClear: () => void;
};

const ALIGN_OPTIONS: { value: TextAlign; label: string }[] = [
  { value: "l", label: "左对齐" },
  { value: "ctr", label: "居中" },
  { value: "r", label: "右对齐" },
  { value: "just", label: "两端对齐" },
];

function NumberField({
  label,
  value,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  step?: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="insp-field">
      <span>{label}</span>
      <input
        className="insp-num"
        type="number"
        step={step}
        value={Number.isFinite(value) ? Math.round(value * 100) / 100 : 0}
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          const next = Number(event.target.value);
          if (Number.isFinite(next)) onChange(next);
        }}
      />
    </label>
  );
}

/** The solid colour of a paint, when it has one (`#RRGGBB` for `<input type="color">`). */
function solidHex(paint: Paint | undefined): string | null {
  if (paint === undefined) return null;
  if (typeof paint === "string") return /^#[0-9a-f]{6}$/i.test(paint) ? paint : null;
  if (paint.kind === "solid" && /^#[0-9a-f]{6}$/i.test(paint.color)) return paint.color;
  return null;
}

function paintLabel(paint: Paint | undefined): string {
  if (paint === undefined) return "无";
  if (typeof paint === "string") return paint;
  if (paint.kind === "solid") return paint.color;
  if (paint.kind === "gradient") return "渐变";
  if (paint.kind === "picture") return "图片";
  if (paint.kind === "pattern") return "图案";
  return "无";
}

/** Series types of a chart block, e.g. `bar · line`, for the inspector header. */
function chartSeriesLabel(chart: ChartLayer | null): string | null {
  if (!chart) return null;
  const series = chart.option?.series;
  const items = Array.isArray(series) ? series : series ? [series] : [];
  const types = items
    .map((item) => (item && typeof item === "object" ? String((item as { type?: unknown }).type ?? "") : ""))
    .filter((type) => type.length > 0);
  return types.length > 0 ? [...new Set(types)].join(" · ") : "未配置";
}

export function Inspector({ block, pageIndex, index, catalog, onPatch, onPatchTextStyle, onRemoveEffect, onClear }: Props) {
  if (!block) return null;

  const text = textLayer(block);
  const chart = chartLayer(block);
  const chartSeries = chartSeriesLabel(chart);
  const style = text ? resolveStyle(text) : null;
  const preview = plainText(block).replace(/\s+/g, " ").trim();
  const fillHex = solidHex(block.fill);
  const strokeHex = solidHex(block.stroke?.paint);
  const effects = block.effects ?? [];

  return (
    <div className="inspector">
      <div className="insp-head">
        <b>{kindLabel(block)}</b>
        <span className="dim"> · {block.name || "未命名"}</span>
        <span className="dim">
          {" "}
          · 第 {pageIndex + 1} 页 · 层级 {index + 1}
          {block.frame.rot ? ` · ${block.frame.rot}°` : ""}
          {chartSeries ? ` · ${chartSeries}` : ""}
        </span>
        <span className="spacer" />
        <button type="button" className="insp-btn" onClick={onClear} title="取消选择 (Esc)">
          关闭
        </button>
      </div>

      <div className="insp-row">
        <NumberField label="X" value={block.frame.x} onChange={(x) => onPatch({ frame: { x } })} />
        <NumberField label="Y" value={block.frame.y} onChange={(y) => onPatch({ frame: { y } })} />
        <NumberField label="宽" value={block.frame.w} onChange={(w) => onPatch({ frame: { w: Math.max(0, w) } })} />
        <NumberField label="高" value={block.frame.h} onChange={(h) => onPatch({ frame: { h: Math.max(0, h) } })} />
        <NumberField label="旋转" value={block.frame.rot ?? 0} onChange={(rot) => onPatch({ frame: { rot } })} />
      </div>

      <div className="insp-row">
        <label className="insp-field">
          <span>填充</span>
          {fillHex ? (
            <input
              className="insp-color"
              type="color"
              value={fillHex}
              onChange={(event) => onPatch({ fill: event.target.value })}
            />
          ) : (
            <span className="dim">{paintLabel(block.fill)}</span>
          )}
          <button type="button" className="insp-btn" onClick={() => onPatch({ fill: undefined })}>
            无
          </button>
          <button type="button" className="insp-btn" onClick={() => onPatch({ fill: "#D9D9D9" })}>
            纯色
          </button>
        </label>
        <label className="insp-field">
          <span>描边</span>
          {strokeHex ? (
            <input
              className="insp-color"
              type="color"
              value={strokeHex}
              onChange={(event) =>
                onPatch({ stroke: { ...(block.stroke ?? { paint: event.target.value, w: 1 }), paint: event.target.value } })
              }
            />
          ) : (
            <span className="dim">{block.stroke ? paintLabel(block.stroke.paint) : "无"}</span>
          )}
          <input
            className="insp-num"
            type="number"
            min={0}
            step={0.5}
            value={block.stroke?.w ?? 0}
            onChange={(event) => {
              const width = Number(event.target.value);
              if (!Number.isFinite(width)) return;
              onPatch({
                stroke: { ...(block.stroke ?? {}), paint: block.stroke?.paint ?? "#2B2B2B", w: Math.max(0, width) },
              });
            }}
          />
          <button type="button" className="insp-btn" onClick={() => onPatch({ stroke: undefined })}>
            无
          </button>
        </label>
      </div>

      <div className="insp-row">
        <label className="insp-field">
          <span>不透明度</span>
          <input
            className="insp-range"
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={block.alpha ?? 1}
            onChange={(event) => onPatch({ alpha: Number(event.target.value) })}
          />
          <span className="dim">{Math.round((block.alpha ?? 1) * 100)}%</span>
        </label>
        <label className="insp-field">
          <span>裁剪</span>
          <select
            className="insp-select"
            value={block.clip ?? "none"}
            onChange={(event) => onPatch({ clip: event.target.value === "geom" ? "geom" : "none" })}
          >
            <option value="none">不裁剪</option>
            <option value="geom">按轮廓</option>
          </select>
        </label>
        <label className="insp-field">
          <span>翻转</span>
          <input
            type="checkbox"
            checked={Boolean(block.frame.flipH)}
            onChange={(event) => onPatch({ frame: { flipH: event.target.checked } })}
          />
          <span className="dim">水平</span>
          <input
            type="checkbox"
            checked={Boolean(block.frame.flipV)}
            onChange={(event) => onPatch({ frame: { flipV: event.target.checked } })}
          />
          <span className="dim">垂直</span>
        </label>
      </div>

      {chart ? (
        <ChartInspector
          layer={chart}
          onChange={(next) =>
            onPatch({ content: (block.content ?? []).map((layer) => (layer === chart ? next : layer)) })
          }
        />
      ) : null}

      {text && style ? (
        <div className="insp-row">
          <NumberField label="字号" value={style.size} onChange={(size) => onPatchTextStyle({ size: Math.max(1, size) })} />
          <label className="insp-field">
            <span>字色</span>
            <input
              className="insp-color"
              type="color"
              value={solidHex(style.fill) ?? "#1e1e1e"}
              onChange={(event) => onPatchTextStyle({ fill: event.target.value })}
            />
          </label>
          <label className="insp-field">
            <span>粗体</span>
            <input
              type="checkbox"
              checked={style.bold}
              onChange={(event) => onPatchTextStyle({ bold: event.target.checked || undefined })}
            />
          </label>
          <label className="insp-field">
            <span>对齐</span>
            <select
              className="insp-select"
              value={style.align}
              onChange={(event) => onPatchTextStyle({ align: event.target.value as TextAlign })}
            >
              {ALIGN_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="insp-field">
            <span>锚点</span>
            <select
              className="insp-select"
              value={text.box?.anchor ?? "t"}
              onChange={(event) =>
                onPatch({
                  content: (block.content ?? []).map((layer) =>
                    layer === text
                      ? { ...text, box: { ...(text.box ?? {}), anchor: event.target.value as "t" | "ctr" | "b" } }
                      : layer,
                  ),
                })
              }
            >
              <option value="t">顶部</option>
              <option value="ctr">居中</option>
              <option value="b">底部</option>
            </select>
          </label>
        </div>
      ) : null}

      {effects.length > 0 ? (
        <div className="insp-row">
          <span className="dim">观感</span>
          {effects.map((effect, effectIndex) => (
            <span key={`${effect.effect}-${effectIndex}`} className="insp-chip">
              {catalog.visual.find((item) => item.id === effect.effect)?.name ?? effect.effect}
              <button type="button" className="insp-chip-x" onClick={() => onRemoveEffect(effectIndex)} title="移除">
                ×
              </button>
            </span>
          ))}
        </div>
      ) : null}

      {preview ? (
        <div className="insp-preview">
          “{preview.slice(0, 96)}”<span className="dim"> · 填充 {paintLabel(block.fill)}</span>
        </div>
      ) : null}
    </div>
  );
}
