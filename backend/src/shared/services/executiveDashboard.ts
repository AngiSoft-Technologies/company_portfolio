/**
 * Executive Command Center aggregation (Dashboard 2.0).
 *
 * Pure functions only: the route loads projected rows, this module turns them
 * into period-compared KPIs, a revenue series, pipeline/delivery breakdowns,
 * an "attention required" queue and recent activity. Keeping it DB-free makes
 * every number unit-testable with a fixed `now`.
 */

export const DASHBOARD_RANGES = ['today', '7d', '30d', 'quarter', 'year'] as const;
export type DashboardRange = (typeof DASHBOARD_RANGES)[number];

export function parseRange(value: unknown): DashboardRange {
    return (DASHBOARD_RANGES as readonly string[]).includes(String(value)) ? (value as DashboardRange) : '30d';
}

type Row = Record<string, any>;

export interface ExecutiveInput {
    payments: Row[];
    clients: Row[];
    leads: Row[];
    opportunities: Row[];
    clientProjects: Row[];
    bookings: Row[];
    invoices: Row[];
    approvals: Row[];
    expenses: Row[];
    leaveRequests: Row[];
    tickets: Row[];
    auditLogs: Row[];
    employees: Row[];
}

const DAY = 86_400_000;
const HOUR = 3_600_000;
const CLOSED_OPP = new Set(['won', 'lost']);
const ACTIVE_PROJECT = new Set(['PLANNING', 'ACTIVE', 'PAUSED']);
const OPEN_INVOICE = new Set(['sent', 'partially_paid']);
const OPEN_TICKET = new Set(['open', 'in_progress', 'pending']);
/** Cumulative funnel: an opportunity in `negotiation` has passed qualified and proposal. */
const STAGE_RANK: Record<string, number> = { new: 0, qualified: 1, proposal: 2, negotiation: 3, won: 4 };

const ts = (v: unknown): number => {
    if (!v) return NaN;
    const n = new Date(String(v)).getTime();
    return Number.isFinite(n) ? n : NaN;
};
const num = (v: unknown): number => {
    const n = Number(v ?? 0);
    return Number.isFinite(n) ? n : 0;
};
const isKes = (r: Row) => !r.currency || String(r.currency).toUpperCase() === 'KES';
const lower = (v: unknown) => String(v ?? '').toLowerCase();

export interface Window {
    start: number;
    end: number;
    prevStart: number;
    prevEnd: number;
    bucket: 'hour' | 'day' | 'week' | 'month';
}

/**
 * Current window ends at `now`; the comparison window is the equally long
 * stretch immediately before it. Calendar-aligned buckets keep chart labels
 * stable across refreshes.
 */
export function resolveWindow(range: DashboardRange, now: number): Window {
    const d = new Date(now);
    let start: number;
    let bucket: Window['bucket'];
    switch (range) {
        case 'today':
            start = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
            bucket = 'hour';
            break;
        case '7d':
            start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 6).getTime();
            bucket = 'day';
            break;
        case '30d':
            start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 29).getTime();
            bucket = 'day';
            break;
        case 'quarter':
            start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 7 * 12 - d.getDay()).getTime();
            bucket = 'week';
            break;
        case 'year':
        default:
            start = new Date(d.getFullYear(), d.getMonth() - 11, 1).getTime();
            bucket = 'month';
            break;
    }
    const len = now - start;
    return { start, end: now, prevStart: start - len, prevEnd: start, bucket };
}

function bucketStarts(w: Window): number[] {
    const out: number[] = [];
    let cur = new Date(w.start);
    while (cur.getTime() <= w.end) {
        out.push(cur.getTime());
        if (w.bucket === 'hour') cur = new Date(cur.getTime() + HOUR);
        else if (w.bucket === 'day') cur = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + 1);
        else if (w.bucket === 'week') cur = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + 7);
        else cur = new Date(cur.getFullYear(), cur.getMonth() + 1, 1);
    }
    return out;
}

const inWin = (t: number, a: number, b: number) => Number.isFinite(t) && t >= a && t <= b;

export interface Metric {
    value: number;
    previous: number;
    /** Percent change vs previous window; null when the previous window is 0. */
    changePct: number | null;
}

function metric(value: number, previous: number): Metric {
    const changePct = previous === 0 ? null : Math.round(((value - previous) / previous) * 1000) / 10;
    return { value, previous, changePct };
}

export type Severity = 'critical' | 'high' | 'medium' | 'info';

