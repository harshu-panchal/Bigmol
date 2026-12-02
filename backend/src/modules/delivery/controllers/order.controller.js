import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Order from '../../../models/Order.model.js';
import ReturnRequest from '../../../models/ReturnRequest.model.js';
import DeliveryBoy from '../../../models/DeliveryBoy.model.js';
import Vendor from '../../../models/Vendor.model.js';
import PickupLocation from '../../../models/PickupLocation.model.js';
import Admin from '../../../models/Admin.model.js';
import mongoose from 'mongoose';
import crypto from 'crypto';
import { sendEmail } from '../../../services/email.service.js';
import { createNotification } from '../../../services/notification.service.js';

import {
    applyDeliveryProgress, hashDeliveryOtp, issueDeliveryCode, issueSellerPickupCode,
    respondToDeliveryAssignment, sendDeliveryCodeEmail, sendSellerPickupCodeEmail,
    verifySellerPickupAndShip,
} from '../../../services/orderLifecycle.service.js';

const DELIVERY_OTP_MAX_ATTEMPTS = 5;
const DELIVERY_OTP_RESEND_COOLDOWN_MS = 60 * 1000;
const IS_PRODUCTION = String(process.env.NODE_ENV || '').toLowerCase() === 'production';

// Used for return-pickup codes.
const generateDeliveryOtp = () => String(crypto.randomInt(100000, 1000000));

const riderMatch = (riderId) => ({
    $or: [
        { deliveryBoyId: riderId },
        { 'vendorItems.deliveryBoyId': riderId },
    ],
});

const riderGroupsForOrder = (order, riderId) => {
    const idStr = String(riderId);
    const matched = (order?.vendorItems || []).filter((g) => String(g?.deliveryBoyId || '') === idStr);
    if (matched.length > 0) return matched;
    if (String(order?.deliveryBoyId || '') === idStr) return order?.vendorItems || [];
    return [];
};

const riderPartStatus = (order, riderId) => {
    const idStr = String(riderId);
    const groups = (order?.vendorItems || []).filter((g) => String(g?.deliveryBoyId || '') === idStr);
    if (!groups.length) return String(order?.status || 'pending');
    const active = groups.filter((g) => g.status !== 'cancelled');
    if (!active.length) return 'cancelled';
    if (active.every((g) => g.status === 'delivered')) return 'delivered';
    if (active.every((g) => ['shipped', 'delivered'].includes(g.status))) return 'shipped';
    if (active.some((g) => ['processing', 'shipped', 'delivered'].includes(g.status))) return 'processing';
    return active[0].status || String(order?.status || 'pending');
};

const riderAssignmentStatus = (order, riderId) => {
    const idStr = String(riderId);
    const assigned = (order?.vendorItems || []).filter((g) => String(g?.deliveryBoyId || '') === idStr);
    if (assigned.length > 0) {
        const active = assigned.filter((g) => !['cancelled', 'delivered'].includes(g.status));
        if (active.some((g) => g?.riderAcceptance?.status === 'pending')) return 'pending';
        if (active.some((g) => g?.riderAcceptance?.status === 'accepted')) return 'accepted';
        return assigned[0]?.riderAcceptance?.status || 'accepted';
    }
    return order?.riderAcceptance?.status || 'accepted';
};

const loadPickupMap = async (orders = []) => {
    const vendorIds = [
        ...new Set(
            orders.flatMap((o) => (o.vendorItems || []).map((g) => String(g?.vendorId || '')).filter(Boolean))
        ),
    ];
    if (!vendorIds.length) return new Map();
    const [vendors, locations] = await Promise.all([
        Vendor.find({ _id: { $in: vendorIds } }).select('name storeName phone address').lean(),
        PickupLocation.find({ vendorId: { $in: vendorIds }, isActive: { $ne: false } })
            .sort({ isDefault: -1, createdAt: 1 })
            .lean(),
    ]);
    const locByVendor = new Map();
    for (const loc of locations) {
        const vid = String(loc.vendorId);
        if (!locByVendor.has(vid)) locByVendor.set(vid, loc);
    }
    const map = new Map();
    for (const v of vendors) {
        const vid = String(v._id);
        const loc = locByVendor.get(vid);
        const addrObj = loc
            ? { address: loc.address, city: loc.city, state: loc.state, zipCode: loc.zipCode, phone: loc.phone || v.phone }
            : { address: v.address?.street, city: v.address?.city, state: v.address?.state, zipCode: v.address?.zipCode, phone: v.phone };
        const addressLine = [addrObj.address, addrObj.city, addrObj.state, addrObj.zipCode].filter(Boolean).join(', ');
        map.set(vid, {
            vendorId: vid,
            vendorName: v.storeName || v.name || 'Seller',
            phone: addrObj.phone || '',
            address: addressLine,
        });
    }
    return map;
};

