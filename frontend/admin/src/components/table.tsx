import { Suspense, lazy, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  LuSearch, LuArrowUpDown, LuArrowUp, LuArrowDown, LuPencil, LuTrash2, LuChevronLeft, LuChevronRight,
  LuDownload, LuX, LuFilter,
} from 'react-icons/lu';
import { useI18n } from '@angisoft/i18n';
import { IconButton, OverlayContext, EmptyState, useMediaQuery } from './ui';
import { inferInsights, type InsightsConfig } from './insightsInfer';

// Charts stream in after the table so list pages paint immediately.
const DataInsights = lazy(() => import('./insights').then((m) => ({ default: m.DataInsights })));

export interface Column<T> {
  key: string;
  header: string;
  render?: (row: T) => ReactNode;
  /** Opt out of header sorting for computed columns. */
  sortable?: boolean;
  align?: 'left' | 'right' | 'center';
  className?: string;
}

const comparable = (v: unknown): number | string => {
  if (v === null || v === undefined || v === '') return '';
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string') {
    if (/^\d{4}-\d{2}-\d{2}/.test(v)) {
      const t = new Date(v).getTime();
      if (Number.isFinite(t)) return t;
    }
    const n = Number(v.replace(/,/g, ''));
    if (v.trim() !== '' && Number.isFinite(n)) return n;
    return v.toLowerCase();
  }
  return '';
};

const searchText = (row: Record<string, unknown>): string =>
  Object.values(row)
    .map((v) => {
      if (v === null || v === undefined) return '';
      if (typeof v === 'object') {
        const o = v as Record<string, unknown>;
        return [o.name, o.title, o.email, o.firstName, o.lastName].filter(Boolean).join(' ');
      }
      return String(v);
    })
    .join(' ')
    .toLowerCase();

const csvCell = (v: unknown) => {
  if (v === null || v === undefined) return '""';
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return `"${s.replace(/"/g, '""')}"`;
};

