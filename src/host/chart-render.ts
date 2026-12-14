/**
 * Host-side chart rasterless rendering: the same ECharts option the workspace renders is serialised
 * to an SVG string with ECharts' SSR mode, then embedded as a picture part in the exported .pptx.
 *
 * This module runs inside the plugin's Node bundle; ECharts SSR needs no DOM, but the chart types and
 * components must be registered here too (the browser registration lives in
 * `admin/workspace/lib/echarts.ts`).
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

export interface ChartRenderInput {
  option: Record<string, unknown>;
  width: number;
  height: number;
  theme?: Record<string, unknown>;
  background?: string;
}

/**
 * Renders one chart at its slide-pixel size and returns a standalone SVG document string.
 * @throws when ECharts rejects the option or cannot render without a DOM.
 */
export function renderChartSvg({ option, width, height, theme, background }: ChartRenderInput): string {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  // SSR mode: ECharts renders through the supplied width/height without touching `document`.
  const chart = echarts.init(null as unknown as HTMLElement, theme, {
    renderer: "svg",
    ssr: true,
    width: w,
    height: h,
  });
  try {
    chart.setOption(
      {
        animation: false,
        backgroundColor: background ?? "transparent",
        ...option,
      },
      { notMerge: true },
    );
    return chart.renderToSVGString();
  } finally {
    chart.dispose();
  }
}
