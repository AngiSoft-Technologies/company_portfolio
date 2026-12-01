import { useCallback, useEffect, useState } from 'react';
import {
  LuTarget, LuFolderKanban, LuWallet, LuStar, LuSparkles, LuRefreshCw, LuPrinter, LuUsers, LuTrendingUp,
  LuTicket, LuCalendarCheck, LuCircleCheck, LuReceipt,
} from 'react-icons/lu';
import { apiFetch } from '@/lib/adminApi';
import { Alert, Button, Card, PageHeader, Spinner, StatCard, Tabs } from '@/components';
import { BarsChart, DonutChart, RankedBars, fmtKshCompact, fmtNumber } from '@/components/charts';
import { WidgetBoard } from './executive/WidgetBoard';

interface ReportsOverview {
  pipeline?: {
    leadsByStage?: Record<string, number>;
    leadsByStatus?: Record<string, number>;
    opportunitiesByStage?: Record<string, number>;
    opportunityValueByCurrency?: Record<string, number>;
    newLast30d?: Record<string, number>;
  };
  delivery?: { projectsByStatus?: Record<string, number>; avgProgress?: number; deliveredLast30d?: number };
  finance?: {
    invoicesByStatus?: Record<string, number>;
    invoicedByCurrency?: Record<string, number>;
    collectedByCurrency?: Record<string, number>;
    outstandingByCurrency?: Record<string, number>;
    paymentsByStatus?: Record<string, number>;
    paymentsByProvider?: Record<string, number>;
    paymentVolumeByCurrency?: Record<string, number>;
  };
  satisfaction?: {
    testimonialsByRating?: Record<string, number>;
    averageRating?: number | null;
    confirmedTestimonials?: number;
    pendingModeration?: number;
    ticketsByStatus?: Record<string, number>;
  };
  generatedAt?: string;
}

type Tab = 'sales' | 'delivery' | 'finance' | 'clients' | 'intelligence';

