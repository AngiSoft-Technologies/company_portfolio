import { nsOrm } from './support/nsOrm';
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';

/**
 * Security regression specs for the Phase 0 production-safety fixes.
 *
 * These specs are intentionally DB-free: `../src/db` is mocked with the
 * Prisma 8 contract shape so the Express app can be exercised without any
 * database (and therefore without TEST_DATABASE_URL). Coverage:
 *
 *   1. `effectivePermissions.has()` — explicit DENY beats the SUPER_ADMIN
 *      wildcard (ANGISOFT_DIGITAL_HQ_PLAN.md §5.3).
 *   2. Chatbot admin endpoints — unauthenticated access is rejected.
 *   3. CSRF — double-submit is enforced on state-changing requests.
 *   4. Public JSON cache — authenticated requests are never cached.
 *   5. Route ordering — `/admin` and `/staff` are no longer shadowed by
 *      `/:id`.
 */

// ─── Prisma 8 contract-shape mock ──────────────────────────────────────────

const store: Record<string, any[]> = {
    Employee: [],
    EmployeePermission: [],
    EmployeeRoleAssignment: [],
    Position: [],
    ProductTeamMember: [],
    ProjectEmployee: [],
    ServiceTeamMember: [],
    TestimonialReviewAssignment: [],
    Booking: [],
    ContactEnquiry: [],
    BlogPost: [],
    Faq: [],
    RefreshToken: [],
};

const MODELS = [
    'Employee',
    'EmployeePermission',
    'EmployeeRoleAssignment',
    'Position',
    'ProductTeamMember',
    'ProjectEmployee',
    'ServiceTeamMember',
    'TestimonialReviewAssignment',
    'Booking',
    'ContactEnquiry',
    'BlogPost',
    'Faq',
    'RefreshToken',
    'Client',
    'Payment',
    'ChatConversation',
    'AppRole',
    'RolePermission',
    'Permission',
];

/**
 * Builds a chainable query stub. Rows are read from `store` **at call time**
 * (not captured at construction time) so a spec can populate the store after
 * the module graph is already built.
 */
function queryable(model: string) {
    const readRows = () => store[model] ?? [];
    const makeChain = (crit: any): any => {
        const filtered = () => {
            const rows = readRows();
            const entries = Object.entries(crit ?? {});
            if (!entries.length) return rows;
            return rows.filter((row) => entries.every(([k, v]) => (row as any)[k] === v));
        };
        return {
            where: (c: any) => makeChain(c),
            select: () => makeChain(crit),
            include: () => makeChain(crit),
            orderBy: () => makeChain(crit),
            limit: () => makeChain(crit),
            offset: () => makeChain(crit),
            all: async () => filtered(),
            first: async () => filtered()[0] ?? null,
            aggregate: async () => ({ n: filtered().length }),
            count: async () => filtered().length,
            update: async (data: any) => {
                const hit = filtered()[0];
                if (hit) Object.assign(hit, data);
                return hit ?? null;
            },
        };
    };
    return makeChain(undefined);
}

/** The mocked Prisma façade, shared by both entry points. */
const ormFacade = () => {
    const publics: Record<string, unknown> = {};
    for (const model of MODELS) publics[model] = queryable(model);
    return { orm: nsOrm(publics) };
};

// `src/prisma/db.ts` resolves the connection URL at import time, which would
// trip the production-DB guard in `src/connectionUrl.ts`. Mock it directly so
// the module graph loads without any database — and keep `ts`/`newId`, which
// route modules import from the same file.
vi.mock('../src/prisma/db', () => ({
    db: ormFacade(),
    default: ormFacade(),
    ts: (value?: any) =>
        typeof value === 'string' ? value : new Date(value ?? Date.now()).toISOString(),
    newId: () => `test_${Math.random().toString(36).slice(2)}`,
}));

// `src/db.ts` re-exports the façade; mock it too so no real pool is created.
vi.mock('../src/db', () => ({
    db: ormFacade(),
    default: ormFacade(),
    validateDatabaseConnection: async () => true,
    disconnectDatabase: async () => undefined,
}));

