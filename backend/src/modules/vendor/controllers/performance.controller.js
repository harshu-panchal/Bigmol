import mongoose from 'mongoose';
import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import Order from '../../../models/Order.model.js';
import Product from '../../../models/Product.model.js';
import Commission from '../../../models/Commission.model.js';
import Review from '../../../models/Review.model.js';
import ReturnRequest from '../../../models/ReturnRequest.model.js';
import Vendor from '../../../models/Vendor.model.js';

// Seller performance for a period, compared with the period before it.
//   Sales      = value of the seller's items in orders that went ahead (not cancelled, not unpaid online)
//   Earnings   = what the seller keeps after marketplace commission (from commission records)
//   Delivery   = share of those orders already delivered
//   Cancelled  = share of placed orders that were cancelled (unpaid online orders are not counted at all)

const ONLINE_METHODS = ['card', 'emi', 'upi', 'wallet', 'bank', 'online'];
const DAY = 24 * 60 * 60 * 1000;
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const pct = (a, b) => (b > 0 ? r2((a / b) * 100) : 0);

const RANGES = {
    '7d': { days: 7, label: 'Last 7 days' },
    '30d': { days: 30, label: 'Last 30 days' },
    '90d': { days: 90, label: 'Last 90 days' },
    month: { label: 'This month' },
    all: { label: 'All time' },
};

const periodFor = (key, now = new Date()) => {
    if (key === 'all') return { from: new Date(0), to: now, prevFrom: null, prevTo: null };
    if (key === 'month') {
        const from = new Date(now.getFullYear(), now.getMonth(), 1);
        const prevFrom = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        // Same number of days into last month, for a fair comparison.
        const prevTo = new Date(prevFrom.getTime() + (now - from));
        return { from, to: now, prevFrom, prevTo };
    }
    const days = RANGES[key]?.days || 30;
    const from = new Date(now.getTime() - days * DAY);
    return { from, to: now, prevFrom: new Date(from.getTime() - days * DAY), prevTo: from };
};

const unpaidOnline = (o) => ONLINE_METHODS.includes(String(o.paymentMethod || '')) && ['pending', 'failed'].includes(String(o.paymentStatus || 'pending'));
const customerKey = (o) => (o.userId ? `u:${o.userId}` : `g:${String(o.guestInfo?.email || o.shippingAddress?.email || o.guestInfo?.phone || o.shippingAddress?.phone || o._id).toLowerCase()}`);

/** Everything for one period from this seller's orders. */
const summarise = (orders, vendorId, firstOrderByCustomer) => {
    let placed = 0;
    let cancelled = 0;
    let valid = 0;
    let delivered = 0;
    let sales = 0;
    let units = 0;
    const shipHours = [];
    const customers = new Set();
    const newCustomerKeys = new Set(); // customers whose first-ever order with this seller is in this period
    const products = new Map();
    // Where this period's orders stand now (seller's part of each order).
    const statusCounts = { pending: 0, processing: 0, shipped: 0, delivered: 0, cancelled: 0, returned: 0 };

    for (const o of orders) {
        if (unpaidOnline(o)) continue; // never became a real order
        const g = (o.vendorItems || []).find((v) => String(v.vendorId) === vendorId);
        if (!g) continue;
        placed += 1;
        const st = o.status === 'returned' ? 'returned'
            : (o.status === 'cancelled' || g.status === 'cancelled') ? 'cancelled'
                : (g.status || o.status || 'pending');
        if (statusCounts[st] !== undefined) statusCounts[st] += 1;
        if (['cancelled', 'returned'].includes(o.status) || g.status === 'cancelled') {
            if (o.status !== 'returned') cancelled += 1;
            continue;
        }
        valid += 1;
        if (g.status === 'delivered' || o.status === 'delivered') delivered += 1;
        sales += Number(g.subtotal || 0);
        const key = customerKey(o);
        customers.add(key);
        if (String(firstOrderByCustomer.get(key)) === String(o._id)) newCustomerKeys.add(key);
        for (const it of g.items || []) {
            const q = Number(it.quantity || 1);
            units += q;
            const p = products.get(String(it.productId)) || { productId: String(it.productId), name: it.name, image: it.image, units: 0, sales: 0 };
            p.units += q;
            p.sales += q * Number(it.price || 0);
            products.set(String(it.productId), p);
        }
        const shipped = (o.statusHistory || []).find((h) => h.to === 'shipped' && (!h.vendorId || String(h.vendorId) === vendorId));
        if (shipped?.at) shipHours.push((new Date(shipped.at) - new Date(o.createdAt)) / 36e5);
    }

    return {
        placed,
        orders: valid,
        cancelled,
        delivered,
        sales: r2(sales),
        units,
        avgOrderValue: valid ? r2(sales / valid) : 0,
        customers: customers.size,
        newCustomers: newCustomerKeys.size,
        returningCustomers: customers.size - newCustomerKeys.size,
        cancellationRate: pct(cancelled, placed),
        deliveryRate: pct(delivered, valid),
        avgHoursToShip: shipHours.length ? r2(shipHours.reduce((a, b) => a + b, 0) / shipHours.length) : null,
        statusBreakdown: Object.entries(statusCounts).map(([status, count]) => ({ status, count })),
        topProducts: [...products.values()].sort((a, b) => b.sales - a.sales).slice(0, 5).map((p) => ({ ...p, sales: r2(p.sales) })),
    };
};