export function Table<T extends { id: string | number }>({
  columns,
  rows,
  onEdit,
  onDelete,
  onRowClick,
  insights,
  searchable,
  pageSize = 20,
  emptyTitle,
  emptyDescription,
  emptyAction,
  toolbar,
  exportName,
}: {
  columns: Column<T>[];
  rows: T[];
  onEdit?: (row: T) => void;
  onDelete?: (row: T) => void;
  onRowClick?: (row: T) => void;
  /** Page-level analytics header. Auto on for top-level lists; pass `false` to hide. */
  insights?: boolean | InsightsConfig;
  searchable?: boolean;
  pageSize?: number;
  emptyTitle?: string;
  emptyDescription?: ReactNode;
  emptyAction?: ReactNode;
  toolbar?: ReactNode;
  exportName?: string;
}) {
  const { t } = useI18n();
  const inOverlay = useContext(OverlayContext);
  const isMobile = useMediaQuery('(max-width: 767px)');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<string>('');
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' } | null>(null);
  const [page, setPage] = useState(0);

  const recs = rows as unknown as Record<string, unknown>[];
  const inf = useMemo(() => inferInsights(recs, typeof insights === 'object' ? insights : undefined), [recs, insights]);
  const statuses = useMemo(() => {
    if (!inf.statusKey) return [];
    const set = new Set<string>();
    recs.forEach((r) => {
      const s = inf.statusOf(r);
      if (s) set.add(s);
    });
    return [...set].sort();
  }, [recs, inf]);

  const showSearch = searchable ?? rows.length > 6;
  const showInsights = !inOverlay && insights !== false && rows.length >= 3;

  const filtered = useMemo(() => {
    let out = rows;
    if (status) out = out.filter((r) => inf.statusOf(r as unknown as Record<string, unknown>) === status);
    const q = query.trim().toLowerCase();
    if (q) out = out.filter((r) => searchText(r as unknown as Record<string, unknown>).includes(q));
    if (sort) {
      const dir = sort.dir === 'asc' ? 1 : -1;
      out = [...out].sort((a, b) => {
        const av = comparable((a as unknown as Record<string, unknown>)[sort.key]);
        const bv = comparable((b as unknown as Record<string, unknown>)[sort.key]);
        if (av === bv) return 0;
        if (av === '') return 1;
        if (bv === '') return -1;
        return av > bv ? dir : -dir;
      });
    }
    return out;
  }, [rows, query, status, sort, inf]);

  useEffect(() => setPage(0), [query, status, sort, rows.length]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pages - 1);
  const visible = filtered.slice(safePage * pageSize, safePage * pageSize + pageSize);
  const hasActions = Boolean(onEdit || onDelete);

  const sortableKey = (c: Column<T>) =>
    c.sortable !== false && recs.some((r) => {
      const v = r[c.key];
      return v !== undefined && v !== null && typeof v !== 'object';
    });

  const toggleSort = (key: string) =>
    setSort((s) => (!s || s.key !== key ? { key, dir: 'asc' } : s.dir === 'asc' ? { key, dir: 'desc' } : null));

  const exportCsv = () => {
    const keys = columns.map((c) => c.key);
    const lines = [columns.map((c) => csvCell(c.header)).join(','), ...filtered.map((r) => keys.map((k) => csvCell((r as unknown as Record<string, unknown>)[k])).join(','))];
    const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `${exportName ?? 'export'}-${new Date().toISOString().slice(0, 10)}.csv` });
    a.click();
    URL.revokeObjectURL(url);
  };

  const cell = (c: Column<T>, row: T): ReactNode => {
    if (c.render) return c.render(row);
    const v = (row as unknown as Record<string, unknown>)[c.key];
    if (v === null || v === undefined || v === '') return <span className="text-[var(--text-muted)]">—</span>;
    if (typeof v === 'boolean') return v ? 'Yes' : 'No';
    if (typeof v === 'object') {
      const o = v as Record<string, unknown>;
      const label = o.name ?? o.title ?? o.email ?? ([o.firstName, o.lastName].filter(Boolean).join(' ') || null);
      return label ? String(label) : <span className="text-[var(--text-muted)]">—</span>;
    }
    return String(v);
  };

  const actions = (row: T) => (
    <div className="inline-flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
      {onEdit ? <IconButton icon={LuPencil} label={t('common.edit')} onClick={() => onEdit(row)} /> : null}
      {onDelete ? <IconButton icon={LuTrash2} label={t('common.delete')} tone="danger" onClick={() => onDelete(row)} /> : null}
    </div>
  );

  return (
    <div className="min-w-0">
      {showInsights ? (
        <Suspense fallback={<div className="skeleton mb-5 h-14 w-full rounded-xl" />}>
          <DataInsights rows={recs} config={typeof insights === 'object' ? insights : undefined} />
        </Suspense>
      ) : null}

      <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[0_1px_2px_rgb(var(--shadow-color)/0.04)]">
        {showSearch || statuses.length > 1 || toolbar || rows.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] px-3 py-2.5">
            {showSearch ? (
              <label className="relative flex min-w-48 flex-1 items-center sm:max-w-xs">
                <LuSearch className="pointer-events-none absolute left-3 size-4 text-[var(--text-muted)]" aria-hidden="true" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search…"
                  aria-label="Search records"
                  className="min-h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg-primary)] pl-9 pr-8 text-sm outline-none focus:border-[var(--color-primary)] focus:ring-3 focus:ring-[var(--focus-ring)]"
                />
                {query ? (
                  <button type="button" onClick={() => setQuery('')} aria-label="Clear search" className="absolute right-2 text-[var(--text-muted)] hover:text-[var(--text-primary)]">
                    <LuX className="size-4" aria-hidden="true" />
                  </button>
                ) : null}
              </label>
            ) : null}
            {statuses.length > 1 ? (
              <label className="relative flex items-center">
                <LuFilter className="pointer-events-none absolute left-3 size-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  aria-label="Filter by status"
                  className="min-h-9 rounded-lg border border-[var(--border)] bg-[var(--bg-primary)] pl-8 pr-3 text-sm outline-none focus:border-[var(--color-primary)]"
                >
                  <option value="">All statuses</option>
                  {statuses.map((s) => (
                    <option key={s} value={s}>{s.replace(/[_-]+/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}</option>
                  ))}
                </select>
              </label>
            ) : null}
            {toolbar}
            <span className="ml-auto text-xs tabular-nums text-[var(--text-muted)]">
              {filtered.length === rows.length ? `${rows.length.toLocaleString('en-KE')} total` : `${filtered.length.toLocaleString('en-KE')} of ${rows.length.toLocaleString('en-KE')}`}
            </span>
            {rows.length > 0 ? (
              <IconButton icon={LuDownload} label="Export CSV" onClick={exportCsv} />
            ) : null}
          </div>
        ) : null}

        {filtered.length === 0 ? (
          <div className="p-4">
            {rows.length === 0 ? (
              <EmptyState title={emptyTitle ?? t('common.noRecords')} description={emptyDescription} action={emptyAction} />
            ) : (
              <EmptyState icon={LuSearch} title="No matches" description="Try a different search term or clear the status filter."
                action={<button type="button" onClick={() => { setQuery(''); setStatus(''); }} className="text-sm font-medium text-[var(--color-primary)] hover:underline">Clear filters</button>} />
            )}
          </div>
        ) : isMobile ? (
          <ul className="divide-y divide-[var(--border-light)]">
            {visible.map((row) => (
              <li key={row.id} className={`px-4 py-3 ${onRowClick ? 'cursor-pointer active:bg-[var(--surface-hover)]' : ''}`} onClick={onRowClick ? () => onRowClick(row) : undefined}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 font-medium">{cell(columns[0], row)}</div>
                  {hasActions ? actions(row) : null}
                </div>
                <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
                  {columns.slice(1).map((c) => (
                    <div key={c.key} className="min-w-0">
                      <dt className="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">{c.header}</dt>
                      <dd className="min-w-0 truncate">{cell(c, row)}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--bg-primary)]/60 text-left">
                  {columns.map((c) => {
                    const canSort = sortableKey(c);
                    const active = sort?.key === c.key;
                    const SortIcon = !active ? LuArrowUpDown : sort?.dir === 'asc' ? LuArrowUp : LuArrowDown;
                    return (
                      <th key={c.key} scope="col" aria-sort={active ? (sort?.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                        className={`whitespace-nowrap px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] ${c.align === 'right' ? 'text-right' : ''}`}>
                        {canSort ? (
                          <button type="button" onClick={() => toggleSort(c.key)} className={`group inline-flex items-center gap-1 uppercase hover:text-[var(--text-primary)] ${active ? 'text-[var(--text-primary)]' : ''}`}>
                            {c.header}
                            <SortIcon className={`size-3 ${active ? '' : 'opacity-0 group-hover:opacity-60'}`} aria-hidden="true" />
                          </button>
                        ) : (
                          c.header
                        )}
                      </th>
                    );
                  })}
                  {hasActions ? <th scope="col" className="w-24 px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">{t('common.actions')}</th> : null}
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => (
                  <tr
                    key={row.id}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    className={`group border-b border-[var(--border-light)] transition-colors last:border-0 hover:bg-[var(--surface-hover)]/70 ${onRowClick ? 'cursor-pointer' : ''}`}
                  >
                    {columns.map((c, ci) => (
                      <td key={c.key} className={`px-4 py-3 align-middle ${ci === 0 ? 'font-medium' : 'text-[var(--text-secondary)]'} ${c.align === 'right' ? 'text-right tabular-nums' : ''} ${c.className ?? ''}`}>
                        {cell(c, row)}
                      </td>
                    ))}
                    {hasActions ? <td className="px-3 py-2 text-right">{actions(row)}</td> : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {pages > 1 ? (
          <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] px-4 py-2.5 text-xs text-[var(--text-muted)]">
            <span className="tabular-nums">
              {safePage * pageSize + 1}–{Math.min(filtered.length, (safePage + 1) * pageSize)} of {filtered.length.toLocaleString('en-KE')}
            </span>
            <div className="flex items-center gap-1">
              <IconButton icon={LuChevronLeft} label="Previous page" disabled={safePage === 0} onClick={() => setPage(safePage - 1)} />
              <span className="px-2 tabular-nums">Page {safePage + 1} / {pages}</span>
              <IconButton icon={LuChevronRight} label="Next page" disabled={safePage >= pages - 1} onClick={() => setPage(safePage + 1)} />
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
