/* Shared read-only data helpers for the namespaced-domain admin screens. */

import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '@/lib/adminApi';

/* eslint-disable @typescript-eslint/no-explicit-any -- domain payloads are heterogeneous by design */
export type ApiRow = { id: string | number; [key: string]: any };

/** Accepts bare arrays and any named array wrapper used by these endpoints. */
export function listFrom(data: unknown, ...keys: string[]): ApiRow[] {
  if (Array.isArray(data)) return data as unknown as ApiRow[];
  if (!data || typeof data !== 'object') return [];
  const obj = data as Record<string, unknown>;
  for (const key of keys) {
    if (Array.isArray(obj[key])) return obj[key] as unknown as ApiRow[];
  }
  for (const value of Object.values(obj)) {
    if (Array.isArray(value)) return value as unknown as ApiRow[];
  }
  return [];
}

export function recordFrom(data: unknown, ...keys: string[]): ApiRow {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {} as ApiRow;
  const obj = data as Record<string, unknown>;
  for (const key of keys) {
    const value = obj[key];
    if (value && typeof value === 'object' && !Array.isArray(value)) return value as unknown as ApiRow;
  }
  return obj as unknown as ApiRow;
}

export function valueFrom(data: unknown, key: string, fallback: unknown = null): any {
  if (!data || typeof data !== 'object') return fallback;
  const value = (data as Record<string, unknown>)[key];
  return value === undefined || value === null ? fallback : value;
}

/** Number-safe rendering for numeric payload fields that arrive as strings. */
export function num(value: unknown, fallback = '—'): string {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  return n.toLocaleString();
}

export interface ResourceState<T> {
  data: T;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
}

/** Fetch one endpoint through the shared apiFetch (auth + CSRF + refresh retry). */
export function useResource<T = ApiRow[]>(path: string | null): ResourceState<T> {
  const [data, setData] = useState<T>([] as unknown as T);
  const [loading, setLoading] = useState(Boolean(path));
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    try {
      setData((await apiFetch(`/v1${path}`)) as T);
      setError(null);
    } catch (e) {
      setError((e as Error).message || 'Could not load this data.');
      setData([] as unknown as T);
    } finally {
      setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    void load();
  }, [load]);

  return { data, loading, error, reload: load };
}

/** Column definitions derived from a record, for tables over open-ended rows. */
export function columnsFrom(
  rows: ApiRow[],
  preferred: { key: string; header: string }[],
  max = 8
): { key: string; header: string }[] {
  const seen = new Set<string>();
  const out: { key: string; header: string }[] = [];
  for (const column of preferred) {
    if (seen.has(column.key)) continue;
    seen.add(column.key);
    out.push(column);
  }
  if (rows.length > 0) {
    for (const key of Object.keys(rows[0])) {
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ key, header: key.replace(/([a-z0-9])([A-Z])/g, '$1 $2') });
      if (out.length >= max) break;
    }
  }
  return out.slice(0, max);
}