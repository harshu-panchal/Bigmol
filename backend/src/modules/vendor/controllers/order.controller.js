import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Order from '../../../models/Order.model.js';
import Commission from '../../../models/Commission.model.js';
import Settlement from '../../../models/Settlement.model.js';
import Vendor from '../../../models/Vendor.model.js';
import DeliveryBoy from '../../../models/DeliveryBoy.model.js';
import { getSettings } from '../../../services/settings.service.js';
import { loadSellerLines, summariseLines, payoutPreview, r2 } from '../../../services/sellerEarnings.service.js';
import mongoose from 'mongoose';
import crypto from 'crypto';
import { BANK_SELECT, bankSummary } from '../../../utils/fieldCrypto.js';
import { createNotification } from '../../../services/notification.service.js';
import {
    PAYMENT_CLEARED_FILTER, applyVendorStatus, applyManualVendorDeliveryCompletion, cancelVendorPart,
    deriveOrderStatus, hashDeliveryOtp, issueDeliveryCode, issueGroupDeliveryCode, issueSellerPickupCode,
    recordHistory, notifyDeliveryCode, usesPerGroupDeliveryOtp,
} from '../../../services/orderLifecycle.service.js';
import { bookShipment, syncOrderShipments } from '../../../services/shipment.service.js';
import { emitOrderRealtime } from '../../../services/realtime.service.js';

const RIDER_FIELDS = 'name phone email vehicleType vehicleNumber status isActive isAvailable vendorId avatar';
const populateOrderRiders = (query) =>
    query
        .populate('deliveryBoyId', RIDER_FIELDS)
        .populate('vendorItems.deliveryBoyId', RIDER_FIELDS);

const findVendorOrder = async (id, vendorId) => {
    const idFilter = [{ orderId: id }];
    if (mongoose.Types.ObjectId.isValid(id)) idFilter.push({ _id: id });
    const order = await Order.findOne({ $or: idFilter, 'vendorItems.vendorId': vendorId, isDeleted: { $ne: true } });
    if (!order) throw new ApiError(404, 'Order not found.');
    return order;
};

// POST /api/vendor/orders/:id/ship  { weight, length, breadth, height }
// Packed and ready: books the courier (Shiprocket), assigns an AWB and schedules pickup.
export const shipOrder = asyncHandler(async (req, res) => {
    const order = await findVendorOrder(req.params.id, req.user.id);
    const updated = await bookShipment(order, req.user.id, req.body, { actorId: req.user.id });
    res.status(200).json(new ApiResponse(200, sanitizeOrderForVendor(updated, req.user.id), 'Courier booked. Print the label and keep the parcel ready for pickup.'));
});

// POST /api/vendor/orders/:id/tracking/refresh
export const refreshTracking = asyncHandler(async (req, res) => {
    const order = await findVendorOrder(req.params.id, req.user.id);
    await syncOrderShipments(order, { force: true });
    res.status(200).json(new ApiResponse(200, sanitizeOrderForVendor(order, req.user.id), 'Tracking refreshed.'));
});

// GET /api/vendor/orders
export const getVendorOrders = asyncHandler(async (req, res) => {
    const { status, page = 1, limit = 20 } = req.query;
    const numericPage = Math.max(1, Number(page) || 1);
    const numericLimit = Math.min(100, Math.max(1, Number(limit) || 20));
    const skip = (numericPage - 1) * numericLimit;

    // Online orders that were never paid are not the seller's business.
    const filter = {
        ...(status
            ? { vendorItems: { $elemMatch: { vendorId: req.user.id, status } } }
            : { 'vendorItems.vendorId': req.user.id }),
        ...PAYMENT_CLEARED_FILTER,
        isDeleted: { $ne: true },
    };

    const [orders, total] = await Promise.all([
        populateOrderRiders(
            Order.find(filter).sort({ createdAt: -1 }).skip(skip).limit(numericLimit)
        ).lean(),
        Order.countDocuments(filter),
    ]);
    const sanitizedOrders = orders.map((o) => sanitizeOrderForVendor(o, req.user.id));
    res.status(200).json(new ApiResponse(200, { orders: sanitizedOrders, total, page: numericPage, pages: Math.ceil(total / numericLimit) }, 'Orders fetched.'));
});

