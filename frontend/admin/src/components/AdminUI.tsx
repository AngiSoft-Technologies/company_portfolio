import { useState, useEffect } from 'react';
import { toast } from '@angisoft/utils';
import { useI18n } from '@angisoft/i18n';
import { apiFetch } from '@/lib/adminApi';

/**
 * Shared admin primitives — data fetching + tailwind UI building blocks.
 * Admin screens compose these; no external table/form lib needed for v1.
 */

export interface CrudConfig<T> {
  endpoint: string;
  transform?: (rows: unknown) => T[];
}

export interface CrudState<T> {
  rows: T[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  remove: (id: string) => Promise<boolean>;
}

export function normalizeRows<T>(data: unknown, transform?: (rows: unknown) => T[]): T[] {
  if (transform) return transform(data);
  const d = data as Record<string, unknown>;
  if (Array.isArray(d)) return d as T[];
  if (Array.isArray(d?.data)) return d.data as T[];
  if (Array.isArray(d?.items)) return d.items as T[];
  if (Array.isArray(d?.results)) return d.results as T[];
  return [];
}

/**
 * All admin data access goes through `apiFetch`, which uses the same-origin
 * `/v1/*` proxy, the in-memory Bearer token, the CSRF double-submit header,
 * and the 401 refresh retry. A raw `fetch` here silently produced anonymous
 * requests that every guarded endpoint rejected.
 */
export function adminHeaders(): Record<string, string> {
  return { 'Content-Type': 'application/json' };
}

export function useCrud<T, C extends CrudConfig<T> = CrudConfig<T>>(config: C): CrudState<T> {
  const [rows, setRows] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { t } = useI18n();

  const refresh = async () => {
    setLoading(true);
    try {
      const json = await apiFetch(`/v1${config.endpoint}`);
      setRows(normalizeRows<T>(json, config.transform));
      setError(null);
    } catch (e) {
      setError((e as Error).message || t('common.failedToLoad'));
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  const remove = async (id: string): Promise<boolean> => {
    try {
      await apiFetch(`/v1${config.endpoint}/${id}`, { method: 'DELETE' });
      toast.success(t('common.deleted'));
      await refresh();
      return true;
    } catch (e) {
      toast.error((e as Error).message || t('common.deleteFailed'));
      return false;
    }
  };

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { rows, loading, error, refresh, remove };
}

// ─── UI primitives ─────────────────────────────────────────────────────────
// The design system lives in ./ui (primitives), ./table (data grid with
// insights) and ./charts (Recharts kit). Re-exported here so every page's
// existing `@/components` import picks up the revamp unchanged.
export {
  Card, PageHeader, Toolbar, Spinner, EmptyState, Alert, Button, IconButton, Field, inputClass, Tabs,
  DeltaBadge, StatCard, KeyValue, LinkRow, Modal, ConfirmHost, confirmAction, OverlayContext,
  useMediaQuery, useStoredState, type DeltaValue,
} from './ui';
export { Table, type Column } from './table';
export { inferInsights, type InsightsConfig } from './insightsInfer';
