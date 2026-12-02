import express from 'express';
import mongoose from 'mongoose';
import Media from '../models/Media.model.js';

const router = express.Router();

const buildEtag = (id, updatedAt) => `"${id}-${new Date(updatedAt || 0).getTime()}"`;

const SAFE_IMAGE_MIME_TYPES = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'image/avif',
]);

// GET /api/media/:id — streams an image stored in MongoDB with conditional 304 caching.
router.get('/:id', async (req, res, next) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).end();

        const ifNoneMatch = req.headers['if-none-match'];
        const ifModifiedSince = req.headers['if-modified-since'];

        // Avoid pulling binary blob from MongoDB when client sends conditional cache headers.
        if (ifNoneMatch || ifModifiedSince) {
            const meta = await Media.findById(req.params.id).select('updatedAt').lean();
            if (!meta) return res.status(404).end();
            const etag = buildEtag(req.params.id, meta.updatedAt);
            const updatedMs = new Date(meta.updatedAt || 0).getTime();
            const imsMs = ifModifiedSince ? new Date(ifModifiedSince).getTime() : NaN;
            if (
                ifNoneMatch === etag ||
                (!Number.isNaN(imsMs) && updatedMs > 0 && Math.floor(updatedMs / 1000) * 1000 <= imsMs)
            ) {
                res.set({
                    ETag: etag,
                    'Cache-Control': 'public, max-age=604800, stale-while-revalidate=86400',
                    'Last-Modified': new Date(meta.updatedAt).toUTCString(),
                });
                return res.status(304).end();
            }
        }

        const media = await Media.findById(req.params.id).select('+data contentType updatedAt').lean();
        if (!media) return res.status(404).end();

        const safeContentType = SAFE_IMAGE_MIME_TYPES.has(media.contentType)
            ? media.contentType
            : 'application/octet-stream';

        const etag = buildEtag(req.params.id, media.updatedAt);
        res.set({
            'Content-Type': safeContentType,
            'X-Content-Type-Options': 'nosniff',
            'Content-Security-Policy': "default-src 'none'",
            ...(safeContentType === 'application/octet-stream' && {
                'Content-Disposition': 'attachment',
            }),
            ETag: etag,
            // Not "immutable": the seed script can replace an image at the same URL.
            'Cache-Control': 'public, max-age=604800, stale-while-revalidate=86400',
            'Last-Modified': new Date(media.updatedAt).toUTCString(),
        });
        res.send(Buffer.from(media.data.buffer ?? media.data));
    } catch (err) {
        next(err);
    }
});

export default router;