export interface AttentionItem {
    id: string;
    title: string;
    meta: string;
    ageDays: number;
    owner: string | null;
    to: string;
}

export interface AttentionGroup {
    kind: string;
    label: string;
    severity: Severity;
    count: number;
    amount?: number;
    action: string;
    to: string;
    /** Permission the viewer needs for this group to be meaningful. */
    permission: string;
    items: AttentionItem[];
}

const ACTION_LABELS: Record<string, string> = {
    create: 'created', update: 'updated', delete: 'deleted', approve: 'approved', reject: 'rejected',
    login: 'signed in', publish: 'published',
};

/** `update_employee` → "Employee updated"; unknown verbs fall back to spacing. */
export function describeAudit(action: unknown, entity: unknown): string {
    const a = String(action ?? '').trim();
    const e = String(entity ?? '').replace(/([a-z])([A-Z])/g, '$1 $2').trim();
    const [verb, ...rest] = a.split(/[_.:\s]+/);
    const past = ACTION_LABELS[lower(verb)];
    const subject = e || rest.join(' ').replace(/^\w/, (c) => c.toUpperCase());
    if (past && subject) return `${subject} ${past}`;
    return a.replace(/[_.]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase()) || 'Activity';
}

export function buildExecutiveSummary(input: ExecutiveInput, range: DashboardRange, now = Date.now()) {
    const w = resolveWindow(range, now);
    const ageDays = (t: number) => Math.max(0, Math.floor((now - t) / DAY));
    const staffName = new Map<string, string>(
        input.employees.map((e) => [String(e.id), [e.firstName, e.lastName].filter(Boolean).join(' ') || String(e.email ?? '')]),
    );
    const owner = (id: unknown) => (id ? staffName.get(String(id)) ?? null : null);
    const clientName = new Map<string, string>(input.clients.map((c) => [String(c.id), String(c.name ?? c.email ?? '')]));

    // ---- Revenue ---------------------------------------------------------
    const paid = input.payments.filter((p) => p.status === 'SUCCEEDED' && isKes(p));
    const sumPaid = (a: number, b: number) => paid.reduce((s, p) => (inWin(ts(p.createdAt), a, b) ? s + num(p.amount) : s), 0);
    const revenue = metric(sumPaid(w.start, w.end), sumPaid(w.prevStart, w.prevEnd));

    const starts = bucketStarts(w);
    const series = starts.map((s, i) => {
        const e = i + 1 < starts.length ? starts[i + 1] - 1 : w.end;
        return { t: new Date(s).toISOString(), value: Math.round(sumPaid(s, e) * 100) / 100 };
    });

    const bookingType = new Map<string, string>(
        input.bookings.map((b) => [String(b.id), String(b.serviceTitle || b.productTitle || b.projectType || 'Other')]),
    );
    const bySource = new Map<string, number>();
    for (const p of paid) {
        if (!inWin(ts(p.createdAt), w.start, w.end)) continue;
        const k = (p.bookingId && bookingType.get(String(p.bookingId))) || 'Direct / unlinked';
        bySource.set(k, (bySource.get(k) ?? 0) + num(p.amount));
    }
    const sortedSources = [...bySource.entries()].sort((a, b) => b[1] - a[1]);
    const revenueBySource = sortedSources.slice(0, 5).map(([label, value]) => ({ label, value }));
    const restTotal = sortedSources.slice(5).reduce((s, [, v]) => s + v, 0);
    if (restTotal > 0) revenueBySource.push({ label: 'Other', value: restTotal });

    const nonKesCurrencies = [...new Set(input.payments.filter((p) => p.status === 'SUCCEEDED' && !isKes(p)).map((p) => String(p.currency)))];

    // ---- Clients, leads, bookings ----------------------------------------
    const countIn = (rows: Row[], a: number, b: number, key = 'createdAt') => rows.filter((r) => inWin(ts(r[key]), a, b)).length;
    const newClients = metric(countIn(input.clients, w.start, w.end), countIn(input.clients, w.prevStart, w.prevEnd));
    const newLeads = metric(countIn(input.leads, w.start, w.end), countIn(input.leads, w.prevStart, w.prevEnd));
    const bookings = metric(countIn(input.bookings, w.start, w.end), countIn(input.bookings, w.prevStart, w.prevEnd));

    // ---- Pipeline ---------------------------------------------------------
    const openOpps = input.opportunities.filter((o) => !CLOSED_OPP.has(lower(o.stage)) && isKes(o));
    const pipelineValue = openOpps.reduce((s, o) => s + num(o.value), 0);
    const weightedPipeline = openOpps.reduce((s, o) => s + num(o.value) * (num(o.probability) / 100), 0);

    const oppsInWindow = input.opportunities.filter((o) => inWin(ts(o.createdAt), w.start, w.end));
    const reached = (rank: number) => oppsInWindow.filter((o) => (STAGE_RANK[lower(o.stage)] ?? -1) >= rank).length;
    const funnel = [
        { stage: 'Leads', value: newLeads.value },
        { stage: 'Opportunities', value: oppsInWindow.length },
        { stage: 'Qualified', value: reached(1) },
        { stage: 'Proposal', value: reached(2) },
        { stage: 'Won', value: reached(4) },
    ];
    const closedInWindow = input.opportunities.filter(
        (o) => CLOSED_OPP.has(lower(o.stage)) && inWin(ts(o.updatedAt ?? o.createdAt), w.start, w.end),
    );
    const wonInWindow = closedInWindow.filter((o) => lower(o.stage) === 'won');
    const winRate = closedInWindow.length ? Math.round((wonInWindow.length / closedInWindow.length) * 1000) / 10 : null;

    // ---- Delivery ---------------------------------------------------------
    const activeProjects = input.clientProjects.filter((p) => ACTIVE_PROJECT.has(String(p.status)));
    const isOverdue = (p: Row) => Number.isFinite(ts(p.dueAt)) && ts(p.dueAt) < now;
    const isAtRisk = (p: Row) =>
        isOverdue(p) || (Number.isFinite(ts(p.dueAt)) && ts(p.dueAt) - now < 7 * DAY && num(p.progress) < 80);
    const atRiskProjects = activeProjects.filter(isAtRisk);
    const onTrackPct = activeProjects.length
        ? Math.round(((activeProjects.length - atRiskProjects.length) / activeProjects.length) * 100)
        : null;
    const projectsByStatus = ['PLANNING', 'ACTIVE', 'PAUSED', 'DELIVERED', 'COMPLETED', 'CANCELLED'].map((status) => ({
        status,
        value: input.clientProjects.filter((p) => p.status === status).length,
    }));
    const upcomingDeadlines = activeProjects
        .filter((p) => Number.isFinite(ts(p.dueAt)) && ts(p.dueAt) >= now && ts(p.dueAt) - now <= 14 * DAY)
        .sort((a, b) => ts(a.dueAt) - ts(b.dueAt))
        .slice(0, 6)
        .map((p) => ({
            id: String(p.id),
            title: String(p.title ?? 'Project'),
            dueAt: String(p.dueAt),
            progress: num(p.progress),
            owner: owner(p.ownerId),
            to: `/client-projects?focus=${encodeURIComponent(String(p.id))}`,
        }));

    // ---- Finance snapshot -------------------------------------------------
    const openInvoices = input.invoices.filter((i) => OPEN_INVOICE.has(lower(i.status)) && isKes(i));
    const receivables = openInvoices.reduce((s, i) => s + num(i.balanceDue), 0);
    const overdueInvoices = openInvoices.filter((i) => Number.isFinite(ts(i.dueAt)) && ts(i.dueAt) < now);
    const expensesIn = (a: number, b: number) =>
        input.expenses
            .filter((e) => ['approved', 'paid'].includes(lower(e.status)) && isKes(e) && inWin(ts(e.createdAt), a, b))
            .reduce((s, e) => s + num(e.amount), 0);
    const expenses = metric(expensesIn(w.start, w.end), expensesIn(w.prevStart, w.prevEnd));
    const pendingPayments = input.payments.filter((p) => p.status === 'PENDING' && isKes(p));

    // ---- Attention required ----------------------------------------------
    const groups: AttentionGroup[] = [];
    const push = (g: AttentionGroup) => {
        if (g.count > 0) groups.push(g);
    };

    push({
        kind: 'overdue_invoices',
        label: 'Overdue invoices',
        severity: 'critical',
        count: overdueInvoices.length,
        amount: overdueInvoices.reduce((s, i) => s + num(i.balanceDue), 0),
        action: 'Chase payment',
        to: '/invoices',
        permission: 'invoices.view',
        items: overdueInvoices
            .sort((a, b) => ts(a.dueAt) - ts(b.dueAt))
            .slice(0, 5)
            .map((i) => ({
                id: String(i.id),
                title: `${i.number ?? 'Invoice'} · ${clientName.get(String(i.clientId)) || 'Client'}`,
                meta: `KSh ${num(i.balanceDue).toLocaleString('en-KE')} due`,
                ageDays: ageDays(ts(i.dueAt)),
                owner: owner(i.createdById),
                to: `/invoices?focus=${encodeURIComponent(String(i.id))}`,
            })),
    });

    push({
        kind: 'projects_at_risk',
        label: 'Projects at risk',
        severity: 'high',
        count: atRiskProjects.length,
        action: 'Review delivery',
        to: '/client-projects',
        permission: 'client_projects.view_all',
        items: atRiskProjects
            .sort((a, b) => ts(a.dueAt) - ts(b.dueAt))
            .slice(0, 5)
            .map((p) => ({
                id: String(p.id),
                title: String(p.title ?? 'Project'),
                meta: isOverdue(p) ? `Overdue · ${num(p.progress)}% complete` : `Due soon · ${num(p.progress)}% complete`,
                ageDays: isOverdue(p) ? ageDays(ts(p.dueAt)) : 0,
                owner: owner(p.ownerId),
                to: `/client-projects?focus=${encodeURIComponent(String(p.id))}`,
            })),
    });

    const pendingApprovals = input.approvals.filter((a) => lower(a.status) === 'pending');
    push({
        kind: 'pending_approvals',
        label: 'Pending approvals',
        severity: 'medium',
        count: pendingApprovals.length,
        action: 'Decide',
        to: '/approvals',
        permission: 'approvals.view',
        items: pendingApprovals
            .sort((a, b) => ts(a.createdAt) - ts(b.createdAt))
            .slice(0, 5)
            .map((a) => ({
                id: String(a.id),
                title: String(a.title ?? a.entityType ?? 'Approval'),
                meta: a.amount != null ? `KSh ${num(a.amount).toLocaleString('en-KE')}` : String(a.entityType ?? ''),
                ageDays: ageDays(ts(a.createdAt)),
                owner: owner(a.requestedById),
                to: '/approvals',
            })),
    });

    const staleBookings = input.bookings.filter(
        (b) => ['SUBMITTED', 'UNDER_REVIEW'].includes(String(b.status)) && now - ts(b.createdAt) > DAY,
    );
    push({
        kind: 'bookings_waiting',
        label: 'Bookings awaiting review',
        severity: 'high',
        count: staleBookings.length,
        action: 'Respond',
        to: '/bookings',
        permission: 'bookings.view_all',
        items: staleBookings
            .sort((a, b) => ts(a.createdAt) - ts(b.createdAt))
            .slice(0, 5)
            .map((b) => ({
                id: String(b.id),
                title: `${b.publicReference ?? ''} ${b.title ?? 'Booking'}`.trim(),
                meta: clientName.get(String(b.clientId)) || 'Client',
                ageDays: ageDays(ts(b.createdAt)),
                owner: owner(b.assignedToId),
                to: `/bookings?focus=${encodeURIComponent(String(b.id))}`,
            })),
    });

    const staleLeads = input.leads.filter((l) => lower(l.status) === 'new' && now - ts(l.createdAt) > 2 * DAY);
    push({
        kind: 'leads_unfollowed',
        label: 'Leads not followed up',
        severity: 'medium',
        count: staleLeads.length,
        action: 'Follow up',
        to: '/opportunities',
        permission: 'leads.view',
        items: staleLeads
            .sort((a, b) => ts(a.createdAt) - ts(b.createdAt))
            .slice(0, 5)
            .map((l) => ({
                id: String(l.id),
                title: String(l.name ?? 'Lead'),
                meta: [l.source, l.email].filter(Boolean).join(' · '),
                ageDays: ageDays(ts(l.createdAt)),
                owner: owner(l.assignedToId),
                to: '/opportunities',
            })),
    });

    const breachedTickets = input.tickets.filter((t) => OPEN_TICKET.has(lower(t.status)) && t.slaBreachedAt);
    push({
        kind: 'tickets_sla',
        label: 'Support tickets past SLA',
        severity: 'high',
        count: breachedTickets.length,
        action: 'Resolve',
        to: '/support-tickets',
        permission: 'support_tickets.view',
        items: breachedTickets.slice(0, 5).map((t) => ({
            id: String(t.id),
            title: String(t.subject ?? 'Ticket'),
            meta: `${t.priority ?? 'normal'} priority`,
            ageDays: ageDays(ts(t.createdAt)),
            owner: owner(t.assignedToId),
            to: '/support-tickets',
        })),
    });

    const submittedExpenses = input.expenses.filter((e) => lower(e.status) === 'submitted');
    push({
        kind: 'expenses_review',
        label: 'Expenses awaiting review',
        severity: 'info',
        count: submittedExpenses.length,
        amount: submittedExpenses.filter(isKes).reduce((s, e) => s + num(e.amount), 0),
        action: 'Review',
        to: '/expenses',
        permission: 'expenses.approve',
        items: submittedExpenses.slice(0, 5).map((e) => ({
            id: String(e.id),
            title: String(e.title ?? 'Expense'),
            meta: `KSh ${num(e.amount).toLocaleString('en-KE')}`,
            ageDays: ageDays(ts(e.createdAt)),
            owner: owner(e.submittedById),
            to: '/expenses',
        })),
    });

    const pendingLeave = input.leaveRequests.filter((l) => lower(l.status) === 'pending');
    push({
        kind: 'leave_pending',
        label: 'Leave requests pending',
        severity: 'info',
        count: pendingLeave.length,
        action: 'Review',
        to: '/leave-requests',
        permission: 'leave.approve',
        items: pendingLeave.slice(0, 5).map((l) => ({
            id: String(l.id),
            title: owner(l.employeeId) ?? 'Staff member',
            meta: `${l.type ?? 'Leave'} from ${String(l.startDate ?? '').slice(0, 10)}`,
            ageDays: ageDays(ts(l.createdAt)),
            owner: owner(l.employeeId),
            to: '/leave-requests',
        })),
    });

    const sevRank: Record<Severity, number> = { critical: 0, high: 1, medium: 2, info: 3 };
    groups.sort((a, b) => sevRank[a.severity] - sevRank[b.severity] || b.count - a.count);

    // ---- Activity ---------------------------------------------------------
    // Session plumbing (token refresh, sign-in, heartbeats) is high-volume and
    // says nothing about the business; keep the feed to meaningful changes.
    const NOISE = /(^|[_.:\s])(refresh|token|session|login|logout|signin|signout|heartbeat|ping|mfa[_.]?challenge)([_.:\s]|$)/i;
    const activity = [...input.auditLogs]
        .filter((a) => !NOISE.test(String(a.action ?? '')))
        .sort((a, b) => ts(b.createdAt) - ts(a.createdAt))
        .slice(0, 10)
        .map((a) => ({
            id: String(a.id),
            label: describeAudit(a.action, a.entity),
            actor: owner(a.actorId) ?? (a.actorRole ? String(a.actorRole) : 'System'),
            at: String(a.createdAt),
        }));

    const recentBookings = [...input.bookings]
        .sort((a, b) => ts(b.createdAt) - ts(a.createdAt))
        .slice(0, 6)
        .map((b) => ({
            id: String(b.id),
            reference: String(b.publicReference ?? ''),
            title: String(b.title ?? 'Booking'),
            client: clientName.get(String(b.clientId)) || null,
            status: String(b.status ?? ''),
            createdAt: String(b.createdAt),
        }));

    return {
        range,
        window: {
            start: new Date(w.start).toISOString(),
            end: new Date(w.end).toISOString(),
            previousStart: new Date(w.prevStart).toISOString(),
            previousEnd: new Date(w.prevEnd).toISOString(),
            bucket: w.bucket,
        },
        currency: 'KES',
        kpis: {
            revenue,
            newClients,
            newLeads,
            bookings,
            expenses,
            pipeline: { value: pipelineValue, weighted: Math.round(weightedPipeline), openCount: openOpps.length },
            projects: { active: activeProjects.length, atRisk: atRiskProjects.length, onTrackPct },
            winRate,
        },
        revenueSeries: series,
        revenueBySource,
        nonKesCurrencies,
        funnel,
        projectsByStatus,
        upcomingDeadlines,
        finance: {
            receivables,
            overdueCount: overdueInvoices.length,
            overdueAmount: overdueInvoices.reduce((s, i) => s + num(i.balanceDue), 0),
            pendingPaymentsCount: pendingPayments.length,
            pendingPaymentsAmount: pendingPayments.reduce((s, p) => s + num(p.amount), 0),
        },
        attention: groups,
        activity,
        recentBookings,
        generatedAt: new Date(now).toISOString(),
    };
}

export type ExecutiveSummary = ReturnType<typeof buildExecutiveSummary>;
