import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  LuRefreshCw, LuDownload, LuSlidersHorizontal, LuCheck, LuRotateCcw, LuPlus, LuGripVertical, LuEyeOff,
  LuArrowUp, LuArrowDown, LuChevronRight, LuGoal, LuPrinter, LuFileSpreadsheet, LuUsers, LuGitCompareArrows,
} from 'react-icons/lu';
import { apiFetch } from '@/lib/adminApi';
import { formatDate } from '@/lib/format';
import { useEffectiveAccess } from '@/lib/permissions';
import { Alert, Button, EmptyState, Field, Modal, inputClass } from '@/components';
import { DASHBOARD_ENDPOINTS } from './dashboardEndpoints';
import type { Executive, Range } from './executive/types';
import { PROFILES, WIDGETS, WIDGET_MAP, type WidgetDef, type WidgetSize, type WidgetGroup } from './executive/widgets';

/**
 * Executive Command Center (Dashboard 2.0).
 *
 * A widget engine over one analytics payload: role profiles choose the
 * default arrangement, and every user can reorder (drag or keyboard), resize,
 * hide and add widgets. Layouts persist per profile locally and to the
 * account on save. Widgets self-gate on effective permissions.
 */

const RANGES: { id: Range; label: string; compare: string }[] = [
  { id: 'today', label: 'Today', compare: 'vs same time yesterday' },
  { id: '7d', label: '7D', compare: 'vs previous 7 days' },
  { id: '30d', label: '30D', compare: 'vs previous 30 days' },
  { id: 'quarter', label: 'Quarter', compare: 'vs previous quarter' },
  { id: 'year', label: 'Year', compare: 'vs previous 12 months' },
];

const SIZE_CLASS: Record<WidgetSize, string> = {
  s: 'lg:col-span-1 xl:col-span-4',
  m: 'lg:col-span-1 xl:col-span-6',
  l: 'lg:col-span-2 xl:col-span-8',
  full: 'lg:col-span-2 xl:col-span-12',
};
const SIZE_LABEL: Record<WidgetSize, string> = { s: 'Small', m: 'Medium', l: 'Large', full: 'Full width' };

interface LayoutItem { id: string; size: WidgetSize; hidden?: boolean }
interface Layout { profile: string; widgets: LayoutItem[] }

const storageKey = (profile: string) => `angisoft-dash-layout:${profile}`;

function defaultLayout(profileId: string): Layout {
  const p = PROFILES.find((x) => x.id === profileId) ?? PROFILES[0];
  return { profile: p.id, widgets: p.widgets.map(([id, size]) => ({ id, size: size ?? WIDGET_MAP.get(id)?.size ?? 'm' })) };
}

function loadLocal(profile: string): Layout | null {
  try {
    const raw = localStorage.getItem(storageKey(profile));
    const parsed = raw ? (JSON.parse(raw) as Layout) : null;
    return parsed && Array.isArray(parsed.widgets) ? { ...parsed, widgets: parsed.widgets.filter((w) => WIDGET_MAP.has(w.id)) } : null;
  } catch {
    return null;
  }
}

function downloadCsv(data: Executive) {
  const a = data.analytics;
  const rows: (string | number | null)[][] = [
    ['AngiSoft Command Center', data.range, data.generatedAt],
    [],
    ['Metric', 'Current', 'Previous', 'Change %'],
    ...(['revenue', 'newClients', 'newLeads', 'bookings', 'expenses'] as const).map((k) => [k, data.kpis[k].value, data.kpis[k].previous, data.kpis[k].changePct]),
    ['profit', a.finance.totals.profit, '', ''],
    ['margin %', a.finance.totals.margin, '', ''],
    ['weightedPipeline', data.kpis.pipeline.weighted, '', ''],
    ['receivables', data.finance.receivables, '', ''],
    ['healthScore', a.healthScore ?? 'n/a', '', ''],
    ['forecastNext3Months', a.sales.nextQuarterForecast, '', ''],
    [],
    ['Period', 'Revenue', 'Costs', 'Profit', 'Previous revenue'],
    ...a.finance.pnl.map((p) => [p.t, p.revenue, p.expenses, p.profit, p.previousRevenue]),
    [],
    ['Target', 'Actual', 'Goal'],
    ...a.targetProgress.map((t) => [t.label, t.actual, t.target]),
  ];
  const csv = rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  Object.assign(document.createElement('a'), { href: url, download: `command-center-${data.range}-${data.generatedAt.slice(0, 10)}.csv` }).click();
  URL.revokeObjectURL(url);
}