const sanitizeGroupForRider = (g) => {
    const {
        sellerPickupOtpHash,
        sellerPickupOtpExpiry,
        sellerPickupOtpSentAt,
        sellerPickupCode,
        sellerPickupOtpAttempts,
        ...safe
    } = g;
    return safe;
};

const formatOrderForRider = (orderDoc, riderId, pickupMap = new Map()) => {
    const raw = typeof orderDoc?.toObject === 'function' ? orderDoc.toObject() : { ...orderDoc };
    const {
        deliveryOtpHash,
        deliveryOtpExpiry,
        deliveryOtpSentAt,
        deliveryOtpDebug,
        deliveryCode,
        deliveryOtpAttempts,
        ...order
    } = raw;

    const idStr = String(riderId);
    const groups = (order.vendorItems || []).filter((g) => String(g?.deliveryBoyId || '') === idStr);
    const riderGroups = riderGroupsForOrder(order, idStr);
    const assignmentStatus = riderAssignmentStatus(order, idStr);
    const pickupContacts = riderGroups
        .filter((g) => g.status !== 'cancelled')
        .map((g) => {
            const vid = String(g.vendorId || '');
            const info = pickupMap.get(vid) || {};
            return {
                vendorId: vid,
                vendorName: g.vendorName || info.vendorName || 'Seller',
                phone: info.phone || '',
                address: info.address || '',
                status: g.status,
                sellerPickupVerifiedAt: g.sellerPickupVerifiedAt || null,
            };
        });

    const sanitizedVendorItems = (order.vendorItems || []).map(sanitizeGroupForRider);
    const requiresSellerPickupOtp = riderGroups.some(
        (g) => ['pending', 'processing'].includes(String(g.status || 'pending')) && !g.sellerPickupVerifiedAt
    );

    if (groups.length > 0 && groups.length < (order.vendorItems || []).length) {
        const items = groups.flatMap((g) => g.items || []);
        const subtotal = groups.reduce((s, g) => s + Number(g.subtotal || 0), 0);
        const shipping = groups.reduce((s, g) => s + Number(g.shipping || 0), 0);
        const codCharge = groups.reduce((s, g) => s + Number(g.codCharge || 0), 0);
        const rawVendorTax = groups.reduce((s, g) => s + Number(g.tax || 0), 0);
        const expectedWithoutAddedTax =
            Number(order.subtotal || 0) -
            Number(order.discount || 0) +
            Number(order.shipping || 0) +
            Number(order.codCharge || 0);
        const taxWasExclusive = Number(order.total || 0) - expectedWithoutAddedTax > 0.05;
        const taxAdded = taxWasExclusive ? rawVendorTax : 0;
        const orderSub = Number(order.subtotal || 0);
        const discountShare = orderSub > 0 ? (Number(order.discount || 0) * subtotal) / orderSub : 0;
        return {
            ...order,
            vendorItems: sanitizedVendorItems.filter((vi) => String(vi.vendorId) === idStr || String(vi.deliveryBoyId || '') === idStr),
            status: riderPartStatus(order, idStr),
            assignmentStatus,
            pickupContacts,
            requiresSellerPickupOtp,
            items,
            total: Math.round(Math.max(0, subtotal - discountShare + shipping + codCharge + taxAdded) * 100) / 100,
            shipping,
            isVendorScopedDelivery: true,
        };
    }
    return {
        ...order,
        vendorItems: sanitizedVendorItems,
        status: riderPartStatus(order, idStr),
        assignmentStatus,
        pickupContacts,
        requiresSellerPickupOtp,
    };
};

// GET /api/delivery/orders
export const getAssignedOrders = asyncHandler(async (req, res) => {
    const { status, page, limit } = req.query;
    const riderId = req.user.id;
    const filter = { ...riderMatch(riderId), isDeleted: { $ne: true } };

    const allAssigned = await Order.find(filter).sort({ createdAt: -1 }).lean();
    const pickupMap = await loadPickupMap(allAssigned);
    const scoped = allAssigned.map((o) => formatOrderForRider(o, riderId, pickupMap));
    const filtered = status === 'pending_acceptance'
        ? scoped.filter((o) => o.assignmentStatus === 'pending' && ['pending', 'processing'].includes(o.status))
        : status === 'open'
            ? scoped.filter((o) => o.assignmentStatus === 'accepted' && ['pending', 'processing'].includes(o.status))
            : (status && status !== 'all')
                ? scoped.filter((o) => o.status === status)
                : scoped;

    const hasPaginationParams = page !== undefined || limit !== undefined;
    if (!hasPaginationParams) {
        return res.status(200).json(new ApiResponse(200, filtered, 'Assigned orders fetched.'));
    }

    const numericPage = Math.max(1, Number(page) || 1);
    const requestedLimit = Number(limit) || 20;
    const numericLimit = Math.min(Math.max(1, requestedLimit), 100);
    const skip = (numericPage - 1) * numericLimit;
    const total = filtered.length;
    const orders = filtered.slice(skip, skip + numericLimit);

    return res.status(200).json(
        new ApiResponse(
            200,
            {
                orders,
                pagination: {
                    total,
                    page: numericPage,
                    limit: numericLimit,
                    pages: Math.ceil(total / numericLimit) || 1,
                },
            },
            'Assigned orders fetched.'
        )
    );
});

