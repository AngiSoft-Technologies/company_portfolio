import { useMemo, useState, type ReactNode } from 'react';
import {
  ResponsiveContainer, AreaChart, Area, LineChart, Line, BarChart, Bar, ComposedChart, PieChart, Pie,
  RadialBarChart, RadialBar, RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
  ScatterChart, Scatter, ZAxis, Treemap, Sankey, FunnelChart, Funnel, LabelList, XAxis, YAxis,
  CartesianGrid, Tooltip, Legend, ReferenceLine, Rectangle, Layer,
} from 'recharts';

/**
 * AngiSoft admin chart kit (Recharts 3, themed).
 *
 * Rules baked in (dataviz method):
 * - Categorical colour is assigned by entity in fixed slot order (`--cat-1..8`),
 *   never cycled; beyond 8 series the caller folds into "Other".
 * - One y-axis only. Different units → separate charts.
 * - Text uses text tokens; the series colour lives on the mark.
 * - Every chart has a hover layer (shared tooltip) and ≥2 series get a legend.
 */

export const CAT = ['var(--cat-1)', 'var(--cat-2)', 'var(--cat-3)', 'var(--cat-4)', 'var(--cat-5)', 'var(--cat-6)', 'var(--cat-7)', 'var(--cat-8)'];
export const OTHER = 'var(--cat-other)';
export const STATUS_COLORS = {
  good: 'var(--success-fg)',
  warning: 'var(--warning-fg)',
  critical: 'var(--danger-fg)',
  info: 'var(--info-fg)',
  neutral: 'var(--cat-other)',
} as const;

export type Fmt = (n: number) => string;

export const fmtNumber: Fmt = (n) => (Number.isFinite(n) ? n.toLocaleString('en-KE', { maximumFractionDigits: 1 }) : '—');
export const fmtCompact: Fmt = (n) =>
  Number.isFinite(n) ? new Intl.NumberFormat('en-KE', { notation: 'compact', maximumFractionDigits: 1 }).format(n) : '—';
export const fmtKsh: Fmt = (n) => (Number.isFinite(n) ? `KSh ${n.toLocaleString('en-KE', { maximumFractionDigits: 0 })}` : '—');
export const fmtKshCompact: Fmt = (n) =>
  Number.isFinite(n)
    ? `KSh ${new Intl.NumberFormat('en-KE', { notation: 'compact', maximumFractionDigits: Math.abs(n) >= 1_000_000 ? 2 : 1 }).format(n)}`
    : '—';
export const fmtPct: Fmt = (n) => (Number.isFinite(n) ? `${Math.round(n * 10) / 10}%` : '—');

/** Stable colour per entity name: slot order follows first appearance in `order`. */
export function colorMap(order: string[]): (name: string) => string {
  const map = new Map<string, string>();
  order.forEach((n, i) => map.set(n, n === 'Other' ? OTHER : CAT[i] ?? OTHER));
  return (name) => map.get(name) ?? OTHER;
}

/** Fold a ranked list beyond `max` categories into "Other". */
export function foldOther<T extends { label: string; value: number }>(items: T[], max = 7): { label: string; value: number }[] {
  const sorted = [...items].sort((a, b) => b.value - a.value);
  if (sorted.length <= max + 1) return sorted;
  const head = sorted.slice(0, max);
  const rest = sorted.slice(max).reduce((s, i) => s + i.value, 0);
  return [...head, { label: 'Other', value: rest }];
}

// ─── shared pieces ───────────────────────────────────────────────────────

const axisTick = { fill: 'var(--text-muted)', fontSize: 11 };
const grid = <CartesianGrid stroke="var(--viz-grid)" strokeDasharray="0" vertical={false} />;

interface TipItem {
  name?: string | number;
  value?: number | string | (number | string)[];
  color?: string;
  stroke?: string;
  fill?: string;
  dataKey?: unknown;
  payload?: Record<string, unknown>;
}

