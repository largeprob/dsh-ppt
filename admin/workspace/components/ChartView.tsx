/**
 * One ECharts chart inside a block's content layer.
 *
 * The chart renders at the block's frame size in unscaled slide coordinates; the slide stage scales
 * the whole page with CSS, and the SVG renderer keeps the chart crisp at every zoom and in thumbnails.
 * `pointer-events: none` on the container keeps the surrounding block selectable/draggable.
 */
import { useEffect, useRef, useState } from "react";

import type { ChartLayer } from "../lib/structure";
import { initChart, type ChartRenderer, type EChartsInstance } from "../lib/echarts";

type Props = {
  layer: ChartLayer;
  /** Frame width in slide px (the chart's own coordinate system). */
  width: number;
  height: number;
  /** Block name, used for the accessible label when the option has no title. */
  name?: string;
};

function optionTitle(option: Record<string, unknown>): string | null {
  const title = option.title as { text?: unknown } | { text?: unknown }[] | undefined;
  if (Array.isArray(title)) {
    const first = title.find((item) => item && typeof item.text === "string");
    return first && typeof first.text === "string" ? first.text : null;
  }
  return title && typeof title.text === "string" ? title.text : null;
}

export function ChartView({ layer, width, height, name }: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<EChartsInstance | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const renderer: ChartRenderer = "svg";
  const themeKey = JSON.stringify(layer.theme ?? null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let chart: EChartsInstance | null = null;
    try {
      chart = initChart(host, layer.theme, renderer);
      chartRef.current = chart;
    } catch (error) {
      chartRef.current = null;
      setFailed(error instanceof Error ? error.message : "无法初始化图表");
    }
    return () => {
      chartRef.current = null;
      try {
        chart?.dispose();
      } catch {
        // already disposed with the host tree
      }
    };
    // Theme only takes effect at init time; a changed theme remounts the instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [renderer, themeKey]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    try {
      chart.resize({ width, height, silent: true });
      chart.setOption(
        {
          animation: layer.animation === true,
          backgroundColor: layer.background ?? "transparent",
          ...(layer.option ?? {}),
        },
        { notMerge: true },
      );
      setFailed(null);
    } catch (error) {
      setFailed(error instanceof Error ? error.message : "图表配置无效");
    }
  }, [layer, width, height]);

  const label = optionTitle(layer.option) ?? name ?? "图表";

  return (
    <div
      className="el-chart"
      ref={hostRef}
      style={{ width: `${width}px`, height: `${height}px` }}
      data-echarts-renderer={renderer}
      role="img"
      aria-label={label}
    >
      {failed ? <div className="el-chart-error">图表配置无效</div> : null}
    </div>
  );
}

export default ChartView;
