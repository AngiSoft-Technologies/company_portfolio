import { useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  LuChartColumn, LuChevronDown, LuDatabase, LuCalendarPlus, LuWallet, LuTriangleAlert, LuCircleCheck, LuClock,
} from 'react-icons/lu';
import { DonutChart, RankedBars, TrendChart, fmtKshCompact, fmtNumber, fmtKsh } from './charts';
import { StatCard, useStoredState } from './ui';

/**
 * Module insights: turns any admin list into a decision header — KPIs with a
 * 30-day comparison, trend, status mix, category breakdown and the records
 * that need attention. Fields are inferred from the rows themselves, so every
 * CRUD page gets analytics without bespoke code; pages can override via props.
 */

import { inferInsights, num, pretty, ts, type Row, type InsightsConfig } from './insightsInfer';

export type { Row, InsightsConfig };

const DAY = 86_400_000;

export function DataInsights({ rows, config, title }: { rows: Row[]; config?: InsightsConfig; title?: string }) {
  const { pathname } = useLocation();
  const [open, setOpen] = useStoredState(`angisoft-insights:${pathname}`, true);
  const [metric, setMetric] = useState<'count' | 'value'>('count');
  const inf = useMemo(() => inferInsights(rows, config), [rows, config]);

  const data = useMemo(() => {
    const now = Date.now();
    const { dateKey, moneyKey, categoryKey, statusOf, needsAttention, titleKey } = inf;
    const inRange = (r: Row, from: number, to: number) => {
      const t = dateKey ? ts(r[dateKey]) : NaN;
      return Number.isFinite(t) && t >= from && t < to;
    };
    const cur = rows.filter((r) => inRange(r, now - 30 * DAY, now + DAY));
    const prev = rows.filter((r) => inRange(r, now - 60 * DAY, now - 30 * DAY));
    const money = (rs: Row[]) => rs.reduce((s, r) => s + (moneyKey && Number.isFinite(num(r[moneyKey])) ? num(r[moneyKey]) : 0), 0);
    const delta = (a: number, b: number) => ({ value: a, previous: b, changePct: b === 0 ? null : ((a - b) / b) * 100 });

    // 12 weekly buckets ending this week.
    const weekStart = (t: number) => {
      const d = new Date(t);
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      return d.getTime();
    };
    const lastWeek = weekStart(now);
    const buckets = Array.from({ length: 12 }, (_, i) => lastWeek - (11 - i) * 7 * DAY);
    const trend = buckets.map((b) => {
      const rs = rows.filter((r) => inRange(r, b, b + 7 * DAY));
      return { week: new Date(b).toISOString(), count: rs.length, value: Math.round(money(rs)) };
    });

    const statusCounts = new Map<string, number>();
    for (const r of rows) {
      const s = statusOf(r);
      if (s) statusCounts.set(pretty(s), (statusCounts.get(pretty(s)) ?? 0) + 1);
    }
    const catCounts = new Map<string, number>();
    if (categoryKey) {
      for (const r of rows) {
        const c = r[categoryKey];
        if (typeof c === 'string' && c) catCounts.set(pretty(c), (catCounts.get(pretty(c)) ?? 0) + (metric === 'value' && moneyKey ? Math.max(0, num(r[moneyKey]) || 0) : 1));
      }
    }
    const attentionRows = rows.filter(needsAttention);
    const attentionList = [...attentionRows]
      .sort((a, b) => (dateKey ? (ts(a[dateKey]) || 0) - (ts(b[dateKey]) || 0) : 0))
      .slice(0, 5)
      .map((r, i) => {
        const t = dateKey ? ts(r[dateKey]) : NaN;
        return {
          id: String(r.id ?? i),
          title: titleKey ? String(r[titleKey] ?? 'Record') : `Record ${String(r.id ?? i + 1).slice(0, 8)}`,
          status: pretty(statusOf(r) ?? ''),
          age: Number.isFinite(t) ? Math.max(0, Math.floor((now - t) / DAY)) : null,
          amount: moneyKey ? num(r[moneyKey]) : NaN,
        };
      });
    return {
      total: rows.length,
      newCount: delta(cur.length, prev.length),
      moneyTotal: money(rows),
      moneyDelta: delta(money(cur), money(prev)),
      trend,
      status: [...statusCounts.entries()].map(([label, value]) => ({ label, value })),
      categories: [...catCounts.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value).slice(0, 6),
      attentionCount: attentionRows.length,
      attentionList,
      recent7: rows.filter((r) => inRange(r, now - 7 * DAY, now + DAY)).length,
    };
  }, [rows, inf, metric]);

  if (rows.length < 2 || (!inf.dateKey && !inf.statusKey)) return null;

  const noun = config?.noun ?? 'record';
  const plural = (n: number) => `${n.toLocaleString('en-KE')} ${noun}${n === 1 ? '' : 's'}`;
  const isMoney = Boolean(inf.moneyKey);
  const fmtWeek = (iso: string) => new Date(iso).toLocaleDateString('en-KE', { month: 'short', day: 'numeric' });

  return (
    <section className="mb-5 rounded-xl border border-[var(--border)] bg-[var(--surface)]" aria-label={title ?? 'Insights'}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex min-h-12 w-full items-center gap-3 px-5 py-3 text-left"
      >
        <span className="flex size-7 items-center justify-center rounded-md bg-[var(--info-bg)] text-[var(--info-fg)]">
          <LuChartColumn className="size-4" aria-hidden="true" />
        </span>
        <span className="flex-1">
          <span className="block text-sm font-semibold">{title ?? 'Insights'}</span>
          <span className="block text-xs text-[var(--text-muted)]">
            {plural(data.total)} · {data.attentionCount ? `${data.attentionCount} need attention` : 'nothing waiting'} · last 30 days vs the 30 before
          </span>
        </span>
        <LuChevronDown className={`size-4 text-[var(--text-muted)] transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>

      {open ? (
        <div className="space-y-4 border-t border-[var(--border)] p-5 animate-fade-in">
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <StatCard label={`Total ${noun}s`} value={data.total.toLocaleString('en-KE')} icon={LuDatabase} hint={`${data.recent7} in the last 7 days`} />
            {inf.dateKey ? (
              <StatCard label="New (30 days)" value={data.newCount.value.toLocaleString('en-KE')} icon={LuCalendarPlus} delta={data.newCount} />
            ) : null}
            {isMoney ? (
              <StatCard label="Value (30 days)" value={fmtKshCompact(data.moneyDelta.value)} icon={LuWallet} delta={data.moneyDelta} hint={`${fmtKshCompact(data.moneyTotal)} all loaded`} tone="success" />
            ) : null}
            <StatCard
              label="Needs attention"
              value={data.attentionCount.toLocaleString('en-KE')}
              icon={data.attentionCount ? LuTriangleAlert : LuCircleCheck}
              tone={data.attentionCount ? 'warning' : 'success'}
              hint={data.total ? `${Math.round((data.attentionCount / data.total) * 100)}% of ${noun}s` : undefined}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            {inf.dateKey ? (
              <div className="min-w-0 rounded-lg border border-[var(--border-light)] p-4 xl:col-span-7">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="text-sm font-medium">Weekly trend</h3>
                  {isMoney ? (
                    <div role="group" aria-label="Trend metric" className="flex rounded-md border border-[var(--border)] p-0.5 text-xs">
                      {(['count', 'value'] as const).map((m) => (
                        <button key={m} type="button" onClick={() => setMetric(m)} aria-pressed={metric === m}
                          className={`min-h-7 rounded px-2 ${metric === m ? 'bg-[var(--surface-hover)] font-medium' : 'text-[var(--text-muted)]'}`}>
                          {m === 'count' ? 'Count' : 'Value'}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
                <TrendChart
                  data={data.trend}
                  xKey="week"
                  xFormat={fmtWeek}
                  height={200}
                  format={metric === 'value' ? fmtKsh : fmtNumber}
                  series={[{ key: metric, name: metric === 'value' ? 'Value' : `New ${noun}s` }]}
                />
              </div>
            ) : null}
            {data.status.length ? (
              <div className={`min-w-0 rounded-lg border border-[var(--border-light)] p-4 ${inf.dateKey ? 'xl:col-span-5' : 'xl:col-span-6'}`}>
                <h3 className="mb-2 text-sm font-medium">Status mix</h3>
                <DonutChart data={data.status} height={190} centerLabel={`${noun}s`} />
              </div>
            ) : null}
            {data.categories.length >= 2 ? (
              <div className="min-w-0 rounded-lg border border-[var(--border-light)] p-4 xl:col-span-6">
                <h3 className="mb-3 text-sm font-medium">By {pretty(inf.categoryKey ?? 'category').toLowerCase()}</h3>
                <RankedBars items={data.categories} format={metric === 'value' && isMoney ? fmtKshCompact : fmtNumber} />
              </div>
            ) : null}
            {data.attentionList.length ? (
              <div className={`min-w-0 rounded-lg border border-[var(--warning-border)] bg-[var(--warning-bg)]/40 p-4 ${data.categories.length >= 2 ? 'xl:col-span-6' : 'xl:col-span-12'}`}>
                <h3 className="mb-2 flex items-center gap-2 text-sm font-medium">
                  <LuTriangleAlert className="size-4 text-[var(--warning-fg)]" aria-hidden="true" /> Oldest items waiting
                </h3>
                <ul className="divide-y divide-[var(--border-light)]">
                  {data.attentionList.map((a) => (
                    <li key={a.id} className="flex items-center gap-3 py-2 text-sm">
                      <span className="min-w-0 flex-1 truncate">{a.title}</span>
                      {Number.isFinite(a.amount) ? <span className="tabular-nums text-[var(--text-secondary)]">{fmtKshCompact(a.amount)}</span> : null}
                      <span className="rounded-full bg-[var(--surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--warning-fg)]">{a.status}</span>
                      {a.age !== null ? (
                        <span className="inline-flex w-12 items-center justify-end gap-1 text-xs tabular-nums text-[var(--text-muted)]">
                          <LuClock className="size-3" aria-hidden="true" />{a.age}d
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
          <p className="text-[11px] text-[var(--text-muted)]">Based on the {plural(data.total)} loaded on this page.</p>
        </div>
      ) : null}
    </section>
  );
}