const sanitizeOrderForVendor = (orderDoc, vendorId) => {
    const order = typeof orderDoc?.toObject === 'function' ? orderDoc.toObject() : { ...orderDoc };
    const vid = String(vendorId);
    order.items = (order.items || []).filter((it) => String(it?.vendorId || '') === vid);
    order.vendorItems = (order.vendorItems || [])
        .filter((vi) => String(vi?.vendorId || '') === vid)
        .map((vi) => {
            const {
                sellerPickupOtpHash,
                sellerPickupOtpExpiry,
                sellerPickupOtpSentAt,
                sellerPickupOtpAttempts,
                sellerPickupCode,
                deliveryOtpHash,
                deliveryOtpExpiry,
                deliveryOtpSentAt,
                deliveryOtpDebug,
                deliveryCode,
                deliveryOtpAttempts,
                ...rest
            } = vi;
            const canSeePickupCode = vi.status === 'processing'
                && (vi.riderAcceptance?.status === 'accepted' || (!vi.riderAcceptance?.status && (vi.deliveryBoyId || order.deliveryBoyId)));
            return {
                ...rest,
                ...(canSeePickupCode && sellerPickupCode ? { sellerPickupCode } : {}),
            };
        });
    return order;
};

// GET /api/vendor/orders/:id
export const getVendorOrderById = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const idFilter = [{ orderId: id }];
    if (mongoose.Types.ObjectId.isValid(id)) {
        idFilter.push({ _id: id });
    }

    const order = await populateOrderRiders(
        Order.findOne({
            $or: idFilter,
            'vendorItems.vendorId': req.user.id,
            ...PAYMENT_CLEARED_FILTER,
            isDeleted: { $ne: true },
        }).select('+vendorItems.sellerPickupCode')
    );
    if (!order) throw new ApiError(404, 'Order not found.');

    res.status(200).json(new ApiResponse(200, sanitizeOrderForVendor(order, req.user.id), 'Order fetched.'));
});

