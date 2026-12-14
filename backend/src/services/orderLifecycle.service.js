/**
 * Order lifecycle: the single place that decides who may move an order where,
 * and what happens to stock, commissions, payments and the delivery code when it moves.
 *
 * Controllers call these helpers instead of writing `order.status` themselves.
 *
 * Order status:   pending → processing → shipped → delivered → (returned)
 *                    └──────────┴── cancelled (refund + restock)
 * Seller part:    pending (new) → processing (accepted) → shipped (handed to rider)
 * The order status is derived from the seller parts, so the order only counts as
 * shipped once every seller has handed over.
 */
import mongoose from 'mongoose';
import crypto from 'crypto';
import Order from '../models/Order.model.js';
import Product from '../models/Product.model.js';
import Commission from '../models/Commission.model.js';
import Coupon from '../models/Coupon.model.js';
import ApiError from '../utils/ApiError.js';
import razorpayInstance from '../config/razorpay.js';
import { sendEmail } from './email.service.js';
import { createNotification } from './notification.service.js';
import { shiprocket } from './shiprocket.service.js';
import { getSettings } from './settings.service.js';
import { creditWallet } from './wallet.service.js';
import { resolveOrderItemVariantKey, getActualStockKey } from '../utils/variantStock.js';
import { clearResponseCache } from '../middlewares/responseCache.js';
import { emitOrderRealtime } from './realtime.service.js';

export const ONLINE_METHODS = ['card', 'emi', 'upi', 'wallet', 'bank', 'online'];
export const PAYMENT_WINDOW_MS = 30 * 60 * 1000;
const DELIVERY_CODE_TTL_MS = 72 * 60 * 60 * 1000;
const STALE_REFUND_PROCESSING_MS = 5 * 60 * 1000;
const IS_PRODUCTION = String(process.env.NODE_ENV || '').toLowerCase() === 'production';

export const isRefundActionable = (refund, now = Date.now()) => {
    const status = String(refund?.status || 'pending');
    if (status === 'pending' || status === 'failed') return true;
    if (status === 'processing') {
        if (!refund?.processingStartedAt) return true;
        return now - new Date(refund.processingStartedAt).getTime() > STALE_REFUND_PROCESSING_MS;
    }
    return false;
};

const round2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const toObjectId = (id) => (id && mongoose.isValidObjectId(id) ? id : undefined);

/* ---------------- Payment state ---------------- */

export const isOnlinePayment = (order) => ONLINE_METHODS.includes(String(order?.paymentMethod || ''));
export const isAwaitingPayment = (order) =>
    isOnlinePayment(order) && ['pending', 'failed'].includes(String(order?.paymentStatus || 'pending'));

/** Mongo filter for online orders that were never paid. */
export const AWAITING_PAYMENT_FILTER = {
    paymentMethod: { $in: ONLINE_METHODS },
    paymentStatus: { $in: ['pending', 'failed'] },
};
/** Orders sellers and riders should act on (COD, or online and paid). */
export const PAYMENT_CLEARED_FILTER = { $nor: [AWAITING_PAYMENT_FILTER] };

/* ---------------- Transition rules ---------------- */

// from → to → roles allowed to make that move
const ORDER_TRANSITIONS = {
    pending: { processing: ['admin', 'system'], cancelled: ['admin', 'user', 'system'] },
    processing: { shipped: ['admin', 'delivery'], cancelled: ['admin', 'user'] },
    shipped: { delivered: ['delivery', 'admin'], cancelled: ['admin'], returned: ['admin'] },
    delivered: { returned: ['admin', 'system'] },
};

// Seller-side moves. Sellers never mark delivered: only the rider (with the code) or an admin override can.
const VENDOR_TRANSITIONS = {
    pending: ['processing', 'cancelled'],
    processing: ['shipped', 'cancelled'],
};

// Admin moves that skip the normal flow need a written reason for the audit trail.
const ADMIN_REASON_REQUIRED = ['cancelled', 'delivered', 'returned'];

export const assertOrderTransition = (order, next, role, reason) => {
    const from = String(order.status || 'pending');
    const allowedRoles = ORDER_TRANSITIONS[from]?.[next];
    if (!allowedRoles) throw new ApiError(409, `Cannot move order from ${from} to ${next}.`);
    if (!allowedRoles.includes(role)) {
        throw new ApiError(403, `A ${role} cannot move an order from ${from} to ${next}.`);
    }
    if (['processing', 'shipped'].includes(next) && isAwaitingPayment(order)) {
        throw new ApiError(409, 'This order is still waiting for online payment.');
    }
    if (role === 'admin' && ADMIN_REASON_REQUIRED.includes(next) && !String(reason || '').trim()) {
        throw new ApiError(400, `A reason is required to mark an order ${next}.`);
    }
};

/** Order status from the seller parts: it only advances when every active part has. */
export const deriveOrderStatus = (vendorItems = [], fallback = 'pending') => {
    const statuses = (vendorItems || []).map((vi) => String(vi?.status || 'pending'));
    if (!statuses.length) return fallback;
    const active = statuses.filter((s) => s !== 'cancelled');
    if (!active.length) return 'cancelled';
    if (active.every((s) => s === 'delivered')) return 'delivered';
    if (active.every((s) => ['shipped', 'delivered'].includes(s))) return 'shipped';
    if (active.some((s) => ['processing', 'shipped', 'delivered'].includes(s))) return 'processing';
    return 'pending';
};

/* ---------------- History ---------------- */

export const recordHistory = (order, { scope = 'order', from, to, vendorId, role, actorId, note } = {}) => {
    if (!Array.isArray(order.statusHistory)) order.statusHistory = [];
    order.statusHistory.push({
        scope,
        from,
        to,
        vendorId: toObjectId(vendorId),
        actorRole: role,
        actorId: toObjectId(actorId),
        note: note ? String(note).slice(0, 500) : undefined,
        at: new Date(),
    });
};

/* ---------------- Stock & commission ---------------- */

const stockState = (product) =>
    product.stockQuantity <= 0
        ? 'out_of_stock'
        : product.stockQuantity <= (product.lowStockThreshold ?? 0) ? 'low_stock' : 'in_stock';

/** Put ordered quantities back on the shelf (product total and the variant). */
export const restockItems = async (items = [], session = null) => {
    const productIds = [...new Set((items || []).map((i) => i?.productId).filter(Boolean).map(String))];
    const snapshots = productIds.length
        ? await Product.find({ _id: { $in: productIds } })
            .select('variants.stockMap variants.prices stock')
            .session(session)
            .lean()
        : [];
    const snapshotById = new Map(snapshots.map((p) => [String(p._id), p]));

    for (const item of items) {
        const quantity = Number(item?.quantity || 0);
        if (!item?.productId || quantity <= 0) continue;

        const snapshot = snapshotById.get(String(item.productId));
        if (!snapshot) continue;

        const resolvedKey = resolveOrderItemVariantKey(snapshot, item);
        const variantKey = resolvedKey ? getActualStockKey(snapshot, resolvedKey) : null;
        const inc = { stockQuantity: quantity };
        if (variantKey) inc[`variants.stockMap.${variantKey}`] = quantity;

        const product = await Product.findByIdAndUpdate(
            item.productId,
            { $inc: inc },
            { new: true, session }
        ).select('stock stockQuantity lowStockThreshold').lean();
        if (!product) continue;
        const nextStock = stockState(product);
        if (product.stock !== nextStock) {
            await Product.updateOne({ _id: product._id }, { $set: { stock: nextStock } }, { session });
        }
    }
    clearResponseCache(['products']);
};

const cancelCommissions = (orderId, vendorId, session) =>
    Commission.updateMany(
        // Only unpaid commissions: paid ones are payout history and stay as they are.
        { orderId, ...(vendorId ? { vendorId } : {}), status: 'pending' },
        { $set: { status: 'cancelled' } },
        { session },
    );

/**
 * A return takes only the returned items off the seller's earnings.
 * Unpaid commission: reduced (cancelled if nothing is left).
 * Already paid out: a negative adjustment is added, deducted from the next payout.
 */
const findOrderItemForReturn = (orderItems = [], returnItem, vendorId) => {
    const vid = vendorId ? String(vendorId) : '';
    const pid = String(returnItem?.productId || '');
    const vKey = returnItem?.variantKey ? String(returnItem.variantKey) : '';
    if (vKey) {
        const exact = orderItems.find(
            (o) => String(o.productId) === pid && (!vid || String(o.vendorId) === vid) && String(o.variantKey || '') === vKey
        );
        if (exact) return exact;
    }
    return orderItems.find((o) => String(o.productId) === pid && (!vid || String(o.vendorId) === vid));
};

export const adjustCommissionsForReturn = async (order, request, session = null) => {
    const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
    const byVendor = new Map();
    for (const item of request.items || []) {
        const src = findOrderItemForReturn(order.items || [], item, request.vendorId);
        if (!src) continue;
        const vid = String(src.vendorId || request.vendorId);
        const qty = Math.min(Number(item.quantity || 0), Number(src.quantity || 0));
        byVendor.set(vid, (byVendor.get(vid) || 0) + qty * Number(src.price || 0));
    }
    // Nothing itemised (old requests): treat it as the seller's whole part.
    if (!byVendor.size && request.vendorId) {
        const g = (order.vendorItems || []).find((v) => String(v.vendorId) === String(request.vendorId));
        if (g) byVendor.set(String(request.vendorId), Number(g.subtotal || 0));
    }

    for (const [vendorId, value] of byVendor) {
        if (value <= 0) continue;
        const c = await Commission.findOne({ orderId: order._id, vendorId, type: { $ne: 'adjustment' }, status: { $ne: 'cancelled' } }).session(session);
        if (!c) continue;
        const rate = Number(c.commissionRate || 0);
        if (c.status === 'pending') {
            const remaining = r2(Number(c.subtotal) - value);
            c.returnedValue = r2(Number(c.returnedValue || 0) + value);
            if (remaining <= 0.009) {
                c.status = 'cancelled';
                c.note = 'Fully returned';
            } else {
                c.subtotal = remaining;
                c.commission = r2(remaining * rate / 100);
                c.vendorEarnings = r2(remaining - c.commission);
                c.note = `Returned items worth ₹${r2(value)} removed`;
            }
            await c.save({ session });
        } else if (c.status === 'paid') {
            const commission = r2(value * rate / 100);
            await Commission.create([{
                orderId: order._id,
                vendorId,
                vendorName: c.vendorName,
                type: 'adjustment',
                subtotal: -r2(value),
                commissionRate: rate,
                commission: -commission,
                vendorEarnings: -r2(value - commission),
                note: `Return on ${order.orderId} after payout`,
                status: 'pending',
            }], { session });
        }
    }
};

