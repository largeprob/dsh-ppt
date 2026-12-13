/**
 * Animation / visual-effect model for the `pptx-deck/2` deck format.
 *
 * Definitions live once, globally, in `data/design` (`animations.effects.json` + `visual.effects.json`)
 * and are served by `GET /api/effects`. A definition is parameterised: it lists number/colour
 * parameters and carries a CSS template (`keyframes` for animations, `css` declarations for visual
 * effects) whose `{{name}}` placeholders are filled from the definition defaults overlaid with the
 * usage's sparse `params`.
 *
 * Usages live in the deck document, and the key is `effect` (the v1 `use` key is gone):
 *  - a page may carry `transition: {effect, durationMs?, delayMs?, params?}`;
 *  - a page carries an ordered `timeline: [{target, effect, durationMs?, delayMs?, trigger?, params?}]`
 *    — the array order is the playback order, entries point at block ids;
 *  - a block may carry `effects: [{effect, params?}]` for visual effects.
 *
 * The browser has no hand-written `.anim-*` / `.tr-*` CSS: every distinct parameter set gets a
 * generated class (`fx-*`) plus, for animations, a generated `@keyframes` (`fxk-*`).
 */

/**
 * When an entrance animation runs.
 *
 * - `withSlide` (the default when omitted): plays as soon as the page appears — no click needed.
 * - `onClick`: waits for the presenter to advance.
 * - `withPrevious` / `afterPrevious`: chain onto the current step (they never add a click).
 */
export type AnimationTrigger = "withSlide" | "onClick" | "withPrevious" | "afterPrevious";

/** The trigger actually in effect: an omitted `trigger` means "play when the page appears". */
export function triggerOf(entry: TimelineEntry): AnimationTrigger {
  return entry.trigger ?? "withSlide";
}

export type ParameterKind = "number" | "color";

export type EffectParameter = {
  kind: ParameterKind;
  default: number | string;
  min?: number;
  max?: number;
  step?: number;
};

export type EffectDefaults = { durationMs: number; delayMs: number; easing: string };

export type OoxmlMapping = { presetId: number; subtype?: string | null };

/** One global definition (see `GET /api/effects`). */
export type EffectDefinition = {
  id: string;
  name: string;
  kind: "entrance" | "transition" | "visual";
  parameters: Record<string, EffectParameter>;
  defaults?: EffectDefaults;
  /** CSS keyframes body, e.g. `from{opacity:0}to{opacity:1}`. */
  keyframes?: string;
  /** visual only: CSS property -> declaration template. */
  css?: Record<string, string>;
  toOoxml?: OoxmlMapping;
};

export type EffectCatalog = {
  spec: string;
  animations: EffectDefinition[];
  transitions: EffectDefinition[];
  visual: EffectDefinition[];
};

export type EffectParams = Record<string, number | string>;

/** A plain effect usage: a page transition, or the payload shared by timeline entries. */
export type EffectUsage = {
  effect: string;
  durationMs?: number;
  delayMs?: number;
  params?: EffectParams;
};

/** A page transition (`page.transition`). */
export type TransitionUsage = EffectUsage;

/**
 * A page-level entrance animation (`page.timeline[i]`). The array order is the playback order, so
 * there is no `order` field; `target` is a block id of the same page.
 */
export type TimelineEntry = EffectUsage & {
  target: string;
  trigger?: AnimationTrigger;
};

/**
 * The ribbon edits one timeline entry for the selected block. When the entry is not in a page track
 * yet `target` may be missing; the workspace fills it in on write. `order` is not stored on the entry
 * — the array position *is* the order — so it is derived for display / reordering only.
 */
export type ElementEffect = EffectUsage & {
  target?: string;
  trigger?: AnimationTrigger;
  order?: number;
};

/** Alias kept for the ribbon's effect pickers (a transition has no target/trigger). */
export type SlideEffect = EffectUsage;

/** Stored on `Block.effects` (shadow / glow / gradient overlay). */
export type VisualEffect = {
  effect: string;
  params?: EffectParams;
};