const ORDER_METRICS_SELECT =
    'orderId status total subtotal shipping paymentMethod isCashSettled deliveredAt updatedAt createdAt deliveryBoyId riderAcceptance vendorItems.vendorId vendorItems.vendorName vendorItems.deliveryBoyId vendorItems.status vendorItems.subtotal vendorItems.shipping vendorItems.codCharge vendorItems.riderAcceptance vendorItems.sellerPickupVerifiedAt';

// GET /api/delivery/orders/dashboard-summary
export const getDashboardSummary = asyncHandler(async (req, res) => {
    const deliveryBoyId = req.user.id;
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const baseFilter = { ...riderMatch(deliveryBoyId), isDeleted: { $ne: true } };

    const [metricRows, recentRaw] = await Promise.all([
        Order.find(baseFilter).select(ORDER_METRICS_SELECT).sort({ createdAt: -1 }).lean(),
        Order.find(baseFilter).sort({ createdAt: -1 }).limit(3).lean(),
    ]);

    const scopedMetrics = metricRows.map((o) => formatOrderForRider(o, deliveryBoyId));
    const countByStatus = {};
    let completedToday = 0;
    let earnings = 0;
    let cashInHand = 0;
    let pendingAcceptanceCount = 0;

    for (const o of scopedMetrics) {
        const st = String(o.status || 'pending');
        countByStatus[st] = (countByStatus[st] || 0) + 1;
        if (o.assignmentStatus === 'pending' && ['pending', 'processing'].includes(st)) {
            pendingAcceptanceCount += 1;
        }
        if (st === 'delivered') {
            earnings += Number(o.shipping || 0);
            const doneAt = o.deliveredAt || o.updatedAt;
            if (doneAt && new Date(doneAt) >= todayStart) completedToday += 1;
            if (['cod', 'cash'].includes(o.paymentMethod) && !o.isCashSettled) {
                cashInHand += Number(o.total || 0);
            }
        }
    }

    const pickupMap = await loadPickupMap(recentRaw);
    const recentOrders = recentRaw.map((o) => formatOrderForRider(o, deliveryBoyId, pickupMap));

    const summary = {
        totalOrders: scopedMetrics.length,
        completedToday,
        openOrders:
            Number(countByStatus.pending || 0) +
            Number(countByStatus.processing || 0) +
            Number(countByStatus.shipped || 0),
        pendingAcceptanceCount,
        earnings: Math.round(earnings * 100) / 100,
        cashInHand: Math.round(cashInHand * 100) / 100,
        recentOrders,
    };

    return res.status(200).json(new ApiResponse(200, summary, 'Dashboard summary fetched.'));
});

// GET /api/delivery/orders/profile-summary
export const getProfileSummary = asyncHandler(async (req, res) => {
    const deliveryBoyId = req.user.id;
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const rawOrders = await Order.find({
        ...riderMatch(deliveryBoyId),
        isDeleted: { $ne: true },
    }).select(ORDER_METRICS_SELECT).lean();
    const scoped = rawOrders.map((o) => formatOrderForRider(o, deliveryBoyId));
    const delivered = scoped.filter((o) => o.status === 'delivered');
    const completedToday = delivered.filter((o) => {
        const doneAt = o.deliveredAt || o.updatedAt;
        return doneAt && new Date(doneAt) >= todayStart;
    }).length;
    const earnings = delivered.reduce((s, o) => s + Number(o.shipping || 0), 0);

    return res.status(200).json(
        new ApiResponse(
            200,
            {
                totalDeliveries: delivered.length,
                completedToday,
                earnings: Math.round(earnings * 100) / 100,
            },
            'Profile summary fetched.'
        )
    );
});

// GET /api/delivery/orders/:id
export const getOrderDetail = asyncHandler(async (req, res) => {
    const idOr = [{ orderId: req.params.id }];
    if (mongoose.isValidObjectId(req.params.id)) {
        idOr.push({ _id: req.params.id });
    }
    const query = {
        $and: [
            riderMatch(req.user.id),
            { $or: idOr },
            { isDeleted: { $ne: true } },
        ],
    };

    const order = await Order.findOne(query);
    if (!order) throw new ApiError(404, 'Order not found.');
    const pickupMap = await loadPickupMap([order]);
    res.status(200).json(new ApiResponse(200, formatOrderForRider(order, req.user.id, pickupMap), 'Order detail fetched.'));
});