const earningsFor = async (vendorId, from, to) => {
    const [row] = await Commission.aggregate([
        { $match: { vendorId, status: { $ne: 'cancelled' }, createdAt: { $gte: from, $lt: to } } },
        { $group: { _id: null, earnings: { $sum: '$vendorEarnings' }, commission: { $sum: '$commission' } } },
    ]);
    return { earnings: r2(row?.earnings), commission: r2(row?.commission) };
};

const returnsFor = (vendorId, from, to) =>
    ReturnRequest.countDocuments({ vendorId, createdAt: { $gte: from, $lt: to }, status: { $ne: 'rejected' } });

const ratingFor = async (productIds, from, to) => {
    const [row] = await Review.aggregate([
        { $match: { productId: { $in: productIds }, isApproved: true, isHidden: { $ne: true }, createdAt: { $gte: from, $lt: to } } },
        { $group: { _id: null, avg: { $avg: '$rating' }, count: { $sum: 1 } } },
    ]);
    return { avg: row ? r2(row.avg) : null, count: row?.count || 0 };
};

/** Sales and orders per day (or per month for long ranges), zero-filled. */
const series = (orders, vendorId, from, to, monthly) => {
    const keyOf = (d) => (monthly ? d.toISOString().slice(0, 7) : d.toISOString().slice(0, 10));
    const buckets = new Map();
    const start = new Date(from);
    if (monthly) start.setUTCDate(1);
    for (let d = new Date(start); d <= to; monthly ? d.setUTCMonth(d.getUTCMonth() + 1) : d.setUTCDate(d.getUTCDate() + 1)) {
        buckets.set(keyOf(d), { date: keyOf(d), sales: 0, orders: 0 });
    }
    for (const o of orders) {
        if (unpaidOnline(o) || ['cancelled', 'returned'].includes(o.status)) continue;
        const g = (o.vendorItems || []).find((v) => String(v.vendorId) === vendorId);
        if (!g || g.status === 'cancelled') continue;
        const b = buckets.get(keyOf(new Date(o.createdAt)));
        if (!b) continue;
        b.sales = r2(b.sales + Number(g.subtotal || 0));
        b.orders += 1;
    }
    return [...buckets.values()];
};

