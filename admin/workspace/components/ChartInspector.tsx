/**
 * Capability-driven inspector for a chart block's ECharts option.
 *
 * The panel only exposes the parts of the option that make sense for the chart types in the block
 * (`chartCapabilities`); everything else is edited through the raw-JSON fallback at the bottom. Every
 * change produces a new `ChartLayer` and is handed back to the surrounding `Inspector`, which patches
 * the block's content layer — no other deck structure is touched.
 */
import { useEffect, useRef, useState } from "react";

import type { ChartLayer } from "../lib/structure";
import {
  CHART_KIND_LABEL,
  chartCapabilities,
  chartKinds,
  parseOptionJson,
  readAxis,
  readChartTable,
  readDataLabels,
  readFunnelStyle,
  readGaugeRange,
  readLegend,
  readPieStyle,
  readSeriesColors,
  readSeriesNames,
  readTitle,
  setAxis,
  setDataLabels,
  setFunnelStyle,
  setGaugeRange,
  setLegend,
  setPieStyle,
  setSeriesColor,
  setTitle,
  writeChartTable,
  type ChartTable,
  type LegendPosition,
} from "../lib/chart-option";

type Props = {
  layer: ChartLayer;
  onChange: (layer: ChartLayer) => void;
};

/** Stable empty option for malformed chart layers, so the JSON sync effect does not loop. */
const EMPTY_OPTION: Record<string, unknown> = {};

const POSITION_LABEL: Record<string, string> = {
  outside: "外侧",
  inside: "内部",
  center: "中心",
  top: "上方",
  bottom: "下方",
  left: "左侧",
  right: "右侧",
  middle: "中间",
};

function positionLabel(value: string): string {
  return POSITION_LABEL[value] ?? value;
}

/** Numeric cell: an empty or invalid value never reaches the option. */
function NumberInput({
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
}) {
  return (
    <input
      className="insp-num"
      type="number"
      min={min}
      max={max}
      step={step}
      value={Number.isFinite(value) ? Math.round(value * 100) / 100 : 0}
      onChange={(event) => {
        const raw = event.target.value;
        if (raw === "") return;
        const next = Number(raw);
        if (Number.isFinite(next)) onChange(next);
      }}
    />
  );
}

/** Optional numeric bound: empty means "let ECharts decide" (the key is removed from the option). */
function OptionalNumberInput({ value, onChange }: { value: number | null; onChange: (value: number | null) => void }) {
  return (
    <input
      className="insp-num"
      type="number"
      placeholder="自动"
      value={value === null ? "" : Math.round(value * 100) / 100}
      onChange={(event) => {
        const raw = event.target.value;
        if (raw === "") {
          onChange(null);
          return;
        }
        const next = Number(raw);
        if (Number.isFinite(next)) onChange(next);
      }}
    />
  );
}

function TextInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <input className="chart-name" value={value} onChange={(event) => onChange(event.target.value)} />;
}

