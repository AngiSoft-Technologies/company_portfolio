import { useMemo, useState } from 'react';
import { apiFetch } from '@/lib/adminApi';
import { useEffectiveAccess } from '@/lib/permissions';
import { toast } from '@angisoft/utils';
import { Button, Card, PageHeader, Spinner, StatCard, Table, type Column } from '@/components';
import { Badge } from '@/lib/Badge';
import { formatDateTime } from '@/lib/format';
import { useResource, num, type ApiRow } from '../shared/data';

type Overview = {
  period: { from: string; to: string };
  finance: ApiRow[]; sales: ApiRow[]; projects: ApiRow[]; invoices: ApiRow[]; workforce: ApiRow[];
  people: ApiRow[]; content: ApiRow[]; clients: ApiRow[]; communications: ApiRow[]; payroll: ApiRow[];
  webTraffic: ApiRow[]; security: ApiRow[]; loads: ApiRow[];
};

const EMPTY: Overview = {
  period: { from: '', to: '' },
  finance: [], sales: [], projects: [], invoices: [], workforce: [], people: [], content: [],
  clients: [], communications: [], payroll: [], webTraffic: [], security: [], loads: [],
};

function defaultRange(): { from: string; to: string } {
  const to = new Date();
  const from = new Date(Date.now() - 29 * 86_400_000);
  return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) };
}

function SectionCard({ title, description, rows, columns }: { title: string; description: string; rows: ApiRow[]; columns: Column<ApiRow>[] }) {
  return (
    <Card>
      <h2 className="font-semibold">{title}</h2>
      <p className="mt-1 text-sm text-[var(--text-muted)]">{description}</p>
      {rows.length === 0 ? (
        <p className="mt-3 text-sm text-[var(--text-muted)]">No rows in this period. Run a warehouse refresh to build the fact tables.</p>
      ) : (
        <div className="mt-3">
          <Table columns={columns} rows={rows} />
        </div>
      )}
    </Card>
  );
}

function duration(seconds: unknown): string {
  const n = Number(seconds ?? 0);
  if (!Number.isFinite(n) || n < 0) return '—';
  if (n < 60) return `${Math.round(n)}s`;
  if (n < 3600) return `${Math.round(n / 60)}m`;
  return `${(n / 3600).toFixed(1)}h`;
}