export type ResolvedEffect = {
  ref: EffectDefinition;
  params: EffectParams;
  durationMs: number;
  delayMs: number;
  /** Generated class name (`fx-…`) and its CSS rule (class + keyframes). */
  className: string;
  css: string;
};

export type ResolvedVisual = {
  ref: EffectDefinition;
  params: EffectParams;
  className: string;
  css: string;
};

const DEFAULT_EASING = "cubic-bezier(.2,.7,.3,1)";
const DEFAULT_DURATION = 600;
const DEFAULT_DELAY = 0;

const flyParams = (): Record<string, EffectParameter> => ({
  distance: { kind: "number", default: 40, min: 0, max: 200, step: 1 },
  blur: { kind: "number", default: 0, min: 0, max: 16, step: 1 },
});

const entranceDefaults: EffectDefaults = { durationMs: 600, delayMs: 0, easing: DEFAULT_EASING };

/** Built-in mirror: keeps the UI usable when `/api/effects` is unreachable. */
const FALLBACK_CATALOG: EffectCatalog = {
  spec: "pptx-effects/2",
  animations: [
    { id: "fade", name: "淡入", kind: "entrance", parameters: {}, defaults: entranceDefaults, keyframes: "from{opacity:0}to{opacity:1}" },
    {
      id: "fly",
      name: "飞入",
      kind: "entrance",
      parameters: flyParams(),
      defaults: entranceDefaults,
      keyframes: "from{opacity:0;transform:translateX(-{{distance}}px);filter:blur({{blur}}px)}to{opacity:1;transform:none;filter:none}",
    },
    {
      id: "zoom",
      name: "缩放",
      kind: "entrance",
      parameters: { scale: { kind: "number", default: 0.7, min: 0, max: 1, step: 0.05 } },
      defaults: entranceDefaults,
      keyframes: "from{opacity:0;transform:scale({{scale}})}to{opacity:1;transform:none}",
    },
    { id: "wipe", name: "擦除", kind: "entrance", parameters: {}, defaults: entranceDefaults, keyframes: "from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}" },
    {
      id: "spin",
      name: "旋转",
      kind: "entrance",
      parameters: { angle: { kind: "number", default: -160, min: -720, max: 720, step: 1 } },
      defaults: entranceDefaults,
      keyframes: "from{opacity:0;transform:rotate({{angle}}deg)}to{opacity:1;transform:none}",
    },
  ],
  transitions: [
    { id: "fade", name: "淡入", kind: "transition", parameters: {}, defaults: entranceDefaults, keyframes: "from{opacity:0}to{opacity:1}" },
    {
      id: "push",
      name: "推进",
      kind: "transition",
      parameters: { offset: { kind: "number", default: 6, min: 0, max: 50, step: 1 } },
      defaults: entranceDefaults,
      keyframes: "from{opacity:0;transform:translateX({{offset}}%)}to{opacity:1;transform:none}",
    },
    { id: "wipe", name: "擦除", kind: "transition", parameters: {}, defaults: entranceDefaults, keyframes: "from{clip-path:inset(0 0 0 100%)}to{clip-path:inset(0 0 0 0)}" },
  ],
  visual: [
    {
      id: "shadow",
      name: "阴影",
      kind: "visual",
      parameters: {
        x: { kind: "number", default: 0, min: -40, max: 40, step: 1 },
        y: { kind: "number", default: 6, min: -40, max: 40, step: 1 },
        blur: { kind: "number", default: 18, min: 0, max: 64, step: 1 },
        spread: { kind: "number", default: 0, min: -20, max: 20, step: 1 },
        color: { kind: "color", default: "rgba(15,23,42,0.35)" },
      },
      css: { "box-shadow": "{{x}}px {{y}}px {{blur}}px {{spread}}px {{color}}" },
    },
    {
      id: "glow",
      name: "发光",
      kind: "visual",
      parameters: {
        blur: { kind: "number", default: 18, min: 0, max: 64, step: 1 },
        color: { kind: "color", default: "rgba(124,92,255,0.65)" },
      },
      css: { filter: "drop-shadow(0 0 {{blur}}px {{color}})" },
    },
    {
      id: "gradient",
      name: "渐变",
      kind: "visual",
      parameters: {
        angle: { kind: "number", default: 135, min: 0, max: 360, step: 1 },
        from: { kind: "color", default: "#7c5cff" },
        to: { kind: "color", default: "#22d3ee" },
      },
      css: { "background-image": "linear-gradient({{angle}}deg, {{from}}, {{to}})" },
    },
  ],
};

