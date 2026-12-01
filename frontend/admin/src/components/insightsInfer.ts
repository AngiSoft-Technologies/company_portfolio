/**
 * Field inference for module insights — kept chart-free so tables can use it
 * without pulling the chart bundle; the visual panel lazy-loads separately.
 */
export type Row = Record<string, unknown>;

export interface InsightsConfig {
  dateKey?: string;
  statusKey?: string;
  moneyKey?: string;
  categoryKey?: string;
  titleKey?: string;
  /** Statuses (lowercase substrings) that count as "needs attention". */
  attention?: string[];
  /** Noun for counts, e.g. "booking". */
  noun?: string;
}

const DATE_KEYS = ['createdAt', 'submittedAt', 'issuedAt', 'date', 'workDate', 'startDate', 'publishedAt', 'updatedAt'];
const STATUS_KEYS = ['status', 'stage', 'state', 'currentStage', 'approvalStatus', 'paymentStatus'];
const BOOL_STATUS = [['active', 'Active', 'Inactive'], ['published', 'Published', 'Draft'], ['confirmed', 'Confirmed', 'Unconfirmed'], ['enabled', 'Enabled', 'Disabled'], ['read', 'Read', 'Unread']] as const;
const MONEY_KEYS = ['amount', 'total', 'value', 'balanceDue', 'grossTotal', 'netTotal', 'netAmount', 'grossAmount', 'price', 'budgetAmount', 'quotedAmount', 'amountPaid', 'targetAmount'];
const CATEGORY_KEYS = ['source', 'type', 'category', 'channel', 'provider', 'priority', 'projectType', 'enquiryType', 'requestType', 'department', 'role', 'entityType', 'audience', 'method', 'kind', 'platform', 'location', 'currency'];
const TITLE_KEYS = ['title', 'name', 'subject', 'number', 'publicReference', 'reference', 'fullName', 'label', 'question', 'key', 'email', 'slug'];
const ATTENTION = ['pending', 'overdue', 'failed', 'open', 'new', 'submitted', 'under_review', 'review', 'draft', 'unmatched', 'mismatch', 'escalat', 'breach', 'disput', 'awaiting', 'blocked', 'at_risk'];

export const ts = (v: unknown) => {
  if (v === null || v === undefined || v === '') return NaN;
  const n = new Date(String(v)).getTime();
  return Number.isFinite(n) ? n : NaN;
};
export const num = (v: unknown) => {
  if (typeof v === 'number') return v;
  if (typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v.replace(/,/g, '')))) return Number(v.replace(/,/g, ''));
  return NaN;
};
export const pretty = (s: string) => s.replace(/[_-]+/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

function share(rows: Row[], key: string, test: (v: unknown) => boolean) {
  if (!rows.length) return 0;
  return rows.filter((r) => test(r[key])).length / rows.length;
}

export function inferInsights(rows: Row[], cfg: InsightsConfig = {}) {
  const sample = rows.slice(0, 200);
  const has = (k: string) => sample.some((r) => r[k] !== undefined && r[k] !== null && r[k] !== '');
  const dateKey = cfg.dateKey ?? DATE_KEYS.find((k) => has(k) && share(sample, k, (v) => Number.isFinite(ts(v))) >= 0.5);

  let statusKey = cfg.statusKey ?? STATUS_KEYS.find((k) => {
    if (!has(k)) return false;
    const vals = new Set(sample.map((r) => r[k]).filter((v) => typeof v === 'string'));
    return vals.size >= 1 && vals.size <= 14;
  });
  let statusOf: (r: Row) => string | null = (r) => (statusKey && typeof r[statusKey] === 'string' ? String(r[statusKey]) : null);
  if (!statusKey) {
    const b = BOOL_STATUS.find(([k]) => sample.some((r) => typeof r[k] === 'boolean'));
    if (b) {
      statusKey = b[0];
      statusOf = (r) => (typeof r[b[0]] === 'boolean' ? (r[b[0]] ? b[1] : b[2]) : null);
    }
  }

  const moneyKey = cfg.moneyKey ?? MONEY_KEYS.find((k) => has(k) && share(sample, k, (v) => Number.isFinite(num(v))) >= 0.5);
  const categoryKey = cfg.categoryKey ?? CATEGORY_KEYS.find((k) => {
    if (!has(k) || k === statusKey) return false;
    const vals = new Set(sample.map((r) => r[k]).filter((v) => typeof v === 'string' && v));
    return vals.size >= 2 && vals.size <= 24;
  });
  const titleKey = cfg.titleKey ?? TITLE_KEYS.find((k) => has(k) && typeof sample.find((r) => r[k])?.[k] === 'string');
  const attention = cfg.attention ?? ATTENTION;
  const needsAttention = (r: Row) => {
    const s = statusOf(r)?.toLowerCase();
    return Boolean(s && attention.some((a) => s.includes(a)));
  };
  return { dateKey, statusKey, statusOf, moneyKey, categoryKey, titleKey, needsAttention };
}
