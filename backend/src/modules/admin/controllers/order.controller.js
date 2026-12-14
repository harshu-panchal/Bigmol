import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Order from '../../../models/Order.model.js';
import Commission from '../../../models/Commission.model.js';
import ReturnRequest from '../../../models/ReturnRequest.model.js';
import DeliveryBoy from '../../../models/DeliveryBoy.model.js';
import User from '../../../models/User.model.js';
import { createNotification } from '../../../services/notification.service.js';
import {
    AWAITING_PAYMENT_FILTER, PAYMENT_CLEARED_FILTER, applyOrderStatus, cancelOrder, isAwaitingPayment,
    isRefundActionable, markRefundProcessed, processRefunds, recordHistory, sendDeliveryCodeEmail,
} from '../../../services/orderLifecycle.service.js';
import { syncOrderShipments } from '../../../services/shipment.service.js';
import { emitOrderRealtime } from '../../../services/realtime.service.js';

// POST /api/admin/orders/:id/tracking/refresh
export const refreshTracking = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const or = [{ orderId: id }];
    if (/^[a-f\d]{24}$/i.test(id)) or.push({ _id: id });
    const order = await Order.findOne({ $or: or, isDeleted: { $ne: true } });
    if (!order) throw new ApiError(404, 'Order not found.');
    await syncOrderShipments(order, { force: true });
    res.status(200).json(new ApiResponse(200, order, 'Tracking refreshed.'));
});

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const orderLookup = (id) => ({
    $or: [{ orderId: id }, { _id: /^[0-9a-fA-F]{24}$/.test(String(id)) ? id : null }],
    isDeleted: { $ne: true },
});

// GET /api/admin/orders
export const getAllOrders = asyncHandler(async (req, res) => {
    const { status, page = 1, limit = 20, search, startDate, endDate, userId } = req.query;
    const numericPage = Math.max(1, Number(page) || 1);
    const numericLimit = Math.min(100, Math.max(1, Number(limit) || 20));
    const skip = (numericPage - 1) * numericLimit;
    const filter = { isDeleted: { $ne: true } };

    if (status && status !== 'all') filter.status = status;
    if (String(req.query.assignableOnly || '') === 'true' && !filter.status) {
        filter.status = { $in: ['pending', 'processing', 'shipped'] };
    }
    if (search) {
        const regex = new RegExp(escapeRegex(search), 'i');
        const matchedUsers = await User.find({
            $or: [{ name: regex }, { email: regex }, { phone: regex }]
        }).select('_id').limit(200).lean();
        const matchedUserIds = matchedUsers.map((u) => u._id);

        filter.$or = [
            { orderId: regex },
            { 'shippingAddress.name': regex },
            { 'shippingAddress.email': regex },
            ...(matchedUserIds.length > 0 ? [{ userId: { $in: matchedUserIds } }] : []),
        ];
    }
    if (startDate || endDate) {
        const createdAt = {};
        if (startDate) {
            const sd = new Date(startDate);
            if (!Number.isNaN(sd.getTime())) createdAt.$gte = sd;
        }
        if (endDate) {
            const ed = new Date(endDate);
            if (!Number.isNaN(ed.getTime())) createdAt.$lte = new Date(ed.setHours(23, 59, 59, 999));
        }
        if (Object.keys(createdAt).length > 0) filter.createdAt = createdAt;
    }
    if (req.query.vendorId) {
        filter['vendorItems.vendorId'] = req.query.vendorId;
    }
    if (userId) {
        filter.userId = userId;
    }
    if (String(req.query.onlyUnassigned || '') === 'true') {
        filter.deliveryBoyId = null;
    }
    if (String(req.query.onlyAssigned || '') === 'true') {
        filter.deliveryBoyId = { $ne: null };
    }
    // Assign Delivery lists only orders a platform rider can take; same rules as assignDeliveryBoy.
    if (String(req.query.assignableOnly || '') === 'true') {
        filter.$and = [
            ...(filter.$and || []),
            PAYMENT_CLEARED_FILTER,
            {
                vendorItems: {
                    $not: {
                        $elemMatch: {
                            $or: [
                                { deliveryBoyId: { $ne: null } },
                                { deliveryMethod: 'manual' },
                                { 'shipment.awb': { $exists: true, $nin: [null, ''] }, 'shipment.status': { $ne: 'cancelled' } },
                            ],
                        },
                    },
                },
            },
        ];
    }

    const [orders, total] = await Promise.all([
        Order.find(filter)
            .select('-deliveryOtpHash -deliveryOtpDebug -deliveryCode -vendorItems.deliveryOtpHash -vendorItems.deliveryOtpDebug -vendorItems.deliveryCode -vendorItems.sellerPickupOtpHash -vendorItems.sellerPickupCode')
            .populate('userId', 'name email phone')
            .populate('deliveryBoyId', 'name phone')
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(numericLimit)
            .lean(),
        Order.countDocuments(filter),
    ]);

    res.status(200).json(new ApiResponse(200, {
        orders,
        total,
        page: numericPage,
        pages: Math.ceil(total / numericLimit),
    }, 'Orders fetched.'));
});