// PATCH /api/delivery/orders/:id/respond
export const respondOrder = asyncHandler(async (req, res) => {
    const { action, reason } = req.body || {};
    const idOr = [{ orderId: req.params.id }];
    if (mongoose.isValidObjectId(req.params.id)) {
        idOr.push({ _id: req.params.id });
    }
    const query = {
        $and: [
            riderMatch(req.user.id),
            { $or: idOr },
            { isDeleted: { $ne: true } },
        ],
    };

    const order = await Order.findOne(query).select(
        '+vendorItems.sellerPickupOtpHash +vendorItems.sellerPickupOtpExpiry +vendorItems.sellerPickupOtpSentAt +vendorItems.sellerPickupCode +vendorItems.sellerPickupOtpAttempts'
    );
    if (!order) throw new ApiError(404, 'Order not found.');

    const result = respondToDeliveryAssignment(order, req.user.id, { action, reason, actorId: req.user.id });
    await order.save();

    if (result.changed) {
        const rider = await DeliveryBoy.findById(req.user.id).select('name phone vendorId').lean();
        const tasks = [];
        if (result.action === 'accept') {
            const vendorIds = result.pickupCodesByVendor.map((p) => p.vendorId);
            const vendors = await Vendor.find({ _id: { $in: vendorIds } }).select('email storeName name').lean();
            const vendorMap = new Map(vendors.map((v) => [String(v._id), v]));
            for (const { vendorId, code } of result.pickupCodesByVendor) {
                const v = vendorMap.get(String(vendorId));
                if (v?.email) {
                    tasks.push(sendSellerPickupCodeEmail(v.email, order, code));
                }
                tasks.push(
                    createNotification({
                        recipientId: vendorId,
                        recipientType: 'vendor',
                        title: 'Delivery partner accepted order',
                        message: `${rider?.name || 'Delivery partner'} accepted order ${order.orderId}. Pickup OTP: ${code}.`,
                        type: 'order',
                        data: { orderId: String(order.orderId), status: 'accepted', pickupCode: code },
                    })
                );
            }
        } else {
            for (const vendorId of result.targetVendorIds || []) {
                tasks.push(
                    createNotification({
                        recipientId: vendorId,
                        recipientType: 'vendor',
                        title: 'Delivery partner declined order',
                        message: `${rider?.name || 'Delivery partner'} declined order ${order.orderId}${result.reason ? `: ${result.reason}` : ''}. Please assign another rider.`,
                        type: 'order',
                        data: { orderId: String(order.orderId), status: 'rider_rejected' },
                    })
                );
            }
            if (!rider?.vendorId) {
                const admins = await Admin.find({ isActive: { $ne: false } }).select('_id').lean();
                admins.forEach((a) => {
                    tasks.push(
                        createNotification({
                            recipientId: a._id,
                            recipientType: 'admin',
                            title: 'Rider declined assignment',
                            message: `${rider?.name || 'Delivery partner'} declined order ${order.orderId}${result.reason ? `: ${result.reason}` : ''}.`,
                            type: 'order',
                            data: { orderId: String(order.orderId), status: 'rider_rejected' },
                        })
                    );
                });
            }
        }
        await Promise.allSettled(tasks);
    }

    if (action === 'reject') {
        return res.status(200).json(new ApiResponse(200, { orderId: order.orderId, rejected: true }, 'Order declined.'));
    }
    const pickupMap = await loadPickupMap([order]);
    return res.status(200).json(new ApiResponse(200, formatOrderForRider(order, req.user.id, pickupMap), 'Order accepted. Collect parcel from seller with pickup OTP.'));
});

