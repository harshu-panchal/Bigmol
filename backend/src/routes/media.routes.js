import express from 'express';
import mongoose from 'mongoose';
import sharp from 'sharp';
import Media from '../models/Media.model.js';

const router = express.Router();

const SAFE_IMAGE_MIME_TYPES = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'image/avif',
]);

const RESIZABLE_MIME_TYPES = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/avif',
]);

// Whitelisted responsive widths prevent unbounded resize cache DoS
const ALLOWED_WIDTHS = new Set([320, 400, 640, 800, 1280, 1600]);
const VARIANT_CACHE_MAX_ENTRIES = 150;
const VARIANT_CACHE_MAX_BYTES = 1_500_000;
const VARIANT_CACHE_TTL_MS = 180_000;
const variantCache = new Map();
const inFlightLoads = new Map();

const buildEtag = (id, updatedAt, width = 0) =>
    `"${id}-${new Date(updatedAt || 0).getTime()}-w${width || 'orig'}"`;

const toZeroCopyBuffer = (raw) => {
    if (!raw) return Buffer.alloc(0);
    if (Buffer.isBuffer(raw)) return raw;
    if (raw.buffer && Buffer.isBuffer(raw.buffer)) {
        return typeof raw.position === 'number'
            ? raw.buffer.subarray(0, raw.position)
            : raw.buffer;
    }
    return Buffer.from(raw);
};

const getCachedVariant = (key) => {
    const entry = variantCache.get(key);
    if (!entry) return null;
    if (Date.now() - entry.cachedAt > VARIANT_CACHE_TTL_MS) {
        variantCache.delete(key);
        return null;
    }
    variantCache.delete(key);
    variantCache.set(key, entry);
    return entry;
};

const setCachedVariant = (key, value) => {
    if (!value?.buffer || value.buffer.length > VARIANT_CACHE_MAX_BYTES) return;
    if (variantCache.has(key)) {
        variantCache.delete(key);
    } else if (variantCache.size >= VARIANT_CACHE_MAX_ENTRIES) {
        const oldestKey = variantCache.keys().next().value;
        if (oldestKey !== undefined) variantCache.delete(oldestKey);
    }
    variantCache.set(key, { ...value, cachedAt: Date.now() });
};

const isNotModified = (req, etag, updatedMs) => {
    const ifNoneMatch = req.headers['if-none-match'];
    const ifModifiedSince = req.headers['if-modified-since'];
    const imsMs = ifModifiedSince ? new Date(ifModifiedSince).getTime() : NaN;
    return (
        ifNoneMatch === etag ||
        (!Number.isNaN(imsMs) && updatedMs > 0 && Math.floor(updatedMs / 1000) * 1000 <= imsMs)
    );
};

const loadMediaVariant = async (id, width) => {
    const cacheKey = `${id}:${width || 0}`;
    const cached = getCachedVariant(cacheKey);
    if (cached) return cached;

    if (inFlightLoads.has(cacheKey)) {
        return inFlightLoads.get(cacheKey);
    }

    const promise = (async () => {
        const media = await Media.findById(id).select('+data contentType updatedAt').lean();
        if (!media) return null;

        let safeContentType = SAFE_IMAGE_MIME_TYPES.has(media.contentType)
            ? media.contentType
            : 'application/octet-stream';
        let buffer = toZeroCopyBuffer(media.data);

        if (width && RESIZABLE_MIME_TYPES.has(safeContentType) && buffer.length > 0) {
            try {
                buffer = await sharp(buffer, { limitInputPixels: 40_000_000 })
                    .rotate()
                    .resize({ width, fit: 'inside', withoutEnlargement: true })
                    .webp({ quality: 82, effort: 4 })
                    .toBuffer();
                safeContentType = 'image/webp';
            } catch {
                // Fall back cleanly to original stored bytes if sharp cannot transcode
            }
        }

        const updatedMs = new Date(media.updatedAt || 0).getTime();
        const entry = {
            buffer,
            contentType: safeContentType,
            etag: buildEtag(id, media.updatedAt, width),
            lastModified: new Date(media.updatedAt || Date.now()).toUTCString(),
            updatedMs,
        };
        setCachedVariant(cacheKey, entry);
        return entry;
    })().finally(() => {
        inFlightLoads.delete(cacheKey);
    });

    inFlightLoads.set(cacheKey, promise);
    return promise;
};

// GET /api/media/:id — streams an image stored in MongoDB with optional ?w= preset resizing and 304 caching.
router.get('/:id', async (req, res, next) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).end();

        const rawWidth = Number(req.query?.w);
        const width = Number.isInteger(rawWidth) && ALLOWED_WIDTHS.has(rawWidth) ? rawWidth : 0;
        const cacheKey = `${req.params.id}:${width}`;
        const cached = getCachedVariant(cacheKey);

        if (cached) {
            if (isNotModified(req, cached.etag, cached.updatedMs)) {
                res.set({
                    ETag: cached.etag,
                    'Cache-Control': 'public, max-age=604800, stale-while-revalidate=86400',
                    'Last-Modified': cached.lastModified,
                });
                return res.status(304).end();
            }
            res.set({
                'Content-Type': cached.contentType,
                'X-Content-Type-Options': 'nosniff',
                'Content-Security-Policy': "default-src 'none'",
                ...(cached.contentType === 'application/octet-stream' && {
                    'Content-Disposition': 'attachment',
                }),
                ETag: cached.etag,
                'Cache-Control': 'public, max-age=604800, stale-while-revalidate=86400',
                'Last-Modified': cached.lastModified,
            });
            return res.send(cached.buffer);
        }

        const ifNoneMatch = req.headers['if-none-match'];
        const ifModifiedSince = req.headers['if-modified-since'];

        // Avoid pulling binary blob from MongoDB when client sends conditional cache headers.
        if (ifNoneMatch || ifModifiedSince) {
            const meta = await Media.findById(req.params.id).select('updatedAt').lean();
            if (!meta) return res.status(404).end();
            const etag = buildEtag(req.params.id, meta.updatedAt, width);
            const updatedMs = new Date(meta.updatedAt || 0).getTime();
            if (isNotModified(req, etag, updatedMs)) {
                res.set({
                    ETag: etag,
                    'Cache-Control': 'public, max-age=604800, stale-while-revalidate=86400',
                    'Last-Modified': new Date(meta.updatedAt).toUTCString(),
                });
                return res.status(304).end();
            }
        }

        const variant = await loadMediaVariant(req.params.id, width);
        if (!variant) return res.status(404).end();

        res.set({
            'Content-Type': variant.contentType,
            'X-Content-Type-Options': 'nosniff',
            'Content-Security-Policy': "default-src 'none'",
            ...(variant.contentType === 'application/octet-stream' && {
                'Content-Disposition': 'attachment',
            }),
            ETag: variant.etag,
            // Not "immutable": the seed script can replace an image at the same URL.
            'Cache-Control': 'public, max-age=604800, stale-while-revalidate=86400',
            'Last-Modified': variant.lastModified,
        });
        res.send(variant.buffer);
    } catch (err) {
        next(err);
    }
});

export default router;
