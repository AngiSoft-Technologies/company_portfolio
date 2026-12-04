import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../../db';
import { newId } from '../../prisma/db';
import { ormModel } from '../../prisma/modelNamespace';
import { requireAuth, AuthRequest } from '../middleware/auth';
import { getSettingRow, listSettingRows, writeSettingRow } from '../services/settingRows';
import { requireAccess } from '../middleware/roles';
import { logAudit } from '../services/audit';
import { listSlowRequests } from '../services/monitoring/performanceStore';
import { buildExecutiveSummary, parseRange } from '../services/executiveDashboard';
import { buildExecutiveAnalytics, DEFAULT_TARGETS } from '../services/executiveAnalytics';
import { loadAIConfig, aiComplete } from '../../modules/ai/services/aiProvider';

const TARGETS_KEY = 'dashboard.targets';
const LAYOUT_KEY_PREFIX = 'dashboard.layout.';
const parseJsonSetting = (value: unknown): Record<string, any> | null => {
    if (value === null || value === undefined) return null;
    if (typeof value === 'object') return value as Record<string, any>;
    try {
        const parsed = JSON.parse(String(value));
        return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
        return null;
    }
};

const ASSIGNABLE_ROLES = [
    'ADMIN', 'MANAGER', 'MARKETING', 'DEVELOPER', 'HR', 'STAFF',
    'CONTENT_CREATOR', 'BLOG_MANAGER',
] as const;

const employeeUpdateSchema = z.object({
    firstName: z.string().min(1).max(100).optional(),
    lastName: z.string().min(1).max(100).optional(),
    email: z.string().email().optional(),
    phone: z.string().max(50).nullable().optional(),
    role: z.enum(ASSIGNABLE_ROLES).optional(),
    bio: z.string().max(2000).nullable().optional(),
    avatarUrl: z.string().url().nullable().optional(),
}).strip();

