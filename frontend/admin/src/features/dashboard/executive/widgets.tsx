import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { IconType } from 'react-icons';
import {
  LuWallet, LuUsers, LuTarget, LuFolderKanban, LuTriangleAlert, LuOctagonAlert, LuCircleAlert, LuInfo,
  LuCircleCheck, LuChevronRight, LuActivity, LuSparkles, LuHeartPulse, LuGoal, LuChartArea, LuChartColumnBig,
  LuArrowLeftRight, LuHourglass, LuChartPie, LuLayoutGrid, LuCrown, LuFilter, LuWorkflow, LuTrendingUp,
  LuMegaphone, LuLayers, LuFileText, LuTrophy, LuTelescope, LuThumbsDown, LuChartGantt, LuChartBar,
  LuFlag, LuCalendarClock, LuCalendarCheck, LuGrid3X3, LuScale, LuBuilding2, LuUserCheck, LuBanknote,
  LuPlane, LuUserPlus, LuRepeat, LuChartScatter, LuLifeBuoy, LuStar, LuRefreshCw, LuZap, LuClock,
  LuBrainCircuit, LuLoaderCircle,
} from 'react-icons/lu';
import {
  TrendChart, ComboChart, DivergingBars, BarsChart, DonutChart, PieMix, SegmentedBar, TreemapChart, Gauge,
  RadialBars, RadarScore, BubbleChart, FunnelViz, SankeyFlow, Heatmap, RankedBars, Sparkline, LineTrend,
  ProgressRing, ChartEmpty, CAT, fmtKsh, fmtKshCompact, fmtNumber, fmtPct,
} from '@/components/charts';
import { DeltaBadge, KeyValue, StatCard } from '@/components/ui';
import { apiFetch } from '@/lib/adminApi';
import { formatDate } from '@/lib/format';
import type { Bucket, Executive, Range, Severity } from './types';

export type WidgetSize = 's' | 'm' | 'l' | 'full';
export type WidgetGroup = 'Overview' | 'Finance' | 'Sales' | 'Operations' | 'People' | 'Clients' | 'Intelligence';

export interface WidgetCtx {
  data: Executive;
  range: Range;
  compare: boolean;
  compareLabel: string;
  can: (p: string) => boolean;
}

export interface WidgetDef {
  id: string;
  title: string;
  question: string;
  icon: IconType;
  group: WidgetGroup;
  size: WidgetSize;
  permission?: string;
  link?: { to: string; label: string };
  render: (ctx: WidgetCtx) => ReactNode;
}

// ─── helpers ────────────────────────────────────────────────────────────

export function bucketLabel(iso: string, bucket: Bucket, long = false): string {
  const d = new Date(iso);
  if (bucket === 'hour') return d.toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit', hour12: false });
  if (bucket === 'month') return d.toLocaleDateString('en-KE', long ? { month: 'long', year: 'numeric' } : { month: 'short' });
  if (bucket === 'week') return long ? `Week of ${d.toLocaleDateString('en-KE', { dateStyle: 'medium' })}` : d.toLocaleDateString('en-KE', { month: 'short', day: 'numeric' });
  return d.toLocaleDateString('en-KE', long ? { dateStyle: 'medium' } : { month: 'short', day: 'numeric' });
}
const monthLabel = (iso: string) => new Date(iso).toLocaleDateString('en-KE', { month: 'short', year: '2-digit' });
const dayLabel = (iso: string) => new Date(iso).toLocaleDateString('en-KE', { weekday: 'short', day: 'numeric' });

function relTime(iso: string) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (!Number.isFinite(m)) return '';
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const dd = Math.round(h / 24);
  return dd < 30 ? `${dd}d ago` : formatDate(iso);
}

const titleCase = (s: string) => s.toLowerCase().replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

function Metric({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="min-w-0 rounded-lg bg-[var(--bg-primary)]/60 px-3 py-2.5">
      <div className="truncate text-[11px] uppercase tracking-wide text-[var(--text-muted)]">{label}</div>
      <div className="mt-0.5 text-lg font-semibold tabular-nums">{value}</div>
      {hint ? <div className="mt-0.5 text-xs text-[var(--text-muted)]">{hint}</div> : null}
    </div>
  );
}

function Empty({ icon: Icon = LuInfo, title, hint, to, cta }: { icon?: IconType; title: string; hint?: string; to?: string; cta?: string }) {
  return (
    <div className="flex h-full min-h-40 flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-[var(--border)] px-4 py-6 text-center">
      <Icon className="size-5 text-[var(--text-muted)]" aria-hidden="true" />
      <p className="text-sm font-medium">{title}</p>
      {hint ? <p className="max-w-xs text-pretty text-xs text-[var(--text-muted)]">{hint}</p> : null}
      {to && cta ? (
        <Link to={to} className="mt-1 inline-flex min-h-9 items-center gap-1 text-sm font-medium text-[var(--color-primary)] hover:underline">
          {cta} <LuChevronRight className="size-3.5" aria-hidden="true" />
        </Link>
      ) : null}
    </div>
  );
}

const SEV: Record<Severity, { icon: IconType; label: string; color: string }> = {
  critical: { icon: LuOctagonAlert, label: 'Critical', color: 'var(--danger-fg)' },
  high: { icon: LuTriangleAlert, label: 'Urgent', color: 'var(--status-high)' },
  medium: { icon: LuCircleAlert, label: 'Action', color: 'var(--warning-fg)' },
  info: { icon: LuInfo, label: 'Review', color: 'var(--info-fg)' },
};

const TONE: Record<string, { icon: IconType; color: string; bg: string }> = {
  good: { icon: LuTrendingUp, color: 'var(--success-fg)', bg: 'var(--success-bg)' },
  warning: { icon: LuTriangleAlert, color: 'var(--warning-fg)', bg: 'var(--warning-bg)' },
  critical: { icon: LuOctagonAlert, color: 'var(--danger-fg)', bg: 'var(--danger-bg)' },
  info: { icon: LuSparkles, color: 'var(--info-fg)', bg: 'var(--info-bg)' },
};

// ─── stateful widget bodies ─────────────────────────────────────────────

