/**
 * Pure helpers that read and rewrite an ECharts option as a chart "table".
 *
 * A deck only stores the raw ECharts option (see `ChartLayer` in `structure.ts`), so the inspector
 * needs to know which option keys back each chart type and how to write them back without dropping
 * keys the panel does not own. Every function here returns a new object; nothing mutates its input.
 */

export type ChartKind = "bar" | "line" | "scatter" | "pie" | "radar" | "gauge" | "funnel";

/** Registered chart types, in the order the insert ribbon lists them. */
export const CHART_KINDS: readonly ChartKind[] = ["bar", "line", "scatter", "pie", "radar", "gauge", "funnel"];

/** Chinese labels used by the workspace (block names, ribbon buttons). */
export const CHART_KIND_LABEL: Record<ChartKind, string> = {
  bar: "柱状图",
  line: "折线图",
  scatter: "散点图",
  pie: "饼图",
  radar: "雷达图",
  gauge: "仪表盘",
  funnel: "漏斗图",
};

/** 1920×1080 slide defaults: large type, roomy grid, the deck's own palette. */
const FONT_FAMILY = "Microsoft YaHei";
const PALETTE = ["#7A5CF6", "#3B82F6", "#10B981", "#F59E0B", "#EC4899"];
const GRID = { left: 120, right: 60, top: 110, bottom: 80 };

type Json = Record<string, unknown>;

const KNOWN_KINDS = new Set<string>(CHART_KINDS);

/* ------------------------------- small helpers ------------------------------- */

function isRecord(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function num(value: unknown, fallback: number): number {
  const next = typeof value === "number" ? value : Number(value);
  return Number.isFinite(next) ? next : fallback;
}

function str(value: unknown, fallback = ""): string {
  if (typeof value === "string") return value;
  if (value === undefined || value === null) return fallback;
  return String(value);
}

/** `"42%"` / `42` → `42` (percentage values are kept as numbers in the panel). */
function percentOf(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const match = /-?\d+(?:\.\d+)?/.exec(value);
    if (match) return Number(match[0]);
  }
  return 0;
}