// POST /api/vendor/orders/:id/manual-delivery
// Seller assigns (or creates + assigns) a manual delivery boy; rider then accepts & verifies seller pickup OTP (unless dispatchNow: true).
export const sendManualDelivery = asyncHandler(async (req, res) => {
    const { deliveryBoyId, createNew, dispatchNow = false, note = '' } = req.body || {};
    const order = await findVendorOrder(req.params.id, req.user.id);
    const group = (order.vendorItems || []).find((vi) => String(vi.vendorId) === String(req.user.id));
    if (!group) throw new ApiError(404, 'This order has no items from your store.');

    const isRecoveringFailedCourier = group.status === 'shipped'
        && group.deliveryMethod !== 'manual'
        && ['rto', 'failed', 'cancelled'].includes(group.shipment?.status);
    if (group.status === 'pending') throw new ApiError(409, 'Accept the order before assigning manual delivery.');
    if (!['processing', 'shipped'].includes(group.status)) {
        throw new ApiError(409, `Your part of this order is already ${group.status}.`);
    }
    if (group.status === 'shipped' && group.deliveryMethod !== 'manual' && !isRecoveringFailedCourier) {
        throw new ApiError(409, 'This order is already shipped.');
    }
    if (group.shipment && !['cancelled', 'failed', 'rto'].includes(group.shipment.status)) {
        throw new ApiError(409, `Already booked with ${group.shipment.courierName || 'Shiprocket'} (AWB ${group.shipment.awb}).`);
    }
    if (order.deliveryBoyId) {
        const existingRootRider = await DeliveryBoy.findById(order.deliveryBoyId).select('vendorId name').lean();
        if (existingRootRider && (!existingRootRider.vendorId || String(existingRootRider.vendorId) !== String(req.user.id))) {
            throw new ApiError(409, `Marketplace delivery partner (${existingRootRider.name}) is already assigned to this order.`);
        }
    }

    let boy;
    if (createNew) {
        throw new ApiError(400, 'Add the delivery boy with driving licence and Aadhaar from Delivery Boys first, then assign them here.');
    } else {
        boy = await DeliveryBoy.findOne({ _id: deliveryBoyId, vendorId: req.user.id });
        if (!boy) throw new ApiError(404, 'Delivery boy not found in your store.');
        if (!boy.isActive || boy.applicationStatus !== 'approved') {
            throw new ApiError(400, `${boy.name} is inactive. Activate them before assigning.`);
        }
    }

    const previousRiderId = group.deliveryBoyId ? String(group.deliveryBoyId) : '';
    const isReassigned = Boolean(previousRiderId && previousRiderId !== String(boy._id));
    const now = new Date();

    group.deliveryMethod = 'manual';
    if (isRecoveringFailedCourier && !dispatchNow) {
        group.status = 'processing';
        const derived = deriveOrderStatus(order.vendorItems, order.status);
        if (derived !== order.status) order.status = derived;
    }
    group.deliveryBoyId = boy._id;
    group.riderAcceptance = dispatchNow
        ? { status: 'accepted', respondedAt: now }
        : { status: 'pending', respondedAt: undefined, rejectionReason: undefined };
    group.sellerPickupOtpHash = undefined;
    group.sellerPickupOtpExpiry = undefined;
    group.sellerPickupOtpSentAt = undefined;
    group.sellerPickupCode = undefined;
    group.sellerPickupOtpAttempts = 0;
    group.sellerPickupVerifiedAt = dispatchNow ? now : undefined;
    group.manualDelivery = {
        deliveryBoyName: boy.name,
        deliveryBoyPhone: boy.phone,
        vehicleType: boy.vehicleType || '',
        vehicleNumber: boy.vehicleNumber || '',
        note: String(note || '').trim(),
        assignedAt: group.manualDelivery?.assignedAt || now,
        dispatchedAt: dispatchNow ? (group.manualDelivery?.dispatchedAt || now) : group.manualDelivery?.dispatchedAt,
    };

    // Sync root order.deliveryBoyId for single-vendor orders or when all active vendor groups share this rider.
    const activeOtherGroups = (order.vendorItems || []).filter(
        (g) => String(g.vendorId) !== String(req.user.id) && g.status !== 'cancelled'
    );
    const canSyncRoot = activeOtherGroups.length === 0 || activeOtherGroups.every((g) => String(g.deliveryBoyId || '') === String(boy._id));
    if (canSyncRoot && (!order.deliveryBoyId || previousRiderId === String(order.deliveryBoyId))) {
        order.deliveryBoyId = boy._id;
        order.riderAcceptance = dispatchNow
            ? { status: 'accepted', respondedAt: now }
            : { status: 'pending', respondedAt: undefined, rejectionReason: undefined };
    }

    recordHistory(order, {
        scope: 'delivery',
        vendorId: req.user.id,
        to: isReassigned ? 'rider_reassigned' : 'rider_assigned',
        role: 'vendor',
        actorId: req.user.id,
        note: `Manual delivery: ${boy.name} (${boy.phone})`,
    });

    let deliveryCode = null;
    if (dispatchNow && group.status === 'processing') {
        const resStatus = applyVendorStatus(order, req.user.id, 'shipped', {
            actorId: req.user.id,
            note: note ? `Manual delivery via ${boy.name}: ${note}` : `Manual delivery via ${boy.name}`,
        });
        deliveryCode = resStatus.deliveryCode;
    }

    await order.save();
    emitOrderRealtime(order, {
        event: dispatchNow ? 'manual_delivery_dispatched' : 'manual_delivery_assigned',
        vendorId: req.user.id,
        extraRiderIds: isReassigned ? [previousRiderId] : [],
    });
    if (deliveryCode) await notifyDeliveryCode(order, deliveryCode);

    const tasks = [
        createNotification({
            recipientId: boy._id,
            recipientType: 'delivery',
            title: isReassigned ? 'Delivery reassigned to you' : 'New manual delivery assigned',
            message: `Order ${order.orderId} has been assigned to you${dispatchNow ? ' for delivery' : ' for pickup'}.`,
            type: 'order',
            data: { orderId: String(order.orderId), status: String(group.status) },
        }),
    ];
    if (order.userId) {
        tasks.push(
            createNotification({
                recipientId: order.userId,
                recipientType: 'user',
                title: dispatchNow ? 'Out for manual delivery' : 'Delivery partner assigned',
                message: dispatchNow
                    ? `Order ${order.orderId} is out for delivery with ${boy.name} (${boy.phone}).`
                    : `${boy.name} (${boy.phone}) was assigned to deliver your items from order ${order.orderId}.`,
                type: 'order',
                data: { orderId: String(order.orderId), status: String(order.status) },
            })
        );
    }
    await Promise.allSettled(tasks);

    const populated = await populateOrderRiders(Order.findById(order._id).select('+vendorItems.sellerPickupCode'));
    res.status(200).json(new ApiResponse(200, {
        order: sanitizeOrderForVendor(populated, req.user.id),
        deliveryBoy: {
            id: boy._id,
            name: boy.name,
            phone: boy.phone,
            email: boy.email,
            vehicleType: boy.vehicleType,
            vehicleNumber: boy.vehicleNumber,
        },
    }, dispatchNow ? 'Manual delivery dispatched.' : 'Delivery boy assigned. Waiting for delivery boy acceptance.'));
});