// GET /api/vendor/performance/metrics?range=7d|30d|90d|month|all
export const getPerformanceMetrics = asyncHandler(async (req, res) => {
    const vendorId = String(req.user.id);
    const vid = new mongoose.Types.ObjectId(vendorId);
    const range = RANGES[req.query.range] ? req.query.range : '30d';
    const { from, to, prevFrom, prevTo } = periodFor(range);
    const earliest = prevFrom || from;

    const fields = 'userId guestInfo.email guestInfo.phone shippingAddress.email shippingAddress.phone status paymentMethod paymentStatus createdAt statusHistory vendorItems.vendorId vendorItems.status vendorItems.subtotal vendorItems.items';
    const [orders, firstOrders, productIds, vendor, totalProducts, liveProducts, payout] = await Promise.all([
        Order.find({ 'vendorItems.vendorId': vid, isDeleted: { $ne: true }, createdAt: { $gte: earliest, $lt: to } }).select(fields).lean(),
        // Each customer's first real order with this seller (for new vs returning).
        Order.aggregate([
            {
                $match: {
                    'vendorItems.vendorId': vid,
                    isDeleted: { $ne: true },
                    status: { $nin: ['cancelled', 'returned'] },
                    $nor: [{ paymentMethod: { $in: ONLINE_METHODS }, paymentStatus: { $in: ['pending', 'failed'] } }],
                },
            },
            { $sort: { createdAt: 1 } },
            { $project: { userId: 1, guestInfo: 1, shippingAddress: 1 } },
        ]),
        Product.find({ vendorId: vid }).distinct('_id'),
        Vendor.findById(vid).select('rating reviewCount').lean(),
        Product.countDocuments({ vendorId: vid }),
        Product.countDocuments({ vendorId: vid, isActive: { $ne: false }, isVisible: { $ne: false }, stock: { $ne: 'out_of_stock' } }),
        Commission.aggregate([
            { $match: { vendorId: vid, status: { $ne: 'cancelled' } } },
            { $group: { _id: '$status', amount: { $sum: '$vendorEarnings' } } },
        ]),
    ]);

    const firstOrderByCustomer = new Map();
    for (const o of firstOrders) {
        const k = customerKey(o);
        if (!firstOrderByCustomer.has(k)) firstOrderByCustomer.set(k, o._id);
    }

    const inRange = (a, b) => orders.filter((o) => o.createdAt >= a && o.createdAt < b);
    const current = summarise(inRange(from, to), vendorId, firstOrderByCustomer);
    const [money, returns, rating] = await Promise.all([earningsFor(vid, from, to), returnsFor(vid, from, to), ratingFor(productIds, from, to)]);
    Object.assign(current, money, {
        returns,
        returnRate: pct(returns, current.delivered || current.orders),
        rating: rating.avg,
        reviews: rating.count,
    });

    let previous = null;
    if (prevFrom) {
        previous = summarise(inRange(prevFrom, prevTo), vendorId, firstOrderByCustomer);
        const [pm, pr] = await Promise.all([earningsFor(vid, prevFrom, prevTo), returnsFor(vid, prevFrom, prevTo)]);
        Object.assign(previous, pm, { returns: pr, returnRate: pct(pr, previous.delivered || previous.orders) });
    }

    const byStatus = Object.fromEntries(payout.map((p) => [p._id, r2(p.amount)]));
    const monthly = range === 'all' || (to - from) / DAY > 120;

    res.status(200).json(new ApiResponse(200, {
        range,
        rangeLabel: RANGES[range].label,
        from,
        to,
        current,
        previous,
        series: series(inRange(from, to), vendorId, range === 'all' && orders.length ? new Date(Math.min(...orders.map((o) => +o.createdAt))) : from, to, monthly),
        seriesUnit: monthly ? 'month' : 'day',
        catalogue: { totalProducts, liveProducts },
        rating: { overall: vendor?.rating || 0, reviewCount: vendor?.reviewCount || 0 },
        // All-time money owed vs paid to the seller (cancelled commissions excluded).
        payouts: { pending: byStatus.pending || 0, paid: byStatus.paid || 0, total: r2((byStatus.pending || 0) + (byStatus.paid || 0)) },
    }, 'Performance metrics fetched.'));
});
