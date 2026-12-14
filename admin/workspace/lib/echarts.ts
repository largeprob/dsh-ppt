/**
 * ECharts registration shared by the browser chart renderer.
 *
 * Only the chart types, components and renderers the workspace actually uses are registered, so the
 * client bundle stays small. Both the slide surface and the thumbnails go through `initChart`; the
 * host-side SVG exporter (`src/host/chart-render.ts`) keeps its own copy of this list.
 */
import * as echarts from "echarts/core";
import {
  BarChart,
  LineChart,
  PieChart,
  ScatterChart,
  RadarChart,
  GaugeChart,
  FunnelChart,
} from "echarts/charts";
import {
  GridComponent,
  TitleComponent,
  TooltipComponent,
  LegendComponent,
  DatasetComponent,
  TransformComponent,
  MarkLineComponent,
  MarkPointComponent,
  VisualMapComponent,
  PolarComponent,
  DataZoomComponent,
  GraphicComponent,
  AriaComponent,
} from "echarts/components";
import { SVGRenderer } from "echarts/renderers";

echarts.use([
  BarChart,
  LineChart,
  PieChart,
  ScatterChart,
  RadarChart,
  GaugeChart,
  FunnelChart,
  GridComponent,
  TitleComponent,
  TooltipComponent,
  LegendComponent,
  DatasetComponent,
  TransformComponent,
  MarkLineComponent,
  MarkPointComponent,
  VisualMapComponent,
  PolarComponent,
  DataZoomComponent,
  GraphicComponent,
  AriaComponent,
  SVGRenderer,
]);

export type ChartRenderer = "svg";
export type EChartsInstance = echarts.EChartsType;

export interface EChartsOption extends Record<string, unknown> {}

/** Initialises a chart on a sized container; slides default to vector output. */
export function initChart(
  container: HTMLElement,
  theme?: Record<string, unknown>,
  renderer: ChartRenderer = "svg",
): EChartsInstance {
  return echarts.init(container, theme, {
    renderer,
    width: container.clientWidth || undefined,
    height: container.clientHeight || undefined,
  });
}

export { echarts };
