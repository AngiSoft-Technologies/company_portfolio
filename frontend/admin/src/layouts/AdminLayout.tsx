import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  LuPanelLeftClose, LuPanelLeftOpen, LuChevronDown, LuMenu, LuX, LuLogOut, LuSun, LuMoon,
  LuExternalLink, LuChevronRight, LuUserRound,
} from 'react-icons/lu';
import { AdminThemeContext } from '@/styles/theme';
import { apiFetch } from '@/lib/adminApi';
import { NotificationBell } from '@/components/NotificationBell';
import { EffectiveAccessProvider, useEffectiveAccess } from '@/lib/permissions';
import { LanguageSwitcher, useI18n, type TranslationKey } from '@angisoft/i18n';
import { NAV_GROUPS, findActiveLink, type NavGroupSpec } from './navConfig';
import { ConfirmHost } from '@/components/ui';

/** Nav labels (English source) mapped to i18n keys where a translation exists. */
const NAV_LABEL_KEYS: Record<string, TranslationKey> = {
  Dashboard: 'admin.dashboard',
  'My Workspace': 'admin.workspace',
  Reports: 'admin.reports',
  Contacts: 'admin.contacts',
  Enquiries: 'admin.enquiries',
  Sales: 'admin.sales',
  Projects: 'admin.projects',
  Bookings: 'admin.bookings',
  Payments: 'admin.payments',
  'Payments Console': 'admin.paymentsConsole',
  'Money Movement': 'admin.moneyMovement',
  Finance: 'admin.finance',
  Communications: 'admin.communications',
  Content: 'admin.content',
  Staff: 'admin.staff',
  'Staff Access': 'admin.permissions',
  'AI Workforce': 'admin.agents',
  'AI Boardroom': 'admin.boardroom',
  'Site Settings': 'admin.settings',
  'Audit Log': 'admin.auditLog',
  WhatsApp: 'comms.whatsapp',
  Telegram: 'comms.telegram',
  Templates: 'comms.templates',
  Payouts: 'finance.payouts',
  Reconciliation: 'finance.reconciliation',
};

const SIDEBAR_KEY = 'angisoft-admin-sidebar';
const GROUPS_KEY = 'angisoft-admin-nav-groups';
const PUBLIC_SITE_URL = (import.meta.env.VITE_PUBLIC_SITE_URL as string | undefined) ?? 'https://angisoft.co.ke';

type SidebarMode = 'expanded' | 'compact';

/** Stored choice wins; otherwise wide desktops expand and tablets start compact. */
function initialSidebarMode(): SidebarMode {
  const stored = typeof localStorage !== 'undefined' ? localStorage.getItem(SIDEBAR_KEY) : null;
  if (stored === 'expanded' || stored === 'compact') return stored;
  return typeof window !== 'undefined' && window.innerWidth < 1280 ? 'compact' : 'expanded';
}

function initialOpenGroups(): Set<string> {
  try {
    const raw = localStorage.getItem(GROUPS_KEY);
    if (raw) return new Set(JSON.parse(raw) as string[]);
  } catch {
    /* corrupted preference → defaults */
  }
  return new Set(['overview']);
}

