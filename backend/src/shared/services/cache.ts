import { getRedisUrl, redisConnectionOptions } from './redis';

// Cache service.
//
// Redis-first (REDIS_URL set) with an in-memory fallback so caching is safe to
// enable before Redis is provisioned and in tests. Entries are JSON bodies plus
// the HTTP status; TTLs keep everything self-expiring, and every backend is
// fail-soft — a cache error never breaks the request.

interface CacheEntry {
    status: number;
    body: unknown;
}

export interface CacheAdapter {
    get(key: string): Promise<unknown>;
    set(key: string, entry: CacheEntry, ttlMs: number): Promise<void>;
    delPrefix(prefix: string): Promise<void>;
    ping(): Promise<boolean>;
}

const CACHE_PREFIX = 'cache:';

function isCacheEntry(value: unknown): value is CacheEntry {
    return Boolean(value)
        && typeof value === 'object'
        && Number.isInteger((value as CacheEntry).status)
        && 'body' in (value as CacheEntry);
}

// ─── In-memory fallback ─────────────────────────────────────────────────────

class InMemoryCache implements CacheAdapter {
    private store = new Map<string, { entry: CacheEntry; expiresAt: number }>();

    async get(key: string): Promise<unknown> {
        const hit = this.store.get(key);
        if (!hit) return undefined;
        if (hit.expiresAt < Date.now()) {
            this.store.delete(key);
            return undefined;
        }
        return hit.entry;
    }

    async set(key: string, entry: CacheEntry, ttlMs: number): Promise<void> {
        this.store.set(key, { entry, expiresAt: Date.now() + ttlMs });
    }

    async delPrefix(prefix: string): Promise<void> {
        for (const key of Array.from(this.store.keys())) {
            if (key.startsWith(prefix)) this.store.delete(key);
        }
    }

    async ping(): Promise<boolean> {
        return true;
    }

    get size(): number {
        return this.store.size;
    }
}

// ─── Redis backend ──────────────────────────────────────────────────────────

class RedisCache implements CacheAdapter {
    constructor(private client: import('ioredis').Redis) {}

    async get(key: string): Promise<unknown> {
        const raw = await this.client.get(key);
        if (!raw) return undefined;
        try {
            const parsed: unknown = JSON.parse(raw);
            if (isCacheEntry(parsed)) return parsed;
            await this.client.del(key).catch(() => {});
            return undefined;
        } catch {
            await this.client.del(key).catch(() => {});
            return undefined;
        }
    }

    async set(key: string, entry: CacheEntry, ttlMs: number): Promise<void> {
        await this.client.set(key, JSON.stringify(entry), 'PX', ttlMs);
    }

    async delPrefix(prefix: string): Promise<void> {
        const keys = await this.client.keys(`${prefix}*`).catch(() => [] as string[]);
        if (keys.length > 0) await this.client.del(...keys).catch(() => {});
    }

    async ping(): Promise<boolean> {
        try {
            return (await this.client.ping()) === 'PONG';
        } catch {
            return false;
        }
    }
}

// ─── Singleton adapter selection ────────────────────────────────────────────

let adapter: CacheAdapter | null = null;
const memoryAdapter = new InMemoryCache();

/**
 * Circuit breaker. A dead Redis endpoint (e.g. a Fly-private Upstash hostname
 * seen from Vercel, which never resolves) otherwise leaves ioredis in a DNS
 * retry loop: one failed lookup per cache command, a warning line per request,
 * and added latency on the hot path. After a failure we fall back to the
 * in-memory adapter for a cooldown, then retry once so the process can recover
 * if Redis comes back.
 */
const REDIS_COOLDOWN_MS = Math.max(0, Number(process.env.REDIS_COOLDOWN_MS || 60_000));
let degradedUntil = 0;
let lastRedisWarning = 0;

function warnRedisOnce(message: string): void {
    const now = Date.now();
    if (now - lastRedisWarning < REDIS_COOLDOWN_MS) return;
    lastRedisWarning = now;
    console.warn(message);
}

async function getRedisAdapter(): Promise<CacheAdapter | null> {
    const url = getRedisUrl();
    if (!url) return null;
    if (Date.now() < degradedUntil) return null;
    if (adapter) return adapter;
    try {
        const { default: Redis } = await import('ioredis');
        const client = new Redis(url, {
            ...(redisConnectionOptions() as Record<string, unknown>),
            lazyConnect: true,
            maxRetriesPerRequest: 1,
            enableOfflineQueue: false,
            // Stop ioredis's own reconnect ladder — the breaker above owns when
            // we try again.
            retryStrategy: (times: number) => (times < 2 ? 200 : null),
        });
        client.on('error', (err) => {
            degradedUntil = Date.now() + REDIS_COOLDOWN_MS;
            warnRedisOnce(
                `[cache] redis unavailable, using in-memory cache for ${Math.round(REDIS_COOLDOWN_MS / 1000)}s: ${err.message}`
            );
            // Kill the retry loop so no further DNS lookups are queued.
            client.disconnect();
        });
        adapter = new RedisCache(client);
        return adapter;
    } catch (err) {
        degradedUntil = Date.now() + REDIS_COOLDOWN_MS;
        warnRedisOnce(`[cache] redis init failed, using in-memory cache: ${(err as Error).message}`);
        return null;
    }
}

/** Resolve the active cache backend (never throws). */
export async function getCacheAdapter(): Promise<CacheAdapter> {
    const redis = await getRedisAdapter();
    return redis ?? memoryAdapter;
}

/** Public cache key prefix (exported for readyz/ops polish). */
export function cacheKey(originalUrl: string): string {
    return `${CACHE_PREFIX}${originalUrl}`;
}

/** Remove every entry under a URL prefix (e.g. after an admin content update). */
export async function purgeCache(prefix: string): Promise<void> {
    const cache = await getCacheAdapter();
    const full = prefix.startsWith(CACHE_PREFIX) ? prefix : `${CACHE_PREFIX}${prefix}`;
    try {
        await cache.delPrefix(full);
    } catch (err) {
        console.warn('[cache] purge failed:', err);
    }
}