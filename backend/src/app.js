import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import mongoSanitize from 'express-mongo-sanitize';
import compression from 'compression';
import mongoose from 'mongoose';
import path from 'path';
import { fileURLToPath } from 'url';

// Route imports
import publicRoutes from './routes/public.routes.js';
import userRoutes from './modules/user/routes/user.routes.js';
import adminRoutes from './modules/admin/routes/admin.routes.js';
import vendorRoutes from './modules/vendor/routes/vendor.routes.js';
import deliveryRoutes from './modules/delivery/routes/delivery.routes.js';
import mediaRoutes from './routes/media.routes.js';
import webhookRoutes from './routes/webhook.routes.js';
import realtimeRoutes from './routes/realtime.routes.js';
import * as paymentController from './modules/user/controllers/payment.controller.js';

// Middleware imports
import { apiLimiter } from './middlewares/rateLimiter.js';
import errorHandler from './middlewares/errorHandler.js';
import notFound from './middlewares/notFound.js';
import { isValidDeliveryDocToken } from './utils/docToken.js';

const app = express();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const uploadsRoot = path.resolve(__dirname, '../uploads');
const deliveryDocsRoot = path.resolve(uploadsRoot, 'delivery-docs');
const isProduction = String(process.env.NODE_ENV || '').toLowerCase() === 'production';

// Trust reverse proxy headers (Nginx/Render/ALB) for accurate req.ip and req.protocol
app.set('trust proxy', 1);

const normalizeStaticPath = (rawPath = '') => {
    try {
        const decoded = decodeURIComponent(String(rawPath));
        const normalized = path.posix.normalize(decoded.replace(/\\+/g, '/').replace(/\/+/g, '/'));
        return { ok: true, normalized, lower: normalized.toLowerCase(), hasDotDot: decoded.includes('..') };
    } catch {
        return { ok: false, normalized: '', lower: '', hasDotDot: true };
    }
};

// ─── Security Middleware ─────────────────────────────────────────────────────
app.use(helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
}));

const devOrigins = ['http://localhost:3000', 'http://localhost:5173', 'http://localhost:4173', 'http://localhost:3001'];
const configuredOrigins = (process.env.CLIENT_URL || '')
    .split(',')
    .map((u) => u.trim().replace(/\/$/, ''))
    .filter(Boolean)
    // The site opens with and without www, so allow both forms of each domain.
    .flatMap((u) => (/^https?:\/\/[^/]*[a-z]\.[a-z]/i.test(u)
        ? [u, u.includes('://www.') ? u.replace('://www.', '://') : u.replace('://', '://www.')]
        : [u]));
const allowedOrigins = isProduction
    ? configuredOrigins
    : [...new Set([...configuredOrigins, ...devOrigins])];

app.use(cors({
    origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
            callback(null, true);
        } else {
            const err = new Error('Not allowed by CORS');
            err.statusCode = 403;
            callback(err);
        }
    },
    credentials: true,
}));

// Compress JSON responses (never compress Server-Sent Events streams).
app.use(compression({
    filter: (req, res) => {
        if (req.originalUrl?.startsWith('/api/realtime')) return false;
        return compression.filter(req, res);
    },
}));

// ─── Body Parsing & Sanitization ─────────────────────────────────────────────
// Retain raw buffer on req.rawBody only on signed webhook endpoints before sanitization.
app.use(express.json({
    limit: '2mb',
    verify: (req, _res, buf) => {
        const url = req.originalUrl || req.url || '';
        if (url.startsWith('/api/payments/webhook') || url.startsWith('/api/webhooks')) {
            req.rawBody = buf;
        }
    },
}));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
app.use(mongoSanitize());

// Images stored in MongoDB (mounted before the rate limiter: one page loads many images)
app.use('/api/media', mediaRoutes);
// Courier & Payment webhooks (signature-verified using raw payload; not IP rate limited)
app.use('/api/webhooks', webhookRoutes);
app.post('/api/payments/webhook', paymentController.handleWebhook);
// Realtime SSE streams (own limiter inside route)
app.use('/api/realtime', realtimeRoutes);

// ─── Rate Limiting ───────────────────────────────────────────────────────────
app.use('/api', apiLimiter);

// ─── Health Check ────────────────────────────────────────────────────────────
app.get('/health', (req, res) => {
    const dbReady = mongoose.connection.readyState === 1;
    res.status(dbReady ? 200 : 503).json({
        success: dbReady,
        message: dbReady ? 'Server is running' : 'Database unavailable',
        db: dbReady ? 'connected' : 'disconnected',
        timestamp: new Date().toISOString(),
    });
});

// ─── API Routes ──────────────────────────────────────────────────────────────
const verifyDeliveryDocAccess = (req, res, next) => {
    const parsed = normalizeStaticPath(req.path);
    if (!parsed.ok || parsed.hasDotDot || /\/{2,}/.test(req.path)) {
        return res.status(403).json({ success: false, message: 'Access denied.' });
    }
    const relativePath = `/uploads/delivery-docs${parsed.normalized}`;
    const token = req.query.docToken;
    if (!isValidDeliveryDocToken(relativePath, token)) {
        return res.status(403).json({ success: false, message: 'Access denied.' });
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
};

app.use(
    '/uploads/delivery-docs',
    verifyDeliveryDocAccess,
    express.static(deliveryDocsRoot, {
        fallthrough: false,
        dotfiles: 'deny',
        maxAge: 0,
        setHeaders: (res) => {
            res.setHeader('Cache-Control', 'private, no-store');
        },
    })
);

app.use(
    '/uploads',
    (req, res, next) => {
        const parsed = normalizeStaticPath(req.path);
        if (
            !parsed.ok ||
            parsed.hasDotDot ||
            parsed.lower === '/delivery-docs' ||
            parsed.lower.startsWith('/delivery-docs/') ||
            parsed.lower === '/tmp' ||
            parsed.lower.startsWith('/tmp/')
        ) {
            return res.status(403).json({ success: false, message: 'Access denied.' });
        }
        res.setHeader('X-Content-Type-Options', 'nosniff');
        next();
    },
    express.static(uploadsRoot, {
        dotfiles: 'deny',
        maxAge: '30d',
        immutable: true,
    })
);
app.use('/api', publicRoutes);            // Public: products, categories, brands, coupons, banners
app.use('/api/user', userRoutes);         // Customer: auth, addresses, wishlist, reviews, orders
app.use('/api/admin', adminRoutes);       // Admin: auth, vendors, orders, catalog, analytics
app.use('/api/vendor', vendorRoutes);     // Vendor: auth, products, orders, earnings
app.use('/api/delivery', deliveryRoutes); // Delivery: auth, orders

// ─── Error Handling ──────────────────────────────────────────────────────────
app.use(notFound);
app.use(errorHandler);

export default app;
