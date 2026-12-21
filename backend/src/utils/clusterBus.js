/**
 * Lightweight optional IPC bus for synchronizing in-memory cache invalidations across
 * workers when started via `src/cluster.js` (`CLUSTER_IPC=true`).
 * Safe no-op in single-process mode.
 */
const handlers = new Map();
let listenerRegistered = false;

const ensureListener = () => {
    if (listenerRegistered || process.env.CLUSTER_IPC !== 'true') return;
    listenerRegistered = true;
    process.on('message', (msg) => {
        if (msg?.type !== 'CACHE_INVALIDATE' || !msg.scope) return;
        const scopeHandlers = handlers.get(msg.scope);
        if (!scopeHandlers) return;
        for (const fn of scopeHandlers) {
            try {
                fn(msg.payload);
            } catch {}
        }
    });
};

export const publishCacheInvalidation = (scope, payload = null) => {
    if (process.env.CLUSTER_IPC !== 'true' || typeof process.send !== 'function') return;
    try {
        process.send({ type: 'CACHE_INVALIDATE', scope, payload });
    } catch {}
};

export const onCacheInvalidation = (scope, fn) => {
    if (typeof fn !== 'function') return;
    ensureListener();
    if (!handlers.has(scope)) handlers.set(scope, new Set());
    handlers.get(scope).add(fn);
};