/* ---------------- Refunds ---------------- */

/** What Razorpay should charge: the order total less any wallet spend (legacy EMI orders: the down payment). */
export const amountDueOnline = (order) => (
    Number(order.downPaymentAmount) > 0
        ? round2(order.downPaymentAmount)
        : round2(Math.max(0, Number(order.total || 0) - Number(order.walletUsed || 0)))
);

/** Money actually collected through Razorpay for this order. */
const gatewayCaptured = (order) => {
    if (!['paid', 'partially_paid', 'partially_refunded', 'refunded'].includes(order.paymentStatus)) return 0;
    if (!isOnlinePayment(order) || order.paymentMethod === 'wallet') return 0;
    return amountDueOnline(order);
};

/** Cash a rider has collected so far on a COD order (only delivered parts are paid). */
const codCashCollected = (order) => {
    if (!isCodOrder(order)) return 0;
    const groups = order.vendorItems || [];
    if (!groups.length) return ['delivered', 'returned'].includes(order.status) ? round2(order.total) : 0;
    const amounts = computeVendorCodAmounts(order);
    return round2(groups.filter((g) => g.status === 'delivered').reduce((s, g) => s + Number(amounts.get(String(g.vendorId)) || 0), 0));
};

/** Paid before delivery (online + wallet): this is spread across every seller's part. */
const prepaidAmount = (order) => round2(gatewayCaptured(order) + Number(order.walletUsed || 0));

/** Everything the customer has paid so far, however they paid it. */
const paidAmount = (order) => round2(prepaidAmount(order) + codCashCollected(order));

const refundMethod = (r) => r.method || 'gateway';
const refundedSoFar = (order, method) => round2(
    (order.refunds || []).filter((r) => !method || refundMethod(r) === method).reduce((sum, r) => sum + Number(r.amount || 0), 0),
);

/** True when GST was added on top of prices (total exceeds subtotal − discount + fees). */
const taxAddedOnTop = (order) => {
    const withoutTax =
        Number(order.subtotal || 0) -
        Number(order.discount || 0) +
        Number(order.shipping || 0) +
        Number(order.codCharge || 0);
    return Number(order.total || 0) - withoutTax > 0.05;
};

/**
 * What one seller's part adds to the order total: their items less their share of the
 * discount, plus their own shipping, COD fee and (when added on top) their own GST.
 * GST is per line, so each seller's tax is taken as-is rather than split by subtotal.
 */
export const vendorGroupValue = (order, group) => {
    const orderSub = Number(order.subtotal || 0);
    const sub = Number(group.subtotal || 0);
    const ratio = orderSub > 0 ? sub / orderSub : 0;
    const discountShare = Number(order.discount || 0) * ratio;
    let taxShare = 0;
    if (taxAddedOnTop(order)) {
        taxShare = group.tax != null ? Number(group.tax || 0) : Number(order.tax || 0) * ratio;
    }
    return Math.max(0, sub - discountShare + Number(group.shipping || 0) + Number(group.codCharge || 0) + taxShare);
};

/** What one seller's part is worth out of what the customer paid up front (cash on delivery isn't paid yet). */
const vendorGroupShare = (order, group) => {
    const whole = Number(order.total || 0);
    return round2(whole > 0 ? (vendorGroupValue(order, group) * prepaidAmount(order)) / whole : 0);
};

/**
 * Adds refund entries (capped at what is still refundable). Caller saves. In order:
 *  1. online money goes back to the card/UPI (automatic);
 *  2. money spent from the wallet goes back to the wallet (automatic);
 *  3. COD cash becomes wallet credit that an admin approves, or pays by hand instead
 *     (guest orders have no wallet, so it is a manual refund).
 * Returns the entries added.
 */
export const queueRefund = (order, { amount, reason, vendorId, role, returnRequestId } = {}) => {
    const remaining = round2(paidAmount(order) - refundedSoFar(order));
    let value = round2(Math.min(amount ?? remaining, remaining));
    if (value <= 0) return [];
    const added = [];
    const push = (method, amt, extra = {}) => {
        order.refunds.push({
            amount: amt, method, reason, vendorId: toObjectId(vendorId), returnRequestId: toObjectId(returnRequestId),
            initiatedBy: role, status: 'pending', ...extra,
        });
        added.push(order.refunds[order.refunds.length - 1]);
    };
    const take = (left) => {
        const amt = round2(Math.min(value, Math.max(0, left)));
        value = round2(value - amt);
        return amt;
    };

    const toGateway = take(gatewayCaptured(order) - refundedSoFar(order, 'gateway'));
    if (toGateway > 0) push('gateway', toGateway);

    const walletSpendReturned = (order.refunds || [])
        .filter((r) => refundMethod(r) === 'wallet' && !r.needsApproval)
        .reduce((s, r) => s + Number(r.amount || 0), 0);
    const toWallet = take(Number(order.walletUsed || 0) - walletSpendReturned);
    if (toWallet > 0) push('wallet', toWallet);

    if (value > 0) {
        if (order.userId) push('wallet', value, { needsApproval: true });
        else push('manual', value);
    }
    return added;
};

export const syncRefundPaymentStatus = (order) => {
    const processed = round2(
        (order.refunds || []).filter((r) => r.status === 'processed').reduce((s, r) => s + Number(r.amount || 0), 0),
    );
    if (processed <= 0) return;
    const next = processed >= paidAmount(order) ? 'refunded' : 'partially_refunded';
    if (order.paymentStatus !== next) {
        recordHistory(order, { scope: 'payment', from: order.paymentStatus, to: next, role: 'system', note: `Refunded ₹${processed}` });
        order.paymentStatus = next;
    }
};

/** A Razorpay refund we already created for this refund entry (matched by notes.refundRef), if any. */
const findGatewayRefund = async (paymentId, refundId) => {
    const res = await razorpayInstance.payments.fetchMultipleRefund(paymentId, { count: 100 });
    const items = Array.isArray(res?.items) ? res.items : [];
    return items.find((r) => String(r?.notes?.refundRef || '') === String(refundId) && r.status !== 'failed') || null;
};

/**
 * Sends pending/stale-processing refunds (and, when an admin asks, a failed one) to Razorpay
 * or the customer's wallet, and saves the order.
 * Manual refunds, gateway refunds with no payment id, and COD wallet credit awaiting approval
 * stay `pending` for an admin.
 */
export const processRefunds = async (order, { only } = {}) => {
    // Save any newly pushed subdocuments or order status changes first so refund _ids exist in MongoDB.
    await order.save();

    const nowMs = Date.now();
    // A `failed` refund is only retried when an admin asks for that refund (`only`):
    // the gateway may have created it even though our call errored.
    const targets = (order.refunds || []).filter(
        (r) =>
            isRefundActionable(r, nowMs) &&
            (!only || String(r._id) === String(only)) &&
            (only || String(r.status || 'pending') !== 'failed') &&
            (refundMethod(r) === 'wallet'
                // Wallet credit for COD cash only goes out when an admin approves that entry (`only`).
                ? Boolean(order.userId) && (!r.needsApproval || Boolean(only))
                : refundMethod(r) === 'gateway' && Boolean(order.razorpayPaymentId)),
    );
    if (targets.length) {
        const staleBefore = new Date(nowMs - STALE_REFUND_PROCESSING_MS);
        for (const refund of targets) {
            // Atomically claim the refund slot so concurrent webhooks/admins never trigger two gateway refunds.
            const claimed = await Order.findOneAndUpdate(
                {
                    _id: order._id,
                    refunds: {
                        $elemMatch: {
                            _id: refund._id,
                            $or: [
                                { status: { $in: ['pending', 'failed'] } },
                                { status: 'processing', processingStartedAt: { $lte: staleBefore } },
                                { status: 'processing', processingStartedAt: { $exists: false } },
                                { status: 'processing', processingStartedAt: null },
                            ],
                        },
                    },
                },
                {
                    $set: {
                        'refunds.$.status': 'processing',
                        'refunds.$.processingStartedAt': new Date(),
                        'refunds.$.error': undefined,
                    },
                },
                { new: true },
            );
            if (!claimed) continue;

            try {
                let result;
                if (refundMethod(refund) === 'wallet') {
                    // Keyed by the refund entry, so a retry never credits twice.
                    await creditWallet({
                        userId: order.userId,
                        amount: refund.amount,
                        reason: `Refund for order ${order.orderId}${refund.reason ? ` · ${refund.reason}` : ''}`.slice(0, 300),
                        orderId: order._id,
                        orderNumber: order.orderId,
                        ref: `refund:${refund._id}`,
                    });
                    result = {};
                } else {
                    // Retrying (failed / stale processing)? Ask Razorpay first whether this refund
                    // already went through, so a timed-out call is never refunded twice.
                    const isRetry = String(refund.status || 'pending') !== 'pending';
                    const existing = isRetry ? await findGatewayRefund(order.razorpayPaymentId, refund._id) : null;
                    result =
                        existing ||
                        (await razorpayInstance.payments.refund(order.razorpayPaymentId, {
                            amount: Math.round(Number(refund.amount) * 100),
                            notes: {
                                orderId: String(order.orderId),
                                refundRef: String(refund._id),
                                reason: String(refund.reason || '').slice(0, 250),
                            },
                        }));
                }
                refund.status = 'processed';
                refund.razorpayRefundId = result?.id;
                refund.processedAt = new Date();
                refund.processingStartedAt = undefined;
                refund.error = undefined;
                await Order.updateOne(
                    { _id: order._id, 'refunds._id': refund._id },
                    {
                        $set: {
                            'refunds.$.status': 'processed',
                            'refunds.$.razorpayRefundId': result?.id,
                            'refunds.$.processedAt': refund.processedAt,
                            'refunds.$.processingStartedAt': undefined,
                            'refunds.$.error': undefined,
                        },
                    },
                );
            } catch (err) {
                const errMsg = String(err?.error?.description || err?.message || 'Refund failed').slice(0, 300);
                refund.status = 'failed';
                refund.processingStartedAt = undefined;
                refund.error = errMsg;
                await Order.updateOne(
                    { _id: order._id, 'refunds._id': refund._id },
                    {
                        $set: {
                            'refunds.$.status': 'failed',
                            'refunds.$.processingStartedAt': undefined,
                            'refunds.$.error': errMsg,
                        },
                    },
                );
                console.error(`[refund] ${order.orderId}: ${errMsg}`);
            }
        }
        const fresh = await Order.findById(order._id);
        if (fresh) {
            syncRefundPaymentStatus(fresh);
            await fresh.save();
            emitOrderRealtime(fresh, { event: 'refund_updated' });
            return fresh;
        }
    } else {
        syncRefundPaymentStatus(order);
        await order.save();
        emitOrderRealtime(order, { event: 'refund_updated' });
    }
    return order;
};

