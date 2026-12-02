import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import ReturnRequest from '../../../models/ReturnRequest.model.js';
import Order from '../../../models/Order.model.js';
import User from '../../../models/User.model.js';
import Admin from '../../../models/Admin.model.js';
import DeliveryBoy from '../../../models/DeliveryBoy.model.js';
import { createNotification } from '../../../services/notification.service.js';
import { completeReturn, noteReturnApproved } from '../../../services/orderLifecycle.service.js';
import { bookReturnShipment, syncReturnShipment } from '../../../services/shipment.service.js';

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

const normalizeReturnRequest = (requestDoc) => {
    const request = requestDoc.toObject ? requestDoc.toObject() : requestDoc;
    const orderOrderId = request.orderId?.orderId;
    const orderRefId = request.orderId?._id ?? request.orderId ?? null;
    const orderDeliveryMethod = Array.isArray(request.orderId?.vendorItems)
        ? request.orderId.vendorItems.find((g) => String(g.vendorId) === String(request.vendorId?._id || request.vendorId))?.deliveryMethod
        : undefined;
    const sellerDeliveryMode =
        request.vendorId?.deliveryMode ||
        orderDeliveryMethod ||
        'shiprocket';

    return {
        ...request,
        id: String(request._id),
        customer: request.userId
            ? {
                name: request.userId.name ?? 'Guest',
                email: request.userId.email ?? 'N/A',
                phone: request.userId.phone ?? '',
            }
            : { name: 'Guest', email: 'N/A', phone: '' },
        orderId: orderOrderId || String(orderRefId || ''),
        orderRefId: orderRefId ? String(orderRefId) : null,
        sellerDeliveryMode: sellerDeliveryMode === 'manual' ? 'manual' : 'shiprocket',
        requestDate: request.createdAt,
        rejectionReason: request.rejectionReason || request.adminNote || '',
        items: enrichReturnItems(request),
    };
};

const POPULATE_RETURN_DETAIL = [
    { path: 'userId', select: 'name email phone' },
    { path: 'orderId', select: 'orderId total createdAt items vendorItems status paymentStatus' },
    { path: 'vendorId', select: 'storeName name deliveryMode' },
    { path: 'deliveryBoyId', select: 'name phone email vehicleType vehicleNumber vendorId' },
];

const applyManualReturnRider = async (request, vendorId, deliveryBoyId) => {
    if (!deliveryBoyId) throw new ApiError(400, 'deliveryBoyId is required.');
    if (request.pickupMethod === 'shiprocket' || (request.shipment && !['cancelled', 'failed'].includes(request.shipment.status))) {
        throw new ApiError(409, `Return pickup is already booked with ${request.shipment?.courierName || 'Shiprocket'} (AWB ${request.shipment?.awb}).`);
    }
    const deliveryBoy = await DeliveryBoy.findOne({
        _id: deliveryBoyId,
        vendorId,
    }).select('name phone isActive applicationStatus');
    if (!deliveryBoy) throw new ApiError(404, 'Delivery boy not found in your store.');
    if (!deliveryBoy.isActive || deliveryBoy.applicationStatus !== 'approved') {
        throw new ApiError(400, `${deliveryBoy.name} is inactive. Activate them before assigning.`);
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
            message: `Return pickup for order ${orderNum || 'N/A'} has been assigned to you.`,
            type: 'order',
            data: { returnRequestId: String(request._id), orderId: orderNum, reassigned: isReassigned ? 'true' : 'false' },
        }),
    ];
    if (request.userId?._id) {
        tasks.push(createNotification({
            recipientId: request.userId._id,
            recipientType: 'user',
            title: 'Return pickup partner assigned',
            message: `${deliveryBoy.name} will collect your return for order ${orderNum || 'N/A'}.`,
            type: 'order',
            data: { returnRequestId: String(request._id), orderId: orderNum, status: 'pickup_assigned' },
        }));
    }
    const admins = await Admin.find({ isActive: true }).select('_id').lean();
    admins.forEach((a) => {
        tasks.push(createNotification({
            recipientId: a._id,
            recipientType: 'admin',
            title: 'Seller assigned return pickup rider',
            message: `Seller assigned ${deliveryBoy.name} for return pickup on order ${orderNum || 'N/A'}.`,
            type: 'order',
            data: { returnRequestId: String(request._id), orderId: orderNum, status: 'pickup_assigned' },
        }));
    });
    await Promise.allSettled(tasks);
};