// POST /api/vendor/orders/:id/manual-delivery/resend-pickup-otp
export const resendSellerPickupOtpForVendor = asyncHandler(async (req, res) => {
    const idFilter = [{ orderId: req.params.id }];
    if (mongoose.Types.ObjectId.isValid(req.params.id)) idFilter.push({ _id: req.params.id });
    let order = await Order.findOne({ $or: idFilter, 'vendorItems.vendorId': req.user.id, isDeleted: { $ne: true } })
        .select('+vendorItems.sellerPickupOtpHash +vendorItems.sellerPickupOtpExpiry +vendorItems.sellerPickupOtpSentAt +vendorItems.sellerPickupCode +vendorItems.sellerPickupOtpAttempts');
    if (!order) throw new ApiError(404, 'Order not found.');

    const group = (order.vendorItems || []).find((vi) => String(vi.vendorId) === String(req.user.id));
    if (!group) throw new ApiError(404, 'This order has no items from your store.');
    if (group.status !== 'processing') {
        throw new ApiError(409, 'Pickup code is only needed while order is awaiting rider pickup.');
    }
    const isAcceptedByRider = group.riderAcceptance?.status === 'accepted'
        || (!group.riderAcceptance?.status && (group.deliveryBoyId || (order.deliveryBoyId && order.riderAcceptance?.status !== 'pending')));
    if (!isAcceptedByRider) {
        throw new ApiError(409, 'Waiting for delivery partner to accept the order first.');
    }
    if (group.sellerPickupOtpSentAt && new Date(group.sellerPickupOtpSentAt).getTime() + 60 * 1000 > Date.now()) {
        throw new ApiError(429, 'Please wait a minute before regenerating the pickup code.');
    }

    const code = issueSellerPickupCode(group);
    await order.save();
    emitOrderRealtime(order, { event: 'seller_pickup_otp_resent', vendorId: req.user.id });

    res.status(200).json(new ApiResponse(200, { sellerPickupCode: code }, 'New seller pickup OTP generated.'));
});

// POST /api/vendor/orders/:id/manual-delivery/resend-otp
export const resendManualDeliveryOtp = asyncHandler(async (req, res) => {
    const idFilter = [{ orderId: req.params.id }];
    if (mongoose.Types.ObjectId.isValid(req.params.id)) idFilter.push({ _id: req.params.id });
    let order = await Order.findOne({ $or: idFilter, 'vendorItems.vendorId': req.user.id, isDeleted: { $ne: true } })
        .select('+deliveryOtpHash +deliveryOtpSentAt +vendorItems.deliveryOtpHash +vendorItems.deliveryOtpSentAt');
    if (!order) throw new ApiError(404, 'Order not found.');
    const group = (order.vendorItems || []).find((vi) => String(vi.vendorId) === String(req.user.id));
    if (!group || group.deliveryMethod !== 'manual') {
        throw new ApiError(409, 'Manual delivery is not active for your items.');
    }
    if (group.status !== 'shipped') {
        throw new ApiError(409, 'Delivery code can only be resent after manual delivery is dispatched.');
    }
    const useGroupOtp = Boolean(group.deliveryOtpHash) || usesPerGroupDeliveryOtp(order);
    const lastSent = useGroupOtp ? group.deliveryOtpSentAt : order.deliveryOtpSentAt;
    if (lastSent && new Date(lastSent).getTime() + 60 * 1000 > Date.now()) {
        throw new ApiError(429, 'Please wait a minute before resending the delivery code.');
    }

    const code = useGroupOtp ? issueGroupDeliveryCode(group) : issueDeliveryCode(order);
    await order.save();
    emitOrderRealtime(order, { event: 'delivery_otp_resent', vendorId: req.user.id });
    await notifyDeliveryCode(order, code);
    res.status(200).json(new ApiResponse(200, null, 'New delivery code sent to the customer in the app.'));
});

