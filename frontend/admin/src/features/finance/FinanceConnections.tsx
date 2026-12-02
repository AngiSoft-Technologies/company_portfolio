import { useState } from 'react';
import { apiFetch } from '@/lib/adminApi';
import { useEffectiveAccess } from '@/lib/permissions';
import { toast } from '@angisoft/utils';
import { Button, Card, Field, PageHeader, Table, useCrud } from '@/components';
import { Badge } from '@/lib/Badge';
import { Modal } from '@/lib/Modal';
import { formatDateTime } from '@/lib/format';
import { CapabilityBadge, inputClass, listFrom, useResource, type ApiRow } from './shared';
import { useNavigate } from 'react-router-dom';

const PROVIDERS = ['PAYHERO', 'MPESA', 'PAYSTACK', 'PAYPAL', 'PESAFLOW', 'BANK'];
const blank = { provider: 'PAYHERO', name: '', environment: 'LIVE', externalAccountId: '' };

/** Finance connection registry with readiness sourced from backend capabilities. */
export default function FinanceConnections() {
  const navigate = useNavigate();
  const { can } = useEffectiveAccess();
  const { rows, loading, error, refresh, remove } = useCrud<ApiRow>({
    endpoint: '/admin/finance/connections',
    transform: (data) => listFrom(data, 'connections'),
  });
  const capabilities = useResource<ApiRow>('/admin/finance/capabilities');
  const providerRows = listFrom(capabilities.data, 'providers');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ApiRow | null>(null);
  const [form, setForm] = useState({ ...blank });
  const [busy, setBusy] = useState(false);
  const [probing, setProbing] = useState<string | null>(null);
  const [probeResults, setProbeResults] = useState<Record<string, ApiRow>>({});
  const manageable = can('finance.connections.manage');

  const openEditor = (row: ApiRow | null) => {
    setEditing(row);
    setForm(row ? {
      provider: String(row.provider ?? 'PAYHERO'),
      name: String(row.name ?? ''),
      environment: String(row.environment ?? 'LIVE'),
      externalAccountId: String(row.externalAccountId ?? ''),
    } : { ...blank });
    setOpen(true);
  };

  const save = async () => {
    setBusy(true);
    try {
      await apiFetch(editing ? `/admin/finance/connections/${editing.id}` : '/admin/finance/connections', {
        method: editing ? 'PATCH' : 'POST',
        body: {
          provider: form.provider,
          name: form.name,
          environment: form.environment,
          status: editing ? String(editing.status ?? 'DRAFT') : 'DRAFT',
          externalAccountId: form.externalAccountId || undefined,
        },
      });
      toast.success(editing ? 'Connection updated' : 'Connection created');
      setOpen(false);
      await refresh();
    } catch (e) {
      toast.error((e as Error).message || 'Could not save connection');
    } finally {
      setBusy(false);
    }
  };

  const probeProvider = async (provider: string) => {
    setProbing(provider);
    try {
      const result = await apiFetch('/admin/finance/capabilities/probe', { method: 'POST', body: { provider } });
      const safeResult: ApiRow = result && typeof result === 'object' ? result as ApiRow : { id: provider } as ApiRow;
      setProbeResults((current) => ({ ...current, [provider]: safeResult }));
      if (safeResult.reachable === true) toast.success(`${provider} connected to ${String(safeResult.environment ?? 'provider')}`);
      else toast.error(`${provider} connection failed: ${String(safeResult.detail ?? 'Provider is unreachable')}`);
    } catch (e) {
      toast.error((e as Error).message || `${provider} probe failed`);
    } finally {
      setProbing(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Finance Connections"
        subtitle="Provider records and live capability checks. Operational credentials are managed in the encrypted Configuration Vault."
        actions={<><Button variant="outline" onClick={() => void Promise.all([refresh(), capabilities.reload()])} disabled={loading || capabilities.loading}>Refresh</Button><Button variant="outline" onClick={() => navigate('/settings/vault')}>Configure credentials</Button><Button onClick={() => openEditor(null)} disabled={!manageable}>Add connection record</Button></>}
      />
      {error ? <Card className="border-[var(--danger-border)] text-sm">{error}</Card> : null}
      <Card>
        <h2 className="mb-1 font-semibold">Live provider readiness</h2>
        <p className="mb-3 text-sm text-[var(--text-muted)]">A saved connection record does not enable a payment rail. The API computes availability from each adapter and its required runtime configuration.</p>
        {capabilities.error ? <p className="mb-3 text-sm text-[var(--danger-fg)]">{capabilities.error}</p> : null}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {providerRows.map((provider, index) => {
            const actions = (provider.actions ?? {}) as ApiRow;
            return <div key={String(provider.key ?? provider.provider ?? index)} className="rounded-lg border border-[var(--border)] p-3">
              <div className="flex items-center justify-between gap-2"><span className="font-medium">{String(provider.label ?? provider.key ?? provider.provider)}</span><CapabilityBadge label="" state={provider.available === true} /></div>
              <p className="mt-1 text-xs text-[var(--text-muted)]">{String(provider.unavailableReason ?? (provider.configured ? 'Configured adapter; confirm each action below.' : 'Required runtime credentials or account configuration are missing.'))}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">{['collect', 'refund', 'payout_b2c', 'payout_b2b', 'reversal', 'status'].map((action) => <CapabilityBadge key={action} label={action.replace(/_/g, ' ')} state={actions[action] === true} reason={(provider.reasons as ApiRow | undefined)?.[action]} />)}</div>
              {['PAYPAL', 'PAYHERO', 'MPESA'].includes(String(provider.key ?? provider.provider).toUpperCase()) ? <div className="mt-3 flex flex-wrap gap-2">
                {String(provider.key ?? provider.provider).toUpperCase() === 'MPESA' ? <>
                  <Button variant="outline" onClick={() => void probeProvider('MPESA')} disabled={probing !== null}>{probing === 'MPESA' ? 'Checking…' : 'Test STK OAuth'}</Button>
                  <Button variant="outline" onClick={() => void probeProvider('DARAJA')} disabled={probing !== null}>{probing === 'DARAJA' ? 'Checking…' : 'Test Daraja payouts'}</Button>
                </> : <Button variant="outline" onClick={() => void probeProvider(String(provider.key ?? provider.provider).toUpperCase())} disabled={probing !== null}>{probing === String(provider.key ?? provider.provider).toUpperCase() ? 'Checking…' : 'Test connection'}</Button>}
              </div> : null}
              {['PAYPAL', 'PAYHERO', 'MPESA', 'DARAJA'].map((key) => {
                const result = probeResults[key];
                if (!result) return null;
                return <p key={key} className={`mt-2 text-xs ${result.reachable === true ? 'text-[var(--success-fg)]' : 'text-[var(--danger-fg)]'}`}>
                  {key}: {result.reachable === true ? `connected to ${String(result.environment)}` : String(result.detail ?? 'unreachable')} · {String(result.latencyMs ?? 0)} ms
                </p>;
              })}
            </div>;
          })}
          {!capabilities.loading && providerRows.length === 0 ? <p className="text-sm text-[var(--text-muted)]">Provider readiness is unavailable. Refresh or check Finance Settings.</p> : null}
        </div>
      </Card>
      <Card>
        <Table<ApiRow>
          columns={[
            { key: 'name', header: 'Name', render: (row) => <span className="font-medium">{String(row.name ?? '—')}</span> },
            { key: 'provider', header: 'Provider', render: (row) => String(row.provider ?? '—') },
            { key: 'environment', header: 'Environment', render: (row) => <Badge>{String(row.environment ?? 'LIVE')}</Badge> },
            { key: 'status', header: 'Record status', render: (row) => <Badge>{String(row.status ?? 'DRAFT')}</Badge> },
            { key: 'lastSyncAt', header: 'Last sync', render: (row) => formatDateTime(row.lastSyncAt) },
          ]}
          rows={rows}
          onEdit={manageable ? openEditor : undefined}
          onDelete={manageable ? (row) => { void remove(String(row.id)); } : undefined}
        />
      </Card>

      {open ? (
        <Modal
          title={editing ? 'Edit connection' : 'Add connection'}
          onClose={() => setOpen(false)}
          footer={<><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button onClick={() => void save()} disabled={busy || !form.name}>{busy ? 'Saving…' : 'Save'}</Button></>}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Provider">
              <select className={inputClass} value={form.provider} onChange={(event) => setForm({ ...form, provider: event.target.value })}>
                {PROVIDERS.map((provider) => <option key={provider} value={provider}>{provider}</option>)}
              </select>
            </Field>
            <Field label="Name"><input className={inputClass} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></Field>
            <Field label="Environment">
              <select className={inputClass} value={form.environment} onChange={(event) => setForm({ ...form, environment: event.target.value })}>
                <option value="LIVE">LIVE</option><option value="SANDBOX">SANDBOX</option>
              </select>
            </Field>
            <Field label="External account ID"><input className={inputClass} value={form.externalAccountId} onChange={(event) => setForm({ ...form, externalAccountId: event.target.value })} /></Field>
          </div>
          <p className="mt-3 text-xs text-[var(--text-muted)]">New records start as drafts. Set credentials and callback settings in the Configuration Vault; the capability panel above reports what the backend can actually use.</p>
        </Modal>
      ) : null}
    </div>
  );
}
