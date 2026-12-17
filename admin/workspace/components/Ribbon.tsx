import type { KeyboardEvent, ReactNode } from "react";

import { Icon, type IconName } from "./Icon";
import {
  resolveEffect,
  resolveParams,
  type AnimationTrigger,
  type EffectCatalog,
  type EffectDefinition,
  type EffectParams,
  type ElementEffect,
  type SlideEffect,
  type VisualEffect,
} from "../lib/animations";
import { CHART_KIND_LABEL, CHART_KINDS, type ChartKind } from "../lib/chart-option";
import type { TextAlign, TextStyle } from "../lib/structure";

export type RibbonTab = "file" | "home" | "insert" | "animation" | "visual" | "transition";

export type TextFormatState = {
  size: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  align: TextAlign;
};

const TABS: { id: RibbonTab; label: string }[] = [
  { id: "file", label: "文件" },
  { id: "home", label: "开始" },
  { id: "insert", label: "插入" },
  { id: "animation", label: "动画" },
  { id: "visual", label: "观感" },
  { id: "transition", label: "切换" },
];

const SOURCE_LABEL: Record<string, string> = { pptx: "PPTX 文件", bundle: "结构包", json: "结构 JSON" };

const TRIGGERS: { id: AnimationTrigger; label: string }[] = [
  { id: "withSlide", label: "随页面出现" },
  { id: "onClick", label: "单击时" },
  { id: "withPrevious", label: "与上一动画同时" },
  { id: "afterPrevious", label: "上一动画之后" },
];

const ALIGN_BUTTONS: { value: TextAlign; label: string; title: string }[] = [
  { value: "l", label: "左", title: "文本左对齐" },
  { value: "ctr", label: "中", title: "文本居中" },
  { value: "r", label: "右", title: "文本右对齐" },
  { value: "just", label: "两端", title: "文本两端对齐" },
];

function resolvedElement(props: Pick<Props, "catalog" | "elementEffect">) {
  return (
    resolveEffect(props.catalog, props.elementEffect, "entrance") ?? {
      durationMs: 600,
      delayMs: 0,
      params: {} as EffectParams,
    }
  );
}

function resolvedSlide(props: Pick<Props, "catalog" | "slideEffect">) {
  return (
    resolveEffect(props.catalog, props.slideEffect, "transition") ?? {
      durationMs: 600,
      delayMs: 0,
      params: {} as EffectParams,
    }
  );
}

/** Number/colour controls for one definition, driven by its `parameters` map. */
function ParamFields({
  definition,
  params,
  onChange,
}: {
  definition: EffectDefinition | null;
  params: EffectParams;
  onChange: (params: EffectParams) => void;
}) {
  const entries = definition ? Object.entries(definition.parameters ?? {}) : [];
  if (entries.length === 0) return <span className="rib-hint">该效果没有可调参数。</span>;
  return (
    <div className="rib-row">
      {entries.map(([name, parameter]) =>
        parameter.kind === "color" ? (
          <label key={name} className="rib-field">
            {name}
            <input
              className="rib-text"
              type="text"
              value={String(params[name] ?? parameter.default)}
              onChange={(event) => onChange({ ...params, [name]: event.target.value })}
            />
          </label>
        ) : (
          <label key={name} className="rib-field">
            {name}
            <input
              className="rib-num"
              type="number"
              min={parameter.min}
              max={parameter.max}
              step={parameter.step ?? 1}
              value={Number(params[name] ?? parameter.default)}
              onChange={(event) => onChange({ ...params, [name]: Number(event.target.value) })}
            />
          </label>
        ),
      )}
    </div>
  );
}

