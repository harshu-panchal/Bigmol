import { getSettings } from '../../../services/settings.service.js';
import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Order from '../../../models/Order.model.js';
import VendorChatThread from '../../../models/VendorChatThread.model.js';
import VendorChatMessage from '../../../models/VendorChatMessage.model.js';
import { createNotification } from '../../../services/notification.service.js';

const findOwnOrder = async (req) => {
    const order = await Order.findOne({ orderId: req.params.id, userId: req.user.id })
        .select('_id orderId userId shippingAddress guestInfo vendorItems.vendorId vendorItems.vendorName')
        .lean();
    if (!order) throw new ApiError(404, 'Order not found.');
    return order;
};

const serialize = (m) => ({ id: m._id, sender: m.senderType, message: m.message, time: m.createdAt });

// GET /user/orders/:id/chat — one conversation per seller in the order.
export const getOrderChat = asyncHandler(async (req, res) => {
    if (!(await getSettings()).features.liveChatEnabled) {
        return res.status(200).json(new ApiResponse(200, [], 'Chat is turned off.'));
    }
    const order = await findOwnOrder(req);
    const threads = await VendorChatThread.find({ orderRef: order._id }).lean();
    const byVendor = new Map(threads.map((t) => [String(t.vendorId), t]));

    const threadIds = threads.map((t) => t._id);
    const allMessages = threadIds.length
        ? await VendorChatMessage.find({ threadId: { $in: threadIds } }).sort({ createdAt: 1 }).lean()
        : [];
    const messagesByThread = new Map();
    for (const m of allMessages) {
        const key = String(m.threadId);
        if (!messagesByThread.has(key)) messagesByThread.set(key, []);
        messagesByThread.get(key).push(serialize(m));
    }

    const conversations = (order.vendorItems || []).map((group) => {
        const thread = byVendor.get(String(group.vendorId));
        return {
            vendorId: group.vendorId,
            vendorName: group.vendorName || 'Seller',
            status: thread?.status || 'active',
            messages: thread ? (messagesByThread.get(String(thread._id)) || []) : [],
        };
    });

    res.status(200).json(new ApiResponse(200, conversations, 'Order chat fetched.'));
});

// POST /user/orders/:id/chat { vendorId, message }
export const sendOrderChatMessage = asyncHandler(async (req, res) => {
    if (!(await getSettings()).features.liveChatEnabled) throw new ApiError(403, 'Chat with sellers is turned off.');
    const message = String(req.body?.message || '').trim();
    if (!message) throw new ApiError(400, 'Message is required.');
    if (message.length > 1000) throw new ApiError(400, 'Message is too long (max 1000 characters).');

    const order = await findOwnOrder(req);
    const group = (order.vendorItems || []).find((g) => String(g.vendorId) === String(req.body?.vendorId));
    if (!group) throw new ApiError(400, 'This seller is not part of the order.');

    const thread = await VendorChatThread.findOneAndUpdate(
        { vendorId: group.vendorId, orderRef: order._id },
        {
            $setOnInsert: {
                vendorId: group.vendorId,
                orderRef: order._id,
                orderDisplayId: order.orderId,
                customerUserId: order.userId,
                customerName: order.shippingAddress?.name || order.guestInfo?.name || 'Customer',
                customerEmail: order.shippingAddress?.email || order.guestInfo?.email || '',
                customerPhone: order.shippingAddress?.phone || order.guestInfo?.phone || '',
            },
            $set: { lastMessage: message, lastActivity: new Date(), status: 'active' },
            $inc: { unreadCount: 1 },
        },
        { upsert: true, new: true }
    );

    const created = await VendorChatMessage.create({
        threadId: thread._id,
        senderType: 'customer',
        senderId: req.user.id,
        message,
    });

    createNotification({
        recipientId: group.vendorId,
        recipientType: 'vendor',
        title: 'New customer message',
        message: `Order ${order.orderId}: ${message.slice(0, 120)}`,
        type: 'order',
        data: { orderId: String(order.orderId), threadId: String(thread._id), kind: 'chat' },
    }).catch(() => {});

    res.status(201).json(new ApiResponse(201, serialize(created), 'Message sent.'));
});
