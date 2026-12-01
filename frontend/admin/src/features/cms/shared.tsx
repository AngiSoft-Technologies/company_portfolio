import type { ReactNode } from 'react';
import { LuPencil, LuPlus } from 'react-icons/lu';
import { apiFetch } from '@/lib/adminApi';
import { Badge } from '@/lib/Badge';
import { Alert, Modal } from '@/components/ui';

export function formatDate(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString();
}

export function truncate(value: unknown, len = 60): string {
  const s = String(value ?? '');
  return s.length > len ? `${s.slice(0, len)}…` : s;
}

export function StatusBadge({
  on,
  onLabel = 'Active',
  offLabel = 'Inactive',
}: {
  on: unknown;
  onLabel?: string;
  offLabel?: string;
}) {
  return <Badge tone={on ? 'green' : 'slate'}>{on ? onLabel : offLabel}</Badge>;
}

/** CMS edit dialog — delegates to the design-system Modal (focus trap, Esc, scroll lock). */
export function ModalShell({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Modal title={title} onClose={onClose} size="lg" icon={/^new\b/i.test(title) ? LuPlus : LuPencil}>
      {children}
    </Modal>
  );
}

/**
 * Persists a CMS record.
 *
 * Delegates to the shared `apiFetch` so every write carries the in-memory
 * Bearer token and the CSRF double-submit header. A raw `fetch` here produced
 * anonymous requests that every guarded CMS route rejects.
 */
export async function saveJson(
  method: 'POST' | 'PUT' | 'PATCH',
  endpoint: string,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const json = (await apiFetch(`/v1${endpoint}`, { method, body })) as Record<string, unknown> | null;
  return json ?? {};
}

export function SaveStatus({ error, success }: { error: string | null; success: boolean }) {
  if (success) return <Alert tone="success">Saved successfully.</Alert>;
  if (error) return <Alert tone="danger" title="Couldn't save">{error}</Alert>;
  return null;
}
