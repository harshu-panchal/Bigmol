import mongoose from 'mongoose';
import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Order from '../../../models/Order.model.js';

// A seller's customers = people with a real (not cancelled, not unpaid-online) order from this seller.
// Sellers see names, city and masked contact details; full phone / address stay on each order for delivery.

const ONLINE_METHODS = ['card', 'emi', 'upi', 'wallet', 'bank', 'online'];
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

const maskEmail = (email) => {
    const [user, domain] = String(email || '').split('@');
    if (!user || !domain) return '';
    return `${user.slice(0, 2)}${'•'.repeat(Math.max(2, Math.min(6, user.length - 2)))}@${domain}`;
};
const maskPhone = (phone) => {
    const d = String(phone || '').replace(/\D/g, '').slice(-10);
    return d.length >= 6 ? `${d.slice(0, 2)}••••••${d.slice(-2)}` : '';
};

/** Orders that count as real sales for this seller. */
const salesMatch = (vendorId) => ({
    'vendorItems.vendorId': vendorId,
    isDeleted: { $ne: true },
    status: { $nin: ['cancelled', 'returned'] },
    $nor: [{ paymentMethod: { $in: ONLINE_METHODS }, paymentStatus: { $in: ['pending', 'failed'] } }],
});

// Registered shoppers group by account; guests by email (else phone).
const customerKey = {
    $cond: [
        { $ifNull: ['$userId', false] },
        { $toString: '$userId' },
        {
            $concat: [
                'guest:',
                { $toLower: { $ifNull: ['$guestInfo.email', { $ifNull: ['$shippingAddress.email', ''] }] } },
                '|',
                { $ifNull: ['$guestInfo.phone', { $ifNull: ['$shippingAddress.phone', ''] }] },
            ],
        },
    ],
};

// This seller's share of the order: their items + their delivery + COD fee + GST − discount.
const sellerAmount = {
    $max: [0, {
        $subtract: [
            { $add: [
                { $ifNull: ['$vendorItems.subtotal', 0] },
                { $ifNull: ['$vendorItems.shipping', 0] },
                { $ifNull: ['$vendorItems.codCharge', 0] },
                { $ifNull: ['$vendorItems.tax', 0] },
            ] },
            { $ifNull: ['$vendorItems.discount', 0] },
        ],
    }],
};

const SORTS = {
    recent: { lastOrderDate: -1 },
    spent: { totalSpent: -1, lastOrderDate: -1 },
    orders: { orders: -1, lastOrderDate: -1 },
    name: { name: 1 },
};

// GET /api/vendor/customers?search=&sort=recent|spent|orders|name&page=&limit=
export const getVendorCustomers = asyncHandler(async (req, res) => {
    const vendorId = new mongoose.Types.ObjectId(String(req.user.id));
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 2000);
    const sort = SORTS[req.query.sort] || SORTS.recent;
    const search = String(req.query.search || '').trim().slice(0, 100);
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    const [result] = await Order.aggregate([
        { $match: salesMatch(vendorId) },
        { $unwind: '$vendorItems' },
        { $match: { 'vendorItems.vendorId': vendorId, 'vendorItems.status': { $ne: 'cancelled' } } },
        { $sort: { createdAt: -1 } },
        {
            $group: {
                _id: customerKey,
                userId: { $first: '$userId' },
                anyOrderId: { $first: '$_id' },
                name: { $first: { $ifNull: ['$shippingAddress.name', { $ifNull: ['$guestInfo.name', 'Customer'] }] } },
                email: { $first: { $ifNull: ['$shippingAddress.email', '$guestInfo.email'] } },
                phone: { $first: { $ifNull: ['$shippingAddress.phone', '$guestInfo.phone'] } },
                city: { $first: '$shippingAddress.city' },
                state: { $first: '$shippingAddress.state' },
                orders: { $sum: 1 },
                totalSpent: { $sum: sellerAmount },
                lastOrderDate: { $first: '$createdAt' },
                firstOrderDate: { $last: '$createdAt' },
            },
        },
        ...(escaped ? [{
            $match: {
                $or: [
                    { name: { $regex: escaped, $options: 'i' } },
                    { city: { $regex: escaped, $options: 'i' } },
                    { email: { $regex: escaped, $options: 'i' } },
                    { phone: { $regex: escaped.replace(/\D/g, '') || escaped } },
                ],
            },
        }] : []),
        {
            $facet: {
                rows: [{ $sort: sort }, { $skip: (page - 1) * limit }, { $limit: limit }],
                summary: [{ $group: { _id: null, customers: { $sum: 1 }, orders: { $sum: '$orders' }, revenue: { $sum: '$totalSpent' }, repeat: { $sum: { $cond: [{ $gt: ['$orders', 1] }, 1, 0] } } } }],
            },
        },
    ]);

    const s = result?.summary?.[0] || { customers: 0, orders: 0, revenue: 0, repeat: 0 };
    const customers = (result?.rows || []).map((c) => ({
        // Registered: account id. Guest: one of their order ids (never their email/phone in a URL).
        id: c.userId ? String(c.userId) : `g-${c.anyOrderId}`,
        isGuest: !c.userId,
        name: c.name || 'Customer',
        email: maskEmail(c.email),
        phone: maskPhone(c.phone),
        city: [c.city, c.state].filter(Boolean).join(', '),
        orders: c.orders,
        totalSpent: r2(c.totalSpent),
        lastOrderDate: c.lastOrderDate,
        firstOrderDate: c.firstOrderDate,
    }));

    res.status(200).json(new ApiResponse(200, {
        customers,
        summary: {
            totalCustomers: s.customers,
            totalOrders: s.orders,
            totalRevenue: r2(s.revenue),
            averageOrderValue: s.orders ? r2(s.revenue / s.orders) : 0,
            averagePerCustomer: s.customers ? r2(s.revenue / s.customers) : 0,
            repeatCustomers: s.repeat,
        },
        pagination: { total: s.customers, page, limit, pages: Math.max(Math.ceil(s.customers / limit), 1) },
    }, 'Customers fetched.'));
});