export default function adminRouter(prisma: Db) {
    const router = Router();

    // All routes require authentication
    router.use(requireAuth);

    // Helper to check admin role
    const requireAdmin = (req: AuthRequest, res: any, next: any) => {
        if (req.user?.role !== 'ADMIN' && req.user?.role !== 'SUPER_ADMIN') {
            return res.status(403).json({ error: 'Admin access required' });
        }
        next();
    };

    // Helper to check admin or staff role
    const requireAdminOrStaff = (req: AuthRequest, res: any, next: any) => {
        if (req.user?.role === 'SUPER_ADMIN') return next();
        if (req.user?.role !== 'ADMIN' && req.user?.role !== 'MARKETING' && req.user?.role !== 'DEVELOPER') {
            return res.status(403).json({ error: 'Access denied' });
        }
        next();
    };

    // ========== AUDIT LOG (Phase 5.4 observability) ==========
    router.get('/audit-logs', requireAdmin, async (req, res) => {
        try {
            const { entity, action, actorId, page = '1', limit = '50' } = req.query;
            const where: Record<string, string> = {};
            if (entity) where.entity = String(entity);
            if (action) where.action = String(action);
            if (actorId) where.actorId = String(actorId);

            const take = Math.min(Math.max(Number(limit) || 50, 1), 200);
            const skip = (Math.max(Number(page) || 1, 1) - 1) * take;

            let query = prisma.orm.security.AuditLog;
            let countQuery = prisma.orm.security.AuditLog;
            if (Object.keys(where).length > 0) {
                query = query.where(where as any);
                countQuery = countQuery.where(where as any);
            }
            const [rows, total] = await Promise.all([
                query.orderBy((a: any) => a.createdAt.desc()).offset(skip).limit(take).all(),
                countQuery.aggregate((a: any) => ({ n: a.count() })).then((r: any) => r.n),
            ]);
            res.json({ logs: rows, total, page: Number(page), limit: take });
        } catch (err) {
            res.status(500).json({ error: 'Failed to load audit logs' });
        }
    });

    // ========== SLOW REQUEST STORE (Phase 5.4 observability) ==========
    // Read-only view of the bounded in-memory ring buffer fed by the
    // `slow_request` middleware in app.ts. Reuses the canonical
    // `administration.audit` key (no new permission registry entry) with the
    // existing ADMIN/SUPER_ADMIN fallback. No DB reads, no mutations: this is
    // a live-process diagnostic, not a durable APM/slow-query store.
    router.get('/performance/slow-requests',
        requireAuth,
        requireAccess('administration.audit', ['ADMIN', 'SUPER_ADMIN']),
        (req, res) => {
            const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 250);
            res.json(listSlowRequests(limit));
        });

    // ========== CROSS-DEPARTMENT REPORTING (Phase 4.4) ==========
    // Aggregates pipeline, delivery, finance and satisfaction into one payload.
    // Row sets are small enough to aggregate in-process; every query is
    // projected to the fields actually used.
    router.get('/reports/overview', requireAdmin, async (req, res) => {
        try {
            const [leads, opportunities, projects, invoices, payments, testimonials, tickets] = await Promise.all([
                prisma.orm.crm.Lead.select('id', 'status', 'stage', 'createdAt').all(),
                prisma.orm.crm.Opportunity.select('id', 'stage', 'value', 'currency', 'createdAt').all(),
                prisma.orm.projects.ClientProject.select('id', 'status', 'progress', 'createdAt', 'deliveredAt', 'completedAt').all(),
                prisma.orm.crm.Invoice.select('id', 'status', 'total', 'amountPaid', 'balanceDue', 'currency').all(),
                prisma.orm.bookings.Payment.select('id', 'status', 'amount', 'currency', 'provider', 'createdAt').all(),
                prisma.orm.content.Testimonial.select('id', 'rating', 'confirmed', 'rejected', 'createdAt').all(),
                prisma.orm.crm.SupportTicket.select('id', 'status', 'createdAt').all(),
            ]);

            const countBy = (rows: any[], key: string) =>
                rows.reduce<Record<string, number>>((acc, r) => {
                    const k = String(r[key] ?? 'unknown');
                    acc[k] = (acc[k] ?? 0) + 1;
                    return acc;
                }, {});

            const sumBy = (rows: any[], key: string) =>
                rows.reduce<Record<string, number>>((acc, r) => {
                    const cur = String(r.currency ?? 'KES');
                    acc[cur] = (acc[cur] ?? 0) + Number(r[key] ?? 0);
                    return acc;
                }, {});

            const confirmedRatings = testimonials.filter((t: any) => t.confirmed && !t.rejected && t.rating != null);
            const avgRating = confirmedRatings.length
                ? confirmedRatings.reduce((s: number, t: any) => s + Number(t.rating), 0) / confirmedRatings.length
                : null;

            const now = Date.now();
            const last30 = (rows: any[]) =>
                rows.filter((r) => r.createdAt && now - new Date(r.createdAt).getTime() < 30 * 86400_000).length;

            res.json({
                pipeline: {
                    leadsByStage: countBy(leads, 'stage'),
                    leadsByStatus: countBy(leads, 'status'),
                    opportunitiesByStage: countBy(opportunities, 'stage'),
                    opportunityValueByCurrency: sumBy(
                        opportunities.filter((o: any) => !['lost', 'rejected', 'closed_lost'].includes(String(o.stage ?? '').toLowerCase())),
                        'value',
                    ),
                    newLast30d: {
                        leads: last30(leads),
                        opportunities: last30(opportunities),
                        tickets: last30(tickets),
                    },
                },
                delivery: {
                    projectsByStatus: countBy(projects, 'status'),
                    avgProgress: projects.length
                        ? Math.round(projects.reduce((s: number, p: any) => s + Number(p.progress ?? 0), 0) / projects.length)
                        : 0,
                    deliveredLast30d: projects.filter((p: any) => p.deliveredAt && now - new Date(p.deliveredAt).getTime() < 30 * 86400_000).length,
                },
                finance: {
                    invoicesByStatus: countBy(invoices, 'status'),
                    invoicedByCurrency: sumBy(invoices, 'total'),
                    collectedByCurrency: sumBy(invoices, 'amountPaid'),
                    outstandingByCurrency: sumBy(invoices, 'balanceDue'),
                    paymentsByStatus: countBy(payments, 'status'),
                    paymentsByProvider: countBy(payments, 'provider'),
                    paymentVolumeByCurrency: sumBy(
                        payments.filter((p: any) => p.status === 'SUCCEEDED'),
                        'amount',
                    ),
                },
                satisfaction: {
                    testimonialsByRating: confirmedRatings.reduce<Record<string, number>>((acc, t: any) => {
                        const k = String(t.rating);
                        acc[k] = (acc[k] ?? 0) + 1;
                        return acc;
                    }, {}),
                    averageRating: avgRating === null ? null : Math.round(avgRating * 100) / 100,
                    confirmedTestimonials: confirmedRatings.length,
                    pendingModeration: testimonials.filter((t: any) => !t.confirmed && !t.rejected).length,
                    ticketsByStatus: countBy(tickets, 'status'),
                },
                generatedAt: new Date().toISOString(),
            });
        } catch (err) {
            res.status(500).json({ error: 'Failed to build reports overview' });
        }
    });

    // ========== DASHBOARD STATISTICS ==========
    router.get('/dashboard/stats', requireAdmin, async (req, res) => {
        try {
            const [
                totalBookings,
                pendingBookings,
                totalServices,
                totalProjects,
                totalStaff,
                totalClients,
                recentBookings
            ] = await Promise.all([
                prisma.orm.bookings.Booking.aggregate((a) => ({ n: a.count() })).then((r) => r.n),
                prisma.orm.bookings.Booking.where((b) => b.status.in(['SUBMITTED', 'UNDER_REVIEW'])).aggregate((a) => ({ n: a.count() })).then((r) => r.n),
                prisma.orm.content.Service.where({ published: true }).aggregate((a) => ({ n: a.count() })).then((r) => r.n),
                prisma.orm.projects.Project.where({ published: true }).aggregate((a) => ({ n: a.count() })).then((r) => r.n),
                prisma.orm.identity.Employee.where((e) => e.acceptedAt.isNotNull()).aggregate((a) => ({ n: a.count() })).then((r) => r.n),
                prisma.orm.core.Client.aggregate((a) => ({ n: a.count() })).then((r) => r.n),
                prisma.orm.bookings.Booking
                    .orderBy((b) => b.createdAt.desc())
                    .limit(5)
                    .include('client', (c) => c.select('name', 'email'))
                    .all(),
            ]);

            res.json({
                totalBookings,
                pendingBookings,
                totalServices,
                totalProjects,
                totalStaff,
                totalClients,
                recentBookings
            });
        } catch (err: any) {
            res.status(500).json({ error: 'Server error' });
        }
    });

    // ========== EXECUTIVE COMMAND CENTER (Dashboard 2.0) ==========
    // Period-compared KPIs, trends, attention queue and activity in one call.
    // Rows are projected to the fields the aggregator reads; aggregation is
    // pure (services/executiveDashboard.ts) so every figure is unit-tested.
    // Executive rows: ~20 projected reads. Opening that many pooled
    // connections at once is the dominant cost (and on serverless cold starts,
    // the main failure source), so reads run 5 at a time, retry once, and a
    // read that still fails degrades to [] and is reported instead of 500-ing
    // the whole dashboard. Rows are cached in-process for 60 s so range /
    // profile switches and the briefing reuse one load.
    const EXEC_CACHE_MS = 60_000;
    let execCache: { at: number; rows: Record<string, any>; degraded: string[] } | null = null;
    let execInflight: Promise<{ rows: Record<string, any>; degraded: string[] }> | null = null;

    const loadExecutiveRows = async (opts: { fresh?: boolean } = {}) => {
        if (!opts.fresh && execCache && Date.now() - execCache.at < EXEC_CACHE_MS) return execCache;
        if (execInflight) return execInflight;
        execInflight = (async () => {
            const db = new Proxy({}, { get: (_target, model) => ormModel(prisma, String(model)) }) as any;
            const tasks: [string, () => Promise<any>][] = [
                ['payments', () => db.Payment.select('id', 'status', 'amount', 'currency', 'bookingId', 'clientId', 'createdAt').all()],
                ['clients', () => db.Client.select('id', 'name', 'email', 'createdAt').all()],
                ['leads', () => db.Lead.select('id', 'name', 'email', 'source', 'status', 'assignedToId', 'createdAt').all()],
                ['opportunities', () => db.Opportunity.select('id', 'stage', 'value', 'currency', 'probability', 'leadId', 'lostReason', 'expectedCloseDate', 'createdAt', 'updatedAt').all()],
                ['clientProjects', () => db.ClientProject.select('id', 'title', 'status', 'progress', 'ownerId', 'clientId', 'dueAt', 'startedAt', 'deliveredAt', 'completedAt', 'createdAt').all()],
                ['bookings', () => db.Booking.select('id', 'publicReference', 'title', 'status', 'clientId', 'assignedToId', 'projectType', 'serviceTitle', 'productTitle', 'createdAt').all()],
                ['invoices', () => db.Invoice.select('id', 'number', 'status', 'total', 'amountPaid', 'balanceDue', 'currency', 'dueAt', 'issuedAt', 'clientId', 'createdById', 'createdAt').all()],
                ['approvals', () => db.ApprovalRequest.select('id', 'title', 'entityType', 'amount', 'status', 'requestedById', 'createdAt').all()],
                ['expenses', () => db.Expense.select('id', 'title', 'amount', 'currency', 'status', 'submittedById', 'createdAt').all()],
                ['leaveRequests', () => db.LeaveRequest.select('id', 'employeeId', 'type', 'status', 'startDate', 'endDate', 'createdAt').all()],
                ['tickets', () => db.SupportTicket.select('id', 'subject', 'status', 'priority', 'assignedToId', 'slaBreachedAt', 'createdAt', 'updatedAt').all()],
                ['auditLogs', () => db.AuditLog.select('id', 'action', 'entity', 'actorId', 'actorRole', 'createdAt').orderBy((a: any) => a.createdAt.desc()).limit(200).all()],
                ['employees', () => db.Employee.select('id', 'firstName', 'lastName', 'email', 'acceptedAt', 'departmentId', 'department').all()],
                ['quotes', () => db.Quote.select('id', 'status', 'total', 'currency', 'issuedAt', 'createdAt').all()],
                ['payouts', () => db.Payout.select('id', 'status', 'amount', 'currency', 'createdAt').all()],
                ['payslips', () => db.Payslip.select('id', 'status', 'grossAmount', 'netAmount', 'currency', 'createdAt').all()],
                ['milestones', () => db.ProjectMilestone.select('id', 'status', 'dueAt', 'completedAt').all()],
                ['testimonials', () => db.Testimonial.select('id', 'rating', 'confirmed', 'rejected', 'createdAt').all()],
                ['departments', () => db.Department.select('id', 'name').all()],
                ['attendance', () => db.AttendanceRecord.select('id', 'employeeId', 'status', 'workDate', 'createdAt').all()],
                ['targetsRow', () => getSettingRow(TARGETS_KEY)],
            ];
            const rows: Record<string, any> = {};
            const degraded: string[] = [];
            let next = 0;
            const worker = async () => {
                while (next < tasks.length) {
                    const [key, run] = tasks[next++];
                    try {
                        rows[key] = await run();
                    } catch {
                        try {
                            rows[key] = await run();
                        } catch {
                            rows[key] = key === 'targetsRow' ? null : [];
                            if (key !== 'targetsRow') degraded.push(key);
                        }
                    }
                }
            };
            await Promise.all(Array.from({ length: 5 }, worker));
            const { targetsRow, ...rest } = rows;
            const result = { rows: { ...rest, targets: parseJsonSetting(targetsRow?.value) }, degraded };
            execCache = { at: Date.now(), ...result };
            return result;
        })().finally(() => {
            execInflight = null;
        });
        return execInflight;
    };

    router.get('/dashboard/executive', requireAdmin, async (req: AuthRequest, res: any) => {
        try {
            const range = parseRange(req.query.range);
            const { rows, degraded } = await loadExecutiveRows({ fresh: req.query.fresh === '1' });
            const now = Date.now();
            res.set('Cache-Control', 'private, max-age=30');
            res.json({
                ...buildExecutiveSummary(rows as any, range, now),
                analytics: buildExecutiveAnalytics(rows as any, range, now),
                degraded,
            });
        } catch (err) {
            res.status(500).json({ error: 'Failed to build executive dashboard' });
        }
    });

    // Company targets drive gauges and the health radar. Read: admins;
    // write: SUPER_ADMIN only (targets are a leadership decision).
    const targetsSchema = z.object({
        monthlyRevenue: z.number().min(0).max(1e12),
        monthlyNewClients: z.number().int().min(0).max(100000),
        monthlyLeads: z.number().int().min(0).max(1000000),
        winRate: z.number().min(0).max(100),
        onTimeDelivery: z.number().min(0).max(100),
        collectionRate: z.number().min(0).max(100),
    }).partial().strict();

    router.get('/dashboard/targets', requireAdmin, async (_req, res) => {
        const row = await getSettingRow(TARGETS_KEY).catch(() => null);
        res.json({ ...DEFAULT_TARGETS, ...(parseJsonSetting(row?.value) ?? {}) });
    });

    router.put('/dashboard/targets', requireAdmin, async (req: AuthRequest, res: any) => {
        if (req.user?.role !== 'SUPER_ADMIN') return res.status(403).json({ error: 'Only SUPER_ADMIN can change company targets' });
        const parsed = targetsSchema.safeParse(req.body);
        if (!parsed.success) return res.status(400).json({ error: 'Validation failed', details: parsed.error.issues });
        try {
            const current = parseJsonSetting((await getSettingRow(TARGETS_KEY).catch(() => null))?.value) ?? {};
            const next = { ...DEFAULT_TARGETS, ...current, ...parsed.data };
            await writeSettingRow(TARGETS_KEY, JSON.stringify(next));
            execCache = null;
            await logAudit({ action: 'update_dashboard_targets', entity: 'Setting', entityId: TARGETS_KEY, actorId: req.user?.sub, actorRole: req.user?.role, meta: parsed.data } as any).catch(() => {});
            res.json(next);
        } catch {
            res.status(500).json({ error: 'Failed to save targets' });
        }
    });

    // Per-user dashboard layout (widget order, visibility, size, profile).
    const layoutSchema = z.object({
        profile: z.string().max(40),
        widgets: z.array(z.object({ id: z.string().max(60), hidden: z.boolean().optional(), size: z.enum(['s', 'm', 'l', 'full']).optional() })).max(80),
    }).strict();

    router.get('/dashboard/layout', requireAdmin, async (req: AuthRequest, res: any) => {
        const row = await getSettingRow(`${LAYOUT_KEY_PREFIX}${req.user?.sub}`).catch(() => null);
        res.json(parseJsonSetting(row?.value) ?? null);
    });

    router.put('/dashboard/layout', requireAdmin, async (req: AuthRequest, res: any) => {
        const parsed = layoutSchema.safeParse(req.body);
        if (!parsed.success) return res.status(400).json({ error: 'Validation failed', details: parsed.error.issues });
        try {
            await writeSettingRow(`${LAYOUT_KEY_PREFIX}${req.user?.sub}`, JSON.stringify(parsed.data));
            res.json(parsed.data);
        } catch {
            res.status(500).json({ error: 'Failed to save layout' });
        }
    });

    // AI executive briefing: summarises the computed analytics with the
    // configured AI provider. Only aggregates are sent — never client PII.
    router.post('/dashboard/briefing', requireAdmin, async (req: AuthRequest, res: any) => {
        try {
            const range = parseRange(req.body?.range);
            const { rows } = await loadExecutiveRows();
            const now = Date.now();
            const summary = buildExecutiveSummary(rows as any, range, now);
            const a = buildExecutiveAnalytics(rows as any, range, now);
            const facts = {
                range,
                revenue: summary.kpis.revenue,
                newClients: summary.kpis.newClients,
                pipeline: summary.kpis.pipeline,
                projects: summary.kpis.projects,
                margin: a.finance.totals.margin,
                collectionRate: a.finance.collectionRate,
                winRate: a.sales.winLoss.winRate,
                forecastNext3Months: a.sales.nextQuarterForecast,
                healthScore: a.healthScore,
                attention: summary.attention.map((g) => ({ label: g.label, count: g.count, severity: g.severity })),
                anomalies: a.anomalies.map((x) => ({ metric: x.metric, direction: x.direction, date: x.date.slice(0, 10) })),
                insights: a.insights.map((i) => i.title),
            };
            let text: string | null = null;
            let source: 'ai' | 'rules' = 'rules';
            try {
                const { config } = await loadAIConfig(prisma);
                if (config?.baseUrl && config?.model) {
                    text = await aiComplete(config, [
                        { role: 'system', content: 'You are the chief of staff for AngiSoft Technologies. Write a crisp executive briefing for the founder: 3 short sections — "Where we are", "What changed", "What to do next" (max 3 bullets). Use KSh. Be specific and numeric. No preamble.' },
                        { role: 'user', content: JSON.stringify(facts) },
                    ] as any, { maxTokens: 500, temperature: 0.3, timeoutMs: 20000 });
                    source = 'ai';
                }
            } catch {
                text = null;
            }
            if (!text) {
                const top = summary.attention.slice(0, 3).map((g) => `- ${g.action}: ${g.count} ${g.label.toLowerCase()}`);
                text = [
                    '**Where we are**',
                    `Revenue KSh ${summary.kpis.revenue.value.toLocaleString('en-KE')} (${summary.kpis.revenue.changePct ?? 'n/a'}% vs previous period); company health score ${a.healthScore === null ? "not yet measurable (no data)" : `${a.healthScore}/100`}.`,
                    '',
                    '**What changed**',
                    ...a.insights.slice(0, 3).map((i) => `- ${i.title}`),
                    '',
                    '**What to do next**',
                    ...(top.length ? top : ['- Nothing urgent — focus on pipeline growth.']),
                ].join('\n');
            }
            res.json({ text, source, generatedAt: new Date(now).toISOString() });
        } catch {
            res.status(500).json({ error: 'Failed to generate briefing' });
        }
    });

    // ========== BOOKINGS MANAGEMENT ==========
    router.get('/bookings', requireAdminOrStaff, async (req, res) => {
        try {
            const { status, page = '1', limit = '20' } = req.query;
            const skip = (Number(page) - 1) * Number(limit);

            const [bookings, total] = await Promise.all([
                (status
                    ? prisma.orm.bookings.Booking.where((b) => b.status.eq(status as any))
                    : prisma.orm.bookings.Booking)
                    .orderBy((b) => b.createdAt.desc())
                    .offset(skip)
                    .limit(Number(limit))
                    .include('client')
                    .include('assignedTo', (a) => a.select('id', 'firstName', 'lastName', 'email'))
                    .include('files')
                    .include('payments', (p) => p.orderBy((p2) => p2.createdAt.desc()))
                    .all(),
                (status
                    ? prisma.orm.bookings.Booking.where((b) => b.status.eq(status as any))
                    : prisma.orm.bookings.Booking)
                    .aggregate((a) => ({ n: a.count() })).then((r) => r.n),
            ]);

            res.json({ bookings, total, page: Number(page), limit: Number(limit) });
        } catch (err: any) {
            res.status(500).json({ error: 'Server error' });
        }
    });

    router.get('/bookings/:id', requireAdminOrStaff, async (req, res) => {
        try {
            const booking = await prisma.orm.bookings.Booking
                .where({ id: req.params.id })
                .include('client')
                .include('assignedTo', (a) => a.select('id', 'firstName', 'lastName', 'email'))
                .include('files')
                .include('payments', (p) => p.orderBy((p2) => p2.createdAt.desc()))
                .include('notes', (n) => n.orderBy((n2) => n2.createdAt.desc()))
                .first();
            if (!booking) return res.status(404).json({ error: 'Booking not found' });
            res.json(booking);
        } catch (err: any) {
            res.status(500).json({ error: 'Server error' });
        }
    });

    // ========== STAFF/EMPLOYEES MANAGEMENT ==========
    router.get('/employees', requireAdmin, async (req, res) => {
        try {
            const employees = await prisma.orm.identity.Employee
                .select('id', 'firstName', 'lastName', 'email', 'phone', 'role', 'bio', 'avatarUrl', 'username', 'publicTitle', 'departmentId', 'positionId', 'acceptedAt', 'createdAt')
                .orderBy((e) => e.createdAt.desc())
                .all();
            res.json(employees);
        } catch (err: any) {
            res.status(500).json({ error: 'Server error' });
        }
    });

    router.put('/employees/:id', requireAdmin, async (req: AuthRequest, res) => {
        const parsed = employeeUpdateSchema.safeParse(req.body);
        if (!parsed.success) {
            return res.status(400).json({ error: 'Validation failed', details: parsed.error.issues });
        }
        try {
            const target = await prisma.orm.identity.Employee.where({ id: req.params.id }).first();
            if (!target) return res.status(404).json({ error: 'Employee not found' });
            // Only SUPER_ADMIN may change roles, and never their own role (lockout risk).
            if (parsed.data.role !== undefined) {
                if (req.user?.role !== 'SUPER_ADMIN') {
                    return res.status(403).json({ error: 'Only SUPER_ADMIN can change roles' });
                }
                if (req.params.id === req.user.sub) {
                    return res.status(403).json({ error: 'Cannot change your own role' });
                }
            }
            if ((target as any).role === 'SUPER_ADMIN' && req.user?.role !== 'SUPER_ADMIN') {
                return res.status(403).json({ error: 'Cannot modify a SUPER_ADMIN account' });
            }

            // Deny by default: only explicit, validated fields are written.
            const patch: Record<string, unknown> = {};
            for (const [key, value] of Object.entries(parsed.data)) {
                if (value !== undefined) patch[key] = value;
            }
            const updated = await prisma.orm.identity.Employee.where({ id: req.params.id }).update(patch as any);
            const employee = {
                id: (updated as any)?.id ?? target.id,
                firstName: (updated as any)?.firstName ?? (target as any).firstName,
                lastName: (updated as any)?.lastName ?? (target as any).lastName,
                email: (updated as any)?.email ?? (target as any).email,
                phone: (updated as any)?.phone ?? (target as any).phone,
                role: (updated as any)?.role ?? (target as any).role,
                bio: (updated as any)?.bio ?? (target as any).bio,
                avatarUrl: (updated as any)?.avatarUrl ?? (target as any).avatarUrl,
            };
            await logAudit({
                action: 'update_employee',
                entity: 'Employee',
                entityId: employee.id,
                actorId: req.user?.sub || null,
                actorRole: req.user?.role || null,
                meta: { fields: Object.keys(patch) },
            });
            res.json(employee);
        } catch (err: any) {
            res.status(500).json({ error: 'Server error' });
        }
    });

    // Uploads live only in /v1/uploads/*, where keys, MIME types, owners and
    // destinations are validated and authorized. The former /v1/admin/upload/*
    // routes (direct upload, sign, confirm) bypassed those controls and were
    // removed.

    // ========== SETTINGS MANAGEMENT ==========
    router.get('/settings', requireAdmin, async (req, res) => {
        try {
            const settings = await listSettingRows();
            const settingsObj: Record<string, any> = {};
            settings.forEach((s) => {
                settingsObj[s.key] = s.value;
            });
            res.json(settingsObj);
        } catch (err: any) {
            res.status(500).json({ error: 'Server error' });
        }
    });

    router.put('/settings/:key', requireAdmin, async (req, res) => {
        try {
            const { value } = req.body;
            const key = req.params.key;
            const setting = await writeSettingRow(key, value);
            await logAudit({
                action: 'update_setting',
                entity: 'Setting',
                entityId: req.params.key,
                actorId: req.user?.sub || null,
                actorRole: req.user?.role || null
            });
            res.json(setting);
        } catch (err: any) {
            res.status(500).json({ error: 'Server error' });
        }
    });

    // ========== NOTES FOR BOOKINGS ==========
    router.post('/bookings/:id/notes', requireAdminOrStaff, async (req, res) => {
        try {
            const { text } = req.body;
            const note = await prisma.orm.content.Note.create({
                id: newId(),
                bookingId: req.params.id,
                authorId: req.user?.sub ?? null,
                text
            });
            res.json(note);
        } catch (err: any) {
            res.status(500).json({ error: 'Server error' });
        }
    });

    return router;
}
