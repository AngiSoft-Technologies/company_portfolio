import { useState } from 'react';
import { Card, EmptyState, PageHeader, Spinner, Table, Tabs, type Column } from '@/components';
import { formatDateTime } from '@/lib/format';
import { columnsFrom, listFrom, recordFrom, useResource, type ApiRow } from '../shared/data';

type ProviderKey = 'paypal' | 'payhero' | 'daraja';

type SectionConfig = {
  id: string;
  label: string;
  description: string;
  preferred: { key: string; header: string }[];
};

const SECTIONS: Record<ProviderKey, { title: string; subtitle: string; sections: SectionConfig[] }> = {
  paypal: {
    title: 'PayPal workspace',
    subtitle: 'Order, capture, refund, payout and dispute activity recorded by the PayPal adapter.',
    sections: [
      { id: 'orders', label: 'Orders', description: 'Payment orders created through PayPal.', preferred: [{ key: 'id', header: 'Order' }, { key: 'status', header: 'Status' }, { key: 'amount', header: 'Amount' }, { key: 'currency', header: 'Currency' }, { key: 'createdAt', header: 'Created' }] },
      { id: 'captures', label: 'Captures', description: 'Authorised payments that PayPal captured.', preferred: [{ key: 'id', header: 'Capture' }, { key: 'status', header: 'Status' }, { key: 'amount', header: 'Amount' }, { key: 'currency', header: 'Currency' }, { key: 'createdAt', header: 'Created' }] },
      { id: 'refunds', label: 'Refunds', description: 'Money returned to payers.', preferred: [{ key: 'id', header: 'Refund' }, { key: 'status', header: 'Status' }, { key: 'amount', header: 'Amount' }, { key: 'createdAt', header: 'Created' }] },
      { id: 'payouts', label: 'Payouts', description: 'Batches paid out to beneficiaries.', preferred: [{ key: 'id', header: 'Payout' }, { key: 'status', header: 'Status' }, { key: 'amount', header: 'Amount' }, { key: 'createdAt', header: 'Created' }] },
      { id: 'disputes', label: 'Disputes', description: 'Chargebacks and buyer disputes.', preferred: [{ key: 'id', header: 'Dispute' }, { key: 'status', header: 'Status' }, { key: 'amount', header: 'Amount' }, { key: 'createdAt', header: 'Opened' }] },
      { id: 'receipts', label: 'Receipts', description: 'Receipts issued for settled payments.', preferred: [{ key: 'id', header: 'Receipt' }, { key: 'status', header: 'Status' }, { key: 'createdAt', header: 'Issued' }] },
    ],
  },
  payhero: {
    title: 'PayHero workspace',
    subtitle: 'Collections, wallets and callbacks recorded by the PayHero rail.',
    sections: [
      { id: 'collections', label: 'Collections', description: 'Mobile money collections initiated through PayHero.', preferred: [{ key: 'id', header: 'Collection' }, { key: 'status', header: 'Status' }, { key: 'amount', header: 'Amount' }, { key: 'phone', header: 'Phone' }, { key: 'createdAt', header: 'Created' }] },
      { id: 'payouts', label: 'Payouts', description: 'Funds sent from the PayHero wallet.', preferred: [{ key: 'id', header: 'Payout' }, { key: 'status', header: 'Status' }, { key: 'amount', header: 'Amount' }, { key: 'createdAt', header: 'Created' }] },
      { id: 'wallets', label: 'Wallets', description: 'Wallet balances held with PayHero.', preferred: [{ key: 'id', header: 'Wallet' }, { key: 'balance', header: 'Balance' }, { key: 'currency', header: 'Currency' }] },
      { id: 'topUps', label: 'Top ups', description: 'Wallet top-up transfers.', preferred: [{ key: 'id', header: 'Top up' }, { key: 'status', header: 'Status' }, { key: 'amount', header: 'Amount' }, { key: 'createdAt', header: 'Created' }] },
      { id: 'callbacks', label: 'Callbacks', description: 'Webhook deliveries received from PayHero.', preferred: [{ key: 'id', header: 'Callback' }, { key: 'status', header: 'Status' }, { key: 'createdAt', header: 'Received' }] },
    ],
  },
  daraja: {
    title: 'Daraja workspace',
    subtitle: 'Safaricom Daraja activity: STK pushes, disbursements, reversals and balance queries.',
    sections: [
      { id: 'c2b', label: 'C2B', description: 'Customer-to-business payments registered on Daraja.', preferred: [{ key: 'id', header: 'Entry' }, { key: 'status', header: 'Status' }, { key: 'amount', header: 'Amount' }, { key: 'createdAt', header: 'Received' }] },
      { id: 'stk', label: 'STK pushes', description: 'USSD push requests sent to customer phones.', preferred: [{ key: 'id', header: 'Push' }, { key: 'status', header: 'Status' }, { key: 'amount', header: 'Amount' }, { key: 'phone', header: 'Phone' }, { key: 'createdAt', header: 'Sent' }] },
      { id: 'disbursements', label: 'Disbursements', description: 'Business-to-customer payouts.', preferred: [{ key: 'id', header: 'Disbursement' }, { key: 'status', header: 'Status' }, { key: 'amount', header: 'Amount' }, { key: 'createdAt', header: 'Sent' }] },
      { id: 'reversals', label: 'Reversals', description: 'Reversed transactions.', preferred: [{ key: 'id', header: 'Reversal' }, { key: 'status', header: 'Status' }, { key: 'amount', header: 'Amount' }, { key: 'createdAt', header: 'Requested' }] },
      { id: 'statusQueries', label: 'Status queries', description: 'Transaction status lookups.', preferred: [{ key: 'id', header: 'Query' }, { key: 'status', header: 'Status' }, { key: 'createdAt', header: 'Run' }] },
      { id: 'balanceQueries', label: 'Balance queries', description: 'Account balance enquiries.', preferred: [{ key: 'id', header: 'Query' }, { key: 'status', header: 'Status' }, { key: 'balance', header: 'Balance' }, { key: 'createdAt', header: 'Run' }] },
      { id: 'registrations', label: 'Registrations', description: 'Callback URL registrations on the Daraja shortcode.', preferred: [{ key: 'id', header: 'Registration' }, { key: 'status', header: 'Status' }, { key: 'createdAt', header: 'Registered' }] },
      { id: 'callbacks', label: 'Callbacks', description: 'Webhook deliveries received from Daraja.', preferred: [{ key: 'id', header: 'Callback' }, { key: 'status', header: 'Status' }, { key: 'createdAt', header: 'Received' }] },
    ],
  },
};

