import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { LuChevronRight, LuGitCompareArrows } from 'react-icons/lu';
import { apiFetch } from '@/lib/adminApi';
import { useEffectiveAccess } from '@/lib/permissions';
import { Alert } from '@/components/ui';
import type { Executive, Range } from './types';
import { WIDGET_MAP, type WidgetSize } from './widgets';

const RANGES: { id: Range; label: string; compare: string }[] = [
  { id: '7d', label: '7D', compare: 'vs previous 7 days' },
  { id: '30d', label: '30D', compare: 'vs previous 30 days' },
  { id: 'quarter', label: 'QTR', compare: 'vs previous quarter' },
  { id: 'year', label: '1Y', compare: 'vs previous 12 months' },
];

const SIZE_CLASS: Record<WidgetSize, string> = {
  s: 'lg:col-span-1 xl:col-span-4',
  m: 'lg:col-span-1 xl:col-span-6',
  l: 'lg:col-span-2 xl:col-span-8',
  full: 'lg:col-span-2 xl:col-span-12',
};

/**
 * Embeds a set of Command Center widgets in any module page (Finance,
 * Reports, …) so analytics live where the work happens. Admin-only data;
 * renders nothing for profiles without executive access.
 */
export function WidgetBoard({
  widgets, title, subtitle, defaultRange = '30d', dashboardView,
}: {
  widgets: [string, WidgetSize?][];
  title?: string;
  subtitle?: string;
  defaultRange?: Range;
  /** Link to the full Command Center view, e.g. 'finance'. */
  dashboardView?: string;
}) {
  const { access, loading: accessLoading, can, isSuperAdmin } = useEffectiveAccess();
  const isExecutive = isSuperAdmin || access?.systemRole === 'ADMIN';
  const [range, setRange] = useState<Range>(defaultRange);
  const [compare, setCompare] = useState(true);
  const [data, setData] = useState<Executive | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const req = useRef(0);

  const load = useCallback(async () => {
    const id = ++req.current;
    setLoading(true);
    setError(null);
    try {
      const json = (await apiFetch(`/v1/admin/dashboard/executive?range=${range}`)) as Executive;
      if (id === req.current) setData(json);
    } catch (e) {
      if (id === req.current) setError((e as Error).message || 'Analytics unavailable');
    } finally {
      if (id === req.current) setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    if (!accessLoading && isExecutive) void load();
  }, [accessLoading, isExecutive, load]);

  if (accessLoading || !isExecutive) return null;
  const meta = RANGES.find((r) => r.id === range) ?? RANGES[1];
  const items = widgets.filter(([id]) => {
    const def = WIDGET_MAP.get(id);
    return def && (!def.permission || can(def.permission));
  });

  return (
    <section className="space-y-4" aria-label={title ?? 'Analytics'}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          {title ? <h2 className="text-base font-semibold">{title}</h2> : null}
          {subtitle ? <p className="text-sm text-[var(--text-muted)]">{subtitle}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="radiogroup" aria-label="Analytics range" className="flex rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5">
            {RANGES.map((r) => (
              <button key={r.id} type="button" role="radio" aria-checked={range === r.id} onClick={() => setRange(r.id)}
                className={`min-h-8 rounded-md px-2.5 text-xs font-medium ${range === r.id ? 'bg-[var(--color-primary)] text-white' : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]'}`}>
                {r.label}
              </button>
            ))}
          </div>
          <button type="button" role="switch" aria-checked={compare} onClick={() => setCompare(!compare)} title="Overlay the previous period"
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium ${compare ? 'border-[var(--info-border)] bg-[var(--info-bg)] text-[var(--info-fg)]' : 'border-[var(--border)] text-[var(--text-secondary)]'}`}>
            <LuGitCompareArrows className="size-3.5" aria-hidden="true" /> Compare
          </button>
          {dashboardView ? (
            <Link to={`/?view=${dashboardView}`} className="inline-flex min-h-9 items-center gap-1 text-xs font-medium text-[var(--color-primary)] hover:underline">
              Full dashboard <LuChevronRight className="size-3.5" aria-hidden="true" />
            </Link>
          ) : null}
        </div>
      </div>
      {error ? <Alert tone="warning" onRetry={() => void load()}>{error}</Alert> : null}
      <div className={`grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-12 ${loading && data ? 'opacity-70' : ''}`}>
        {items.map(([id, size]) => {
          const def = WIDGET_MAP.get(id)!;
          const Icon = def.icon;
          const s = size ?? def.size;
          const strip = id === 'kpis' || id === 'pulse';
          return (
            <section key={id} className={`min-w-0 ${SIZE_CLASS[s]} ${strip ? '' : 'rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5'}`}>
              {!strip ? (
                <header className="mb-4 flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-[var(--info-bg)] text-[var(--info-fg)]">
                      <Icon className="size-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold">{def.title}</h3>
                      <p className="text-xs text-[var(--text-muted)]">{def.question}</p>
                    </div>
                  </div>
                  {def.link ? (
                    <Link to={def.link.to} className="inline-flex shrink-0 items-center gap-0.5 text-xs font-medium text-[var(--color-primary)] hover:underline">
                      {def.link.label} <LuChevronRight className="size-3.5" aria-hidden="true" />
                    </Link>
                  ) : null}
                </header>
              ) : null}
              {data ? def.render({ data, range, compare, compareLabel: meta.compare, can }) : <div className="skeleton h-52 w-full" />}
            </section>
          );
        })}
      </div>
    </section>
  );
}
