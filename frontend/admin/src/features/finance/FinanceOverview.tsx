import { useEffect, useState } from 'react';
import { LuArrowRight } from 'react-icons/lu';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '@/lib/adminApi';
import { Button, Card, PageHeader, Table, StatCard } from '@/components';
import { BrandTile, BrandIcon } from '@/components/brand';
import { WidgetBoard } from '@/features/dashboard/executive/WidgetBoard';
import { LuPlug, LuCreditCard, LuSend, LuRadioTower, LuRefreshCw, LuList, LuScale, LuShieldCheck } from 'react-icons/lu';
import { Badge } from '@/lib/Badge';
import { formatDateTime, formatKsh } from '@/lib/format';
import {
  CapabilityBadge,
  ErrorNotice,
  ResourceState,
  capabilityState,
  listFrom,
  valueFrom,
  type ApiRow,
} from './shared';

const PROVIDERS = [
  { key: 'PAYHERO', label: 'PayHero' },
  { key: 'MPESA', label: 'M-Pesa' },
  { key: 'PAYSTACK', label: 'Paystack' },
  { key: 'PAYPAL', label: 'PayPal' },
  { key: 'PESAFLOW', label: 'PesaFlow' },
  { key: 'BANK', label: 'Bank' },
];

/** Finance command centre — operational state across providers, ledger and payouts. */
export default function FinanceOverview() {
  const navigate = useNavigate();
  const [overview, setOverview] = useState<ApiRow | null>(null);
  const [capabilities, setCapabilities] = useState<ApiRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [o, c] = await Promise.all([
        apiFetch('/admin/finance/overview'),
        apiFetch('/admin/finance/capabilities').catch(() => ({})),
      ]);
      setOverview(o as ApiRow);
      setCapabilities((c ?? {}) as ApiRow);
      setError(null);
    } catch (e) {
      setError((e as Error).message || 'Failed to load finance overview');
      setOverview(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const data: ApiRow = overview ?? ({} as ApiRow);
  const connections = valueFrom(data, 'connections', {}) as ApiRow;
  const payments = valueFrom(data, 'payments', {}) as ApiRow;
  const payouts = valueFrom(data, 'payouts', {}) as ApiRow;
  const events = listFrom(data, 'recentEvents', 'events', 'providerEvents');
  const summary = (value: ApiRow) => Object.entries((value.byStatus ?? value.counts ?? {}) as ApiRow)
    .map(([status, count]) => `${status}: ${count}`)
    .join(' · ') || 'No activity';
  const metrics = [
    { label: 'Provider connections', value: Number(connections.total ?? 0), hint: summary(connections) },
    { label: 'Payments', value: Number(payments.total ?? 0), hint: summary(payments) },
    { label: 'Payouts', value: Number(payouts.total ?? 0), hint: summary(payouts) },
    { label: 'Recent provider events', value: events.length, hint: 'Webhooks and reconciliation activity' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Finance Overview"
        subtitle="Provider health, collections, payouts and reconciliation across the finance command centre."
        actions={<Button variant="secondary" icon={LuRefreshCw} onClick={() => void load()} loading={loading}>Refresh</Button>}
      />

      <WidgetBoard
        title="Financial performance"
        subtitle="Profit, cash flow, receivables and where revenue comes from."
        dashboardView="finance"
        widgets={[['kpis'], ['pnl', 'l'], ['finance-snapshot', 's'], ['cashflow', 'm'], ['aging', 'm'], ['payment-status', 's'], ['top-clients', 's'], ['revenue-mix', 's']]}
      />

      <h2 className="pt-2 text-base font-semibold">Operations & providers</h2>

      <ResourceState loading={loading} error={error} onRetry={() => void load()}>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {metrics.map((metric, i) => {
            const icons = [LuPlug, LuCreditCard, LuSend, LuRadioTower];
            return <StatCard key={metric.label} label={metric.label} value={metric.value.toLocaleString('en-KE')} icon={icons[i]} hint={<span title={metric.hint}>{metric.hint}</span>} />;
          })}
        </div>

        <Card title="Provider capability" subtitle="Which payment rails are live" icon={LuShieldCheck}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {PROVIDERS.map((provider) => {
              const state = capabilityState(capabilities, provider.key, provider.key.toLowerCase());
              return (
                <div key={provider.key} className="flex min-h-14 items-center justify-between rounded-lg border border-[var(--border)] px-3 py-2.5">
                  <BrandTile name={provider.key} label={provider.label} />
                  <CapabilityBadge label="" state={state} />
                </div>
              );
            })}
          </div>
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card title="Provider events" subtitle="Webhooks and reconciliation activity" icon={LuRadioTower}>
            {events.length === 0 ? <p className="py-8 text-center text-sm text-[var(--text-muted)]">No provider events recorded.</p> : (
              <Table<ApiRow>
                columns={[
                  { key: 'event', header: 'Event', render: (row) => String(row.eventType ?? row.type ?? '—') },
                  { key: 'provider', header: 'Provider', render: (row) => <span className="inline-flex items-center gap-1.5"><BrandIcon name={row.provider} size={15} />{String(row.provider ?? '—')}</span> },
                  { key: 'status', header: 'Status', render: (row) => <Badge>{String(row.status ?? '—')}</Badge> },
                  { key: 'hint', header: 'Operator hint', render: (row) => <span className="text-xs text-[var(--text-muted)]">{String(row.operatorHint ?? '—')}</span> },
                  { key: 'when', header: 'When', render: (row) => formatDateTime(row.createdAt) },
                ]}
                rows={events.slice(0, 8)}
                insights={false}
              />
            )}
          </Card>

          <Card title="Recent payments" icon={LuCreditCard}>
            <p className="mb-2 text-xs text-[var(--text-muted)]">For full filters and exports use the Transactions screen.</p>
            <Button variant="ghost" onClick={() => navigate('/finance/transactions')} icon={LuArrowRight}>Open transactions</Button>
            <div className="mt-3">
              {Array.isArray(data.recentPayments) ? (
                <Table<ApiRow>
                  columns={[
                    { key: 'ref', header: 'Reference', render: (row) => String(row.reference ?? row.id ?? '—') },
                    { key: 'amount', header: 'Amount', render: (row) => formatKsh(row.amount) },
                    { key: 'status', header: 'Status', render: (row) => <Badge>{String(row.status ?? '—')}</Badge> },
                  ]}
                  rows={listFrom(data, 'recentPayments').slice(0, 8)}
                  insights={false}
                />
              ) : (
                <p className="py-6 text-center text-sm text-[var(--text-muted)]">No recent payments supplied by the overview.</p>
              )}
            </div>
          </Card>
        </div>

        <div className="flex flex-wrap gap-3">
          <Button icon={LuList} onClick={() => navigate('/finance/transactions')}>Transactions</Button>
          <Button variant="secondary" icon={LuSend} onClick={() => navigate('/finance/payouts')}>Payouts</Button>
          <Button variant="secondary" icon={LuScale} onClick={() => navigate('/finance/reconciliation')}>Reconciliation</Button>
          <Button variant="secondary" icon={LuShieldCheck} onClick={() => navigate('/finance/settings')}>Capabilities & audit</Button>
        </div>
        {data.errors ? <ErrorNotice error={String(data.errors)} /> : null}
      </ResourceState>
    </div>
  );
}