// POST /api/vendor/orders/:id/manual-delivery/complete
export const completeManualDelivery = asyncHandler(async (req, res) => {
    const { otp, note } = req.body || {};
    const idFilter = [{ orderId: req.params.id }];
    if (mongoose.Types.ObjectId.isValid(req.params.id)) idFilter.push({ _id: req.params.id });

    let order = await Order.findOne({ $or: idFilter, 'vendorItems.vendorId': req.user.id, isDeleted: { $ne: true } })
        .select(
            '+deliveryOtpHash +deliveryOtpExpiry +deliveryOtpSentAt +deliveryOtpAttempts +deliveryOtpDebug ' +
            '+vendorItems.deliveryOtpHash +vendorItems.deliveryOtpExpiry +vendorItems.deliveryOtpSentAt +vendorItems.deliveryOtpAttempts +vendorItems.deliveryOtpDebug'
        );
    if (!order) throw new ApiError(404, 'Order not found.');

    const group = (order.vendorItems || []).find((vi) => String(vi.vendorId) === String(req.user.id));
    if (!group || group.deliveryMethod !== 'manual') {
        throw new ApiError(409, 'Only manual delivery orders can be completed here.');
    }
    if (group.status === 'delivered') {
        const fresh = await populateOrderRiders(Order.findById(order._id));
        return res.status(200).json(new ApiResponse(200, sanitizeOrderForVendor(fresh, req.user.id), 'Already delivered.'));
    }
    if (group.status !== 'shipped') {
        throw new ApiError(409, 'Dispatch the manual delivery before completing it.');
    }

    const normalizedOtp = String(otp || '').trim();
    if (!/^\d{6}$/.test(normalizedOtp)) {
        throw new ApiError(400, 'Customer 6-digit delivery code is required.');
    }
    const useGroupOtp = Boolean(group.deliveryOtpHash);
    const otpHash = useGroupOtp ? group.deliveryOtpHash : order.deliveryOtpHash;
    const otpExpiry = useGroupOtp ? group.deliveryOtpExpiry : order.deliveryOtpExpiry;
    const attempts = Number((useGroupOtp ? group.deliveryOtpAttempts : order.deliveryOtpAttempts) || 0);

    if (!otpHash || !otpExpiry) {
        throw new ApiError(400, 'No delivery code found for this order. Click "Resend code" first.');
    }
    if (otpExpiry < new Date()) {
        throw new ApiError(400, 'Delivery code expired. Click "Resend code".');
    }
    const safeHashEqual = (a, b) => {
        const ba = Buffer.from(String(a || ''), 'utf8');
        const bb = Buffer.from(String(b || ''), 'utf8');
        return ba.length > 0 && ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
    };

    const bumped = useGroupOtp
        ? await Order.findOneAndUpdate(
            {
                _id: order._id,
                vendorItems: {
                    $elemMatch: {
                        vendorId: group.vendorId,
                        $or: [{ deliveryOtpAttempts: { $lt: 5 } }, { deliveryOtpAttempts: { $exists: false } }],
                    },
                },
            },
            { $inc: { 'vendorItems.$[g].deliveryOtpAttempts': 1 } },
            {
                new: true,
                arrayFilters: [{
                    'g.vendorId': group.vendorId,
                    $or: [{ 'g.deliveryOtpAttempts': { $lt: 5 } }, { 'g.deliveryOtpAttempts': { $exists: false } }],
                }],
            },
        )
        : await Order.findOneAndUpdate(
            {
                _id: order._id,
                $or: [{ deliveryOtpAttempts: { $lt: 5 } }, { deliveryOtpAttempts: { $exists: false } }],
            },
            { $inc: { deliveryOtpAttempts: 1 } },
            { new: true },
        );

    if (!bumped) {
        throw new ApiError(429, 'Too many wrong codes. Click "Resend code" to generate a new one.');
    }
    const bumpedGroup = (bumped.vendorItems || []).find((g) => String(g.vendorId) === String(req.user.id));
    const freshHash = useGroupOtp ? bumpedGroup?.deliveryOtpHash : bumped.deliveryOtpHash;
    if (!safeHashEqual(freshHash, hashDeliveryOtp(normalizedOtp))) {
        throw new ApiError(400, 'Invalid delivery code.');
    }
    order = bumped;

    applyManualVendorDeliveryCompletion(order, req.user.id, { actorId: req.user.id, note });
    await order.save();
    emitOrderRealtime(order, { event: 'delivered', vendorId: req.user.id });

    if (group.deliveryBoyId) {
        await DeliveryBoy.findByIdAndUpdate(group.deliveryBoyId, { $inc: { totalDeliveries: 1 } });
    }

    const tasks = [];
    if (order.userId) {
        tasks.push(createNotification({
            recipientId: order.userId,
            recipientType: 'user',
            title: 'Order delivered',
            message: `Your items from order ${order.orderId} have been delivered.`,
            type: 'order',
            data: { orderId: String(order.orderId), status: String(order.status) },
        }));
    }
    if (group.deliveryBoyId) {
        tasks.push(createNotification({
            recipientId: group.deliveryBoyId,
            recipientType: 'delivery',
            title: 'Delivery completed',
            message: `Order ${order.orderId} was marked delivered by the seller.`,
            type: 'order',
            data: { orderId: String(order.orderId), status: String(order.status) },
        }));
    }
    await Promise.allSettled(tasks);

    const fresh = await populateOrderRiders(Order.findById(order._id));
    res.status(200).json(new ApiResponse(200, sanitizeOrderForVendor(fresh, req.user.id), 'Manual delivery marked as delivered.'));
});

