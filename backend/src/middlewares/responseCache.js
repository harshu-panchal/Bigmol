import crypto from 'crypto';
import { onCacheInvalidation, publishCacheInvalidation } from '../utils/clusterBus.js';

const DEFAULT_TTL_SECONDS = 60;
const DEFAULT_MAX_ENTRIES = 500;

const registeredCaches = [];

const getNow = () => Date.now();

const pruneAndEnforceLimit = (store, maxEntries, now = getNow()) => {
    if (store.size < maxEntries) return;
    for (const [key, entry] of store.entries()) {
        if (!entry || entry.expiresAt <= now) {
            store.delete(key);
        }
    }
    while (store.size >= maxEntries) {
        const oldestKey = store.keys().next().value;
        if (!oldestKey) break;
        store.delete(oldestKey);
    }
};

const computeEtag = (body) => {
    try {
        const hash = crypto.createHash('sha1').update(JSON.stringify(body)).digest('hex').slice(0, 16);
        return `"${hash}"`;
    } catch {
        return undefined;
    }
};

const buildCanonicalCacheKey = (req) => {
    const basePath = `${req.baseUrl || ''}${req.path || ''}` || req.originalUrl || req.url;
    const rawUrl = String(req.originalUrl || req.url || '');
    const qIdx = rawUrl.indexOf('?');
    if (qIdx < 0) return basePath;
    const params = new URLSearchParams(rawUrl.slice(qIdx + 1));
    const entries = [...params.entries()].sort((a, b) =>
        a[0] === b[0] ? a[1].localeCompare(b[1]) : a[0].localeCompare(b[0])
    );
    if (!entries.length) return basePath;
    const sorted = new URLSearchParams();
    for (const [k, v] of entries) sorted.append(k, v);
    return `${basePath}?${sorted.toString()}`;
};

const sendCachedEntry = (req, res, cached, ttlSec) => {
    res.setHeader('x-cache', 'HIT');
    res.setHeader('Cache-Control', `public, max-age=${ttlSec}, stale-while-revalidate=${ttlSec * 2}`);
    if (cached.etag) {
        res.setHeader('ETag', cached.etag);
        if (req.headers['if-none-match'] === cached.etag) {
            return res.status(304).end();
        }
    }
    return res.status(cached.statusCode).json(cached.body);
};

export const cacheResponse = ({
    ttlSeconds = DEFAULT_TTL_SECONDS,
    maxEntries = DEFAULT_MAX_ENTRIES,
    keyBuilder = buildCanonicalCacheKey,
    tags = [],
    transform = null,
    versionGetter = null,
} = {}) => {
    const ttlSec = Math.max(1, Number(ttlSeconds) || DEFAULT_TTL_SECONDS);
    const ttlMs = ttlSec * 1000;
    const limit = Math.max(1, Number(maxEntries) || DEFAULT_MAX_ENTRIES);
    const store = new Map();
    const inFlight = new Map();
    const tagSet = new Set(Array.isArray(tags) ? tags : [tags].filter(Boolean));

    registeredCaches.push({
        tags: tagSet,
        clear: () => store.clear(),
    });

    const getVersion = () => (typeof versionGetter === 'function' ? versionGetter() : 0);

    return async (req, res, next) => {
        if (req.method !== 'GET') return next();

        const cacheKey = keyBuilder(req);
        if (!cacheKey) return next();

        const version = getVersion();
        const now = getNow();
        const cached = store.get(cacheKey);
        if (cached && cached.expiresAt > now && cached.version === version) {
            store.delete(cacheKey);
            store.set(cacheKey, cached);
            return sendCachedEntry(req, res, cached, ttlSec);
        }

        if (cached) {
            store.delete(cacheKey);
        }

        // Coalesce concurrent cold cache misses for the same key
        if (inFlight.has(cacheKey)) {
            try {
                const entry = await inFlight.get(cacheKey).promise;
                if (entry && entry.version === getVersion() && !res.writableEnded) {
                    return sendCachedEntry(req, res, entry, ttlSec);
                }
            } catch {
                // Fall through and handle normally on failure
            }
            if (res.writableEnded) return undefined;
        }

        let settled = false;
        let resolveFlight;
        const flightPromise = new Promise((resolve) => {
            resolveFlight = resolve;
        });
        const settleFlight = (entry) => {
            if (settled) return;
            settled = true;
            inFlight.delete(cacheKey);
            resolveFlight(entry);
        };
        inFlight.set(cacheKey, { promise: flightPromise });
        res.once('close', () => settleFlight(null));
        res.once('finish', () => settleFlight(null));

        const originalJson = res.json.bind(res);

        const storeAndSend = (finalBody) => {
            const statusCode = res.statusCode || 200;
            if (statusCode >= 200 && statusCode < 300) {
                const etag = computeEtag(finalBody);
                const responseNow = getNow();
                const entry = {
                    statusCode,
                    body: finalBody,
                    etag,
                    version: getVersion(),
                    expiresAt: responseNow + ttlMs,
                };
                pruneAndEnforceLimit(store, limit, responseNow);
                store.set(cacheKey, entry);
                settleFlight(entry);
                res.setHeader('Cache-Control', `public, max-age=${ttlSec}, stale-while-revalidate=${ttlSec * 2}`);
                if (etag) res.setHeader('ETag', etag);
            } else {
                settleFlight(null);
            }
            res.setHeader('x-cache', 'MISS');
            return originalJson(finalBody);
        };

        res.json = (body) => {
            if (typeof transform === 'function' && (res.statusCode || 200) >= 200 && (res.statusCode || 200) < 300) {
                Promise.resolve(transform(body))
                    .then((transformed) => {
                        if (!res.writableEnded) storeAndSend(transformed ?? body);
                    })
                    .catch(() => {
                        if (!res.writableEnded) storeAndSend(body);
                    });
                return res;
            }
            return storeAndSend(body);
        };

        next();
    };
};

const clearLocalResponseCache = (tags = null) => {
    if (!tags || (Array.isArray(tags) && tags.length === 0)) {
        for (const entry of registeredCaches) entry.clear();
        return;
    }
    const targetTags = new Set(Array.isArray(tags) ? tags : [tags]);
    for (const entry of registeredCaches) {
        if ([...targetTags].some((tag) => entry.tags.has(tag))) {
            entry.clear();
        }
    }
};

export const clearResponseCache = (tags = null) => {
    clearLocalResponseCache(tags);
    publishCacheInvalidation('responseCache', tags);
};

onCacheInvalidation('responseCache', clearLocalResponseCache);
