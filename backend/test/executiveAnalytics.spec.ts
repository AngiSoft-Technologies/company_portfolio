import { describe, expect, it } from 'vitest';
import { buildExecutiveAnalytics, DEFAULT_TARGETS, type AnalyticsInput } from '../src/shared/services/executiveAnalytics';

const NOW = new Date(2026, 10, 30, 12, 0, 0).getTime();
const ago = (d: number) => new Date(NOW - d * 86_400_000).toISOString();
const base = (): AnalyticsInput => ({
    payments: [], clients: [], leads: [], opportunities: [], quotes: [], invoices: [], expenses: [], payouts: [],
    payslips: [], clientProjects: [], milestones: [], bookings: [], tickets: [], testimonials: [], employees: [],
    departments: [], attendance: [], leaveRequests: [],
});

describe('executive analytics', () => {
    it('computes P&L with payroll as cost and a previous-period overlay', () => {
        const i = base();
        i.payments = [
            { id: 'p1', status: 'SUCCEEDED', amount: 10000, currency: 'KES', createdAt: ago(2) },
            { id: 'p0', status: 'SUCCEEDED', amount: 4000, currency: 'KES', createdAt: ago(9) },
        ];
        i.expenses = [{ id: 'x', status: 'approved', amount: 2000, currency: 'KES', createdAt: ago(2) }];
        i.payslips = [{ id: 's', status: 'paid', netAmount: 3000, grossAmount: 3500, currency: 'KES', createdAt: ago(1) }];
        const a = buildExecutiveAnalytics(i, '7d', NOW);
        expect(a.finance.totals).toMatchObject({ revenue: 10000, costs: 5000, profit: 5000, margin: 50 });
        expect(a.finance.pnl.reduce((s, p) => s + p.previousRevenue, 0)).toBe(4000);
        expect(a.finance.cashflow.reduce((s, c) => s + c.net, 0)).toBe(5000);
    });

    it('buckets receivables by age', () => {
        const i = base();
        i.invoices = [
            { id: 'a', status: 'sent', balanceDue: 100, currency: 'KES', dueAt: ago(-5) },
            { id: 'b', status: 'sent', balanceDue: 200, currency: 'KES', dueAt: ago(10) },
            { id: 'c', status: 'partially_paid', balanceDue: 300, currency: 'KES', dueAt: ago(120) },
            { id: 'd', status: 'paid', balanceDue: 0, currency: 'KES', dueAt: ago(120) },
        ];
        const a = buildExecutiveAnalytics(i, '30d', NOW);
        expect(a.finance.aging.map((b) => b.value)).toEqual([100, 200, 0, 0, 300]);
        expect(a.insights.some((x) => x.tone === 'critical' && x.title.includes('90+'))).toBe(true);
    });

    it('produces a 9-month forecast with 6 actual months and 3 projected', () => {
        const a = buildExecutiveAnalytics(base(), '30d', NOW);
        expect(a.sales.forecast).toHaveLength(9);
        expect(a.sales.forecast.filter((f) => f.actual !== null)).toHaveLength(6);
        expect(a.sales.forecast.filter((f) => f.pipeline !== null)).toHaveLength(3);
    });

    it('flags a revenue spike as an anomaly', () => {
        const i = base();
        i.payments = Array.from({ length: 50 }, (_, d) => ({ id: `p${d}`, status: 'SUCCEEDED', amount: d === 3 ? 90000 : 1000 + (d % 3) * 50, currency: 'KES', createdAt: ago(d) }));
        const a = buildExecutiveAnalytics(i, '30d', NOW);
        expect(a.anomalies[0]).toMatchObject({ metric: 'Revenue', direction: 'spike' });
    });

    it('merges stored targets over defaults and builds the sankey flow', () => {
        const i = base();
        i.targets = { winRate: 50 };
        i.leads = [{ id: 'l1', createdAt: ago(1) }, { id: 'l2', createdAt: ago(1) }];
        i.opportunities = [{ id: 'o1', leadId: 'l1', stage: 'won', value: 10, probability: 100, createdAt: ago(3), updatedAt: ago(1) }];
        const a = buildExecutiveAnalytics(i, '30d', NOW);
        expect(a.targets).toEqual({ ...DEFAULT_TARGETS, winRate: 50 });
        expect(a.sales.flow.links.find((l) => l.source === 0 && l.target === 3)?.value).toBe(1);
        expect(a.sales.winLoss).toEqual({ won: 1, lost: 0, winRate: 100 });
    });
});

describe('executive analytics — sparse real-world data', () => {
    it('excludes axes without data from the health score instead of scoring them', () => {
        const a = buildExecutiveAnalytics(base(), '30d', NOW);
        expect(a.healthScore).toBeNull();
        expect(a.health.every((h) => h.hasData === false && h.value === 0)).toBe(true);
        const i = base();
        i.testimonials = [{ id: 't', rating: 4, confirmed: true, rejected: false }];
        const b = buildExecutiveAnalytics(i, '30d', NOW);
        expect(b.healthScore).toBe(80); // only satisfaction has data: 4/5
    });
});