// PATCH /api/vendor/orders/:id/status
// Seller moves: pending → processing (accept) → shipped (handed to rider), or cancel with a reason.
export const updateOrderStatus = asyncHandler(async (req, res) => {
    const { status, reason } = req.body;
    const allowed = ['processing', 'shipped', 'cancelled'];
    if (!allowed.includes(status)) {
        throw new ApiError(400, `Sellers can set: ${allowed.join(', ')}. Delivery is confirmed by the rider with the customer's code.`);
    }

    const { id } = req.params;
    const idFilter = [{ orderId: id }];
    if (mongoose.Types.ObjectId.isValid(id)) {
        idFilter.push({ _id: id });
    }

    let order = await Order.findOne({
        $or: idFilter,
        'vendorItems.vendorId': req.user.id,
        isDeleted: { $ne: true },
    });
    if (!order) throw new ApiError(404, 'Order not found.');

    if (status === 'cancelled') {
        order = await cancelVendorPart(order._id, req.user.id, { actorId: req.user.id, reason });
        return res.status(200).json(new ApiResponse(200, sanitizeOrderForVendor(order, req.user.id), 'Your part of the order was cancelled.'));
    }

    // Manual handover is only for local/manual riders; courier orders move by tracking updates.
    const vendorGroup = (order.vendorItems || []).find((vi) => String(vi.vendorId) === String(req.user.id));
    const hasAssignedRider = Boolean(order.deliveryBoyId || vendorGroup?.deliveryBoyId || vendorGroup?.deliveryMethod === 'manual');
    if (status === 'shipped' && !hasAssignedRider) {
        throw new ApiError(409, 'Choose Shiprocket ("Book courier") or assign a Manual Delivery boy before marking as shipped.');
    }

    const { changed, deliveryCode } = applyVendorStatus(order, req.user.id, status, { actorId: req.user.id, note: reason });
    if (!changed) return res.status(200).json(new ApiResponse(200, sanitizeOrderForVendor(order, req.user.id), `Already ${status}.`));
    await order.save();
    emitOrderRealtime(order, { event: 'vendor_status_updated', vendorId: req.user.id });
    if (deliveryCode) await notifyDeliveryCode(order, deliveryCode);

    const notificationTasks = [];
    if (order.userId) {
        notificationTasks.push(
            createNotification({
                recipientId: order.userId,
                recipientType: 'user',
                title: status === 'processing' ? 'Seller accepted your order' : 'Your items are with the delivery partner',
                message: status === 'processing'
                    ? `The seller is preparing items from order ${order.orderId}.`
                    : `Items from order ${order.orderId} were handed to the delivery partner.`,
                type: 'order',
                data: {
                    orderId: String(order.orderId || order._id),
                    status: String(status),
                    scope: 'vendor_item',
                },
            })
        );
    }

    notificationTasks.push(
        createNotification({
            recipientId: req.user.id,
            recipientType: 'vendor',
            title: 'Order status updated',
            message: `Order ${order.orderId || order._id} moved to ${status}.`,
            type: 'order',
            data: {
                orderId: String(order.orderId || order._id),
                status: String(status),
            },
        })
    );

    await Promise.allSettled(notificationTasks);

    res.status(200).json(new ApiResponse(200, sanitizeOrderForVendor(order, req.user.id), 'Order status updated.'));
});