/** Mongo filter for all of one customer's orders with this seller (any status). */
const customerFilter = async (vendorId, id) => {
    if (/^[a-f0-9]{24}$/i.test(id)) {
        return { 'vendorItems.vendorId': vendorId, userId: new mongoose.Types.ObjectId(id) };
    }
    const m = /^g-([a-f0-9]{24})$/i.exec(id);
    if (!m) throw new ApiError(404, 'Customer not found.');
    const seed = await Order.findOne({ _id: m[1], 'vendorItems.vendorId': vendorId, userId: null })
        .select('guestInfo shippingAddress').lean();
    if (!seed) throw new ApiError(404, 'Customer not found.');
    const email = String(seed.guestInfo?.email || seed.shippingAddress?.email || '').trim().toLowerCase();
    const phone = String(seed.guestInfo?.phone || seed.shippingAddress?.phone || '').trim();
    const or = [];
    if (email) or.push({ 'guestInfo.email': email }, { 'shippingAddress.email': email });
    if (phone) or.push({ 'guestInfo.phone': phone }, { 'shippingAddress.phone': phone });
    if (!or.length) return { _id: seed._id, 'vendorItems.vendorId': vendorId };
    return { 'vendorItems.vendorId': vendorId, userId: null, $or: or };
};

const isAwaitingPayment = (o) =>
    ONLINE_METHODS.includes(String(o.paymentMethod || '')) && ['pending', 'failed'].includes(String(o.paymentStatus || 'pending'));

// GET /api/vendor/customers/:id?page=&limit=
export const getVendorCustomerById = asyncHandler(async (req, res) => {
    const vendorId = new mongoose.Types.ObjectId(String(req.user.id));
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 100);
    const filter = await customerFilter(vendorId, String(req.params.id));

    const orders = await Order.find({ ...filter, isDeleted: { $ne: true } })
        .sort({ createdAt: -1 })
        .select('orderId userId guestInfo shippingAddress vendorItems status paymentMethod paymentStatus createdAt')
        .lean();
    if (!orders.length) throw new ApiError(404, 'Customer not found.');

    // Only this seller's part of each order — never other sellers' items or prices.
    const history = orders.map((o) => {
        const g = (o.vendorItems || []).find((v) => String(v.vendorId) === String(vendorId)) || {};
        const amount = Math.max(0, (g.subtotal || 0) + (g.shipping || 0) + (g.codCharge || 0) + (g.tax || 0) - (g.discount || 0));
        const cancelled = o.status === 'cancelled' || o.status === 'returned' || g.status === 'cancelled';
        return {
            orderId: o.orderId,
            date: o.createdAt,
            status: isAwaitingPayment(o) && !cancelled ? 'awaiting_payment' : (o.status === 'returned' ? 'returned' : (g.status || o.status)),
            items: (g.items || []).map((i) => ({ name: i.name, quantity: i.quantity })),
            itemCount: (g.items || []).reduce((n, i) => n + (Number(i.quantity) || 1), 0),
            amount: r2(amount),
            paymentMethod: o.paymentMethod,
            counted: !cancelled && !isAwaitingPayment(o),
        };
    });
    const counted = history.filter((h) => h.counted);
    const latest = orders[0];

    res.status(200).json(new ApiResponse(200, {
        id: String(req.params.id),
        isGuest: !latest.userId,
        name: latest.shippingAddress?.name || latest.guestInfo?.name || 'Customer',
        email: maskEmail(latest.shippingAddress?.email || latest.guestInfo?.email),
        phone: maskPhone(latest.shippingAddress?.phone || latest.guestInfo?.phone),
        city: [latest.shippingAddress?.city, latest.shippingAddress?.state].filter(Boolean).join(', '),
        orders: counted.length,
        cancelledOrders: history.length - counted.length,
        totalSpent: r2(counted.reduce((s, h) => s + h.amount, 0)),
        averageOrderValue: counted.length ? r2(counted.reduce((s, h) => s + h.amount, 0) / counted.length) : 0,
        lastOrderDate: counted[0]?.date || null,
        firstOrderDate: counted.length ? counted[counted.length - 1].date : null,
        orderHistory: history.slice((page - 1) * limit, page * limit),
        pagination: { total: history.length, page, limit, pages: Math.max(Math.ceil(history.length / limit), 1) },
    }, 'Customer details fetched.'));
});