export function fallbackCatalog(): EffectCatalog {
  return FALLBACK_CATALOG;
}

/** 32-bit FNV-1a, used to name generated classes/keyframes deterministically. */
function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

function sortedParams(params: EffectParams): string {
  return JSON.stringify(
    Object.keys(params)
      .sort()
      .map((key) => [key, params[key]]),
  );
}

function fillTemplate(template: string, params: EffectParams): string {
  return template.replace(/\{\{(\w+)\}\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match,
  );
}

export function definitionOf(catalog: EffectCatalog, id: string, kind: "entrance" | "transition" | "visual"): EffectDefinition | null {
  const list = kind === "visual" ? catalog.visual : kind === "transition" ? catalog.transitions : catalog.animations;
  return list.find((effect) => effect.id === id) ?? null;
}

export function effectRef(catalog: EffectCatalog, id: string, kind: "entrance" | "transition" | "visual"): EffectDefinition | null {
  return definitionOf(catalog, id, kind);
}

/** Definition defaults overlaid with the usage's sparse overrides (invalid values are ignored). */
export function resolveParams(definition: EffectDefinition | null, overrides: EffectParams | undefined): EffectParams {
  const result: EffectParams = {};
  if (!definition) return result;
  for (const [name, parameter] of Object.entries(definition.parameters ?? {})) {
    result[name] = parameter.default;
  }

  if (!overrides) return result;
  for (const [name, parameter] of Object.entries(definition.parameters ?? {})) {
    if (!Object.prototype.hasOwnProperty.call(overrides, name)) continue;
    const value = overrides[name];
    if (parameter.kind === "number" && typeof value === "number" && Number.isFinite(value)) {
      const min = parameter.min ?? -Infinity;
      const max = parameter.max ?? Infinity;
      result[name] = Math.min(max, Math.max(min, value));
    } else if (parameter.kind === "color" && typeof value === "string") {
      result[name] = value;
    }
  }

  return result;
}

function animationCss(definition: EffectDefinition, params: EffectParams, className: string, keyframesName: string, durationMs: number, delayMs: number): string {
  const easing = definition.defaults?.easing ?? DEFAULT_EASING;
  const body = fillTemplate(definition.keyframes ?? "from{opacity:0}to{opacity:1}", params);
  return `.${className}{animation-name:${keyframesName};animation-duration:${durationMs}ms;animation-delay:${delayMs}ms;animation-timing-function:${easing};animation-fill-mode:both}@keyframes ${keyframesName}{${body}}`;
}

export function resolveEffect(
  catalog: EffectCatalog,
  usage: { effect: string; durationMs?: number; delayMs?: number; params?: EffectParams } | null | undefined,
  kind: "entrance" | "transition",
): ResolvedEffect | null {
  if (!usage || typeof usage.effect !== "string") return null;
  const ref = definitionOf(catalog, usage.effect, kind);
  if (!ref) return null;
  const params = resolveParams(ref, usage.params);
  const durationMs = clampTime(usage.durationMs ?? ref.defaults?.durationMs ?? DEFAULT_DURATION);
  const delayMs = clampTime(usage.delayMs ?? ref.defaults?.delayMs ?? DEFAULT_DELAY);
  const className = `fx-${ref.id}-${fnv1a(`${kind}:${ref.id}:${sortedParams(params)}:${durationMs}:${delayMs}`)}`;
  const keyframesName = `fxk-${fnv1a(`${kind}:${ref.id}:${sortedParams(params)}`)}`;
  return { ref, params, durationMs, delayMs, className, css: animationCss(ref, params, className, keyframesName, durationMs, delayMs) };
}

export function resolveVisual(catalog: EffectCatalog, usage: VisualEffect): ResolvedVisual | null {
  if (!usage || typeof usage.effect !== "string") return null;
  const ref = definitionOf(catalog, usage.effect, "visual");
  if (!ref) return null;
  const params = resolveParams(ref, usage.params);
  const className = `vx-${ref.id}-${fnv1a(`${ref.id}:${sortedParams(params)}`)}`;
  const declarations = Object.entries(ref.css ?? {})
    .map(([property, template]) => `${property}:${fillTemplate(template, params)}`)
    .join(";");
  return { ref, params, className, css: `.${className}{${declarations}}` };
}

function clampTime(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_DURATION;
  return Math.min(30000, Math.max(0, Math.round(value)));
}

function toDefinition(raw: unknown, kind: "entrance" | "transition" | "visual"): EffectDefinition | null {
  if (!raw || typeof raw !== "object") return null;
  const entry = raw as Record<string, unknown>;
  if (typeof entry.id !== "string" || typeof entry.name !== "string") return null;

  const parameters: Record<string, EffectParameter> = {};
  const rawParams = entry.parameters;
  if (rawParams && typeof rawParams === "object") {
    for (const [name, rawParam] of Object.entries(rawParams as Record<string, unknown>)) {
      if (!rawParam || typeof rawParam !== "object") continue;
      const param = rawParam as Record<string, unknown>;
      const parameterKind: ParameterKind = param.kind === "color" ? "color" : "number";
      parameters[name] =
        parameterKind === "color"
          ? { kind: "color", default: typeof param.default === "string" ? param.default : "#7c5cff" }
          : {
              kind: "number",
              default: typeof param.default === "number" ? param.default : 0,
              min: typeof param.min === "number" ? param.min : undefined,
              max: typeof param.max === "number" ? param.max : undefined,
              step: typeof param.step === "number" ? param.step : undefined,
            };
    }
  }

  const definition: EffectDefinition = { id: entry.id, name: entry.name, kind, parameters };

  if (entry.defaults && typeof entry.defaults === "object") {
    const defaults = entry.defaults as Record<string, unknown>;
    definition.defaults = {
      durationMs: typeof defaults.durationMs === "number" ? defaults.durationMs : DEFAULT_DURATION,
      delayMs: typeof defaults.delayMs === "number" ? defaults.delayMs : DEFAULT_DELAY,
      easing: typeof defaults.easing === "string" ? defaults.easing : DEFAULT_EASING,
    };
  }

  if (typeof entry.keyframes === "string") definition.keyframes = entry.keyframes;

  if (entry.css && typeof entry.css === "object") {
    const css: Record<string, string> = {};
    for (const [property, template] of Object.entries(entry.css as Record<string, unknown>)) {
      if (typeof template === "string") css[property] = template;
    }
    definition.css = css;
  }

  const ooxml = entry.toOoxml ?? entry.to_ooxml;
  if (ooxml && typeof ooxml === "object") {
    const mapping = ooxml as Record<string, unknown>;
    if (typeof mapping.presetId === "number") {
      definition.toOoxml = {
        presetId: mapping.presetId,
        subtype: typeof mapping.subtype === "string" ? mapping.subtype : null,
      };
    }
  }

  return definition;
}

function definitionList(raw: unknown, kind: "entrance" | "transition" | "visual"): EffectDefinition[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => toDefinition(item, kind)).filter((item): item is EffectDefinition => item !== null);
}