function rowId(row: ApiRow, index: number): string | number {
  return (row.id ?? row.reference ?? row.externalRef ?? index) as string | number;
}

function toTableColumns(config: SectionConfig, rows: ApiRow[]): Column<ApiRow>[] {
  const dateKeys = /at$|At$|date$|Date$/;
  return columnsFrom(rows, config.preferred).map((column) => ({
    key: column.key,
    header: column.header,
    sortable: true,
    render: (row: ApiRow) => {
      const value = row[column.key];
      if (dateKeys.test(column.key)) return formatDateTime(value);
      return value === undefined || value === null || value === '' ? '—' : String(value);
    },
  }));
}

/** Shared workspace view over the provider-specific activity rails. */
function WorkspaceView({ provider }: { provider: ProviderKey }) {
  const config = SECTIONS[provider];
  const [section, setSection] = useState(config.sections[0].id);
  const workspace = useResource<ApiRow>(`/admin/finance/providers/${provider}`);
  const payload = recordFrom(workspace.data, 'workspace');
  const current = config.sections.find((entry) => entry.id === section) ?? config.sections[0];
  const rows = listFrom(payload, current.id).map((row, index) => ({ ...row, id: rowId(row, index) }));

  return (
    <div className="space-y-4">
      {workspace.error ? <Card className="border-[var(--danger-border)] text-sm">{workspace.error}</Card> : null}
      <Tabs<string>
        value={section}
        onChange={setSection}
        tabs={config.sections.map((entry) => ({
          id: entry.id,
          label: entry.label,
          count: listFrom(payload, entry.id).length,
        }))}
      />
      <Card>
        <h2 className="font-semibold">{current.label}</h2>
        <p className="mt-1 text-sm text-[var(--text-muted)]">{current.description}</p>
        <div className="mt-3">
          {workspace.loading && rows.length === 0 ? (
            <Spinner />
          ) : rows.length === 0 ? (
            <EmptyState
              title={`No ${current.label.toLowerCase()} recorded`}
              description="Rows appear here once the rail has processed a live request. Provider readiness lives on Finance Connections."
            />
          ) : (
            <Table columns={toTableColumns(current, rows)} rows={rows} />
          )}
        </div>
      </Card>
    </div>
  );
}

/** PayPal, PayHero and Daraja activity workspaces. */
export default function FinanceProviderWorkspaces() {
  const [provider, setProvider] = useState<ProviderKey>('paypal');
  const config = SECTIONS[provider];

  return (
    <div className="space-y-6">
      <PageHeader title="Provider workspaces" subtitle="Adapter activity grouped by rail. Read-only: money movement is initiated from Finance Connections and Money Movement." />
      <Tabs<ProviderKey>
        value={provider}
        onChange={(key) => setProvider(key)}
        tabs={[
          { id: 'paypal', label: 'PayPal' },
          { id: 'payhero', label: 'PayHero' },
          { id: 'daraja', label: 'Daraja' },
        ]}
      />
      <h1 className="text-lg font-semibold">{config.title}</h1>
      <p className="text-sm text-[var(--text-muted)]">{config.subtitle}</p>
      <WorkspaceView key={provider} provider={provider} />
    </div>
  );
}