/** Admin settled a refund outside the gateway (bank transfer, cash). */
export const markRefundProcessed = (order, refundId, { actorId, note } = {}) => {
    const refund = order.refunds.id(refundId);
    if (!refund) throw new ApiError(404, 'Refund not found.');
    if (refund.status === 'processed') return refund;
    // Paid by hand instead of as wallet credit: record it as a manual refund.
    if (refundMethod(refund) === 'wallet') {
        if (!refund.needsApproval) throw new ApiError(409, 'This refund goes back to the customer’s wallet. Retry it instead.');
        refund.method = 'manual';
        refund.needsApproval = undefined;
    }
    refund.status = 'processed';
    refund.processedAt = new Date();
    refund.processingStartedAt = undefined;
    refund.error = undefined;
    recordHistory(order, { scope: 'payment', to: 'refund_processed', role: 'admin', actorId, note: note || 'Refund settled manually' });
    syncRefundPaymentStatus(order);
    return refund;
};

/* ---------------- Announcements (Admin → Settings → Notifications) ---------------- */

const rupees = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

let activeAdminIdsCache = { at: 0, ids: [] };

const notifyAdmins = async (title, message, data = {}) => {
    const now = Date.now();
    if (!activeAdminIdsCache.ids.length || now - activeAdminIdsCache.at > 60_000) {
        const admins = await mongoose.model('Admin').find({ isActive: { $ne: false } }).select('_id').lean();
        activeAdminIdsCache = { at: now, ids: admins.map((a) => a._id) };
    }
    await Promise.allSettled(
        activeAdminIdsCache.ids.map((id) => createNotification({ recipientId: id, recipientType: 'admin', title, message, type: 'order', data })),
    );
};

const customerEmailOf = async (order) => {
    const direct = String(order?.shippingAddress?.email || order?.guestInfo?.email || '').trim().toLowerCase();
    if (direct || !order?.userId) return direct;
    const user = await mongoose.model('User').findById(order.userId).select('email').lean();
    return String(user?.email || '').trim().toLowerCase();
};

/** Run after the response; never let a notification failure touch the order. */
const later = (label, fn) =>
    setImmediate(() => Promise.resolve().then(fn).catch((err) => console.warn(`[${label}] ${err.message}`)));

/**
 * A new order is ready for its sellers: COD orders right away, online orders once paid.
 * Sellers are always told (they have to accept it); admins and the customer email follow settings.
 */
export const announceNewOrder = (order) =>
    later('new-order', async () => {
        const s = await getSettings();
        const data = { orderId: String(order.orderId) };
        await Promise.allSettled(
            (order.vendorItems || []).map((g) =>
                createNotification({
                    recipientId: g.vendorId,
                    recipientType: 'vendor',
                    title: 'New order — please accept',
                    message: `${order.orderId}: ${(g.items || []).length} item(s), ${rupees(g.subtotal)}.`,
                    type: 'order',
                    data,
                }),
            ),
        );
        if (s.notifications.admin.newOrders) {
            await notifyAdmins('New order', `${order.orderId} · ${rupees(order.total)} · ${String(order.paymentMethod || '').toUpperCase()}`, data);
        }
        if (s.notifications.email.orderConfirmation) {
            const to = await customerEmailOf(order);
            if (to) {
                const lines = (order.items || []).map((i) => `<li>${i.name} × ${i.quantity} — ${rupees(i.price * i.quantity)}</li>`).join('');
                await sendEmail({
                    to,
                    subject: `Order confirmed — ${order.orderId}`,
                    html: `<h2>Thank you for your order!</h2><p>Order <strong>${order.orderId}</strong></p><ul>${lines}</ul><p>Total: <strong>${rupees(order.total)}</strong> (${order.paymentMethod === 'cod' ? 'cash on delivery' : 'paid online'})</p><p>We'll email you when it ships.</p>`,
                });
            }
        }
    });

/** Shipped / delivered emails to the customer, per settings. */
const emailStatusChange = (order, next) =>
    later('status-email', async () => {
        const s = await getSettings();
        const wanted = next === 'shipped' ? s.notifications.email.shippingUpdate : next === 'delivered' ? s.notifications.email.deliveryUpdate : false;
        if (!wanted) return;
        const to = await customerEmailOf(order);
        if (!to) return;
        const courier = (order.vendorItems || []).map((g) => g.shipment).find((sh) => sh?.awb);
        await sendEmail({
            to,
            subject: next === 'shipped' ? `Your order ${order.orderId} is on its way` : `Your order ${order.orderId} was delivered`,
            html:
                next === 'shipped'
                    ? `<p>Good news — order <strong>${order.orderId}</strong> has shipped.</p>${courier ? `<p>${courier.courierName || 'Courier'} · AWB ${courier.awb}${courier.trackingUrl ? ` · <a href="${courier.trackingUrl}">Track parcel</a>` : ''}</p>` : ''}`
                    : `<p>Order <strong>${order.orderId}</strong> has been delivered. We hope you love it!</p><p>You can rate the products or request a return from your orders page.</p>`,
        });
    });

/** Tell sellers (and admins, per settings) when an order pushes products low or sold out. */
export const alertLowStock = (products = []) => {
    if (!products.length) return;
    later('low-stock', async () => {
        const s = await getSettings();
        for (const p of products) {
            const msg = p.stockQuantity <= 0 ? `${p.name} is sold out.` : `${p.name} is running low — ${p.stockQuantity} left.`;
            const data = { productId: String(p._id) };
            if (s.products.stockAlertsEnabled && p.vendorId) {
                await createNotification({ recipientId: p.vendorId, recipientType: 'vendor', title: 'Low stock', message: msg, type: 'system', data });
            }
            if (s.notifications.admin.lowStock) await notifyAdmins('Low stock', msg, data);
        }
    });
};

/* ---------------- Returns ---------------- */

/** Return accepted: note it on the order timeline. The order stays delivered until the goods come back. */
export const noteReturnApproved = async (request, { role, actorId, note } = {}) => {
    const order = await Order.findById(request.orderId?._id || request.orderId);
    if (!order || order.isDeleted) return null;
    recordHistory(order, {
        scope: 'vendor',
        to: 'return_approved',
        vendorId: request.vendorId,
        role,
        actorId,
        note: note || 'Return approved — the seller will arrange pickup',
    });
    await order.save();
    emitOrderRealtime(order, { event: 'return_approved', vendorId: request.vendorId });
    return order;
};

/**
 * Return finished (goods received back): restock, reverse the seller's commission,
 * refund online payments through the gateway, and close the order once every seller's part is back.
 * Returns the refund status to store on the request.
 */
export const completeReturn = async (request, { role, actorId, claim } = {}) => {
    // The status claim, restock, commission change, refund entry and order update all
    // commit together, so a crash part-way never leaves a "completed" return without a refund.
    let refunds = [];
    let claimed = null;
    const order = await runInTransaction(async (session) => {
        refunds = [];
        claimed = null;
        if (claim) {
            const ReturnRequestModel = mongoose.model('ReturnRequest');
            claimed = await ReturnRequestModel.findOneAndUpdate(claim.filter, claim.update, { new: true, session });
            if (!claimed) throw new ApiError(409, 'Return request was already completed or updated.');
        }
        const doc = await Order.findById(request.orderId?._id || request.orderId).session(session);
        if (!doc || doc.isDeleted) return null;
        await applyReturnToOrder(doc, request, { role, actorId, session, onRefund: (r) => { refunds = r; } });
        await doc.save({ session });
        return doc;
    });
    if (!order) return { refundStatus: request.refundStatus, claimed };

    // Online refunds go to Razorpay and wallet refunds are credited here, after the commit.
    const savedOrder = await processRefunds(order);
    emitOrderRealtime(savedOrder || order, { event: 'return_completed', vendorId: String(request.vendorId || '') });
    if (!refunds.length) return { refundStatus: request.refundStatus || 'pending', claimed };
    const statuses = refunds.map((r) => savedOrder?.refunds?.id(r._id)?.status);
    const refundStatus = statuses.some((s) => s === 'failed')
        ? 'failed'
        : statuses.every((s) => s === 'processed') ? 'processed' : 'pending';
    return { refundStatus, claimed };
};