function useIsMobile() {
  const query = '(max-width: 767px)';
  const [mobile, setMobile] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMobile(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return mobile;
}

const linkClass = (isActive: boolean) =>
  `group/link relative flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm transition-colors md:min-h-9 ${
    isActive
      ? 'bg-[var(--color-primary)]/12 font-semibold text-[var(--color-primary)] before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-full before:bg-[var(--color-primary)]'
      : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
  }`;

function AdminShell() {
  const { mode, toggleMode } = useContext(AdminThemeContext);
  const { t } = useI18n();
  const { can, access, isSuperAdmin } = useEffectiveAccess();
  const location = useLocation();
  const isMobile = useIsMobile();

  const [sidebarMode, setSidebarMode] = useState<SidebarMode>(initialSidebarMode);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Set<string>>(initialOpenGroups);
  const [flyout, setFlyout] = useState<{ id: string; top: number } | null>(null);
  const flyoutTimer = useRef<number | null>(null);

  const compact = !isMobile && sidebarMode === 'compact';
  const label = (english: string) => {
    const key = NAV_LABEL_KEYS[english];
    return key ? t(key) : english;
  };

  const groups = useMemo(
    () =>
      NAV_GROUPS.map((group) => ({
        ...group,
        links: group.links.filter(
          (l) => (!l.permission || can(l.permission)) && (!l.superAdminOnly || isSuperAdmin),
        ),
      })).filter((group) => group.links.length > 0),
    [can, isSuperAdmin],
  );

  const active = findActiveLink(location.pathname);
  const activeGroupId = active?.group.id;

  // Route change: close mobile drawer + flyout, and make sure the active group is visible.
  useEffect(() => {
    setDrawerOpen(false);
    setFlyout(null);
    if (activeGroupId) {
      setOpenGroups((prev) => (prev.has(activeGroupId) ? prev : new Set(prev).add(activeGroupId)));
    }
  }, [location.pathname, activeGroupId]);

  useEffect(() => {
    localStorage.setItem(GROUPS_KEY, JSON.stringify([...openGroups]));
  }, [openGroups]);

  useEffect(() => {
    if (!drawerOpen && !flyout) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false);
        setFlyout(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen, flyout]);

  // Lock body scroll behind the mobile drawer.
  useEffect(() => {
    if (!isMobile) return;
    document.body.style.overflow = drawerOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [drawerOpen, isMobile]);

  const toggleSidebar = () => {
    const next: SidebarMode = sidebarMode === 'expanded' ? 'compact' : 'expanded';
    setSidebarMode(next);
    setFlyout(null);
    localStorage.setItem(SIDEBAR_KEY, next);
  };

  const toggleGroup = (id: string) =>
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const cancelFlyoutClose = () => {
    if (flyoutTimer.current) window.clearTimeout(flyoutTimer.current);
    flyoutTimer.current = null;
  };
  const scheduleFlyoutClose = () => {
    cancelFlyoutClose();
    flyoutTimer.current = window.setTimeout(() => setFlyout(null), 180);
  };
  const openFlyout = useCallback((id: string, el: HTMLElement) => {
    cancelFlyoutClose();
    const rect = el.getBoundingClientRect();
    setFlyout({ id, top: Math.min(rect.top, window.innerHeight - 320) });
  }, []);

  const logout = async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST' });
    } catch {
      /* ignore */
    }
    window.location.href = '/login';
  };

  const renderExpandedGroup = (group: NavGroupSpec) => {
    const isOpen = openGroups.has(group.id);
    const panelId = `nav-group-${group.id}`;
    const GroupIcon = group.icon;
    return (
      <div key={group.id}>
        <button
          type="button"
          onClick={() => toggleGroup(group.id)}
          aria-expanded={isOpen}
          aria-controls={panelId}
          className={`flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-[11px] font-semibold uppercase tracking-wider transition-colors hover:bg-[var(--surface-hover)] md:min-h-8 ${
            group.id === activeGroupId ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
          }`}
        >
          <GroupIcon className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="flex-1 truncate text-left">{group.title}</span>
          <LuChevronDown
            className={`size-3.5 shrink-0 transition-transform duration-200 ${isOpen ? '' : '-rotate-90'}`}
            aria-hidden="true"
          />
        </button>
        <div
          id={panelId}
          className={`grid transition-[grid-template-rows] duration-200 ease-out ${isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
        >
          <div className="overflow-hidden" inert={!isOpen}>
            <div className="space-y-0.5 pb-2 pt-0.5">
              {group.links.map((l) => {
                const Icon = l.icon;
                return (
                  <NavLink key={l.to} to={l.to} end className={({ isActive }) => linkClass(isActive || active?.link.to === l.to)}>
                    <Icon className="size-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{label(l.label)}</span>
                  </NavLink>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderCompactGroup = (group: NavGroupSpec) => {
    const GroupIcon = group.icon;
    const isActiveGroup = group.id === activeGroupId;
    const isOpen = flyout?.id === group.id;
    return (
      <div
        key={group.id}
        onMouseEnter={(e) => openFlyout(group.id, e.currentTarget)}
        onMouseLeave={scheduleFlyoutClose}
      >
        <button
          type="button"
          aria-label={group.title}
          aria-haspopup="menu"
          aria-expanded={isOpen}
          onClick={(e) => (isOpen ? setFlyout(null) : openFlyout(group.id, e.currentTarget))}
          onFocus={(e) => openFlyout(group.id, e.currentTarget)}
          className={`relative mx-auto flex size-11 items-center justify-center rounded-lg transition-colors ${
            isActiveGroup
              ? 'bg-[var(--color-primary)]/12 text-[var(--color-primary)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
          }`}
        >
          <GroupIcon className="size-5" aria-hidden="true" />
          {isActiveGroup ? (
            <span className="absolute inset-y-2 -left-2.5 w-[3px] rounded-full bg-[var(--color-primary)]" aria-hidden="true" />
          ) : null}
        </button>
        {isOpen ? (
          <div
            role="menu"
            aria-label={group.title}
            className="fixed left-[76px] z-50 max-h-[min(70vh,520px)] w-60 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-1.5 shadow-[0_12px_32px_rgb(var(--shadow-color)/0.18)]"
            style={{ top: flyout.top }}
            onMouseEnter={cancelFlyoutClose}
            onMouseLeave={scheduleFlyoutClose}
          >
            <div className="px-3 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {group.title}
            </div>
            {group.links.map((l) => {
              const Icon = l.icon;
              return (
                <NavLink key={l.to} to={l.to} end role="menuitem" className={({ isActive }) => linkClass(isActive || active?.link.to === l.to)}>
                  <Icon className="size-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{label(l.label)}</span>
                </NavLink>
              );
            })}
          </div>
        ) : null}
      </div>
    );
  };

  const sidebarWidth = compact ? 'md:w-[72px]' : 'md:w-64';
  const contentOffset = compact ? 'md:ml-[72px]' : 'md:ml-64';

  return (
    <div className="flex min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)]">
      {isMobile && drawerOpen ? (
        <div className="fixed inset-0 z-30 bg-slate-950/50 backdrop-blur-[1px]" onClick={() => setDrawerOpen(false)} aria-hidden="true" />
      ) : null}

      <aside
        aria-label="Admin navigation"
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-[var(--border)] bg-[var(--surface)] transition-[transform,width] duration-200 ease-out ${sidebarWidth} ${
          isMobile ? (drawerOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full') : ''
        }`}
        inert={isMobile && !drawerOpen}
      >
        <div className={`flex h-16 shrink-0 items-center border-b border-[var(--border)] ${compact ? 'justify-center px-2' : 'gap-3 px-4'}`}>
          <img src="/brand/symbol-160.png" alt={compact ? 'AngiSoft' : ''} width={36} height={36} className="size-9 shrink-0 object-contain" />
          {!compact ? (
            <div className="min-w-0 flex-1">
              <div className="truncate text-[15px] font-bold leading-tight tracking-tight">
                Angi<span className="text-[var(--color-primary)]">Soft</span>
              </div>
              <div className="truncate text-[10px] font-medium uppercase tracking-[0.18em] text-[var(--text-muted)]">Command Center</div>
            </div>
          ) : null}
          {isMobile ? (
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Close navigation"
              className="flex size-11 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
            >
              <LuX className="size-5" aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <nav className={`flex-1 overflow-y-auto overscroll-contain py-3 ${compact ? 'space-y-1 px-2' : 'space-y-1 px-3'}`}>
          {groups.map((g) => (compact ? renderCompactGroup(g) : renderExpandedGroup(g)))}
        </nav>

        <div className={`shrink-0 border-t border-[var(--border)] p-2 ${compact ? 'space-y-1' : ''}`}>
          {!compact && access ? (
            <div className="mb-1 flex items-center gap-2.5 rounded-lg px-2 py-2">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--info-bg)] text-[var(--info-fg)]">
                <LuUserRound className="size-4" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-xs font-medium">{access.systemRole.replace(/_/g, ' ').toLowerCase().replace(/(^|\s)\w/g, (c) => c.toUpperCase())}</span>
                <span className="block truncate text-[11px] text-[var(--text-muted)]">{isSuperAdmin ? 'Full access' : 'Scoped access'}</span>
              </span>
            </div>
          ) : null}
          {!isMobile ? (
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'}
              title={compact ? 'Expand sidebar' : 'Collapse sidebar'}
              className={`flex min-h-9 w-full items-center gap-3 rounded-lg px-3 text-sm text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] ${compact ? 'justify-center px-0' : ''}`}
            >
              {compact ? <LuPanelLeftOpen className="size-5" aria-hidden="true" /> : <LuPanelLeftClose className="size-4" aria-hidden="true" />}
              {!compact ? <span>Collapse</span> : null}
            </button>
          ) : null}
          <button
            type="button"
            onClick={logout}
            aria-label={t('admin.logout')}
            title={compact ? t('admin.logout') : undefined}
            className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] md:min-h-9 ${compact ? 'justify-center px-0' : ''}`}
          >
            <LuLogOut className={compact ? 'size-5' : 'size-4'} aria-hidden="true" />
            {!compact ? <span>{t('admin.logout')}</span> : null}
          </button>
        </div>
      </aside>

      <div className={`ml-0 flex min-h-screen min-w-0 flex-1 flex-col transition-[margin] duration-200 ease-out ${contentOffset}`}>
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface)]/95 px-4 backdrop-blur md:px-6">
          <div className="flex min-w-0 items-center gap-3">
            {isMobile ? (
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label="Open navigation"
                aria-expanded={drawerOpen}
                className="flex size-11 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
              >
                <LuMenu className="size-5" aria-hidden="true" />
              </button>
            ) : null}
            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm">
              {active && active.link.to !== '/' ? (
                <>
                  <span className="hidden truncate text-[var(--text-muted)] sm:inline">{active.group.title}</span>
                  <LuChevronRight className="hidden size-3.5 shrink-0 text-[var(--text-muted)] sm:inline" aria-hidden="true" />
                </>
              ) : null}
              <span className="truncate font-medium">{active ? label(active.link.label) : location.pathname.replace(/^\//, '')}</span>
            </nav>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <a
              href={PUBLIC_SITE_URL}
              target="_blank"
              rel="noreferrer"
              className="hidden min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] sm:inline-flex"
            >
              View site <LuExternalLink className="size-3.5" aria-hidden="true" />
            </a>
            <NotificationBell />
            <div className="hidden sm:block">
              <LanguageSwitcher className="rounded-lg border border-[var(--border)] px-2 py-1 text-sm text-[var(--text-secondary)] [&_select]:bg-transparent [&_select]:text-[var(--text-secondary)]" />
            </div>
            <button
              onClick={toggleMode}
              aria-label={mode === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="flex size-10 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
            >
              {mode === 'dark' ? <LuSun className="size-4" aria-hidden="true" /> : <LuMoon className="size-4" aria-hidden="true" />}
            </button>
          </div>
        </header>
        <main className="min-w-0 flex-1 p-4 md:p-6 xl:p-8">
          <div key={location.pathname} className="mx-auto w-full max-w-[1600px] animate-fade-in">
            <Outlet />
          </div>
        </main>
        <ConfirmHost />
      </div>
    </div>
  );
}

export function AdminLayout() {
  return (
    <EffectiveAccessProvider>
      <AdminShell />
    </EffectiveAccessProvider>
  );
}

export default AdminLayout;
