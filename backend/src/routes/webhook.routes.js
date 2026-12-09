import express from 'express';
import crypto from 'crypto';
import { handleCourierWebhook } from '../services/shipment.service.js';

const router = express.Router();

const sameSecret = (a, b) => {
    const x = Buffer.from(String(a || ''));
    const y = Buffer.from(String(b || ''));
    return x.length === y.length && crypto.timingSafeEqual(x, y);
};

// POST /api/webhooks/courier — Shiprocket tracking updates.
// Configure in Shiprocket: Settings → API → Webhooks, with the same token as SHIPROCKET_WEBHOOK_TOKEN.
// (Shiprocket rejects URLs containing "shiprocket", "sr" or "kr", hence the neutral path.)
router.post('/courier', async (req, res) => {
    const expected = process.env.SHIPROCKET_WEBHOOK_TOKEN;
    // Shiprocket sends the token as x-api-key or Authorization, depending on the panel setting.
    const sent = req.get('x-api-key') || String(req.get('authorization') || '').replace(/^Bearer\s+/i, '');
    if (!expected || !sameSecret(sent, expected)) {
        return res.status(401).json({ success: false, message: 'Invalid token.' });
    }
    try {
        await handleCourierWebhook(req.body);
    } catch (err) {
        console.error('[courier-webhook]', err.message);
    }
    // Always 200 so Shiprocket does not disable the webhook; the sync job catches anything missed.
    res.status(200).json({ success: true });
});

export default router;