// PATCH /api/delivery/orders/:id/status
export const updateDeliveryStatus = asyncHandler(async (req, res) => {
    const { status, otp } = req.body;
    const allowed = ['shipped', 'delivered'];
    if (!allowed.includes(status)) throw new ApiError(400, `Status must be one of: ${allowed.join(', ')}`);

    const idOr = [{ orderId: req.params.id }];
    if (mongoose.isValidObjectId(req.params.id)) {
        idOr.push({ _id: req.params.id });
    }
    const query = {
        $and: [
            riderMatch(req.user.id),
            { $or: idOr },
            { isDeleted: { $ne: true } },
        ],
    };

    const order = await Order.findOne(query).select(
        '+deliveryOtpHash +deliveryOtpExpiry +deliveryOtpSentAt +deliveryOtpAttempts +deliveryOtpDebug ' +
        '+vendorItems.sellerPickupOtpHash +vendorItems.sellerPickupOtpExpiry +vendorItems.sellerPickupOtpSentAt +vendorItems.sellerPickupCode +vendorItems.sellerPickupOtpAttempts'
    );
    if (!order) throw new ApiError(404, 'Order not found.');

    const currentRiderStatus = riderPartStatus(order, req.user.id);
    if (currentRiderStatus === status) {
        const pickupMap = await loadPickupMap([order]);
        return res.status(200).json(new ApiResponse(200, formatOrderForRider(order, req.user.id, pickupMap), `Order is already ${status}.`));
    }

    let deliveryCode = null;
    let updatedVendorIds = [];

    if (status === 'shipped') {
        const pickupRes = verifySellerPickupAndShip(order, req.user.id, otp, { actorId: req.user.id });
        if (!pickupRes.ok) {
            if (pickupRes.dirty) await order.save();
            throw new ApiError(pickupRes.statusCode || 400, pickupRes.message);
        }
        deliveryCode = pickupRes.deliveryCode;
        updatedVendorIds = pickupRes.updatedVendorIds || [];
        await order.save();
        if (deliveryCode) await sendDeliveryCodeEmail(order, deliveryCode);
    } else {
        const normalizedOtp = String(otp || '').trim();
        if (!/^\d{6}$/.test(normalizedOtp)) {
            throw new ApiError(400, 'Delivery code is required to complete delivery.');
        }
        if (!order.deliveryOtpHash || !order.deliveryOtpExpiry) {
            throw new ApiError(400, 'No delivery code exists for this order yet. Use "Resend code".');
        }
        if (order.deliveryOtpExpiry < new Date()) {
            throw new ApiError(400, 'Delivery code has expired. Use "Resend code".');
        }
        const attempts = Number(order.deliveryOtpAttempts || 0);
        if (attempts >= DELIVERY_OTP_MAX_ATTEMPTS) {
            throw new ApiError(429, 'Too many wrong codes. Use "Resend code" to get a new one.');
        }
        if (order.deliveryOtpHash !== hashDeliveryOtp(normalizedOtp)) {
            order.deliveryOtpAttempts = attempts + 1;
            await order.save();
            throw new ApiError(400, 'Invalid delivery code.');
        }

        const resProg = applyDeliveryProgress(order, req.user.id, 'delivered', {
            actorId: req.user.id,
            reason: 'Delivered with customer code',
        });
        deliveryCode = resProg.deliveryCode;
        updatedVendorIds = resProg.updatedVendorIds || [];
        await order.save();
        if (deliveryCode) await sendDeliveryCodeEmail(order, deliveryCode);
        await DeliveryBoy.findByIdAndUpdate(req.user.id, { $inc: { totalDeliveries: 1 } });
    }

    const statusNotificationTasks = [];
    if (order.userId) {
        statusNotificationTasks.push(
            createNotification({
                recipientId: order.userId,
                recipientType: 'user',
                title: status === 'delivered' ? 'Order delivered' : 'Order picked up for delivery',
                message:
                    status === 'delivered'
                        ? `Your order ${order.orderId} has been delivered.`
                        : `Your order ${order.orderId} has been picked up and is out for delivery.`,
                type: 'order',
                data: {
                    orderId: String(order.orderId || order._id),
                    status: String(status),
                },
            })
        );
    }

    const vendorIds = updatedVendorIds?.length
        ? updatedVendorIds
        : [
            ...new Set(
                (order.vendorItems || [])
                    .map((item) => String(item?.vendorId || '').trim())
                    .filter(Boolean)
            ),
        ];
    vendorIds.forEach((vendorId) => {
        statusNotificationTasks.push(
            createNotification({
                recipientId: vendorId,
                recipientType: 'vendor',
                title: status === 'shipped' ? 'Parcel picked up by rider' : 'Order delivered by rider',
                message: `Order ${order.orderId} moved to ${status}.`,
                type: 'order',
                data: {
                    orderId: String(order.orderId || order._id),
                    status: String(status),
                },
            })
        );
    });

    if (statusNotificationTasks.length > 0) {
        await Promise.allSettled(statusNotificationTasks);
    }

    const pickupMap = await loadPickupMap([order]);
    res.status(200).json(new ApiResponse(200, formatOrderForRider(order, req.user.id, pickupMap), 'Delivery status updated.'));
});