const pretty = (s: string) => s.replace(/[_-]+/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
const toSlices = (m?: Record<string, number>) => Object.entries(m ?? {}).map(([k, v]) => ({ label: pretty(k), value: Number(v) || 0 }));
const kes = (m?: Record<string, number>) => Number(m?.KES ?? m?.kes ?? 0);
const sum = (m?: Record<string, number>) => Object.values(m ?? {}).reduce((a, b) => a + (Number(b) || 0), 0);

/** Cross-department report: all-time structure (this endpoint) + period analytics (Command Center widgets). */
export function ReportsAdmin() {
  const [data, setData] = useState<ReportsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('sales');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData((await apiFetch('/v1/admin/reports/overview')) as ReportsOverview);
    } catch (e) {
      setError((e as Error).message || 'Failed to load reports');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => void load(), [load]);

  const p = data?.pipeline;
  const d = data?.delivery;
  const f = data?.finance;
  const s = data?.satisfaction;
  const invoiced = kes(f?.invoicedByCurrency);
  const collected = kes(f?.collectedByCurrency);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reports"
        subtitle={data?.generatedAt ? `Cross-department report · generated ${new Date(data.generatedAt).toLocaleString('en-KE')}` : 'Pipeline, delivery, finance and client satisfaction.'}
        actions={
          <>
            <Button variant="secondary" icon={LuRefreshCw} loading={loading} onClick={() => void load()}>Refresh</Button>
            <Button variant="secondary" icon={LuPrinter} onClick={() => window.print()}>Print / PDF</Button>
          </>
        }
      />
      {error ? <Alert tone="danger" title="Couldn't load the report" onRetry={() => void load()}>{error}</Alert> : null}
      {loading && !data ? <Spinner /> : null}

      {data ? (
        <>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <StatCard label="New leads (30d)" icon={LuTrendingUp} value={fmtNumber(Number(p?.newLast30d?.leads ?? 0))} hint={`${fmtNumber(Number(p?.newLast30d?.opportunities ?? 0))} new opportunities`} to="/opportunities" />
            <StatCard label="Open pipeline" icon={LuTarget} value={fmtKshCompact(kes(p?.opportunityValueByCurrency))} hint="Excludes lost deals" to="/opportunities" />
            <StatCard label="Collected / invoiced" icon={LuReceipt} tone="success" value={invoiced ? `${Math.round((collected / invoiced) * 100)}%` : '—'} hint={`${fmtKshCompact(collected)} of ${fmtKshCompact(invoiced)}`} to="/invoices" />
            <StatCard label="Average rating" icon={LuStar} tone="warning" value={s?.averageRating ? s.averageRating.toFixed(2) : '—'} hint={`${s?.confirmedTestimonials ?? 0} confirmed · ${s?.pendingModeration ?? 0} pending`} to="/testimonials" />
          </div>

          <Tabs<Tab>
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'sales', label: 'Sales & pipeline', icon: LuTarget },
              { id: 'delivery', label: 'Delivery', icon: LuFolderKanban },
              { id: 'finance', label: 'Finance', icon: LuWallet },
              { id: 'clients', label: 'Clients & satisfaction', icon: LuUsers },
              { id: 'intelligence', label: 'Intelligence', icon: LuSparkles },
            ]}
          />

          {tab === 'sales' ? (
            <div className="space-y-4 animate-fade-in">
              <div className="grid gap-4 xl:grid-cols-3">
                <Card title="Leads by stage" icon={LuTrendingUp}><BarsChart data={toSlices(p?.leadsByStage)} xKey="label" height={240} series={[{ key: 'value', name: 'Leads' }]} /></Card>
                <Card title="Opportunities by stage" icon={LuTarget}><DonutChart data={toSlices(p?.opportunitiesByStage)} height={200} centerLabel="opportunities" /></Card>
                <Card title="Leads by status" icon={LuCircleCheck}><RankedBars items={toSlices(p?.leadsByStatus).sort((a, b) => b.value - a.value)} /></Card>
              </div>
              <WidgetBoard title="Period analytics" dashboardView="sales"
                widgets={[['funnel', 'm'], ['flow', 'm'], ['leads-trend', 'm'], ['lead-sources', 's'], ['sales-kpis', 's'], ['forecast', 'l'], ['quotes', 's']]} />
            </div>
          ) : null}

          {tab === 'delivery' ? (
            <div className="space-y-4 animate-fade-in">
              <div className="grid gap-4 xl:grid-cols-3">
                <Card title="Client projects by status" icon={LuFolderKanban}><DonutChart data={toSlices(d?.projectsByStatus)} height={200} centerLabel="projects" /></Card>
                <StatCard label="Average progress" icon={LuTrendingUp} value={`${d?.avgProgress ?? 0}%`} hint="Across all client projects" />
                <StatCard label="Delivered (30d)" icon={LuCalendarCheck} tone="success" value={fmtNumber(d?.deliveredLast30d ?? 0)} hint="Projects handed over" />
              </div>
              <WidgetBoard title="Period analytics" dashboardView="operations"
                widgets={[['project-timeline', 'l'], ['project-status', 's'], ['bookings-trend', 'm'], ['booking-status', 's'], ['workload', 's'], ['demand-heatmap', 'full']]} />
            </div>
          ) : null}

          {tab === 'finance' ? (
            <div className="space-y-4 animate-fade-in">
              <div className="grid gap-4 xl:grid-cols-3">
                <Card title="Invoices by status" icon={LuReceipt}><DonutChart data={toSlices(f?.invoicesByStatus)} height={200} centerLabel="invoices" /></Card>
                <Card title="Payments by provider" icon={LuWallet}><RankedBars items={toSlices(f?.paymentsByProvider).sort((a, b) => b.value - a.value)} /></Card>
                <Card title="Invoiced vs collected vs outstanding (KES)" icon={LuReceipt}>
                  <BarsChart data={[{ label: 'Invoiced', value: invoiced, fill: 'var(--cat-1)' }, { label: 'Collected', value: collected, fill: 'var(--cat-3)' }, { label: 'Outstanding', value: kes(f?.outstandingByCurrency), fill: 'var(--cat-2)' }]}
                    xKey="label" colorByItem height={220} format={fmtKshCompact} series={[{ key: 'value', name: 'KES' }]} />
                </Card>
              </div>
              <WidgetBoard title="Period analytics" dashboardView="finance"
                widgets={[['pnl', 'l'], ['finance-snapshot', 's'], ['cashflow', 'm'], ['aging', 'm'], ['revenue-mix', 'm'], ['top-clients', 's'], ['payment-status', 's']]} />
            </div>
          ) : null}

          {tab === 'clients' ? (
            <div className="space-y-4 animate-fade-in">
              <div className="grid gap-4 xl:grid-cols-3">
                <Card title="Reviews by rating" icon={LuStar}>
                  <RankedBars items={Object.entries(s?.testimonialsByRating ?? {}).sort((a, b) => Number(b[0]) - Number(a[0])).map(([k, v]) => ({ label: `${k} star${k === '1' ? '' : 's'}`, value: Number(v) }))} color="var(--cat-4)" />
                </Card>
                <Card title="Support tickets by status" icon={LuTicket}><DonutChart data={toSlices(s?.ticketsByStatus)} height={200} centerLabel="tickets" /></Card>
                <StatCard label="Total tickets" icon={LuTicket} value={fmtNumber(sum(s?.ticketsByStatus))} hint={`${fmtNumber(Number(p?.newLast30d?.tickets ?? 0))} opened in the last 30 days`} to="/support-tickets" />
              </div>
              <WidgetBoard title="Period analytics" dashboardView="clients"
                widgets={[['client-growth', 'm'], ['retention', 's'], ['satisfaction', 's'], ['client-bubbles', 'm'], ['support', 'm'], ['renewals', 's']]} />
            </div>
          ) : null}

          {tab === 'intelligence' ? (
            <div className="animate-fade-in">
              <WidgetBoard title="Business intelligence" subtitle="Health, targets, anomalies and AI-generated guidance." dashboardView="executive"
                widgets={[['targets'], ['health', 'm'], ['briefing', 'm'], ['anomalies', 's'], ['forecast', 'l']]} />
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

export default ReportsAdmin;