function Skeleton() {
  return (
    <div aria-busy="true" aria-label="Loading dashboard" className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      {[12, 8, 4, 6, 6, 4, 4, 4].map((span, i) => (
        <div key={i} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 xl:[grid-column:span_var(--s)/span_var(--s)]" style={{ ['--s' as string]: span }}>
          <div className="skeleton h-4 w-40" />
          <div className="skeleton mt-2 h-3 w-56" />
          <div className="skeleton mt-5 h-40 w-full" />
        </div>
      ))}
    </div>
  );
}

function TargetsModal({ targets, onClose, onSaved }: { targets: Record<string, number>; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(targets).map(([k, v]) => [k, String(v)])));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fields: [string, string, string][] = [
    ['monthlyRevenue', 'Monthly revenue (KSh)', 'Drives the revenue gauge and target pace line'],
    ['monthlyNewClients', 'New clients per month', ''],
    ['monthlyLeads', 'New leads per month', ''],
    ['winRate', 'Win rate (%)', 'Share of closed deals won'],
    ['onTimeDelivery', 'On-time delivery (%)', ''],
    ['collectionRate', 'Collection rate (%)', 'Invoiced amount collected'],
  ];
  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await apiFetch('/v1/admin/dashboard/targets', { method: 'PUT', body: Object.fromEntries(Object.entries(form).map(([k, v]) => [k, Number(v)])) });
      onSaved();
      onClose();
    } catch (e) {
      setError((e as Error).message || 'Could not save targets');
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal title="Company targets" description="Goals the gauges, pace lines and health score measure against." icon={LuGoal} onClose={onClose}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={saving} onClick={() => void save()}>Save targets</Button></>}>
      {error ? <Alert tone="danger" className="mb-4">{error}</Alert> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        {fields.map(([k, label, hint]) => (
          <Field key={k} label={label} hint={hint || undefined}>
            <input type="number" min={0} className={inputClass} value={form[k] ?? ''} onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))} />
          </Field>
        ))}
      </div>
    </Modal>
  );
}