/** `<input type="color">` needs `#RRGGBB`; anything else falls back to the palette entry. */
function colorHex(value: unknown, fallback: string): string {
  if (typeof value === "string") {
    const raw = value.trim();
    if (/^#[0-9a-f]{6}$/i.test(raw)) return raw;
    const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(raw);
    if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`.toLowerCase();
  }
  return fallback;
}

function alignNumbers(values: number[], length: number): number[] {
  const next = values.slice(0, length).map((value) => (Number.isFinite(value) ? value : 0));
  while (next.length < length) next.push(0);
  return next;
}

/** Series entries as they are stored (object or array); entries that are not objects are kept. */
function rawSeries(option: Json): unknown[] {
  const series = option.series;
  if (Array.isArray(series)) return [...series];
  return isRecord(series) ? [series] : [];
}

/** Only the object series entries (`{ type, data, … }`). */
function seriesOf(option: Json): Json[] {
  return rawSeries(option).filter(isRecord);
}

/** Writes the series list back, preserving the single-object shorthand when it still fits. */
function replaceSeries(option: Json, list: unknown[]): Json {
  const original = option.series;
  const series = !Array.isArray(original) && isRecord(original) && list.length === 1 ? list[0] : list;
  return { ...option, series };
}

/** Patches one series object in place (shallow), keeping all other series untouched. */
function patchSeries(option: Json, index: number, patch: Json): Json {
  const list = rawSeries(option);
  const current = list[index];
  if (!isRecord(current)) return option;
  list[index] = { ...current, ...patch };
  return replaceSeries(option, list);
}

function axisOf(option: Json, key: "xAxis" | "yAxis"): Json {
  const axis = option[key];
  if (Array.isArray(axis)) return isRecord(axis[0]) ? axis[0] : {};
  return isRecord(axis) ? axis : {};
}

function withAxis(option: Json, key: "xAxis" | "yAxis", axis: Json): Json {
  const original = option[key];
  const value = Array.isArray(original) ? [axis, ...original.slice(1)] : axis;
  return { ...option, [key]: value };
}

function radarOf(option: Json): Json {
  const radar = option.radar;
  if (Array.isArray(radar)) return isRecord(radar[0]) ? radar[0] : {};
  return isRecord(radar) ? radar : {};
}

function withRadar(option: Json, radar: Json): Json {
  const original = option.radar;
  const value = Array.isArray(original) ? [radar, ...original.slice(1)] : radar;
  return { ...option, radar: value };
}

/* ------------------------------- capabilities ------------------------------- */

export function chartKinds(option: Record<string, unknown>): ChartKind[] {
  const kinds: ChartKind[] = [];
  for (const series of seriesOf(option)) {
    const type = series.type;
    if (typeof type === "string" && KNOWN_KINDS.has(type) && !kinds.includes(type as ChartKind)) {
      kinds.push(type as ChartKind);
    }
  }
  return kinds;
}

export type ChartCapabilities = {
  cartesian: boolean;
  categoryAxis: boolean;
  pieLike: boolean;
  radarLike: boolean;
  gaugeLike: boolean;
  funnelLike: boolean;
  stackable: boolean;
  smooth: boolean;
};

export function chartCapabilities(kind: ChartKind): ChartCapabilities {
  return {
    cartesian: kind === "bar" || kind === "line" || kind === "scatter",
    categoryAxis: kind === "bar" || kind === "line",
    pieLike: kind === "pie",
    radarLike: kind === "radar",
    gaugeLike: kind === "gauge",
    funnelLike: kind === "funnel",
    stackable: kind === "bar" || kind === "line",
    smooth: kind === "line",
  };
}

/* -------------------------------- chart table -------------------------------- */

export type ChartTable =
  | { kind: "cartesian"; categories: string[]; series: { name: string; values: number[] }[] }
  | { kind: "scatter"; series: { name: string; points: { x: number; y: number }[] }[] }
  | { kind: "pairs"; rows: { name: string; value: number }[] }
  | { kind: "radar"; indicators: { name: string; max: number }[]; series: { name: string; values: number[] }[] }
  | { kind: "single"; name: string; value: number; min: number; max: number };

/** A data point may be a bare number or `{ value }`; both read as a number. */
function pointValue(point: unknown): number {
  if (isRecord(point)) return num(point.value, 0);
  return num(point, 0);
}

function readCartesian(option: Json): ChartTable {
  const axis = axisOf(option, "xAxis");
  const categories = (Array.isArray(axis.data) ? axis.data : []).map((value) => str(value));
  const series = seriesOf(option).map((item, index) => ({
    name: str(item.name, `系列${index + 1}`),
    values: (Array.isArray(item.data) ? item.data : []).map(pointValue),
  }));
  return { kind: "cartesian", categories, series };
}

function readScatter(option: Json): ChartTable {
  const series = seriesOf(option).map((item, index) => ({
    name: str(item.name, `系列${index + 1}`),
    points: (Array.isArray(item.data) ? item.data : []).map((point) => {
      if (Array.isArray(point)) return { x: num(point[0], 0), y: num(point[1], 0) };
      if (isRecord(point) && Array.isArray(point.value)) {
        return { x: num(point.value[0], 0), y: num(point.value[1], 0) };
      }
      return { x: 0, y: 0 };
    }),
  }));
  return { kind: "scatter", series };
}

function readPairs(option: Json): ChartTable {
  const data = seriesOf(option)[0]?.data;
  const rows = (Array.isArray(data) ? data : []).map((point, index) => {
    if (isRecord(point)) return { name: str(point.name, `项目${index + 1}`), value: num(point.value, 0) };
    return { name: `项目${index + 1}`, value: num(point, 0) };
  });
  return { kind: "pairs", rows };
}

function readRadar(option: Json): ChartTable {
  const radar = radarOf(option);
  const indicators = (Array.isArray(radar.indicator) ? radar.indicator : []).map((indicator, index) => {
    if (isRecord(indicator)) return { name: str(indicator.name, `维度${index + 1}`), max: num(indicator.max, 100) };
    return { name: `维度${index + 1}`, max: 100 };
  });
  const series = seriesOf(option).map((item, index) => {
    const data = Array.isArray(item.data) ? item.data : [];
    const first = data[0];
    const raw = Array.isArray(first) ? first : isRecord(first) && Array.isArray(first.value) ? first.value : [];
    return { name: str(item.name, `系列${index + 1}`), values: raw.map((value) => num(value, 0)) };
  });
  return { kind: "radar", indicators, series };
}

function readGauge(option: Json): ChartTable {
  const series = seriesOf(option)[0] ?? {};
  const data = Array.isArray(series.data) ? series.data[0] : undefined;
  return {
    kind: "single",
    name: isRecord(data) ? str(data.name) : "",
    value: isRecord(data) ? num(data.value, 0) : num(data, 0),
    min: num(series.min, 0),
    max: num(series.max, 100),
  };
}

export function readChartTable(option: Record<string, unknown>): ChartTable {
  const kind = chartKinds(option)[0];
  if (kind === "bar" || kind === "line") return readCartesian(option);
  if (kind === "scatter") return readScatter(option);
  if (kind === "pie" || kind === "funnel") return readPairs(option);
  if (kind === "radar") return readRadar(option);
  if (kind === "gauge") return readGauge(option);
  return { kind: "cartesian", categories: [], series: [] };
}

function writeCartesian(option: Json, table: Extract<ChartTable, { kind: "cartesian" }>): Json {
  const categories = table.categories.map((category) => String(category));
  const current = seriesOf(option);
  const fallbackType = str(current[0]?.type, "bar");
  const series = table.series.map((item, index) => {
    const base = current[index] ?? { type: fallbackType };
    const values = categories.length > 0 ? alignNumbers(item.values, categories.length) : [...item.values];
    return { ...base, name: item.name, data: values };
  });
  const next = replaceSeries(option, series);
  const axis = axisOf(next, "xAxis");
  return withAxis(next, "xAxis", { ...axis, data: categories });
}

function writeScatter(option: Json, table: Extract<ChartTable, { kind: "scatter" }>): Json {
  const current = seriesOf(option);
  const series = table.series.map((item, index) => {
    const base = current[index] ?? { type: "scatter" };
    return { ...base, name: item.name, data: item.points.map((point) => [point.x, point.y]) };
  });
  return replaceSeries(option, series);
}

function writePairs(option: Json, table: Extract<ChartTable, { kind: "pairs" }>): Json {
  const list = rawSeries(option);
  const base: Json = isRecord(list[0]) ? list[0] : {};
  const oldData = Array.isArray(base.data) ? base.data : [];
  const data = table.rows.map((row, index) => {
    const old = oldData[index];
    return isRecord(old) ? { ...old, name: row.name, value: row.value } : { name: row.name, value: row.value };
  });
  if (!isRecord(list[0])) list[0] = { type: chartKinds(option)[0] ?? "pie" };
  list[0] = { ...(list[0] as Json), data };
  return replaceSeries(option, list);
}

function writeRadar(option: Json, table: Extract<ChartTable, { kind: "radar" }>): Json {
  const radar = radarOf(option);
  const oldIndicators = Array.isArray(radar.indicator) ? radar.indicator : [];
  const indicators = table.indicators.map((indicator, index) => {
    const old = oldIndicators[index];
    return isRecord(old)
      ? { ...old, name: indicator.name, max: indicator.max }
      : { name: indicator.name, max: indicator.max };
  });
  const next = withRadar(option, { ...radar, indicator: indicators });
  const current = seriesOf(next);
  const series = table.series.map((item, index) => {
    const base = current[index] ?? { type: "radar" };
    const data = Array.isArray(base.data) ? base.data : [];
    const oldFirst = data[0];
    const values = alignNumbers(item.values, indicators.length);
    const entry = isRecord(oldFirst) ? { ...oldFirst, name: item.name, value: values } : values;
    return { ...base, name: item.name, data: [entry, ...data.slice(1)] };
  });
  return replaceSeries(next, series);
}

function writeSingle(option: Json, table: Extract<ChartTable, { kind: "single" }>): Json {
  const list = rawSeries(option);
  if (!isRecord(list[0])) list[0] = { type: chartKinds(option)[0] ?? "gauge" };
  const base = list[0] as Json;
  const data = Array.isArray(base.data) ? base.data : [];
  const oldFirst = data[0];
  const entry = isRecord(oldFirst)
    ? { ...oldFirst, name: table.name, value: table.value }
    : { name: table.name, value: table.value };
  list[0] = { ...base, data: [entry, ...data.slice(1)], min: table.min, max: table.max };
  return replaceSeries(option, list);
}

export function writeChartTable(option: Record<string, unknown>, table: ChartTable): Json {
  switch (table.kind) {
    case "cartesian":
      return writeCartesian(option, table);
    case "scatter":
      return writeScatter(option, table);
    case "pairs":
      return writePairs(option, table);
    case "radar":
      return writeRadar(option, table);
    case "single":
      return writeSingle(option, table);
    default:
      return option;
  }
}

/* --------------------------------- series --------------------------------- */

export function readSeriesNames(option: Record<string, unknown>): string[] {
  return seriesOf(option).map((item, index) => str(item.name, `系列${index + 1}`));
}

/** One `#RRGGBB` per series (itemStyle colour, else the option palette entry). */
export function readSeriesColors(option: Record<string, unknown>): string[] {
  const palette = Array.isArray(option.color) ? option.color : [];
  return seriesOf(option).map((item, index) => {
    const itemStyle = isRecord(item.itemStyle) ? item.itemStyle : {};
    const paletteColor = palette[index];
    return colorHex(itemStyle.color, colorHex(paletteColor, PALETTE[index % PALETTE.length]));
  });
}

export function setSeriesColor(option: Record<string, unknown>, seriesIndex: number, hex: string): Json {
  const series = seriesOf(option)[seriesIndex];
  if (!series) return option;
  const itemStyle = isRecord(series.itemStyle) ? series.itemStyle : {};
  return patchSeries(option, seriesIndex, { itemStyle: { ...itemStyle, color: hex } });
}

/* ---------------------------------- title ---------------------------------- */

export type TitleState = { show: boolean; text: string; fontSize: number };

function titleOf(option: Json): Json {
  const title = option.title;
  if (Array.isArray(title)) return isRecord(title[0]) ? title[0] : {};
  return isRecord(title) ? title : {};
}

export function readTitle(option: Record<string, unknown>): TitleState {
  const raw = option.title;
  const present = Array.isArray(raw) ? raw.some(isRecord) : isRecord(raw);
  const title = titleOf(option);
  const textStyle = isRecord(title.textStyle) ? title.textStyle : {};
  return {
    // No `title` object means ECharts draws no title at all.
    show: present ? title.show !== false : false,
    text: str(title.text),
    fontSize: num(textStyle.fontSize, 32),
  };
}

export function setTitle(option: Record<string, unknown>, patch: Partial<TitleState>): Json {
  const base = titleOf(option);
  const next: Json = { ...base };
  if (patch.show !== undefined) next.show = patch.show;
  if (patch.text !== undefined) next.text = patch.text;
  if (patch.fontSize !== undefined) {
    const textStyle = isRecord(base.textStyle) ? base.textStyle : {};
    next.textStyle = { ...textStyle, fontSize: patch.fontSize };
  }
  const original = option.title;
  return { ...option, title: Array.isArray(original) ? [next, ...original.slice(1)] : next };
}

/* --------------------------------- legend --------------------------------- */

export const LEGEND_POSITIONS = ["top", "bottom", "left", "right"] as const;
export type LegendPosition = (typeof LEGEND_POSITIONS)[number];
export type LegendState = { show: boolean; position: LegendPosition; fontSize: number };

function legendOf(option: Json): Json {
  const legend = option.legend;
  if (Array.isArray(legend)) return isRecord(legend[0]) ? legend[0] : {};
  return isRecord(legend) ? legend : {};
}

export function readLegend(option: Record<string, unknown>): LegendState {
  const raw = option.legend;
  const present = Array.isArray(raw) ? raw.some(isRecord) : isRecord(raw);
  const legend = legendOf(option);
  const textStyle = isRecord(legend.textStyle) ? legend.textStyle : {};
  const position = LEGEND_POSITIONS.find((key) => legend[key] !== undefined && legend[key] !== null) ?? "bottom";
  return {
    // No `legend` object means ECharts draws no legend.
    show: present ? legend.show !== false : false,
    position,
    fontSize: num(textStyle.fontSize, 24),
  };
}

export function setLegend(option: Record<string, unknown>, patch: Partial<LegendState>): Json {
  const base = legendOf(option);
  const next: Json = { ...base };
  if (patch.show !== undefined) next.show = patch.show;
  if (patch.position !== undefined) {
    // Exactly one edge is pinned; the other edges go back to ECharts' defaults.
    for (const key of LEGEND_POSITIONS) delete next[key];
    next[patch.position] = 0;
    next.orient = patch.position === "left" || patch.position === "right" ? "vertical" : "horizontal";
  }
  if (patch.fontSize !== undefined) {
    const textStyle = isRecord(base.textStyle) ? base.textStyle : {};
    next.textStyle = { ...textStyle, fontSize: patch.fontSize };
  }
  const original = option.legend;
  return { ...option, legend: Array.isArray(original) ? [next, ...original.slice(1)] : next };
}

/* ---------------------------------- axis ---------------------------------- */

export type AxisState = {
  xLabelFontSize: number;
  yLabelFontSize: number;
  yMin: number | null;
  yMax: number | null;
  xName: string;
  yName: string;
  yPercent: boolean;
};

/** Only the keys present are patched; `yMin`/`yMax` with `null` clears the bound. */
export type AxisPatch = Partial<Omit<AxisState, "yMin" | "yMax">> & {
  yMin?: number | null;
  yMax?: number | null;
};

export function readAxis(option: Record<string, unknown>): AxisState {
  const xAxis = axisOf(option, "xAxis");
  const yAxis = axisOf(option, "yAxis");
  const xLabel = isRecord(xAxis.axisLabel) ? xAxis.axisLabel : {};
  const yLabel = isRecord(yAxis.axisLabel) ? yAxis.axisLabel : {};
  return {
    xLabelFontSize: num(xLabel.fontSize, 26),
    yLabelFontSize: num(yLabel.fontSize, 24),
    yMin: typeof yAxis.min === "number" && Number.isFinite(yAxis.min) ? yAxis.min : null,
    yMax: typeof yAxis.max === "number" && Number.isFinite(yAxis.max) ? yAxis.max : null,
    xName: str(xAxis.name),
    yName: str(yAxis.name),
    yPercent: yLabel.formatter === "{value}%",
  };
}

export function setAxis(option: Record<string, unknown>, patch: AxisPatch): Json {
  let next: Json = option;

  if (patch.xLabelFontSize !== undefined || patch.xName !== undefined) {
    const axis = axisOf(next, "xAxis");
    const value: Json = { ...axis };
    if (patch.xLabelFontSize !== undefined) {
      const label = isRecord(axis.axisLabel) ? axis.axisLabel : {};
      value.axisLabel = { ...label, fontSize: patch.xLabelFontSize };
    }
    if (patch.xName !== undefined) {
      if (patch.xName.length > 0) value.name = patch.xName;
      else delete value.name;
    }
    next = withAxis(next, "xAxis", value);
  }

  if (
    patch.yLabelFontSize !== undefined ||
    patch.yMin !== undefined ||
    patch.yMax !== undefined ||
    patch.yName !== undefined ||
    patch.yPercent !== undefined
  ) {
    const axis = axisOf(next, "yAxis");
    const value: Json = { ...axis };
    if (patch.yLabelFontSize !== undefined) {
      const label = isRecord(axis.axisLabel) ? axis.axisLabel : {};
      value.axisLabel = { ...label, fontSize: patch.yLabelFontSize };
    }
    if (patch.yMin !== undefined) {
      if (patch.yMin === null) delete value.min;
      else value.min = patch.yMin;
    }
    if (patch.yMax !== undefined) {
      if (patch.yMax === null) delete value.max;
      else value.max = patch.yMax;
    }
    if (patch.yName !== undefined) {
      if (patch.yName.length > 0) value.name = patch.yName;
      else delete value.name;
    }
    if (patch.yPercent !== undefined) {
      const label = isRecord(value.axisLabel) ? { ...value.axisLabel } : {};
      if (patch.yPercent) label.formatter = "{value}%";
      else delete label.formatter;
      value.axisLabel = label;
    }
    next = withAxis(next, "yAxis", value);
  }

  return next;
}

/* ------------------------------- data labels ------------------------------- */

export type DataLabelState = { show: boolean; position: string; fontSize: number };

export function readDataLabels(option: Record<string, unknown>): DataLabelState {
  const first = seriesOf(option)[0] ?? {};
  const label = isRecord(first.label) ? first.label : {};
  const kind = chartKinds(option)[0];
  const fallback = kind === "pie" ? "outside" : kind === "funnel" ? "inside" : "top";
  return {
    show: label.show === true,
    position: str(label.position, fallback),
    fontSize: num(label.fontSize, 24),
  };
}

export function setDataLabels(option: Record<string, unknown>, patch: Partial<DataLabelState>): Json {
  const series = rawSeries(option).map((item) => {
    if (!isRecord(item)) return item;
    const label = isRecord(item.label) ? item.label : {};
    const next: Json = { ...label };
    if (patch.show !== undefined) next.show = patch.show;
    if (patch.position !== undefined) next.position = patch.position;
    if (patch.fontSize !== undefined) next.fontSize = patch.fontSize;
    return { ...item, label: next };
  });
  return replaceSeries(option, series);
}

/* ----------------------------- type-specific ----------------------------- */

export type PieStyleState = { innerRadius: number; startAngle: number };

function pieRadius(series: Json): { inner: number; outer: number } {
  const radius = series.radius;
  if (Array.isArray(radius)) return { inner: percentOf(radius[0]), outer: percentOf(radius[1]) || 68 };
  return { inner: 0, outer: percentOf(radius) || 68 };
}

export function readPieStyle(option: Record<string, unknown>): PieStyleState {
  const series = seriesOf(option)[0] ?? {};
  return { innerRadius: pieRadius(series).inner, startAngle: num(series.startAngle, 90) };
}

export function setPieStyle(
  option: Record<string, unknown>,
  patch: { innerRadius?: number; startAngle?: number },
): Json {
  const series = seriesOf(option)[0];
  if (!series) return option;
  const next: Json = { ...series };
  if (patch.innerRadius !== undefined) {
    const inner = Math.min(95, Math.max(0, Math.round(patch.innerRadius)));
    const outer = series.radius;
    next.radius = Array.isArray(outer)
      ? [`${inner}%`, outer[1] ?? "68%"]
      : [`${inner}%`, typeof outer === "string" || typeof outer === "number" ? outer : "68%"];
  }
  if (patch.startAngle !== undefined) next.startAngle = Math.round(patch.startAngle);
  return patchSeries(option, 0, next);
}

export type GaugeRangeState = { min: number; max: number };

export function readGaugeRange(option: Record<string, unknown>): GaugeRangeState {
  const series = seriesOf(option)[0] ?? {};
  return { min: num(series.min, 0), max: num(series.max, 100) };
}

export function setGaugeRange(option: Record<string, unknown>, patch: { min?: number; max?: number }): Json {
  const series = seriesOf(option)[0];
  if (!series) return option;
  const next: Json = { ...series };
  if (patch.min !== undefined) next.min = patch.min;
  if (patch.max !== undefined) next.max = patch.max;
  return patchSeries(option, 0, next);
}

export type FunnelStyleState = { sort: "descending" | "ascending"; gap: number };

export function readFunnelStyle(option: Record<string, unknown>): FunnelStyleState {
  const series = seriesOf(option)[0] ?? {};
  return {
    sort: series.sort === "ascending" ? "ascending" : "descending",
    gap: num(series.gap, 4),
  };
}

export function setFunnelStyle(
  option: Record<string, unknown>,
  patch: { sort?: "descending" | "ascending"; gap?: number },
): Json {
  const series = seriesOf(option)[0];
  if (!series) return option;
  const next: Json = { ...series };
  if (patch.sort !== undefined) next.sort = patch.sort;
  if (patch.gap !== undefined) next.gap = Math.max(0, patch.gap);
  return patchSeries(option, 0, next);
}

/* ------------------------------- raw JSON ------------------------------- */

export function parseOptionJson(text: string): { ok: true; option: Record<string, unknown> } | { ok: false; error: string } {
  const trimmed = text.trim();
  if (trimmed.length === 0) return { ok: false, error: "图表配置不能为空" };
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (error) {
    return { ok: false, error: `JSON 解析失败：${error instanceof Error ? error.message : "格式错误"}` };
  }
  if (!isRecord(parsed)) return { ok: false, error: "图表配置必须是一个 JSON 对象" };
  return { ok: true, option: parsed };
}

/* -------------------------------- defaults -------------------------------- */

function baseOption(): Json {
  return {
    textStyle: { fontFamily: FONT_FAMILY },
    color: [...PALETTE],
    grid: { ...GRID },
  };
}

/** A runnable 1920×1080 option for each registered chart type. */
export function defaultChartOption(kind: ChartKind): Record<string, unknown> {
  switch (kind) {
    case "bar":
      return {
        ...baseOption(),
        legend: { show: false, bottom: 0, textStyle: { fontSize: 24 } },
        xAxis: {
          type: "category",
          data: ["一季度", "二季度", "三季度", "四季度"],
          axisLabel: { fontSize: 26 },
        },
        yAxis: { type: "value", axisLabel: { fontSize: 24 } },
        series: [
          {
            type: "bar",
            name: "营收",
            barWidth: 48,
            data: [120, 200, 150, 260],
            itemStyle: { color: PALETTE[0], borderRadius: [8, 8, 0, 0] },
            label: { show: false, position: "top", fontSize: 22 },
          },
        ],
      };
    case "line":
      return {
        ...baseOption(),
        title: { show: false, text: "近五年增长率", left: "center", textStyle: { fontSize: 32 } },
        legend: { show: false, bottom: 0, textStyle: { fontSize: 24 } },
        xAxis: {
          type: "category",
          boundaryGap: false,
          data: ["2021", "2022", "2023", "2024", "2025"],
          axisLabel: { fontSize: 26 },
        },
        yAxis: { type: "value", axisLabel: { fontSize: 24 } },
        series: [
          {
            type: "line",
            name: "增长率",
            smooth: true,
            symbolSize: 12,
            lineStyle: { width: 5 },
            areaStyle: { opacity: 0.12 },
            data: [12, 18, 24, 31, 45],
            itemStyle: { color: PALETTE[0] },
            label: { show: false, position: "top", fontSize: 22 },
          },
        ],
      };
    case "scatter":
      return {
        ...baseOption(),
        legend: { show: false, bottom: 0, textStyle: { fontSize: 24 } },
        xAxis: {
          type: "value",
          name: "广告投入",
          nameTextStyle: { fontSize: 24 },
          axisLabel: { fontSize: 24 },
          splitLine: { lineStyle: { opacity: 0.35 } },
        },
        yAxis: {
          type: "value",
          name: "销售额",
          nameTextStyle: { fontSize: 24 },
          axisLabel: { fontSize: 24 },
          splitLine: { lineStyle: { opacity: 0.35 } },
        },
        series: [
          {
            type: "scatter",
            name: "样本",
            symbolSize: 20,
            data: [
              [12, 28],
              [22, 45],
              [35, 62],
              [48, 80],
              [60, 96],
            ],
            itemStyle: { color: PALETTE[0], opacity: 0.85 },
            label: { show: false, position: "top", fontSize: 22 },
          },
        ],
      };
    case "pie":
      return {
        ...baseOption(),
        title: { show: false, text: "收入构成", left: "center", textStyle: { fontSize: 32 } },
        legend: { show: true, bottom: 0, textStyle: { fontSize: 24 } },
        series: [
          {
            type: "pie",
            name: "占比",
            radius: ["42%", "68%"],
            center: ["50%", "46%"],
            minAngle: 2,
            label: { show: true, position: "outside", fontSize: 24, formatter: "{b}\n{d}%" },
            labelLine: { length: 18, length2: 22 },
            data: [
              { name: "产品", value: 42 },
              { name: "服务", value: 28 },
              { name: "渠道", value: 30 },
            ],
          },
        ],
      };
    case "radar":
      return {
        ...baseOption(),
        title: { show: false, text: "能力对比", left: "center", textStyle: { fontSize: 32 } },
        legend: { show: true, bottom: 0, textStyle: { fontSize: 24 } },
        radar: {
          center: ["50%", "50%"],
          radius: "60%",
          indicator: [
            { name: "性能", max: 100 },
            { name: "易用性", max: 100 },
            { name: "稳定性", max: 100 },
            { name: "生态", max: 100 },
            { name: "成本", max: 100 },
          ],
          axisName: { fontSize: 24, color: "#1E1E1E" },
          splitLine: { lineStyle: { opacity: 0.35 } },
          splitArea: { show: false },
        },
        series: [
          {
            type: "radar",
            name: "本期",
            label: { show: false, fontSize: 22 },
            itemStyle: { color: PALETTE[0] },
            data: [{ name: "本期", value: [86, 78, 92, 70, 64] }],
          },
          {
            type: "radar",
            name: "上期",
            label: { show: false, fontSize: 22 },
            itemStyle: { color: PALETTE[1] },
            data: [{ name: "上期", value: [70, 66, 80, 58, 72] }],
          },
        ],
      };
    case "gauge":
      return {
        ...baseOption(),
        legend: { show: false, bottom: 0, textStyle: { fontSize: 24 } },
        series: [
          {
            type: "gauge",
            name: "完成率",
            min: 0,
            max: 100,
            center: ["50%", "58%"],
            radius: "72%",
            progress: { show: true, width: 20 },
            axisLine: { lineStyle: { width: 20 } },
            axisTick: { show: false },
            splitLine: { length: 18, lineStyle: { width: 3 } },
            axisLabel: { fontSize: 22, distance: 28 },
            pointer: { width: 6, itemStyle: { color: PALETTE[0] } },
            itemStyle: { color: PALETTE[0] },
            detail: { fontSize: 40, offsetCenter: [0, "58%"], formatter: "{value}%" },
            data: [{ name: "完成率", value: 68 }],
          },
        ],
      };
    case "funnel":
      return {
        ...baseOption(),
        title: { show: false, text: "转化漏斗", left: "center", textStyle: { fontSize: 32 } },
        legend: { show: false, bottom: 0, textStyle: { fontSize: 24 } },
        series: [
          {
            type: "funnel",
            name: "转化",
            left: "12%",
            right: "12%",
            top: 110,
            bottom: 70,
            minSize: "24%",
            gap: 4,
            sort: "descending",
            label: { show: true, position: "inside", fontSize: 24 },
            data: [
              { name: "访问", value: 100 },
              { name: "注册", value: 72 },
              { name: "试用", value: 48 },
              { name: "付费", value: 26 },
            ],
          },
        ],
      };
    default:
      return baseOption();
  }
}
