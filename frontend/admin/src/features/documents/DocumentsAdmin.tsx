import { useMemo, useState } from 'react';
import { apiFetch } from '@/lib/adminApi';
import { useEffectiveAccess } from '@/lib/permissions';
import { toast } from '@angisoft/utils';
import { Button, Card, EmptyState, Field, Modal, PageHeader, Spinner, Table, type Column } from '@/components';
import { Badge } from '@/lib/Badge';
import { formatDateTime } from '@/lib/format';
import { listFrom, num, recordFrom, useResource, type ApiRow } from '../shared/data';

type TemplateRow = ApiRow & {
  family: string;
  code: string;
  name: string;
  locale: string;
  status: string;
  revisions: ApiRow[];
  variables: ApiRow[];
};

/** Document template families, revisions and on-demand rendering. */
export default function DocumentsAdmin() {
  const { can } = useEffectiveAccess();
  const canGenerate = can('documents.generate');
  const canManage = can('documents.templates.manage');

  const templates = useResource<{ templates: TemplateRow[] }>('/admin/documents/templates');
  const rows = useMemo(
    () => (Array.isArray(templates.data) ? templates.data : listFrom(recordFrom(templates.data, 'templates'), 'templates')) as TemplateRow[],
    [templates.data]
  );
  const families = useMemo(() => Array.from(new Set(rows.map((row) => String(row.family ?? '')))).filter(Boolean).sort(), [rows]);
  const [family, setFamily] = useState<string>('ALL');
  const visible = useMemo(
    () => (family === 'ALL' ? rows : rows.filter((row) => String(row.family ?? '') === family)),
    [rows, family]
  );

  const [renderFor, setRenderFor] = useState<TemplateRow | null>(null);
  const [revisionId, setRevisionId] = useState('');
  const [sourceDomain, setSourceDomain] = useState('');
  const [variables, setVariables] = useState('{}');
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ documentId: string; url: string; expiresInSeconds: number } | null>(null);
  const [draft, setDraft] = useState({
    family: '', code: '', name: '', locale: 'en', contentType: 'text/html',
    body: '', changeNote: '', variableKey: '', variableType: 'STRING', variableRequired: false,
  });

  const createTemplate = async () => {
    const body: Record<string, unknown> = {
      family: draft.family.toUpperCase(),
      code: draft.code,
      name: draft.name,
      locale: draft.locale,
      contentType: draft.contentType,
      body: draft.body,
      changeNote: draft.changeNote || undefined,
      variables: draft.variableKey
        ? [{ key: draft.variableKey, valueType: draft.variableType, required: draft.variableRequired, source: 'INPUT' }]
        : [],
    };
    setBusy(true);
    try {
      await apiFetch('/v1/admin/documents/templates', { method: 'POST', body });
      toast.success('Template created');
      setCreating(false);
      setDraft({ family: '', code: '', name: '', locale: 'en', contentType: 'text/html', body: '', changeNote: '', variableKey: '', variableType: 'STRING', variableRequired: false });
      await templates.reload();
    } catch (e) {
      toast.error((e as Error).message || 'Could not create template');
    } finally {
      setBusy(false);
    }
  };

  const openRender = (template: TemplateRow) => {
    const latest = (template.revisions ?? [])[0];
    setRenderFor(template);
    setRevisionId(latest ? String(latest.id) : '');
    setResult(null);
    setVariables('{}');
  };

  const runRender = async () => {
    if (!renderFor) return;
    let parsedVariables: Record<string, unknown> = {};
    try {
      parsedVariables = variables.trim() ? JSON.parse(variables) : {};
    } catch {
      toast.error('Variables must be valid JSON');
      return;
    }
    setBusy(true);
    try {
      const output = (await apiFetch('/v1/admin/documents/render', {
        method: 'POST',
        body: {
          templateRevisionId: revisionId,
          sourceDomain: sourceDomain.toUpperCase(),
          variables: parsedVariables,
        },
      })) as { documentId: string; url: string; expiresInSeconds: number };
      setResult(output);
      toast.success('Document rendered');
    } catch (e) {
      toast.error((e as Error).message || 'Could not render document');
    } finally {
      setBusy(false);
    }
  };

  const columns: Column<TemplateRow>[] = [
    { key: 'name', header: 'Template', sortable: true, render: (row) => <span className="font-medium">{String(row.name ?? '—')}</span> },
    { key: 'family', header: 'Family', sortable: true, render: (row) => <Badge>{String(row.family ?? '—')}</Badge> },
    { key: 'code', header: 'Code', render: (row) => <code className="text-xs">{String(row.code ?? '—')}</code> },
    { key: 'locale', header: 'Locale', render: (row) => String(row.locale ?? '—') },
    { key: 'status', header: 'Status', render: (row) => <Badge>{String(row.status ?? 'DRAFT')}</Badge> },
    { key: 'revisions', header: 'Revisions', render: (row) => num((row.revisions ?? []).length) },
    { key: 'variables', header: 'Variables', render: (row) => num((row.variables ?? []).length) },
    { key: 'updatedAt', header: 'Updated', render: (row) => formatDateTime(row.updatedAt) },
    {
      key: 'actions',
      header: '',
      render: (row) =>
        canGenerate && (row.revisions ?? []).length > 0 ? (
          <Button variant="outline" onClick={() => openRender(row)}>Render</Button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Documents"
        subtitle="Versioned document templates and the generated files produced from them. Templates are managed in the Documents screen."
        actions={
          <>
            <Button variant="outline" onClick={() => void templates.reload()} disabled={templates.loading}>Refresh</Button>
            {canManage ? <Button onClick={() => setCreating(true)}>New template</Button> : null}
          </>
        }
      />
      {templates.error ? <Card className="border-[var(--danger-border)] text-sm">{templates.error}</Card> : null}

      {families.length > 1 ? (
        <Card>
          <Field label="Family">
            <select className="w-full max-w-xs rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm" value={family} onChange={(event) => setFamily(event.target.value)}>
              <option value="ALL">All families</option>
              {families.map((entry) => <option key={entry} value={entry}>{entry}</option>)}
            </select>
          </Field>
        </Card>
      ) : null}

      <Card>
        {templates.loading ? (
          <Spinner />
        ) : visible.length === 0 ? (
          <EmptyState
            title="No document templates yet"
            description="Templates carry the body and variables for invoices, contracts and letters. Add one to start generating documents."
          />
        ) : (
          <Table columns={columns} rows={visible} />
        )}
      </Card>

      {creating ? (
        <Modal
          title="New template"
          description="Templates are versioned. The first revision stores the body and the variables it accepts."
          onClose={() => setCreating(false)}
          footer={
            <>
              <Button variant="outline" onClick={() => setCreating(false)}>Cancel</Button>
              <Button
                onClick={() => void createTemplate()}
                disabled={busy || !draft.family.trim() || !draft.code.trim() || !draft.name.trim() || !draft.body.trim()}
              >
                {busy ? 'Saving…' : 'Create template'}
              </Button>
            </>
          }
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Family">
              <input
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm uppercase"
                placeholder="INVOICE"
                value={draft.family}
                onChange={(event) => setDraft({ ...draft, family: event.target.value.toUpperCase() })}
              />
              <span className="mt-1 block text-xs text-[var(--text-muted)]">Uppercase record type, for example INVOICE, CONTRACT, NDA or RECEIPT.</span>
            </Field>
            <Field label="Code"><input className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm" placeholder="standard-invoice" value={draft.code} onChange={(event) => setDraft({ ...draft, code: event.target.value })} /></Field>
            <Field label="Name"><input className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm" placeholder="Standard invoice" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></Field>
            <Field label="Locale"><input className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm" placeholder="en" value={draft.locale} onChange={(event) => setDraft({ ...draft, locale: event.target.value })} /></Field>
            <Field label="Content type">
              <select className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm" value={draft.contentType} onChange={(event) => setDraft({ ...draft, contentType: event.target.value })}>
                <option value="text/html">HTML</option>
                <option value="text/plain">Plain text</option>
                <option value="text/markdown">Markdown</option>
              </select>
            </Field>
            <Field label="Change note"><input className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm" placeholder="Initial revision" value={draft.changeNote} onChange={(event) => setDraft({ ...draft, changeNote: event.target.value })} /></Field>
          </div>
          <div className="mt-3">
            <Field label="Body">
              <textarea
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 font-mono text-xs"
                rows={8}
                placeholder="<html><body>Invoice {{invoice.number}}</body></html>"
                value={draft.body}
                onChange={(event) => setDraft({ ...draft, body: event.target.value })}
              />
            </Field>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <Field label="Variable key"><input className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm" placeholder="invoice.number" value={draft.variableKey} onChange={(event) => setDraft({ ...draft, variableKey: event.target.value })} /></Field>
            <Field label="Type">
              <select className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm" value={draft.variableType} onChange={(event) => setDraft({ ...draft, variableType: event.target.value })}>
                {['STRING', 'NUMBER', 'BOOLEAN', 'DATE', 'MONEY', 'JSON'].map((type) => <option key={type} value={type}>{type}</option>)}
              </select>
            </Field>
            <Field label="Required">
              <select className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm" value={draft.variableRequired ? 'yes' : 'no'} onChange={(event) => setDraft({ ...draft, variableRequired: event.target.value === 'yes' })}>
                <option value="no">Optional</option>
                <option value="yes">Required</option>
              </select>
            </Field>
          </div>
        </Modal>
      ) : null}

      {renderFor ? (
        <Modal
          title={`Render ${String(renderFor.name ?? 'document')}`}
          description="Rendering stores a private copy and returns a short-lived download link."
          onClose={() => setRenderFor(null)}
          footer={
            <>
              <Button variant="outline" onClick={() => setRenderFor(null)}>Close</Button>
              <Button onClick={() => void runRender()} disabled={busy || !revisionId || !sourceDomain.trim()}>
                {busy ? 'Rendering…' : 'Render document'}
              </Button>
            </>
          }
        >
          <div className="grid gap-3">
            <Field label="Revision">
              <select className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm" value={revisionId} onChange={(event) => setRevisionId(event.target.value)}>
                {(renderFor.revisions ?? []).map((revision) => (
                  <option key={String(revision.id)} value={String(revision.id)}>
                    Revision {String(revision.revision ?? '?')}
                    {revision.changeNote ? ` — ${String(revision.changeNote)}` : ''}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Source domain">
              <input
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm uppercase"
                placeholder="INVOICE"
                value={sourceDomain}
                onChange={(event) => setSourceDomain(event.target.value.toUpperCase())}
              />
              <span className="mt-1 block text-xs text-[var(--text-muted)]">Uppercase record type this document belongs to, for example INVOICE or CONTRACT.</span>
            </Field>
            <Field label="Variables (JSON)">
              <textarea
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 font-mono text-xs"
                rows={5}
                value={variables}
                onChange={(event) => setVariables(event.target.value)}
              />
            </Field>
            {result ? (
              <p className="text-sm">
                Rendered as document <code className="text-xs">{result.documentId}</code>.{' '}
                <a className="text-[var(--info-fg)] underline" href={result.url} target="_blank" rel="noreferrer">
                  Open download link
                </a>{' '}
                (expires in {Math.round(result.expiresInSeconds / 60)} minutes)
              </p>
            ) : null}
          </div>
        </Modal>
      ) : null}
    </div>
  );
}