function AttentionBody({ data, can }: WidgetCtx) {
  const groups = data.attention.filter((g) => can(g.permission));
  const [open, setOpen] = useState<string | null>(groups[0]?.kind ?? null);
  if (!groups.length) return <Empty icon={LuCircleCheck} title="All clear" hint="No overdue invoices, at-risk projects, pending approvals or stale leads." />;
  return (
    <ul className="-mx-2 max-h-[30rem] space-y-0.5 overflow-y-auto pr-1">
      {groups.map((g) => {
        const s = SEV[g.severity];
        const Icon = s.icon;
        const isOpen = open === g.kind;
        return (
          <li key={g.kind}>
            <button type="button" onClick={() => setOpen(isOpen ? null : g.kind)} aria-expanded={isOpen}
              className="flex min-h-11 w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-[var(--surface-hover)]">
              <Icon className="size-4.5 shrink-0" style={{ color: s.color }} aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{g.label}</span>
                <span className="block text-xs text-[var(--text-muted)]">
                  <span className="font-medium" style={{ color: s.color }}>{s.label}</span>
                  {g.amount ? ` · ${fmtKshCompact(g.amount)}` : ''}
                </span>
              </span>
              <span className="rounded-md bg-[var(--surface-hover)] px-2 py-0.5 text-sm font-semibold tabular-nums">{g.count}</span>
            </button>
            {isOpen ? (
              <div className="mb-2 ml-9 mr-2 space-y-0.5 animate-fade-in">
                {g.items.map((it) => (
                  <Link key={it.id} to={it.to} className="group flex min-h-11 items-center gap-2 rounded-md px-2 py-1.5 hover:bg-[var(--surface-hover)]">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{it.title}</span>
                      <span className="block truncate text-xs text-[var(--text-muted)]">{[it.meta, it.ageDays ? `${it.ageDays}d old` : null, it.owner].filter(Boolean).join(' · ')}</span>
                    </span>
                    <LuChevronRight className="size-3.5 text-[var(--text-muted)] group-hover:text-[var(--text-primary)]" aria-hidden="true" />
                  </Link>
                ))}
                <Link to={g.to} className="inline-flex min-h-9 items-center gap-1 px-2 text-xs font-medium text-[var(--color-primary)] hover:underline">
                  {g.action}{g.count > g.items.length ? ` · view all ${g.count}` : ''} <LuChevronRight className="size-3" aria-hidden="true" />
                </Link>
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function BriefingBody({ data, range }: WidgetCtx) {
  const [state, setState] = useState<{ text: string; source: string; at: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = (await apiFetch('/v1/admin/dashboard/briefing', { method: 'POST', body: { range } })) as { text: string; source: string; generatedAt: string };
      setState({ text: r.text, source: r.source, at: r.generatedAt });
    } catch (e) {
      setErr((e as Error).message || 'Could not generate the briefing');
    } finally {
      setBusy(false);
    }
  };
  const insights = data.analytics.insights;
  return (
    <div className="space-y-3">
      {state ? (
        <div className="rounded-lg border border-[var(--info-border)] bg-[var(--info-bg)]/50 p-3.5 animate-fade-in">
          <div className="mb-2 flex items-center gap-2 text-xs text-[var(--text-muted)]">
            <LuBrainCircuit className="size-3.5" aria-hidden="true" />
            {state.source === 'ai' ? 'AI briefing' : 'Automated briefing'} · {relTime(state.at)}
          </div>
          <div className="space-y-1 text-sm leading-relaxed">
            {state.text.split('\n').map((line, i) =>
              /^\*\*(.+)\*\*$/.test(line.trim()) ? (
                <p key={i} className="pt-1 font-semibold">{line.trim().replace(/\*\*/g, '')}</p>
              ) : line.trim() ? (
                <p key={i} className="text-pretty text-[var(--text-secondary)]">{line.replace(/^[-•]\s*/, '• ').replace(/\*\*/g, '')}</p>
              ) : null,
            )}
          </div>
        </div>
      ) : null}
      {err ? <p className="text-sm text-[var(--danger-fg)]">{err}</p> : null}
      <button type="button" onClick={() => void run()} disabled={busy}
        className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-[var(--color-primary)] px-4 text-sm font-medium text-white hover:bg-[var(--color-primary-dark)] disabled:opacity-60">
        {busy ? <LuLoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : state ? <LuRefreshCw className="size-4" aria-hidden="true" /> : <LuSparkles className="size-4" aria-hidden="true" />}
        {busy ? 'Analysing the business…' : state ? 'Regenerate briefing' : 'Generate executive briefing'}
      </button>
      <ul className="space-y-2">
        {insights.slice(0, state ? 3 : 6).map((ins, i) => {
          const t = TONE[ins.tone];
          const Icon = t.icon;
          const body = (
            <>
              <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md" style={{ background: t.bg, color: t.color }}>
                <Icon className="size-3.5" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium">{ins.title}</span>
                <span className="block text-pretty text-xs text-[var(--text-muted)]">{ins.detail}</span>
              </span>
            </>
          );
          return (
            <li key={i}>
              {ins.to ? <Link to={ins.to} className="flex gap-3 rounded-lg p-1.5 hover:bg-[var(--surface-hover)]">{body}</Link> : <div className="flex gap-3 p-1.5">{body}</div>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ProjectTimeline({ data }: WidgetCtx) {
  const items = data.analytics.operations.projectTimeline;
  if (!items.length) return <Empty icon={LuChartGantt} title="No dated projects in delivery" to="/client-projects" cta="Open client projects" />;
  const now = Date.now();
  const starts = items.map((p) => new Date(p.start || p.due).getTime()).filter(Number.isFinite);
  const min = Math.min(now - 14 * 86400000, ...starts);
  const max = Math.max(now + 14 * 86400000, ...items.map((p) => new Date(p.due).getTime()));
  const x = (t: number) => ((t - min) / (max - min)) * 100;
  const months: number[] = [];
  const m = new Date(min);
  m.setDate(1);
  for (let t = new Date(m.getFullYear(), m.getMonth() + 1, 1).getTime(); t < max; t = new Date(new Date(t).getFullYear(), new Date(t).getMonth() + 1, 1).getTime()) months.push(t);
  return (
    <div className="relative">
      <div className="relative ml-[34%] h-5 border-b border-[var(--border)] text-[10px] text-[var(--text-muted)]">
        {months.map((t) => (
          <span key={t} className="absolute -translate-x-1/2" style={{ left: `${x(t)}%` }}>{new Date(t).toLocaleDateString('en-KE', { month: 'short' })}</span>
        ))}
      </div>
      <ul className="relative mt-2 space-y-2">
        <span className="pointer-events-none absolute inset-y-0 z-10 w-px bg-[var(--danger-fg)]/70" style={{ left: `calc(34% + ${x(now) * 0.66}%)` }} aria-hidden="true">
          <span className="absolute -top-1 -translate-x-1/2 rounded bg-[var(--danger-fg)] px-1 text-[9px] font-semibold text-white">Today</span>
        </span>
        {items.map((p) => {
          const s = new Date(p.start || p.due).getTime();
          const e = new Date(p.due).getTime();
          const left = x(Number.isFinite(s) ? s : e - 7 * 86400000);
          const width = Math.max(2, x(e) - left);
          return (
            <li key={p.id} className="flex items-center gap-2">
              <Link to={`/client-projects?focus=${encodeURIComponent(p.id)}`} className="w-[34%] min-w-0 shrink-0 pr-2 hover:text-[var(--color-primary)]">
                <span className="block truncate text-sm">{p.title}</span>
                <span className="block truncate text-[11px] text-[var(--text-muted)]">{p.owner ?? 'Unassigned'} · due {formatDate(p.due)}</span>
              </Link>
              <div className="relative h-6 flex-1 rounded bg-[var(--surface-hover)]/60">
                <div className="absolute inset-y-0.5 overflow-hidden rounded" title={`${p.progress}% complete`}
                  style={{ left: `${left}%`, width: `${width}%`, background: p.overdue ? 'var(--danger-bg)' : 'var(--viz-series-soft)', border: `1px solid ${p.overdue ? 'var(--danger-border)' : 'var(--info-border)'}` }}>
                  <div className="h-full" style={{ width: `${p.progress}%`, background: p.overdue ? 'var(--danger-fg)' : 'var(--viz-series)', opacity: 0.85 }} />
                </div>
                <span className="absolute inset-y-0 right-1 flex items-center text-[10px] font-medium tabular-nums text-[var(--text-secondary)]">{p.progress}%</span>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ─── catalogue ──────────────────────────────────────────────────────────

export const WIDGETS: WidgetDef[] = [
  // Overview
  {
    id: 'kpis', title: 'Headline numbers', question: 'How is the company doing right now?', icon: LuZap, group: 'Overview', size: 'full',
    render: ({ data, compareLabel, can }) => {
      const k = data.kpis;
      const a = data.analytics;
      return (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {can('payments.view_all') ? (
            <StatCard label="Revenue" icon={LuWallet} tone="success" value={fmtKshCompact(k.revenue.value)} delta={k.revenue} hint={compareLabel} to="/payments"
              chart={<Sparkline data={data.revenueSeries.map((p) => p.value)} />} />
          ) : null}
          <StatCard label="New clients" icon={LuUsers} value={k.newClients.value.toLocaleString('en-KE')} delta={k.newClients} hint={compareLabel} to="/contacts"
            chart={<Sparkline data={a.clients.clientsSeries.map((p) => p.clients)} color="var(--cat-3)" />} />
          <StatCard label="Weighted pipeline" icon={LuTarget} tone="info" value={fmtKshCompact(k.pipeline.weighted)} hint={`${k.pipeline.openCount} open · ${fmtKshCompact(k.pipeline.value)} gross`} to="/opportunities"
            chart={<Sparkline data={a.sales.leadsSeries.map((p) => p.leads)} color="var(--cat-7)" />} />
          <StatCard label="Projects on track" icon={LuFolderKanban} tone={k.projects.atRisk ? 'warning' : 'success'}
            value={k.projects.onTrackPct === null ? 'No active' : `${k.projects.onTrackPct}%`}
            hint={k.projects.active ? `${k.projects.active - k.projects.atRisk}/${k.projects.active} healthy · ${k.projects.atRisk} at risk` : 'No projects in delivery'} to="/client-projects"
            chart={<Sparkline data={a.operations.bookingsSeries.map((p) => p.bookings)} color="var(--cat-4)" />} />
        </div>
      );
    },
  },
  {
    id: 'pulse', title: 'Business pulse', question: 'What else moved this period?', icon: LuActivity, group: 'Overview', size: 'full',
    render: ({ data }) => {
      const k = data.kpis;
      const a = data.analytics;
      return (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <Metric label="New leads" value={k.newLeads.value.toLocaleString('en-KE')} hint={<DeltaBadge delta={k.newLeads} />} />
          <Metric label="Bookings" value={k.bookings.value.toLocaleString('en-KE')} hint={<DeltaBadge delta={k.bookings} />} />
          <Metric label="Win rate" value={k.winRate === null ? '—' : fmtPct(k.winRate)} hint={`${a.sales.winLoss.won} won · ${a.sales.winLoss.lost} lost`} />
          <Metric label="Margin" value={a.finance.totals.margin === null ? '—' : fmtPct(a.finance.totals.margin)} hint={`Profit ${fmtKshCompact(a.finance.totals.profit)}`} />
          <Metric label="Receivables" value={fmtKshCompact(data.finance.receivables)} hint={data.finance.overdueCount ? <span className="text-[var(--danger-fg)]">{data.finance.overdueCount} overdue</span> : 'Nothing overdue'} />
          <Metric label="Health score" value={a.healthScore === null ? '—' : `${a.healthScore}/100`}
            hint={a.healthScore === null ? 'Not enough data yet' : `${a.healthScore >= 70 ? 'Strong' : a.healthScore >= 45 ? 'Watch' : 'Needs focus'} · ${a.health.filter((h) => h.hasData !== false).length}/${a.health.length} dimensions`} />
        </div>
      );
    },
  },
  { id: 'attention', title: 'Attention required', question: 'What needs my decision now?', icon: LuTriangleAlert, group: 'Overview', size: 'm', render: (c) => <AttentionBody {...c} /> },
  { id: 'briefing', title: 'AI insights & briefing', question: 'What should I do next?', icon: LuSparkles, group: 'Intelligence', size: 'm', render: (c) => <BriefingBody {...c} /> },
  {
    id: 'health', title: 'Company health', question: 'Where are we strong and weak?', icon: LuHeartPulse, group: 'Intelligence', size: 'm',
    render: ({ data }) => {
      const score = data.analytics.healthScore;
      const missing = data.analytics.health.filter((h) => h.hasData === false).map((h) => h.axis);
      if (score === null) {
        return <Empty icon={LuHeartPulse} title="Not enough data to score yet" hint="The health score appears once revenue, pipeline, delivery, reviews or support activity is recorded." />;
      }
      return (
        <div>
          <div className="mb-1 flex items-center gap-3">
            <ProgressRing value={score} size={52} stroke={6}
              color={score >= 70 ? 'var(--success-fg)' : score >= 45 ? 'var(--warning-fg)' : 'var(--danger-fg)'} />
            <p className="text-pretty text-xs text-[var(--text-muted)]">
              Composite of the dimensions with data, each scored 0–100 against your targets.
              {missing.length ? ` No data yet: ${missing.join(', ').toLowerCase()}.` : ''}
            </p>
          </div>
          <RadarScore data={data.analytics.health.map((h) => ({ ...h, axis: h.hasData === false ? `${h.axis} (no data)` : h.axis }))} height={250} name="AngiSoft" />
        </div>
      );
    },
  },
  {
    id: 'targets', title: 'Targets & goals', question: 'Are we on plan?', icon: LuGoal, group: 'Overview', size: 'full',
    render: ({ data }) => (
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        {data.analytics.targetProgress.map((t) => {
          const pct = t.target > 0 ? (t.actual / t.target) * 100 : 0;
          const color = pct >= 100 ? 'var(--success-fg)' : pct >= 70 ? 'var(--viz-series)' : pct >= 40 ? 'var(--warning-fg)' : 'var(--danger-fg)';
          return (
            <Gauge key={t.key} label={t.label} value={t.actual} max={t.target} color={color} size={150}
              format={t.money ? fmtKshCompact : t.percent ? fmtPct : fmtNumber} />
          );
        })}
      </div>
    ),
  },
  {
    id: 'activity', title: 'Recent activity', question: 'What just happened?', icon: LuActivity, group: 'Overview', size: 's', permission: 'administration.audit', link: { to: '/audit-log', label: 'Audit log' },
    render: ({ data }) =>
      data.activity.length ? (
        <ol className="relative space-y-3 border-l border-[var(--border)] pl-4">
          {data.activity.map((a) => (
            <li key={a.id} className="relative">
              <span className="absolute -left-[21px] top-1.5 size-2 rounded-full bg-[var(--viz-series)] ring-4 ring-[var(--surface)]" aria-hidden="true" />
              <p className="text-sm">{a.label}</p>
              <p className="text-xs text-[var(--text-muted)]">{a.actor} · {relTime(a.at)}</p>
            </li>
          ))}
        </ol>
      ) : <Empty icon={LuActivity} title="No recorded activity yet" />,
  },
  {
    id: 'anomalies', title: 'Anomaly detection', question: 'Is anything behaving unusually?', icon: LuTelescope, group: 'Intelligence', size: 's',
    render: ({ data }) =>
      data.analytics.anomalies.length ? (
        <ul className="space-y-2">
          {data.analytics.anomalies.map((a, i) => (
            <li key={i} className="flex items-start gap-3 rounded-lg border border-[var(--border-light)] p-2.5">
              <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md"
                style={{ background: a.direction === 'spike' ? 'var(--info-bg)' : 'var(--warning-bg)', color: a.direction === 'spike' ? 'var(--info-fg)' : 'var(--warning-fg)' }}>
                {a.direction === 'spike' ? <LuTrendingUp className="size-3.5" aria-hidden="true" /> : <LuTriangleAlert className="size-3.5" aria-hidden="true" />}
              </span>
              <span className="min-w-0 text-sm">
                <span className="block font-medium">{a.metric} {a.direction} · {formatDate(a.date)}</span>
                <span className="block text-xs text-[var(--text-muted)]">
                  {a.money ? fmtKsh(a.value) : fmtNumber(a.value)} vs typical {a.money ? fmtKsh(a.expected) : fmtNumber(a.expected)} · {Math.abs(a.z)}σ
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : <Empty icon={LuCircleCheck} title="No anomalies" hint="Daily revenue, leads and bookings are within 2.5σ of normal over the last 30 days." />,
  },

  // Finance
  {
    id: 'revenue-trend', title: 'Revenue performance', question: 'Is revenue growing?', icon: LuChartArea, group: 'Finance', size: 'l', permission: 'payments.view_all', link: { to: '/payments', label: 'Payments' },
    render: ({ data, compare }) => {
      const b = data.window.bucket;
      const rows = data.analytics.finance.pnl.map((p) => ({ t: p.t, revenue: p.revenue, previous: p.previousRevenue }));
      const target = data.analytics.targets.monthlyRevenue;
      const perBucket = b === 'month' ? target : b === 'week' ? target / 4.3 : b === 'day' ? target / 30 : target / 720;
      return rows.some((r) => r.revenue || r.previous) ? (
        <TrendChart data={rows} xKey="t" xFormat={(v) => bucketLabel(v, b)} format={fmtKsh} height={290} target={perBucket} targetLabel="Target pace"
          series={[{ key: 'revenue', name: 'Revenue' }, ...(compare ? [{ key: 'previous', name: 'Previous period', dashed: true, color: 'var(--cat-other)' }] : [])]} />
      ) : <Empty icon={LuWallet} title="No payments received in this period" hint="Try a wider date range." to="/payments" cta="Open payments" />;
    },
  },
  {
    id: 'pnl', title: 'Revenue vs expenses', question: 'Are we profitable?', icon: LuChartColumnBig, group: 'Finance', size: 'l', permission: 'payments.view_all', link: { to: '/finance', label: 'Finance' },
    render: ({ data }) => {
      const t = data.analytics.finance.totals;
      return (
        <div>
          <div className="mb-3 grid grid-cols-3 gap-2">
            <Metric label="Revenue" value={fmtKshCompact(t.revenue)} />
            <Metric label="Costs" value={fmtKshCompact(t.costs)} hint="Expenses + payroll" />
            <Metric label="Profit" value={<span style={{ color: t.profit >= 0 ? 'var(--delta-up)' : 'var(--delta-down)' }}>{fmtKshCompact(t.profit)}</span>} hint={t.margin === null ? '' : `${t.margin}% margin`} />
          </div>
          <ComboChart data={data.analytics.finance.pnl} xKey="t" xFormat={(v) => bucketLabel(v, data.window.bucket)} format={fmtKsh} height={240}
            series={[{ key: 'revenue', name: 'Revenue', color: 'var(--cat-1)' }, { key: 'expenses', name: 'Costs', color: 'var(--cat-2)' }, { key: 'profit', name: 'Profit', type: 'line', color: 'var(--cat-3)' }]} />
        </div>
      );
    },
  },
  {
    id: 'cashflow', title: 'Cash flow', question: 'Is more cash coming in than going out?', icon: LuArrowLeftRight, group: 'Finance', size: 'm', permission: 'payments.view_all', link: { to: '/money-movement', label: 'Money movement' },
    render: ({ data }) => (
      <DivergingBars data={data.analytics.finance.cashflow} xKey="t" xFormat={(v) => bucketLabel(v, data.window.bucket)} posKey="inflow" negKey="outflow" netKey="net"
        posName="Cash in" negName="Cash out" height={270} />
    ),
  },
  {
    id: 'aging', title: 'Receivables aging', question: 'How old is the money owed to us?', icon: LuHourglass, group: 'Finance', size: 'm', permission: 'invoices.view', link: { to: '/invoices', label: 'Invoices' },
    render: ({ data }) => {
      const f = data.analytics.finance;
      const colors = ['var(--cat-3)', 'var(--cat-1)', 'var(--cat-4)', 'var(--cat-2)', 'var(--cat-8)'];
      return (
        <div className="space-y-4">
          <SegmentedBar data={f.aging.map((a, i) => ({ ...a, color: colors[i] }))} format={fmtKshCompact} />
          <BarsChart data={f.aging.map((a, i) => ({ ...a, fill: colors[i] }))} xKey="label" colorByItem height={180} format={fmtKsh} series={[{ key: 'value', name: 'Outstanding' }]} />
          <div className="flex items-center justify-between text-sm">
            <span className="text-[var(--text-secondary)]">Collection rate (this period)</span>
            <span className="font-semibold tabular-nums">{f.collectionRate === null ? '—' : fmtPct(f.collectionRate)}</span>
          </div>
        </div>
      );
    },
  },
  {
    id: 'payment-status', title: 'Payments received vs pending', question: 'How much cash is stuck?', icon: LuChartPie, group: 'Finance', size: 's', permission: 'payments.view_all',
    render: ({ data }) => {
      const colors: Record<string, string> = { Succeeded: 'var(--cat-3)', Pending: 'var(--cat-4)', Failed: 'var(--cat-8)', Refunded: 'var(--cat-2)' };
      return (
        <div>
          <DonutChart data={data.analytics.finance.paymentStatus.map((p) => ({ ...p, color: colors[p.label] }))} format={fmtKshCompact} height={190} centerLabel="Payment value" />
          <p className="mt-3 text-xs text-[var(--text-muted)]">
            Refunds & disputes: <b className="text-[var(--text-primary)]">{data.analytics.finance.refunds.count}</b> · {fmtKshCompact(data.analytics.finance.refunds.amount)}
          </p>
        </div>
      );
    },
  },
  {
    id: 'revenue-mix', title: 'Revenue by service & product', question: 'Where does the money come from?', icon: LuLayoutGrid, group: 'Finance', size: 'm', permission: 'payments.view_all',
    render: ({ data }) => <TreemapChart data={data.revenueBySource} format={fmtKshCompact} height={270} />,
  },
  {
    id: 'revenue-type', title: 'Revenue by project type', question: 'Which line of business pays?', icon: LuChartPie, group: 'Finance', size: 's', permission: 'payments.view_all',
    render: ({ data }) => <PieMix data={data.analytics.finance.revenueByType} format={fmtKshCompact} height={240} />,
  },
  {
    id: 'top-clients', title: 'Top paying clients', question: 'Who are our most valuable clients?', icon: LuCrown, group: 'Finance', size: 's', permission: 'payments.view_all',
    render: ({ data }) => {
      const rows = data.analytics.finance.topClients;
      const total = data.analytics.finance.totals.revenue || 1;
      return rows.length ? <RankedBars items={rows.map((r) => ({ ...r, note: `${Math.round((r.value / total) * 100)}%` }))} format={fmtKshCompact} /> : <Empty icon={LuCrown} title="No paying clients this period" />;
    },
  },
  {
    id: 'finance-snapshot', title: 'Finance snapshot', question: 'Where is the money right now?', icon: LuScale, group: 'Finance', size: 's', permission: 'payments.view_all',
    render: ({ data }) => (
      <KeyValue items={[
        [<Link key="r" to="/invoices" className="hover:underline">Outstanding receivables</Link>, fmtKshCompact(data.finance.receivables)],
        [<Link key="o" to="/invoices" className="hover:underline">Overdue</Link>, data.finance.overdueCount ? `${data.finance.overdueCount} · ${fmtKshCompact(data.finance.overdueAmount)}` : 'None'],
        [<Link key="p" to="/payments" className="hover:underline">Pending payments</Link>, data.finance.pendingPaymentsCount ? `${data.finance.pendingPaymentsCount} · ${fmtKshCompact(data.finance.pendingPaymentsAmount)}` : 'None'],
        [<Link key="e" to="/expenses" className="hover:underline">Approved expenses</Link>, fmtKshCompact(data.kpis.expenses.value)],
        ['Refunds', fmtKshCompact(data.analytics.finance.refunds.amount)],
      ]} />
    ),
  },

  // Sales
  {
    id: 'funnel', title: 'Sales funnel', question: 'Where do deals drop off?', icon: LuFilter, group: 'Sales', size: 'm', link: { to: '/opportunities', label: 'Pipeline' },
    render: ({ data }) => <FunnelViz data={data.funnel} height={260} />,
  },
  {
    id: 'flow', title: 'Lead-to-deal flow', question: 'How do leads become revenue?', icon: LuWorkflow, group: 'Sales', size: 'l',
    render: ({ data }) => <SankeyFlow nodes={data.analytics.sales.flow.nodes} links={data.analytics.sales.flow.links} height={280} />,
  },
  {
    id: 'leads-trend', title: 'Lead acquisition', question: 'Are we generating enough demand?', icon: LuTrendingUp, group: 'Sales', size: 'm', permission: 'leads.view',
    render: ({ data, compare }) => (
      <LineTrend data={data.analytics.sales.leadsSeries} xKey="t" xFormat={(v) => bucketLabel(v, data.window.bucket)} height={250}
        series={[{ key: 'leads', name: 'Leads', color: 'var(--cat-7)' }, ...(compare ? [{ key: 'previous', name: 'Previous period', dashed: true, color: 'var(--cat-other)' }] : [])]} />
    ),
  },
  {
    id: 'lead-sources', title: 'Leads by source', question: 'Which channels bring business?', icon: LuMegaphone, group: 'Sales', size: 's', permission: 'leads.view',
    render: ({ data }) => (
      <div>
        <DonutChart data={data.analytics.sales.leadSources} height={190} centerLabel="leads" />
        <p className="mt-3 text-xs text-[var(--text-muted)]">Lead conversion: <b className="text-[var(--text-primary)]">{data.analytics.sales.conversionRate === null ? '—' : fmtPct(data.analytics.sales.conversionRate)}</b></p>
      </div>
    ),
  },
  {
    id: 'opps-stage', title: 'Opportunities by stage', question: 'How much value sits at each stage?', icon: LuLayers, group: 'Sales', size: 'm', permission: 'opportunities.view',
    render: ({ data }) => (
      <BarsChart data={data.analytics.sales.oppsByStage.map((s, i) => ({ ...s, fill: s.label === 'Won' ? 'var(--cat-3)' : s.label === 'Lost' ? 'var(--cat-8)' : CAT[0], i }))}
        xKey="label" colorByItem layout="horizontal" height={250} format={fmtKsh} series={[{ key: 'value', name: 'Pipeline value' }]} />
    ),
  },
  {
    id: 'quotes', title: 'Quotes sent vs accepted', question: 'Are proposals landing?', icon: LuFileText, group: 'Sales', size: 's', permission: 'quotes.view', link: { to: '/quotes', label: 'Quotes' },
    render: ({ data }) => (
      <div>
        <BarsChart data={data.analytics.sales.quoteStatus} xKey="label" height={190} series={[{ key: 'value', name: 'Quotes', color: 'var(--cat-1)' }]} />
        <p className="mt-2 text-xs text-[var(--text-muted)]">Acceptance rate: <b className="text-[var(--text-primary)]">{data.analytics.sales.quoteAcceptance === null ? '—' : fmtPct(data.analytics.sales.quoteAcceptance)}</b></p>
      </div>
    ),
  },
  {
    id: 'sales-kpis', title: 'Deal economics', question: 'How big and how fast are our deals?', icon: LuTrophy, group: 'Sales', size: 's',
    render: ({ data }) => {
      const s = data.analytics.sales;
      return (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <Metric label="Avg deal size" value={s.avgDealSize === null ? '—' : fmtKshCompact(s.avgDealSize)} />
            <Metric label="Sales cycle" value={s.salesCycleDays === null ? '—' : `${s.salesCycleDays}d`} />
            <Metric label="Win rate" value={s.winLoss.winRate === null ? '—' : fmtPct(s.winLoss.winRate)} />
            <Metric label="Conversion" value={s.conversionRate === null ? '—' : fmtPct(s.conversionRate)} />
          </div>
          <SegmentedBar data={[{ label: 'Won', value: s.winLoss.won, color: 'var(--cat-3)' }, { label: 'Lost', value: s.winLoss.lost, color: 'var(--cat-8)' }]} />
        </div>
      );
    },
  },
  {
    id: 'forecast', title: 'Revenue forecast', question: 'What will the next quarter look like?', icon: LuTelescope, group: 'Sales', size: 'l',
    render: ({ data }) => (
      <div>
        <p className="mb-2 text-sm text-[var(--text-secondary)]">
          Next 3 months: <b className="text-[var(--text-primary)]">{fmtKsh(data.analytics.sales.nextQuarterForecast)}</b>
          <span className="text-xs text-[var(--text-muted)]"> · trend of the last 5 months + probability-weighted pipeline by expected close</span>
        </p>
        <ComboChart data={data.analytics.sales.forecast} xKey="t" xFormat={monthLabel} format={fmtKsh} height={260}
          series={[{ key: 'actual', name: 'Actual', color: 'var(--cat-1)' }, { key: 'pipeline', name: 'Weighted pipeline', color: 'var(--cat-7)' }, { key: 'forecast', name: 'Forecast', type: 'line', dashed: true, color: 'var(--cat-2)' }]} />
      </div>
    ),
  },
  {
    id: 'lost-reasons', title: 'Why we lose', question: 'What kills deals?', icon: LuThumbsDown, group: 'Sales', size: 's',
    render: ({ data }) => data.analytics.sales.lostReasons.length ? <RankedBars items={data.analytics.sales.lostReasons} color="var(--cat-8)" /> : <Empty icon={LuCircleCheck} title="No lost deals this period" />,
  },

  // Operations
  {
    id: 'project-timeline', title: 'Project timeline', question: 'Which deliveries are slipping?', icon: LuChartGantt, group: 'Operations', size: 'l', permission: 'client_projects.view_all', link: { to: '/client-projects', label: 'Projects' },
    render: (c) => <ProjectTimeline {...c} />,
  },
  {
    id: 'project-status', title: 'Project portfolio', question: 'Active vs completed work', icon: LuFolderKanban, group: 'Operations', size: 's', permission: 'client_projects.view_all',
    render: ({ data }) => (
      <div>
        <DonutChart data={data.projectsByStatus.map((p) => ({ label: titleCase(p.status), value: p.value }))} height={190} centerLabel="projects" />
        <p className="mt-3 text-xs text-[var(--text-muted)]">On-time delivery: <b className="text-[var(--text-primary)]">{data.analytics.operations.onTimeRate === null ? '—' : fmtPct(data.analytics.operations.onTimeRate)}</b></p>
      </div>
    ),
  },
  {
    id: 'progress-bands', title: 'Completion distribution', question: 'How far along are active projects?', icon: LuChartBar, group: 'Operations', size: 's', permission: 'client_projects.view_all',
    render: ({ data }) => <BarsChart data={data.analytics.operations.progressBands} xKey="label" height={210} series={[{ key: 'value', name: 'Projects', color: 'var(--cat-1)' }]} />,
  },
  {
    id: 'milestones', title: 'Milestones', question: 'Completed vs pending milestones', icon: LuFlag, group: 'Operations', size: 's', permission: 'client_projects.view_all',
    render: ({ data }) => <DonutChart data={data.analytics.operations.milestones} height={190} centerLabel="milestones" />,
  },
  {
    id: 'deadlines', title: 'Upcoming deadlines', question: 'What is due in the next 14 days?', icon: LuCalendarClock, group: 'Operations', size: 's', permission: 'client_projects.view_all',
    render: ({ data }) =>
      data.upcomingDeadlines.length ? (
        <ul className="space-y-1">
          {data.upcomingDeadlines.map((p) => (
            <li key={p.id}>
              <Link to={p.to} className="flex min-h-11 items-center gap-3 rounded-md px-1 py-1.5 hover:bg-[var(--surface-hover)]">
                <ProgressRing value={p.progress} size={34} stroke={4} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{p.title}</span>
                  <span className="block truncate text-xs text-[var(--text-muted)]">{formatDate(p.dueAt)}{p.owner ? ` · ${p.owner}` : ''}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <Empty icon={LuCalendarClock} title="Nothing due in the next two weeks" />,
  },
  {
    id: 'bookings-trend', title: 'Bookings trend', question: 'Is demand rising?', icon: LuCalendarCheck, group: 'Operations', size: 'm', permission: 'bookings.view_all', link: { to: '/bookings', label: 'Bookings' },
    render: ({ data, compare }) => (
      <TrendChart data={data.analytics.operations.bookingsSeries} xKey="t" xFormat={(v) => bucketLabel(v, data.window.bucket)} height={250}
        series={[{ key: 'bookings', name: 'Bookings', color: 'var(--cat-4)' }, ...(compare ? [{ key: 'previous', name: 'Previous period', dashed: true, color: 'var(--cat-other)' }] : [])]} />
    ),
  },
  {
    id: 'booking-status', title: 'Booking status', question: 'Where are bookings in the process?', icon: LuChartPie, group: 'Operations', size: 's', permission: 'bookings.view_all',
    render: ({ data }) => <DonutChart data={data.analytics.operations.bookingStatus} height={190} centerLabel="bookings" />,
  },
  {
    id: 'demand-heatmap', title: 'Demand heatmap', question: 'When do clients reach out?', icon: LuGrid3X3, group: 'Operations', size: 'l',
    render: ({ data }) => {
      const h = data.analytics.operations.heatmap;
      return h.values.flat().some((v) => v > 0) ? (
        <div>
          <p className="mb-3 text-xs text-[var(--text-muted)]">New bookings and leads by weekday and hour (last 90 days minimum).</p>
          <Heatmap rows={h.rows} cols={h.cols} values={h.values} cellLabel={(r, c) => `${r} ${c}:00`} />
        </div>
      ) : <ChartEmpty height={200}>No bookings or leads recorded yet</ChartEmpty>;
    },
  },
  {
    id: 'workload', title: 'Team workload', question: 'Who is overloaded?', icon: LuScale, group: 'Operations', size: 'm', permission: 'staff.view',
    render: ({ data }) =>
      data.analytics.operations.workload.length ? (
        <BarsChart data={data.analytics.operations.workload.map((w) => { const [f, l] = w.name.split(' '); return { ...w, name: l ? `${f} ${l[0]}.` : f }; })} xKey="name" layout="horizontal" stacked height={Math.max(200, data.analytics.operations.workload.length * 34)}
          series={[{ key: 'projects', name: 'Projects' }, { key: 'bookings', name: 'Bookings' }, { key: 'leads', name: 'Leads' }, { key: 'tickets', name: 'Tickets' }]} />
      ) : <Empty icon={LuUsers} title="No open assignments" />,
  },
  {
    id: 'recent-bookings', title: 'Recent bookings', question: 'What came in lately?', icon: LuCalendarCheck, group: 'Operations', size: 's', permission: 'bookings.view_all', link: { to: '/bookings', label: 'All bookings' },
    render: ({ data }) =>
      data.recentBookings.length ? (
        <ul className="divide-y divide-[var(--border-light)]">
          {data.recentBookings.map((b) => (
            <li key={b.id}>
              <Link to={`/bookings?focus=${encodeURIComponent(b.id)}`} className="flex min-h-11 items-center gap-3 py-2 hover:text-[var(--color-primary)]">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{b.title}</span>
                  <span className="block truncate text-xs text-[var(--text-muted)]">{[b.reference, b.client, formatDate(b.createdAt)].filter(Boolean).join(' · ')}</span>
                </span>
                <span className="shrink-0 rounded-full bg-[var(--surface-hover)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">{titleCase(b.status)}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <Empty icon={LuCalendarCheck} title="No bookings yet" />,
  },

  // People
  {
    id: 'headcount', title: 'Headcount', question: 'How is the team structured?', icon: LuBuilding2, group: 'People', size: 's', permission: 'staff.view', link: { to: '/staff', label: 'Staff' },
    render: ({ data }) => <DonutChart data={data.analytics.people.headcountByDept} height={190} centerLabel="staff" centerValue={String(data.analytics.people.headcount)} />,
  },
  {
    id: 'attendance', title: 'Attendance (14 days)', question: 'Is the team showing up?', icon: LuUserCheck, group: 'People', size: 'm', permission: 'attendance.record', link: { to: '/attendance', label: 'Attendance' },
    render: ({ data }) => {
      const p = data.analytics.people;
      return (
        <div>
          <div className="mb-3 grid grid-cols-4 gap-2">
            <Metric label="Present" value={p.today?.present ?? 0} />
            <Metric label="Remote" value={p.today?.remote ?? 0} />
            <Metric label="On leave" value={p.today?.leave ?? 0} />
            <Metric label="Absenteeism" value={p.absenteeismRate === null ? '—' : fmtPct(p.absenteeismRate)} />
          </div>
          <BarsChart data={p.attendanceSeries} xKey="t" xFormat={dayLabel} stacked height={210}
            series={[{ key: 'present', name: 'Present', color: 'var(--cat-3)' }, { key: 'remote', name: 'Remote', color: 'var(--cat-1)' }, { key: 'leave', name: 'Leave', color: 'var(--cat-4)' }, { key: 'absent', name: 'Absent', color: 'var(--cat-8)' }]} />
        </div>
      );
    },
  },
  {
    id: 'payroll', title: 'Payroll overview', question: 'What does the team cost?', icon: LuBanknote, group: 'People', size: 'm', permission: 'payroll.view', link: { to: '/payroll', label: 'Payroll' },
    render: ({ data }) => (
      <BarsChart data={data.analytics.people.payroll} xKey="t" xFormat={monthLabel} format={fmtKsh} height={240}
        series={[{ key: 'gross', name: 'Gross', color: 'var(--cat-1)' }, { key: 'net', name: 'Net', color: 'var(--cat-3)' }]} />
    ),
  },
  {
    id: 'leave', title: 'Leave & staff events', question: 'Who is away soon?', icon: LuPlane, group: 'People', size: 's', permission: 'leave.request', link: { to: '/leave-requests', label: 'Leave' },
    render: ({ data }) => {
      const p = data.analytics.people;
      return (
        <div>
          <p className="mb-2 text-sm"><b className="tabular-nums">{p.leavePending}</b> <span className="text-[var(--text-muted)]">request{p.leavePending === 1 ? '' : 's'} awaiting approval</span></p>
          {p.upcomingLeave.length ? (
            <ul className="space-y-1.5">
              {p.upcomingLeave.map((l) => (
                <li key={l.id} className="flex items-center gap-3 rounded-md border border-[var(--border-light)] px-2.5 py-2">
                  <LuPlane className="size-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{l.name}</span>
                    <span className="block text-xs text-[var(--text-muted)]">{l.type} · {formatDate(l.start)} – {formatDate(l.end)}</span>
                  </span>
                  <span className="text-[11px] font-medium capitalize" style={{ color: l.status === 'approved' ? 'var(--success-fg)' : 'var(--warning-fg)' }}>{l.status}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-[var(--text-muted)]">No leave in the next 30 days.</p>}
        </div>
      );
    },
  },

  // Clients
  {
    id: 'client-growth', title: 'New vs returning clients', question: 'Are we keeping clients and winning new ones?', icon: LuUserPlus, group: 'Clients', size: 'm',
    render: ({ data }) => (
      <BarsChart data={data.analytics.clients.clientMix} xKey="t" xFormat={(v) => bucketLabel(v, data.window.bucket)} stacked height={250}
        series={[{ key: 'new', name: 'New paying', color: 'var(--cat-3)' }, { key: 'returning', name: 'Returning', color: 'var(--cat-1)' }]} />
    ),
  },
  {
    id: 'retention', title: 'Retention & churn', question: 'Are clients staying?', icon: LuRepeat, group: 'Clients', size: 's',
    render: ({ data }) => {
      const c = data.analytics.clients;
      return (
        <div>
          <RadialBars height={200} data={[
            { label: 'Retention', value: c.retentionRate ?? 0 },
            { label: 'Collection', value: data.analytics.finance.collectionRate ?? 0 },
            { label: 'On-time delivery', value: data.analytics.operations.onTimeRate ?? 0 },
          ]} />
          <p className="mt-2 text-xs text-[var(--text-muted)]">Churn: <b className="text-[var(--text-primary)]">{c.churnRate === null ? '—' : fmtPct(c.churnRate)}</b> · {c.total.toLocaleString('en-KE')} clients total</p>
        </div>
      );
    },
  },
  {
    id: 'client-bubbles', title: 'Client value map', question: 'Which clients buy most, most often?', icon: LuChartScatter, group: 'Clients', size: 'm', permission: 'payments.view_all',
    render: ({ data }) => <BubbleChart data={data.analytics.clients.bubbles} xName="Bookings" yName="Revenue" zName="Projects" yFormat={fmtKsh} height={270} />,
  },
  {
    id: 'support', title: 'Support performance', question: 'Are we resolving tickets fast enough?', icon: LuLifeBuoy, group: 'Clients', size: 'm', permission: 'support_tickets.view', link: { to: '/support-tickets', label: 'Tickets' },
    render: ({ data }) => {
      const s = data.analytics.clients.support;
      return (
        <div>
          <div className="mb-3 grid grid-cols-3 gap-2">
            <Metric label="Avg resolution" value={s.avgResolutionHours === null ? '—' : `${s.avgResolutionHours}h`} />
            <Metric label="Past SLA" value={<span style={{ color: s.slaBreaches ? 'var(--danger-fg)' : undefined }}>{s.slaBreaches}</span>} />
            <Metric label="Total" value={s.byStatus.reduce((a, b) => a + b.value, 0)} />
          </div>
          <LineTrend data={s.series} xKey="t" xFormat={(v) => bucketLabel(v, data.window.bucket)} height={200}
            series={[{ key: 'opened', name: 'Opened', color: 'var(--cat-2)' }, { key: 'resolved', name: 'Resolved', color: 'var(--cat-3)' }]} />
        </div>
      );
    },
  },
  {
    id: 'satisfaction', title: 'Client satisfaction', question: 'Are clients happy?', icon: LuStar, group: 'Clients', size: 's', link: { to: '/testimonials', label: 'Reviews' },
    render: ({ data }) => {
      const s = data.analytics.clients.satisfaction;
      return s.responses ? (
        <div>
          <div className="mb-3 flex items-baseline gap-2">
            <span className="text-3xl font-semibold tabular-nums">{s.avgRating?.toFixed(1)}</span>
            <span className="flex text-[var(--cat-4)]">{Array.from({ length: 5 }, (_, i) => <LuStar key={i} className="size-4" fill={i < Math.round(s.avgRating ?? 0) ? 'currentColor' : 'none'} aria-hidden="true" />)}</span>
            <span className="text-xs text-[var(--text-muted)]">{s.responses} reviews</span>
          </div>
          <RankedBars items={s.ratingDist} color="var(--cat-4)" />
        </div>
      ) : <Empty icon={LuStar} title="No confirmed reviews yet" to="/testimonials" cta="Moderate reviews" />;
    },
  },
  {
    id: 'renewals', title: 'Renewals due', question: 'Which contracts renew in 90 days?', icon: LuRepeat, group: 'Clients', size: 's', permission: 'client_projects.view_all', link: { to: '/renewals', label: 'Renewals' },
    render: ({ data }) =>
      data.analytics.clients.renewalsDue.length ? (
        <ul className="space-y-1">
          {data.analytics.clients.renewalsDue.map((r) => (
            <li key={r.id} className="flex items-center gap-3 rounded-md px-1 py-2">
              <LuClock className="size-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{r.title}</span>
                <span className="block truncate text-xs text-[var(--text-muted)]">{r.client ?? 'Client'} · {formatDate(r.due)}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : <Empty icon={LuRepeat} title="No renewals in the next 90 days" />,
  },
];

export const WIDGET_MAP = new Map(WIDGETS.map((w) => [w.id, w]));

export interface Profile { id: string; label: string; icon: IconType; widgets: [string, WidgetSize?][] }

export const PROFILES: Profile[] = [
  {
    id: 'executive', label: 'Executive', icon: LuCrown,
    widgets: [['kpis'], ['pulse'], ['revenue-trend', 'l'], ['attention', 's'], ['briefing', 'm'], ['health', 'm'], ['targets'], ['pnl', 'l'], ['funnel', 's'],
      ['forecast', 'l'], ['revenue-mix', 's'], ['project-timeline', 'l'], ['anomalies', 's'], ['cashflow', 'm'], ['client-growth', 'm'], ['workload', 'm'], ['activity', 'm'], ['demand-heatmap', 'full']],
  },
  {
    id: 'finance', label: 'Finance', icon: LuWallet,
    widgets: [['kpis'], ['pnl', 'l'], ['finance-snapshot', 's'], ['cashflow', 'm'], ['aging', 'm'], ['revenue-trend', 'l'], ['payment-status', 's'], ['revenue-mix', 'm'],
      ['revenue-type', 's'], ['top-clients', 's'], ['forecast', 'full']],
  },
  {
    id: 'sales', label: 'Sales', icon: LuTarget,
    widgets: [['pulse'], ['funnel', 'm'], ['flow', 'm'], ['leads-trend', 'm'], ['lead-sources', 's'], ['sales-kpis', 's'], ['opps-stage', 'm'], ['quotes', 's'],
      ['lost-reasons', 's'], ['forecast', 'l'], ['top-clients', 's']],
  },
  {
    id: 'operations', label: 'Operations', icon: LuFolderKanban,
    widgets: [['attention', 's'], ['project-timeline', 'l'], ['project-status', 's'], ['progress-bands', 's'], ['milestones', 's'], ['deadlines', 's'], ['bookings-trend', 'm'],
      ['booking-status', 's'], ['workload', 'm'], ['recent-bookings', 's'], ['demand-heatmap', 'full']],
  },
  {
    id: 'people', label: 'People', icon: LuUsers,
    widgets: [['headcount', 's'], ['attendance', 'l'], ['payroll', 'm'], ['leave', 'm'], ['workload', 'full']],
  },
  {
    id: 'clients', label: 'Clients', icon: LuStar,
    widgets: [['client-growth', 'm'], ['retention', 's'], ['satisfaction', 's'], ['client-bubbles', 'm'], ['support', 'm'], ['top-clients', 's'], ['renewals', 's'], ['recent-bookings', 's']],
  },
];