// GET /api/admin/orders/:id
export const getOrderById = asyncHandler(async (req, res) => {
    const order = await Order.findOne({
        $or: [{ orderId: req.params.id }, { _id: req.params.id.match(/^[0-9a-fA-F]{24}$/) ? req.params.id : null }],
        isDeleted: { $ne: true },
    })
        .populate('userId', 'name email phone')
        .populate('deliveryBoyId', 'name phone email vehicleType vehicleNumber vendorId')
        .populate('vendorItems.deliveryBoyId', 'name phone email vehicleType vehicleNumber vendorId')
        .populate('items.productId', 'name images price')
        .lean();

    if (!order) throw new ApiError(404, 'Order not found.');
    res.status(200).json(new ApiResponse(200, order, 'Order fetched.'));
});

/**
 * One admin status change, shared by the single and bulk endpoints.
 * Cancel / deliver / return need a reason (they override the normal flow).
 */
const changeOrderStatusAsAdmin = async (order, nextStatus, { actorId, reason }) => {
    if (nextStatus === 'cancelled') {
        return cancelOrder(order._id, { role: 'admin', actorId, reason });
    }
    const { changed, deliveryCode } = applyOrderStatus(order, nextStatus, { role: 'admin', actorId, reason });
    if (!changed) return order;
    await order.save();
    emitOrderRealtime(order, { event: 'admin_status_updated' });
    if (deliveryCode) await sendDeliveryCodeEmail(order, deliveryCode);

    const message = `Order ${order.orderId} is now ${nextStatus}.`;
    const tasks = [];
    if (order.userId) {
        tasks.push(createNotification({ recipientId: order.userId._id || order.userId, recipientType: 'user', title: 'Order status updated', message, type: 'order', data: { orderId: String(order.orderId), status: nextStatus } }));
    }
    [...new Set((order.vendorItems || []).map((vi) => String(vi.vendorId)))].forEach((vendorId) =>
        tasks.push(createNotification({ recipientId: vendorId, recipientType: 'vendor', title: 'Order updated by admin', message, type: 'order', data: { orderId: String(order.orderId), status: nextStatus } })),
    );
    if (order.deliveryBoyId) {
        tasks.push(createNotification({ recipientId: order.deliveryBoyId, recipientType: 'delivery', title: 'Assigned order updated', message, type: 'order', data: { orderId: String(order.orderId), status: nextStatus } }));
    }
    await Promise.allSettled(tasks);
    return order;
};

const ADMIN_STATUSES = ['pending', 'processing', 'shipped', 'delivered', 'cancelled', 'returned'];

// PATCH /api/admin/orders/:id/status   body: { status, reason }
export const updateOrderStatus = asyncHandler(async (req, res) => {
    const nextStatus = String(req.body.status || '').toLowerCase();
    if (!ADMIN_STATUSES.includes(nextStatus)) throw new ApiError(400, `Status must be one of: ${ADMIN_STATUSES.join(', ')}`);

    const order = await Order.findOne(orderLookup(req.params.id));
    if (!order) throw new ApiError(404, 'Order not found.');

    const updated = await changeOrderStatusAsAdmin(order, nextStatus, { actorId: req.user?.id, reason: req.body.reason });
    res.status(200).json(new ApiResponse(200, updated, 'Order status updated.'));
});

