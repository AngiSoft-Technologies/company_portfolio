// Public JSON response cache (Redis when available, in-memory fallback).
//
// Only unauthenticated GET endpoints from an explicit allowlist are cached, so
// we can never leak auth- or user-scoped data. Cached AND origin responses get
// `Cache-Control: public, s-maxage=<TTL>` so a CDN in front of the API can also
// cache them. Any cache failure falls through to a live render.

import { Request, Response, NextFunction } from 'express';
import { getCacheAdapter, cacheKey, purgeCache } from '../services/cache';

const ENABLED = process.env.CACHE_ENABLED !== 'false';
const TTL_SECONDS = Math.max(0, Number(process.env.PUBLIC_CACHE_TTL || 60));

/** Public, unauthenticated content endpoints safe for CDN-level caching. */
const PUBLIC_CACHE_ROUTES = [
    '/v1/services',
    '/v1/projects',
    '/v1/blogs',
    '/v1/testimonials',
    '/v1/faqs',
    '/v1/solutions',
    '/v1/industries',
    '/v1/announcements',
    '/v1/company-stats',
    '/v1/home-sections',
    '/v1/about-sections',
    '/v1/certifications',
    '/v1/careers',
    '/v1/products',
    '/v1/product-faqs',
];

/** True when the request targets an allowlisted public route, authenticated or not. */
function targetsPublicRoute(req: Request): boolean {
    const path = req.path;
    return PUBLIC_CACHE_ROUTES.some((route) => path === route || path.startsWith(`${route}/`));
}

/**
 * Cache-poisoning guard: a response computed for an authenticated context must
 * never be cached or be publicly cacheable. Several allowlisted content routes
 * run behind `optionalAuth`, so a Bearer token (or a staff/admin refresh
 * session) disables caching entirely — otherwise an authenticated,
 * unpublished response could be served to anonymous visitors.
 */
function hasAuthContext(req: Request): boolean {
    return Boolean(
        req.headers.authorization ||
        req.cookies?.refreshToken ||
        req.cookies?.accessToken ||
        req.cookies?.adminToken
    );
}

function isCacheable(req: Request): boolean {
    return req.method === 'GET' && !hasAuthContext(req) && targetsPublicRoute(req);
}

/**
 * Platform note (Vercel Functions): the edge consumes `s-maxage` and rewrites
 * the browser-facing header, and it injects `public, max-age=0,
 * must-revalidate` when the origin sends no `Cache-Control` at all. So we must
 * (a) send browser-visible `max-age` alongside `s-maxage`, and (b) send an
 * explicit private header for authenticated responses — otherwise the injected
 * default wrongly advertises them as publicly cacheable.
 */
function setCacheHeaders(res: Response) {
    if (TTL_SECONDS > 0) {
        res.setHeader(
            'Cache-Control',
            `public, max-age=${TTL_SECONDS}, s-maxage=${TTL_SECONDS}, stale-while-revalidate=${TTL_SECONDS}`
        );
    }
}

/** Never publicly cacheable; overrides any platform-injected `public` default. */
function setPrivateCacheHeaders(res: Response) {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Authorization, Cookie');
}

export function publicJsonCache() {
    return async (req: Request, res: Response, next: NextFunction) => {
        if (!targetsPublicRoute(req)) return next();

        if (!isCacheable(req)) {
            // Allowlisted route, but not an anonymous GET: make sure neither
            // the origin, the edge, nor a browser treats it as shared cache.
            if (hasAuthContext(req)) setPrivateCacheHeaders(res);
            return next();
        }

        setCacheHeaders(res);
        if (!ENABLED || TTL_SECONDS === 0) return next();

        const cache = await getCacheAdapter();
        const key = cacheKey(req.originalUrl);
        try {
            const hit = (await cache.get(key)) as { status?: number; body?: unknown } | undefined;
            if (hit && typeof hit.status === 'number' && hit.body !== undefined) {
                return res.status(hit.status).json(hit.body);
            }
        } catch {
            return next(); // cache read failed — serve live
        }

        const sendJson = res.json.bind(res);
        res.json = ((body: unknown) => {
            if (res.statusCode >= 200 && res.statusCode < 400) {
                cache
                    .set(key, { status: res.statusCode, body }, TTL_SECONDS * 1000)
                    .catch(() => {});
            }
            return sendJson(body);
        }) as typeof res.json;

        return next();
    };
}

/** Invalidate cached pages under a URL prefix after content mutations. */
export { purgeCache };