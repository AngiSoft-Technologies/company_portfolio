/**
 * Dashboard 2.0 — extended executive analytics (pure, DB-free).
 *
 * Complements executiveDashboard.ts with the full section-4 catalogue:
 * finance (P&L, cash flow, aging, refunds, top clients), sales (lead sources,
 * quotes, win/loss, deal size, cycle, flow, forecast), operations (milestones,
 * bookings, demand heatmap, workload), people (headcount, attendance,
 * payroll), clients (retention, churn, renewals, support, satisfaction) and
 * intelligence (health radar, anomalies, rule-based insights).
 */
import { resolveWindow, type DashboardRange } from './executiveDashboard';

type Row = Record<string, any>;

export interface AnalyticsInput {
    payments: Row[];
    clients: Row[];
    leads: Row[];
    opportunities: Row[];
    quotes: Row[];
    invoices: Row[];
    expenses: Row[];
    payouts: Row[];
    payslips: Row[];
    clientProjects: Row[];
    milestones: Row[];
    bookings: Row[];
    tickets: Row[];
    testimonials: Row[];
    employees: Row[];
    departments: Row[];
    attendance: Row[];
    leaveRequests: Row[];
    targets?: Partial<Targets> | null;
}

export interface Targets {
    monthlyRevenue: number;
    monthlyNewClients: number;
    monthlyLeads: number;
    winRate: number;
    onTimeDelivery: number;
    collectionRate: number;
}

export const DEFAULT_TARGETS: Targets = {
    monthlyRevenue: 1_500_000,
    monthlyNewClients: 10,
    monthlyLeads: 40,
    winRate: 35,
    onTimeDelivery: 90,
    collectionRate: 85,
};

const DAY = 86_400_000;
const ts = (v: unknown) => {
    if (!v) return NaN;
    const n = new Date(String(v)).getTime();
    return Number.isFinite(n) ? n : NaN;
};
const num = (v: unknown) => {
    const n = Number(v ?? 0);
    return Number.isFinite(n) ? n : 0;
};
const low = (v: unknown) => String(v ?? '').toLowerCase();
const isKes = (r: Row) => !r.currency || String(r.currency).toUpperCase() === 'KES';
const inWin = (t: number, a: number, b: number) => Number.isFinite(t) && t >= a && t <= b;
const round = (n: number, d = 0) => Math.round(n * 10 ** d) / 10 ** d;
const pct = (a: number, b: number) => (b > 0 ? round((a / b) * 100, 1) : null);
const change = (a: number, b: number) => ({ value: a, previous: b, changePct: b === 0 ? null : round(((a - b) / b) * 100, 1) });
const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);
const pretty = (s: string) => s.replace(/[_-]+/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

function buckets(range: DashboardRange, now: number) {
    const w = resolveWindow(range, now);
    const starts: number[] = [];
    let cur = new Date(w.start);
    while (cur.getTime() <= w.end) {
        starts.push(cur.getTime());
        if (w.bucket === 'hour') cur = new Date(cur.getTime() + 3_600_000);
        else if (w.bucket === 'day') cur = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + 1);
        else if (w.bucket === 'week') cur = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + 7);
        else cur = new Date(cur.getFullYear(), cur.getMonth() + 1, 1);
    }
    const spans = starts.map((s, i) => [s, i + 1 < starts.length ? starts[i + 1] - 1 : w.end] as const);
    const len = w.end - w.start;
    return { w, spans, prevSpans: spans.map(([a, b]) => [a - len, b - len] as const) };
}

function sumIn(rows: Row[], key: string, dateKey: string, a: number, b: number, pred: (r: Row) => boolean = () => true) {
    let s = 0;
    for (const r of rows) if (pred(r) && inWin(ts(r[dateKey]), a, b)) s += num(r[key]);
    return s;
}
function countIn(rows: Row[], dateKey: string, a: number, b: number, pred: (r: Row) => boolean = () => true) {
    let c = 0;
    for (const r of rows) if (pred(r) && inWin(ts(r[dateKey]), a, b)) c += 1;
    return c;
}

/** Ordinary least squares over (i, y). */
function linreg(ys: number[]) {
    const n = ys.length;
    if (n < 2) return { slope: 0, intercept: ys[0] ?? 0 };
    const xs = ys.map((_, i) => i);
    const mx = mean(xs);
    const my = mean(ys);
    let num_ = 0;
    let den = 0;
    for (let i = 0; i < n; i++) {
        num_ += (xs[i] - mx) * (ys[i] - my);
        den += (xs[i] - mx) ** 2;
    }
    const slope = den === 0 ? 0 : num_ / den;
    return { slope, intercept: my - slope * mx };
}

