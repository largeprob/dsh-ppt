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
import { Icon } from "./Icon";

type Props = {
  block: Block | null;
  /** 0-based page index, only for display. */
  pageIndex: number;
  /** Drawing order inside the page (0-based). */
  index: number;
  catalog: EffectCatalog;
  /** Narrow panes may fold the panel to its header while keeping the element selected. */
  collapsed: boolean;
  onToggleCollapse: () => void;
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

export function Inspector({
  block,
  pageIndex,
  index,
  catalog,
  collapsed,
  onToggleCollapse,
  onPatch,
  onPatchTextStyle,
  onRemoveEffect,
  onClear,
}: Props) {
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
    <div className={`inspector${collapsed ? " is-collapsed" : ""}`} role="region" aria-label="元素属性">
      <div className="insp-head">
        <div className="insp-head-main">
          <b>{kindLabel(block)}</b>
          <span className="insp-name">{block.name || "未命名"}</span>
        </div>
        <span className="insp-meta">
          第 {pageIndex + 1} 页 · 层级 {index + 1}
          {block.frame.rot ? ` · ${block.frame.rot}°` : ""}
          {chartSeries ? ` · ${chartSeries}` : ""}
        </span>
        <div className="insp-actions">
          <button
            type="button"
            className="insp-collapse"
            aria-expanded={!collapsed}
            aria-controls="inspector-body"
            aria-label={collapsed ? "展开属性面板" : "收起属性面板"}
            title={collapsed ? "展开属性面板" : "收起属性面板"}
            onClick={onToggleCollapse}
          >
            {collapsed ? "展开" : "收起"}
          </button>
          <button
            type="button"
            className="insp-icon-btn insp-close"
            onClick={onClear}
            title="取消选择 (Esc)"
            aria-label="取消选中"
          >
            <Icon name="close" size={15} />
          </button>
        </div>
      </div>

      <div className="insp-body" id="inspector-body">
        <section className="insp-sec">
          <div className="insp-sec-head">布局</div>
          <div className="insp-grid">
            <NumberField label="X" value={block.frame.x} onChange={(x) => onPatch({ frame: { x } })} />
            <NumberField label="Y" value={block.frame.y} onChange={(y) => onPatch({ frame: { y } })} />
            <NumberField label="宽" value={block.frame.w} onChange={(w) => onPatch({ frame: { w: Math.max(0, w) } })} />
            <NumberField label="高" value={block.frame.h} onChange={(h) => onPatch({ frame: { h: Math.max(0, h) } })} />
            <NumberField label="旋转" value={block.frame.rot ?? 0} onChange={(rot) => onPatch({ frame: { rot } })} />
          </div>
        </section>

        <section className="insp-sec">
          <div className="insp-sec-head">外观</div>
          <div className="insp-grid">
            <div className="insp-field insp-span-2">
              <span>填充</span>
              <div className="insp-inline">
                {fillHex ? (
                  <input
                    className="insp-color"
                    type="color"
                    value={fillHex}
                    aria-label="填充颜色"
                    onChange={(event) => onPatch({ fill: event.target.value })}
                  />
                ) : block.fill !== undefined ? (
                  <span className="insp-value">{paintLabel(block.fill)}</span>
                ) : null}
                <button type="button" className="insp-btn" onClick={() => onPatch({ fill: undefined })}>
                  无
                </button>
                <button type="button" className="insp-btn" onClick={() => onPatch({ fill: "#D9D9D9" })}>
                  纯色
                </button>
              </div>
            </div>
            <div className="insp-field insp-span-2">
              <span>描边</span>
              <div className="insp-inline">
                {strokeHex ? (
                  <input
                    className="insp-color"
                    type="color"
                    value={strokeHex}
                    aria-label="描边颜色"
                    onChange={(event) =>
                      onPatch({ stroke: { ...(block.stroke ?? { paint: event.target.value, w: 1 }), paint: event.target.value } })
                    }
                  />
                ) : block.stroke ? (
                  <span className="insp-value">{paintLabel(block.stroke.paint)}</span>
                ) : null}
                <input
                  className="insp-num insp-stroke-w"
                  type="number"
                  min={0}
                  step={0.5}
                  aria-label="描边宽度"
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
              </div>
            </div>
            <label className="insp-field">
              <span>不透明度</span>
              <span className="insp-inline">
                <input
                  className="insp-range"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={block.alpha ?? 1}
                  onChange={(event) => onPatch({ alpha: Number(event.target.value) })}
                />
                <span className="insp-value">{Math.round((block.alpha ?? 1) * 100)}%</span>
              </span>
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
            <div className="insp-field insp-span-2">
              <span>翻转</span>
              <div className="insp-inline">
                <label className="insp-check">
                  <input
                    type="checkbox"
                    checked={Boolean(block.frame.flipH)}
                    onChange={(event) => onPatch({ frame: { flipH: event.target.checked } })}
                  />
                  水平
                </label>
                <label className="insp-check">
                  <input
                    type="checkbox"
                    checked={Boolean(block.frame.flipV)}
                    onChange={(event) => onPatch({ frame: { flipV: event.target.checked } })}
                  />
                  垂直
                </label>
              </div>
            </div>
          </div>
        </section>

        {text && style ? (
          <section className="insp-sec">
            <div className="insp-sec-head">文字</div>
            <div className="insp-grid">
              <NumberField label="字号" value={style.size} onChange={(size) => onPatchTextStyle({ size: Math.max(1, size) })} />
              <label className="insp-field">
                <span>字色</span>
                <input
                  className="insp-color"
                  type="color"
                  value={solidHex(style.fill) ?? "#1e1e1e"}
                  aria-label="文字颜色"
                  onChange={(event) => onPatchTextStyle({ fill: event.target.value })}
                />
              </label>
              <div className="insp-field insp-span-2">
                <span>样式</span>
                <div className="insp-toggles" role="group" aria-label="文字样式">
                  <button
                    type="button"
                    className="insp-toggle"
                    data-active={style.bold ? "true" : undefined}
                    aria-pressed={style.bold}
                    aria-label="粗体"
                    title="粗体"
                    onClick={() => onPatchTextStyle({ bold: !style.bold || undefined })}
                  >
                    B
                  </button>
                  <button
                    type="button"
                    className="insp-toggle"
                    data-active={style.italic ? "true" : undefined}
                    aria-pressed={style.italic}
                    aria-label="斜体"
                    title="斜体"
                    onClick={() => onPatchTextStyle({ italic: !style.italic || undefined })}
                  >
                    <i>I</i>
                  </button>
                  <button
                    type="button"
                    className="insp-toggle"
                    data-active={style.underline ? "true" : undefined}
                    aria-pressed={Boolean(style.underline)}
                    aria-label="下划线"
                    title="下划线"
                    onClick={() => onPatchTextStyle({ underline: !style.underline || undefined })}
                  >
                    <u>U</u>
                  </button>
                </div>
              </div>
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
          </section>
        ) : null}

        {chart ? (
          <section className="insp-sec">
            <div className="insp-sec-head">图表</div>
            <ChartInspector
              layer={chart}
              onChange={(next) => onPatch({ content: (block.content ?? []).map((layer) => (layer === chart ? next : layer)) })}
            />
          </section>
        ) : null}

        {effects.length > 0 ? (
          <section className="insp-sec">
            <div className="insp-sec-head">观感</div>
            <div className="insp-chips">
              {effects.map((effect, effectIndex) => (
                <span key={`${effect.effect}-${effectIndex}`} className="insp-chip">
                  {catalog.visual.find((item) => item.id === effect.effect)?.name ?? effect.effect}
                  <button type="button" className="insp-chip-x" onClick={() => onRemoveEffect(effectIndex)} title="移除" aria-label="移除观感效果">
                    ×
                  </button>
                </span>
              ))}
            </div>
          </section>
        ) : null}

        {preview ? (
          <section className="insp-sec insp-preview-sec">
            <div className="insp-sec-head">内容预览</div>
            <div className="insp-preview">
              “{preview.slice(0, 120)}”<span className="dim"> · 填充 {paintLabel(block.fill)}</span>
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}