// PATCH /api/admin/orders/:id/assign-delivery
export const assignDeliveryBoy = asyncHandler(async (req, res) => {
    const { deliveryBoyId } = req.body;
    if (!deliveryBoyId) throw new ApiError(400, 'deliveryBoyId is required.');

    const deliveryBoy = await DeliveryBoy.findById(deliveryBoyId).select('name isActive applicationStatus status vendorId');
    if (!deliveryBoy) throw new ApiError(404, 'Delivery boy not found.');
    if (deliveryBoy.vendorId) throw new ApiError(400, 'Seller-owned delivery partners can only be assigned by their seller.');
    if (!deliveryBoy.isActive) throw new ApiError(400, 'Delivery boy is inactive.');
    if (deliveryBoy.applicationStatus !== 'approved') {
        throw new ApiError(400, 'Delivery boy is not approved.');
    }
    if (deliveryBoy.status === 'offline') {
        throw new ApiError(400, `${deliveryBoy.name} is offline right now. Pick a rider who is online.`);
    }

    const filter = {
        $or: [{ orderId: req.params.id }, { _id: req.params.id.match(/^[0-9a-fA-F]{24}$/) ? req.params.id : null }],
        isDeleted: { $ne: true },
    };
    const order = await Order.findOne(filter);
    if (!order) throw new ApiError(404, 'Order not found.');

    if (['cancelled', 'returned', 'delivered'].includes(String(order.status))) {
        throw new ApiError(409, `Cannot assign delivery for ${order.status} order.`);
    }
    if (isAwaitingPayment(order)) {
        throw new ApiError(409, 'This order is still waiting for online payment.');
    }
    // A parcel already booked with a courier must not also go out with a rider.
    if ((order.vendorItems || []).some((g) => g?.shipment?.awb && g.shipment.status !== 'cancelled')) {
        throw new ApiError(409, "This order is already shipped by courier, so a rider can not be assigned.");
    }
    if ((order.vendorItems || []).some((g) => g?.deliveryMethod === 'manual' || g?.deliveryBoyId)) {
        throw new ApiError(409, 'This order already has a seller manual delivery partner assigned.');
    }

    const previousDeliveryBoyId = order.deliveryBoyId ? String(order.deliveryBoyId) : '';
    const isReassigned = previousDeliveryBoyId && previousDeliveryBoyId !== String(deliveryBoyId);

    order.deliveryBoyId = deliveryBoyId;
    order.riderAcceptance = { status: 'pending', respondedAt: undefined, rejectionReason: undefined };
    for (const g of order.vendorItems || []) {
        if (!['cancelled', 'delivered', 'shipped'].includes(String(g.status || 'pending'))) {
            g.riderAcceptance = { status: 'pending', respondedAt: undefined, rejectionReason: undefined };
            g.sellerPickupOtpHash = undefined;
            g.sellerPickupOtpExpiry = undefined;
            g.sellerPickupOtpSentAt = undefined;
            g.sellerPickupCode = undefined;
            g.sellerPickupOtpAttempts = 0;
            g.sellerPickupVerifiedAt = undefined;
        }
    }
    recordHistory(order, { scope: 'delivery', to: isReassigned ? 'rider_reassigned' : 'rider_assigned', role: 'admin', actorId: req.user?.id, note: deliveryBoy.name });
    // Assigning a rider confirms the order on the sellers' behalf.
    if (order.status === 'pending') {
        applyOrderStatus(order, 'processing', { role: 'admin', actorId: req.user?.id, reason: 'Rider assigned' });
    }
    await order.save();
    emitOrderRealtime(order, {
        event: isReassigned ? 'rider_reassigned' : 'rider_assigned',
        extraRiderIds: isReassigned ? [previousDeliveryBoyId] : [],
    });

    await createNotification({
        recipientId: deliveryBoy._id,
        recipientType: 'delivery',
        title: isReassigned ? 'Order reassigned' : 'New order assigned',
        message: `${order.orderId} has been ${isReassigned ? 'reassigned to you' : 'assigned to you'}. Tap to accept or decline.`,
        type: 'order',
        data: {
            orderId: String(order.orderId),
            reassigned: isReassigned ? 'true' : 'false',
            assignedAt: new Date().toISOString(),
        },
    });

    const assignmentTasks = [];
    if (order.userId) {
        assignmentTasks.push(
            createNotification({
                recipientId: order.userId,
                recipientType: 'user',
                title: isReassigned ? 'Delivery partner updated' : 'Delivery assigned',
                message: `Order ${order.orderId} has a delivery partner assigned.`,
                type: 'order',
                data: {
                    orderId: String(order.orderId),
                    deliveryBoyId: String(deliveryBoy._id),
                },
            })
        );
    }

    const vendorIds = [
        ...new Set(
            (order.vendorItems || [])
                .map((item) => String(item?.vendorId || '').trim())
                .filter(Boolean)
        ),
    ];
    vendorIds.forEach((vendorId) => {
        assignmentTasks.push(
            createNotification({
                recipientId: vendorId,
                recipientType: 'vendor',
                title: isReassigned ? 'Delivery reassigned' : 'Delivery assigned',
                message: `Order ${order.orderId} has been assigned to a delivery partner.`,
                type: 'order',
                data: {
                    orderId: String(order.orderId),
                    deliveryBoyId: String(deliveryBoy._id),
                },
            })
        );
    });

    if (assignmentTasks.length > 0) {
        await Promise.allSettled(assignmentTasks);
    }

    res.status(200).json(new ApiResponse(200, order, 'Delivery boy assigned.'));
});