function CatalogueModal({ layout, onToggle, onClose, can }: { layout: Layout; onToggle: (id: string) => void; onClose: () => void; can: (p: string) => boolean }) {
  const groups = useMemo(() => {
    const m = new Map<WidgetGroup, WidgetDef[]>();
    WIDGETS.filter((w) => !w.permission || can(w.permission)).forEach((w) => m.set(w.group, [...(m.get(w.group) ?? []), w]));
    return [...m.entries()];
  }, [can]);
  const shown = new Set(layout.widgets.filter((w) => !w.hidden).map((w) => w.id));
  return (
    <Modal title="Add or remove widgets" description={`${shown.size} of ${WIDGETS.length} widgets on this dashboard`} icon={LuPlus} size="lg" onClose={onClose}
      footer={<Button onClick={onClose} icon={LuCheck}>Done</Button>}>
      <div className="space-y-6">
        {groups.map(([group, items]) => (
          <section key={group}>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">{group}</h3>
            <div className="grid gap-2 sm:grid-cols-2">
              {items.map((w) => {
                const on = shown.has(w.id);
                const Icon = w.icon;
                return (
                  <button key={w.id} type="button" onClick={() => onToggle(w.id)} aria-pressed={on}
                    className={`flex min-h-14 items-start gap-3 rounded-lg border p-3 text-left transition-colors ${on ? 'border-[var(--info-border)] bg-[var(--info-bg)]/60' : 'border-[var(--border)] hover:bg-[var(--surface-hover)]'}`}>
                    <span className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md ${on ? 'bg-[var(--color-primary)] text-white' : 'bg-[var(--surface-hover)] text-[var(--text-muted)]'}`}>
                      {on ? <LuCheck className="size-4" aria-hidden="true" /> : <Icon className="size-4" aria-hidden="true" />}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{w.title}</span>
                      <span className="block text-xs text-[var(--text-muted)]">{w.question}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </Modal>
  );
}

export function EnhancedAdminDashboard() {
  const { access, loading: accessLoading, error: accessError, can, isSuperAdmin, refresh: refreshAccess } = useEffectiveAccess();
  const [params, setParams] = useSearchParams();
  const range = (RANGES.find((r) => r.id === params.get('range'))?.id ?? '30d') as Range;
  const profileId = PROFILES.find((p) => p.id === params.get('view'))?.id ?? 'executive';
  const rangeMeta = RANGES.find((r) => r.id === range)!;
  const [compare, setCompare] = useState(() => localStorage.getItem('angisoft-dash-compare') !== '0');
  const [data, setData] = useState<Executive | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [layout, setLayout] = useState<Layout>(() => loadLocal(profileId) ?? defaultLayout(profileId));
  const [editing, setEditing] = useState(false);
  const [catalogue, setCatalogue] = useState(false);
  const [targetsOpen, setTargetsOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const dragId = useRef<string | null>(null);
  const reqId = useRef(0);

  const isExecutive = isSuperAdmin || access?.systemRole === 'ADMIN';

  const load = useCallback(async (fresh = false) => {
    const id = ++reqId.current;
    setLoading(true);
    setError(null);
    try {
      const json = (await apiFetch(`${DASHBOARD_ENDPOINTS.admin.executive}?range=${range}${fresh ? '&fresh=1' : ''}`)) as Executive;
      if (id === reqId.current) setData(json);
    } catch (e) {
      if (id === reqId.current) setError((e as Error).message || 'Failed to load dashboard');
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    if (accessLoading || !isExecutive) return;
    void load();
  }, [accessLoading, isExecutive, load]);

  useEffect(() => {
    if (accessLoading || !isExecutive) return;

    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    const interval = window.setInterval(refreshWhenVisible, 30_000);
    document.addEventListener('visibilitychange', refreshWhenVisible);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [accessLoading, isExecutive, load]);

  // Profile switch: local layout → server layout (if it is for this profile) → default.
  useEffect(() => {
    const local = loadLocal(profileId);
    setLayout(local ?? defaultLayout(profileId));
    if (local || !isExecutive) return;
    apiFetch('/v1/admin/dashboard/layout')
      .then((json) => {
        const srv = json as Layout | null;
        if (srv && srv.profile === profileId && Array.isArray(srv.widgets)) {
          setLayout({ profile: profileId, widgets: srv.widgets.filter((w) => WIDGET_MAP.has(w.id)) as LayoutItem[] });
        }
      })
      .catch(() => {});
  }, [profileId, isExecutive]);

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value === null) next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
  };

  const update = (fn: (l: Layout) => Layout) => setLayout((cur) => {
    const next = fn(cur);
    localStorage.setItem(storageKey(next.profile), JSON.stringify(next));
    return next;
  });

  const move = (id: string, dir: -1 | 1) => update((l) => {
    const list = [...l.widgets];
    const i = list.findIndex((w) => w.id === id);
    let j = i + dir;
    while (j >= 0 && j < list.length && list[j].hidden) j += dir;
    if (i < 0 || j < 0 || j >= list.length) return l;
    [list[i], list[j]] = [list[j], list[i]];
    return { ...l, widgets: list };
  });
  const dropOn = (targetId: string) => update((l) => {
    const from = dragId.current;
    if (!from || from === targetId) return l;
    const list = [...l.widgets];
    const item = list.splice(list.findIndex((w) => w.id === from), 1)[0];
    list.splice(list.findIndex((w) => w.id === targetId), 0, item);
    return { ...l, widgets: list };
  });
  const toggle = (id: string) => update((l) => {
    const existing = l.widgets.find((w) => w.id === id);
    if (!existing) return { ...l, widgets: [...l.widgets, { id, size: WIDGET_MAP.get(id)?.size ?? 'm' }] };
    return { ...l, widgets: l.widgets.map((w) => (w.id === id ? { ...w, hidden: !w.hidden } : w)) };
  });
  const resize = (id: string, size: WidgetSize) => update((l) => ({ ...l, widgets: l.widgets.map((w) => (w.id === id ? { ...w, size } : w)) }));
  const reset = () => {
    localStorage.removeItem(storageKey(profileId));
    setLayout(defaultLayout(profileId));
  };
  const finishEditing = async () => {
    setEditing(false);
    setSaveState('saving');
    try {
      await apiFetch('/v1/admin/dashboard/layout', { method: 'PUT', body: layout });
      setSaveState('saved');
      window.setTimeout(() => setSaveState('idle'), 2500);
    } catch {
      setSaveState('idle');
    }
  };

  if (accessLoading) return <Skeleton />;

  if (!access && accessError) {
    return (
      <div className="mx-auto max-w-lg py-16">
        <EmptyState icon={LuUsers} title="We couldn’t verify your access"
          description="Your account’s permissions could not be loaded. Retry the check or sign in again."
          action={<button type="button" onClick={() => void refreshAccess()} className="inline-flex min-h-10 items-center rounded-lg bg-[var(--color-primary)] px-4 font-medium text-white hover:opacity-90">Retry access check</button>} />
      </div>
    );
  }

  if (!isExecutive) {
    return (
      <div className="mx-auto max-w-lg py-16">
        <EmptyState icon={LuUsers} title="The Command Center is for company administrators"
          description="Your work, assignments and approvals live in your workspace."
          action={<Link to="/workspace" className="inline-flex min-h-10 items-center gap-1 font-medium text-[var(--color-primary)] hover:underline">Go to my workspace <LuChevronRight className="size-4" aria-hidden="true" /></Link>} />
      </div>
    );
  }

  const visible = layout.widgets.filter((w) => {
    const def = WIDGET_MAP.get(w.id);
    return def && !w.hidden && (!def.permission || can(def.permission));
  });
  const profile = PROFILES.find((p) => p.id === profileId)!;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div className="min-w-0">
          <div className="mb-0.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">Executive Command Center</div>
          <h1 className="text-balance text-2xl font-semibold tracking-tight sm:text-3xl">
            {profile.id === 'executive' ? 'Company overview' : `${profile.label} dashboard`}
          </h1>
          <p className="mt-1 text-pretty text-sm text-[var(--text-muted)]">
            {data ? `${formatDate(data.window.start)} – ${formatDate(data.window.end)} · ${rangeMeta.compare}` : 'Real-time business intelligence'}
            {data ? <span className="hidden sm:inline"> · updated {new Date(data.generatedAt).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' })}</span> : null}
          </p>
        </div>
        <div className="no-print flex flex-wrap items-center gap-2">
          <div role="radiogroup" aria-label="Date range" className="flex rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5 shadow-sm">
            {RANGES.map((r) => (
              <button key={r.id} type="button" role="radio" aria-checked={range === r.id} onClick={() => setParam('range', r.id === '30d' ? null : r.id)}
                className={`min-h-9 rounded-md px-3 text-sm transition-colors ${range === r.id ? 'bg-[var(--color-primary)] font-medium text-white shadow-sm' : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'}`}>
                {r.label}
              </button>
            ))}
          </div>
          <button type="button" role="switch" aria-checked={compare} title="Overlay the previous period on trend charts"
            onClick={() => { setCompare(!compare); localStorage.setItem('angisoft-dash-compare', compare ? '0' : '1'); }}
            className={`inline-flex min-h-10 items-center gap-2 rounded-lg border px-3 text-sm shadow-sm transition-colors ${compare ? 'border-[var(--info-border)] bg-[var(--info-bg)] text-[var(--info-fg)]' : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)]'}`}>
            <LuGitCompareArrows className="size-4" aria-hidden="true" /> Compare
          </button>
          <Button variant="secondary" icon={LuRefreshCw} onClick={() => void load(true)} loading={loading} aria-label="Refresh" title="Refresh (bypass cache)" />
          <div className="relative">
            <Button variant="secondary" icon={LuDownload} onClick={() => setExportOpen((v) => !v)} disabled={!data}>Export</Button>
            {exportOpen && data ? (
              <div className="absolute right-0 z-30 mt-1 w-52 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-1 shadow-xl animate-pop-in" onMouseLeave={() => setExportOpen(false)}>
                <button type="button" onClick={() => { downloadCsv(data); setExportOpen(false); }} className="flex min-h-10 w-full items-center gap-2 rounded-md px-3 text-sm hover:bg-[var(--surface-hover)]">
                  <LuFileSpreadsheet className="size-4" aria-hidden="true" /> Data (CSV)
                </button>
                <button type="button" onClick={() => { setExportOpen(false); window.setTimeout(() => window.print(), 50); }} className="flex min-h-10 w-full items-center gap-2 rounded-md px-3 text-sm hover:bg-[var(--surface-hover)]">
                  <LuPrinter className="size-4" aria-hidden="true" /> Report (PDF / print)
                </button>
              </div>
            ) : null}
          </div>
          {isSuperAdmin && data ? <Button variant="secondary" icon={LuGoal} onClick={() => setTargetsOpen(true)}>Targets</Button> : null}
          {editing ? (
            <Button icon={LuCheck} onClick={() => void finishEditing()}>Save layout</Button>
          ) : (
            <Button variant="secondary" icon={LuSlidersHorizontal} onClick={() => setEditing(true)}>
              {saveState === 'saved' ? 'Layout saved' : 'Customize'}
            </Button>
          )}
        </div>
      </div>

      <div role="tablist" aria-label="Dashboard view" className="no-print -mx-1 flex gap-1 overflow-x-auto px-1">
        {PROFILES.map((p) => {
          const Icon = p.icon;
          const on = p.id === profileId;
          return (
            <button key={p.id} type="button" role="tab" aria-selected={on} onClick={() => setParam('view', p.id === 'executive' ? null : p.id)}
              className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg px-3.5 text-sm transition-colors ${on ? 'bg-[var(--surface)] font-medium text-[var(--text-primary)] shadow-sm ring-1 ring-[var(--border)]' : 'text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'}`}>
              <Icon className={`size-4 ${on ? 'text-[var(--color-primary)]' : ''}`} aria-hidden="true" /> {p.label}
            </button>
          );
        })}
      </div>

      {editing ? (
        <div className="no-print flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-[var(--info-border)] bg-[var(--info-bg)]/50 px-4 py-3 text-sm animate-fade-in">
          <LuSlidersHorizontal className="size-4 text-[var(--info-fg)]" aria-hidden="true" />
          <span className="flex-1 text-[var(--text-secondary)]">Drag widgets to reorder (or use the arrows), change their size, or hide them. Changes save to your account.</span>
          <Button size="sm" variant="secondary" icon={LuPlus} onClick={() => setCatalogue(true)}>Add widgets</Button>
          <Button size="sm" variant="ghost" icon={LuRotateCcw} onClick={reset}>Reset to default</Button>
        </div>
      ) : null}

      {error ? <Alert tone="danger" title="Couldn't load the dashboard" onRetry={() => void load(true)}>{error}</Alert> : null}
      {data?.degraded?.length ? (
        <Alert tone="warning" title="Some data couldn't be loaded" onRetry={() => void load(true)}>
          {data.degraded.map((d) => d.replace(/([A-Z])/g, ' $1').toLowerCase()).join(', ')} temporarily unavailable — those figures show as empty until a refresh succeeds.
        </Alert>
      ) : null}

      {!data ? (
        loading ? <Skeleton /> : null
      ) : (
        <div className={`grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-12 ${loading ? 'opacity-70 transition-opacity' : ''}`} aria-busy={loading}>
          {visible.map((item, index) => {
            const def = WIDGET_MAP.get(item.id)!;
            const Icon = def.icon;
            const isStrip = def.id === 'kpis' || def.id === 'pulse';
            return (
              <section
                key={item.id}
                data-widget={item.id}
                draggable={editing}
                onDragStart={() => { dragId.current = item.id; }}
                onDragOver={(e) => { if (editing) e.preventDefault(); }}
                onDrop={() => dropOn(item.id)}
                className={`group/w relative flex min-w-0 flex-col animate-pop-in ${SIZE_CLASS[item.size]} ${
                  isStrip && !editing ? '' : 'rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[0_1px_2px_rgb(var(--shadow-color)/0.04)]'
                } ${editing ? 'cursor-grab outline-2 outline-dashed outline-offset-2 outline-[var(--info-border)]' : ''}`}
                style={{ animationDelay: `${Math.min(index, 10) * 30}ms` }}
              >
                {!isStrip || editing ? (
                  <header className="mb-4 flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-2.5">
                      {editing ? <LuGripVertical className="mt-1 size-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" /> : (
                        <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-[var(--info-bg)] text-[var(--info-fg)]">
                          <Icon className="size-4" aria-hidden="true" />
                        </span>
                      )}
                      <div className="min-w-0">
                        <h2 className="text-balance text-sm font-semibold">{def.title}</h2>
                        <p className="text-pretty text-xs text-[var(--text-muted)]">{def.question}</p>
                      </div>
                    </div>
                    {editing ? (
                      <div className="flex shrink-0 items-center gap-1">
                        <button type="button" onClick={() => move(item.id, -1)} aria-label={`Move ${def.title} earlier`} className="flex size-8 items-center justify-center rounded-md hover:bg-[var(--surface-hover)]"><LuArrowUp className="size-4" aria-hidden="true" /></button>
                        <button type="button" onClick={() => move(item.id, 1)} aria-label={`Move ${def.title} later`} className="flex size-8 items-center justify-center rounded-md hover:bg-[var(--surface-hover)]"><LuArrowDown className="size-4" aria-hidden="true" /></button>
                        <select value={item.size} onChange={(e) => resize(item.id, e.target.value as WidgetSize)} aria-label={`${def.title} size`}
                          className="min-h-8 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 text-xs">
                          {(Object.keys(SIZE_LABEL) as WidgetSize[]).map((s) => <option key={s} value={s}>{SIZE_LABEL[s]}</option>)}
                        </select>
                        <button type="button" onClick={() => toggle(item.id)} aria-label={`Hide ${def.title}`} className="flex size-8 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger-fg)]"><LuEyeOff className="size-4" aria-hidden="true" /></button>
                      </div>
                    ) : def.link ? (
                      <Link to={def.link.to} className="inline-flex shrink-0 items-center gap-0.5 text-xs font-medium text-[var(--color-primary)] hover:underline">
                        {def.link.label} <LuChevronRight className="size-3.5" aria-hidden="true" />
                      </Link>
                    ) : null}
                  </header>
                ) : null}
                <div className={`min-w-0 flex-1 ${editing ? 'pointer-events-none select-none opacity-80' : ''}`}>
                  {def.render({ data, range, compare, compareLabel: rangeMeta.compare, can })}
                </div>
              </section>
            );
          })}
          {visible.length === 0 ? (
            <div className="lg:col-span-2 xl:col-span-12">
              <EmptyState icon={LuPlus} title="This dashboard is empty" description="Add widgets to build your view."
                action={<Button icon={LuPlus} onClick={() => { setEditing(true); setCatalogue(true); }}>Add widgets</Button>} />
            </div>
          ) : null}
        </div>
      )}

      {data && data.nonKesCurrencies.length ? (
        <p className="text-xs text-[var(--text-muted)]">Money figures are KES. Payments in {data.nonKesCurrencies.join(', ')} are excluded — see Finance for multi-currency totals.</p>
      ) : null}

      {catalogue ? <CatalogueModal layout={layout} onToggle={toggle} onClose={() => setCatalogue(false)} can={can} /> : null}
      {targetsOpen && data ? <TargetsModal targets={data.analytics.targets} onClose={() => setTargetsOpen(false)} onSaved={() => void load()} /> : null}
    </div>
  );
}

export default EnhancedAdminDashboard;
