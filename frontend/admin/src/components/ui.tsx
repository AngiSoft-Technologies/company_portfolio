import {
  createContext, useCallback, useEffect, useId, useMemo, useRef, useState,
  type MouseEvent as ReactMouseEvent, type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import type { IconType } from 'react-icons';
import {
  LuInbox, LuLoaderCircle, LuX, LuCircleAlert, LuCircleCheck, LuTriangleAlert, LuInfo, LuRefreshCw,
  LuArrowUpRight, LuArrowDownRight, LuMinus, LuChevronRight, LuTrash2,
} from 'react-icons/lu';
import { findActiveLink } from '@/layouts/navConfig';

/**
 * AngiSoft admin design system — the primitives every admin page composes.
 * Props stay backwards compatible with the v1 primitives so all pages pick up
 * the revamp without edits; new props are optional.
 */

// ─── layout ──────────────────────────────────────────────────────────────

export function Card({
  children, className = '', title, subtitle, actions, icon: Icon, padded = true,
}: {
  children?: ReactNode;
  className?: string;
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  icon?: IconType;
  padded?: boolean;
}) {
  return (
    <section className={`min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[0_1px_2px_rgb(var(--shadow-color)/0.04)] ${padded ? 'p-5' : ''} ${className}`}>
      {title || actions ? (
        <header className={`flex items-start justify-between gap-3 ${padded ? 'mb-4' : 'border-b border-[var(--border)] px-5 py-4'}`}>
          <div className="flex min-w-0 items-start gap-3">
            {Icon ? (
              <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-[var(--info-bg)] text-[var(--info-fg)]">
                <Icon className="size-4" aria-hidden="true" />
              </span>
            ) : null}
            <div className="min-w-0">
              {title ? <h2 className="text-balance text-sm font-semibold">{title}</h2> : null}
              {subtitle ? <p className="mt-0.5 text-pretty text-xs text-[var(--text-muted)]">{subtitle}</p> : null}
            </div>
          </div>
          {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
        </header>
      ) : null}
      {children}
    </section>
  );
}

export function PageHeader({
  title, subtitle, actions, icon, meta,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  icon?: IconType;
  meta?: ReactNode;
}) {
  const location = useLocation();
  const active = findActiveLink(location.pathname);
  const Icon = icon ?? active?.link.icon;
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex min-w-0 items-start gap-3.5">
        {Icon ? (
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-[var(--info-border)] bg-[var(--info-bg)] text-[var(--info-fg)]">
            <Icon className="size-5" aria-hidden="true" />
          </span>
        ) : null}
        <div className="min-w-0">
          {active && active.link.to !== '/' ? (
            <div className="mb-0.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">{active.group.title}</div>
          ) : null}
          <h1 className="text-balance text-2xl font-semibold tracking-tight">{title}</h1>
          {subtitle ? <p className="mt-1 max-w-2xl text-pretty text-sm text-[var(--text-muted)]">{subtitle}</p> : null}
          {meta ? <div className="mt-2 flex flex-wrap items-center gap-2">{meta}</div> : null}
        </div>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2 sm:justify-end">{actions}</div> : null}
    </div>
  );
}

export function Toolbar({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`mb-4 flex flex-wrap items-center gap-2 ${className}`}>{children}</div>;
}

// ─── feedback ────────────────────────────────────────────────────────────

export function Spinner({ size = 32, label }: { size?: number; label?: string }) {
  if (size <= 20) {
    return <LuLoaderCircle className="animate-spin text-[var(--text-muted)]" style={{ width: size, height: size }} aria-label={label ?? 'Loading'} />;
  }
  return (
    <div role="status" aria-label={label ?? 'Loading'} className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
      <div className="flex items-center gap-3 border-b border-[var(--border)] px-4 py-3">
        <div className="skeleton h-8 w-56" />
        <div className="ml-auto skeleton h-8 w-24" />
      </div>
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex items-center gap-4 border-b border-[var(--border-light)] px-4 py-3.5 last:border-0">
          <div className="skeleton size-8 rounded-full" />
          <div className="flex-1 space-y-2">
            <div className="skeleton h-3" style={{ width: `${55 - (i % 3) * 10}%` }} />
            <div className="skeleton h-2.5 w-1/4" />
          </div>
          <div className="skeleton h-5 w-16 rounded-full" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  title, description, icon: Icon = LuInbox, action,
}: { title?: string; description?: ReactNode; icon?: IconType; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border)] px-6 py-14 text-center">
      <span className="mb-3 flex size-12 items-center justify-center rounded-full bg-[var(--surface-hover)] text-[var(--text-muted)]">
        <Icon className="size-6" aria-hidden="true" />
      </span>
      <p className="text-sm font-semibold">{title ?? 'Nothing here yet'}</p>
      <p className="mt-1 max-w-sm text-pretty text-sm text-[var(--text-muted)]">
        {description ?? 'Records appear here as soon as they are created.'}
      </p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

type Tone = 'info' | 'success' | 'warning' | 'danger';
const TONE_ICON: Record<Tone, IconType> = { info: LuInfo, success: LuCircleCheck, warning: LuTriangleAlert, danger: LuCircleAlert };

export function Alert({
  tone = 'info', title, children, onRetry, className = '',
}: { tone?: Tone; title?: ReactNode; children?: ReactNode; onRetry?: () => void; className?: string }) {
  const Icon = TONE_ICON[tone];
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={`flex items-start gap-3 rounded-lg border px-4 py-3 text-sm ${className}`}
      style={{ borderColor: `var(--${tone}-border)`, background: `var(--${tone}-bg)` }}
    >
      <Icon className="mt-0.5 size-4 shrink-0" style={{ color: `var(--${tone}-fg)` }} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {title ? <p className="font-medium" style={{ color: `var(--${tone}-fg)` }}>{title}</p> : null}
        {children ? <div className={`text-pretty ${title ? 'mt-0.5' : ''} text-[var(--text-secondary)]`}>{children}</div> : null}
      </div>
      {onRetry ? (
        <button type="button" onClick={onRetry} className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium hover:bg-[var(--surface-hover)]">
          <LuRefreshCw className="size-3.5" aria-hidden="true" /> Retry
        </button>
      ) : null}
    </div>
  );
}