const applyReturnToOrder = async (order, request, { role, actorId, session, onRefund }) => {

    const vendorId = String(request.vendorId || '');
    const orderItems = order.items || [];
    const restock = (request.items || []).map((item) => {
        const source = findOrderItemForReturn(orderItems, item, vendorId);
        return {
            ...(source?.toObject?.() || source || {}),
            productId: item.productId,
            quantity: item.quantity,
            ...(item.variantKey ? { variantKey: item.variantKey } : {}),
            ...(item.variant ? { variant: item.variant } : {}),
        };
    });
    await restockItems(restock, session);
    await adjustCommissionsForReturn(order, request, session);

    const refunds = queueRefund(order, {
        amount: Number(request.refundAmount || 0) || undefined,
        reason: `Return ${String(request._id).slice(-6)}`,
        vendorId,
        role,
        returnRequestId: request._id,
    });
    onRefund(refunds);
    const refundNote = refunds
        .map((r) => `₹${r.amount} ${r.needsApproval ? 'to wallet (awaiting admin approval)' : r.method === 'wallet' ? 'to wallet' : r.method === 'manual' ? 'to pay by bank/UPI' : 'to original payment'}`)
        .join(' + ');
    recordHistory(order, {
        scope: 'vendor',
        to: 'return_completed',
        vendorId,
        role,
        actorId,
        note: refundNote ? `Return received — refund of ${refundNote} started` : 'Return received',
    });

    const ReturnRequest = mongoose.model('ReturnRequest');
    const completed = await ReturnRequest.find({ orderId: order._id, status: 'completed' })
        .select('vendorId items')
        .session(session)
        .lean();
    const allCompleted = [...completed.filter((r) => String(r._id) !== String(request._id)), request];
    const completedByVendor = new Map();
    for (const r of allCompleted) {
        const vid = String(r.vendorId || '');
        if (!vid) continue;
        completedByVendor.set(vid, [...(completedByVendor.get(vid) || []), r]);
    }
    const activeGroups = (order.vendorItems || []).filter((g) => g.status !== 'cancelled');
    const allVendorsReturned = activeGroups.length > 0 && activeGroups.every((g) => {
        const vid = String(g.vendorId || '');
        const reqs = completedByVendor.get(vid) || [];
        if (!reqs.length) return false;
        // Legacy requests without item breakdown represent full-vendor returns.
        if (reqs.some((r) => !Array.isArray(r.items) || r.items.length === 0)) return true;
        const orderedItems = (g.items && g.items.length ? g.items : (order.items || []).filter((it) => String(it.vendorId) === vid));
        const returnedMap = new Map();
        for (const r of reqs) {
            for (const it of r.items || []) {
                const key = `${String(it.productId || '')}::${String(it.variantKey || '')}`;
                returnedMap.set(key, (returnedMap.get(key) || 0) + Number(it.quantity || 0));
                const anyKey = `${String(it.productId || '')}::*`;
                returnedMap.set(anyKey, (returnedMap.get(anyKey) || 0) + Number(it.quantity || 0));
            }
        }
        return orderedItems.every((oi) => {
            const exactKey = `${String(oi.productId || '')}::${String(oi.variantKey || '')}`;
            const retQty = returnedMap.has(exactKey)
                ? returnedMap.get(exactKey)
                : (!oi.variantKey ? (returnedMap.get(`${String(oi.productId || '')}::*`) || 0) : 0);
            return retQty >= Number(oi.quantity || 0);
        });
    });

    if (allVendorsReturned && !['cancelled', 'returned'].includes(order.status)) {
        recordHistory(order, { from: order.status, to: 'returned', role, actorId, note: 'All items returned' });
        order.status = 'returned';
        // COD cash comes back as wallet credit (or a manual refund on guest orders) through the refund entries above.
    }

};

/* ---------------- Delivery code ---------------- */

export const hashDeliveryOtp = (otp) => {
    const secret = process.env.JWT_SECRET;
    if (!secret) throw new Error('JWT_SECRET must be set to hash delivery OTP.');
    return crypto.createHash('sha256').update(`${String(otp)}:${secret}`).digest('hex');
};

/** New one-time code for this order. Caller saves, then calls sendDeliveryCodeEmail. */
export const issueDeliveryCode = (order) => {
    const code = String(crypto.randomInt(100000, 1000000));
    order.deliveryOtpHash = hashDeliveryOtp(code);
    order.deliveryCode = code;
    order.deliveryOtpExpiry = new Date(Date.now() + DELIVERY_CODE_TTL_MS);
    order.deliveryOtpSentAt = new Date();
    order.deliveryOtpAttempts = 0;
    order.deliveryOtpVerifiedAt = undefined;
    if (!IS_PRODUCTION) order.deliveryOtpDebug = code;
    return code;
};

export const clearDeliveryCode = (order) => {
    order.deliveryOtpVerifiedAt = new Date();
    order.deliveryOtpHash = undefined;
    order.deliveryCode = undefined;
    order.deliveryOtpExpiry = undefined;
    order.deliveryOtpSentAt = undefined;
    order.deliveryOtpAttempts = 0;
    order.deliveryOtpDebug = undefined;
};

export const issueGroupDeliveryCode = (group, explicitCode = null) => {
    const code = explicitCode || String(crypto.randomInt(100000, 1000000));
    group.deliveryOtpHash = hashDeliveryOtp(code);
    group.deliveryCode = code;
    group.deliveryOtpExpiry = new Date(Date.now() + DELIVERY_CODE_TTL_MS);
    group.deliveryOtpSentAt = new Date();
    group.deliveryOtpAttempts = 0;
    group.deliveryOtpVerifiedAt = undefined;
    if (!IS_PRODUCTION) group.deliveryOtpDebug = code;
    return code;
};

export const clearGroupDeliveryCode = (group) => {
    group.deliveryOtpVerifiedAt = new Date();
    group.deliveryOtpHash = undefined;
    group.deliveryCode = undefined;
    group.deliveryOtpExpiry = undefined;
    group.deliveryOtpSentAt = undefined;
    group.deliveryOtpAttempts = 0;
    group.deliveryOtpDebug = undefined;
};

/**
 * Multi-vendor orders with independent sellers/riders get isolated per-group
 * customer delivery OTPs so one rider cannot lock out or consume another's OTP.
 */
export const usesPerGroupDeliveryOtp = (order) => {
    const active = (order?.vendorItems || []).filter((g) => g.status !== 'cancelled');
    if (active.length <= 1) return false;
    const riderIds = new Set(active.map((g) => String(g.deliveryBoyId || order.deliveryBoyId || '')).filter(Boolean));
    if (riderIds.size > 1) return true;
    const hasVendorScopedManual = active.some((g) => Boolean(g.deliveryBoyId || g.deliveryMethod === 'manual'));
    const allShareSingleRider = riderIds.size === 1 && active.every((g) => String(g.deliveryBoyId || order.deliveryBoyId || '') === [...riderIds][0]);
    return hasVendorScopedManual && !allShareSingleRider;
};

export const sendDeliveryCodeEmail = async (order, code) => {
    const to = String(order?.shippingAddress?.email || order?.guestInfo?.email || '').trim().toLowerCase();
    if (!to || !code) return false;
    try {
        await sendEmail({
            to,
            subject: `Delivery code for order ${order.orderId}`,
            text: `Your order ${order.orderId} is on its way. Give this code to the delivery partner only after you receive your parcel: ${code}`,
            html: `<p>Your order <strong>${order.orderId}</strong> is on its way.</p><p>Give this code to the delivery partner only after you receive your parcel:</p><p style="font-size:22px;letter-spacing:4px"><strong>${code}</strong></p>`,
        });
        return true;
    } catch (err) {
        console.warn(`[delivery-code] email failed for ${order.orderId}: ${err.message}`);
        return false;
    }
};

/* ---------------- Seller pickup code & rider acceptance ---------------- */

export const issueSellerPickupCode = (group) => {
    const code = String(crypto.randomInt(100000, 1000000));
    group.sellerPickupOtpHash = hashDeliveryOtp(code);
    group.sellerPickupCode = code;
    group.sellerPickupOtpExpiry = new Date(Date.now() + DELIVERY_CODE_TTL_MS);
    group.sellerPickupOtpSentAt = new Date();
    group.sellerPickupOtpAttempts = 0;
    group.sellerPickupVerifiedAt = undefined;
    return code;
};

export const clearSellerPickupCode = (group) => {
    group.sellerPickupVerifiedAt = new Date();
    group.sellerPickupOtpHash = undefined;
    group.sellerPickupCode = undefined;
    group.sellerPickupOtpExpiry = undefined;
    group.sellerPickupOtpSentAt = undefined;
    group.sellerPickupOtpAttempts = 0;
};

export const sendSellerPickupCodeEmail = async (vendorEmail, order, code) => {
    const to = String(vendorEmail || '').trim().toLowerCase();
    if (!to || !code) return false;
    try {
        await sendEmail({
            to,
            subject: `Pickup code for order ${order.orderId}`,
            text: `The delivery partner accepted order ${order.orderId}. Give this 6-digit pickup code to the delivery partner only when handing over the parcel: ${code}`,
            html: `<p>The delivery partner accepted order <strong>${order.orderId}</strong>.</p><p>Give this pickup code to the delivery partner when handing over the parcel:</p><p style="font-size:22px;letter-spacing:4px"><strong>${code}</strong></p>`,
        });
        return true;
    } catch (err) {
        console.warn(`[seller-pickup-code] email failed for ${order.orderId}: ${err.message}`);
        return false;
    }
};

/* ---------------- Status changes ---------------- */

const setGroups = (order, mapper) => {
    const list = order.vendorItems || [];
    for (let i = 0; i < list.length; i += 1) {
        const current = list[i];
        const plain = typeof current?.toObject === 'function' ? current.toObject() : current;
        const next = mapper(plain);
        if (!next || next === plain) continue;
        if (typeof current?.set === 'function') {
            for (const [k, v] of Object.entries(next)) {
                if (k === '_id') continue;
                const hadKey = Object.prototype.hasOwnProperty.call(plain, k);
                if (v === undefined) {
                    if (!hadKey || plain[k] !== undefined) {
                        current.set(k, undefined);
                    }
                } else if (plain[k] !== v) {
                    current[k] = v;
                }
            }
        } else {
            list[i] = next;
        }
    }
};

/** Side effects of the order entering a status. Returns a new delivery code if one was issued. */
const enterOrderStatus = (order, next) => {
    let deliveryCode = null;
    // Handover codes are for local/manual riders; courier shipments are confirmed by the courier.
    const hasRiderOrManual = Boolean(
        order.deliveryBoyId
        || (order.vendorItems || []).some((g) => g?.deliveryBoyId || g?.deliveryMethod === 'manual')
    );
    if (next === 'shipped' && hasRiderOrManual && !order.deliveryOtpHash && !usesPerGroupDeliveryOtp(order)) {
        deliveryCode = issueDeliveryCode(order);
    }
    if (next === 'delivered') {
        order.deliveredAt = new Date();
        // Only from pending: an earlier part's return may already have it at partially_refunded.
        if (['cod', 'cash'].includes(order.paymentMethod) && ['pending', 'failed'].includes(order.paymentStatus || 'pending')) {
            recordHistory(order, { scope: 'payment', from: order.paymentStatus, to: 'paid', role: 'system', note: 'Cash collected on delivery' });
            order.paymentStatus = 'paid';
        }
    }
    // Rider orders already get the delivery-code email when they ship.
    if (next === 'delivered' || (next === 'shipped' && !deliveryCode)) emailStatusChange(order, next);
    return deliveryCode;
};

