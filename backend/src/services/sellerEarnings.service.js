/**
 * Seller money: where every commission stands and what can be paid out.
 *
 *   on hold  → order not delivered yet, unpaid online, open return, or still inside the return window
 *   ready    → delivered, return window passed, no open return (adjustments are always ready)
 *   paid     → included in a settlement
 *
 * A payout = sum of ready earnings − GST on commission − TCS − TDS (rates from Admin → Settings → Payouts).
 */
import Commission from '../models/Commission.model.js';
import '../models/Order.model.js'; // registers Order for populate()
import ReturnRequest from '../models/ReturnRequest.model.js';
import { getSettings } from './settings.service.js';

const DAY = 24 * 60 * 60 * 1000;
const ONLINE_METHODS = ['card', 'emi', 'upi', 'wallet', 'bank', 'online'];
const OPEN_RETURN = ['pending', 'approved', 'pickup_assigned', 'picked_up', 'processing'];
export const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

const groupOf = (order, vendorId) => (order?.vendorItems || []).find((g) => String(g.vendorId) === String(vendorId));

/** Delivered time for this seller's part of the order. */
const deliveredAtFor = (order, group) => {
    if (group?.deliveredAt) return new Date(group.deliveredAt);
    const h = (order?.statusHistory || []).find((x) => x.to === 'delivered' && (!x.vendorId || String(x.vendorId) === String(group?.vendorId)));
    if (h?.at) return new Date(h.at);
    return order?.deliveredAt ? new Date(order.deliveredAt) : null;
};

const ORDER_POPULATE_SELECT = 'orderId status paymentMethod paymentStatus deliveredAt statusHistory vendorItems.vendorId vendorItems.status vendorItems.deliveredAt isDeleted';

const classifyVendorCommissions = (vendorId, commissions, openReturns, windowDays, now = new Date()) =>
    commissions.map((c) => {
        const order = c.orderId && typeof c.orderId === 'object' ? c.orderId : null;
        const base = {
            id: String(c._id),
            type: c.type || 'sale',
            orderRef: order?._id ? String(order._id) : null,
            orderId: order?.orderId || null,
            date: c.createdAt,
            grossSales: r2(c.subtotal),
            commissionRate: c.commissionRate,
            commission: r2(c.commission),
            earnings: r2(c.vendorEarnings),
            returnedValue: r2(c.returnedValue),
            note: c.note || '',
            settlementId: c.settlementId ? String(c.settlementId) : null,
            paidAt: c.paidAt || null,
        };
        if (c.status === 'cancelled') return { ...base, stage: 'cancelled', reason: 'Order cancelled or returned' };
        if (c.status === 'paid') return { ...base, stage: 'paid' };
        if (base.type === 'adjustment') return { ...base, stage: 'ready', reason: 'Deducted from your next payout' };

        const group = groupOf(order, vendorId);
        if (!order || order.isDeleted === true) return { ...base, stage: 'cancelled', reason: 'Order deleted' };
        const payStatus = String(order.paymentStatus || '');
        if (ONLINE_METHODS.includes(String(order.paymentMethod || '')) && ['pending', 'failed'].includes(payStatus)) {
            return { ...base, stage: 'on_hold', reason: 'Waiting for the customer\'s payment' };
        }
        if (ONLINE_METHODS.includes(String(order.paymentMethod || '')) && payStatus === 'partially_paid') {
            return { ...base, stage: 'on_hold', reason: 'Awaiting full EMI settlement' };
        }
        const delivered = group?.status === 'delivered' || order.status === 'delivered';
        if (!delivered) return { ...base, stage: 'on_hold', reason: 'Not delivered yet' };
        if (openReturns.has(String(order._id))) return { ...base, stage: 'on_hold', reason: 'Return in progress' };
        const deliveredAt = deliveredAtFor(order, group);
        if (!deliveredAt) return { ...base, stage: 'on_hold', reason: 'Awaiting delivery timestamp' };
        const releaseAt = new Date(deliveredAt.getTime() + windowDays * DAY);
        if (releaseAt > now) return { ...base, stage: 'on_hold', reason: 'Return window open', releaseAt };
        return { ...base, stage: 'ready', releaseAt };
    });

/**
 * Classify commissions. `commissions` must have `orderId` populated with
 * orderId status paymentMethod paymentStatus deliveredAt statusHistory vendorItems.
 */
export const classifyCommissions = async (vendorId, commissions, now = new Date()) => {
    const windowDays = Number((await getSettings()).orders.returnWindowDays ?? 7);
    const orderIds = commissions.map((c) => c.orderId?._id).filter(Boolean);
    const openReturns = new Set(
        orderIds.length
            ? (await ReturnRequest.find({ vendorId, orderId: { $in: orderIds }, status: { $in: OPEN_RETURN } }).select('orderId').lean())
                .map((r) => String(r.orderId))
            : [],
    );
    return classifyVendorCommissions(vendorId, commissions, openReturns, windowDays, now);
};