function ChartTooltip({
  active, payload, label, format, labelFormat,
}: {
  active?: boolean;
  payload?: TipItem[];
  label?: string | number;
  format: Fmt;
  labelFormat?: (l: string) => string;
}) {
  if (!active || !payload?.length) return null;
  const title = label !== undefined && label !== '' ? (labelFormat ? labelFormat(String(label)) : String(label)) : String(payload[0]?.name ?? '');
  return (
    <div className="min-w-36 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2 text-xs shadow-xl">
      {title ? <div className="mb-1.5 font-medium text-[var(--text-primary)]">{title}</div> : null}
      <ul className="space-y-1">
        {payload.map((p, i) => (
          <li key={i} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
              <span className="size-2 rounded-full" style={{ background: p.color || p.stroke || p.fill || (p.payload?.fill as string) }} />
              {String(p.name ?? p.dataKey ?? '')}
            </span>
            <span className="font-semibold tabular-nums text-[var(--text-primary)]">
              {Array.isArray(p.value) ? p.value.map((v) => format(Number(v))).join(' – ') : format(Number(p.value))}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const tooltipProps = (format: Fmt, labelFormat?: (l: string) => string) => ({
  content: (props: object) => <ChartTooltip {...(props as Record<string, never>)} format={format} labelFormat={labelFormat} />,
  cursor: { stroke: 'var(--text-muted)', strokeDasharray: '3 3', fill: 'var(--viz-series-soft)' },
  wrapperStyle: { outline: 'none', zIndex: 20 },
});

const legendProps = {
  iconType: 'circle' as const,
  iconSize: 8,
  wrapperStyle: { fontSize: 12, paddingTop: 8 },
};

export function ChartEmpty({ height = 220, children }: { height?: number; children?: ReactNode }) {
  return (
    <div
      className="flex items-center justify-center rounded-lg border border-dashed border-[var(--border)] text-center text-sm text-[var(--text-muted)]"
      style={{ height }}
    >
      {children ?? 'No data for this period'}
    </div>
  );
}

// ─── cartesian ───────────────────────────────────────────────────────────

/** True when every plotted value is 0/empty — draw an empty state, not flat lines. */
function noActivity(data: object[], keys: string[]): boolean {
  return !data.some((d) => keys.some((k) => {
    const v = Number((d as Record<string, unknown>)[k]);
    return Number.isFinite(v) && v !== 0;
  }));
}
const NO_ACTIVITY = 'No activity in this period';

export interface SeriesSpec {
  key: string;
  name: string;
  color?: string;
  /** Previous-period / benchmark series: dashed, muted. */
  dashed?: boolean;
  type?: 'area' | 'line' | 'bar';
  stack?: string;
}

export function TrendChart({
  data, xKey, series, height = 260, format = fmtNumber, xFormat, target, targetLabel, stacked = false, curve = 'monotone',
}: {
  data: object[];
  xKey: string;
  series: SeriesSpec[];
  height?: number;
  format?: Fmt;
  xFormat?: (v: string) => string;
  target?: number;
  targetLabel?: string;
  stacked?: boolean;
  curve?: 'monotone' | 'linear' | 'step';
}) {
  if (!data.length || noActivity(data, series.map((s) => s.key))) return <ChartEmpty height={height}>{NO_ACTIVITY}</ChartEmpty>;
  const ids = series.map((s) => `g-${s.key}`.replace(/[^a-z0-9-]/gi, ''));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <defs>
          {series.map((s, i) => (
            <linearGradient key={s.key} id={ids[i]} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color ?? CAT[i]} stopOpacity={s.dashed ? 0 : 0.28} />
              <stop offset="100%" stopColor={s.color ?? CAT[i]} stopOpacity={0} />
            </linearGradient>
          ))}
        </defs>
        {grid}
        <XAxis dataKey={xKey} tick={axisTick} tickLine={false} axisLine={false} tickFormatter={xFormat} minTickGap={24} />
        <YAxis tick={axisTick} tickLine={false} axisLine={false} tickFormatter={fmtCompact} width={48} />
        <Tooltip {...tooltipProps(format, xFormat)} />
        {series.length > 1 ? <Legend {...legendProps} /> : null}
        {target ? (
          <ReferenceLine y={target} stroke="var(--warning-fg)" strokeDasharray="6 4" label={{ value: targetLabel ?? 'Target', position: 'insideTopRight', fill: 'var(--text-secondary)', fontSize: 11 }} />
        ) : null}
        {series.map((s, i) => (
          <Area
            key={s.key}
            type={curve}
            dataKey={s.key}
            name={s.name}
            stackId={stacked ? 'a' : undefined}
            stroke={s.color ?? CAT[i]}
            strokeWidth={2}
            strokeDasharray={s.dashed ? '5 4' : undefined}
            fill={`url(#${ids[i]})`}
            dot={false}
            activeDot={{ r: 5, strokeWidth: 2, stroke: 'var(--surface)' }}
            isAnimationActive={false}
          />
        ))}
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function LineTrend({
  data, xKey, series, height = 240, format = fmtNumber, xFormat,
}: { data: object[]; xKey: string; series: SeriesSpec[]; height?: number; format?: Fmt; xFormat?: (v: string) => string }) {
  if (!data.length || noActivity(data, series.map((x) => x.key))) return <ChartEmpty height={height}>{NO_ACTIVITY}</ChartEmpty>;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        {grid}
        <XAxis dataKey={xKey} tick={axisTick} tickLine={false} axisLine={false} tickFormatter={xFormat} minTickGap={24} />
        <YAxis tick={axisTick} tickLine={false} axisLine={false} tickFormatter={fmtCompact} width={48} />
        <Tooltip {...tooltipProps(format, xFormat)} />
        {series.length > 1 ? <Legend {...legendProps} /> : null}
        {series.map((s, i) => (
          <Line
            key={s.key}
            type="monotone"
            dataKey={s.key}
            name={s.name}
            stroke={s.color ?? CAT[i]}
            strokeWidth={2}
            strokeDasharray={s.dashed ? '5 4' : undefined}
            dot={{ r: 3, strokeWidth: 0, fill: s.color ?? CAT[i] }}
            activeDot={{ r: 5, strokeWidth: 2, stroke: 'var(--surface)' }}
            isAnimationActive={false}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

/** Bars + lines on one axis (same unit), e.g. revenue & expenses bars with profit line. */
export function ComboChart({
  data, xKey, series, height = 280, format = fmtNumber, xFormat,
}: { data: object[]; xKey: string; series: SeriesSpec[]; height?: number; format?: Fmt; xFormat?: (v: string) => string }) {
  if (!data.length || noActivity(data, series.map((x) => x.key))) return <ChartEmpty height={height}>{NO_ACTIVITY}</ChartEmpty>;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barGap={2}>
        {grid}
        <XAxis dataKey={xKey} tick={axisTick} tickLine={false} axisLine={false} tickFormatter={xFormat} minTickGap={16} />
        <YAxis tick={axisTick} tickLine={false} axisLine={false} tickFormatter={fmtCompact} width={48} />
        <Tooltip {...tooltipProps(format, xFormat)} />
        <Legend {...legendProps} />
        <ReferenceLine y={0} stroke="var(--border)" />
        {series.map((s, i) =>
          s.type === 'line' ? (
            <Line isAnimationActive={false} key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color ?? CAT[i]} strokeWidth={2.5} dot={false} strokeDasharray={s.dashed ? '5 4' : undefined} />
          ) : (
            <Bar isAnimationActive={false} key={s.key} dataKey={s.key} name={s.name} fill={s.color ?? CAT[i]} radius={[4, 4, 0, 0]} maxBarSize={28} stackId={s.stack} />
          ),
        )}
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export function BarsChart({
  data, xKey, series, height = 260, format = fmtNumber, xFormat, layout = 'vertical-bars', stacked = false, colorByItem,
}: {
  data: object[];
  xKey: string;
  series: SeriesSpec[];
  height?: number;
  format?: Fmt;
  xFormat?: (v: string) => string;
  /** 'vertical-bars' = columns; 'horizontal' = ranked bars with category axis on the left. */
  layout?: 'vertical-bars' | 'horizontal';
  stacked?: boolean;
  /** Colour each bar by its own `fill` field (single-series categorical bars). */
  colorByItem?: boolean;
}) {
  if (!data.length || noActivity(data, series.map((x) => x.key))) return <ChartEmpty height={height}>{NO_ACTIVITY}</ChartEmpty>;
  const horizontal = layout === 'horizontal';
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} layout={horizontal ? 'vertical' : 'horizontal'} margin={{ top: 8, right: 16, bottom: 0, left: horizontal ? 8 : 0 }} barGap={2}>
        <CartesianGrid stroke="var(--viz-grid)" horizontal={!horizontal} vertical={horizontal} />
        {horizontal ? (
          <>
            <XAxis type="number" tick={axisTick} tickLine={false} axisLine={false} tickFormatter={fmtCompact} />
            <YAxis type="category" dataKey={xKey} tick={axisTick} tickLine={false} axisLine={false} width={120} tickFormatter={xFormat} />
          </>
        ) : (
          <>
            <XAxis dataKey={xKey} tick={axisTick} tickLine={false} axisLine={false} tickFormatter={xFormat} minTickGap={12} />
            <YAxis tick={axisTick} tickLine={false} axisLine={false} tickFormatter={fmtCompact} width={48} />
          </>
        )}
        <Tooltip {...tooltipProps(format, xFormat)} />
        {series.length > 1 ? <Legend {...legendProps} /> : null}
        {series.map((s, i) => (
          <Bar
            key={s.key}
            dataKey={s.key}
            name={s.name}
            fill={s.color ?? CAT[i]}
            stackId={stacked ? 'a' : undefined}
            radius={horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]}
            maxBarSize={horizontal ? 22 : 36}
            isAnimationActive={false}
            shape={colorByItem ? (p: object) => <Rectangle {...(p as Record<string, never>)} fill={String((p as { payload?: { fill?: string } }).payload?.fill ?? CAT[0])} /> : undefined}
          />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Diverging columns: positive (inflow) above, negative (outflow) below, net line. */
export function DivergingBars({
  data, xKey, posKey, negKey, netKey, posName, negName, netName = 'Net', height = 260, format = fmtKsh, xFormat,
}: {
  data: object[];
  xKey: string;
  posKey: string;
  negKey: string;
  netKey?: string;
  posName: string;
  negName: string;
  netName?: string;
  height?: number;
  format?: Fmt;
  xFormat?: (v: string) => string;
}) {
  const rows = useMemo(() => (data as Record<string, unknown>[]).map((d) => ({ ...d, [negKey]: -Math.abs(Number(d[negKey] ?? 0)) })), [data, negKey]);
  if (!data.length || noActivity(data, [posKey, negKey])) return <ChartEmpty height={height}>{NO_ACTIVITY}</ChartEmpty>;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={rows} stackOffset="sign" margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        {grid}
        <XAxis dataKey={xKey} tick={axisTick} tickLine={false} axisLine={false} tickFormatter={xFormat} minTickGap={16} />
        <YAxis tick={axisTick} tickLine={false} axisLine={false} tickFormatter={fmtCompact} width={52} />
        <Tooltip {...tooltipProps((n) => format(Math.abs(n)), xFormat)} />
        <Legend {...legendProps} />
        <ReferenceLine y={0} stroke="var(--text-muted)" />
        <Bar isAnimationActive={false} dataKey={posKey} name={posName} stackId="s" fill="var(--cat-3)" radius={[4, 4, 0, 0]} maxBarSize={26} />
        <Bar isAnimationActive={false} dataKey={negKey} name={negName} stackId="s" fill="var(--cat-2)" radius={[0, 0, 4, 4]} maxBarSize={26} />
        {netKey ? <Line isAnimationActive={false} type="monotone" dataKey={netKey} name={netName} stroke="var(--cat-1)" strokeWidth={2.5} dot={false} /> : null}
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export function Sparkline({ data, color = 'var(--viz-series)', height = 40, area = true }: { data: number[]; color?: string; height?: number; area?: boolean }) {
  const rows = data.map((v, i) => ({ i, v }));
  if (!rows.length) return <div style={{ height }} />;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={rows} margin={{ top: 2, right: 2, bottom: 2, left: 2 }}>
        <defs>
          <linearGradient id="spark-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.25} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <Area type="monotone" dataKey="v" stroke={color} strokeWidth={1.75} fill={area ? 'url(#spark-fill)' : 'none'} dot={false} isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

// ─── part-to-whole ───────────────────────────────────────────────────────

export interface Slice { label: string; value: number; color?: string }

export function DonutChart({
  data, height = 240, format = fmtNumber, centerLabel, centerValue, showLegend = true,
}: { data: Slice[]; height?: number; format?: Fmt; centerLabel?: string; centerValue?: string; showLegend?: boolean }) {
  const [active, setActive] = useState<number | null>(null);
  const rows = useMemo(() => {
    const folded = foldOther(data.filter((d) => d.value > 0));
    const color = colorMap(folded.map((d) => d.label));
    return folded.map((d) => ({ name: d.label, value: d.value, fill: data.find((x) => x.label === d.label)?.color ?? color(d.label) }));
  }, [data]);
  const total = rows.reduce((s, r) => s + r.value, 0);
  if (!total) return <ChartEmpty height={height} />;
  const shown = active !== null ? rows[active] : null;
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <div className="relative w-full sm:w-1/2" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={rows}
              dataKey="value"
              nameKey="name"
              innerRadius="62%"
              outerRadius="92%"
              paddingAngle={rows.length > 1 ? 2 : 0}
              stroke="var(--surface)"
              strokeWidth={2}
              onMouseEnter={(_, i) => setActive(i)}
              onMouseLeave={() => setActive(null)}
              isAnimationActive={false}
            />
            <Tooltip {...tooltipProps(format)} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-xl font-semibold tabular-nums">{shown ? format(shown.value) : centerValue ?? format(total)}</span>
          <span className="max-w-[60%] truncate text-xs text-[var(--text-muted)]">{shown ? shown.name : centerLabel ?? 'Total'}</span>
        </div>
      </div>
      {showLegend ? (
        <ul className="w-full space-y-1.5 sm:w-1/2">
          {rows.map((r, i) => (
            <li
              key={r.name}
              className={`flex items-center gap-2 rounded-md px-2 py-1 text-sm transition-colors ${active === i ? 'bg-[var(--surface-hover)]' : ''}`}
              onMouseEnter={() => setActive(i)}
              onMouseLeave={() => setActive(null)}
            >
              <span className="size-2.5 shrink-0 rounded-sm" style={{ background: r.fill }} />
              <span className="min-w-0 flex-1 truncate text-[var(--text-secondary)]">{r.name}</span>
              <span className="tabular-nums font-medium">{format(r.value)}</span>
              <span className="w-10 text-right text-xs tabular-nums text-[var(--text-muted)]">{Math.round((r.value / total) * 100)}%</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** Pie (full) variant for small mixes. */
export function PieMix({ data, height = 220, format = fmtNumber }: { data: Slice[]; height?: number; format?: Fmt }) {
  const rows = useMemo(() => {
    const folded = foldOther(data.filter((d) => d.value > 0), 5);
    const color = colorMap(folded.map((d) => d.label));
    return folded.map((d) => ({ name: d.label, value: d.value, fill: color(d.label) }));
  }, [data]);
  if (!rows.length) return <ChartEmpty height={height} />;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <PieChart>
        <Pie isAnimationActive={false} data={rows} dataKey="value" nameKey="name" outerRadius="80%" stroke="var(--surface)" strokeWidth={2} labelLine={false}
          label={({ percent }: { percent?: number }) => ((percent ?? 0) > 0.06 ? `${Math.round((percent ?? 0) * 100)}%` : '')} />
        <Tooltip {...tooltipProps(format)} />
        <Legend {...legendProps} />
      </PieChart>
    </ResponsiveContainer>
  );
}

/** Single segmented bar (part-to-whole in one line): status mix, aging buckets. */
export function SegmentedBar({ data, format = fmtNumber, colors }: { data: Slice[]; format?: Fmt; colors?: string[] }) {
  const rows = data.filter((d) => d.value > 0);
  const total = rows.reduce((s, r) => s + r.value, 0);
  if (!total) return <ChartEmpty height={72}>Nothing to show</ChartEmpty>;
  return (
    <div>
      <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full">
        {rows.map((r, i) => (
          <div key={r.label} title={`${r.label}: ${format(r.value)}`} className="h-full transition-[width] duration-500 first:rounded-l-full last:rounded-r-full"
            style={{ width: `${(r.value / total) * 100}%`, background: r.color ?? colors?.[i] ?? CAT[i] }} />
        ))}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
        {rows.map((r, i) => (
          <li key={r.label} className="flex items-center gap-1.5">
            <span className="size-2 rounded-full" style={{ background: r.color ?? colors?.[i] ?? CAT[i] }} />
            <span className="text-[var(--text-secondary)]">{r.label}</span>
            <span className="font-medium tabular-nums">{format(r.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function TreemapChart({ data, height = 260, format = fmtNumber }: { data: Slice[]; height?: number; format?: Fmt }) {
  const rows = useMemo(() => {
    const folded = foldOther(data.filter((d) => d.value > 0), 7);
    const color = colorMap(folded.map((d) => d.label));
    return folded.map((d) => ({ name: d.label, size: d.value, fill: color(d.label) }));
  }, [data]);
  if (!rows.length) return <ChartEmpty height={height} />;
  const total = rows.reduce((s, r) => s + r.size, 0);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <Treemap
        data={rows}
        dataKey="size"
        nameKey="name"
        stroke="var(--surface)"
        isAnimationActive={false}
        content={((p: { x: number; y: number; width: number; height: number; name?: string; size?: number; fill?: string; depth?: number }) => {
          if (p.depth === 0) return <g />;
          const show = p.width > 70 && p.height > 34;
          return (
            <g>
              <rect x={p.x} y={p.y} width={p.width} height={p.height} rx={4} fill={p.fill} stroke="var(--surface)" strokeWidth={2} />
              {show ? (
                <>
                  <text x={p.x + 8} y={p.y + 18} fill="#fff" fontSize={12} fontWeight={600} stroke="rgba(0,0,0,0.45)" strokeWidth={3} paintOrder="stroke">{String(p.name).slice(0, Math.floor(p.width / 7))}</text>
                  <text x={p.x + 8} y={p.y + 33} fill="#fff" fontSize={11} stroke="rgba(0,0,0,0.4)" strokeWidth={3} paintOrder="stroke">
                    {format(Number(p.size))} · {Math.round((Number(p.size) / total) * 100)}%
                  </text>
                </>
              ) : null}
            </g>
          );
        }) as never}
      >
        <Tooltip {...tooltipProps(format)} />
      </Treemap>
    </ResponsiveContainer>
  );
}

// ─── progress / gauges ───────────────────────────────────────────────────

export function Gauge({
  value, max, label, sublabel, color = 'var(--viz-series)', size = 168, format = fmtNumber,
}: { value: number; max: number; label: string; sublabel?: string; color?: string; size?: number; format?: Fmt }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  const data = [{ name: label, value: pct, fill: color }];
  return (
    <div className="flex flex-col items-center">
      <div className="relative" style={{ width: size, height: size * 0.62 }}>
        <ResponsiveContainer width="100%" height={size}>
          <RadialBarChart data={data} innerRadius="72%" outerRadius="100%" startAngle={180} endAngle={0} barSize={14}>
            <PolarAngleAxis type="number" domain={[0, 100]} tick={false} axisLine={false} />
            <RadialBar dataKey="value" background={{ fill: 'var(--viz-series-soft)' }} cornerRadius={8} isAnimationActive={false} />
          </RadialBarChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center">
          <span className="text-2xl font-semibold tabular-nums">{Math.round(pct)}%</span>
        </div>
      </div>
      <div className="mt-1 text-center">
        <div className="text-sm font-medium">{label}</div>
        <div className="text-xs text-[var(--text-muted)]">{sublabel ?? `${format(value)} of ${format(max)}`}</div>
      </div>
    </div>
  );
}

/** Concentric radial bars (multiple ratios at once). */
export function RadialBars({ data, height = 240 }: { data: { label: string; value: number }[]; height?: number }) {
  const rows = data.map((d, i) => ({ name: d.label, value: Math.max(0, Math.min(100, d.value)), fill: CAT[i] }));
  if (!rows.length) return <ChartEmpty height={height} />;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <RadialBarChart data={rows} innerRadius="25%" outerRadius="100%" startAngle={90} endAngle={-270} barSize={10}>
        <PolarAngleAxis type="number" domain={[0, 100]} tick={false} />
        <RadialBar dataKey="value" background={{ fill: 'var(--viz-series-soft)' }} cornerRadius={6} isAnimationActive={false} />
        <Legend {...legendProps} layout="vertical" align="right" verticalAlign="middle" />
        <Tooltip {...tooltipProps(fmtPct)} />
      </RadialBarChart>
    </ResponsiveContainer>
  );
}

export function ProgressRing({ value, size = 44, stroke = 5, color = 'var(--viz-series)', label }: { value: number; size?: number; stroke?: number; color?: string; label?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, value));
  return (
    <svg width={size} height={size} role="img" aria-label={label ?? `${Math.round(pct)}%`} className="shrink-0 -rotate-90">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--viz-series-soft)" strokeWidth={stroke} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
        strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} className="transition-[stroke-dashoffset] duration-700" />
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" transform={`rotate(90 ${size / 2} ${size / 2})`}
        className="fill-[var(--text-primary)] text-[11px] font-semibold">{Math.round(pct)}</text>
    </svg>
  );
}

// ─── multivariate ────────────────────────────────────────────────────────

export function RadarScore({ data, height = 280, name = 'Score', compare }: { data: { axis: string; value: number; benchmark?: number }[]; height?: number; name?: string; compare?: string }) {
  if (!data.length) return <ChartEmpty height={height} />;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <RadarChart data={data} outerRadius="72%">
        <PolarGrid stroke="var(--viz-grid)" />
        <PolarAngleAxis dataKey="axis" tick={{ fill: 'var(--text-secondary)', fontSize: 11 }} />
        <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
        {compare ? <Radar isAnimationActive={false} name={compare} dataKey="benchmark" stroke="var(--cat-other)" fill="none" strokeDasharray="4 4" /> : null}
        <Radar name={name} dataKey="value" stroke="var(--cat-1)" fill="var(--cat-1)" fillOpacity={0.25} strokeWidth={2} isAnimationActive={false} />
        <Tooltip {...tooltipProps(fmtNumber)} />
        {compare ? <Legend {...legendProps} /> : null}
      </RadarChart>
    </ResponsiveContainer>
  );
}

export function BubbleChart({
  data, xName, yName, zName, height = 280, xFormat = fmtNumber, yFormat = fmtNumber,
}: {
  data: { name: string; x: number; y: number; z: number }[];
  xName: string;
  yName: string;
  zName: string;
  height?: number;
  xFormat?: Fmt;
  yFormat?: Fmt;
}) {
  if (!data.length) return <ChartEmpty height={height} />;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ScatterChart margin={{ top: 12, right: 16, bottom: 8, left: 0 }}>
        <CartesianGrid stroke="var(--viz-grid)" />
        <XAxis type="number" dataKey="x" name={xName} tick={axisTick} tickLine={false} axisLine={false} tickFormatter={fmtCompact}
          label={{ value: xName, position: 'insideBottom', offset: -4, fill: 'var(--text-muted)', fontSize: 11 }} />
        <YAxis type="number" dataKey="y" name={yName} tick={axisTick} tickLine={false} axisLine={false} tickFormatter={fmtCompact} width={52} />
        <ZAxis type="number" dataKey="z" range={[60, 600]} name={zName} />
        <Tooltip
          cursor={{ strokeDasharray: '3 3', stroke: 'var(--text-muted)' }}
          content={({ active, payload }) => {
            const p = active && payload?.[0]?.payload as { name: string; x: number; y: number; z: number } | undefined;
            if (!p) return null;
            return (
              <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2 text-xs shadow-xl">
                <div className="mb-1 font-medium">{p.name}</div>
                <div className="text-[var(--text-secondary)]">{xName}: <b className="text-[var(--text-primary)]">{xFormat(p.x)}</b></div>
                <div className="text-[var(--text-secondary)]">{yName}: <b className="text-[var(--text-primary)]">{yFormat(p.y)}</b></div>
                <div className="text-[var(--text-secondary)]">{zName}: <b className="text-[var(--text-primary)]">{fmtNumber(p.z)}</b></div>
              </div>
            );
          }}
        />
        <Scatter isAnimationActive={false} data={data} fill="var(--cat-1)" fillOpacity={0.6} stroke="var(--cat-1)" />
      </ScatterChart>
    </ResponsiveContainer>
  );
}

// ─── flow ────────────────────────────────────────────────────────────────

export function FunnelViz({ data, height = 260, format = fmtNumber }: { data: { stage: string; value: number }[]; height?: number; format?: Fmt }) {
  const rows = data.map((d, i) => ({ name: d.stage, value: Math.max(d.value, 0.0001), raw: d.value, fill: CAT[0], opacity: 1 - i * 0.13 }));
  if (!data.some((d) => d.value > 0)) return <ChartEmpty height={height} />;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <FunnelChart margin={{ right: 120 }}>
        <Tooltip {...tooltipProps(format)} />
        <Funnel
          dataKey="value"
          data={rows.map((r) => ({ ...r, fill: `color-mix(in oklab, var(--cat-1) ${Math.round(r.opacity * 100)}%, var(--surface))` }))}
          isAnimationActive={false}
          stroke="var(--surface)"
        >
          <LabelList position="right" dataKey="name" fill="var(--text-secondary)" stroke="none" fontSize={12} />
          <LabelList position="center" dataKey="raw" fill="#fff" stroke="none" fontSize={12} fontWeight={600} formatter={(v: unknown) => format(Number(v))} />
        </Funnel>
      </FunnelChart>
    </ResponsiveContainer>
  );
}

export function SankeyFlow({
  nodes, links, height = 300, format = fmtNumber,
}: { nodes: { name: string }[]; links: { source: number; target: number; value: number }[]; height?: number; format?: Fmt }) {
  const valid = links.filter((l) => l.value > 0);
  if (!valid.length) return <ChartEmpty height={height} />;
  const color = colorMap(nodes.map((n) => n.name));
  const terminal = new Set(nodes.map((_, i) => i).filter((i) => !valid.some((l) => l.source === i)));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <Sankey
        data={{ nodes, links: valid }}
        nodePadding={28}
        nodeWidth={12}
        margin={{ top: 8, right: 16, bottom: 8, left: 8 }}
        link={{ stroke: 'var(--cat-1)', strokeOpacity: 0.22 }}
        node={((p: { x: number; y: number; width: number; height: number; index: number; payload: { name: string; value: number } }) => {
          // Right-hand column labels sit inside the plot so they never clip.
          const rightEdge = terminal.has(p.index);
          return (
            <Layer>
              <Rectangle x={p.x} y={p.y} width={p.width} height={p.height} fill={color(p.payload.name)} radius={3} />
              <text x={rightEdge ? p.x - 8 : p.x + p.width + 8} y={p.y + p.height / 2} textAnchor={rightEdge ? 'end' : 'start'}
                dominantBaseline="central" fontSize={12} fill="var(--text-secondary)" stroke="var(--surface)" strokeWidth={3} paintOrder="stroke">
                {p.payload.name} <tspan fontWeight={600} fill="var(--text-primary)">{format(p.payload.value)}</tspan>
              </text>
            </Layer>
          );
        }) as never}
      >
        <Tooltip {...tooltipProps(format)} />
      </Sankey>
    </ResponsiveContainer>
  );
}

// ─── matrix ──────────────────────────────────────────────────────────────

/** Sequential single-hue heatmap (e.g. weekday × hour). Includes a scale legend. */
export function Heatmap({
  rows, cols, values, format = fmtNumber, cellLabel,
}: { rows: string[]; cols: string[]; values: number[][]; format?: Fmt; cellLabel?: (r: string, c: string) => string }) {
  const max = Math.max(1, ...values.flat());
  return (
    <div className="overflow-x-auto">
      <div className="inline-grid min-w-full gap-[3px]" style={{ gridTemplateColumns: `auto repeat(${cols.length}, minmax(14px, 1fr))` }}>
        <span />
        {cols.map((c, i) => (
          <span key={c} className="text-center text-[10px] text-[var(--text-muted)]">{i % Math.ceil(cols.length / 12) === 0 ? c : ''}</span>
        ))}
        {rows.map((r, ri) => (
          <HeatRow key={r} label={r} values={values[ri] ?? []} cols={cols} max={max} format={format} cellLabel={cellLabel} />
        ))}
      </div>
      <div className="mt-3 flex items-center justify-end gap-2 text-[11px] text-[var(--text-muted)]">
        Less
        {[0.08, 0.3, 0.55, 0.8, 1].map((o) => (
          <span key={o} className="size-3 rounded-sm" style={{ background: `color-mix(in oklab, var(--cat-1) ${o * 100}%, var(--surface-hover))` }} />
        ))}
        More
      </div>
    </div>
  );
}

function HeatRow({ label, values, cols, max, format, cellLabel }: { label: string; values: number[]; cols: string[]; max: number; format: Fmt; cellLabel?: (r: string, c: string) => string }) {
  return (
    <>
      <span className="pr-2 text-right text-[11px] leading-4 text-[var(--text-muted)]">{label}</span>
      {cols.map((c, ci) => {
        const v = values[ci] ?? 0;
        const o = v === 0 ? 0 : 0.12 + 0.88 * (v / max);
        return (
          <span
            key={c}
            title={`${cellLabel ? cellLabel(label, c) : `${label} ${c}`}: ${format(v)}`}
            className="aspect-square min-h-3.5 rounded-[3px] transition-transform hover:scale-125 hover:ring-1 hover:ring-[var(--text-primary)]"
            style={{ background: v === 0 ? 'var(--surface-hover)' : `color-mix(in oklab, var(--cat-1) ${Math.round(o * 100)}%, var(--surface-hover))` }}
          />
        );
      })}
    </>
  );
}

/** Ranked list with inline bars (direct labels) — the most legible "top N" view. */
export function RankedBars({ items, format = fmtNumber, max: maxOverride, color = 'var(--viz-series)' }: { items: { label: string; value: number; note?: string; to?: string }[]; format?: Fmt; max?: number; color?: string }) {
  const max = maxOverride ?? Math.max(1, ...items.map((i) => i.value));
  if (!items.length) return <ChartEmpty height={120} />;
  return (
    <ul className="space-y-3">
      {items.map((it) => (
        <li key={it.label} className="group/bar">
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate text-[var(--text-secondary)] group-hover/bar:text-[var(--text-primary)]">{it.label}</span>
            <span className="shrink-0 tabular-nums">
              <span className="font-medium">{format(it.value)}</span>
              {it.note ? <span className="ml-2 text-xs text-[var(--text-muted)]">{it.note}</span> : null}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[var(--viz-series-soft)]">
            <div className="h-full rounded-full transition-[width] duration-700 ease-out" style={{ width: `${Math.max((it.value / max) * 100, it.value > 0 ? 2 : 0)}%`, background: color }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
