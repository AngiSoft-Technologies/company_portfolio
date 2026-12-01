import { Link } from 'react-router-dom';
import {
  LuKeyRound, LuLayoutGrid, LuCalendarCheck, LuContact, LuChevronRight, LuSunrise, LuSun, LuMoon, LuCircleCheck,
  LuShieldCheck, LuPlus, LuCalendarOff, LuClock,
} from 'react-icons/lu';
import { Alert, Card, EmptyState, Spinner, StatCard } from '@/components';
import { BarsChart, CAT } from '@/components/charts';
import { Badge } from '@/lib/Badge';
import { useEffectiveAccess } from '@/lib/permissions';
import { widgetCount, widgetMeta } from './widgetCatalogue';

/**
 * Unified workspace (plan Phase 1.6) — the "Staff" dashboard profile.
 *
 * Everything is derived from the versioned effective-access payload (§8):
 * widget IDs come from the server, counts are the real assignment aggregates,
 * and copy/links live in the shared `widgetCatalogue`. A granted permission
 * with zero assignments renders an explicit empty state with a "create first"
 * action — never silently hidden. No role comparisons are made here.
 */
function greeting() {
  const h = new Date().getHours();
  if (h < 12) return { text: 'Good morning', icon: LuSunrise };
  if (h < 17) return { text: 'Good afternoon', icon: LuSun };
  return { text: 'Good evening', icon: LuMoon };
}

export function Workspace() {
  const { access, loading, error, isSuperAdmin, refresh } = useEffectiveAccess();
  const grants = (access?.permissions ?? []).filter((p) => p.effect === 'GRANT');
  const widgets = access?.widgets ?? [];
  const counts = access?.assignmentCounts;
  const g = greeting();
  const GIcon = g.icon;

  const workload = widgets
    .map((id) => ({ id, meta: widgetMeta(id), count: widgetCount(id, counts) }))
    .filter((w) => typeof w.count === 'number')
    .map((w, i) => ({ label: w.meta.label.replace(/^(My|Assigned) /, ''), value: w.count as number, fill: CAT[i % CAT.length] }));
  const totalAssigned = workload.reduce((s, w) => s + w.value, 0);

  return (
    <div className="space-y-6">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8">
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--info-bg)] text-[var(--info-fg)]">
              <GIcon className="size-6" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm text-[var(--text-muted)]">{new Date().toLocaleDateString('en-KE', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
              <h1 className="text-balance text-2xl font-semibold tracking-tight sm:text-3xl">{g.text}</h1>
              <p className="mt-1 text-pretty text-sm text-[var(--text-secondary)]">
                {access
                  ? totalAssigned
                    ? `You have ${totalAssigned} assigned item${totalAssigned === 1 ? '' : 's'} across ${workload.filter((w) => w.value).length} module${workload.filter((w) => w.value).length === 1 ? '' : 's'}.`
                    : 'Nothing is assigned to you right now.'
                  : 'Your permission-driven home.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {access ? (
              isSuperAdmin ? <Badge tone="purple">Super admin</Badge> : <Badge tone="blue">{access.systemRole.replace(/_/g, ' ').toLowerCase()}</Badge>
            ) : null}
            <Link to="/leave-requests" className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm hover:bg-[var(--surface-hover)]">
              <LuCalendarOff className="size-4" aria-hidden="true" /> Request leave
            </Link>
            <Link to="/attendance" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[var(--color-primary)] px-3 text-sm font-medium text-white hover:bg-[var(--color-primary-dark)]">
              <LuClock className="size-4" aria-hidden="true" /> Attendance
            </Link>
          </div>
        </div>
      </section>

      {error ? <Alert tone="danger" title="Couldn't load your access profile" onRetry={() => void refresh()}>{error}</Alert> : null}

      {loading ? (
        <Spinner />
      ) : !access ? (
        <EmptyState icon={LuShieldCheck} title="Could not load your access profile" description="Refresh the page or sign in again." />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Permissions" icon={LuKeyRound} value={isSuperAdmin ? 'All' : grants.length} hint={isSuperAdmin ? 'Full company access' : 'Granted to your profile'} />
            <StatCard label="Modules" icon={LuLayoutGrid} value={widgets.length} hint="Enabled on your workspace" />
            <StatCard label="Assigned bookings" icon={LuCalendarCheck} value={counts?.bookings ?? 0} to="/bookings" />
            <StatCard label="Assigned enquiries" icon={LuContact} value={counts?.enquiries ?? 0} to="/contacts" />
          </div>

          {workload.length > 1 && totalAssigned > 0 ? (
            <Card title="Your workload" subtitle="Assigned items by module" icon={LuLayoutGrid}>
              <BarsChart data={workload} xKey="label" colorByItem layout="horizontal" height={Math.max(160, workload.length * 38)} series={[{ key: 'value', name: 'Assigned' }]} />
            </Card>
          ) : null}

          {widgets.length === 0 ? (
            <EmptyState icon={LuLayoutGrid} title="No modules are enabled for your access profile" description="Ask an administrator to grant permissions on the Roles & Permissions screen." />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {widgets.map((id) => {
                const meta = widgetMeta(id);
                const count = widgetCount(id, counts);
                const isEmpty = count === 0;
                const Icon = meta.icon ?? LuLayoutGrid;
                return (
                  <Link key={id} to={meta.to}
                    className="group flex min-h-40 flex-col justify-between rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 transition-[border-color,box-shadow] hover:border-[var(--info-border)] hover:shadow-md">
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <span className="flex size-10 items-center justify-center rounded-xl bg-[var(--info-bg)] text-[var(--info-fg)]">
                          <Icon className="size-5" aria-hidden="true" />
                        </span>
                        {typeof count === 'number' ? (
                          <span className="text-2xl font-semibold tabular-nums">{count}</span>
                        ) : null}
                      </div>
                      <h3 className="mt-3 text-sm font-semibold">{meta.label}</h3>
                      <p className="mt-0.5 text-pretty text-xs text-[var(--text-muted)]">{meta.help}</p>
                    </div>
                    <div className="mt-4 flex items-center justify-between text-sm">
                      {isEmpty ? (
                        <span className="inline-flex items-center gap-1.5 text-[var(--text-muted)]">
                          <LuCircleCheck className="size-4" aria-hidden="true" /> Nothing assigned
                        </span>
                      ) : <span />}
                      <span className="inline-flex items-center gap-1 font-medium text-[var(--color-primary)]">
                        {isEmpty ? <><LuPlus className="size-3.5" aria-hidden="true" />{meta.emptyCta ?? `Create first ${meta.noun ?? 'record'}`}</> : meta.cta}
                        <LuChevronRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default Workspace;