// ─── actions ─────────────────────────────────────────────────────────────

type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost' | 'subtle';

const BUTTON_STYLES: Record<ButtonVariant, string> = {
  primary: 'bg-[var(--color-primary)] text-white shadow-sm hover:bg-[var(--color-primary-dark)] active:translate-y-px',
  secondary: 'border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] shadow-sm hover:bg-[var(--surface-hover)]',
  outline: 'border border-[var(--border)] bg-transparent text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]',
  danger: 'bg-[var(--color-error)] text-white shadow-sm hover:brightness-95 active:translate-y-px',
  ghost: 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]',
  subtle: 'bg-[var(--info-bg)] text-[var(--info-fg)] hover:brightness-95',
};

export function Button({
  children, onClick, variant = 'primary', type = 'button', className = '', disabled = false, loading = false,
  icon: Icon, size = 'md', title, ...rest
}: {
  children?: ReactNode;
  onClick?: (e: ReactMouseEvent<HTMLButtonElement>) => void;
  variant?: ButtonVariant;
  type?: 'button' | 'submit' | 'reset';
  className?: string;
  disabled?: boolean;
  loading?: boolean;
  icon?: IconType;
  size?: 'sm' | 'md';
  title?: string;
  'aria-label'?: string;
}) {
  const sizing = size === 'sm' ? 'min-h-8 px-2.5 text-xs gap-1.5' : 'min-h-10 px-4 text-sm gap-2';
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || loading}
      title={title}
      aria-label={rest['aria-label']}
      className={`inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-lg font-medium transition-[background-color,color,filter,transform] disabled:cursor-not-allowed disabled:opacity-55 ${sizing} ${BUTTON_STYLES[variant]} ${className}`}
    >
      {loading ? <LuLoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : Icon ? <Icon className={size === 'sm' ? 'size-3.5' : 'size-4'} aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

export function IconButton({
  icon: Icon, label, onClick, tone = 'default', disabled,
}: { icon: IconType; label: string; onClick?: () => void; tone?: 'default' | 'danger'; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`inline-flex size-8 items-center justify-center rounded-md border border-transparent transition-colors disabled:opacity-50 ${
        tone === 'danger'
          ? 'text-[var(--text-muted)] hover:border-[var(--danger-border)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger-fg)]'
          : 'text-[var(--text-muted)] hover:border-[var(--border)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
      }`}
    >
      <Icon className="size-4" aria-hidden="true" />
    </button>
  );
}