// Archived orders must not earn sellers anything — unless already delivered.
const cancelUnpaidCommissions = async (orderIds) => {
    const eligible = await Order.find({ _id: { $in: orderIds }, status: { $ne: 'delivered' } }).select('_id').lean();
    if (!eligible.length) return;
    return Commission.updateMany(
        { orderId: { $in: eligible.map((o) => o._id) }, status: 'pending' },
        { $set: { status: 'cancelled' } }
    );
};

// DELETE /api/admin/orders/:id
export const deleteOrder = asyncHandler(async (req, res) => {
    const order = await Order.findOneAndUpdate(
        {
            $or: [{ orderId: req.params.id }, { _id: req.params.id.match(/^[0-9a-fA-F]{24}$/) ? req.params.id : null }],
            isDeleted: { $ne: true },
        },
        {
            isDeleted: true,
            deletedAt: new Date(),
            deletedBy: req.user?.id || null,
        },
        { new: true }
    );
    if (!order) throw new ApiError(404, 'Order not found.');
    await cancelUnpaidCommissions([order._id]);
    res.status(200).json(new ApiResponse(200, null, 'Order archived.'));
});
// PATCH /api/admin/orders/bulk-status
export const bulkUpdateOrderStatus = asyncHandler(async (req, res) => {
    const { orderIds, status } = req.body;
    if (!orderIds || !Array.isArray(orderIds) || orderIds.length === 0) {
        throw new ApiError(400, 'orderIds array is required.');
    }
    const allowed = ['pending', 'processing', 'shipped', 'delivered', 'cancelled', 'returned'];
    if (!allowed.includes(status)) throw new ApiError(400, `Status must be one of: ${allowed.join(', ')}`);

    const orders = await Order.find({
        $or: [
            { orderId: { $in: orderIds } },
            { _id: { $in: orderIds.filter(id => typeof id === 'string' && /^[0-9a-fA-F]{24}$/.test(id)) } }
        ],
        isDeleted: { $ne: true },
    });

    const results = {
        success: [],
        failed: []
    };

    for (const order of orders) {
        try {
            await changeOrderStatusAsAdmin(order, String(status).toLowerCase(), { actorId: req.user?.id, reason: req.body.reason });
            results.success.push(order.orderId || order._id);
        } catch (error) {
            results.failed.push({ id: order.orderId || order._id, reason: error.message });
        }
    }

    res.status(200).json(new ApiResponse(200, results, `Bulk update completed. ${results.success.length} succeeded, ${results.failed.length} failed.`));
});