// POST /api/delivery/orders/:id/resend-seller-pickup-otp
export const resendSellerPickupOtp = asyncHandler(async (req, res) => {
    const idOr = [{ orderId: req.params.id }];
    if (mongoose.isValidObjectId(req.params.id)) {
        idOr.push({ _id: req.params.id });
    }
    const query = {
        $and: [
            riderMatch(req.user.id),
            { $or: idOr },
            { isDeleted: { $ne: true } },
        ],
    };

    const order = await Order.findOne(query).select(
        '+vendorItems.sellerPickupOtpHash +vendorItems.sellerPickupOtpExpiry +vendorItems.sellerPickupOtpSentAt +vendorItems.sellerPickupCode +vendorItems.sellerPickupOtpAttempts'
    );
    if (!order) throw new ApiError(404, 'Order not found.');
    if (riderAssignmentStatus(order, req.user.id) === 'pending') {
        throw new ApiError(409, 'Accept the order first to request the seller pickup code.');
    }

    const targetGroups = riderGroupsForOrder(order, req.user.id).filter(
        (g) => ['pending', 'processing'].includes(String(g.status || 'pending')) && !g.sellerPickupVerifiedAt
    );
    if (targetGroups.length === 0) {
        throw new ApiError(409, 'Seller pickup is already verified for this order.');
    }

    const recentlySent = targetGroups.some(
        (g) => g.sellerPickupOtpSentAt && new Date(g.sellerPickupOtpSentAt).getTime() + DELIVERY_OTP_RESEND_COOLDOWN_MS > Date.now()
    );
    if (recentlySent) {
        throw new ApiError(429, 'Please wait a minute before requesting another seller pickup code.');
    }

    const codes = [];
    for (const g of targetGroups) {
        const code = issueSellerPickupCode(g);
        codes.push({ vendorId: String(g.vendorId), code });
    }
    await order.save();

    const vendors = await Vendor.find({ _id: { $in: codes.map((c) => c.vendorId) } }).select('email').lean();
    const emailMap = new Map(vendors.map((v) => [String(v._id), v.email]));
    await Promise.allSettled(
        codes.flatMap(({ vendorId, code }) => [
            emailMap.get(vendorId) ? sendSellerPickupCodeEmail(emailMap.get(vendorId), order, code) : Promise.resolve(),
            createNotification({
                recipientId: vendorId,
                recipientType: 'vendor',
                title: 'New seller pickup OTP',
                message: `New pickup OTP for order ${order.orderId}: ${code}.`,
                type: 'order',
                data: { orderId: String(order.orderId), pickupCode: code },
            }),
        ])
    );

    return res.status(200).json(new ApiResponse(200, null, 'Seller pickup code resent to seller.'));
});

// POST /api/delivery/orders/:id/resend-delivery-otp
export const resendDeliveryOtp = asyncHandler(async (req, res) => {
    const idOr = [{ orderId: req.params.id }];
    if (mongoose.isValidObjectId(req.params.id)) {
        idOr.push({ _id: req.params.id });
    }
    const query = {
        $and: [
            riderMatch(req.user.id),
            { $or: idOr },
            { isDeleted: { $ne: true } },
        ],
    };

    const order = await Order.findOne(query);
    if (!order) throw new ApiError(404, 'Order not found.');

    if (riderPartStatus(order, req.user.id) !== 'shipped' && order.status !== 'shipped') {
        throw new ApiError(409, 'OTP can only be resent when order is in shipped state.');
    }

    if (
        order.deliveryOtpSentAt &&
        new Date(order.deliveryOtpSentAt).getTime() + DELIVERY_OTP_RESEND_COOLDOWN_MS > Date.now()
    ) {
        throw new ApiError(429, 'Please wait before requesting another OTP.');
    }

    const code = issueDeliveryCode(order);
    await order.save();
    const sent = await sendDeliveryCodeEmail(order, code);
    if (!sent) {
        throw new ApiError(400, 'Could not email the customer. They can also see the code on their order page.');
    }

    return res.status(200).json(new ApiResponse(200, null, 'Delivery OTP resent successfully.'));
});

/**
 * @desc    Get delivery OTP for debug (Non-production only)
 * @route   GET /api/delivery/orders/:id/debug-otp
 * @access  Private (Delivery Boy)
 */
export const getDeliveryOtpForDebug = asyncHandler(async (req, res) => {
    if (IS_PRODUCTION || process.env.ENABLE_DEBUG_ROUTES !== 'true') {
        throw new ApiError(404, 'Route not found.');
    }

    const idOr = [{ orderId: req.params.id }];
    if (mongoose.isValidObjectId(req.params.id)) {
        idOr.push({ _id: req.params.id });
    }
    const query = {
        $and: [
            riderMatch(req.user.id),
            { $or: idOr },
            { isDeleted: { $ne: true } },
        ],
    };

    const order = await Order.findOne(query).select('+deliveryOtpDebug +deliveryOtpExpiry status orderId vendorItems');
    if (!order) throw new ApiError(404, 'Order not found.');
    if (riderPartStatus(order, req.user.id) !== 'shipped' && order.status !== 'shipped') {
        throw new ApiError(409, 'Debug OTP is only available while order is in shipped state.');
    }

    const otp = String(order.deliveryOtpDebug || '').trim();
    if (!otp) {
        throw new ApiError(404, 'Delivery OTP debug value is not available.');
    }

    return res.status(200).json(new ApiResponse(200, {
        orderId: order.orderId,
        otp,
        expiresAt: order.deliveryOtpExpiry,
    }, 'Debug OTP fetched.'));
});

/**
 * @desc    Get earnings and delivery statistics for the delivery boy
 * @route   GET /api/delivery/orders/earnings
 * @access  Private (Delivery Boy)
 */
