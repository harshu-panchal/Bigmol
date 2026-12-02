import ReturnRequest from '../../../models/ReturnRequest.model.js';
import Order from '../../../models/Order.model.js';
import User from '../../../models/User.model.js';
import DeliveryBoy from '../../../models/DeliveryBoy.model.js';
import { createNotification } from '../../../services/notification.service.js';
import { ApiError } from '../../../utils/ApiError.js';
import { ApiResponse } from '../../../utils/ApiResponse.js';
import { asyncHandler } from '../../../utils/asyncHandler.js';
import { completeReturn, noteReturnApproved } from '../../../services/orderLifecycle.service.js';
import { syncReturnShipment } from '../../../services/shipment.service.js';

const enrichReturnItems = (request) => {
    const orderItems = Array.isArray(request?.orderId?.items) ? request.orderId.items : [];
    const returnItems = Array.isArray(request?.items) ? request.items : [];

    return returnItems.map((item) => {
        const productId = String(item?.productId || '');
        const matchedOrderItem = orderItems.find(
            (orderItem) => String(orderItem?.productId || '') === productId
        );

        return {
            ...item,
            name: item?.name || matchedOrderItem?.name || 'Unknown Product',
            price: Number(item?.price ?? matchedOrderItem?.price ?? 0),
            image: item?.image || matchedOrderItem?.image || '',
        };
    });
};

const normalizeReturnRequest = (request) => ({
    ...request._doc,
    id: request._id,
    customer: request.userId
        ? {
            name: request.userId.name,
            email: request.userId.email,
            phone: request.userId.phone
        }
        : { name: 'Guest', email: 'N/A' },
    orderId: request.orderId?.orderId || 'N/A',
    orderRefId: request.orderId?._id || null,
    requestDate: request.createdAt,
    items: enrichReturnItems(request),
});

const escapeRegex = (v) => String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * @desc    Get all return requests with filtering and pagination
 * @route   GET /api/admin/return-requests
 * @access  Private (Admin)
 */