/**
 * Admin / rider / system move of the whole order (not for cancellation; use cancelOrder).
 * Mutates the order; caller saves and emails `deliveryCode` if returned.
 */
export const applyOrderStatus = (order, next, { role, actorId, reason } = {}) => {
    const from = String(order.status || 'pending');
    if (from === next) return { changed: false, deliveryCode: null };
    if (next === 'cancelled') throw new ApiError(500, 'Use cancelOrder for cancellations.');
    assertOrderTransition(order, next, role, reason);

    const now = new Date();
    setGroups(order, (g) => {
        if (['cancelled'].includes(g.status)) return g;
        if (next === 'processing' && g.status === 'pending') return { ...g, status: 'processing', acceptedAt: g.acceptedAt || now };
        if (next === 'shipped' && ['pending', 'processing'].includes(g.status)) return { ...g, status: 'shipped', shippedAt: g.shippedAt || now };
        if (next === 'delivered' && g.status !== 'delivered') {
            const nextGroup = { ...g, status: 'delivered', deliveredAt: g.deliveredAt || now };
            clearGroupDeliveryCode(nextGroup);
            return nextGroup;
        }
        return g;
    });
    order.status = next;
    recordHistory(order, { from, to: next, role, actorId, note: reason });
    const deliveryCode = enterOrderStatus(order, next);
    if (next === 'delivered') clearDeliveryCode(order);
    return { changed: true, deliveryCode };
};

/**
 * Seller moves their own part forward (accept → processing, hand over → shipped).
 * Mutates the order; caller saves and emails `deliveryCode` if returned.
 */
export const applyVendorStatus = (order, vendorId, next, { actorId, note } = {}) => {
    const group = (order.vendorItems || []).find((vi) => String(vi.vendorId) === String(vendorId));
    if (!group) throw new ApiError(404, 'This order has no items from your store.');
    const current = String(group.status || 'pending');
    if (current === next) return { changed: false, deliveryCode: null };
    if (next === 'cancelled') throw new ApiError(500, 'Use cancelVendorPart for cancellations.');
    if (!(VENDOR_TRANSITIONS[current] || []).includes(next)) {
        throw new ApiError(409, `Cannot move your part of this order from ${current} to ${next}.`);
    }
    if (isAwaitingPayment(order)) throw new ApiError(409, 'This order is still waiting for online payment.');

    const now = new Date();
    setGroups(order, (g) => {
        if (String(g.vendorId) !== String(vendorId)) return g;
        const updated = {
            ...g,
            status: next,
            ...(next === 'processing' ? { acceptedAt: g.acceptedAt || now } : {}),
            ...(next === 'shipped' ? { shippedAt: g.shippedAt || now } : {}),
        };
        if (next === 'shipped' && (g.deliveryMethod === 'manual' || g.deliveryBoyId)) {
            updated.manualDelivery = {
                ...(g.manualDelivery || {}),
                dispatchedAt: g.manualDelivery?.dispatchedAt || now,
            };
        }
        return updated;
    });
    recordHistory(order, { scope: 'vendor', vendorId, from: current, to: next, role: 'vendor', actorId, note });

    const from = order.status;
    const derived = deriveOrderStatus(order.vendorItems, from);
    let deliveryCode = null;
    if (next === 'shipped' && (order.deliveryBoyId || group.deliveryBoyId || group.deliveryMethod === 'manual')) {
        if (usesPerGroupDeliveryOtp(order)) {
            const target = (order.vendorItems || []).find((vi) => String(vi.vendorId) === String(vendorId));
            if (target && !target.deliveryOtpHash) deliveryCode = issueGroupDeliveryCode(target);
        }
    }
    if (derived !== from) {
        order.status = derived;
        recordHistory(order, { from, to: derived, role: 'system', note: 'All sellers updated' });
        const rootCode = enterOrderStatus(order, derived);
        if (!deliveryCode) deliveryCode = rootCode;
    } else if (
        next === 'shipped'
        && !deliveryCode
        && !usesPerGroupDeliveryOtp(order)
        && (order.deliveryBoyId || group.deliveryBoyId || group.deliveryMethod === 'manual')
        && !order.deliveryOtpHash
    ) {
        deliveryCode = issueDeliveryCode(order);
    }
    return { changed: true, deliveryCode };
};

/**
 * Delivery boy responds to an assignment: 'accept' (issues Seller Pickup OTP) or 'reject' (unassigns).
 */
export const respondToDeliveryAssignment = (order, deliveryBoyId, { action, reason, actorId } = {}) => {
    if (!['accept', 'reject'].includes(action)) {
        throw new ApiError(400, 'Action must be accept or reject.');
    }
    if (isAwaitingPayment(order)) {
        throw new ApiError(409, 'This order is still waiting for online payment.');
    }

    const riderId = String(deliveryBoyId || '');
    const assignedGroups = (order.vendorItems || []).filter((g) => String(g?.deliveryBoyId || '') === riderId);
    const isRootAssigned = assignedGroups.length === 0 && String(order.deliveryBoyId || '') === riderId;

    if (assignedGroups.length === 0 && !isRootAssigned) {
        throw new ApiError(404, 'Order not assigned to this delivery partner.');
    }

    const targetGroups = assignedGroups.length > 0
        ? assignedGroups.filter((g) => !['cancelled', 'delivered'].includes(String(g.status || 'pending')))
        : (order.vendorItems || []).filter((g) => !['cancelled', 'delivered'].includes(String(g.status || 'pending')));

    if (targetGroups.length === 0) {
        throw new ApiError(409, 'No active items left to respond to on this order.');
    }

    const now = new Date();
    if (action === 'accept') {
        const alreadyAllAccepted = targetGroups.every((g) => g.riderAcceptance?.status === 'accepted')
            && (!isRootAssigned || order.riderAcceptance?.status === 'accepted');
        if (alreadyAllAccepted) {
            return { changed: false, action: 'accept', pickupCodesByVendor: [], targetVendorIds: targetGroups.map((g) => String(g.vendorId)) };
        }

        const pickupCodesByVendor = [];
        const targetVendorSet = new Set(targetGroups.map((g) => String(g.vendorId)));

        setGroups(order, (g) => {
            if (!targetVendorSet.has(String(g.vendorId))) return g;
            const nextGroup = {
                ...g,
                ...(g.status === 'pending' ? { status: 'processing', acceptedAt: g.acceptedAt || now } : {}),
                riderAcceptance: { status: 'accepted', respondedAt: now },
            };
            if (['pending', 'processing'].includes(nextGroup.status) && !nextGroup.sellerPickupVerifiedAt) {
                const code = issueSellerPickupCode(nextGroup);
                pickupCodesByVendor.push({ vendorId: String(g.vendorId), code });
            }
            return nextGroup;
        });

        if (isRootAssigned || String(order.deliveryBoyId || '') === riderId) {
            order.riderAcceptance = { status: 'accepted', respondedAt: now };
        }

        const from = String(order.status || 'pending');
        const derived = deriveOrderStatus(order.vendorItems, from);
        if (derived !== from) {
            order.status = derived;
            recordHistory(order, { from, to: derived, role: 'delivery', actorId, note: 'Delivery partner accepted assignment' });
        }
        recordHistory(order, {
            scope: 'delivery',
            vendorId: targetGroups.length === 1 ? targetGroups[0].vendorId : undefined,
            to: 'rider_accepted',
            role: 'delivery',
            actorId,
            note: 'Delivery partner accepted order',
        });

        return {
            changed: true,
            action: 'accept',
            pickupCodesByVendor,
            targetVendorIds: [...targetVendorSet],
        };
    }

    // Reject / decline
    if (targetGroups.some((g) => g.status === 'shipped')) {
        throw new ApiError(409, 'Cannot decline an order after it has already been picked up.');
    }

    const cleanReason = String(reason || '').trim() || 'Declined by delivery partner';
    const targetVendorSet = new Set(targetGroups.map((g) => String(g.vendorId)));

    setGroups(order, (g) => {
        if (!targetVendorSet.has(String(g.vendorId))) return g;
        const cleaned = {
            ...g,
            deliveryBoyId: undefined,
            riderAcceptance: { status: 'rejected', respondedAt: now, rejectionReason: cleanReason },
        };
        clearSellerPickupCode(cleaned);
        cleaned.sellerPickupVerifiedAt = undefined;
        return cleaned;
    });

    if (String(order.deliveryBoyId || '') === riderId) {
        order.deliveryBoyId = undefined;
        order.riderAcceptance = { status: 'rejected', respondedAt: now, rejectionReason: cleanReason };
    }

    recordHistory(order, {
        scope: 'delivery',
        vendorId: targetGroups.length === 1 ? targetGroups[0].vendorId : undefined,
        to: 'rider_rejected',
        role: 'delivery',
        actorId,
        note: cleanReason,
    });

    return {
        changed: true,
        action: 'reject',
        reason: cleanReason,
        pickupCodesByVendor: [],
        targetVendorIds: [...targetVendorSet],
    };
};

/**
 * Delivery boy verifies Seller Pickup OTP to move assigned group(s) from processing -> shipped.
 * Returns { ok: false, statusCode, message } when OTP is invalid (after incrementing attempts).
 */