/** Enterprise warehouse: refreshed fact tables behind the executive dashboard. */
export default function WarehouseAdmin() {
  const { can } = useEffectiveAccess();
  const canRefresh = can('analytics.executive_dashboard');
  const range = useMemo(defaultRange, []);
  const [from, setFrom] = useState(range.from);
  const [to, setTo] = useState(range.to);
  const [busy, setBusy] = useState(false);
  const [refreshedAt, setRefreshedAt] = useState<string | null>(null);

  const overview = useResource<Overview>(`/admin/warehouse/overview?from=${from}&to=${to}`);
  const data = useMemo(() => ({ ...EMPTY, ...overview.data }), [overview.data]);

  const runRefresh = async () => {
    setBusy(true);
    try {
      const result = (await apiFetch('/v1/admin/warehouse/refresh', { method: 'POST' })) as { status?: string };
      if (result.status === 'succeeded') toast.success('Warehouse refresh complete');
      else if (result.status === 'skipped') toast.success('Refresh skipped — another load already ran for this date');
      else toast.error('Warehouse refresh did not complete');
      setRefreshedAt(new Date().toISOString());
      await overview.reload();
    } catch (e) {
      toast.error((e as Error).message || 'Warehouse refresh failed');
    } finally {
      setBusy(false);
    }
  };

  const totals = useMemo(() => {
    const sum = (rows: ApiRow[], key: string) => rows.reduce((acc, row) => acc + (Number(row[key]) || 0), 0);
    return {
      sessions: sum(data.webTraffic, 'sessions'),
      views: sum(data.webTraffic, 'viewCount'),
      pipeline: sum(data.sales, 'opportunities'),
      weighted: sum(data.sales, 'weighted'),
      overdue: sum(data.invoices, 'overdue'),
    };
  }, [data]);

  const loadColumns: Column<ApiRow>[] = [
    { key: 'subjectArea', header: 'Subject area', sortable: true, render: (row) => <span className="font-medium">{String(row.subjectArea ?? '—')}</span> },
    { key: 'status', header: 'Status', render: (row) => <Badge>{String(row.status ?? '—')}</Badge> },
    { key: 'sourceSystem', header: 'Source', render: (row) => String(row.sourceSystem ?? '—') },
    { key: 'startedAt', header: 'Started', render: (row) => formatDateTime(row.startedAt) },
    { key: 'completedAt', header: 'Completed', render: (row) => formatDateTime(row.completedAt) },
    { key: 'rowsInserted', header: 'Inserted', render: (row) => num(row.rowsInserted) },
    { key: 'rowsUpserted', header: 'Upserted', render: (row) => num(row.rowsUpserted) },
    { key: 'rowsRejected', header: 'Rejected', render: (row) => num(row.rowsRejected) },
    { key: 'ageSeconds', header: 'Age', render: (row) => duration(row.ageSeconds) },
  ];

  const financeColumns: Column<ApiRow>[] = [
    { key: 'currencyCode', header: 'Currency', render: (row) => String(row.currencyCode ?? '—') },
    { key: 'transactions', header: 'Transactions', sortable: true, render: (row) => num(row.transactions) },
    { key: 'gross', header: 'Gross', render: (row) => num(row.gross) },
    { key: 'net', header: 'Net', render: (row) => num(row.net) },
  ];

  const salesColumns: Column<ApiRow>[] = [
    { key: 'stage', header: 'Stage', sortable: true, render: (row) => <span className="font-medium">{String(row.stage ?? '—')}</span> },
    { key: 'status', header: 'Status', render: (row) => <Badge>{String(row.status ?? '—')}</Badge> },
    { key: 'opportunities', header: 'Opportunities', render: (row) => num(row.opportunities) },
    { key: 'expected', header: 'Expected', render: (row) => num(row.expected) },
    { key: 'weighted', header: 'Weighted', render: (row) => num(row.weighted) },
  ];

  const projectColumns: Column<ApiRow>[] = [
    { key: 'status', header: 'Status', sortable: true, render: (row) => <span className="font-medium">{String(row.status ?? '—')}</span> },
    { key: 'projects', header: 'Projects', render: (row) => num(row.projects) },
    { key: 'at_risk', header: 'At risk', render: (row) => num(row.at_risk) },
    { key: 'overdue', header: 'Overdue', render: (row) => num(row.overdue) },
    { key: 'completion', header: 'Avg completion', render: (row) => `${num(row.completion)}%` },
  ];

  const invoiceColumns: Column<ApiRow>[] = [
    { key: 'status', header: 'Status', sortable: true, render: (row) => <span className="font-medium">{String(row.status ?? '—')}</span> },
    { key: 'currencyCode', header: 'Currency', render: (row) => String(row.currencyCode ?? '—') },
    { key: 'invoices', header: 'Invoices', render: (row) => num(row.invoices) },
    { key: 'balance_due', header: 'Balance due', render: (row) => num(row.balance_due) },
    { key: 'overdue', header: 'Overdue', render: (row) => num(row.overdue) },
  ];

  const workforceColumns: Column<ApiRow>[] = [
    { key: 'calendarDate', header: 'Date', sortable: true, render: (row) => String(row.calendarDate ?? '—') },
    { key: 'active_workers', header: 'Active workers', render: (row) => num(row.active_workers) },
    { key: 'worked_minutes', header: 'Minutes worked', render: (row) => num(row.worked_minutes) },
    { key: 'completed_work', header: 'Work items', render: (row) => num(row.completed_work) },
  ];

  const peopleColumns: Column<ApiRow>[] = [
    { key: 'calendarDate', header: 'Date', render: (row) => String(row.calendarDate ?? '—') },
    { key: 'legalEntityName', header: 'Entity', render: (row) => String(row.legalEntityName ?? '—') },
    { key: 'activeEmployeeCount', header: 'Employees', render: (row) => num(row.activeEmployeeCount) },
    { key: 'presentEmployeeCount', header: 'Present', render: (row) => num(row.presentEmployeeCount) },
    { key: 'pendingLeaveCount', header: 'Leave pending', render: (row) => num(row.pendingLeaveCount) },
    { key: 'openRequisitionCount', header: 'Open roles', render: (row) => num(row.openRequisitionCount) },
  ];

  const clientColumns: Column<ApiRow>[] = [
    { key: 'clientName', header: 'Client', sortable: true, render: (row) => <span className="font-medium">{String(row.clientName ?? '—')}</span> },
    { key: 'bookingCount', header: 'Bookings', render: (row) => num(row.bookingCount) },
    { key: 'projectCount', header: 'Projects', render: (row) => num(row.projectCount) },
    { key: 'openProjectCount', header: 'Open', render: (row) => num(row.openProjectCount) },
    { key: 'overdueInvoiceCount', header: 'Overdue invoices', render: (row) => num(row.overdueInvoiceCount) },
    { key: 'outstandingBalance', header: 'Balance', render: (row) => num(row.outstandingBalance) },
  ];

  const communicationColumns: Column<ApiRow>[] = [
    { key: 'calendarDate', header: 'Date', render: (row) => String(row.calendarDate ?? '—') },
    { key: 'channel', header: 'Channel', render: (row) => <span className="font-medium">{String(row.channel ?? '—')}</span> },
    { key: 'direction', header: 'Direction', render: (row) => String(row.direction ?? '—') },
    { key: 'deliveryStatus', header: 'Delivery', render: (row) => <Badge>{String(row.deliveryStatus ?? '—')}</Badge> },
    { key: 'messages', header: 'Messages', sortable: true, render: (row) => num(row.messages) },
  ];

  const trafficColumns: Column<ApiRow>[] = [
    { key: 'calendarDate', header: 'Date', sortable: true, render: (row) => String(row.calendarDate ?? '—') },
    { key: 'viewCount', header: 'Views', render: (row) => num(row.viewCount) },
    { key: 'sessionCount', header: 'Sessions', render: (row) => num(row.sessionCount) },
  ];

  const contentColumns: Column<ApiRow>[] = [
    { key: 'calendarDate', header: 'Date', render: (row) => String(row.calendarDate ?? '—') },
    { key: 'contentType', header: 'Type', render: (row) => <span className="font-medium">{String(row.contentType ?? '—')}</span> },
    { key: 'totalItems', header: 'Items', render: (row) => num(row.totalItems) },
    { key: 'publishedItems', header: 'Published', render: (row) => num(row.publishedItems) },
    { key: 'draftItems', header: 'Drafts', render: (row) => num(row.draftItems) },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Warehouse"
        subtitle="Refreshed fact tables behind the executive dashboard. These are rebuilds of operational data, not raw records."
        actions={
          <>
            <Button variant="outline" onClick={() => void overview.reload()} disabled={overview.loading}>Refresh view</Button>
            {canRefresh ? <Button onClick={() => void runRefresh()} disabled={busy}>{busy ? 'Refreshing…' : 'Run refresh'}</Button> : null}
          </>
        }
      />
      {overview.error ? <Card className="border-[var(--danger-border)] text-sm">{overview.error}</Card> : null}

      <Card>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm">
            <span className="mb-1 block text-[var(--text-secondary)]">From</span>
            <input type="date" className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-[var(--text-secondary)]">To</span>
            <input type="date" className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
          </label>
          <p className="text-xs text-[var(--text-muted)]">
            Reporting on <strong>{from || '—'}</strong> to <strong>{to || '—'}</strong>
            {refreshedAt ? ` · last refresh run ${formatDateTime(refreshedAt)}` : ''}
          </p>
        </div>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Sessions" value={num(totals.sessions)} hint="Web traffic in period" />
        <StatCard label="Page views" value={num(totals.views)} hint="Web traffic in period" />
        <StatCard label="Pipeline opportunities" value={num(totals.pipeline)} hint="Open and closed deals" />
        <StatCard label="Weighted pipeline" value={num(Math.round(totals.weighted))} hint="Probability-weighted value" tone={totals.overdue > 0 ? 'warning' : 'info'} />
      </div>

      {overview.loading && data.loads.length === 0 ? <Spinner /> : null}

      <SectionCard
        title="Refresh freshness"
        description="Every warehouse load batch. A stale or failed status here means the numbers below are out of date."
        rows={data.loads}
        columns={loadColumns}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Finance" description="Cleared money movement by currency." rows={data.finance} columns={financeColumns} />
        <SectionCard title="Sales pipeline" description="Opportunities by stage with expected and weighted value." rows={data.sales} columns={salesColumns} />
        <SectionCard title="Projects" description="Portfolio health, at-risk and overdue projects." rows={data.projects} columns={projectColumns} />
        <SectionCard title="Invoices" description="Balances and overdue invoices by status." rows={data.invoices} columns={invoiceColumns} />
        <SectionCard title="Workforce" description="Daily attendance and completed work items." rows={data.workforce} columns={workforceColumns} />
        <SectionCard title="People" description="Headcount, presence and open requisitions." rows={data.people} columns={peopleColumns} />
        <SectionCard title="Client health" description="Accounts ordered by overdue invoices and open tickets." rows={data.clients} columns={clientColumns} />
        <SectionCard title="Communications" description="Message volume by channel and delivery outcome." rows={data.communications} columns={communicationColumns} />
        <SectionCard title="Web traffic" description="Daily views and sessions." rows={data.webTraffic} columns={trafficColumns} />
        <SectionCard title="Content" description="Published versus draft content by type." rows={data.content} columns={contentColumns} />
      </div>
    </div>
  );
}