// ─── forms ───────────────────────────────────────────────────────────────

export function Field({
  label, children, hint, error, required,
}: { label: string; children: ReactNode; hint?: ReactNode; error?: ReactNode; required?: boolean }) {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-center gap-1 text-sm font-medium text-[var(--text-secondary)]">
        {label}
        {required ? <span className="text-[var(--danger-fg)]" aria-hidden="true">*</span> : null}
      </span>
      {children}
      {error ? (
        <span className="mt-1 flex items-center gap-1 text-xs text-[var(--danger-fg)]"><LuCircleAlert className="size-3.5" aria-hidden="true" />{error}</span>
      ) : hint ? (
        <span className="mt-1 block text-xs text-[var(--text-muted)]">{hint}</span>
      ) : null}
    </label>
  );
}

export const inputClass =
  'admin-input rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text-primary)] shadow-[inset_0_1px_1px_rgb(var(--shadow-color)/0.04)] outline-none transition-[border-color,box-shadow] placeholder:text-[var(--text-muted)] hover:border-[var(--text-muted)]/50 focus:border-[var(--color-primary)] focus:ring-3 focus:ring-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-60';

// ─── data display ────────────────────────────────────────────────────────

export function Tabs<T extends string>({
  tabs, value, onChange, className = '',
}: { tabs: { id: T; label: string; icon?: IconType; count?: number }[]; value: T; onChange: (id: T) => void; className?: string }) {
  return (
    <div role="tablist" className={`mb-4 flex gap-1 overflow-x-auto border-b border-[var(--border)] ${className}`}>
      {tabs.map((t) => {
        const Icon = t.icon;
        const on = t.id === value;
        return (
          <button
            key={t.id}
            role="tab"
            type="button"
            aria-selected={on}
            onClick={() => onChange(t.id)}
            className={`-mb-px inline-flex min-h-10 shrink-0 items-center gap-2 border-b-2 px-3 text-sm transition-colors ${
              on ? 'border-[var(--color-primary)] font-medium text-[var(--text-primary)]' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {Icon ? <Icon className="size-4" aria-hidden="true" /> : null}
            {t.label}
            {t.count !== undefined ? (
              <span className={`rounded-full px-1.5 text-[11px] tabular-nums ${on ? 'bg-[var(--info-bg)] text-[var(--info-fg)]' : 'bg-[var(--surface-hover)]'}`}>{t.count}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

export interface DeltaValue { value: number; previous: number; changePct: number | null }

export function DeltaBadge({ delta, invert = false, suffix }: { delta: DeltaValue | number | null; invert?: boolean; suffix?: string }) {
  const pct = typeof delta === 'number' ? delta : delta?.changePct ?? null;
  if (pct === null || !Number.isFinite(pct)) return <span className="text-xs text-[var(--text-muted)]">No prior data{suffix ? ` ${suffix}` : ''}</span>;
  const up = pct > 0;
  const flat = pct === 0;
  const good = flat ? null : up !== invert;
  const Icon = flat ? LuMinus : up ? LuArrowUpRight : LuArrowDownRight;
  return (
    <span className="inline-flex flex-wrap items-center gap-1 text-xs">
      <span className="inline-flex items-center gap-0.5 font-semibold tabular-nums"
        style={{ color: good === null ? 'var(--text-secondary)' : good ? 'var(--delta-up)' : 'var(--delta-down)' }}>
        <Icon className="size-3.5" aria-hidden="true" />{up ? '+' : ''}{Math.round(pct * 10) / 10}%
      </span>
      {suffix ? <span className="text-[var(--text-muted)]">{suffix}</span> : null}
    </span>
  );
}

export function StatCard({
  label, value, icon: Icon, delta, hint, to, chart, tone = 'info', invert,
}: {
  label: string;
  value: ReactNode;
  icon?: IconType;
  delta?: DeltaValue | number | null;
  hint?: ReactNode;
  to?: string;
  chart?: ReactNode;
  tone?: Tone;
  invert?: boolean;
}) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <span className="text-sm text-[var(--text-secondary)]">{label}</span>
        {Icon ? (
          <span className="flex size-8 items-center justify-center rounded-lg" style={{ background: `var(--${tone}-bg)`, color: `var(--${tone}-fg)` }}>
            <Icon className="size-4" aria-hidden="true" />
          </span>
        ) : null}
      </div>
      <div className="mt-1 text-[1.75rem] font-semibold leading-tight tracking-tight tabular-nums">{value}</div>
      <div className="mt-1 flex min-h-5 flex-wrap items-center gap-x-2 gap-y-0.5">
        {delta !== undefined ? <DeltaBadge delta={delta} invert={invert} /> : null}
        {hint ? <span className="text-xs text-[var(--text-muted)]">{hint}</span> : null}
      </div>
      {chart ? <div className="-mx-1 mt-2">{chart}</div> : null}
    </>
  );
  const cls = 'group block min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[0_1px_2px_rgb(var(--shadow-color)/0.04)] transition-[border-color,box-shadow]';
  return to ? (
    <Link to={to} className={`${cls} hover:border-[var(--info-border)] hover:shadow-md`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export function KeyValue({ items }: { items: [ReactNode, ReactNode][] }) {
  return (
    <dl className="divide-y divide-[var(--border-light)]">
      {items.map(([k, v], i) => (
        <div key={i} className="flex min-h-10 items-center justify-between gap-4 py-2 text-sm">
          <dt className="text-[var(--text-secondary)]">{k}</dt>
          <dd className="text-right font-medium tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function LinkRow({ to, icon: Icon, title, meta, trailing }: { to: string; icon?: IconType; title: ReactNode; meta?: ReactNode; trailing?: ReactNode }) {
  return (
    <Link to={to} className="group flex min-h-11 items-center gap-3 rounded-lg px-2 py-2 hover:bg-[var(--surface-hover)]">
      {Icon ? <Icon className="size-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" /> : null}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm">{title}</span>
        {meta ? <span className="block truncate text-xs text-[var(--text-muted)]">{meta}</span> : null}
      </span>
      {trailing}
      <LuChevronRight className="size-4 shrink-0 text-[var(--text-muted)] transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
    </Link>
  );
}

// ─── overlays ────────────────────────────────────────────────────────────

/** Tables inside overlays skip the page-level insights header. */
export const OverlayContext = createContext(false);

function useLockedFocus(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const prevFocus = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const el = ref.current;
    const first = el?.querySelector<HTMLElement>('input:not([type=hidden]):not([disabled]), textarea, select, button[data-autofocus]');
    (first ?? el)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeRef.current();
      }
      if (e.key === 'Tab' && el) {
        const nodes = el.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])');
        if (!nodes.length) return;
        const firstEl = nodes[0];
        const lastEl = nodes[nodes.length - 1];
        if (e.shiftKey && document.activeElement === firstEl) { e.preventDefault(); lastEl.focus(); }
        else if (!e.shiftKey && document.activeElement === lastEl) { e.preventDefault(); firstEl.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      prevFocus?.focus?.();
    };
  }, [open]);
  return ref;
}

export function Modal({
  title, onClose, children, footer, wide = false, description, icon: Icon, size, tone = 'info',
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  description?: ReactNode;
  icon?: IconType;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  tone?: 'info' | 'danger';
}) {
  const ref = useLockedFocus(true, onClose);
  const titleId = useId();
  const width = { sm: 'max-w-md', md: 'max-w-lg', lg: 'max-w-3xl', xl: 'max-w-5xl' }[size ?? (wide ? 'lg' : 'md')];
  return createPortal(
    <OverlayContext.Provider value={true}>
      <div className="fixed inset-0 z-[60] flex items-end justify-center overflow-y-auto bg-slate-950/55 backdrop-blur-[2px] animate-fade-in sm:items-start sm:p-4 sm:pt-[8vh]" onMouseDown={onClose}>
        <div
          ref={ref}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
          className={`flex max-h-[92vh] w-full flex-col rounded-t-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl outline-none animate-pop-in sm:max-h-[84vh] sm:rounded-2xl ${width}`}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="flex shrink-0 items-start gap-3 border-b border-[var(--border)] px-5 py-4">
            {Icon ? (
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg" style={{ background: `var(--${tone}-bg)`, color: `var(--${tone}-fg)` }}>
                <Icon className="size-4.5" aria-hidden="true" />
              </span>
            ) : null}
            <div className="min-w-0 flex-1">
              <h3 id={titleId} className="text-base font-semibold">{title}</h3>
              {description ? <p className="mt-0.5 text-sm text-[var(--text-muted)]">{description}</p> : null}
            </div>
            <button type="button" onClick={onClose} aria-label="Close dialog"
              className="-mr-1 flex size-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]">
              <LuX className="size-4.5" aria-hidden="true" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">{children}</div>
          {footer ? <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-[var(--border)] bg-[var(--bg-primary)]/40 px-5 py-3">{footer}</div> : null}
        </div>
      </div>
    </OverlayContext.Provider>,
    document.body,
  );
}

// ─── confirm dialog (replaces window.confirm) ────────────────────────────

interface ConfirmRequest {
  message: ReactNode;
  title?: string;
  confirmLabel?: string;
  tone?: 'danger' | 'primary';
  resolve: (ok: boolean) => void;
}

let pushConfirm: ((req: ConfirmRequest) => void) | null = null;

/** Promise-based, styled replacement for `window.confirm`. */
export function confirmAction(
  message: ReactNode,
  opts: { title?: string; confirmLabel?: string; tone?: 'danger' | 'primary' } = {},
): Promise<boolean> {
  const text = typeof message === 'string' ? message : '';
  const destructive = opts.tone ?? (/delete|remove|revoke|void|cancel/i.test(text) ? 'danger' : 'primary');
  if (!pushConfirm) return Promise.resolve(window.confirm(text || 'Are you sure?'));
  return new Promise((resolve) => pushConfirm!({ message, ...opts, tone: destructive, resolve }));
}

export function ConfirmHost() {
  const [req, setReq] = useState<ConfirmRequest | null>(null);
  useEffect(() => {
    pushConfirm = (r) => setReq(r);
    return () => {
      pushConfirm = null;
    };
  }, []);
  const close = useCallback((ok: boolean) => {
    setReq((cur) => {
      cur?.resolve(ok);
      return null;
    });
  }, []);
  if (!req) return null;
  const danger = req.tone === 'danger';
  return (
    <Modal
      title={req.title ?? (danger ? 'Are you sure?' : 'Please confirm')}
      icon={danger ? LuTrash2 : LuInfo}
      tone={danger ? 'danger' : 'info'}
      size="sm"
      onClose={() => close(false)}
      footer={
        <>
          <Button variant="secondary" onClick={() => close(false)}>Cancel</Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={() => close(true)}>
            {req.confirmLabel ?? (danger ? 'Delete' : 'Confirm')}
          </Button>
        </>
      }
    >
      <p className="text-pretty text-sm text-[var(--text-secondary)]">{req.message}</p>
      {danger ? <p className="mt-2 text-xs text-[var(--text-muted)]">This can't be undone.</p> : null}
    </Modal>
  );
}

export function useMediaQuery(query: string) {
  const [match, setMatch] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatch(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return match;
}

export function useStoredState<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? initial : (JSON.parse(raw) as T);
    } catch {
      return initial;
    }
  });
  const set = useCallback(
    (v: T | ((prev: T) => T)) => {
      setValue((prev) => {
        const next = typeof v === 'function' ? (v as (p: T) => T)(prev) : v;
        try {
          localStorage.setItem(key, JSON.stringify(next));
        } catch {
          /* storage full / private mode */
        }
        return next;
      });
    },
    [key],
  );
  return [value, set] as const;
}

export const useMemoStable = useMemo;