/** All of a seller's commissions, classified (newest first). */
export const loadSellerLines = async (vendorId, { from, to } = {}) => {
    const filter = { vendorId };
    if (from || to) filter.createdAt = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
    const docs = await Commission.find(filter)
        .populate('orderId', ORDER_POPULATE_SELECT)
        .sort({ createdAt: -1 })
        .lean();
    return classifyCommissions(vendorId, docs);
};

/** Batch-load and classify commissions for many sellers in constant DB roundtrips. */
export const loadAllSellerLines = async (vendorIds = []) => {
    const byVendor = new Map();
    if (!vendorIds.length) return byVendor;
    const [settings, docs, returns] = await Promise.all([
        getSettings(),
        Commission.find({ vendorId: { $in: vendorIds } })
            .populate('orderId', ORDER_POPULATE_SELECT)
            .sort({ createdAt: -1 })
            .lean(),
        ReturnRequest.find({ vendorId: { $in: vendorIds }, status: { $in: OPEN_RETURN } })
            .select('vendorId orderId')
            .lean(),
    ]);

    const windowDays = Number(settings.orders.returnWindowDays ?? 7);
    const returnsByVendor = new Map();
    for (const r of returns) {
        const vid = String(r.vendorId);
        if (!returnsByVendor.has(vid)) returnsByVendor.set(vid, new Set());
        if (r.orderId) returnsByVendor.get(vid).add(String(r.orderId));
    }

    const docsByVendor = new Map();
    for (const d of docs) {
        const vid = String(d.vendorId);
        if (!docsByVendor.has(vid)) docsByVendor.set(vid, []);
        docsByVendor.get(vid).push(d);
    }

    const now = new Date();
    for (const rawId of vendorIds) {
        const vid = String(rawId);
        const list = docsByVendor.get(vid) || [];
        const openReturns = returnsByVendor.get(vid) || new Set();
        byVendor.set(vid, classifyVendorCommissions(vid, list, openReturns, windowDays, now));
    }
    return byVendor;
};

export const summariseLines = (lines) => {
    const sum = (stage, key = 'earnings') => r2(lines.filter((l) => l.stage === stage).reduce((s, l) => s + l[key], 0));
    const hold = lines.filter((l) => l.stage === 'on_hold');
    const holdBy = (reason) => r2(hold.filter((l) => l.reason === reason).reduce((s, l) => s + l.earnings, 0));
    const nextRelease = hold.map((l) => l.releaseAt).filter(Boolean).sort((a, b) => a - b)[0] || null;
    const live = lines.filter((l) => l.stage !== 'cancelled');
    return {
        ready: sum('ready'),
        onHold: sum('on_hold'),
        onHoldBreakdown: {
            notDelivered: r2(holdBy('Not delivered yet') + holdBy('Waiting for the customer\'s payment') + holdBy('Awaiting full EMI settlement')),
            returnWindow: holdBy('Return window open'),
            returnInProgress: holdBy('Return in progress'),
        },
        nextReleaseAt: nextRelease,
        paid: sum('paid'),
        lifetimeEarnings: r2(live.reduce((s, l) => s + l.earnings, 0)),
        lifetimeSales: r2(live.reduce((s, l) => s + l.grossSales, 0)),
        lifetimeCommission: r2(live.reduce((s, l) => s + l.commission, 0)),
        orders: live.filter((l) => l.type === 'sale').length,
    };
};

export const computePayoutPreview = (readyLines, payoutSettings = {}) => {
    const rates = {
        gstOnCommissionRate: Number(payoutSettings.gstOnCommissionRate || 0),
        tcsRate: Number(payoutSettings.tcsRate || 0),
        tdsRate: Number(payoutSettings.tdsRate || 0),
    };
    const grossSales = r2(readyLines.reduce((s, l) => s + l.grossSales, 0));
    const commission = r2(readyLines.reduce((s, l) => s + l.commission, 0));
    const earnings = r2(readyLines.reduce((s, l) => s + l.earnings, 0));
    const gstOnCommission = r2(Math.max(0, commission) * rates.gstOnCommissionRate / 100);
    const tcs = r2(Math.max(0, grossSales) * rates.tcsRate / 100);
    const tds = r2(Math.max(0, grossSales) * rates.tdsRate / 100);
    return {
        lines: readyLines.length,
        orderCount: readyLines.filter((l) => l.type === 'sale').length,
        grossSales,
        commission,
        earnings,
        gstOnCommission,
        tcs,
        tds,
        amount: r2(earnings - gstOnCommission - tcs - tds),
        rates,
        minimumPayout: Number(payoutSettings.minimumPayout || 0),
    };
};

/** What a payout of these ready lines would be, after deductions. */
export const payoutPreview = async (readyLines) => {
    const p = (await getSettings()).payouts;
    return computePayoutPreview(readyLines, p);
};