// DELETE /api/admin/orders/bulk-delete
export const bulkDeleteOrders = asyncHandler(async (req, res) => {
    const { orderIds } = req.body;
    if (!orderIds || !Array.isArray(orderIds) || orderIds.length === 0) {
        throw new ApiError(400, 'orderIds array is required.');
    }

    const archiveFilter = {
        $or: [
            { orderId: { $in: orderIds } },
            { _id: { $in: orderIds.filter(id => typeof id === 'string' && /^[0-9a-fA-F]{24}$/.test(id)) } }
        ],
        isDeleted: { $ne: true },
    };
    const toArchive = await Order.find(archiveFilter).select('_id').lean();
    await Order.updateMany(
        archiveFilter,
        {
            isDeleted: true,
            deletedAt: new Date(),
            deletedBy: req.user?.id || null,
        }
    );

    await cancelUnpaidCommissions(toArchive.map((o) => o._id));
    res.status(200).json(new ApiResponse(200, null, 'Orders archived successfully.'));
});

const ATTENTION_LIMIT = 10;
const HOUR = 60 * 60 * 1000;
const attentionFields = 'orderId total status paymentStatus paymentMethod createdAt updatedAt shippingAddress.name vendorItems.vendorName vendorItems.status deliveryBoyId refunds';

// GET /api/admin/orders/attention: the exceptions an operator should clear today.
export const getOrdersNeedingAttention = asyncHandler(async (req, res) => {
    const now = Date.now();
    const live = { isDeleted: { $ne: true } };
    const queues = [
        {
            key: 'seller_not_accepted',
            label: 'Sellers have not accepted in 24h',
            hint: 'Call the seller, or assign a rider to confirm on their behalf.',
            filter: { ...live, ...PAYMENT_CLEARED_FILTER, status: 'pending', createdAt: { $lte: new Date(now - 24 * HOUR) } },
        },
        {
            key: 'needs_rider',
            label: 'Ready, no rider assigned',
            hint: 'Assign a delivery partner.',
            filter: {
                ...live,
                status: 'processing',
                $or: [{ deliveryBoyId: null }, { deliveryBoyId: { $exists: false } }],
                vendorItems: {
                    $not: {
                        $elemMatch: {
                            $or: [
                                { deliveryBoyId: { $ne: null } },
                                { deliveryMethod: 'manual' },
                                { 'shipment.awb': { $exists: true, $ne: null } },
                            ],
                        },
                    },
                },
            },
        },
        {
            key: 'stuck_in_transit',
            label: 'Shipped over 3 days ago',
            hint: 'Check with the rider; the delivery code may need resending.',
            filter: { ...live, status: 'shipped', updatedAt: { $lte: new Date(now - 72 * HOUR) } },
        },
        {
            key: 'refund_action',
            label: 'Refunds needing action',
            hint: 'Retry failed refunds, or mark manual ones as paid.',
            filter: {
                ...live,
                refunds: {
                    $elemMatch: {
                        $or: [
                            { status: { $in: ['pending', 'failed'] } },
                            { status: 'processing', processingStartedAt: { $lte: new Date(now - 5 * 60 * 1000) } },
                            { status: 'processing', processingStartedAt: { $exists: false } },
                            { status: 'processing', processingStartedAt: null },
                        ],
                    },
                },
            },
        },
        {
            key: 'shipment_issue',
            label: 'Courier RTO or failed shipments',
            hint: 'Courier returned or lost the parcel — seller can rebook or cancel and refund.',
            filter: {
                ...live,
                status: { $nin: ['cancelled', 'returned'] },
                'vendorItems.shipment.status': { $in: ['rto', 'failed'] },
            },
        },
        {
            key: 'awaiting_payment',
            label: 'Waiting for online payment',
            hint: 'Cancelled automatically 30 minutes after checkout.',
            filter: { ...live, ...AWAITING_PAYMENT_FILTER, status: 'pending' },
        },
    ];

    const results = await Promise.all(queues.map(async ({ filter, ...meta }) => {
        const [count, orders] = await Promise.all([
            Order.countDocuments(filter),
            Order.find(filter).select(attentionFields).sort({ createdAt: 1 }).limit(ATTENTION_LIMIT).lean(),
        ]);
        return { ...meta, count, orders };
    }));

    res.status(200).json(new ApiResponse(200, { queues: results }, 'Orders needing attention fetched.'));
});