/** Coerces `GET /api/effects` into the strict local shape, keeping the built-ins for anything missing. */
export function normalizeCatalog(raw: unknown): EffectCatalog {
  const fallback = fallbackCatalog();
  if (!raw || typeof raw !== "object") return fallback;
  const catalog = raw as { spec?: unknown; animations?: unknown; transitions?: unknown; visual?: unknown };
  const animations = definitionList(catalog.animations, "entrance");
  const transitions = definitionList(catalog.transitions, "transition");
  const visual = definitionList(catalog.visual, "visual");
  return {
    spec: typeof catalog.spec === "string" ? catalog.spec : fallback.spec,
    animations: animations.length > 0 ? animations : fallback.animations,
    transitions: transitions.length > 0 ? transitions : fallback.transitions,
    visual: visual.length > 0 ? visual : fallback.visual,
  };
}

function isTrigger(value: unknown): value is AnimationTrigger {
  return value === "withSlide" || value === "onClick" || value === "withPrevious" || value === "afterPrevious";
}

export function normalizeParams(raw: unknown): EffectParams | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const result: EffectParams = {};
  for (const [name, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === "number" && Number.isFinite(value)) result[name] = value;
    else if (typeof value === "string") result[name] = value;
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

/** Strict reader for `page.transition` (anything malformed becomes `null`). */
export function normalizeTransition(raw: unknown): TransitionUsage | null {
  if (!raw || typeof raw !== "object") return null;
  const entry = raw as Record<string, unknown>;
  if (typeof entry.effect !== "string" || entry.effect.length === 0) return null;
  const effect: TransitionUsage = { effect: entry.effect };
  if (typeof entry.durationMs === "number") effect.durationMs = entry.durationMs;
  if (typeof entry.delayMs === "number") effect.delayMs = entry.delayMs;
  const params = normalizeParams(entry.params);
  if (params) effect.params = params;
  return effect;
}

/** Strict reader for one `page.timeline` entry (anything malformed becomes `null`). */
export function normalizeTimelineEntry(raw: unknown): TimelineEntry | null {
  if (!raw || typeof raw !== "object") return null;
  const entry = raw as Record<string, unknown>;
  if (typeof entry.target !== "string" || entry.target.length === 0) return null;
  const effect = normalizeTransition(entry);
  if (!effect) return null;
  const result: TimelineEntry = { ...effect, target: entry.target };
  // `withSlide` is the default, so it is not written back (sparse, like the server does it).
  if (isTrigger(entry.trigger) && entry.trigger !== "withSlide") result.trigger = entry.trigger;
  return result;
}

/** Normalises a whole page track, dropping malformed entries. */
export function normalizeTimeline(raw: unknown): TimelineEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry) => normalizeTimelineEntry(entry))
    .filter((entry): entry is TimelineEntry => entry !== null);
}

