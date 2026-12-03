import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema(
    {
        recipientId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
        recipientType: { type: String, enum: ['user', 'vendor', 'delivery', 'admin'], required: true },
        title: { type: String, required: true },
        message: { type: String, required: true },
        type: { type: String, enum: ['order', 'payment', 'system', 'promotion'], default: 'system' },
        isRead: { type: Boolean, default: false, index: true },
        data: { type: Map, of: String }, // extra metadata
    },
    { timestamps: true }
);

notificationSchema.index({ recipientId: 1, recipientType: 1, createdAt: -1 });
notificationSchema.index({ recipientId: 1, recipientType: 1, isRead: 1 });

const Notification = mongoose.model('Notification', notificationSchema);
export default Notification;