export function buildExecutiveAnalytics(input: AnalyticsInput, range: DashboardRange, now = Date.now()) {
    const { w, spans, prevSpans } = buckets(range, now);
    const targets: Targets = { ...DEFAULT_TARGETS, ...(input.targets ?? {}) };
    const paidPay = (r: Row) => r.status === 'SUCCEEDED' && isKes(r);
    const expensePaid = (r: Row) => ['approved', 'paid'].includes(low(r.status)) && isKes(r);
    const payoutDone = (r: Row) => ['completed', 'succeeded', 'success', 'paid', 'processed'].includes(low(r.status)) && isKes(r);
    const slipPaid = (r: Row) => ['paid', 'approved'].includes(low(r.status)) && isKes(r);
    const clientName = new Map(input.clients.map((c) => [String(c.id), String(c.name ?? c.email ?? 'Client')]));
    const staffName = new Map(input.employees.map((e) => [String(e.id), [e.firstName, e.lastName].filter(Boolean).join(' ') || String(e.email ?? 'Staff')]));

    // ── Finance ──────────────────────────────────────────────────────────
    const pnl = spans.map(([a, b], i) => {
        const revenue = sumIn(input.payments, 'amount', 'createdAt', a, b, paidPay);
        const expenses = sumIn(input.expenses, 'amount', 'createdAt', a, b, expensePaid);
        const payroll = sumIn(input.payslips, 'netAmount', 'createdAt', a, b, slipPaid);
        const [pa, pb] = prevSpans[i];
        return {
            t: new Date(a).toISOString(),
            revenue: round(revenue),
            previousRevenue: round(sumIn(input.payments, 'amount', 'createdAt', pa, pb, paidPay)),
            expenses: round(expenses + payroll),
            profit: round(revenue - expenses - payroll),
        };
    });
    const cashflow = spans.map(([a, b]) => {
        const inflow = sumIn(input.payments, 'amount', 'createdAt', a, b, paidPay);
        const outflow =
            sumIn(input.expenses, 'amount', 'createdAt', a, b, expensePaid) +
            sumIn(input.payouts, 'amount', 'createdAt', a, b, payoutDone) +
            sumIn(input.payslips, 'netAmount', 'createdAt', a, b, slipPaid);
        return { t: new Date(a).toISOString(), inflow: round(inflow), outflow: round(outflow), net: round(inflow - outflow) };
    });
    const totRevenue = pnl.reduce((s, p) => s + p.revenue, 0);
    const totCost = pnl.reduce((s, p) => s + p.expenses, 0);
    const prevRevenue = pnl.reduce((s, p) => s + p.previousRevenue, 0);

    const open = input.invoices.filter((i) => ['sent', 'partially_paid'].includes(low(i.status)) && isKes(i));
    const agingBuckets = [
        { label: 'Not yet due', min: -Infinity, max: 0 },
        { label: '1–30 days', min: 0, max: 30 },
        { label: '31–60 days', min: 30, max: 60 },
        { label: '61–90 days', min: 60, max: 90 },
        { label: '90+ days', min: 90, max: Infinity },
    ];
    const aging = agingBuckets.map((bk) => {
        const rows = open.filter((i) => {
            const due = ts(i.dueAt);
            const age = Number.isFinite(due) ? (now - due) / DAY : -1;
            return age > bk.min && age <= bk.max;
        });
        return { label: bk.label, value: round(rows.reduce((s, i) => s + num(i.balanceDue), 0)), count: rows.length };
    });
    const invoicedInWin = input.invoices.filter((i) => isKes(i) && inWin(ts(i.issuedAt ?? i.createdAt), w.start, w.end));
    const collectionRate = pct(
        invoicedInWin.reduce((s, i) => s + num(i.amountPaid), 0),
        invoicedInWin.reduce((s, i) => s + num(i.total), 0),
    );
    const paymentStatus = ['SUCCEEDED', 'PENDING', 'FAILED', 'REFUNDED'].map((st) => ({
        label: pretty(st),
        value: round(sumIn(input.payments, 'amount', 'createdAt', w.start, w.end, (r) => r.status === st && isKes(r))),
        count: countIn(input.payments, 'createdAt', w.start, w.end, (r) => r.status === st),
    }));
    const refunds = paymentStatus.find((p) => p.label === 'Refunded')!;

    const byClient = new Map<string, number>();
    const bookingClient = new Map(input.bookings.map((b) => [String(b.id), String(b.clientId ?? '')]));
    for (const p of input.payments) {
        if (!paidPay(p) || !inWin(ts(p.createdAt), w.start, w.end)) continue;
        const cid = String(p.clientId ?? bookingClient.get(String(p.bookingId)) ?? '');
        if (!cid) continue;
        byClient.set(cid, (byClient.get(cid) ?? 0) + num(p.amount));
    }
    const topClients = [...byClient.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([id, value]) => ({ id, label: clientName.get(id) ?? 'Client', value: round(value) }));

    const byType = new Map<string, number>();
    for (const p of input.payments) {
        if (!paidPay(p) || !inWin(ts(p.createdAt), w.start, w.end)) continue;
        const bk = input.bookings.find((b) => String(b.id) === String(p.bookingId));
        const k = bk ? pretty(String(bk.projectType ?? 'Other')) : 'Direct';
        byType.set(k, (byType.get(k) ?? 0) + num(p.amount));
    }
    const revenueByType = [...byType.entries()].map(([label, value]) => ({ label, value: round(value) })).sort((a, b) => b.value - a.value);

    // ── Sales ────────────────────────────────────────────────────────────
    const leadsSeries = spans.map(([a, b], i) => ({
        t: new Date(a).toISOString(),
        leads: countIn(input.leads, 'createdAt', a, b),
        previous: countIn(input.leads, 'createdAt', prevSpans[i][0], prevSpans[i][1]),
    }));
    const srcMap = new Map<string, number>();
    for (const l of input.leads) if (inWin(ts(l.createdAt), w.start, w.end)) srcMap.set(pretty(String(l.source || 'Unknown')), (srcMap.get(pretty(String(l.source || 'Unknown'))) ?? 0) + 1);
    const leadSources = [...srcMap.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
    const leadsInWin = input.leads.filter((l) => inWin(ts(l.createdAt), w.start, w.end));
    const convertedLeads = leadsInWin.filter((l) => ['converted', 'won', 'qualified'].includes(low(l.status))).length;

    const quotesIn = input.quotes.filter((q) => inWin(ts(q.issuedAt ?? q.createdAt), w.start, w.end));
    const quoteStatus = ['draft', 'sent', 'accepted', 'rejected', 'expired'].map((s) => ({
        label: pretty(s),
        value: quotesIn.filter((q) => low(q.status) === s).length,
        amount: round(quotesIn.filter((q) => low(q.status) === s).reduce((t, q) => t + num(q.total), 0)),
    }));
    const quotesSent = quotesIn.filter((q) => low(q.status) !== 'draft').length;
    const quotesAccepted = quotesIn.filter((q) => low(q.status) === 'accepted').length;

    const closed = input.opportunities.filter((o) => ['won', 'lost'].includes(low(o.stage)) && inWin(ts(o.updatedAt ?? o.createdAt), w.start, w.end));
    const won = closed.filter((o) => low(o.stage) === 'won');
    const lost = closed.filter((o) => low(o.stage) === 'lost');
    const avgDeal = won.length ? round(won.reduce((s, o) => s + num(o.value), 0) / won.length) : null;
    const cycle = won.map((o) => (ts(o.updatedAt) - ts(o.createdAt)) / DAY).filter((d) => Number.isFinite(d) && d >= 0);
    const salesCycleDays = cycle.length ? round(mean(cycle), 1) : null;
    const stageOrder = ['new', 'qualified', 'proposal', 'negotiation', 'won', 'lost'];
    const oppsByStage = stageOrder.map((s) => ({
        label: pretty(s),
        count: input.opportunities.filter((o) => low(o.stage) === s).length,
        value: round(input.opportunities.filter((o) => low(o.stage) === s && isKes(o)).reduce((t, o) => t + num(o.value), 0)),
    }));
    const lostReasons = new Map<string, number>();
    for (const o of lost) lostReasons.set(pretty(String(o.lostReason || 'Not recorded')), (lostReasons.get(pretty(String(o.lostReason || 'Not recorded'))) ?? 0) + 1);

    // Lead → opportunity → outcome flow (Sankey), all-time so the picture is stable.
    const oppWithLead = input.opportunities.filter((o) => o.leadId);
    const leadsTotal = Math.max(input.leads.length, oppWithLead.length);
    const flowWon = oppWithLead.filter((o) => low(o.stage) === 'won').length;
    const flowLost = oppWithLead.filter((o) => low(o.stage) === 'lost').length;
    const flowOpen = oppWithLead.length - flowWon - flowLost;
    const directOpps = input.opportunities.length - oppWithLead.length;
    const directWon = input.opportunities.filter((o) => !o.leadId && low(o.stage) === 'won').length;
    const directLost = input.opportunities.filter((o) => !o.leadId && low(o.stage) === 'lost').length;
    const flow = {
        nodes: [{ name: 'Leads' }, { name: 'Direct deals' }, { name: 'Opportunities' }, { name: 'Not converted' }, { name: 'Won' }, { name: 'Lost' }, { name: 'In progress' }],
        links: [
            { source: 0, target: 2, value: oppWithLead.length },
            { source: 0, target: 3, value: Math.max(0, leadsTotal - oppWithLead.length) },
            { source: 1, target: 2, value: directOpps },
            { source: 2, target: 4, value: flowWon + directWon },
            { source: 2, target: 5, value: flowLost + directLost },
            { source: 2, target: 6, value: flowOpen + (directOpps - directWon - directLost) },
        ],
    };

    // Forecast: last 6 months actuals, then 3 months = weighted pipeline by expected close + run-rate trend.
    const monthStart = (y: number, m: number) => new Date(y, m, 1).getTime();
    const d = new Date(now);
    const months = Array.from({ length: 9 }, (_, i) => monthStart(d.getFullYear(), d.getMonth() - 5 + i));
    const actual = months.slice(0, 6).map((m, i) => sumIn(input.payments, 'amount', 'createdAt', m, (months[i + 1] ?? now) - 1, paidPay));
    const reg = linreg(actual.slice(0, 5)); // exclude the in-progress month from the fit
    const forecast = months.map((m, i) => {
        const end = (months[i + 1] ?? monthStart(d.getFullYear(), d.getMonth() + 4)) - 1;
        const weighted = input.opportunities
            .filter((o) => !['won', 'lost'].includes(low(o.stage)) && isKes(o) && inWin(ts(o.expectedCloseDate), m, end))
            .reduce((s, o) => s + num(o.value) * (num(o.probability) / 100), 0);
        const runRate = Math.max(0, reg.intercept + reg.slope * i);
        return {
            t: new Date(m).toISOString(),
            actual: i < 6 ? round(actual[i]) : null,
            forecast: i >= 5 ? round(i === 5 ? actual[5] : runRate + weighted) : null,
            pipeline: i >= 6 ? round(weighted) : null,
        };
    });
    const nextQuarterForecast = forecast.slice(6).reduce((s, f) => s + num(f.forecast), 0);

    // ── Operations ───────────────────────────────────────────────────────
    const activeProjects = input.clientProjects.filter((p) => ['PLANNING', 'ACTIVE', 'PAUSED'].includes(String(p.status)));
    const completed = input.clientProjects.filter((p) => ['DELIVERED', 'COMPLETED'].includes(String(p.status)));
    const onTime = completed.filter((p) => !p.dueAt || ts(p.deliveredAt ?? p.completedAt) <= ts(p.dueAt) + DAY).length;
    const milestoneStatus = new Map<string, number>();
    for (const m of input.milestones) milestoneStatus.set(pretty(String(m.status ?? 'pending')), (milestoneStatus.get(pretty(String(m.status ?? 'pending'))) ?? 0) + 1);
    const progressBands = [
        { label: '0–25%', min: 0, max: 25 },
        { label: '26–50%', min: 26, max: 50 },
        { label: '51–75%', min: 51, max: 75 },
        { label: '76–100%', min: 76, max: 100 },
    ].map((b) => ({ label: b.label, value: activeProjects.filter((p) => num(p.progress) >= b.min && num(p.progress) <= b.max).length }));
    const projectTimeline = activeProjects
        .filter((p) => p.dueAt)
        .sort((a, b) => ts(a.dueAt) - ts(b.dueAt))
        .slice(0, 8)
        .map((p) => ({
            id: String(p.id),
            title: String(p.title ?? 'Project'),
            progress: num(p.progress),
            start: String(p.startedAt ?? p.createdAt ?? ''),
            due: String(p.dueAt),
            overdue: ts(p.dueAt) < now,
            owner: staffName.get(String(p.ownerId)) ?? null,
        }));

    const bookingsSeries = spans.map(([a, b], i) => ({
        t: new Date(a).toISOString(),
        bookings: countIn(input.bookings, 'createdAt', a, b),
        previous: countIn(input.bookings, 'createdAt', prevSpans[i][0], prevSpans[i][1]),
    }));
    const bStatus = new Map<string, number>();
    for (const b of input.bookings) if (inWin(ts(b.createdAt), w.start, w.end)) bStatus.set(pretty(String(b.status)), (bStatus.get(pretty(String(b.status))) ?? 0) + 1);
    const bookingStatus = [...bStatus.entries()].map(([label, value]) => ({ label, value }));

    // Demand heatmap: weekday × hour over at least the last 90 days.
    const heatFrom = Math.min(w.start, now - 90 * DAY);
    const heat = Array.from({ length: 7 }, () => Array(24).fill(0) as number[]);
    for (const src of [input.bookings, input.leads]) {
        for (const r of src) {
            const t = ts(r.createdAt);
            if (!inWin(t, heatFrom, now)) continue;
            const dt = new Date(t);
            heat[(dt.getDay() + 6) % 7][dt.getHours()] += 1;
        }
    }

    const workload = input.employees
        .map((e) => {
            const id = String(e.id);
            return {
                id,
                name: staffName.get(id) ?? 'Staff',
                projects: activeProjects.filter((p) => String(p.ownerId) === id).length,
                bookings: input.bookings.filter((b) => String(b.assignedToId) === id && !['COMPLETED', 'CANCELLED', 'REJECTED', 'DELIVERED'].includes(String(b.status))).length,
                leads: input.leads.filter((l) => String(l.assignedToId) === id && !['converted', 'lost'].includes(low(l.status))).length,
                tickets: input.tickets.filter((t) => String(t.assignedToId) === id && ['open', 'in_progress', 'pending'].includes(low(t.status))).length,
            };
        })
        .map((r) => ({ ...r, total: r.projects + r.bookings + r.leads + r.tickets }))
        .filter((r) => r.total > 0)
        .sort((a, b) => b.total - a.total)
        .slice(0, 10);

    // ── People ───────────────────────────────────────────────────────────
    const activeStaff = input.employees.filter((e) => e.acceptedAt);
    const deptName = new Map(input.departments.map((dpt) => [String(dpt.id), String(dpt.name)]));
    const byDept = new Map<string, number>();
    for (const e of activeStaff) {
        const k = deptName.get(String(e.departmentId)) ?? (e.department ? pretty(String(e.department)) : 'Unassigned');
        byDept.set(k, (byDept.get(k) ?? 0) + 1);
    }
    const headcountByDept = [...byDept.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
    const days14 = Array.from({ length: 14 }, (_, i) => {
        const day = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 13 + i);
        return day;
    });
    const attendanceSeries = days14.map((day) => {
        const key = day.toISOString().slice(0, 10);
        const recs = input.attendance.filter((a) => String(a.workDate ?? a.createdAt ?? '').slice(0, 10) === key);
        const c = (s: string) => recs.filter((a) => low(a.status) === s).length;
        return { t: day.toISOString(), present: c('present'), remote: c('remote'), leave: c('leave'), absent: c('absent') };
    });
    const todayKey = new Date(d.getFullYear(), d.getMonth(), d.getDate()).toISOString().slice(0, 10);
    const today = attendanceSeries.find((a) => a.t.slice(0, 10) === todayKey) ?? attendanceSeries[attendanceSeries.length - 1];
    const recorded14 = attendanceSeries.reduce((s, a) => s + a.present + a.remote + a.leave + a.absent, 0);
    const absent14 = attendanceSeries.reduce((s, a) => s + a.absent, 0);
    const payrollMonths = months.slice(0, 6).map((m, i) => {
        const end = (months[i + 1] ?? now) - 1;
        return {
            t: new Date(m).toISOString(),
            gross: round(input.payslips.filter((p) => inWin(ts(p.createdAt), m, end) && isKes(p)).reduce((s, p) => s + num(p.grossAmount), 0)),
            net: round(input.payslips.filter((p) => inWin(ts(p.createdAt), m, end) && isKes(p)).reduce((s, p) => s + num(p.netAmount), 0)),
        };
    });
    const upcomingLeave = input.leaveRequests
        .filter((l) => ['approved', 'pending'].includes(low(l.status)) && ts(l.startDate) >= now - DAY && ts(l.startDate) <= now + 30 * DAY)
        .sort((a, b) => ts(a.startDate) - ts(b.startDate))
        .slice(0, 6)
        .map((l) => ({ id: String(l.id), name: staffName.get(String(l.employeeId)) ?? 'Staff', type: pretty(String(l.type ?? 'leave')), start: String(l.startDate), end: String(l.endDate ?? l.startDate), status: low(l.status) }));

    // ── Clients ──────────────────────────────────────────────────────────
    const payingIn = (a: number, b: number) => {
        const s = new Set<string>();
        for (const p of input.payments) {
            if (!paidPay(p) || !inWin(ts(p.createdAt), a, b)) continue;
            const cid = String(p.clientId ?? bookingClient.get(String(p.bookingId)) ?? '');
            if (cid) s.add(cid);
        }
        return s;
    };
    const curPaying = payingIn(w.start, w.end);
    const prevPaying = payingIn(w.prevStart, w.prevEnd);
    const retained = [...prevPaying].filter((c) => curPaying.has(c)).length;
    const retentionRate = pct(retained, prevPaying.size);
    const churnRate = retentionRate === null ? null : round(100 - retentionRate, 1);
    const firstPaid = new Map<string, number>();
    for (const p of input.payments) {
        if (!paidPay(p)) continue;
        const cid = String(p.clientId ?? bookingClient.get(String(p.bookingId)) ?? '');
        const t = ts(p.createdAt);
        if (cid && Number.isFinite(t) && (!firstPaid.has(cid) || t < firstPaid.get(cid)!)) firstPaid.set(cid, t);
    }
    const clientMix = spans.map(([a, b]) => {
        const set = payingIn(a, b);
        let fresh = 0;
        let returning = 0;
        for (const c of set) (inWin(firstPaid.get(c) ?? NaN, a, b) ? fresh++ : returning++);
        return { t: new Date(a).toISOString(), new: fresh, returning };
    });
    const clientsSeries = spans.map(([a, b]) => ({ t: new Date(a).toISOString(), clients: countIn(input.clients, 'createdAt', a, b) }));
    const renewalsDue = input.clientProjects
        .filter((p) => ['DELIVERED', 'COMPLETED'].includes(String(p.status)))
        .map((p) => ({ p, due: ts(p.completedAt ?? p.deliveredAt) + 365 * DAY }))
        .filter(({ due }) => Number.isFinite(due) && due >= now && due <= now + 90 * DAY)
        .sort((a, b) => a.due - b.due)
        .slice(0, 6)
        .map(({ p, due }) => ({ id: String(p.id), title: String(p.title ?? 'Project'), client: clientName.get(String(p.clientId)) ?? null, due: new Date(due).toISOString() }));
    const clientBubbles = [...new Set([...byClient.keys()])]
        .map((cid) => ({
            name: clientName.get(cid) ?? 'Client',
            x: input.bookings.filter((b) => String(b.clientId) === cid).length,
            y: round(byClient.get(cid) ?? 0),
            z: input.clientProjects.filter((p) => String(p.clientId) === cid).length + 1,
        }))
        .slice(0, 40);

    const ticketsSeries = spans.map(([a, b]) => ({
        t: new Date(a).toISOString(),
        opened: countIn(input.tickets, 'createdAt', a, b),
        resolved: countIn(input.tickets, 'updatedAt', a, b, (t) => ['resolved', 'closed'].includes(low(t.status))),
    }));
    const resolution = input.tickets
        .filter((t) => ['resolved', 'closed'].includes(low(t.status)))
        .map((t) => (ts(t.updatedAt) - ts(t.createdAt)) / 3_600_000)
        .filter((h) => Number.isFinite(h) && h >= 0);
    const tStatus = new Map<string, number>();
    for (const t of input.tickets) tStatus.set(pretty(String(t.status)), (tStatus.get(pretty(String(t.status))) ?? 0) + 1);
    const ratings = input.testimonials.filter((t) => t.confirmed && !t.rejected && t.rating != null);
    const ratingDist = [5, 4, 3, 2, 1].map((r) => ({ label: `${r} star${r === 1 ? '' : 's'}`, value: ratings.filter((t) => Math.round(num(t.rating)) === r).length }));
    const avgRating = ratings.length ? round(mean(ratings.map((t) => num(t.rating))), 2) : null;
    const slaBreaches = input.tickets.filter((t) => t.slaBreachedAt && ['open', 'in_progress', 'pending'].includes(low(t.status))).length;

    // ── Targets & health ─────────────────────────────────────────────────
    const monthsInWindow = Math.max(1 / 30, (w.end - w.start) / (30 * DAY));
    const newClientsWin = countIn(input.clients, 'createdAt', w.start, w.end);
    const winRate = pct(won.length, closed.length);
    const onTimeRate = pct(onTime, completed.length);
    const targetProgress = [
        { key: 'revenue', label: 'Revenue', actual: round(totRevenue), target: round(targets.monthlyRevenue * monthsInWindow), money: true },
        { key: 'clients', label: 'New clients', actual: newClientsWin, target: Math.max(1, Math.round(targets.monthlyNewClients * monthsInWindow)) },
        { key: 'leads', label: 'New leads', actual: leadsInWin.length, target: Math.max(1, Math.round(targets.monthlyLeads * monthsInWindow)) },
        { key: 'winRate', label: 'Win rate', actual: winRate ?? 0, target: targets.winRate, percent: true },
        { key: 'onTime', label: 'On-time delivery', actual: onTimeRate ?? 0, target: targets.onTimeDelivery, percent: true },
        { key: 'collection', label: 'Collection rate', actual: collectionRate ?? 0, target: targets.collectionRate, percent: true },
    ];
    const clamp = (x: number) => Math.max(0, Math.min(100, round(x)));
    const openOpps = input.opportunities.filter((o) => !['won', 'lost'].includes(low(o.stage)));
    // An axis with no underlying data is "no data" (null), not a score: it is
    // excluded from the composite so empty modules neither inflate nor sink it.
    const has = {
        growth: totRevenue > 0 || prevRevenue > 0,
        pipeline: openOpps.length > 0,
        winRate: closed.length > 0,
        delivery: completed.length > 0 || activeProjects.length > 0,
        collections: collectionRate !== null,
        satisfaction: avgRating !== null,
        support: input.tickets.length > 0,
    };
    const rawHealth = [
        { axis: 'Revenue growth', value: clamp(prevRevenue ? 50 + ((totRevenue - prevRevenue) / prevRevenue) * 100 : totRevenue > 0 ? 70 : 0) },
        { axis: 'Pipeline', value: clamp(((input.opportunities.filter((o) => !['won', 'lost'].includes(low(o.stage))).reduce((s, o) => s + num(o.value) * num(o.probability) / 100, 0)) / Math.max(1, targets.monthlyRevenue * 3)) * 100) },
        { axis: 'Win rate', value: clamp(((winRate ?? 0) / Math.max(1, targets.winRate)) * 100) },
        { axis: 'Delivery', value: clamp(onTimeRate ?? (activeProjects.length ? 60 : 0)) },
        { axis: 'Collections', value: clamp(collectionRate ?? 0) },
        { axis: 'Satisfaction', value: clamp(avgRating ? (avgRating / 5) * 100 : 0) },
        { axis: 'Support', value: clamp(input.tickets.length ? 100 - (slaBreaches / Math.max(1, input.tickets.length)) * 100 : 100) },
    ];
    const hasByAxis = [has.growth, has.pipeline, has.winRate, has.delivery, has.collections, has.satisfaction, has.support];
    const health = rawHealth.map((h, i) => ({ axis: h.axis, value: hasByAxis[i] ? h.value : 0, hasData: hasByAxis[i] }));
    const scored = health.filter((h) => h.hasData);
    const healthScore = scored.length ? round(mean(scored.map((h) => h.value))) : null;

    // ── Anomalies (daily revenue & leads, z-score over trailing 60 days) ──
    const days60 = Array.from({ length: 60 }, (_, i) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - 59 + i).getTime());
    const daily = (rows: Row[], key: string | null, pred: (r: Row) => boolean) =>
        days60.map((s) => (key ? sumIn(rows, key, 'createdAt', s, s + DAY - 1, pred) : countIn(rows, 'createdAt', s, s + DAY - 1, pred)));
    const detect = (series: number[], metricName: string, money: boolean) => {
        const m = mean(series);
        const sd = Math.sqrt(mean(series.map((x) => (x - m) ** 2)));
        if (sd === 0) return [];
        return series
            .map((v, i) => ({ v, i, z: (v - m) / sd }))
            .filter((p) => Math.abs(p.z) >= 2.5 && p.i >= 30)
            .map((p) => ({
                date: new Date(days60[p.i]).toISOString(),
                metric: metricName,
                value: round(p.v),
                expected: round(m),
                z: round(p.z, 2),
                direction: p.z > 0 ? 'spike' : 'drop',
                money,
            }));
    };
    const anomalies = [
        ...detect(daily(input.payments, 'amount', paidPay), 'Revenue', true),
        ...detect(daily(input.leads, null, () => true), 'Leads', false),
        ...detect(daily(input.bookings, null, () => true), 'Bookings', false),
    ]
        .sort((a, b) => Math.abs(b.z) - Math.abs(a.z))
        .slice(0, 6);

    // ── Rule-based insights (deterministic, explainable) ────────────────
    type Insight = { tone: 'good' | 'warning' | 'critical' | 'info'; title: string; detail: string; to?: string };
    const insights: Insight[] = [];
    const revChange = change(totRevenue, prevRevenue);
    if (revChange.changePct !== null && Math.abs(revChange.changePct) >= 10) {
        insights.push({
            tone: revChange.changePct > 0 ? 'good' : 'warning',
            title: `Revenue ${revChange.changePct > 0 ? 'up' : 'down'} ${Math.abs(revChange.changePct)}%`,
            detail: `KSh ${round(totRevenue).toLocaleString('en-KE')} this period against KSh ${round(prevRevenue).toLocaleString('en-KE')} before.`,
            to: '/payments',
        });
    }
    if (totRevenue > 0) {
        const margin = round(((totRevenue - totCost) / totRevenue) * 100, 1);
        insights.push({ tone: margin >= 20 ? 'good' : margin >= 0 ? 'warning' : 'critical', title: `Operating margin ${margin}%`, detail: `Costs (expenses + payroll) were KSh ${round(totCost).toLocaleString('en-KE')}.`, to: '/finance' });
    }
    if (revenueByType[0] && totRevenue > 0) {
        const share = round((revenueByType[0].value / totRevenue) * 100);
        insights.push({ tone: share > 60 ? 'warning' : 'info', title: `${revenueByType[0].label} drives ${share}% of revenue`, detail: share > 60 ? 'High concentration — diversify to reduce risk.' : 'A healthy, diversified revenue mix.', to: '/services' });
    }
    if (topClients[0] && totRevenue > 0) {
        const share = round((topClients[0].value / totRevenue) * 100);
        if (share >= 30) insights.push({ tone: 'warning', title: `${topClients[0].label} is ${share}% of revenue`, detail: 'Client concentration risk — protect the account and broaden the base.', to: '/contacts' });
    }
    const overdue90 = aging[aging.length - 1];
    if (overdue90.value > 0) insights.push({ tone: 'critical', title: `KSh ${overdue90.value.toLocaleString('en-KE')} is 90+ days overdue`, detail: `${overdue90.count} invoice${overdue90.count === 1 ? '' : 's'} at high risk of write-off.`, to: '/invoices' });
    if (leadSources[0]) insights.push({ tone: 'info', title: `${leadSources[0].label} is the top lead source`, detail: `${leadSources[0].value} of ${leadsInWin.length} new leads this period.`, to: '/opportunities' });
    if (winRate !== null) insights.push({ tone: winRate >= targets.winRate ? 'good' : 'warning', title: `Win rate ${winRate}% (target ${targets.winRate}%)`, detail: `${won.length} won, ${lost.length} lost this period.`, to: '/opportunities' });
    if (nextQuarterForecast > 0) insights.push({ tone: 'info', title: `KSh ${round(nextQuarterForecast).toLocaleString('en-KE')} forecast for the next 3 months`, detail: 'Run-rate trend plus probability-weighted pipeline closing in each month.', to: '/opportunities' });
    if (workload[0] && workload[0].total >= 8) insights.push({ tone: 'warning', title: `${workload[0].name} carries ${workload[0].total} open items`, detail: 'Consider rebalancing assignments across the team.', to: '/staff' });
    if (slaBreaches > 0) insights.push({ tone: 'critical', title: `${slaBreaches} support ticket${slaBreaches === 1 ? '' : 's'} past SLA`, detail: 'Clients are waiting beyond the promised response time.', to: '/support-tickets' });
    for (const a of anomalies.slice(0, 2)) {
        insights.push({ tone: a.direction === 'spike' ? 'info' : 'warning', title: `Unusual ${a.metric.toLowerCase()} ${a.direction} on ${new Date(a.date).toLocaleDateString('en-KE', { month: 'short', day: 'numeric' })}`, detail: `${a.money ? 'KSh ' : ''}${a.value.toLocaleString('en-KE')} vs a typical ${a.money ? 'KSh ' : ''}${a.expected.toLocaleString('en-KE')} (z = ${a.z}).` });
    }

    return {
        targets,
        targetProgress,
        health,
        healthScore,
        finance: {
            pnl,
            cashflow,
            totals: { revenue: round(totRevenue), costs: round(totCost), profit: round(totRevenue - totCost), margin: totRevenue ? round(((totRevenue - totCost) / totRevenue) * 100, 1) : null, revenueChange: revChange },
            aging,
            collectionRate,
            paymentStatus,
            refunds: { amount: refunds.value, count: refunds.count },
            topClients,
            revenueByType,
        },
        sales: {
            leadsSeries,
            leadSources,
            conversionRate: pct(convertedLeads, leadsInWin.length),
            quoteStatus,
            quoteAcceptance: pct(quotesAccepted, quotesSent),
            winLoss: { won: won.length, lost: lost.length, winRate },
            avgDealSize: avgDeal,
            salesCycleDays,
            oppsByStage,
            lostReasons: [...lostReasons.entries()].map(([label, value]) => ({ label, value })),
            flow,
            forecast,
            nextQuarterForecast: round(nextQuarterForecast),
        },
        operations: {
            activeVsCompleted: { active: activeProjects.length, completed: completed.length },
            onTimeRate,
            progressBands,
            milestones: [...milestoneStatus.entries()].map(([label, value]) => ({ label, value })),
            projectTimeline,
            bookingsSeries,
            bookingStatus,
            heatmap: { rows: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], cols: Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, '0')}`), values: heat },
            workload,
        },
        people: {
            headcount: activeStaff.length,
            headcountByDept,
            attendanceSeries,
            today,
            absenteeismRate: recorded14 ? round((absent14 / recorded14) * 100, 1) : null,
            leavePending: input.leaveRequests.filter((l) => low(l.status) === 'pending').length,
            upcomingLeave,
            payroll: payrollMonths,
        },
        clients: {
            total: input.clients.length,
            clientsSeries,
            clientMix,
            retentionRate,
            churnRate,
            renewalsDue,
            bubbles: clientBubbles,
            support: {
                series: ticketsSeries,
                byStatus: [...tStatus.entries()].map(([label, value]) => ({ label, value })),
                avgResolutionHours: resolution.length ? round(mean(resolution), 1) : null,
                slaBreaches,
            },
            satisfaction: { avgRating, ratingDist, responses: ratings.length },
        },
        anomalies,
        insights,
    };
}

export type ExecutiveAnalytics = ReturnType<typeof buildExecutiveAnalytics>;
