import { useState } from 'react';
import { apiFetch } from '@/lib/adminApi';
import { useEffectiveAccess } from '@/lib/permissions';
import { toast } from '@angisoft/utils';
import { Button, Card, EmptyState, Field, Modal, PageHeader, Spinner, Table, Tabs, type Column } from '@/components';
import { Badge } from '@/lib/Badge';
import { formatDate } from '@/lib/format';
import { useResource, type ApiRow } from '../shared/data';

type Section = 'entities' | 'units' | 'employees' | 'agents' | 'scopes';

const blankEntity = { legalName: '', displayName: '', registrationNumber: '', taxIdentifier: '', countryCode: 'KE', baseCurrency: 'KES' };
const blankUnit = { code: '', name: '', description: '' };
const blankEmployee = { allocationPct: '100', isPrimary: true };
const blankAgent = { authorityLevel: 'APPROVAL_REQUIRED' };

const AUTHORITY_LEVELS = ['READ_ONLY', 'RECOMMEND', 'EXECUTE_LOW_RISK', 'APPROVAL_REQUIRED'];

/** Legal entities, business units and assignment scopes that the warehouse and finance facts roll up to. */
export default function OrganizationAdmin() {
  const { can } = useEffectiveAccess();
  const canManage = can('organization.manage');

  const entities = useResource<ApiRow[]>('/admin/organization/entities');
  const units = useResource<ApiRow[]>('/admin/organization/business-units');
  const employeeAssignments = useResource<ApiRow[]>('/admin/organization/employee-assignments');
  const agentAssignments = useResource<ApiRow[]>('/admin/organization/agent-assignments');
  const scopes = useResource<ApiRow[]>('/admin/organization/warehouse-scopes');
  const staffOptions = useResource<ApiRow[]>('/admin/employees');

  const [section, setSection] = useState<Section>('entities');
  const [modal, setModal] = useState<null | 'entity' | 'unit' | 'employee' | 'agent'>(null);
  const [busy, setBusy] = useState(false);
  const [entityForm, setEntityForm] = useState({ ...blankEntity });
  const [unitForm, setUnitForm] = useState({ ...blankUnit });
  const [unitEntityId, setUnitEntityId] = useState('');
  const [employeeForm, setEmployeeForm] = useState({ ...blankEmployee });
  const [employeeId, setEmployeeId] = useState('');
  const [employeeEntityId, setEmployeeEntityId] = useState('');
  const [agentForm, setAgentForm] = useState({ ...blankAgent });
  const [agentId, setAgentId] = useState('');
  const [agentEntityId, setAgentEntityId] = useState('');

  const entityOptions = entities.data.map((row) => ({ id: String(row.id), label: String(row.displayName ?? row.legalName ?? row.id) }));
  const staff = staffOptions.data.map((row) => ({ id: String(row.id), label: `${String(row.firstName ?? '')} ${String(row.lastName ?? '')}`.trim() || String(row.email ?? row.id) }));
  const agentList = useResource<{ agents?: ApiRow[] }>('/admin/agents');
  const agentOptions = (agentList.data.agents ?? []).map((row) => ({ id: String(row.id), label: String(row.name ?? row.key ?? row.id) }));

  const reloadAll = async () => {
    await Promise.all([entities.reload(), units.reload(), employeeAssignments.reload(), agentAssignments.reload(), scopes.reload()]);
  };

  const submit = async () => {
    setBusy(true);
    try {
      if (modal === 'entity') {
        await apiFetch('/v1/admin/organization/entities', {
          method: 'POST',
          body: {
            legalName: entityForm.legalName,
            displayName: entityForm.displayName,
            countryCode: entityForm.countryCode,
            baseCurrency: entityForm.baseCurrency,
            registrationNumber: entityForm.registrationNumber || null,
            taxIdentifier: entityForm.taxIdentifier || null,
          },
        });
        toast.success('Legal entity created');
      }
      if (modal === 'unit') {
        await apiFetch('/v1/admin/organization/business-units', {
          method: 'POST',
          body: {
            legalEntityId: unitEntityId,
            code: unitForm.code,
            name: unitForm.name,
            description: unitForm.description || null,
          },
        });
        toast.success('Business unit created');
      }
      if (modal === 'employee') {
        await apiFetch('/v1/admin/organization/employee-assignments', {
          method: 'POST',
          body: {
            employeeId,
            legalEntityId: employeeEntityId,
            allocationPct: Number(employeeForm.allocationPct),
            isPrimary: employeeForm.isPrimary,
          },
        });
        toast.success('Assignment created');
      }
      if (modal === 'agent') {
        await apiFetch('/v1/admin/organization/agent-assignments', {
          method: 'POST',
          body: {
            agentId,
            legalEntityId: agentEntityId,
            authorityLevel: agentForm.authorityLevel,
          },
        });
        toast.success('Agent scope created');
      }
      setModal(null);
      await reloadAll();
    } catch (e) {
      toast.error((e as Error).message || 'Could not save');
    } finally {
      setBusy(false);
    }
  };

  const entityColumns: Column<ApiRow>[] = [
    { key: 'displayName', header: 'Entity', sortable: true, render: (row) => <span className="font-medium">{String(row.displayName ?? '—')}</span> },
    { key: 'legalName', header: 'Legal name', render: (row) => String(row.legalName ?? '—') },
    { key: 'countryCode', header: 'Country', render: (row) => String(row.countryCode ?? '—') },
    { key: 'baseCurrency', header: 'Base currency', render: (row) => String(row.baseCurrency ?? '—') },
    { key: 'registrationNumber', header: 'Registration', render: (row) => String(row.registrationNumber ?? '—') },
    { key: 'taxIdentifier', header: 'Tax ID', render: (row) => String(row.taxIdentifier ?? '—') },
    { key: 'status', header: 'Status', render: (row) => <Badge>{String(row.status ?? 'ACTIVE')}</Badge> },
  ];

  const unitColumns: Column<ApiRow>[] = [
    { key: 'name', header: 'Business unit', sortable: true, render: (row) => <span className="font-medium">{String(row.name ?? '—')}</span> },
    { key: 'code', header: 'Code', render: (row) => String(row.code ?? '—') },
    { key: 'legalEntityId', header: 'Legal entity', render: (row) => String(row.legalEntityId ?? '—') },
    { key: 'description', header: 'Description', render: (row) => String(row.description ?? '—') },
  ];

  const employeeColumns: Column<ApiRow>[] = [
    { key: 'employeeId', header: 'Employee', sortable: true, render: (row) => <span className="font-medium">{String(row.employeeId ?? '—')}</span> },
    { key: 'legalEntityId', header: 'Legal entity', render: (row) => String(row.legalEntityId ?? '—') },
    { key: 'allocationPct', header: 'Allocation', render: (row) => `${Number(row.allocationPct ?? 0)}%` },
    { key: 'isPrimary', header: 'Primary', render: (row) => <Badge tone={row.isPrimary ? 'green' : 'slate'}>{row.isPrimary ? 'Primary' : 'Secondary'}</Badge> },
    { key: 'validFrom', header: 'From', render: (row) => formatDate(row.validFrom) },
    { key: 'validTo', header: 'To', render: (row) => formatDate(row.validTo) },
  ];

  const agentColumns: Column<ApiRow>[] = [
    { key: 'agentId', header: 'Agent', sortable: true, render: (row) => <span className="font-medium">{String(row.agentId ?? '—')}</span> },
    { key: 'legalEntityId', header: 'Legal entity', render: (row) => String(row.legalEntityId ?? '—') },
    { key: 'authorityLevel', header: 'Authority', render: (row) => <Badge>{String(row.authorityLevel ?? '—')}</Badge> },
    { key: 'active', header: 'Active', render: (row) => <Badge tone={row.active ? 'green' : 'slate'}>{row.active ? 'Active' : 'Ended'}</Badge> },
    { key: 'validFrom', header: 'From', render: (row) => formatDate(row.validFrom) },
  ];

  const scopeColumns: Column<ApiRow>[] = [
    { key: 'legalEntityName', header: 'Legal entity', sortable: true, render: (row) => <span className="font-medium">{String(row.legalEntityName ?? '—')}</span> },
    { key: 'organizationKey', header: 'Warehouse key', render: (row) => <code className="text-xs">{String(row.organizationKey ?? '—')}</code> },
    { key: 'countryCode', header: 'Country', render: (row) => String(row.countryCode ?? '—') },
    { key: 'isCurrent', header: 'Current scope', render: (row) => <Badge tone={row.isCurrent ? 'green' : 'slate'}>{row.isCurrent ? 'Current' : 'Historical'}</Badge> },
    { key: 'validFrom', header: 'From', render: (row) => formatDate(row.validFrom) },
    { key: 'validTo', header: 'To', render: (row) => formatDate(row.validTo) },
  ];

  const error = entities.error ?? units.error ?? employeeAssignments.error ?? agentAssignments.error ?? scopes.error;
  const loading = entities.loading || units.loading || employeeAssignments.loading || agentAssignments.loading || scopes.loading;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Organization"
        subtitle="Legal entities, business units and assignment scopes. Warehouse facts roll up to the scopes listed here."
        actions={
          <>
            <Button variant="outline" onClick={() => void reloadAll()} disabled={loading}>Refresh</Button>
            {canManage ? (
              <Button onClick={() => setModal(section === 'units' ? 'unit' : section === 'employees' ? 'employee' : section === 'agents' ? 'agent' : 'entity')}>Add {section === 'units' ? 'business unit' : section === 'employees' ? 'assignment' : section === 'agents' ? 'agent scope' : 'legal entity'}</Button>
            ) : null}
          </>
        }
      />
      {error ? <Card className="border-[var(--danger-border)] text-sm">{error}</Card> : null}

      <Tabs<Section>
        value={section}
        onChange={setSection}
        tabs={[
          { id: 'entities', label: 'Legal entities', count: entities.data.length },
          { id: 'units', label: 'Business units', count: units.data.length },
          { id: 'employees', label: 'Employee assignments', count: employeeAssignments.data.length },
          { id: 'agents', label: 'Agent scopes', count: agentAssignments.data.length },
          { id: 'scopes', label: 'Warehouse scopes', count: scopes.data.length },
        ]}
      />

      {loading ? <Spinner /> : null}

      {section === 'entities' ? (
        <Card>
          {entities.data.length === 0 ? (
            <EmptyState
              title="No legal entities yet"
              description="Create the first legal entity. Business units and every assignment scope attach to it."
              action={canManage ? <Button onClick={() => setModal('entity')}>Add legal entity</Button> : null}
            />
          ) : <Table columns={entityColumns} rows={entities.data} />}
        </Card>
      ) : null}

      {section === 'units' ? (
        <Card>
          {units.data.length === 0 ? (
            <EmptyState
              title="No business units yet"
              description="Business units group departments and offices under a legal entity. Add one to roll warehouse facts up by unit."
              action={canManage ? <Button onClick={() => setModal('unit')}>Add business unit</Button> : null}
            />
          ) : <Table columns={unitColumns} rows={units.data} />}
        </Card>
      ) : null}

      {section === 'employees' ? (
        <Card>
          {employeeAssignments.data.length === 0 ? (
            <EmptyState
              title="No employee assignments yet"
              description="Assign a staff member to a legal entity so their work and attendance roll up to the right organization scope."
              action={canManage ? <Button onClick={() => setModal('employee')}>Add assignment</Button> : null}
            />
          ) : <Table columns={employeeColumns} rows={employeeAssignments.data} />}
        </Card>
      ) : null}

      {section === 'agents' ? (
        <Card>
          {agentAssignments.data.length === 0 ? (
            <EmptyState
              title="No agent scopes yet"
              description="Give an AI agent an organization scope and an authority level. Agents without a scope report only on global data."
              action={canManage ? <Button onClick={() => setModal('agent')}>Add agent scope</Button> : null}
            />
          ) : <Table columns={agentColumns} rows={agentAssignments.data} />}
        </Card>
      ) : null}

      {section === 'scopes' ? (
        <Card>
          <p className="mb-3 text-sm text-[var(--text-muted)]">
            Read-only view of the current warehouse dimensions. New entities and business units appear here after the next warehouse refresh.
          </p>
          {scopes.data.length === 0 ? (
            <EmptyState title="No warehouse scopes recorded" description="Run a warehouse refresh from the Warehouse screen to build the organization dimensions." />
          ) : <Table columns={scopeColumns} rows={scopes.data} />}
        </Card>
      ) : null}

      {modal === 'entity' ? (
        <Modal
          title="Add legal entity"
          onClose={() => setModal(null)}
          footer={<><Button variant="outline" onClick={() => setModal(null)}>Cancel</Button><Button onClick={() => void submit()} disabled={busy || entityForm.legalName.trim().length < 2 || entityForm.displayName.trim().length < 2}>{busy ? 'Saving…' : 'Save entity'}</Button></>}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Legal name"><input className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm" value={entityForm.legalName} onChange={(e) => setEntityForm({ ...entityForm, legalName: e.target.value })} /></Field>
            <Field label="Display name"><input className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm" value={entityForm.displayName} onChange={(e) => setEntityForm({ ...entityForm, displayName: e.target.value })} /></Field>
            <Field label="Country code"><input className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm uppercase" maxLength={2} value={entityForm.countryCode} onChange={(e) => setEntityForm({ ...entityForm, countryCode: e.target.value.toUpperCase() })} /></Field>
            <Field label="Base currency"><input className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm uppercase" maxLength={3} value={entityForm.baseCurrency} onChange={(e) => setEntityForm({ ...entityForm, baseCurrency: e.target.value.toUpperCase() })} /></Field>
            <Field label="Registration number"><input className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm" value={entityForm.registrationNumber} onChange={(e) => setEntityForm({ ...entityForm, registrationNumber: e.target.value })} /></Field>
            <Field label="Tax identifier"><input className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm" value={entityForm.taxIdentifier} onChange={(e) => setEntityForm({ ...entityForm, taxIdentifier: e.target.value })} /></Field>
          </div>
        </Modal>
      ) : null}

      {modal === 'unit' ? (
        <Modal
          title="Add business unit"
          onClose={() => setModal(null)}
          footer={<><Button variant="outline" onClick={() => setModal(null)}>Cancel</Button><Button onClick={() => void submit()} disabled={busy || !unitEntityId || unitForm.code.trim().length < 2 || unitForm.name.trim().length < 2}>{busy ? 'Saving…' : 'Save unit'}</Button></>}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Legal entity">
              <select className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm" value={unitEntityId} onChange={(e) => setUnitEntityId(e.target.value)}>
                <option value="">Select an entity</option>
                {entityOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select>
            </Field>
            <Field label="Code"><input className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm" value={unitForm.code} onChange={(e) => setUnitForm({ ...unitForm, code: e.target.value })} /></Field>
            <Field label="Name"><input className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm" value={unitForm.name} onChange={(e) => setUnitForm({ ...unitForm, name: e.target.value })} /></Field>
            <Field label="Description"><input className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm" value={unitForm.description} onChange={(e) => setUnitForm({ ...unitForm, description: e.target.value })} /></Field>
          </div>
          {entityOptions.length === 0 ? <p className="mt-3 text-xs text-[var(--text-muted)]">Create a legal entity first — every business unit belongs to one.</p> : null}
        </Modal>
      ) : null}

      {modal === 'employee' ? (
        <Modal
          title="Add employee assignment"
          onClose={() => setModal(null)}
          footer={<><Button variant="outline" onClick={() => setModal(null)}>Cancel</Button><Button onClick={() => void submit()} disabled={busy || !employeeId || !employeeEntityId}>{busy ? 'Saving…' : 'Save assignment'}</Button></>}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Employee">
              <select className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
                <option value="">Select a staff member</option>
                {staff.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select>
            </Field>
            <Field label="Legal entity">
              <select className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm" value={employeeEntityId} onChange={(e) => setEmployeeEntityId(e.target.value)}>
                <option value="">Select an entity</option>
                {entityOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select>
            </Field>
            <Field label="Allocation %"><input className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm" type="number" min={1} max={100} value={employeeForm.allocationPct} onChange={(e) => setEmployeeForm({ ...employeeForm, allocationPct: e.target.value })} /></Field>
            <Field label="Primary assignment">
              <select className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm" value={employeeForm.isPrimary ? 'yes' : 'no'} onChange={(e) => setEmployeeForm({ ...employeeForm, isPrimary: e.target.value === 'yes' })}>
                <option value="yes">Primary</option>
                <option value="no">Secondary</option>
              </select>
            </Field>
          </div>
        </Modal>
      ) : null}

      {modal === 'agent' ? (
        <Modal
          title="Add agent scope"
          onClose={() => setModal(null)}
          footer={<><Button variant="outline" onClick={() => setModal(null)}>Cancel</Button><Button onClick={() => void submit()} disabled={busy || !agentId || !agentEntityId}>{busy ? 'Saving…' : 'Save scope'}</Button></>}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Agent">
              <select className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm" value={agentId} onChange={(e) => setAgentId(e.target.value)}>
                <option value="">Select an agent</option>
                {agentOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select>
            </Field>
            <Field label="Legal entity">
              <select className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm" value={agentEntityId} onChange={(e) => setAgentEntityId(e.target.value)}>
                <option value="">Select an entity</option>
                {entityOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select>
            </Field>
            <Field label="Authority level">
              <select className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm" value={agentForm.authorityLevel} onChange={(e) => setAgentForm({ ...agentForm, authorityLevel: e.target.value })}>
                {AUTHORITY_LEVELS.map((level) => <option key={level} value={level}>{level.replace(/_/g, ' ')}</option>)}
              </select>
            </Field>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}