describe('effectivePermissions precedence', () => {
    beforeEach(() => {
        // Reset every store so one spec's rows cannot leak into the next.
        for (const key of Object.keys(store)) store[key] = [];
    });

    it('blocks an explicitly denied key even for SUPER_ADMIN', async () => {
        store.Employee = [{ id: 'emp_1', role: 'SUPER_ADMIN', positionId: null }];
        store.EmployeePermission = [{ employeeId: 'emp_1', permissionKey: 'roles.manage', effect: 'DENY' }];
        store.EmployeeRoleAssignment = [];

        const { has, clearEffectiveCache } = await import('../src/modules/identity/services/effectivePermissions');
        clearEffectiveCache('emp_1');

        // The wildcard still grants untouched keys…
        expect(await has({ employeeId: 'emp_1', systemRole: 'SUPER_ADMIN' }, 'services.update')).toBe(true);
        // …but the explicit DENY wins. This is the P0 precedence fix.
        expect(await has({ employeeId: 'emp_1', systemRole: 'SUPER_ADMIN' }, 'roles.manage')).toBe(false);
    });

    it('grants a normal employee key only when the effect resolves to GRANT', async () => {
        store.Employee = [{ id: 'emp_2', role: 'ADMIN', positionId: null }];
        store.EmployeePermission = [
            { employeeId: 'emp_2', permissionKey: 'services.update', effect: 'GRANT' },
            { employeeId: 'emp_2', permissionKey: 'roles.manage', effect: 'DENY' },
        ];
        store.EmployeeRoleAssignment = [];

        const { has, clearEffectiveCache } = await import('../src/modules/identity/services/effectivePermissions');
        clearEffectiveCache('emp_2');

        expect(await has({ employeeId: 'emp_2', systemRole: 'ADMIN' }, 'services.update')).toBe(true);
        expect(await has({ employeeId: 'emp_2', systemRole: 'ADMIN' }, 'roles.manage')).toBe(false);
        expect(await has({ employeeId: 'emp_2', systemRole: 'ADMIN' }, 'products.update')).toBe(false);
    });
});

// ─── App-level guards ───────────────────────────────────────────────────────

/** Builds a cookie header from a name/value map. */
function cookieHeader(cookies: Record<string, string>): string {
    return Object.entries(cookies)
        .map(([k, v]) => `${k}=${v}`)
        .join('; ');
}