export const verifySellerPickupAndShip = (order, deliveryBoyId, otp, { actorId } = {}) => {
    if (isAwaitingPayment(order)) {
        return { ok: false, statusCode: 409, message: 'This order is still waiting for online payment.' };
    }

    const riderId = String(deliveryBoyId || '');
    const assignedGroups = (order.vendorItems || []).filter((g) => String(g?.deliveryBoyId || '') === riderId);
    const isRootAssigned = assignedGroups.length === 0 && String(order.deliveryBoyId || '') === riderId;

    if (assignedGroups.length === 0 && !isRootAssigned) {
        return { ok: false, statusCode: 404, message: 'Order not assigned to this delivery partner.' };
    }

    const allRiderGroups = assignedGroups.length > 0 ? assignedGroups : (order.vendorItems || []);
    const candidateGroups = allRiderGroups.filter((g) => ['pending', 'processing'].includes(String(g.status || 'pending')));

    if (candidateGroups.length === 0) {
        const allShippedOrDone = allRiderGroups.every((g) => ['shipped', 'delivered', 'cancelled'].includes(String(g.status)));
        if (allShippedOrDone) {
            return { ok: true, changed: false, deliveryCode: null, updatedVendorIds: [] };
        }
        return { ok: false, statusCode: 409, message: 'No items awaiting pickup on this order.' };
    }

    const hasPendingAcceptance = candidateGroups.some((g) => g.riderAcceptance?.status === 'pending')
        || (isRootAssigned && order.riderAcceptance?.status === 'pending');
    if (hasPendingAcceptance) {
        return { ok: false, statusCode: 409, message: 'Accept this order before verifying seller pickup.' };
    }

    const groupsRequiringOtp = candidateGroups.filter((g) => Boolean(g.sellerPickupOtpHash));
    if (groupsRequiringOtp.length === 0) {
        // Legacy fallback when order was assigned before Seller Pickup OTP existed.
        const res = applyDeliveryProgress(order, deliveryBoyId, 'shipped', { actorId, reason: 'Picked up from seller' });
        return { ok: true, ...res };
    }

    const normalizedOtp = String(otp || '').trim();
    if (!/^\d{6}$/.test(normalizedOtp)) {
        return { ok: false, statusCode: 400, message: '6-digit seller pickup code is required.' };
    }

    const now = new Date();
    const validNonExpired = groupsRequiringOtp.filter((g) => g.sellerPickupOtpExpiry && new Date(g.sellerPickupOtpExpiry) >= now);
    if (validNonExpired.length === 0) {
        return { ok: false, statusCode: 400, message: 'Seller pickup code has expired. Tap "Resend code".' };
    }
    if (validNonExpired.every((g) => Number(g.sellerPickupOtpAttempts || 0) >= 5)) {
        return { ok: false, statusCode: 429, message: 'Too many wrong pickup codes. Tap "Resend code".' };
    }

    const otpHash = hashDeliveryOtp(normalizedOtp);
    const matched = validNonExpired.filter((g) => g.sellerPickupOtpHash === otpHash && Number(g.sellerPickupOtpAttempts || 0) < 5);

    if (matched.length === 0) {
        const bumpSet = new Set(validNonExpired.map((g) => String(g.vendorId)));
        setGroups(order, (g) => (bumpSet.has(String(g.vendorId)) ? { ...g, sellerPickupOtpAttempts: Number(g.sellerPickupOtpAttempts || 0) + 1 } : g));
        return { ok: false, statusCode: 400, message: 'Invalid seller pickup code.', dirty: true };
    }

    const matchedIds = new Set(matched.map((g) => String(g.vendorId)));
    const perGroupOtpMode = usesPerGroupDeliveryOtp(order);
    const sharedGroupCode = perGroupOtpMode ? String(crypto.randomInt(100000, 1000000)) : null;
    let issuedGroupCode = null;
    const updatedVendorIds = [];
    setGroups(order, (g) => {
        if (!matchedIds.has(String(g.vendorId))) return g;
        updatedVendorIds.push(String(g.vendorId));
        const prevGroupStatus = String(g.status || 'pending');
        recordHistory(order, {
            scope: 'vendor',
            vendorId: g.vendorId,
            from: prevGroupStatus,
            to: 'shipped',
            role: 'delivery',
            actorId,
            note: 'Picked up from seller with pickup OTP',
        });
        const nextGroup = {
            ...g,
            status: 'shipped',
            acceptedAt: g.acceptedAt || now,
            shippedAt: g.shippedAt || now,
            manualDelivery: {
                ...(g.manualDelivery || {}),
                dispatchedAt: g.manualDelivery?.dispatchedAt || now,
            },
        };
        if (perGroupOtpMode && !nextGroup.deliveryOtpHash) {
            issuedGroupCode = issueGroupDeliveryCode(nextGroup, sharedGroupCode);
        }
        clearSellerPickupCode(nextGroup);
        return nextGroup;
    });

    const from = String(order.status || 'pending');
    const derived = deriveOrderStatus(order.vendorItems, from);
    let deliveryCode = issuedGroupCode;
    if (derived !== from) {
        order.status = derived;
        recordHistory(order, { from, to: derived, role: 'delivery', actorId, note: 'Picked up from seller' });
        if (perGroupOtpMode) {
            if (derived === 'delivered') clearDeliveryCode(order);
            else if (derived === 'shipped') emailStatusChange(order, 'shipped');
        } else {
            const rootCode = enterOrderStatus(order, derived);
            if (!deliveryCode) deliveryCode = rootCode;
        }
    } else if (!perGroupOtpMode && !order.deliveryOtpHash) {
        deliveryCode = issueDeliveryCode(order);
    }

    return { ok: true, changed: true, deliveryCode, updatedVendorIds };
};

/**
 * Delivery boy moves their assigned order or assigned vendor group(s) forward (shipped or delivered).
 * In multi-vendor orders, vendor-scoped riders only advance their own vendor's group(s).
 */
export const applyDeliveryProgress = (order, deliveryBoyId, next, { actorId, reason } = {}) => {
    if (!['shipped', 'delivered'].includes(next)) {
        throw new ApiError(400, 'Delivery partner can only move orders to shipped or delivered.');
    }
    if (isAwaitingPayment(order)) {
        throw new ApiError(409, 'This order is still waiting for online payment.');
    }

    const riderId = String(deliveryBoyId || '');
    const assignedGroups = (order.vendorItems || []).filter((g) => String(g?.deliveryBoyId || '') === riderId);

    if (assignedGroups.length === 0) {
        if (String(order.deliveryBoyId || '') !== riderId) {
            throw new ApiError(404, 'Order not assigned to this delivery partner.');
        }
        const res = applyOrderStatus(order, next, { role: 'delivery', actorId, reason });
        const updatedVendorIds = (order.vendorItems || []).map((g) => String(g.vendorId)).filter(Boolean);
        return { ...res, updatedVendorIds };
    }

    const eligibleFrom = next === 'shipped' ? ['pending', 'processing'] : ['shipped'];
    const targetVendorIds = new Set(
        assignedGroups
            .filter((g) => eligibleFrom.includes(String(g.status || 'pending')))
            .map((g) => String(g.vendorId))
    );

    if (targetVendorIds.size === 0) {
        const allAlreadyTarget = assignedGroups.every((g) => String(g.status) === next || g.status === 'cancelled');
        if (allAlreadyTarget) {
            return { changed: false, deliveryCode: null, updatedVendorIds: [] };
        }
        throw new ApiError(409, `Cannot move assigned items to ${next} from their current state.`);
    }

    const now = new Date();
    const updatedVendorIds = [];
    const perGroupOtpMode = usesPerGroupDeliveryOtp(order);
    const sharedGroupCode = next === 'shipped' && perGroupOtpMode ? String(crypto.randomInt(100000, 1000000)) : null;
    let issuedGroupCode = null;
    setGroups(order, (g) => {
        const vid = String(g.vendorId);
        if (!targetVendorIds.has(vid)) return g;
        updatedVendorIds.push(vid);
        const prevGroupStatus = String(g.status || 'pending');
        recordHistory(order, {
            scope: 'vendor',
            vendorId: g.vendorId,
            from: prevGroupStatus,
            to: next,
            role: 'delivery',
            actorId,
            note: reason,
        });
        const nextGroup = {
            ...g,
            status: next,
            ...(next === 'shipped' ? { acceptedAt: g.acceptedAt || now, shippedAt: g.shippedAt || now } : {}),
            ...(next === 'delivered' ? { shippedAt: g.shippedAt || now, deliveredAt: now } : {}),
            manualDelivery: {
                ...(g.manualDelivery || {}),
                ...(next === 'shipped' ? { dispatchedAt: g.manualDelivery?.dispatchedAt || now } : {}),
                ...(next === 'delivered' ? { deliveredAt: now } : {}),
            },
        };
        if (next === 'shipped' && perGroupOtpMode && !nextGroup.deliveryOtpHash) {
            issuedGroupCode = issueGroupDeliveryCode(nextGroup, sharedGroupCode);
        }
        if (next === 'delivered') {
            clearGroupDeliveryCode(nextGroup);
        }
        return nextGroup;
    });

    const from = String(order.status || 'pending');
    const derived = deriveOrderStatus(order.vendorItems, from);
    let deliveryCode = issuedGroupCode;
    if (derived !== from) {
        order.status = derived;
        recordHistory(order, { from, to: derived, role: 'delivery', actorId, note: reason });
        if (perGroupOtpMode && derived === 'shipped') {
            emailStatusChange(order, 'shipped');
        } else {
            const rootCode = enterOrderStatus(order, derived);
            if (!deliveryCode) deliveryCode = rootCode;
        }
        if (derived === 'delivered') clearDeliveryCode(order);
    } else if (next === 'shipped' && !perGroupOtpMode && !order.deliveryOtpHash) {
        deliveryCode = issueDeliveryCode(order);
    }
    return { changed: true, deliveryCode, updatedVendorIds };
};

/**
 * Seller marks a manual delivery group as delivered after verifying customer's OTP.
 */