// POST /api/admin/orders/:id/refunds/:refundId
// body: { action: 'retry' | 'approve_wallet' | 'mark_processed', note }
//   approve_wallet: credit a COD refund to the customer's wallet · mark_processed: paid by hand (bank/UPI/cash)
/** A return's refund status follows its order refund entries: processed once all are paid. */
const syncReturnRefundStatus = async (order, returnRequestId) => {
    if (!returnRequestId) return;
    const entries = (order.refunds || []).filter((r) => String(r.returnRequestId || '') === String(returnRequestId));
    if (!entries.length) return;
    const refundStatus = entries.every((r) => r.status === 'processed')
        ? 'processed'
        : entries.some((r) => r.status === 'failed') ? 'failed' : 'pending';
    await ReturnRequest.updateOne({ _id: returnRequestId }, { $set: { refundStatus } });
};

const REFUND_ACTION_MESSAGES = {
    retry: 'Refund retried.',
    approve_wallet: 'Refund credited to the customer’s wallet.',
    mark_processed: 'Refund marked as paid.',
};
export const actOnRefund = asyncHandler(async (req, res) => {
    const { action, note } = req.body || {};
    if (!REFUND_ACTION_MESSAGES[action]) throw new ApiError(400, 'action must be retry, approve_wallet or mark_processed.');

    let order = await Order.findOne(orderLookup(req.params.id));
    if (!order) throw new ApiError(404, 'Order not found.');
    const refund = order.refunds.id(req.params.refundId);
    if (!refund) throw new ApiError(404, 'Refund not found.');

    if (action === 'mark_processed') {
        markRefundProcessed(order, refund._id, { actorId: req.user?.id, note });
        await order.save();
        emitOrderRealtime(order, { event: 'refund_updated' });
    } else {
        const method = refund.method || 'gateway';
        if (action === 'approve_wallet' && !(method === 'wallet' && refund.needsApproval)) {
            throw new ApiError(409, 'Only COD refunds waiting for approval can be credited to the wallet.');
        }
        if (method === 'manual' || (method === 'wallet' && !order.userId) || (method === 'gateway' && !order.razorpayPaymentId)) {
            throw new ApiError(409, 'This refund cannot be sent automatically. Settle it manually and mark it as paid.');
        }
        if (!isRefundActionable(refund)) throw new ApiError(409, 'This refund is currently in progress or already processed.');
        if (action === 'approve_wallet') {
            recordHistory(order, {
                scope: 'payment', to: 'refund_approved', role: 'admin', actorId: req.user?.id,
                note: note || `Approved ₹${refund.amount} wallet credit`,
            });
        }
        order = (await processRefunds(order, { only: refund._id })) || order;
    }
    await syncReturnRefundStatus(order, refund.returnRequestId);
    res.status(200).json(new ApiResponse(200, order, REFUND_ACTION_MESSAGES[action]));
});

// POST /api/admin/orders/:id/settle-emi  body: { note? }
export const settleEmiOrder = asyncHandler(async (req, res) => {
    const order = await Order.findOne(orderLookup(req.params.id));
    if (!order) throw new ApiError(404, 'Order not found.');
    if (order.paymentMethod !== 'emi') {
        throw new ApiError(400, 'Only EMI orders can be marked EMI-settled.');
    }
    if (order.paymentStatus === 'paid') {
        return res.status(200).json(new ApiResponse(200, order, 'EMI order is already fully paid.'));
    }
    if (order.paymentStatus !== 'partially_paid') {
        throw new ApiError(409, `Cannot settle EMI while payment status is ${order.paymentStatus}.`);
    }
    const note = String(req.body?.note || '').trim() || 'Remaining EMI settlement confirmed by admin';
    const prev = order.paymentStatus;
    order.paymentStatus = 'paid';
    if (order.emiDetails) order.emiDetails.emiStatus = 'approved';
    recordHistory(order, { scope: 'payment', from: prev, to: 'paid', role: 'admin', actorId: req.user?.id, note });
    await order.save();
    emitOrderRealtime(order, { event: 'emi_settled' });
    res.status(200).json(new ApiResponse(200, order, 'EMI balance marked as paid.'));
});
