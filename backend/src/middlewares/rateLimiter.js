import rateLimit from 'express-rate-limit';

// General API rate limiter - 300 requests per 15 minutes per IP
export const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: process.env.NODE_ENV === 'production' ? 300 : 5000,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: 'Too many requests from this IP, please try again after 15 minutes.' },
    skip: (req) => req.method === 'OPTIONS' || req.originalUrl?.startsWith('/api/realtime'),
});

// SSE realtime connection limiter
export const realtimeLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: process.env.NODE_ENV === 'production' ? 60 : 600,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: 'Too many realtime connections, please wait a moment.' },
    skip: (req) => req.method === 'OPTIONS',
});

// Strict limiter for auth endpoints - 10 attempts per 15 minutes
export const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: process.env.NODE_ENV === 'production' ? 10 : 100,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: 'Too many login attempts, please try again in 15 minutes.' },
});

// OTP resend limiter - 3 requests per minute
export const otpLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 3,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: 'Too many OTP requests, please wait a minute.' },
});

// Payment & Checkout limiter - very strict to prevent duplicate processing
export const paymentLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 minute
    max: 5,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: 'Please wait before trying another payment request.' },
});


// Order placement - per signed-in customer, so one account can't lock up stock with unpaid orders.
export const orderLimiter = rateLimit({
    windowMs: 10 * 60 * 1000,
    max: process.env.NODE_ENV === 'production' ? 10 : 200,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => `order:${String(req.user?.id || 'anon')}`,
    message: { success: false, message: 'Too many orders in a short time. Please wait a few minutes and try again.' },
});