/** Merges a patch into an existing usage, deleting fields explicitly set to `undefined`. */
export function withUsage<T extends EffectUsage>(usage: T, patch: Partial<T>): T {
  const next: T = { ...usage, ...patch };
  for (const key of Object.keys(patch) as (keyof T)[]) {
    if (patch[key] === undefined) delete next[key];
  }
  return next;
}

/** Replaces the parameter overrides of an existing usage (empty object clears them). */
export function withParams<T extends EffectUsage>(usage: T, params: EffectParams | undefined): T {
  const next: T = { ...usage };
  if (params && Object.keys(params).length > 0) next.params = params;
  else delete next.params;
  return next;
}

/**
 * Playback plan for one page.
 *
 * A *step* is one thing the presenter shows at a time. Only `onClick` starts a new step; `withSlide`
 * belongs to the page-entry step, and `withPrevious` / `afterPrevious` chain onto whatever step is
 * current. `autoSteps` is how many steps play without any click — 1 when the first entry is not
 * `onClick` (which is the default now: animations show as soon as the page appears).
 */
export type TimelinePlan = { steps: string[][]; autoSteps: number };

export function timelinePlan(catalog: EffectCatalog, timeline: TimelineEntry[] | undefined): TimelinePlan {
  const steps: string[][] = [];
  let firstTrigger: AnimationTrigger | null = null;

  for (const entry of timeline ?? []) {
    if (resolveEffect(catalog, entry, "entrance") === null) continue;
    firstTrigger ??= triggerOf(entry);
    const trigger = triggerOf(entry);
    const last = steps[steps.length - 1];

    if (trigger === "withSlide") {
      // Belongs to the page-entry step, which always exists first.
      if (steps.length === 0) steps.push([]);
      steps[0].push(entry.target);
    } else if (trigger === "onClick" || !last) {
      steps.push([entry.target]);
    } else {
      last.push(entry.target);
    }
  }

  return { steps, autoSteps: firstTrigger !== null && firstTrigger !== "onClick" ? 1 : 0 };
}

/** Just the steps (kept for callers that do not need the auto entry count). */
export function timelineSteps(catalog: EffectCatalog, timeline: TimelineEntry[] | undefined): string[][] {
  return timelinePlan(catalog, timeline).steps;
}