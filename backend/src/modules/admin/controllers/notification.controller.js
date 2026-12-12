import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Notification from '../../../models/Notification.model.js';
import { emitNotificationEvent } from '../../../services/fcm.service.js';

// GET /api/admin/notifications
export const getAdminNotifications = asyncHandler(async (req, res) => {
    const { page = 1, limit = 20, type } = req.query;
    const numericPage = Math.max(1, Number(page) || 1);
    const numericLimit = Math.min(100, Math.max(1, Number(limit) || 20));
    const skip = (numericPage - 1) * numericLimit;

    // Filter for admin notifications
    const filter = {
        $or: [
            { recipientType: 'admin' },
            { recipientId: req.user.id, recipientType: 'admin' }
        ]
    };

    if (type) {
        filter.type = String(type);
    }

    const notifications = await Notification.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(numericLimit);

    const total = await Notification.countDocuments(filter);

    // Count unread
    const unreadCount = await Notification.countDocuments({ ...filter, isRead: false });

    res.status(200).json(new ApiResponse(200, {
        notifications,
        total,
        unreadCount,
        page: numericPage,
        pages: Math.ceil(total / numericLimit)
    }, 'Notifications fetched.'));
});

// PUT /api/admin/notifications/:id/read
export const markAsRead = asyncHandler(async (req, res) => {
    const { id } = req.params;

    const notification = await Notification.findOneAndUpdate(
        { _id: id, recipientType: 'admin' },
        { isRead: true },
        { new: true }
    );

    if (!notification) {
        throw new ApiError(404, 'Notification not found.');
    }

    res.status(200).json(new ApiResponse(200, notification, 'Notification marked as read.'));
});

// PUT /api/admin/notifications/read-all
export const markAllAsRead = asyncHandler(async (req, res) => {
    // Mark all 'admin' type notifications as read, or tailored to this user
    const filter = {
        $or: [
            { recipientType: 'admin' },
            { recipientId: req.user.id, recipientType: 'admin' }
        ],
        isRead: false
    };

    await Notification.updateMany(filter, { isRead: true });

    res.status(200).json(new ApiResponse(200, null, 'All notifications marked as read.'));
});

// POST /api/admin/notifications/push  { title, message, target: all|customers|vendors|delivery, link? }
// In-app notification for every recipient + phone/browser push where they have a device token.
export const broadcastNotification = asyncHandler(async (req, res) => {
    const title = String(req.body?.title || '').trim();
    const message = String(req.body?.message || '').trim();
    const target = String(req.body?.target || 'all');
    const link = String(req.body?.link || '').trim();
    if (!title || !message) throw new ApiError(400, 'Title and message are required.');
    if (title.length > 120 || message.length > 500) throw new ApiError(400, 'Title max 120 and message max 500 characters.');
    if (!['all', 'customers', 'vendors', 'delivery'].includes(target)) throw new ApiError(400, 'Invalid audience.');

    const [{ default: User }, { default: Vendor }, { default: DeliveryBoy }] = await Promise.all([
        import('../../../models/User.model.js'),
        import('../../../models/Vendor.model.js'),
        import('../../../models/DeliveryBoy.model.js'),
    ]);
    const audiences = [];
    if (['all', 'customers'].includes(target)) audiences.push(['user', User, { isActive: { $ne: false } }]);
    if (['all', 'vendors'].includes(target)) audiences.push(['vendor', Vendor, { status: 'approved' }]);
    if (['all', 'delivery'].includes(target)) audiences.push(['delivery', DeliveryBoy, { isActive: { $ne: false } }]);

    const data = { kind: 'broadcast', ...(link ? { link } : {}) };
    const BATCH = 1000;
    const counts = {};
    let sent = 0;

    // Stream recipients and write in batches so a large audience never sits in memory at once.
    const flush = async (recipientType, ids) => {
        if (!ids.length) return;
        const created = await Notification.insertMany(
            ids.map((recipientId) => ({ recipientId, recipientType, title, message, type: 'promotion', data })),
            { ordered: false },
        );
        sent += created.length;
        counts[recipientType] = (counts[recipientType] || 0) + created.length;
        created.forEach((n) =>
            emitNotificationEvent({
                notificationId: String(n._id),
                recipientType: n.recipientType,
                recipientId: n.recipientId,
                title,
                message,
                type: 'promotion',
                data: { ...data, notificationId: String(n._id) },
            }));
    };

    for (const [recipientType, Model, filter] of audiences) {
        let batch = [];
        for await (const r of Model.find(filter).select('_id').lean().cursor()) {
            batch.push(r._id);
            if (batch.length >= BATCH) {
                await flush(recipientType, batch);
                batch = [];
            }
        }
        await flush(recipientType, batch);
    }
    if (!sent) throw new ApiError(400, 'No recipients in this audience.');

    res.status(201).json(new ApiResponse(201, { sent, counts }, `Sent to ${sent} recipients.`));
});
