import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Order from '../../../models/Order.model.js';
import VendorChatThread from '../../../models/VendorChatThread.model.js';
import VendorChatMessage from '../../../models/VendorChatMessage.model.js';
import { createNotification } from '../../../services/notification.service.js';
import { getSettings } from '../../../services/settings.service.js';

const buildThreadSeedFromOrder = (order) => {
    const customerName =
        order?.shippingAddress?.name ||
        order?.guestInfo?.name ||
        'Customer';
    const customerEmail =
        order?.shippingAddress?.email ||
        order?.guestInfo?.email ||
        '';
    const customerPhone =
        order?.shippingAddress?.phone ||
        order?.guestInfo?.phone ||
        '';
    const orderDisplayId = order?.orderId || String(order?._id || '');

    return {
        orderDisplayId,
        customerUserId: order?.userId || null,
        customerName,
        customerEmail,
        customerPhone,
        status: 'active',
    };
};

const serializeMessage = (messageDoc) => ({
    id: messageDoc._id,
    sender: messageDoc.senderType,
    message: messageDoc.message,
    time: messageDoc.createdAt,
});

export const getVendorChatThreads = asyncHandler(async (req, res) => {
    const vendorId = req.user.id;

    // One thread per order so the seller can message any buyer. Created once, empty.
    const recentOrders = await Order.find({ 'vendorItems.vendorId': vendorId })
        .sort({ createdAt: -1 })
        .limit(100)
        .select('_id orderId userId guestInfo shippingAddress createdAt')
        .lean();

    // Only create threads for orders that don't have one yet (this runs on every list refresh).
    const existing = recentOrders.length
        ? await VendorChatThread.find({ vendorId, orderRef: { $in: recentOrders.map((o) => o._id) } }).select('orderRef').lean()
        : [];
    const haveThread = new Set(existing.map((t) => String(t.orderRef)));
    const missing = recentOrders.filter((o) => !haveThread.has(String(o._id)));
    if (missing.length) {
        await VendorChatThread.bulkWrite(
            missing.map((order) => ({
                updateOne: {
                    filter: { vendorId, orderRef: order._id },
                    update: {
                        $setOnInsert: {
                            vendorId,
                            orderRef: order._id,
                            ...buildThreadSeedFromOrder(order),
                            lastMessage: '',
                            lastActivity: order?.createdAt || new Date(),
                            unreadCount: 0,
                        },
                    },
                    upsert: true,
                },
            })),
            { ordered: false }
        );
    }

    const threads = await VendorChatThread.find({ vendorId }).sort({ lastActivity: -1 });
    res.status(200).json(new ApiResponse(200, threads, 'Chat threads fetched.'));
});

/** Latest chat messages (oldest first), capped; `?before=<ISO date>` loads older ones. */
const recentMessagesQuery = (Model, threadId, query = {}) => {
    const limit = Math.min(500, Math.max(1, Number(query.limit) || 200));
    const before = query.before ? new Date(query.before) : null;
    const filter = { threadId, ...(before && !Number.isNaN(before.getTime()) ? { createdAt: { $lt: before } } : {}) };
    return Model.find(filter).sort({ createdAt: -1 }).limit(limit);
};

export const getVendorChatMessages = asyncHandler(async (req, res) => {
    const thread = await VendorChatThread.findOne({
        _id: req.params.id,
        vendorId: req.user.id,
    });
    if (!thread) throw new ApiError(404, 'Chat thread not found.');

    const messages = (await recentMessagesQuery(VendorChatMessage, thread._id, req.query)).reverse();
    res
        .status(200)
        .json(new ApiResponse(200, messages.map(serializeMessage), 'Chat messages fetched.'));
});

export const sendVendorChatMessage = asyncHandler(async (req, res) => {
    if (!(await getSettings()).features.liveChatEnabled) throw new ApiError(403, 'Chat with customers is turned off.');
    const message = String(req.body?.message || '').trim();
    if (!message) throw new ApiError(400, 'Message is required.');
    if (message.length > 1000) throw new ApiError(400, 'Message is too long (max 1000 characters).');

    const thread = await VendorChatThread.findOne({
        _id: req.params.id,
        vendorId: req.user.id,
    });
    if (!thread) throw new ApiError(404, 'Chat thread not found.');

    const created = await VendorChatMessage.create({
        threadId: thread._id,
        senderType: 'vendor',
        senderId: req.user.id,
        message,
    });

    thread.lastMessage = message;
    thread.lastActivity = created.createdAt;
    if (thread.status === 'resolved') thread.status = 'active';
    await thread.save();

    if (thread.customerUserId) {
        createNotification({
            recipientId: thread.customerUserId,
            recipientType: 'user',
            title: 'New message from the seller',
            message: `Order ${thread.orderDisplayId}: ${message.slice(0, 120)}`,
            type: 'order',
            data: { orderId: String(thread.orderDisplayId || ''), kind: 'chat' },
        }).catch(() => {});
    }

    res.status(201).json(new ApiResponse(201, serializeMessage(created), 'Message sent.'));
});

export const markVendorChatRead = asyncHandler(async (req, res) => {
    const thread = await VendorChatThread.findOne({
        _id: req.params.id,
        vendorId: req.user.id,
    });
    if (!thread) throw new ApiError(404, 'Chat thread not found.');

    thread.unreadCount = 0;
    await thread.save();

    res.status(200).json(new ApiResponse(200, thread, 'Chat marked as read.'));
});

export const updateVendorChatStatus = asyncHandler(async (req, res) => {
    const status = String(req.body?.status || '').trim();
    if (!['active', 'resolved'].includes(status)) {
        throw new ApiError(400, 'Status must be active or resolved.');
    }

    const thread = await VendorChatThread.findOneAndUpdate(
        { _id: req.params.id, vendorId: req.user.id },
        { status },
        { new: true }
    );
    if (!thread) throw new ApiError(404, 'Chat thread not found.');

    res.status(200).json(new ApiResponse(200, thread, 'Chat status updated.'));
});
