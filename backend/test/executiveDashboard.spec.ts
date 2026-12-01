import { describe, expect, it } from 'vitest';
import {
    buildExecutiveSummary,
    describeAudit,
    parseRange,
    resolveWindow,
    type ExecutiveInput,
} from '../src/shared/services/executiveDashboard';

const NOW = new Date(2026, 10, 30, 12, 0, 0).getTime(); // 30 Nov 2026, local noon
const daysAgo = (n: number) => new Date(NOW - n * 86_400_000).toISOString();
const daysAhead = (n: number) => new Date(NOW + n * 86_400_000).toISOString();

const empty = (): ExecutiveInput => ({
    payments: [], clients: [], leads: [], opportunities: [], clientProjects: [], bookings: [],
    invoices: [], approvals: [], expenses: [], leaveRequests: [], tickets: [], auditLogs: [], employees: [],
});

describe('executive dashboard aggregation', () => {
    it('defaults unknown ranges to 30d', () => {
        expect(parseRange('bogus')).toBe('30d');
        expect(parseRange('quarter')).toBe('quarter');
    });

    it('builds back-to-back current and previous windows of equal length', () => {
        const w = resolveWindow('7d', NOW);
        expect(w.end - w.start).toBe(w.prevEnd - w.prevStart);
        expect(w.prevEnd).toBe(w.start);
        expect(w.bucket).toBe('day');
    });

    it('compares succeeded KES revenue against the previous period', () => {
        const input = empty();
        input.payments = [
            { id: 'p1', status: 'SUCCEEDED', amount: '1500', currency: 'KES', createdAt: daysAgo(2) },
            { id: 'p2', status: 'SUCCEEDED', amount: 500, currency: 'KES', createdAt: daysAgo(3) },
            { id: 'p3', status: 'FAILED', amount: 9999, currency: 'KES', createdAt: daysAgo(1) },
            { id: 'p4', status: 'SUCCEEDED', amount: 1000, currency: 'KES', createdAt: daysAgo(10) },
            { id: 'p5', status: 'SUCCEEDED', amount: 50, currency: 'USD', createdAt: daysAgo(1) },
        ];
        const s = buildExecutiveSummary(input, '7d', NOW);
        expect(s.kpis.revenue).toEqual({ value: 2000, previous: 1000, changePct: 100 });
        expect(s.nonKesCurrencies).toEqual(['USD']);
        expect(s.revenueSeries).toHaveLength(7);
        expect(s.revenueSeries.reduce((a, b) => a + b.value, 0)).toBe(2000);
    });

    it('returns a null change when the previous period is zero', () => {
        const input = empty();
        input.clients = [{ id: 'c1', createdAt: daysAgo(1) }];
        expect(buildExecutiveSummary(input, '30d', NOW).kpis.newClients.changePct).toBeNull();
    });

    it('computes weighted pipeline and a cumulative funnel', () => {
        const input = empty();
        input.opportunities = [
            { id: 'o1', stage: 'negotiation', value: 1000, probability: 70, currency: 'KES', createdAt: daysAgo(1) },
            { id: 'o2', stage: 'qualified', value: 500, probability: 30, currency: 'KES', createdAt: daysAgo(1) },
            { id: 'o3', stage: 'won', value: 800, probability: 100, currency: 'KES', createdAt: daysAgo(2), updatedAt: daysAgo(1) },
            { id: 'o4', stage: 'lost', value: 300, probability: 0, currency: 'KES', createdAt: daysAgo(2), updatedAt: daysAgo(1) },
        ];
        const s = buildExecutiveSummary(input, '30d', NOW);
        expect(s.kpis.pipeline).toEqual({ value: 1500, weighted: 850, openCount: 2 });
        expect(s.funnel.map((f) => f.value)).toEqual([0, 4, 3, 2, 1]);
        expect(s.kpis.winRate).toBe(50);
    });

    it('flags overdue invoices and at-risk projects with owners and deep links', () => {
        const input = empty();
        input.employees = [{ id: 'e1', firstName: 'Ada', lastName: 'Okoth' }];
        input.clients = [{ id: 'c1', name: 'Acme' }];
        input.invoices = [
            { id: 'i1', number: 'INV-1', status: 'sent', balanceDue: 4000, currency: 'KES', dueAt: daysAgo(5), clientId: 'c1', createdById: 'e1' },
            { id: 'i2', number: 'INV-2', status: 'paid', balanceDue: 0, currency: 'KES', dueAt: daysAgo(5) },
        ];
        input.clientProjects = [
            { id: 'cp1', title: 'Portal', status: 'ACTIVE', progress: 40, ownerId: 'e1', dueAt: daysAhead(3) },
            { id: 'cp2', title: 'Site', status: 'ACTIVE', progress: 90, dueAt: daysAhead(30) },
        ];
        const s = buildExecutiveSummary(input, '30d', NOW);
        const overdue = s.attention.find((g) => g.kind === 'overdue_invoices')!;
        expect(overdue.severity).toBe('critical');
        expect(overdue.amount).toBe(4000);
        expect(overdue.items[0]).toMatchObject({ title: 'INV-1 · Acme', ageDays: 5, owner: 'Ada Okoth', to: '/invoices?focus=i1' });
        expect(s.kpis.projects).toEqual({ active: 2, atRisk: 1, onTrackPct: 50 });
        expect(s.attention[0].kind).toBe('overdue_invoices');
        expect(s.finance.receivables).toBe(4000);
    });

    it('omits empty attention groups and returns plain strings for bookings', () => {
        const input = empty();
        input.clients = [{ id: 'c1', name: 'Acme' }];
        input.bookings = [{ id: 'b1', publicReference: 'BK-1', title: 'Site', status: 'ACCEPTED', clientId: 'c1', createdAt: daysAgo(1) }];
        const s = buildExecutiveSummary(input, '30d', NOW);
        expect(s.attention).toEqual([]);
        expect(s.recentBookings[0]).toMatchObject({ reference: 'BK-1', client: 'Acme', status: 'ACCEPTED' });
    });

    it('humanises audit actions', () => {
        expect(describeAudit('update_employee', 'Employee')).toBe('Employee updated');
        expect(describeAudit('payout.dispatched', '')).toBe('Payout dispatched');
    });
});

describe('activity feed', () => {
    it('drops session noise such as token refresh and sign-in', () => {
        const input = empty();
        input.auditLogs = [
            { id: 'a', action: 'refresh', entity: '', createdAt: daysAgo(0) },
            { id: 'b', action: 'login', entity: '', createdAt: daysAgo(0) },
            { id: 'c', action: 'update_employee', entity: 'Employee', createdAt: daysAgo(1) },
            { id: 'd', action: 'token.refresh', entity: '', createdAt: daysAgo(0) },
        ];
        const s = buildExecutiveSummary(input, '30d', NOW);
        expect(s.activity.map((x) => x.id)).toEqual(['c']);
    });
});