describe('HTTP security guards', () => {
    let app: any;

    // Importing the full Express app is expensive; load it once for the whole
    // describe block instead of paying the cost in every test's hook.
    beforeAll(async () => {
        const mod = await import('../src/app');
        app = mod.default;
    }, 120_000);

    describe('chatbot admin endpoints (P0.3)', () => {
        it('GET /v1/chatbot/conversations rejects anonymous callers', async () => {
            const request = (await import('supertest')).default;
            const res = await request(app).get('/v1/chatbot/conversations');
            expect(res.status).toBe(401);
        });

        it('GET /v1/chatbot/conversations/:id rejects anonymous callers', async () => {
            const request = (await import('supertest')).default;
            const res = await request(app).get('/v1/chatbot/conversations/9f8c1d4e-1111-4222-8333-444455556666');
            expect(res.status).toBe(401);
        });

        it('PUT /v1/chatbot/conversations/:id rejects anonymous callers', async () => {
            const request = (await import('supertest')).default;
            const token = 'test-csrf-token-value';
            const res = await request(app)
                .put('/v1/chatbot/conversations/9f8c1d4e-1111-4222-8333-444455556666')
                .set('Cookie', cookieHeader({ csrfToken: token }))
                .set('x-csrf-token', token)
                .send({ status: 'closed' });
            // 403 when the CSRF token does not match, 401 once it does — either
            // way the endpoint is not reachable anonymously.
            expect([401, 403]).toContain(res.status);
        });
    });

    describe('CSRF double-submit (P0.1)', () => {
        it('rejects a session-bearing state-changing request without a token', async () => {
            const request = (await import('supertest')).default;
            // A live session (refresh cookie) but no matching header is exactly
            // the request a cross-site forgery would make.
            const res = await request(app)
                .put('/v1/settings/site_name')
                .set('Cookie', cookieHeader({ refreshToken: 'live-session-token' }))
                .send({ value: 'x' });
            expect(res.status).toBe(403);
            expect(String(res.body?.error ?? '')).toMatch(/csrf/i);
        });

        it('rejects a mismatched token', async () => {
            const request = (await import('supertest')).default;
            const res = await request(app)
                .put('/v1/settings/site_name')
                .set('Cookie', cookieHeader({ csrfToken: 'real-token', refreshToken: 'live-session-token' }))
                .set('x-csrf-token', 'forged-token')
                .send({ value: 'x' });
            expect(res.status).toBe(403);
        });

        it('lets a matching token through to the auth layer', async () => {
            const request = (await import('supertest')).default;
            const token = 'test-csrf-token-value';
            const res = await request(app)
                .put('/v1/settings/site_name')
                .set('Cookie', cookieHeader({ csrfToken: token, refreshToken: 'live-session-token' }))
                .set('x-csrf-token', token)
                .send({ value: 'x' });
            // CSRF passed; the request is now stopped by authentication.
            expect(res.status).toBe(401);
        });

        it('lets a cookieless first-contact request through to the auth layer', async () => {
            const request = (await import('supertest')).default;
            // No cookies means no ambient credentials to abuse, so forgot-password
            // and 2FA verification from a cold browser must not 403.
            const res = await request(app).post('/v1/auth/forgot').send({ email: 'a@b.co' });
            expect(res.status).toBe(200);
        });
    });

    describe('public JSON cache isolation (P0.4)', () => {
        it('marks authenticated responses private and uncacheable', async () => {
            const request = (await import('supertest')).default;
            const res = await request(app)
                .get('/v1/faqs')
                .set('Authorization', 'Bearer some-admin-access-token');
            // The security property is "not publicly cacheable". Vercel
            // injects `public, max-age=0, must-revalidate` when the origin
            // sends no Cache-Control at all, so an explicit private header is
            // required rather than relying on the header being absent.
            const cacheControl = res.headers['cache-control'] || '';
            expect(cacheControl).not.toMatch(/s-maxage/i);
            expect(cacheControl === '' || /private|no-store/i.test(cacheControl)).toBe(true);
            expect(res.headers.vary ?? '').toMatch(/Authorization/i);
        });

        it('still caches genuinely anonymous public reads', async () => {
            const request = (await import('supertest')).default;
            const res = await request(app).get('/v1/faqs');
            expect(res.headers['cache-control']).toMatch(/public/);
            expect(res.headers['cache-control']).not.toMatch(/no-store/i);
        });
    });

    describe('route ordering (P0.6)', () => {
        it('GET /v1/bookings/admin reaches the admin handler, not /:id', async () => {
            const request = (await import('supertest')).default;
            const res = await request(app).get('/v1/bookings/admin');
            // The admin handler runs requireAuth, so the error names
            // authentication — proving /:id (which demands an email) was not
            // reached first.
            expect(res.status).toBe(401);
            expect(String(res.body?.error ?? '')).not.toMatch(/email verification/i);
        });

        it('GET /v1/bookings/:id no longer exposes legacy email lookup', async () => {
            const request = (await import('supertest')).default;
            const res = await request(app).get('/v1/bookings/9f8c1d4e-1111-4222-8333-444455556666');
            expect(res.status).toBe(404);
        });

        it('GET /v1/projects/staff reaches the staff handler, not /:id', async () => {
            const request = (await import('supertest')).default;
            const res = await request(app).get('/v1/projects/staff');
            // /:id is public (optionalAuth) and would return 404 for a missing
            // project named "staff"; the staff handler returns 401 instead.
            expect(res.status).toBe(401);
        });
    });

    describe('hardened authorization and deserialization', () => {
        it('rejects a client-portal token on employee-only routes', async () => {
            const request = (await import('supertest')).default;
            const { signAccessToken } = await import('../src/modules/identity/utils/token');
            const token = signAccessToken({ sub: 'client_1', type: 'client' });
            const res = await request(app)
                .get('/v1/bookings/staff')
                .set('Authorization', `Bearer ${token}`);
            expect(res.status).toBe(401);
            expect(String(res.body?.error)).toMatch(/token type/i);
        });

        it('does not grant booking access from a self-asserted email', async () => {
            const request = (await import('supertest')).default;
            store.Booking = [{
                id: 'booking_1',
                publicReference: 'ANG-2026-A1B2C3D4',
                trackingToken: 'secret-tracking-token',
                client: { id: 'client_1', email: 'victim@example.com' },
                bookingEvents: [],
            }];
            const noProof = await request(app)
                .get('/v1/bookings/reference/ANG-2026-A1B2C3D4');
            const withEmail = await request(app)
                .get('/v1/bookings/reference/ANG-2026-A1B2C3D4?email=victim@example.com');
            const withToken = await request(app)
                .get('/v1/bookings/reference/ANG-2026-A1B2C3D4?token=secret-tracking-token');
            expect(noProof.status).toBe(404);
            expect(withEmail.status).toBe(404);
            expect(withToken.status).toBe(200);
            expect(withToken.body?.trackingToken).toBeUndefined();

            const { signBookingAccessToken } = await import('../src/modules/identity/utils/token');
            const signed = await request(app)
                .get('/v1/bookings/reference/ANG-2026-A1B2C3D4')
                .query({ token: signBookingAccessToken('booking_1', 'ANG-2026-A1B2C3D4') });
            expect(signed.status).toBe(200);
        });

        it('rejects a booking access token on employee-only routes', async () => {
            const request = (await import('supertest')).default;
            const { signBookingAccessToken } = await import('../src/modules/identity/utils/token');
            const res = await request(app)
                .get('/v1/bookings/staff')
                .set('Authorization', `Bearer ${signBookingAccessToken('booking_1', 'ANG-2026-A1B2C3D4')}`);
            expect(res.status).toBe(401);
        });

        it('rejects malformed booking details without echoing parser internals', async () => {
            const request = (await import('supertest')).default;
            const res = await request(app)
                .post('/v1/bookings')
                .field('email', 'guest@example.com')
                .field('title', 'Broken details')
                .field('details', '{ not-json');
            expect(res.status).toBe(400);
            expect(String(res.body?.error)).toBe('Invalid booking details');
        });

        it('blocks ADMIN privilege escalation through the employee update route', async () => {
            const request = (await import('supertest')).default;
            const { signAccessToken } = await import('../src/modules/identity/utils/token');
            store.Employee = [{
                id: 'emp_admin_target',
                role: 'STAFF',
                firstName: 'Target',
                lastName: 'User',
                email: 'target@example.com',
            }];
            const token = signAccessToken({ sub: 'emp_admin', role: 'ADMIN' });
            const res = await request(app)
                .put('/v1/admin/employees/emp_admin_target')
                .set('Authorization', `Bearer ${token}`)
                .send({ role: 'HR' });
            expect(res.status).toBe(403);
            expect(String(res.body?.error)).toMatch(/SUPER_ADMIN/i);
            expect(store.Employee[0].role).toBe('STAFF');

            const superToken = signAccessToken({ sub: 'emp_super', role: 'SUPER_ADMIN' });
            const stripped = await request(app)
                .put('/v1/admin/employees/emp_admin_target')
                .set('Authorization', `Bearer ${superToken}`)
                .send({ firstName: 'Renamed', isSuperAdmin: true, passwordHash: 'pwned' });
            expect(stripped.status).toBe(200);
            expect((store.Employee[0] as any).firstName).toBe('Renamed');
            expect((store.Employee[0] as any).isSuperAdmin).toBeUndefined();
            expect((store.Employee[0] as any).passwordHash).toBeUndefined();
        });

        it('fails closed when payment callback secrets are not configured', async () => {
            const request = (await import('supertest')).default;
            const previousPayhero = process.env.PAYHERO_CALLBACK_TOKEN;
            const previousMpesa = process.env.MPESA_CALLBACK_TOKEN;
            delete process.env.PAYHERO_CALLBACK_TOKEN;
            delete process.env.MPESA_CALLBACK_TOKEN;
            try {
                const payhero = await request(app)
                    .post('/v1/payments/payhero/callback')
                    .send({});
                const mpesa = await request(app)
                    .post('/v1/payments/mpesa/callback')
                    .send({});
                expect(payhero.status).toBe(503);
                expect(mpesa.status).toBe(503);
            } finally {
                if (previousPayhero !== undefined) process.env.PAYHERO_CALLBACK_TOKEN = previousPayhero;
                if (previousMpesa !== undefined) process.env.MPESA_CALLBACK_TOKEN = previousMpesa;
            }
        });

        it('requires the configured payment callback secret', async () => {
            const request = (await import('supertest')).default;
            const previous = process.env.PAYHERO_CALLBACK_TOKEN;
            process.env.PAYHERO_CALLBACK_TOKEN = 'correct-callback-secret';
            try {
                const wrong = await request(app)
                    .post('/v1/payments/payhero/callback')
                    .query({ token: 'wrong-secret' })
                    .send({});
                const missing = await request(app)
                    .post('/v1/payments/payhero/callback')
                    .send({});
                const correct = await request(app)
                    .post('/v1/payments/payhero/callback')
                    .query({ token: 'correct-callback-secret' })
                    .send({});
                expect(wrong.status).toBe(403);
                expect(missing.status).toBe(403);
                expect(correct.status).toBe(200);
            } finally {
                if (previous === undefined) delete process.env.PAYHERO_CALLBACK_TOKEN;
                else process.env.PAYHERO_CALLBACK_TOKEN = previous;
            }
        });

        it('signs employee access tokens with an explicit employee type', async () => {
            const { signAccessToken, verifyAccessToken } = await import('../src/modules/identity/utils/token');
            const payload = verifyAccessToken(signAccessToken({ sub: 'emp_1' })) as any;
            expect(payload.type).toBe('employee');
        });
    });
});