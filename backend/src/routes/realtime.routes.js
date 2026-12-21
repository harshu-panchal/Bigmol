import { Router } from 'express';
import { verifyAccessToken } from '../config/jwt.js';
import Admin from '../models/Admin.model.js';
import Vendor from '../models/Vendor.model.js';
import DeliveryBoy from '../models/DeliveryBoy.model.js';
import User from '../models/User.model.js';
import Order from '../models/Order.model.js';
import { addRealtimeClient } from '../services/realtime.service.js';
import { realtimeLimiter } from '../middlewares/rateLimiter.js';
import { isTokenIssuedBeforePasswordChange } from '../middlewares/authorize.js';
import asyncHandler from '../utils/asyncHandler.js';

const router = Router();

const resolveAuthorizedChannels = async (token) => {
    let decoded;
    try {
        decoded = verifyAccessToken(token);
    } catch {
        return null;
    }

    const id = String(decoded?.id || '').trim();
    const role = String(decoded?.role || '').toLowerCase();
    if (!id || !role) return null;

    if (role === 'admin' || role === 'superadmin') {
        const admin = await Admin.findById(id).select('_id isActive passwordChangedAt').lean();
        if (!admin || admin.isActive === false || isTokenIssuedBeforePasswordChange(admin, decoded)) return null;
        return ['admin'];
    }
    if (role === 'vendor') {
        const vendor = await Vendor.findById(id).select('_id status passwordChangedAt').lean();
        if (!vendor || vendor.status !== 'approved' || isTokenIssuedBeforePasswordChange(vendor, decoded)) return null;
        return [`vendor:${id}`];
    }
    if (role === 'delivery') {
        const boy = await DeliveryBoy.findById(id).select('_id isActive applicationStatus passwordChangedAt').lean();
        if (!boy || !boy.isActive || boy.applicationStatus !== 'approved' || isTokenIssuedBeforePasswordChange(boy, decoded)) return null;
        return [`delivery:${id}`];
    }
    if (role === 'user' || role === 'customer') {
        const user = await User.findById(id).select('_id isActive passwordChangedAt').lean();
        if (!user || user.isActive === false || isTokenIssuedBeforePasswordChange(user, decoded)) return null;
        return [`user:${id}`];
    }
    return null;
};

// GET /api/realtime/stream — authenticated SSE stream scoped strictly to caller's role/account
router.get('/stream', realtimeLimiter, asyncHandler(async (req, res) => {
    const authHeader = String(req.headers.authorization || '');
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
        return res.status(401).json({ success: false, message: 'Authentication required.' });
    }

    const channels = await resolveAuthorizedChannels(token);
    if (!channels?.length) {
        return res.status(401).json({ success: false, message: 'Invalid or expired token.' });
    }

    addRealtimeClient({ channels, req, res });
}));

// GET /api/realtime/track/:orderId — sanitized status-only SSE stream for public tracking page
router.get('/track/:orderId', realtimeLimiter, asyncHandler(async (req, res) => {
    const rawOrderId = String(req.params.orderId || '').trim();
    if (!/^[A-Za-z0-9_-]{4,64}$/.test(rawOrderId)) {
        return res.status(400).json({ success: false, message: 'Invalid order ID.' });
    }

    const order = await Order.findOne({ orderId: rawOrderId, isDeleted: { $ne: true } })
        .select('orderId')
        .lean();
    if (!order) {
        return res.status(404).json({ success: false, message: 'Order not found.' });
    }

    addRealtimeClient({ channels: [`track:${order.orderId}`], req, res });
}));

export default router;