type Props = {
  tab: RibbonTab | null;
  onTabChange: (tab: RibbonTab | null) => void;
  deckId: string;
  deckName: string;
  source?: string;
  missingMedia?: number;
  pageCount?: number;
  canvasLabel?: string;
  hasSelection: boolean;
  onSave: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onLayer: (delta: number) => void;
  onAlign: (align: "left" | "center" | "right" | "top" | "middle" | "bottom") => void;
  onInsertText: () => void;
  onInsertImage: () => void;
  onInsertVideo: () => void;
  onInsertShape: (shape: "rect" | "ellipse" | "line") => void;
  onInsertChart: (kind: ChartKind) => void;
  textStyle?: TextFormatState | null;
  onPatchTextStyle: (patch: Partial<TextStyle>) => void;
  elementEffect: ElementEffect | null;
  onElementEffect: (effect: ElementEffect | null) => void;
  onElementTiming: (patch: { durationMs?: number; delayMs?: number; trigger?: AnimationTrigger; order?: number }) => void;
  onElementParams: (params: EffectParams) => void;
  slideEffect: SlideEffect | null;
  onSlideEffect: (effect: SlideEffect | null) => void;
  onSlideTiming: (patch: { durationMs?: number; delayMs?: number }) => void;
  onSlideParams: (params: EffectParams) => void;
  /** Visual effects currently on the selected element (empty array when none). */
  elementVisuals: VisualEffect[];
  onVisualToggle: (use: string) => void;
  onVisualParams: (use: string, params: EffectParams) => void;
  catalog: EffectCatalog;
  onApplyTransitionAll: () => void;
  onPreview: () => void;
};

function Group({ title, children, stacked }: { title: string; children: ReactNode; stacked?: boolean }) {
  return (
    <div className="rib-group">
      <div className={`rib-group-body${stacked ? " is-column" : ""}`}>{children}</div>
      <div className="rib-group-title">{title}</div>
    </div>
  );
}

function Big({
  icon,
  label,
  onClick,
  disabled,
  active,
}: {
  icon: IconName;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      className="rib-big"
      onClick={onClick}
      disabled={disabled}
      data-active={active ? "true" : undefined}
      title={label}
    >
      <span className="rib-big-glyph">
        <Icon name={icon} size={18} />
      </span>
      <span className="rib-big-label">{label}</span>
    </button>
  );
}

function Chip({ label, active, onClick, disabled }: { label: string; active: boolean; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" className="rib-chip" data-active={active ? "true" : undefined} onClick={onClick} disabled={disabled}>
      {label}
    </button>
  );
}