export const getAllReturnRequests = asyncHandler(async (req, res) => {
    const { page = 1, limit = 10, search = '', status, startDate, endDate } = req.query;
    const numericPage = Math.max(1, Number(page) || 1);
    const numericLimit = Math.min(100, Math.max(1, Number(limit) || 10));

    const filter = {};

    if (status && status !== 'all') {
        filter.status = status;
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

    // Search by return id, order number, customer fields, and reason text
    const searchStr = String(search || '').trim();
    if (searchStr) {
        const regex = new RegExp(escapeRegex(searchStr), 'i');
        const isObjectId = /^[0-9a-fA-F]{24}$/.test(searchStr);

        const [matchedOrders, matchedUsers] = await Promise.all([
            Order.find({ orderId: regex }).select('_id').lean(),
            User.find({
                $or: [{ name: regex }, { email: regex }, { phone: regex }]
            }).select('_id').limit(200).lean(),
        ]);

        const matchedOrderIds = matchedOrders.map((o) => o._id);
        const matchedUserIds = matchedUsers.map((u) => u._id);

        const orFilters = [
            { reason: regex },
            { 'items.name': regex },
            ...(matchedOrderIds.length > 0 ? [{ orderId: { $in: matchedOrderIds } }] : []),
            ...(matchedUserIds.length > 0 ? [{ userId: { $in: matchedUserIds } }] : []),
        ];

        if (isObjectId) {
            orFilters.push({ _id: searchStr }, { orderId: searchStr });
        }

        if (orFilters.length > 0) {
            filter.$or = orFilters;
        }
    }

    const returnRequests = await ReturnRequest.find(filter)
        .populate('userId', 'name email phone')
        .populate('orderId', 'orderId total')
        .populate('vendorId', 'storeName name email phone deliveryMode')
        .populate('deliveryBoyId', 'name phone email vehicleType vehicleNumber vendorId')
        .sort({ createdAt: -1 })
        .skip((numericPage - 1) * numericLimit)
        .limit(numericLimit);

    const total = await ReturnRequest.countDocuments(filter);

    // Normalize data for frontend
    const normalizedRequests = returnRequests.map(normalizeReturnRequest);

    res.status(200).json(
        new ApiResponse(200, {
            returnRequests: normalizedRequests,
            pagination: {
                total,
                page: numericPage,
                limit: numericLimit,
                pages: Math.ceil(total / numericLimit)
            }
        }, 'Return requests fetched successfully')
    );
});

/**
 * @desc    Get return request detail
 * @route   GET /api/admin/return-requests/:id
 * @access  Private (Admin)
 */
export const getReturnRequestById = asyncHandler(async (req, res) => {
    const request = await ReturnRequest.findById(req.params.id)
        .populate('userId', 'name email phone')
        .populate('orderId', 'orderId total createdAt items')
        .populate('vendorId', 'storeName name email phone deliveryMode')
        .populate('deliveryBoyId', 'name phone email vehicleType vehicleNumber vendorId');

    if (!request) {
        throw new ApiError(404, 'Return request not found');
    }

    // Normalize
    const normalized = normalizeReturnRequest(request);

    res.status(200).json(
        new ApiResponse(200, normalized, 'Return request details fetched successfully')
    );
});

/**
 * @desc    Update return request status
 * @route   PATCH /api/admin/return-requests/:id/status
 * @access  Private (Admin)
 */
export const updateReturnRequestStatus = asyncHandler(async (req, res) => {
    const { status, adminNote, refundStatus } = req.body;

    const request = await ReturnRequest.findById(req.params.id)
        .populate('userId', 'name email phone')
        .populate('orderId', 'orderId total items')
        .populate('vendorId', 'storeName name email phone deliveryMode')
        .populate('deliveryBoyId', 'name phone email vehicleType vehicleNumber vendorId');

    if (!request) {
        throw new ApiError(404, 'Return request not found');
    }

    const allowedStatuses = ['pending', 'approved', 'pickup_assigned', 'picked_up', 'processing', 'rejected', 'completed'];
    const allowedRefundStatuses = ['pending', 'processed', 'failed'];
    const statusTransitions = {
        pending: ['approved', 'rejected'],
        approved: ['pickup_assigned', 'processing', 'completed'],
        pickup_assigned: ['picked_up', 'approved', 'pickup_assigned'],
        picked_up: ['processing', 'completed'],
        processing: ['completed'],
        rejected: [],
        completed: [],
    };
    const refundTransitions = {
        pending: ['processed', 'failed'],
        failed: ['processed'],
        processed: [],
    };

    if (status && !allowedStatuses.includes(status)) {
        throw new ApiError(400, `Status must be one of: ${allowedStatuses.join(', ')}`);
    }
    if (refundStatus && !allowedRefundStatuses.includes(refundStatus)) {
        throw new ApiError(400, `Refund status must be one of: ${allowedRefundStatuses.join(', ')}`);
    }

    const nextStatus = status || request.status;
    const nextRefundStatus = refundStatus || request.refundStatus;
    const nextAdminNote = adminNote !== undefined ? adminNote : request.adminNote;
    const statusUnchanged = !status || status === request.status;
    const refundUnchanged = !refundStatus || refundStatus === request.refundStatus;
    const adminNoteUnchanged = adminNote === undefined || adminNote === request.adminNote;
    if (statusUnchanged && refundUnchanged && adminNoteUnchanged) {
        return res.status(200).json(new ApiResponse(200, normalizeReturnRequest(request), 'No changes applied.'));
    }

    if (status && status !== request.status) {
        const allowedNext = statusTransitions[request.status] || [];
        if (!allowedNext.includes(status)) {
            throw new ApiError(409, `Cannot move return request from ${request.status} to ${status}.`);
        }
    }

    const currentRefundStatus = request.refundStatus || 'pending';
    if (refundStatus && refundStatus !== request.refundStatus) {
        const allowedRefundNext = refundTransitions[currentRefundStatus] || [];
        if (!allowedRefundNext.includes(refundStatus)) {
            throw new ApiError(409, `Cannot move refund status from ${currentRefundStatus} to ${refundStatus}.`);
        }
    }

    if (status === 'completed') {
        const claimed = await ReturnRequest.findOneAndUpdate(
            { _id: request._id, status: { $in: ['approved', 'picked_up', 'processing'] } },
            {
                $set: {
                    status: 'completed',
                    adminNote: nextAdminNote,
                    ...(refundStatus ? { refundStatus: nextRefundStatus } : {}),
                },
            },
            { new: true }
        );
        if (!claimed) {
            throw new ApiError(409, 'Return request was already completed or updated.');
        }
        request.status = claimed.status;
        request.adminNote = claimed.adminNote;
        request.refundStatus = await completeReturn(request, { role: 'admin', actorId: req.user?.id });
        await request.save();
    } else {
        request.status = nextStatus;
        request.adminNote = nextAdminNote;
        if (refundStatus) request.refundStatus = nextRefundStatus;

        await request.save();

        // Order timeline, stock, commission and refund all go through the lifecycle service.
        if (status === 'approved') {
            await noteReturnApproved(request, { role: 'admin', actorId: req.user?.id, note: nextAdminNote ? `Return approved: ${nextAdminNote}` : undefined });
        }
    }

    const notificationTasks = [];
    if (request.userId?._id) {
        notificationTasks.push(
            createNotification({
                recipientId: request.userId._id,
                recipientType: 'user',
                title: 'Return request updated',
                message: `Your return request for order ${request.orderId?.orderId || request.orderId} is now ${request.status}.`,
                type: 'order',
                data: {
                    returnRequestId: String(request._id),
                    orderId: String(request.orderId?.orderId || request.orderId || ''),
                    status: String(request.status || ''),
                    refundStatus: String(request.refundStatus || ''),
                },
            })
        );
    }

    if (request.vendorId) {
        notificationTasks.push(
            createNotification({
                recipientId: request.vendorId,
                recipientType: 'vendor',
                title: 'Return request updated by admin',
                message: `Return request for order ${request.orderId?.orderId || request.orderId} is now ${request.status}.`,
                type: 'order',
                data: {
                    returnRequestId: String(request._id),
                    orderId: String(request.orderId?.orderId || request.orderId || ''),
                    status: String(request.status || ''),
                    refundStatus: String(request.refundStatus || ''),
                },
            })
        );
    }

    if (notificationTasks.length > 0) {
        await Promise.allSettled(notificationTasks);
    }

    const normalized = normalizeReturnRequest(request);

    res.status(200).json(new ApiResponse(200, normalized, 'Return request status updated successfully'));
});

/**
 * @desc    Assign a delivery boy for return pickup
 * @route   PATCH /api/admin/return-requests/:id/assign-delivery
 * @access  Private (Admin)
 */
export const assignDeliveryBoyForPickup = asyncHandler(async (req, res) => {
    const { deliveryBoyId } = req.body;
    if (!deliveryBoyId) throw new ApiError(400, 'deliveryBoyId is required.');

    const deliveryBoy = await DeliveryBoy.findById(deliveryBoyId).select('name isActive applicationStatus');
    if (!deliveryBoy) throw new ApiError(404, 'Delivery boy not found.');
    if (!deliveryBoy.isActive) throw new ApiError(400, 'Delivery boy is inactive.');
    if (deliveryBoy.applicationStatus !== 'approved') {
        throw new ApiError(400, 'Delivery boy is not approved.');
    }

    const request = await ReturnRequest.findById(req.params.id)
        .populate('orderId', 'orderId total items')
        .populate('userId', 'name email phone')
        .populate('vendorId', 'storeName name email phone deliveryMode');
    if (!request) throw new ApiError(404, 'Return request not found.');

    if (!['approved', 'pickup_assigned'].includes(request.status)) {
        throw new ApiError(409, `Cannot assign delivery for return request in ${request.status} status. Approve it first.`);
    }
    if (request.pickupMethod === 'shiprocket' || (request.shipment && !['cancelled', 'failed'].includes(request.shipment.status))) {
        throw new ApiError(409, `Return pickup is already handled by ${request.shipment?.courierName || 'Shiprocket'}.`);
    }

    const isReassigned = request.deliveryBoyId && String(request.deliveryBoyId) !== String(deliveryBoyId);

    request.pickupMethod = 'manual';
    request.deliveryBoyId = deliveryBoyId;
    request.status = 'pickup_assigned';
    await request.save();
    await request.populate('deliveryBoyId', 'name phone email vehicleType vehicleNumber vendorId');

    const orderNum = String(request.orderId?.orderId || '');
    const tasks = [
        createNotification({
            recipientId: deliveryBoy._id,
            recipientType: 'delivery',
            title: isReassigned ? 'Return pickup reassigned' : 'New return pickup assigned',
            message: `A return pickup for order ${orderNum || 'N/A'} has been assigned to you.`,
            type: 'order',
            data: {
                returnRequestId: String(request._id),
                orderId: orderNum,
                reassigned: isReassigned ? 'true' : 'false',
            },
        }),
    ];
    if (request.userId?._id) {
        tasks.push(
            createNotification({
                recipientId: request.userId._id,
                recipientType: 'user',
                title: 'Return pickup partner assigned',
                message: `${deliveryBoy.name} has been assigned to collect your return for order ${orderNum || 'N/A'}.`,
                type: 'order',
                data: {
                    returnRequestId: String(request._id),
                    orderId: orderNum,
                    status: 'pickup_assigned',
                },
            })
        );
    }
    if (request.vendorId) {
        const vendorTargetId = request.vendorId?._id || request.vendorId;
        tasks.push(
            createNotification({
                recipientId: vendorTargetId,
                recipientType: 'vendor',
                title: 'Return pickup partner assigned',
                message: `${deliveryBoy.name} was assigned for return pickup on order ${orderNum || 'N/A'}.`,
                type: 'order',
                data: {
                    returnRequestId: String(request._id),
                    orderId: orderNum,
                    status: 'pickup_assigned',
                },
            })
        );
    }
    await Promise.allSettled(tasks);

    res.status(200).json(new ApiResponse(200, normalizeReturnRequest(request), 'Delivery boy assigned for pickup.'));
});

/**
 * @desc    Refresh Shiprocket reverse pickup tracking
 * @route   POST /api/admin/return-requests/:id/tracking/refresh
 * @access  Private (Admin)
 */
export const refreshAdminReturnTracking = asyncHandler(async (req, res) => {
    const request = await ReturnRequest.findById(req.params.id)
        .populate('userId', 'name email phone')
        .populate('orderId', 'orderId total createdAt items')
        .populate('vendorId', 'storeName name email phone deliveryMode')
        .populate('deliveryBoyId', 'name phone email vehicleType vehicleNumber vendorId');
    if (!request) throw new ApiError(404, 'Return request not found.');
    if (!request.shipment?.awb) {
        throw new ApiError(400, 'No courier shipment booked for this return request.');
    }
    await syncReturnShipment(request, { force: true });
    res.status(200).json(new ApiResponse(200, normalizeReturnRequest(request), 'Return courier tracking refreshed.'));
});
