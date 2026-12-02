import crypto from 'crypto';

const DEFAULT_TTL_SECONDS = 60;
const DEFAULT_MAX_ENTRIES = 500;

const cacheStore = new Map();

const getNow = () => Date.now();

const pruneAndEnforceLimit = (maxEntries, now = getNow()) => {
    if (cacheStore.size < maxEntries) return;
    for (const [key, entry] of cacheStore.entries()) {
        if (!entry || entry.expiresAt <= now) {
            cacheStore.delete(key);
        }
    }
    while (cacheStore.size >= maxEntries) {
        const oldestKey = cacheStore.keys().next().value;
        if (!oldestKey) break;
        cacheStore.delete(oldestKey);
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

const buildDefaultCacheKey = (req) => req.originalUrl || req.url;

export const cacheResponse = ({
    ttlSeconds = DEFAULT_TTL_SECONDS,
    maxEntries = DEFAULT_MAX_ENTRIES,
    keyBuilder = buildDefaultCacheKey,
} = {}) => {
    const ttlSec = Math.max(1, Number(ttlSeconds) || DEFAULT_TTL_SECONDS);
    const ttlMs = ttlSec * 1000;
    const limit = Math.max(1, Number(maxEntries) || DEFAULT_MAX_ENTRIES);

    return (req, res, next) => {
        if (req.method !== 'GET') return next();

        const cacheKey = keyBuilder(req);
        if (!cacheKey) return next();

        const now = getNow();
        const cached = cacheStore.get(cacheKey);
        if (cached && cached.expiresAt > now) {
            // Refresh LRU order on read
            cacheStore.delete(cacheKey);
            cacheStore.set(cacheKey, cached);
            res.setHeader('x-cache', 'HIT');
            res.setHeader('Cache-Control', `public, max-age=${ttlSec}, stale-while-revalidate=${ttlSec * 2}`);
            if (cached.etag) {
                res.setHeader('ETag', cached.etag);
                if (req.headers['if-none-match'] === cached.etag) {
                    return res.status(304).end();
                }
            }
            return res.status(cached.statusCode).json(cached.body);
        }

        if (cached) {
            cacheStore.delete(cacheKey);
        }

        const originalJson = res.json.bind(res);
        res.json = (body) => {
            const etag = res.statusCode >= 200 && res.statusCode < 300 ? computeEtag(body) : undefined;
            if (res.statusCode >= 200 && res.statusCode < 300) {
                const responseNow = getNow();
                pruneAndEnforceLimit(limit, responseNow);
                cacheStore.set(cacheKey, {
                    statusCode: res.statusCode,
                    body,
                    etag,
                    expiresAt: responseNow + ttlMs,
                });
                res.setHeader('Cache-Control', `public, max-age=${ttlSec}, stale-while-revalidate=${ttlSec * 2}`);
                if (etag) res.setHeader('ETag', etag);
            }
            res.setHeader('x-cache', 'MISS');
            return originalJson(body);
        };

        next();
    };
};

export const clearResponseCache = () => {
    cacheStore.clear();
};