export const getEarnings = asyncHandler(async (req, res) => {
    const deliveryBoyId = req.user.id;
    const { period = 'all' } = req.query;

    const filter = {
        ...riderMatch(deliveryBoyId),
        isDeleted: { $ne: true },
    };

    const now = new Date();
    let dateFrom = null;
    if (period === 'today') {
        dateFrom = new Date(now.setHours(0, 0, 0, 0));
    } else if (period === 'week') {
        dateFrom = new Date(now.setDate(now.getDate() - 7));
    } else if (period === 'month') {
        dateFrom = new Date(now.setMonth(now.getMonth() - 1));
    }

    const rawOrders = await Order.find(filter).select(ORDER_METRICS_SELECT).lean();
    const delivered = rawOrders
        .map((o) => formatOrderForRider(o, deliveryBoyId))
        .filter((o) => o.status === 'delivered')
        .filter((o) => {
            if (!dateFrom) return true;
            const d = o.deliveredAt || o.updatedAt;
            return d && new Date(d) >= dateFrom;
        });

    const round2 = (n) => Math.round(Number(n || 0) * 100) / 100;
    const result = {
        totalDeliveries: delivered.length,
        totalEarnings: round2(delivered.reduce((s, o) => s + Number(o.shipping || 0), 0)),
        pendingCash: round2(
            delivered
                .filter((o) => ['cod', 'cash'].includes(o.paymentMethod) && !o.isCashSettled)
                .reduce((s, o) => s + Number(o.total || 0), 0)
        ),
        settledCash: round2(
            delivered
                .filter((o) => o.isCashSettled)
                .reduce((s, o) => s + Number(o.total || 0), 0)
        ),
    };

    res.status(200).json(new ApiResponse(200, result, 'Earnings fetched.'));
});

/**
 * @desc    Get assigned return pickups for the delivery boy
 * @route   GET /api/delivery/returns
 * @access  Private (Delivery Boy)
 */
export const getAssignedPickups = asyncHandler(async (req, res) => {
    const { status, page, limit } = req.query;
    const filter = {
        deliveryBoyId: req.user.id,
        pickupMethod: { $ne: 'shiprocket' },
    };
    
    if (status === 'open') {
        filter.status = 'pickup_assigned';
    } else if (status && status !== 'all') {
        filter.status = status;
    }

    const numericPage = Math.max(1, Number(page) || 1);
    const numericLimit = Math.max(1, Number(limit) || 20);
    const skip = (numericPage - 1) * numericLimit;

    const [pickups, total] = await Promise.all([
        ReturnRequest.find(filter)
            .populate({
                path: 'orderId',
                select: 'orderId shippingAddress'
            })
            .populate('userId', 'name email phone')
            .populate('vendorId', 'storeName name phone address')
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(numericLimit),
        ReturnRequest.countDocuments(filter),
    ]);

    return res.status(200).json(
        new ApiResponse(
            200,
            {
                pickups,
                pagination: {
                    total,
                    page: numericPage,
                    limit: numericLimit,
                    pages: Math.ceil(total / numericLimit) || 1,
                },
            },
            'Assigned pickups fetched.'
        )
    );
});

/**
 * @desc    Send/Resend OTP for return pickup
 * @route   POST /api/delivery/returns/:id/send-otp
 * @access  Private (Delivery Boy)
 */
export const sendPickupOtp = asyncHandler(async (req, res) => {
    const pickup = await ReturnRequest.findOne({
        _id: req.params.id,
        deliveryBoyId: req.user.id
    }).populate('orderId userId');

    if (!pickup) throw new ApiError(404, 'Return pickup not found.');
    if (pickup.status !== 'pickup_assigned') {
        throw new ApiError(409, `Cannot send pickup OTP when return status is ${pickup.status}.`);
    }
    if (
        pickup.pickupOtpSentAt &&
        new Date(pickup.pickupOtpSentAt).getTime() + DELIVERY_OTP_RESEND_COOLDOWN_MS > Date.now()
    ) {
        throw new ApiError(429, 'Please wait a minute before requesting another pickup OTP.');
    }

    const generatedOtp = generateDeliveryOtp();
    pickup.pickupOtpHash = hashDeliveryOtp(generatedOtp);
    pickup.pickupOtpExpiry = new Date(Date.now() + (15 * 60 * 1000)); // 15 mins
    pickup.pickupOtpSentAt = new Date();
    pickup.pickupOtpAttempts = 0;
    pickup.pickupOtpDebug = IS_PRODUCTION ? undefined : generatedOtp;
    
    await pickup.save();

    if (pickup.userId?._id) {
        await createNotification({
            recipientId: pickup.userId._id,
            recipientType: 'user',
            title: 'Return pickup OTP',
            message: `Share pickup OTP ${generatedOtp} with the delivery partner for order ${pickup.orderId?.orderId || ''}.`,
            type: 'order',
            data: {
                returnRequestId: String(pickup._id),
                orderId: String(pickup.orderId?.orderId || ''),
                pickupCode: generatedOtp,
            },
        }).catch(() => {});
    }

    // Send email
    const to = pickup.userId?.email || pickup.orderId?.shippingAddress?.email;
    if (to) {
        try {
            await sendEmail({
                to,
                subject: `Pickup OTP for Return Request`,
                text: `Your pickup verification OTP is ${generatedOtp}. Share it with the delivery partner only during item collection.`,
                html: `<p>Your pickup verification OTP is <strong>${generatedOtp}</strong>.</p><p>Share it with the delivery partner only during item collection.</p>`,
            });
        } catch (err) {
            console.warn(`[Pickup OTP] Failed to send email: ${err.message}`);
        }
    }

    res.status(200).json(new ApiResponse(200, { sent: true }, 'Pickup OTP sent successfully.'));
});