export const applyManualVendorDeliveryCompletion = (order, vendorId, { actorId, note } = {}) => {
    const group = (order.vendorItems || []).find((vi) => String(vi.vendorId) === String(vendorId));
    if (!group) throw new ApiError(404, 'This order has no items from your store.');
    if (group.deliveryMethod !== 'manual') {
        throw new ApiError(409, 'Only manual delivery orders can be completed this way.');
    }
    if (group.status === 'delivered') {
        return { changed: false };
    }
    if (group.status !== 'shipped') {
        throw new ApiError(409, 'Dispatch the manual delivery before marking it delivered.');
    }

    const now = new Date();
    setGroups(order, (g) => {
        if (String(g.vendorId) !== String(vendorId)) return g;
        const nextGroup = {
            ...g,
            status: 'delivered',
            shippedAt: g.shippedAt || now,
            deliveredAt: now,
            manualDelivery: {
                ...(g.manualDelivery || {}),
                deliveredAt: now,
            },
        };
        clearGroupDeliveryCode(nextGroup);
        return nextGroup;
    });
    recordHistory(order, { scope: 'vendor', vendorId, from: 'shipped', to: 'delivered', role: 'vendor', actorId, note: note || 'Manual delivery completed with customer code' });

    const from = String(order.status || 'pending');
    const derived = deriveOrderStatus(order.vendorItems, from);
    if (derived !== from) {
        order.status = derived;
        recordHistory(order, { from, to: derived, role: 'system', note: 'All sellers delivered' });
        enterOrderStatus(order, derived);
        if (derived === 'delivered') clearDeliveryCode(order);
    }
    return { changed: true };
};

/**
 * Courier tracking moved a seller's parcel forward (shipped or delivered).
 * Never moves backwards. Mutates the order; caller saves.
 */
export const applyShipmentProgress = (order, vendorId, next, { note } = {}) => {
    const RANK = { pending: 0, processing: 1, shipped: 2, delivered: 3 };
    const group = (order.vendorItems || []).find((vi) => String(vi.vendorId) === String(vendorId));
    if (!group || group.status === 'cancelled') return false;
    const current = String(group.status || 'pending');
    if ((RANK[next] ?? -1) <= (RANK[current] ?? -1)) return false;

    const now = new Date();
    setGroups(order, (g) =>
        String(g.vendorId) === String(vendorId)
            ? {
                ...g,
                status: next,
                shippedAt: g.shippedAt || now,
                ...(next === 'delivered' ? { deliveredAt: now } : {}),
            }
            : g,
    );
    recordHistory(order, { scope: 'vendor', vendorId, from: current, to: next, role: 'system', note });

    const from = order.status;
    const derived = deriveOrderStatus(order.vendorItems, from);
    if (derived !== from) {
        order.status = derived;
        recordHistory(order, { from, to: derived, role: 'system', note: 'Courier update' });
        enterOrderStatus(order, derived);
        if (derived === 'delivered') clearDeliveryCode(order);
    }
    return true;
};

/** Cancel courier bookings that have not been picked up yet (best effort, after save). */
export const cancelBookedShipments = async (order, vendorId = null) => {
    const targets = (order.vendorItems || []).filter(
        (g) => g.shipment?.status === 'booked' && (!vendorId || String(g.vendorId) === String(vendorId)),
    );
    if (!targets.length) return;
    for (const g of targets) {
        try {
            await shiprocket.cancelShipment(g.shipment);
            await Order.updateOne(
                { _id: order._id, 'vendorItems.vendorId': g.vendorId },
                { $set: { 'vendorItems.$.shipment.status': 'cancelled', 'vendorItems.$.shipment.currentStatus': 'Cancelled' } },
            );
        } catch (err) {
            console.warn(`[shipment] could not cancel courier booking ${g.shipment.awb} for ${order.orderId}: ${err.message}`);
        }
    }
};

/* ---------------- Cancellation ---------------- */

const notifyCancelled = (order, reason, { exclude = [] } = {}) => {
    const tasks = [];
    const message = `Order ${order.orderId} was cancelled${reason ? `: ${reason}` : '.'}`;
    if (order.userId && !exclude.includes('user')) {
        tasks.push(createNotification({ recipientId: order.userId, recipientType: 'user', title: 'Order cancelled', message, type: 'order', data: { orderId: String(order.orderId), status: 'cancelled' } }));
    }
    if (!exclude.includes('vendor') && !isAwaitingPayment(order)) {
        [...new Set((order.vendorItems || []).map((vi) => String(vi.vendorId)))].forEach((vendorId) =>
            tasks.push(createNotification({ recipientId: vendorId, recipientType: 'vendor', title: 'Order cancelled', message, type: 'order', data: { orderId: String(order.orderId), status: 'cancelled' } })),
        );
    }
    if (!exclude.includes('delivery')) {
        const riderIds = new Set([
            ...(order.deliveryBoyId ? [String(order.deliveryBoyId)] : []),
            ...(order.vendorItems || []).map((g) => (g?.deliveryBoyId ? String(g.deliveryBoyId) : '')).filter(Boolean),
        ]);
        riderIds.forEach((riderId) => {
            tasks.push(createNotification({ recipientId: riderId, recipientType: 'delivery', title: 'Order cancelled', message, type: 'order', data: { orderId: String(order.orderId), status: 'cancelled' } }));
        });
    }
    return Promise.allSettled(tasks);
};

const restoreCouponUsage = async (order, session) => {
    if (!order?.couponCode || order?.couponRestored) return;
    const code = String(order.couponCode).toUpperCase().trim();
    if (!code) return;
    await Coupon.updateOne(
        { code, usedCount: { $gt: 0 } },
        { $inc: { usedCount: -1 } },
        { session },
    );
    if (order.userId) {
        await Coupon.updateOne(
            { code, 'usedBy.userId': order.userId, 'usedBy.count': { $gt: 0 } },
            { $inc: { 'usedBy.$.count': -1 } },
            { session },
        );
    }
    order.couponRestored = true;
};

/* ---------------- Multi-vendor COD cash accounting ---------------- */

export const isCodOrder = (order) => ['cod', 'cash'].includes(String(order?.paymentMethod || '').toLowerCase());

export const isGroupCashSettled = (order, group) =>
    Boolean(group?.isCashSettled || order?.isCashSettled);

/**
 * Exact COD cash owed for each vendor group on an order.
 * For uncancelled single/multi-vendor orders, adjusts the last active group so the sum equals `order.total`.
 */
export const computeVendorCodAmounts = (order) => {
    const groups = Array.isArray(order?.vendorItems) ? order.vendorItems : [];
    const map = new Map();
    if (!groups.length || !isCodOrder(order)) return map;

    const active = groups.filter((g) => g.status !== 'cancelled');
    if (groups.length === 1 && active.length === 1) {
        map.set(String(active[0].vendorId), round2(order.total || 0));
        return map;
    }

    let running = 0;
    for (let i = 0; i < active.length; i += 1) {
        const g = active[i];
        let amt = round2(vendorGroupValue(order, g));
        if (active.length === groups.length && i === active.length - 1) {
            amt = round2(Math.max(0, Number(order.total || 0) - running));
        }
        running = round2(running + amt);
        map.set(String(g.vendorId), amt);
    }
    return map;
};

export const getRiderCodSummaryForOrder = (order, riderId) => {
    const rid = String(riderId || '');
    if (!rid || !isCodOrder(order) || order?.isDeleted) {
        return { deliveredCount: 0, unsettledAmount: 0, settledAmount: 0, unsettledVendorIds: [] };
    }
    const groups = Array.isArray(order.vendorItems) ? order.vendorItems : [];
    if (!groups.length) {
        if (String(order.deliveryBoyId || '') !== rid || order.status !== 'delivered') {
            return { deliveredCount: 0, unsettledAmount: 0, settledAmount: 0, unsettledVendorIds: [] };
        }
        const total = round2(order.total || 0);
        return {
            deliveredCount: 1,
            unsettledAmount: order.isCashSettled ? 0 : total,
            settledAmount: order.isCashSettled ? total : 0,
            unsettledVendorIds: order.isCashSettled ? [] : ['__root__'],
        };
    }

    const amounts = computeVendorCodAmounts(order);
    let deliveredCount = 0;
    let unsettledAmount = 0;
    let settledAmount = 0;
    const unsettledVendorIds = [];

    for (const g of groups) {
        const groupRider = g.deliveryBoyId ? String(g.deliveryBoyId) : String(order.deliveryBoyId || '');
        if (groupRider !== rid || g.status !== 'delivered') continue;
        deliveredCount += 1;
        const amt = Number(amounts.get(String(g.vendorId)) || 0);
        if (isGroupCashSettled(order, g)) {
            settledAmount = round2(settledAmount + amt);
        } else {
            unsettledAmount = round2(unsettledAmount + amt);
            unsettledVendorIds.push(String(g.vendorId));
        }
    }
    return { deliveredCount, unsettledAmount, settledAmount, unsettledVendorIds };
};

const runInTransaction = async (work) => {
    const session = await mongoose.startSession();
    let result;
    try {
        await session.withTransaction(async () => {
            result = await work(session);
        });
    } finally {
        await session.endSession();
    }
    if (result?.$session) result.$session(null);
    return result;
};

/**
 * Cancel the whole order: restock what has not been delivered, cancel commissions,
 * refund what was paid online, record why. Safe to call twice.
 */