/** `values[row]` with a zero for rows the user has not filled in yet. */
function valueAt(values: number[], row: number): number {
  const value = values[row];
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function withValueAt(values: number[], row: number, value: number): number[] {
  const next = [...values];
  while (next.length <= row) next.push(0);
  next[row] = value;
  return next;
}

/* --------------------------------- editors --------------------------------- */

function CartesianEditor({
  table,
  onChange,
}: {
  table: Extract<ChartTable, { kind: "cartesian" }>;
  onChange: (table: ChartTable) => void;
}) {
  const { series, categories } = table;
  const setSeries = (next: typeof series) => onChange({ ...table, series: next });

  const addRow = () => onChange({ ...table, categories: [...categories, `分类${categories.length + 1}`] });
  const removeRow = (row: number) =>
    onChange({
      ...table,
      categories: categories.filter((_, index) => index !== row),
      series: series.map((item) => ({ ...item, values: item.values.filter((_, index) => index !== row) })),
    });
  const addSeries = () => setSeries([...series, { name: `系列${series.length + 1}`, values: categories.map(() => 0) }]);
  const removeSeries = (column: number) => setSeries(series.filter((_, index) => index !== column));

  return (
    <>
      <div className="chart-grid">
        <table>
          <thead>
            <tr>
              <th>分类</th>
              {series.map((item, column) => (
                <th key={column}>
                  <span className="chart-series-head">
                    <input
                      className="chart-name"
                      value={item.name}
                      onChange={(event) =>
                        setSeries(series.map((entry, index) => (index === column ? { ...entry, name: event.target.value } : entry)))
                      }
                    />
                    <button type="button" className="insp-btn" title="删除系列" onClick={() => removeSeries(column)}>
                      ×
                    </button>
                  </span>
                </th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {categories.map((category, row) => (
              <tr key={row}>
                <td>
                  <input
                    className="chart-name"
                    value={category}
                    onChange={(event) =>
                      onChange({
                        ...table,
                        categories: categories.map((entry, index) => (index === row ? event.target.value : entry)),
                      })
                    }
                  />
                </td>
                {series.map((item, column) => (
                  <td key={column}>
                    <NumberInput
                      value={valueAt(item.values, row)}
                      onChange={(value) =>
                        setSeries(
                          series.map((entry, index) =>
                            index === column ? { ...entry, values: withValueAt(entry.values, row, value) } : entry,
                          ),
                        )
                      }
                    />
                  </td>
                ))}
                <td>
                  <button type="button" className="insp-btn" title="删除行" onClick={() => removeRow(row)}>
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {categories.length === 0 ? <span className="dim">还没有分类，点「+ 行」添加一列数据。</span> : null}
      <div className="insp-row">
        <button type="button" className="insp-btn" onClick={addRow}>
          + 行
        </button>
        <button type="button" className="insp-btn" onClick={addSeries}>
          + 系列
        </button>
      </div>
    </>
  );
}

function ScatterEditor({
  table,
  onChange,
}: {
  table: Extract<ChartTable, { kind: "scatter" }>;
  onChange: (table: ChartTable) => void;
}) {
  const setSeries = (next: Extract<ChartTable, { kind: "scatter" }>["series"]) => onChange({ ...table, series: next });
  const addSeries = () => setSeries([...table.series, { name: `系列${table.series.length + 1}`, points: [{ x: 0, y: 0 }] }]);
  const removeSeries = (column: number) => setSeries(table.series.filter((_, index) => index !== column));

  return (
    <>
      {table.series.map((item, column) => (
        <div className="chart-series" key={column}>
          <div className="insp-row">
            <span className="dim">系列</span>
            <TextInput
              value={item.name}
              onChange={(name) => setSeries(table.series.map((entry, index) => (index === column ? { ...entry, name } : entry)))}
            />
            <button type="button" className="insp-btn" onClick={() => removeSeries(column)}>
              删除系列
            </button>
            <button
              type="button"
              className="insp-btn"
              onClick={() =>
                setSeries(
                  table.series.map((entry, index) =>
                    index === column ? { ...entry, points: [...entry.points, { x: 0, y: 0 }] } : entry,
                  ),
                )
              }
            >
              + 点
            </button>
          </div>
          <div className="chart-grid">
            <table>
              <thead>
                <tr>
                  <th>X</th>
                  <th>Y</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {item.points.map((point, row) => (
                  <tr key={row}>
                    <td>
                      <NumberInput
                        value={point.x}
                        onChange={(x) =>
                          setSeries(
                            table.series.map((entry, index) =>
                              index === column
                                ? { ...entry, points: entry.points.map((item2, row2) => (row2 === row ? { ...item2, x } : item2)) }
                                : entry,
                            ),
                          )
                        }
                      />
                    </td>
                    <td>
                      <NumberInput
                        value={point.y}
                        onChange={(y) =>
                          setSeries(
                            table.series.map((entry, index) =>
                              index === column
                                ? { ...entry, points: entry.points.map((item2, row2) => (row2 === row ? { ...item2, y } : item2)) }
                                : entry,
                            ),
                          )
                        }
                      />
                    </td>
                    <td>
                      <button
                        type="button"
                        className="insp-btn"
                        title="删除点"
                        onClick={() =>
                          setSeries(
                            table.series.map((entry, index) =>
                              index === column ? { ...entry, points: entry.points.filter((_, row2) => row2 !== row) } : entry,
                            ),
                          )
                        }
                      >
                        ×
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
      <div className="insp-row">
        <button type="button" className="insp-btn" onClick={addSeries}>
          + 系列
        </button>
      </div>
    </>
  );
}

function PairsEditor({
  table,
  onChange,
}: {
  table: Extract<ChartTable, { kind: "pairs" }>;
  onChange: (table: ChartTable) => void;
}) {
  const setRows = (rows: Extract<ChartTable, { kind: "pairs" }>["rows"]) => onChange({ ...table, rows });

  return (
    <>
      <div className="chart-grid">
        <table>
          <thead>
            <tr>
              <th>名称</th>
              <th>数值</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, index) => (
              <tr key={index}>
                <td>
                  <TextInput
                    value={row.name}
                    onChange={(name) => setRows(table.rows.map((entry, i) => (i === index ? { ...entry, name } : entry)))}
                  />
                </td>
                <td>
                  <NumberInput
                    value={row.value}
                    onChange={(value) => setRows(table.rows.map((entry, i) => (i === index ? { ...entry, value } : entry)))}
                  />
                </td>
                <td>
                  <button
                    type="button"
                    className="insp-btn"
                    title="删除行"
                    onClick={() => setRows(table.rows.filter((_, i) => i !== index))}
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="insp-row">
        <button
          type="button"
          className="insp-btn"
          onClick={() => setRows([...table.rows, { name: `项目${table.rows.length + 1}`, value: 0 }])}
        >
          + 行
        </button>
      </div>
    </>
  );
}

function RadarEditor({
  table,
  onChange,
}: {
  table: Extract<ChartTable, { kind: "radar" }>;
  onChange: (table: ChartTable) => void;
}) {
  const { indicators, series } = table;
  const setSeries = (next: typeof series) => onChange({ ...table, series: next });

  const addIndicator = () =>
    onChange({ ...table, indicators: [...indicators, { name: `维度${indicators.length + 1}`, max: 100 }] });
  const removeIndicator = (row: number) =>
    onChange({
      ...table,
      indicators: indicators.filter((_, index) => index !== row),
      series: series.map((item) => ({ ...item, values: item.values.filter((_, index) => index !== row) })),
    });
  const addSeries = () => setSeries([...series, { name: `系列${series.length + 1}`, values: indicators.map(() => 0) }]);
  const removeSeries = (column: number) => setSeries(series.filter((_, index) => index !== column));

  return (
    <>
      <div className="chart-grid">
        <table>
          <thead>
            <tr>
              <th>维度</th>
              <th>最大值</th>
              {series.map((item, column) => (
                <th key={column}>
                  <span className="chart-series-head">
                    <input
                      className="chart-name"
                      value={item.name}
                      onChange={(event) =>
                        setSeries(series.map((entry, index) => (index === column ? { ...entry, name: event.target.value } : entry)))
                      }
                    />
                    <button type="button" className="insp-btn" title="删除系列" onClick={() => removeSeries(column)}>
                      ×
                    </button>
                  </span>
                </th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {indicators.map((indicator, row) => (
              <tr key={row}>
                <td>
                  <TextInput
                    value={indicator.name}
                    onChange={(name) =>
                      onChange({
                        ...table,
                        indicators: indicators.map((entry, index) => (index === row ? { ...entry, name } : entry)),
                      })
                    }
                  />
                </td>
                <td>
                  <NumberInput
                    value={indicator.max}
                    min={0}
                    onChange={(max) =>
                      onChange({
                        ...table,
                        indicators: indicators.map((entry, index) => (index === row ? { ...entry, max } : entry)),
                      })
                    }
                  />
                </td>
                {series.map((item, column) => (
                  <td key={column}>
                    <NumberInput
                      value={valueAt(item.values, row)}
                      onChange={(value) =>
                        setSeries(
                          series.map((entry, index) =>
                            index === column ? { ...entry, values: withValueAt(entry.values, row, value) } : entry,
                          ),
                        )
                      }
                    />
                  </td>
                ))}
                <td>
                  <button type="button" className="insp-btn" title="删除维度" onClick={() => removeIndicator(row)}>
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="insp-row">
        <button type="button" className="insp-btn" onClick={addIndicator}>
          + 维度
        </button>
        <button type="button" className="insp-btn" onClick={addSeries}>
          + 系列
        </button>
      </div>
    </>
  );
}

function SingleEditor({
  table,
  onChange,
}: {
  table: Extract<ChartTable, { kind: "single" }>;
  onChange: (table: ChartTable) => void;
}) {
  return (
    <div className="insp-row">
      <label className="insp-field">
        <span>名称</span>
        <TextInput value={table.name} onChange={(name) => onChange({ ...table, name })} />
      </label>
      <label className="insp-field">
        <span>数值</span>
        <NumberInput value={table.value} onChange={(value) => onChange({ ...table, value })} />
      </label>
    </div>
  );
}

/* --------------------------------- panel --------------------------------- */

export function ChartInspector({ layer, onChange }: Props) {
  const option = layer.option ?? EMPTY_OPTION;
  const kinds = chartKinds(option);
  const primary = kinds[0] ?? null;
  const capabilities = primary ? chartCapabilities(primary) : null;
  const table = primary ? readChartTable(option) : null;

  const [jsonText, setJsonText] = useState(() => JSON.stringify(option, null, 2));
  const [jsonError, setJsonError] = useState<string | null>(null);
  const lastOption = useRef<Record<string, unknown>>(option);
  const dirty = useRef(false);

  useEffect(() => {
    if (lastOption.current === option) return;
    lastOption.current = option;
    // While the raw JSON box is being edited, leave it alone: the user may be mid-keystroke.
    if (dirty.current) return;
    setJsonText(JSON.stringify(option, null, 2));
    setJsonError(null);
  }, [option]);

  const apply = (nextOption: Record<string, unknown>) => {
    if (nextOption === option) return;
    onChange({ ...layer, option: nextOption });
  };

  const updateTable = (next: ChartTable) => apply(writeChartTable(option, next));

  const applyJson = () => {
    const result = parseOptionJson(jsonText);
    if (!result.ok) {
      setJsonError(result.error);
      return;
    }
    setJsonError(null);
    dirty.current = false;
    apply(result.option);
  };

  const resetJson = () => {
    dirty.current = false;
    setJsonError(null);
    setJsonText(JSON.stringify(option, null, 2));
  };

  const title = readTitle(option);
  const legend = readLegend(option);
  const axis = readAxis(option);
  const labels = readDataLabels(option);
  const colors = readSeriesColors(option);
  const seriesNames = readSeriesNames(option);

  const positionSource = capabilities?.pieLike
    ? ["outside", "inside", "center"]
    : capabilities?.funnelLike
      ? ["inside", "left", "right"]
      : ["top", "inside", "bottom", "left", "right"];
  const positions = positionSource.includes(labels.position) ? positionSource : [labels.position, ...positionSource];

  return (
    <div className="insp-chart">
      <div className="insp-row insp-chart-row">
        <span className="insp-chart-label">类型</span>
        {kinds.length > 0 ? (
          kinds.map((kind) => (
            <span key={kind} className="insp-chip" title={CHART_KIND_LABEL[kind]}>
              {kind}
            </span>
          ))
        ) : (
          <span className="dim">未识别的图表类型：用下方 JSON 编辑</span>
        )}
      </div>

      {primary && table ? (
        <>
          <div className="insp-chart-section">
            <div className="insp-row insp-chart-row">
              <span className="insp-chart-label">数据</span>
              {table.kind === "single" ? null : <span className="dim">可直接改数值、增删行列</span>}
            </div>
            {table.kind === "cartesian" ? <CartesianEditor table={table} onChange={updateTable} /> : null}
            {table.kind === "scatter" ? <ScatterEditor table={table} onChange={updateTable} /> : null}
            {table.kind === "pairs" ? <PairsEditor table={table} onChange={updateTable} /> : null}
            {table.kind === "radar" ? <RadarEditor table={table} onChange={updateTable} /> : null}
            {table.kind === "single" ? <SingleEditor table={table} onChange={updateTable} /> : null}
          </div>

          <div className="insp-chart-section">
            <div className="insp-row insp-chart-row">
              <span className="insp-chart-label">标题</span>
              <label className="insp-field">
                <span>显示</span>
                <input
                  type="checkbox"
                  checked={title.show}
                  onChange={(event) => apply(setTitle(option, { show: event.target.checked }))}
                />
              </label>
              <label className="insp-field">
                <span>文本</span>
                <TextInput value={title.text} onChange={(text) => apply(setTitle(option, { show: title.show, text }))} />
              </label>
              <label className="insp-field">
                <span>字号</span>
                <NumberInput
                  value={title.fontSize}
                  min={8}
                  max={120}
                  onChange={(fontSize) => apply(setTitle(option, { show: title.show, fontSize: Math.round(fontSize) }))}
                />
              </label>
            </div>
          </div>

          <div className="insp-chart-section">
            <div className="insp-row insp-chart-row">
              <span className="insp-chart-label">图例</span>
              <label className="insp-field">
                <span>显示</span>
                <input
                  type="checkbox"
                  checked={legend.show}
                  onChange={(event) => apply(setLegend(option, { show: event.target.checked }))}
                />
              </label>
              <label className="insp-field">
                <span>位置</span>
                <select
                  className="insp-select"
                  value={legend.position}
                  onChange={(event) =>
                    apply(setLegend(option, { show: legend.show, position: event.target.value as LegendPosition }))
                  }
                >
                  <option value="top">上</option>
                  <option value="bottom">下</option>
                  <option value="left">左</option>
                  <option value="right">右</option>
                </select>
              </label>
              <label className="insp-field">
                <span>字号</span>
                <NumberInput
                  value={legend.fontSize}
                  min={8}
                  max={72}
                  onChange={(fontSize) => apply(setLegend(option, { show: legend.show, fontSize: Math.round(fontSize) }))}
                />
              </label>
            </div>
          </div>

          {capabilities?.cartesian ? (
            <div className="insp-chart-section">
              <div className="insp-row insp-chart-row">
                <span className="insp-chart-label">坐标轴</span>
                <label className="insp-field">
                  <span>标签字号</span>
                  <NumberInput
                    value={axis.xLabelFontSize}
                    min={8}
                    max={72}
                    onChange={(fontSize) =>
                      apply(setAxis(option, { xLabelFontSize: Math.round(fontSize), yLabelFontSize: Math.round(fontSize) }))
                    }
                  />
                </label>
                <label className="insp-field">
                  <span>Y 最小</span>
                  <OptionalNumberInput value={axis.yMin} onChange={(yMin) => apply(setAxis(option, { yMin }))} />
                </label>
                <label className="insp-field">
                  <span>Y 最大</span>
                  <OptionalNumberInput value={axis.yMax} onChange={(yMax) => apply(setAxis(option, { yMax }))} />
                </label>
                <label className="insp-field">
                  <span>X 轴名</span>
                  <TextInput value={axis.xName} onChange={(xName) => apply(setAxis(option, { xName }))} />
                </label>
                <label className="insp-field">
                  <span>Y 轴名</span>
                  <TextInput value={axis.yName} onChange={(yName) => apply(setAxis(option, { yName }))} />
                </label>
                <label className="insp-field">
                  <span>Y 轴</span>
                  <input
                    type="checkbox"
                    checked={axis.yPercent}
                    onChange={(event) => apply(setAxis(option, { yPercent: event.target.checked }))}
                  />
                  <span>百分比</span>
                </label>
              </div>
            </div>
          ) : null}

          <div className="insp-chart-section">
            <div className="insp-row insp-chart-row">
              <span className="insp-chart-label">数据标签</span>
              <label className="insp-field">
                <span>显示</span>
                <input
                  type="checkbox"
                  checked={labels.show}
                  onChange={(event) => apply(setDataLabels(option, { show: event.target.checked }))}
                />
              </label>
              <label className="insp-field">
                <span>位置</span>
                <select
                  className="insp-select"
                  value={labels.position}
                  onChange={(event) => apply(setDataLabels(option, { show: labels.show, position: event.target.value }))}
                >
                  {positions.map((position) => (
                    <option key={position} value={position}>
                      {positionLabel(position)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="insp-field">
                <span>字号</span>
                <NumberInput
                  value={labels.fontSize}
                  min={8}
                  max={72}
                  onChange={(fontSize) => apply(setDataLabels(option, { show: labels.show, fontSize: Math.round(fontSize) }))}
                />
              </label>
            </div>
          </div>

          <div className="insp-chart-section">
            <div className="insp-row insp-chart-row">
              <span className="insp-chart-label">配色</span>
              {colors.length === 0 ? (
                <span className="dim">没有系列</span>
              ) : (
                colors.map((color, index) => (
                  <label key={index} className="insp-field">
                    <span className="dim">{seriesNames[index] ?? `系列${index + 1}`}</span>
                    <input
                      className="insp-color"
                      type="color"
                      value={color}
                      onChange={(event) => apply(setSeriesColor(option, index, event.target.value))}
                    />
                  </label>
                ))
              )}
            </div>
          </div>

          {capabilities?.pieLike ? <PieFields option={option} apply={apply} /> : null}
          {capabilities?.radarLike && table.kind === "radar" ? (
            <div className="insp-chart-section">
              <div className="insp-row insp-chart-row">
                <span className="insp-chart-label">雷达</span>
                <span className="dim">各维度最大值</span>
                {table.indicators.map((indicator, index) => (
                  <label key={index} className="insp-field">
                    <span className="dim">{indicator.name}</span>
                    <NumberInput
                      value={indicator.max}
                      min={0}
                      onChange={(max) =>
                        updateTable({
                          ...table,
                          indicators: table.indicators.map((entry, i) => (i === index ? { ...entry, max } : entry)),
                        })
                      }
                    />
                  </label>
                ))}
              </div>
            </div>
          ) : null}
          {capabilities?.gaugeLike ? <GaugeFields option={option} apply={apply} /> : null}
          {capabilities?.funnelLike ? <FunnelFields option={option} apply={apply} /> : null}
        </>
      ) : null}

      <div className="insp-chart-section">
        <div className="insp-row insp-chart-row">
          <span className="insp-chart-label">高级 JSON</span>
          <span className="dim">ECharts option</span>
          <button type="button" className="insp-btn" onClick={applyJson}>
            应用
          </button>
          <button type="button" className="insp-btn" onClick={resetJson}>
            还原
          </button>
        </div>
        <textarea
          className="chart-json"
          spellCheck={false}
          value={jsonText}
          onChange={(event) => {
            dirty.current = true;
            setJsonText(event.target.value);
          }}
        />
        {jsonError ? <div className="chart-error">{jsonError}</div> : null}
      </div>
    </div>
  );
}

/** Pie-only controls: inner radius (0 = 实心) and starting angle. */
function PieFields({
  option,
  apply,
}: {
  option: Record<string, unknown>;
  apply: (option: Record<string, unknown>) => void;
}) {
  const pie = readPieStyle(option);
  return (
    <div className="insp-chart-section">
      <div className="insp-row insp-chart-row">
        <span className="insp-chart-label">饼图</span>
        <label className="insp-field">
          <span>内径</span>
          <NumberInput
            value={pie.innerRadius}
            min={0}
            max={95}
            onChange={(innerRadius) => apply(setPieStyle(option, { innerRadius: Math.round(innerRadius) }))}
          />
          <span className="dim">%</span>
        </label>
        <label className="insp-field">
          <span>起始角</span>
          <NumberInput
            value={pie.startAngle}
            min={-360}
            max={360}
            onChange={(startAngle) => apply(setPieStyle(option, { startAngle }))}
          />
        </label>
      </div>
    </div>
  );
}

/** Gauge-only controls: the value range. */
function GaugeFields({
  option,
  apply,
}: {
  option: Record<string, unknown>;
  apply: (option: Record<string, unknown>) => void;
}) {
  const range = readGaugeRange(option);
  return (
    <div className="insp-chart-section">
      <div className="insp-row insp-chart-row">
        <span className="insp-chart-label">仪表盘</span>
        <label className="insp-field">
          <span>最小值</span>
          <NumberInput value={range.min} onChange={(min) => apply(setGaugeRange(option, { min }))} />
        </label>
        <label className="insp-field">
          <span>最大值</span>
          <NumberInput value={range.max} onChange={(max) => apply(setGaugeRange(option, { max }))} />
        </label>
      </div>
    </div>
  );
}

/** Funnel-only controls: sort order and slice gap. */
function FunnelFields({
  option,
  apply,
}: {
  option: Record<string, unknown>;
  apply: (option: Record<string, unknown>) => void;
}) {
  const funnel = readFunnelStyle(option);
  return (
    <div className="insp-chart-section">
      <div className="insp-row insp-chart-row">
        <span className="insp-chart-label">漏斗</span>
        <label className="insp-field">
          <span>排序</span>
          <select
            className="insp-select"
            value={funnel.sort}
            onChange={(event) =>
              apply(setFunnelStyle(option, { sort: event.target.value === "ascending" ? "ascending" : "descending" }))
            }
          >
            <option value="descending">从大到小</option>
            <option value="ascending">从小到大</option>
          </select>
        </label>
        <label className="insp-field">
          <span>间距</span>
          <NumberInput value={funnel.gap} min={0} max={40} onChange={(gap) => apply(setFunnelStyle(option, { gap }))} />
        </label>
      </div>
    </div>
  );
}

export default ChartInspector;