/**
 * @desc    Complete return pickup
 * @route   PATCH /api/delivery/returns/:id/pickup
 * @access  Private (Delivery Boy)
 */
export const completePickup = asyncHandler(async (req, res) => {
    const submittedOtp = String(req.body?.otp || '').trim();
    if (!/^\d{6}$/.test(submittedOtp)) throw new ApiError(400, '6-digit OTP is required.');

    const pickup = await ReturnRequest.findOne({
        _id: req.params.id,
        deliveryBoyId: req.user.id
    })
        .select('+pickupOtpHash +pickupOtpExpiry +pickupOtpAttempts')
        .populate('orderId', 'orderId');

    if (!pickup) throw new ApiError(404, 'Return pickup not found.');
    if (pickup.status !== 'pickup_assigned') {
        throw new ApiError(409, `Cannot pickup return in ${pickup.status} status.`);
    }

    if (!pickup.pickupOtpHash || !pickup.pickupOtpExpiry) {
        throw new ApiError(400, 'Generate and send pickup OTP to the customer first.');
    }

    if (pickup.pickupOtpExpiry < new Date()) {
        throw new ApiError(400, 'OTP has expired. Please resend.');
    }

    if ((pickup.pickupOtpAttempts || 0) >= 5) {
        throw new ApiError(429, 'Too many attempts. Please resend OTP.');
    }

    const expectedHash = hashDeliveryOtp(submittedOtp);
    const providedBuf = Buffer.from(String(pickup.pickupOtpHash), 'utf8');
    const expectedBuf = Buffer.from(String(expectedHash), 'utf8');
    const isMatch = providedBuf.length === expectedBuf.length && crypto.timingSafeEqual(providedBuf, expectedBuf);
    if (!isMatch) {
        pickup.pickupOtpAttempts = (pickup.pickupOtpAttempts || 0) + 1;
        await pickup.save();
        throw new ApiError(400, 'Invalid OTP.');
    }

    pickup.status = 'picked_up';
    pickup.pickupOtpVerifiedAt = new Date();
    pickup.pickupOtpHash = undefined;
    pickup.pickupOtpExpiry = undefined;
    pickup.pickupOtpSentAt = undefined;
    pickup.pickupOtpAttempts = 0;
    pickup.pickupOtpDebug = undefined;
    
    await pickup.save();

    // Notify user, vendor, and active admins
    const notificationTasks = [];
    const orderNumber = String(pickup.orderId?.orderId || '');
    if (pickup.userId) {
        notificationTasks.push(createNotification({
            recipientId: pickup.userId,
            recipientType: 'user',
            title: 'Return item picked up',
            message: `Your return item${orderNumber ? ` for order ${orderNumber}` : ''} has been successfully picked up.`,
            type: 'order',
            data: { returnRequestId: String(pickup._id), orderId: orderNumber, status: 'picked_up' }
        }));
    }
    
    if (pickup.vendorId) {
        notificationTasks.push(createNotification({
            recipientId: pickup.vendorId,
            recipientType: 'vendor',
            title: 'Return item picked up',
            message: `Return item${orderNumber ? ` for order ${orderNumber}` : ''} has been picked up by the delivery partner.`,
            type: 'order',
            data: { returnRequestId: String(pickup._id), orderId: orderNumber, status: 'picked_up' }
        }));
    }

    const admins = await Admin.find({ isActive: { $ne: false } }).select('_id').lean();
    admins.forEach((admin) => {
        notificationTasks.push(createNotification({
            recipientId: admin._id,
            recipientType: 'admin',
            title: 'Return item picked up',
            message: `Return pickup${orderNumber ? ` for order ${orderNumber}` : ''} completed by rider.`,
            type: 'order',
            data: { returnRequestId: String(pickup._id), orderId: orderNumber, status: 'picked_up' }
        }));
    });

    await Promise.allSettled(notificationTasks);

    res.status(200).json(new ApiResponse(200, pickup, 'Return picked up successfully.'));
});
