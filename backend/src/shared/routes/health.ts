import { Router } from 'express';
import type { Db } from '../../db';
import { getWorkers } from '../../queue';
import { getRedisUrl, redisConnectionOptions } from '../services/redis';

export default function healthRouter(prisma: Db) {
    const router = Router();

    router.get('/', async (req, res) => {
        const start = Date.now();
        try {
            // Check database connection + get version
            const plan = prisma.raw.sql`SELECT version() AS version`
                .returnsRow({ version: prisma.sql.content.AboutSection.columns.id })
                .build();
            await prisma.runtime().query(plan);
            const dbLatency = Date.now() - start;

            res.json({
                status: 'healthy',
                timestamp: new Date().toISOString(),
                uptime: process.uptime(),
                environment: process.env.NODE_ENV || 'development',
                database: {
                    status: 'connected',
                    latencyMs: dbLatency,
                },
            });
        } catch {
            res.status(503).json({
                status: 'unhealthy',
                timestamp: new Date().toISOString(),
                error: 'Database unavailable',
                database: {
                    status: 'disconnected',
                    latencyMs: Date.now() - start,
                },
            });
        }
    });

    router.get('/ready', async (req, res) => {
        try {
            const plan = prisma.raw.sql`SELECT 1`.affectedCount().build();
            await prisma.runtime().execute(plan);
            res.json({ ready: true });
        } catch {
            res.status(503).json({ ready: false });
        }
    });

    // Deep readiness probe for orchestration (Railway): DB hard-gated; Redis —
    // if configured — must answer a ping; background workers must be up. All
    // checks reported individually so operators see exactly what is failing.
    router.get('/readyz', async (req, res) => {
        const checks: Record<string, unknown> = {};

        let dbOk = false;
        try {
            const plan = prisma.raw.sql`SELECT 1`.affectedCount().build();
            await prisma.runtime().execute(plan);
            dbOk = true;
        } catch {
            checks.databaseError = 'Database unavailable';
        }
        checks.database = dbOk;

        let redisOk: boolean | 'not_configured' = 'not_configured';
        const redisUrl = getRedisUrl();
        if (redisUrl) {
            redisOk = false;
            // Hostname only — never expose credentials from the URL.
            try {
                checks.redisHost = new URL(redisUrl).hostname;
            } catch {
                /* malformed URL; ping below reports the failure */
            }
            try {
                const Redis = (await import('ioredis')).default;
                const client = new Redis(redisUrl, {
                    ...(redisConnectionOptions() as Record<string, unknown>),
                    lazyConnect: true,
                    maxRetriesPerRequest: 1,
                });
                // Never let a connection 'error' event escape as an unhandled
                // 'error' EventEmitter throw — it would crash the machine.
                client.on('error', () => { /* surfaced via ping failure below */ });
                try {
                    const pong = await Promise.race([client.ping(), new Promise<null>((r) => setTimeout(() => r(null), 1500))]);
                    redisOk = pong === 'PONG';
                    if (!redisOk) checks.redisError = 'Redis unavailable (ping timed out)';
                } finally {
                    client.disconnect();
                }
            } catch (err) {
                checks.redisError = 'Redis unavailable';
                // `ENOTFOUND` means the configured host does not resolve from
                // this network (e.g. a Fly-private Upstash endpoint seen from
                // Vercel) — that distinction is the whole diagnosis.
                const code = (err as { code?: string })?.code;
                if (code) checks.redisErrorCode = code;
            }
        }
        checks.redis = redisOk;

        const workers = getWorkers();
        checks.workers = workers;

        const ready = dbOk && redisOk !== false && workers.every((w) => w.running);
        res.status(ready ? 200 : 503).json({ ready, checks });
    });

    return router;
}