export const cancelOrder = async (orderId, { role, actorId, reason, notify = true, onlyIfAwaitingPayment = false, clearIdempotency = false } = {}) => {
    const cleanReason = String(reason || '').trim() || (role === 'user' ? 'Cancelled by customer' : '');
    let wasCancelled = false;
    let skipped = false;

    const order = await runInTransaction(async (session) => {
        wasCancelled = false;
        skipped = false;
        const doc = await Order.findById(orderId).session(session);
        if (!doc) throw new ApiError(404, 'Order not found.');
        if (doc.status === 'cancelled') { wasCancelled = true; return doc; }
        if (onlyIfAwaitingPayment && !isAwaitingPayment(doc)) { skipped = true; return doc; }
        assertOrderTransition(doc, 'cancelled', role, cleanReason);

        const groups = doc.vendorItems || [];
        const hasDispatchedOrDelivered = groups.some((g) => ['shipped', 'delivered', 'returned'].includes(g.status));
        if (role === 'user' && hasDispatchedOrDelivered) {
            throw new ApiError(409, 'Cannot cancel full order after any seller has shipped or delivered.');
        }

        const activeGroups = groups.filter((g) => !['cancelled', 'delivered'].includes(g.status));
        const activeVendorIds = new Set(activeGroups.map((g) => String(g.vendorId)));
        const itemsToRestock = groups.length
            ? (doc.items || []).filter((i) => activeVendorIds.has(String(i.vendorId)))
            : doc.items || [];
        await restockItems(itemsToRestock, session);
        if (groups.length) {
            for (const vid of activeVendorIds) {
                await cancelCommissions(doc._id, vid, session);
            }
        } else {
            await cancelCommissions(doc._id, null, session);
        }
        await restoreCouponUsage(doc, session);

        const refundShare = groups.some((g) => g.status === 'delivered')
            ? round2(activeGroups.reduce((s, g) => s + vendorGroupShare(doc, g), 0))
            : undefined;

        setGroups(doc, (g) => (g.status === 'delivered' ? g : { ...g, status: 'cancelled', cancelReason: g.cancelReason || cleanReason }));
        const from = doc.status;
        doc.status = 'cancelled';
        doc.cancelledAt = new Date();
        doc.cancellationReason = cleanReason;
        if (clearIdempotency || onlyIfAwaitingPayment) {
            doc.idempotencyKey = undefined;
            doc.idempotencyScope = undefined;
        }
        recordHistory(doc, { from, to: 'cancelled', role, actorId, note: cleanReason });
        queueRefund(doc, { amount: refundShare, reason: cleanReason, role });
        await doc.save({ session });
        return doc;
    });

    if (wasCancelled || skipped) return order;
    const processedOrder = await processRefunds(order);
    await cancelBookedShipments(processedOrder);
    emitOrderRealtime(processedOrder, { event: onlyIfAwaitingPayment ? 'expired_unpaid' : 'cancelled' });
    if (notify) notifyCancelled(processedOrder, cleanReason, { exclude: role === 'user' ? ['user'] : [] }).catch(() => {});
    return processedOrder;
};

/**
 * A seller cancels (rejects) their part of the order. Restocks and refunds that part;
 * if it was the last active part the whole order becomes cancelled.
 */
// role: who is cancelling ('vendor' by default; 'admin' when an admin cancels a seller's part).
export const cancelVendorPart = async (orderId, vendorId, { actorId, reason, role = 'vendor' } = {}) => {
    const cleanReason = String(reason || '').trim();
    if (!cleanReason) throw new ApiError(400, 'Please give a reason for cancelling.');

    const result = await runInTransaction(async (session) => {
        const doc = await Order.findById(orderId).session(session);
        if (!doc) throw new ApiError(404, 'Order not found.');
        const group = (doc.vendorItems || []).find((g) => String(g.vendorId) === String(vendorId));
        if (!group) throw new ApiError(404, 'This order has no items from your store.');
        if (group.status === 'cancelled') return { doc, cancelDeliveryCode: null, alreadyCancelled: true };
        const canRecoverFailedCourier = group.status === 'shipped' && ['rto', 'failed', 'cancelled'].includes(group.shipment?.status);
        if (!['pending', 'processing'].includes(group.status) && !canRecoverFailedCourier) {
            throw new ApiError(409, 'You can only cancel before handing the parcel to the rider.');
        }

        if (group.shipment?.status !== 'failed') {
            await restockItems((doc.items || []).filter((i) => String(i.vendorId) === String(vendorId)), session);
        }
        await cancelCommissions(doc._id, vendorId, session);
        const share = vendorGroupShare(doc, group);
        const groupFrom = group.status;
        setGroups(doc, (g) => (String(g.vendorId) === String(vendorId) ? { ...g, status: 'cancelled', cancelReason: cleanReason } : g));
        recordHistory(doc, { scope: 'vendor', vendorId, from: groupFrom, to: 'cancelled', role, actorId, note: cleanReason });

        let cancelDeliveryCode = null;
        const from = doc.status;
        const derived = deriveOrderStatus(doc.vendorItems, from);
        if (derived !== from) {
            doc.status = derived;
            recordHistory(doc, { from, to: derived, role: 'system', note: derived === 'cancelled' ? 'Every seller cancelled' : 'Remaining sellers updated' });
            if (derived === 'cancelled') {
                doc.cancelledAt = new Date();
                doc.cancellationReason = cleanReason;
                await restoreCouponUsage(doc, session);
            }
            if (derived === 'shipped' && !usesPerGroupDeliveryOtp(doc)) {
                cancelDeliveryCode = enterOrderStatus(doc, derived);
            } else if (derived === 'shipped') {
                emailStatusChange(doc, 'shipped');
            }
        }
        // Whole order gone: refund everything left; otherwise just this seller's share.
        queueRefund(doc, { amount: doc.status === 'cancelled' ? undefined : share, reason: role === 'admin' ? `Cancelled by the marketplace: ${cleanReason}` : `Seller cancelled: ${cleanReason}`, vendorId, role });
        await doc.save({ session });
        return { doc, cancelDeliveryCode, alreadyCancelled: false };
    });

    const { doc: cancelledDoc, cancelDeliveryCode, alreadyCancelled } = result;
    if (alreadyCancelled) return cancelledDoc;
    if (cancelDeliveryCode) await sendDeliveryCodeEmail(cancelledDoc, cancelDeliveryCode);
    await processRefunds(cancelledDoc);
    await cancelBookedShipments(cancelledDoc, vendorId);
    emitOrderRealtime(cancelledDoc, { event: 'vendor_cancelled', vendorId });
    if (cancelledDoc.userId) {
        createNotification({
            recipientId: cancelledDoc.userId,
            recipientType: 'user',
            title: cancelledDoc.status === 'cancelled' ? 'Order cancelled' : 'Part of your order was cancelled',
            message: `${(cancelledDoc.vendorItems || []).find((g) => String(g.vendorId) === String(vendorId))?.vendorName || 'A seller'} cancelled their items in order ${cancelledDoc.orderId}. Any payment for them will be refunded.`,
            type: 'order',
            data: { orderId: String(cancelledDoc.orderId), status: cancelledDoc.status },
        }).catch(() => {});
    }
    const cancelledGroupRider = (cancelledDoc.vendorItems || []).find((g) => String(g.vendorId) === String(vendorId))?.deliveryBoyId;
    if (cancelledGroupRider) {
        createNotification({
            recipientId: cancelledGroupRider,
            recipientType: 'delivery',
            title: 'Delivery cancelled',
            message: `Order ${cancelledDoc.orderId} items assigned to you were cancelled.`,
            type: 'order',
            data: { orderId: String(cancelledDoc.orderId), status: 'cancelled' },
        }).catch(() => {});
    }
    return cancelledDoc;
};

/* ---------------- Payments ---------------- */

/**
 * Record a confirmed online payment. Paid orders stay `pending` (waiting for sellers to accept);
 * a payment that lands after the order expired is refunded straight away.
 */
export const recordPaymentCaptured = async (order, { paymentId, signature, source }) => {
    const next = order.downPaymentAmount > 0 ? 'partially_paid' : 'paid';
    const historyEntry = {
        scope: 'payment',
        from: order.paymentStatus || 'pending',
        to: next,
        actorRole: 'system',
        note: `Payment confirmed (${source})`,
        at: new Date(),
    };
    const updateSet = {
        paymentStatus: next,
        ...(paymentId ? { razorpayPaymentId: paymentId } : {}),
        ...(signature ? { razorpaySignature: signature } : {}),
        ...(order.paymentMethod === 'emi' ? { paymentMethod: 'emi' } : {}),
        ...(order.downPaymentAmount > 0 && order.emiDetails ? { 'emiDetails.emiStatus': 'approved' } : {}),
    };

    const captured = await Order.findOneAndUpdate(
        { _id: order._id, paymentStatus: { $in: ['pending', 'failed'] } },
        {
            $set: updateSet,
            $unset: { paymentExpiresAt: 1 },
            $push: { statusHistory: historyEntry },
        },
        { new: true },
    );

    if (!captured) {
        return (await Order.findById(order._id)) || order;
    }

    if (captured.status === 'cancelled') {
        queueRefund(captured, { reason: 'Payment arrived after the order was cancelled', role: 'system' });
        return processRefunds(captured);
    }

    announceNewOrder(captured);
    emitOrderRealtime(captured, { event: 'payment_captured' });
    return captured;
};

/* ---------------- Background job ---------------- */

let orderExpiryInterval = null;
let orderExpiryTimeout = null;
let orderExpiryRunning = false;

/** Cancel online orders whose payment window passed, releasing their stock. */
export const expireUnpaidOrders = async () => {
    if (orderExpiryRunning) return 0;
    orderExpiryRunning = true;
    let expired = 0;
    try {
        for (let batch = 0; batch < 10; batch += 1) {
            const now = new Date();
            const stale = await Order.find({
                ...AWAITING_PAYMENT_FILTER,
                status: 'pending',
                isDeleted: { $ne: true },
                $or: [
                    { paymentExpiresAt: { $lte: now } },
                    { paymentExpiresAt: { $exists: false }, createdAt: { $lte: new Date(now.getTime() - PAYMENT_WINDOW_MS) } },
                    { paymentExpiresAt: null, createdAt: { $lte: new Date(now.getTime() - PAYMENT_WINDOW_MS) } },
                ],
            }).select('_id orderId').limit(200).lean();

            if (!stale.length) break;
            for (const { _id, orderId } of stale) {
                try {
                    const res = await cancelOrder(_id, {
                        role: 'system',
                        reason: 'Payment not completed in time',
                        notify: true,
                        onlyIfAwaitingPayment: true,
                    });
                    if (res?.status === 'cancelled') expired += 1;
                } catch (err) {
                    console.error(`[order-expiry] ${orderId}: ${err.message}`);
                }
            }
            if (stale.length < 200) break;
        }
        if (expired) console.log(`[order-expiry] cancelled ${expired} unpaid order(s)`);
        return expired;
    } finally {
        orderExpiryRunning = false;
    }
};

export const startOrderJobs = () => {
    const run = () => expireUnpaidOrders().catch((err) => console.error('[order-expiry]', err.message));
    orderExpiryTimeout = setTimeout(run, 15 * 1000);
    orderExpiryTimeout.unref();
    orderExpiryInterval = setInterval(run, 5 * 60 * 1000);
    orderExpiryInterval.unref();
};

export const stopOrderJobs = () => {
    if (orderExpiryTimeout) { clearTimeout(orderExpiryTimeout); orderExpiryTimeout = null; }
    if (orderExpiryInterval) { clearInterval(orderExpiryInterval); orderExpiryInterval = null; }
};