const escapeRegex = (v) => String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// GET /api/vendor/return-requests
export const getVendorReturnRequests = asyncHandler(async (req, res) => {
    const { page = 1, limit = 20, search = '', status } = req.query;
    const numericPage = Math.max(1, Number(page) || 1);
    const numericLimit = Math.min(100, Math.max(1, Number(limit) || 20));

    const filter = { vendorId: req.user.id };
    if (status && status !== 'all') {
        filter.status = status;
    }

    const searchStr = String(search || '').trim();
    if (searchStr) {
        const regex = new RegExp(escapeRegex(searchStr), 'i');
        const isObjectId = /^[0-9a-fA-F]{24}$/.test(searchStr);

        const [matchedOrders, matchedUsers] = await Promise.all([
            Order.find({ orderId: regex }).select('_id').lean(),
            User.find({
                $or: [{ name: regex }, { email: regex }, { phone: regex }],
            })
                .select('_id')
                .limit(200)
                .lean(),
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

        filter.$or = orFilters;
    }

    const [requests, total] = await Promise.all([
        ReturnRequest.find(filter)
            .populate(POPULATE_RETURN_DETAIL)
            .sort({ createdAt: -1 })
            .skip((numericPage - 1) * numericLimit)
            .limit(numericLimit),
        ReturnRequest.countDocuments(filter),
    ]);

    const normalized = requests.map(normalizeReturnRequest);
    res.status(200).json(
        new ApiResponse(
            200,
            {
                returnRequests: normalized,
                pagination: {
                    total,
                    page: numericPage,
                    limit: numericLimit,
                    pages: Math.ceil(total / numericLimit),
                },
            },
            'Return requests fetched.'
        )
    );
});

// GET /api/vendor/return-requests/:id
export const getVendorReturnRequestById = asyncHandler(async (req, res) => {
    const request = await ReturnRequest.findOne({
        _id: req.params.id,
        vendorId: req.user.id,
    }).populate(POPULATE_RETURN_DETAIL);

    if (!request) throw new ApiError(404, 'Return request not found.');

    res.status(200).json(
        new ApiResponse(200, normalizeReturnRequest(request), 'Return request fetched.')
    );
});

// PATCH /api/vendor/return-requests/:id/status
export const updateVendorReturnRequestStatus = asyncHandler(async (req, res) => {
    const { status, refundStatus, rejectionReason, pickupMethod, deliveryBoyId, package: pkg } = req.body;
    const allowedStatuses = ['pending', 'approved', 'pickup_assigned', 'picked_up', 'processing', 'rejected', 'completed'];
    const statusTransitions = {
        pending: ['approved', 'rejected'],
        approved: ['pickup_assigned', 'processing', 'completed'],
        pickup_assigned: ['picked_up', 'approved', 'pickup_assigned'],
        picked_up: ['processing', 'completed'],
        processing: ['completed'],
        rejected: [],
        completed: [],
    };

    if (status && !allowedStatuses.includes(status)) {
        throw new ApiError(400, `Status must be one of: ${allowedStatuses.join(', ')}`);
    }
    if (refundStatus !== undefined) {
        throw new ApiError(403, 'Refund status is controlled automatically or by marketplace admins.');
    }

    const request = await ReturnRequest.findOne({
        _id: req.params.id,
        vendorId: req.user.id,
    }).populate(POPULATE_RETURN_DETAIL);
    if (!request) throw new ApiError(404, 'Return request not found.');

    const nextStatus = status || request.status;
    const nextRejectionReason = rejectionReason !== undefined
        ? String(rejectionReason || '').trim()
        : String(request.rejectionReason || '');
    const statusUnchanged = !status || status === request.status;
    const rejectionReasonUnchanged =
        rejectionReason === undefined || nextRejectionReason === String(request.rejectionReason || '');
    const wantsInlinePickup = status === 'approved' && Boolean(deliveryBoyId || (pickupMethod === 'shiprocket' && pkg));

    if (statusUnchanged && rejectionReasonUnchanged && !wantsInlinePickup) {
        return res.status(200).json(
            new ApiResponse(200, normalizeReturnRequest(request), 'No changes applied.')
        );
    }

    if (status && status !== request.status) {
        const allowedNext = statusTransitions[request.status] || [];
        if (!allowedNext.includes(status)) {
            throw new ApiError(409, `Cannot move return request from ${request.status} to ${status}.`);
        }
    }

    if (status === 'completed') {
        const claimed = await ReturnRequest.findOneAndUpdate(
            { _id: request._id, vendorId: req.user.id, status: { $in: ['approved', 'picked_up', 'processing'] } },
            { $set: { status: 'completed', rejectionReason: '' } },
            { new: true }
        ).populate(POPULATE_RETURN_DETAIL);
        if (!claimed) {
            throw new ApiError(409, 'Return request was already completed or updated.');
        }
        claimed.refundStatus = await completeReturn(claimed, { role: 'vendor', actorId: req.user.id });
        await claimed.save();
        request.status = claimed.status;
        request.refundStatus = claimed.refundStatus;
        request.rejectionReason = claimed.rejectionReason;
    } else {
        request.status = nextStatus;
        if (rejectionReason !== undefined) request.rejectionReason = nextRejectionReason;
        if (status !== 'rejected' && request.rejectionReason) request.rejectionReason = '';
        await request.save();

        // Order timeline goes through the lifecycle service.
        if (status === 'approved') {
            await noteReturnApproved(request, { role: 'vendor', actorId: req.user.id });
        }
    }

    const notificationTasks = [
        createNotification({
            recipientId: req.user.id,
            recipientType: 'vendor',
            title: 'Return request updated',
            message: `Return request for order ${request.orderId?.orderId || request.orderId} updated.`,
            type: 'order',
            data: {
                returnRequestId: String(request._id),
                orderId: String(request.orderId?.orderId || request.orderId || ''),
                status: String(request.status),
                refundStatus: String(request.refundStatus || ''),
            },
        }),
    ];

    if (request.userId?._id) {
        notificationTasks.push(
            createNotification({
                recipientId: request.userId._id,
                recipientType: 'user',
                title: 'Return request status updated',
                message: `Your return request for order ${request.orderId?.orderId || request.orderId} is now ${request.status}.`,
                type: 'order',
                data: {
                    returnRequestId: String(request._id),
                    orderId: String(request.orderId?.orderId || request.orderId || ''),
                    status: String(request.status),
                    refundStatus: String(request.refundStatus || ''),
                },
            })
        );
    }

    const admins = await Admin.find({ isActive: true }).select('_id').lean();
    admins.forEach((admin) => {
        notificationTasks.push(
            createNotification({
                recipientId: admin._id,
                recipientType: 'admin',
                title: 'Return request updated',
                message: `Return request for order ${request.orderId?.orderId || request.orderId} moved to ${request.status}.`,
                type: 'order',
                data: {
                    returnRequestId: String(request._id),
                    orderId: String(request.orderId?.orderId || request.orderId || ''),
                    status: String(request.status),
                    refundStatus: String(request.refundStatus || ''),
                },
            })
        );
    });

    await Promise.allSettled(notificationTasks);

    if (status === 'approved') {
        if (deliveryBoyId) {
            await applyManualReturnRider(request, req.user.id, deliveryBoyId);
        } else if (pickupMethod === 'shiprocket' && pkg) {
            await bookReturnShipment(request, req.user.id, pkg);
        }
    }

    res.status(200).json(
        new ApiResponse(
            200,
            normalizeReturnRequest(request),
            'Return request status updated.'
        )
    );
});

// PATCH /api/vendor/return-requests/:id/assign-delivery
export const assignVendorDeliveryBoyForPickup = asyncHandler(async (req, res) => {
    const { deliveryBoyId } = req.body || {};
    const request = await ReturnRequest.findOne({
        _id: req.params.id,
        vendorId: req.user.id,
    }).populate(POPULATE_RETURN_DETAIL);
    if (!request) throw new ApiError(404, 'Return request not found.');

    if (!['approved', 'pickup_assigned'].includes(request.status)) {
        throw new ApiError(409, 'Approve this return request before assigning a pickup partner.');
    }

    await applyManualReturnRider(request, req.user.id, deliveryBoyId);

    res.status(200).json(new ApiResponse(200, normalizeReturnRequest(request), 'Delivery partner assigned for return pickup.'));
});

// POST /api/vendor/return-requests/:id/ship  { weight, length, breadth, height }
export const shipVendorReturnRequest = asyncHandler(async (req, res) => {
    const request = await ReturnRequest.findOne({
        _id: req.params.id,
        vendorId: req.user.id,
    }).populate(POPULATE_RETURN_DETAIL);
    if (!request) throw new ApiError(404, 'Return request not found.');

    await bookReturnShipment(request, req.user.id, req.body);

    res.status(200).json(
        new ApiResponse(
            200,
            normalizeReturnRequest(request),
            'Return pickup courier booked via Shiprocket.'
        )
    );
});

// POST /api/vendor/return-requests/:id/tracking/refresh
export const refreshVendorReturnTracking = asyncHandler(async (req, res) => {
    const request = await ReturnRequest.findOne({
        _id: req.params.id,
        vendorId: req.user.id,
    }).populate(POPULATE_RETURN_DETAIL);
    if (!request) throw new ApiError(404, 'Return request not found.');
    if (!request.shipment?.awb) {
        throw new ApiError(400, 'No courier shipment booked for this return request.');
    }

    await syncReturnShipment(request, { force: true });

    res.status(200).json(new ApiResponse(200, normalizeReturnRequest(request), 'Return courier tracking refreshed.'));
});