function TextTools({
  format,
  onPatch,
}: {
  format: TextFormatState;
  onPatch: (patch: Partial<TextStyle>) => void;
}) {
  return (
    <div className="rib-text-tools">
      <label className="rib-field">
        字号
        <input
          className="rib-num rib-size"
          type="number"
          min={1}
          step={1}
          value={Math.round(format.size)}
          onChange={(event) => {
            const next = Number(event.target.value);
            if (Number.isFinite(next)) onPatch({ size: Math.max(1, next) });
          }}
        />
      </label>
      <div className="rib-toggle-row" role="group" aria-label="文字样式">
        <button
          type="button"
          className="rib-toggle"
          data-active={format.bold ? "true" : undefined}
          aria-pressed={format.bold}
          aria-label="粗体"
          title="粗体"
          onClick={() => onPatch({ bold: !format.bold || undefined })}
        >
          <b>B</b>
        </button>
        <button
          type="button"
          className="rib-toggle"
          data-active={format.italic ? "true" : undefined}
          aria-pressed={format.italic}
          aria-label="斜体"
          title="斜体"
          onClick={() => onPatch({ italic: !format.italic || undefined })}
        >
          <i>I</i>
        </button>
        <button
          type="button"
          className="rib-toggle"
          data-active={format.underline ? "true" : undefined}
          aria-pressed={format.underline}
          aria-label="下划线"
          title="下划线"
          onClick={() => onPatch({ underline: !format.underline || undefined })}
        >
          <u>U</u>
        </button>
      </div>
      <div className="rib-toggle-row" role="group" aria-label="段落对齐">
        {ALIGN_BUTTONS.map((item) => (
          <button
            key={item.value}
            type="button"
            className="rib-toggle"
            data-active={format.align === item.value ? "true" : undefined}
            aria-pressed={format.align === item.value}
            aria-label={item.title}
            title={item.title}
            onClick={() => onPatch({ align: item.value })}
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Ribbon(props: Props) {
  const { tab, onTabChange } = props;
  const selectedAnimation = props.elementEffect
    ? (props.catalog.animations.find((item) => item.id === props.elementEffect?.effect) ?? null)
    : null;
  const selectedTransition = props.slideEffect
    ? (props.catalog.transitions.find((item) => item.id === props.slideEffect?.effect) ?? null)
    : null;

  const onTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    const index = buttons.findIndex((button) => button === document.activeElement);
    if (index < 0 || buttons.length === 0) return;
    event.preventDefault();
    let next = index;
    if (event.key === "ArrowLeft") next = (index - 1 + buttons.length) % buttons.length;
    else if (event.key === "ArrowRight") next = (index + 1) % buttons.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = buttons.length - 1;
    buttons[next]?.focus();
    onTabChange(TABS[next]?.id ?? null);
  };

  return (
    <div className="ribbon">
      <div className="ribbon-tabs" role="tablist" aria-label="功能区" onKeyDown={onTabKeyDown}>
        {TABS.map((item) => (
          <button
            key={item.id}
            id={`rib-tab-${item.id}`}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            aria-controls={tab === item.id ? "ribbon-panel" : undefined}
            className="rib-tab"
            data-active={tab === item.id ? "true" : undefined}
            onClick={() => onTabChange(tab === item.id ? null : item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab ? (
        <div className="ribbon-panel" id="ribbon-panel" role="tabpanel" aria-labelledby={`rib-tab-${tab}`}>
          {tab === "file" ? (
            <>
              <Group title="当前文件">
                <div className="rib-file">
                  <b title={props.deckName}>{props.deckName}</b>
                  <span className="rib-file-meta">
                    来源：{SOURCE_LABEL[props.source ?? "pptx"] ?? props.source}
                    {props.pageCount ? ` · ${props.pageCount} 页` : ""}
                    {props.canvasLabel ? ` · ${props.canvasLabel}` : ""}
                  </span>
                </div>
              </Group>
              <Group title="操作">
                <Big icon="save" label="立即保存" onClick={props.onSave} />
              </Group>
              {props.missingMedia ? (
                <Group title="提示">
                  <span className="rib-warn-text">
                    该结构引用了 {props.missingMedia} 个包里没有的媒体文件。
                  </span>
                </Group>
              ) : null}
            </>
          ) : null}

          {tab === "home" ? (
            <>
              <Group title="对象">
                <Big icon="copy" label="复制" onClick={props.onDuplicate} disabled={!props.hasSelection} />
                <Big icon="trash" label="删除" onClick={props.onDelete} disabled={!props.hasSelection} />
              </Group>
              <Group title="图层">
                <Big
                  icon="layers-up"
                  label="上移一层"
                  onClick={() => props.onLayer(1)}
                  disabled={!props.hasSelection}
                />
                <Big
                  icon="layers-down"
                  label="下移一层"
                  onClick={() => props.onLayer(-1)}
                  disabled={!props.hasSelection}
                />
              </Group>
              <Group title="对齐" stacked>
                <div className="rib-row">
                  <button type="button" className="rib-btn" onClick={() => props.onAlign("left")} disabled={!props.hasSelection}>
                    左对齐
                  </button>
                  <button type="button" className="rib-btn" onClick={() => props.onAlign("center")} disabled={!props.hasSelection}>
                    水平居中
                  </button>
                  <button type="button" className="rib-btn" onClick={() => props.onAlign("right")} disabled={!props.hasSelection}>
                    右对齐
                  </button>
                </div>
                <div className="rib-row">
                  <button type="button" className="rib-btn" onClick={() => props.onAlign("top")} disabled={!props.hasSelection}>
                    顶对齐
                  </button>
                  <button type="button" className="rib-btn" onClick={() => props.onAlign("middle")} disabled={!props.hasSelection}>
                    垂直居中
                  </button>
                  <button type="button" className="rib-btn" onClick={() => props.onAlign("bottom")} disabled={!props.hasSelection}>
                    底对齐
                  </button>
                </div>
              </Group>
              <Group title="文字">
                {props.textStyle ? (
                  <TextTools format={props.textStyle} onPatch={props.onPatchTextStyle} />
                ) : (
                  <span className="rib-hint">选中文字块后修改字号、样式和对齐。</span>
                )}
              </Group>
            </>
          ) : null}

          {tab === "insert" ? (
            <>
              <Group title="文本">
                <Big icon="text" label="文本框" onClick={props.onInsertText} />
              </Group>
              <Group title="媒体">
                <Big icon="image" label="图片" onClick={props.onInsertImage} />
                <Big icon="video" label="视频" onClick={props.onInsertVideo} />
              </Group>
              <Group title="图表">
                <Big icon="chart" label="图表" onClick={() => props.onInsertChart("bar")} />
                <div className="rib-row">
                  {CHART_KINDS.map((kind) => (
                    <button key={kind} type="button" className="rib-btn" onClick={() => props.onInsertChart(kind)}>
                      {CHART_KIND_LABEL[kind]}
                    </button>
                  ))}
                </div>
              </Group>
              <Group title="形状">
                <Big icon="shape" label="形状" onClick={() => props.onInsertShape("rect")} />
                <div className="rib-row">
                  <button type="button" className="rib-btn" onClick={() => props.onInsertShape("rect")}>
                    矩形
                  </button>
                  <button type="button" className="rib-btn" onClick={() => props.onInsertShape("ellipse")}>
                    圆形
                  </button>
                  <button type="button" className="rib-btn" onClick={() => props.onInsertShape("line")}>
                    线条
                  </button>
                </div>
              </Group>
            </>
          ) : null}

          {tab === "animation" ? (
            <>
              <Group title="进入效果">
                <div className="rib-row">
                  {props.catalog.animations.map((effect) => (
                    <Chip
                      key={effect.id}
                      label={effect.name}
                      active={props.elementEffect?.effect === effect.id}
                      onClick={() =>
                        props.onElementEffect(props.elementEffect?.effect === effect.id ? null : { effect: effect.id })
                      }
                      disabled={!props.hasSelection}
                    />
                  ))}
                </div>
                <span className="rib-hint">
                  {props.hasSelection
                    ? `当前元素：${props.elementEffect ? props.catalog.animations.find((item) => item.id === props.elementEffect?.effect)?.name ?? props.elementEffect.effect : "无动画"}`
                    : "先选中一个元素，再选择进入效果。"}
                </span>
              </Group>
              <Group title="时间">
                <div className="rib-row">
                  <label className="rib-field">
                    时长(ms)
                    <input
                      className="rib-num"
                      type="number"
                      min={100}
                      max={30000}
                      step={100}
                      disabled={!props.elementEffect}
                      value={props.elementEffect?.durationMs ?? resolvedElement(props).durationMs}
                      onChange={(event) => props.onElementTiming({ durationMs: Number(event.target.value) })}
                    />
                  </label>
                  <label className="rib-field">
                    延迟(ms)
                    <input
                      className="rib-num"
                      type="number"
                      min={0}
                      max={30000}
                      step={100}
                      disabled={!props.elementEffect}
                      value={props.elementEffect?.delayMs ?? resolvedElement(props).delayMs}
                      onChange={(event) => props.onElementTiming({ delayMs: Number(event.target.value) })}
                    />
                  </label>
                  <label className="rib-field">
                    顺序
                    <input
                      className="rib-num"
                      type="number"
                      min={1}
                      max={999}
                      step={1}
                      disabled={!props.elementEffect}
                      value={props.elementEffect?.order ?? 1}
                      onChange={(event) =>
                        props.onElementTiming({ order: Math.max(1, Math.round(Number(event.target.value) || 1)) })
                      }
                    />
                  </label>
                </div>
              </Group>
              <Group title="参数">
                <ParamFields
                  definition={selectedAnimation}
                  params={resolveParams(selectedAnimation, props.elementEffect?.params)}
                  onChange={props.onElementParams}
                />
              </Group>
              <Group title="触发">
                <div className="rib-row">
                  {TRIGGERS.map((trigger) => (
                    <Chip
                      key={trigger.id}
                      label={trigger.label}
                      active={(props.elementEffect?.trigger ?? "withSlide") === trigger.id}
                      onClick={() => props.onElementTiming({ trigger: trigger.id })}
                      disabled={!props.elementEffect}
                    />
                  ))}
                </div>
              </Group>
              <Group title="预览">
                <Big icon="play" label="播放预览" onClick={props.onPreview} />
              </Group>
            </>
          ) : null}

          {tab === "visual" ? (
            <>
              <Group title="观感效果">
                <div className="rib-row">
                  {props.catalog.visual.map((effect) => (
                    <Chip
                      key={effect.id}
                      label={effect.name}
                      active={props.elementVisuals.some((item) => item.effect === effect.id)}
                      onClick={() => props.onVisualToggle(effect.id)}
                      disabled={!props.hasSelection}
                    />
                  ))}
                </div>
                <span className="rib-hint">
                  {props.hasSelection ? "同一元素可叠加多个观感效果。" : "先选中一个元素，再选择观感效果。"}
                </span>
              </Group>
              {props.elementVisuals.map((applied) => {
                const definition = props.catalog.visual.find((item) => item.id === applied.effect) ?? null;
                if (!definition) return null;
                return (
                  <Group key={applied.effect} title={`${definition.name}参数`}>
                    <ParamFields
                      definition={definition}
                      params={resolveParams(definition, applied.params)}
                      onChange={(params) => props.onVisualParams(applied.effect, params)}
                    />
                  </Group>
                );
              })}
            </>
          ) : null}

          {tab === "transition" ? (
            <>
              <Group title="切换效果">
                <div className="rib-row">
                  <Chip label="无" active={props.slideEffect === null} onClick={() => props.onSlideEffect(null)} />
                  {props.catalog.transitions.map((effect) => (
                    <Chip
                      key={effect.id}
                      label={effect.name}
                      active={props.slideEffect?.effect === effect.id}
                      onClick={() => props.onSlideEffect({ effect: effect.id })}
                    />
                  ))}
                </div>
              </Group>
              <Group title="时间">
                <div className="rib-row">
                  <label className="rib-field">
                    时长(ms)
                    <input
                      className="rib-num"
                      type="number"
                      min={100}
                      max={30000}
                      step={100}
                      disabled={!props.slideEffect}
                      value={props.slideEffect?.durationMs ?? resolvedSlide(props).durationMs}
                      onChange={(event) => props.onSlideTiming({ durationMs: Number(event.target.value) })}
                    />
                  </label>
                </div>
              </Group>
              <Group title="参数">
                <ParamFields
                  definition={selectedTransition}
                  params={resolveParams(selectedTransition, props.slideEffect?.params)}
                  onChange={props.onSlideParams}
                />
              </Group>
              <Group title="应用">
                <div className="rib-row">
                  <button type="button" className="rib-btn" onClick={props.onApplyTransitionAll}>
                    应用到全部页
                  </button>
                  <button type="button" className="rib-btn" onClick={props.onPreview}>
                    预览当前页
                  </button>
                </div>
              </Group>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