// GET /api/vendor/earnings
// GET /api/vendor/earnings?from=&to=
// Balances (ready / on hold / paid), every earnings line with its stage, and payouts.
export const getEarnings = asyncHandler(async (req, res) => {
    const vendorId = req.user.id;
    const parse = (v, endOfDay) => {
        if (!v) return null;
        const d = new Date(endOfDay ? `${String(v).slice(0, 10)}T23:59:59.999` : v);
        return Number.isNaN(d.getTime()) ? null : d;
    };
    const from = parse(req.query.from);
    const to = parse(req.query.to, true);

    const [allLines, settlements, vendor, settings] = await Promise.all([
        loadSellerLines(vendorId),
        Settlement.find({ vendorId }).sort({ createdAt: -1 }).limit(500).lean(),
        Vendor.findById(vendorId).select(BANK_SELECT).lean(),
        getSettings(),
    ]);

    // Balances are always all-time; the list follows the date filter.
    const summary = summariseLines(allLines);
    const inRange = (d) => (!from || new Date(d) >= from) && (!to || new Date(d) <= to);
    const lines = allLines.filter((l) => inRange(l.date)).slice(0, 2000);
    const ready = allLines.filter((l) => l.stage === 'ready');

    res.status(200).json(new ApiResponse(200, {
        summary,
        nextPayout: await payoutPreview(ready),
        lines,
        periodTotals: {
            sales: r2(lines.filter((l) => l.stage !== 'cancelled').reduce((s, l) => s + l.grossSales, 0)),
            commission: r2(lines.filter((l) => l.stage !== 'cancelled').reduce((s, l) => s + l.commission, 0)),
            earnings: r2(lines.filter((l) => l.stage !== 'cancelled').reduce((s, l) => s + l.earnings, 0)),
            paidOut: r2(settlements.filter((s) => inRange(s.createdAt)).reduce((t, s) => t + Number(s.amount || 0), 0)),
        },
        settlements: settlements.map((s) => ({
            id: String(s._id),
            date: s.createdAt,
            amount: r2(s.amount),
            orderCount: s.orderCount || (s.commissionIds || []).length,
            grossSales: r2(s.grossSales),
            commission: r2(s.commission),
            earnings: r2(s.earnings || s.amount),
            gstOnCommission: r2(s.gstOnCommission),
            tcs: r2(s.tcs),
            tds: r2(s.tds),
            paymentMethod: s.paymentMethod,
            transactionId: s.transactionId || '',
            notes: s.notes || '',
            bankLast4: s.bankSnapshot?.accountLast4 || '',
            status: s.status,
        })),
        bank: bankSummary(vendor),
        returnWindowDays: Number(settings.orders.returnWindowDays ?? 7),
    }, 'Earnings fetched.'));
});
